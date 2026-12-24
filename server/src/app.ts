import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { z } from 'zod';
import type { AppConfig } from './config.js';
import { AppDatabase, isDuplicateKeyError } from './db.js';
import {
  createAuthMiddleware,
  hashPassword,
  signToken,
  verifyPassword,
  type AuthedRequest,
} from './auth.js';
import { buildFactSheet, computeScoreboard, isOverLocked, isValidBucket } from './cricket.js';
import { AiService } from './services/ai.js';
import { MatchEventBus } from './services/bus.js';
import { BallSimulator, type SimulateInput } from './services/simulator.js';
import { SlidingWindowRateLimiter } from './services/rateLimit.js';
import { WsHub } from './services/wsHub.js';
import { PushNotificationService } from './services/push.js';
import type { UserPublic } from './types.js';

export interface AppInstance {
  app: express.Express;
  server: http.Server;
  db: AppDatabase;
  bus: MatchEventBus;
  wsHub: WsHub;
  simulator: BallSimulator;
  ai: AiService;
  push: PushNotificationService;
  close: () => Promise<void>;
}

const signupSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

const predictionSchema = z.object({
  cycle: z.number().int().positive().optional(),
  innings: z.coerce.number().int().min(1).max(2),
  over: z.coerce.number().int().min(1),
  bucket: z.string().refine(isValidBucket, {
    message: 'Bucket must be one of: 0-5, 6-10, 11+',
  }),
});

const chatSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty')
    .max(400, 'Message max length is 400 characters'),
});

const askSchema = z.object({
  question: z.string().trim().min(2, 'Question is too short').max(300, 'Question is too long'),
});

const simulateSchema = z
  .object({
    action: z.enum(['step', 'start', 'stop', 'reset']).optional(),
    runs: z.coerce.number().int().min(0).max(6).optional(),
    extraType: z.enum(['none', 'wide', 'no_ball', 'bye', 'leg_bye']).optional(),
    wicket: z.boolean().optional(),
    wicketType: z.enum(['none', 'bowled', 'caught', 'lbw', 'run_out', 'stumped']).optional(),
  })
  .optional();

const pushSubscribeSchema = z.object({
  endpoint: z.string().trim().url('Valid push subscription endpoint URL is required').max(2048)
    .refine((value) => URL.canParse(value) && new URL(value).protocol === 'https:', 'Push requires an HTTPS endpoint.'),
  keys: z.object({
    p256dh: z.string().trim().min(10, 'Subscription p256dh key is required').max(512),
    auth: z.string().trim().min(6, 'Subscription auth key is required').max(256),
  }),
  matchIds: z.array(z.string().trim().min(1).max(100)).max(20).optional(),
});

const pushUnsubscribeSchema = z.object({
  endpoint: z.string().trim().min(1, 'Subscription endpoint is required').max(2048),
});

const notificationPrefsSchema = z.object({
  wicket: z.boolean().optional(),
  six: z.boolean().optional(),
  four: z.boolean().optional(),
  matchStart: z.boolean().optional(),
  inningsBreak: z.boolean().optional(),
  matchResult: z.boolean().optional(),
});

function toPublicUser(user: {
  id: string;
  email: string;
  name: string;
  role: 'fan' | 'admin';
  createdAt: string;
}): UserPublic {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    createdAt: user.createdAt,
  };
}

export async function createApp(config: AppConfig): Promise<AppInstance> {
  const db = await AppDatabase.connect({
    mongodbUri: config.mongodbUri,
    mongodbDbName: config.mongodbDbName,
    adminEmail: config.adminEmail,
    adminPassword: config.adminPassword,
    adminName: config.adminName,
    oversPerInnings: config.simulatorOversPerInnings,
  });

  const bus = new MatchEventBus(config.redisUrl, config.instanceId);
  const ai = new AiService(config);
  const push = new PushNotificationService(db, {
    vapidPublicKey: config.vapidPublicKey,
    vapidPrivateKey: config.vapidPrivateKey,
    vapidSubject: config.vapidSubject,
  });
  const simulator = new BallSimulator(
    db,
    bus,
    ai,
    config.simulatorIntervalMs,
    config.simulatorEnabled,
    push,
  );

  // M5: 5 messages per 10 seconds per user
  const chatRateLimiter = new SlidingWindowRateLimiter(5, 10_000);
  const askRateLimiter = new SlidingWindowRateLimiter(30, 60_000);
  const testPushRateLimiter = new SlidingWindowRateLimiter(3, 60_000);

  const { requireAuth, optionalAuth, requireAdmin } = createAuthMiddleware(
    config.jwtSecret,
    async (id) => {
      const u = await db.getUserById(id);
      return u ? toPublicUser(u) : null;
    },
  );

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), camera=(), microphone=(self)');
    next();
  });
  app.use(
    cors({
      origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(','),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '256kb' }));

  // Defense-in-depth: strip MongoDB operator keys ($ne, $gt, dotted paths) from JSON body
  const stripUnsafeKeys = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(stripUnsafeKeys);
    if (value && typeof value === 'object') {
      const cleaned: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (k.startsWith('$') || k.includes('.')) continue;
        cleaned[k] = stripUnsafeKeys(v);
      }
      return cleaned;
    }
    return value;
  };
  app.use((req, _res, next) => {
    if (req.body && typeof req.body === 'object') {
      req.body = stripUnsafeKeys(req.body);
    }
    next();
  });

  const server = http.createServer(app);
  const wsHub = new WsHub(server, db, bus);

  // ---- Health ----
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      db: 'mongodb',
      instanceId: config.instanceId,
      busMode: bus.mode,
      aiProvider: ai.getProviderLabel(),
      wsClients: wsHub.getClientCount(),
      simulatorRunning: simulator.isRunning(),
      timestamp: new Date().toISOString(),
    });
  });

  // ---- Auth ----
  app.post('/api/auth/signup', async (req, res, next) => {
    try {
      const parsed = signupSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid signup payload',
        });
        return;
      }

      const email = parsed.data.email.toLowerCase();
      if (await db.getUserByEmail(email)) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      // Security (M1): ALWAYS assign 'fan' role on public signup — ignore any role field in body
      const user = await db.createUser({
        id: `u_${crypto.randomUUID()}`,
        email,
        name: parsed.data.name,
        passwordHash: hashPassword(parsed.data.password),
        role: 'fan',
      });

      const publicUser = toPublicUser(user);
      const token = signToken(publicUser, config.jwtSecret);
      res.status(201).json({ token, user: publicUser });
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }
      next(err);
    }
  });

  app.post('/api/auth/login', async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid login payload',
        });
        return;
      }

      const user = await db.getUserByEmail(parsed.data.email.toLowerCase());
      if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const publicUser = toPublicUser(user);
      const token = signToken(publicUser, config.jwtSecret);
      res.json({ token, user: publicUser });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: req.user });
  });

  // ---- Matches & Balls ----
  app.get('/api/matches', async (_req, res, next) => {
    try {
      const rawMatches = await db.listMatches();
      const matches = await Promise.all(
        rawMatches.map(async (match) => {
          const cycleBalls = await db.getBallsForCycle(match.id, match.currentCycle);
          const scoreboard = computeScoreboard(match, cycleBalls);
          return { ...match, scoreboard };
        }),
      );
      res.json({ matches });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/matches/:id', async (req, res, next) => {
    try {
      const match = await db.getMatch(String(req.params.id));
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const [cycleBalls, inningsSummaries] = await Promise.all([
        db.getBallsForCycle(match.id, match.currentCycle),
        db.getInningsSummariesForCycle(match.id, match.currentCycle),
      ]);
      const scoreboard = computeScoreboard(match, cycleBalls);
      res.json({ match, scoreboard, inningsSummaries, recentBalls: cycleBalls.slice(-24) });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/matches/:id/balls', async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      const match = await db.getMatch(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      const rawSince = req.query.since;
      const since = rawSince !== undefined ? Number(rawSince) : 0;
      if (!Number.isSafeInteger(since) || since < 0 || Array.isArray(rawSince)) {
        res.status(400).json({ error: 'Query parameter `since` must be a non-negative integer.' });
        return;
      }

      const rawLimit = req.query.limit;
      const limit = Math.min(1000, Math.max(1, Math.floor(Number(rawLimit) || 500)));
      const currentCycleOnly = req.query.cycle === 'current';

      const [balls, lastSeq] = await Promise.all([
        currentCycleOnly
          ? db.getRecentBallsForCycle(matchId, match.currentCycle, Math.min(limit, 100), since)
          : db.getBallsSince(matchId, since, limit),
        db.getMaxSeq(matchId),
      ]);
      res.json({ balls, lastSeq, cycle: match.currentCycle });
    } catch (err) {
      next(err);
    }
  });

  // ---- Predictions & Leaderboard (M4) ----
  app.post('/api/matches/:id/predictions', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const matchId = String(req.params.id);
      const parsed = predictionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid prediction payload.',
        });
        return;
      }

      const { innings, over, bucket } = parsed.data;
      await simulator.runForMatch(matchId, async () => {
        const match = await db.getMatch(matchId);
        if (!match) {
          res.status(404).json({ error: 'Match not found.' });
          return;
        }

        if (over > match.oversPerInnings) {
          res.status(400).json({
            error: `Over must be between 1 and ${match.oversPerInnings} for this match.`,
          });
          return;
        }

        if (parsed.data.cycle !== undefined && parsed.data.cycle !== match.currentCycle) {
          res.status(409).json({ error: 'A new match has started. Refresh before predicting.' });
          return;
        }

        const cycleBalls = await db.getBallsForCycle(matchId, match.currentCycle);
        const lock = isOverLocked(cycleBalls, innings as 1 | 2, over, match);
        if (lock.locked) {
          res.status(409).json({ error: lock.reason ?? 'This over is locked for predictions.' });
          return;
        }

        const prediction = await db.createPrediction({
          matchId,
          cycle: match.currentCycle,
          userId: req.user!.id,
          innings: innings as 1 | 2,
          over,
          bucket,
        });
        res.status(201).json({ prediction });
      });
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        res.status(409).json({
          error: 'You already submitted a prediction for this over.',
        });
        return;
      }
      next(err);
    }
  });

  app.get('/api/matches/:id/predictions/me', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const matchId = String(req.params.id);
      if (!(await db.getMatch(matchId))) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const predictions = await db.getUserPredictions(matchId, req.user!.id);
      res.json({ predictions });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/matches/:id/leaderboard', async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      if (!(await db.getMatch(matchId))) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const leaderboard = await db.getLeaderboard(matchId);
      res.json({ leaderboard });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/matches/:id/overs', async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      if (!(await db.getMatch(matchId))) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const limit = Math.min(100, Math.max(1, Math.floor(Number(req.query.limit) || 40)));
      const overs = await db.getOverResults(matchId, limit);
      res.json({ overs });
    } catch (err) {
      next(err);
    }
  });

  // ---- Fan Chat (M5) ----
  app.get('/api/matches/:id/chat', async (req, res, next) => {
    try {
      const matchId = String(req.params.id);
      if (!(await db.getMatch(matchId))) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }
      const limit = Math.min(100, Math.max(1, Math.floor(Number(req.query.limit) || 50)));
      const messages = await db.getRecentChatMessages(matchId, limit);
      res.json({ messages });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/matches/:id/chat', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const matchId = String(req.params.id);
      if (!(await db.getMatch(matchId))) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      const parsed = chatSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid chat message.',
        });
        return;
      }

      const rate = chatRateLimiter.check(req.user!.id);
      if (!rate.allowed) {
        const retrySec = Math.ceil(rate.retryAfterMs / 1000);
        res.setHeader('Retry-After', String(retrySec));
        res.status(429).json({
          error: `Slow down! Max 5 messages per 10 seconds. Try again in ${retrySec}s.`,
          retryAfterMs: rate.retryAfterMs,
        });
        return;
      }

      const mod = await ai.moderateChat(parsed.data.text);
      if (!mod.allowed) {
        res.status(422).json({
          error: mod.reason ?? 'Message blocked by AI moderation.',
          code: 'MODERATION_BLOCKED',
          source: mod.source,
        });
        return;
      }

      const message = await db.insertChatMessage({
        matchId,
        userId: req.user!.id,
        userName: req.user!.name,
        userRole: req.user!.role,
        text: parsed.data.text,
      });

      bus.publish({
        type: 'chat',
        matchId,
        message,
      });

      res.status(201).json({ message, remainingInWindow: rate.remaining });
    } catch (err) {
      next(err);
    }
  });

  // ---- Ask the match (M6b) ----
  app.post('/api/matches/:id/ask', optionalAuth, async (req: AuthedRequest, res, next) => {
    try {
      const matchId = String(req.params.id);
      const match = await db.getMatch(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      const parsed = askSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Please enter a question.',
        });
        return;
      }

      const key = req.user?.id ?? req.ip ?? 'anonymous';
      const rate = askRateLimiter.check(key);
      if (!rate.allowed) {
        res.status(429).json({
          error: 'Too many questions. Please wait a few seconds before asking again.',
        });
        return;
      }

      const [cycleBalls, leaderboard] = await Promise.all([
        db.getBallsForCycle(matchId, match.currentCycle),
        db.getLeaderboard(matchId),
      ]);
      const facts = buildFactSheet(match, cycleBalls, leaderboard);
      const result = await ai.askMatch(parsed.data.question, facts);

      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // ---- Admin Simulator Control ----
  app.post('/api/matches/:id/simulate', requireAdmin, async (req: AuthedRequest, res, next) => {
    try {
      const matchId = String(req.params.id);
      const match = await db.getMatch(matchId);
      if (!match) {
        res.status(404).json({ error: 'Match not found.' });
        return;
      }

      const parsed = simulateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid simulate payload.',
        });
        return;
      }

      const payload = parsed.data ?? {};
      const action = payload.action ?? 'step';

      if (action === 'start') {
        simulator.start(matchId);
        res.json({ status: 'running', simulatorRunning: true });
        return;
      }

      if (action === 'stop') {
        simulator.stop(matchId);
        res.json({ status: 'stopped', simulatorRunning: false });
        return;
      }

      if (action === 'reset') {
        const { cycle, match: freshMatch } = await simulator.resetMatch(matchId);
        res.json({
          status: 'reset',
          cycle,
          scoreboard: computeScoreboard(freshMatch, []),
        });
        return;
      }

      const override: SimulateInput | undefined =
        payload.runs !== undefined ||
        payload.extraType !== undefined ||
        payload.wicket !== undefined
          ? {
              runs: payload.runs,
              extraType: payload.extraType,
              wicket: payload.wicket,
              wicketType: payload.wicketType,
            }
          : undefined;

      const ball = await simulator.deliverBall(matchId, override);
      const updatedMatch = (await db.getMatch(matchId))!;
      const updatedCycleBalls = await db.getBallsForCycle(matchId, updatedMatch.currentCycle);
      const scoreboard = computeScoreboard(updatedMatch, updatedCycleBalls);
      res.json({ ball, scoreboard, simulatorRunning: simulator.isRunning(matchId) });
    } catch (err) {
      next(err);
    }
  });

  // ---- Admin Management Endpoints (Admin Role Required) ----
  app.get('/api/admin/users', requireAdmin, async (_req: AuthedRequest, res, next) => {
    try {
      const users = await db.listUsersPublic(200);
      res.json({ users });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/admin/predictions', requireAdmin, async (req: AuthedRequest, res, next) => {
    try {
      const matchId = typeof req.query.matchId === 'string' && req.query.matchId.trim()
        ? req.query.matchId.trim()
        : undefined;
      const predictions = await db.listRecentPredictions(matchId, 200);
      res.json({ predictions });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/admin/chat', requireAdmin, async (req: AuthedRequest, res, next) => {
    try {
      const matchId = typeof req.query.matchId === 'string' && req.query.matchId.trim()
        ? req.query.matchId.trim()
        : undefined;
      const messages = await db.listAllRecentChat(matchId, 200);
      res.json({ messages });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/admin/chat/:id', requireAdmin, async (req: AuthedRequest, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid chat message ID.' });
        return;
      }
      const deleted = await db.deleteChatMessage(id);
      if (!deleted) {
        res.status(404).json({ error: 'Chat message not found.' });
        return;
      }
      bus.publish({
        type: 'chat_deleted',
        matchId: deleted.matchId,
        messageId: deleted.id,
      });
      res.json({ deleted: true, id: deleted.id });
    } catch (err) {
      next(err);
    }
  });

  // ---- Web Push Notifications (VAPID, Authenticated) ----
  app.get('/api/notifications/public-key', (_req, res) => {
    res.json({
      configured: push.isConfigured(),
      publicKey: push.getPublicKey(),
    });
  });

  app.get('/api/notifications', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const [notifications, subs, preferences] = await Promise.all([
        db.listRecentNotifications(req.user!.id, 30),
        db.getUserPushSubscriptions(req.user!.id),
        db.getNotificationPreferences(req.user!.id),
      ]);
      res.json({
        notifications,
        subscriptionCount: subs.length,
        endpoints: subs.map((s) => s.endpoint),
        vapidConfigured: push.isConfigured(),
        preferences,
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/notifications/preferences', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const preferences = await db.getNotificationPreferences(req.user!.id);
      res.json({ preferences });
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/notifications/preferences', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const parsed = notificationPrefsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid notification preferences.',
        });
        return;
      }
      const preferences = await db.saveNotificationPreferences(req.user!.id, parsed.data);
      res.json({ preferences });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/notifications/subscribe', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const parsed = pushSubscribeSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid push subscription payload.',
        });
        return;
      }
      const userAgent = String(req.headers['user-agent'] ?? 'unknown').slice(0, 200);
      const { created, subscription } = await db.upsertPushSubscription({
        userId: req.user!.id,
        endpoint: parsed.data.endpoint,
        p256dh: parsed.data.keys.p256dh,
        auth: parsed.data.keys.auth,
        userAgent,
        matchIds: parsed.data.matchIds,
      });
      res.status(created ? 201 : 200).json({
        subscribed: true,
        created,
        endpoint: subscription.endpoint,
      });
    } catch (err) {
      const statusCode = (err as { statusCode?: number }).statusCode;
      if (statusCode === 403) {
        res.status(403).json({ error: (err as Error).message });
        return;
      }
      next(err);
    }
  });

  app.post('/api/notifications/unsubscribe', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const parsed = pushUnsubscribeSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid unsubscribe payload.',
        });
        return;
      }
      const removed = await db.deletePushSubscription(req.user!.id, parsed.data.endpoint);
      res.json({ unsubscribed: true, removed });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/notifications/test', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const rate = testPushRateLimiter.check(req.user!.id);
      if (!rate.allowed) {
        res.status(429).json({
          error: 'Too many test notifications. Please wait a minute and try again.',
          retryAfterMs: rate.retryAfterMs,
        });
        return;
      }
      const matchId =
        typeof req.body?.matchId === 'string' && req.body.matchId.trim()
          ? req.body.matchId.trim()
          : 'demo';
      const result = await push.sendTestNotification(req.user!.id, matchId);
      if (!result.configured) {
        res.status(503).json({
          error: 'Web Push VAPID keys are not configured on the server.',
        });
        return;
      }
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // ---- Static Client (Production build) ----
  if (fs.existsSync(config.clientDistPath)) {
    app.use(express.static(config.clientDistPath));
    app.get('/{*splat}', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/ws')) {
        next();
        return;
      }
      res.sendFile(path.join(config.clientDistPath, 'index.html'));
    });
  }

  // ---- Error handler ----
  app.use(
    (
      err: Error,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      const errorType = (err as { type?: string }).type;
      if (errorType === 'entity.parse.failed' || errorType === 'entity.too.large') {
        const tooLarge = errorType === 'entity.too.large';
        res.status(tooLarge ? 413 : 400).json({ error: tooLarge ? 'Request body too large.' : 'Invalid JSON body.' });
        return;
      }
      console.error('[API Error]', err);
      res.status(500).json({ error: 'Internal server error.' });
    },
  );

  const close = async (): Promise<void> => {
    simulator.stop();
    // Upgraded sockets can keep server.close() waiting until the hub closes them.
    const httpClosed = new Promise<void>((resolve) => {
      if (server.listening) server.close(() => resolve());
      else resolve();
    });
    await Promise.all([httpClosed, wsHub.close()]);
    await simulator.close();
    await bus.close();
    await db.close();
  };

  return { app, server, db, bus, wsHub, simulator, ai, push, close };
}
