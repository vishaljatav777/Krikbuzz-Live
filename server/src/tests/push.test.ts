import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as webPush from 'web-push';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { loadConfig } from '../config.js';
import { createApp, type AppInstance } from '../app.js';
import { PushNotificationService } from '../services/push.js';
import { BallSimulator } from '../services/simulator.js';

describe('Web Push notifications, preferences, dedup & event pipeline', () => {
  let mongo: MongoMemoryServer;
  let instance: AppInstance;
  let baseUrl: string;
  let user1Token = '';
  let user2Token = '';
  let user1Id = '';

  const sentPayloads: Array<{ endpoint: string; payload: Record<string, unknown> }> = [];
  let failMode: 'none' | 'gone' | 'error' = 'none';

  const api = async (
    urlPath: string,
    options: { method?: string; token?: string; body?: unknown } = {},
  ) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const json = (await res.json()) as Record<string, unknown>;
    return { status: res.status, json };
  };

  before(async () => {
    const testVapidKeys = webPush.generateVAPIDKeys();
    mongo = await MongoMemoryServer.create();
    instance = await createApp(
      loadConfig({
        port: 0,
        mongodbUri: mongo.getUri(),
        mongodbDbName: `krikbuzz_push_test_${Date.now()}`,
        simulatorEnabled: false,
        simulatorOversPerInnings: 2,
        redisUrl: '',
        geminiApiKey: '',
        groqApiKey: '',
        openRouterApiKey: '',
        vapidPublicKey: testVapidKeys.publicKey,
        vapidPrivateKey: testVapidKeys.privateKey,
      }),
    );

    await new Promise<void>((r) => instance.server.listen(0, '127.0.0.1', () => r()));
    const port = (instance.server.address() as { port: number }).port;
    baseUrl = `http://127.0.0.1:${port}`;

    const s1 = await api('/api/auth/signup', {
      method: 'POST',
      body: { email: 'push1@test.local', password: 'password123', name: 'Push Fan 1' },
    });
    user1Token = s1.json.token as string;
    user1Id = (s1.json.user as { id: string }).id;

    const s2 = await api('/api/auth/signup', {
      method: 'POST',
      body: { email: 'push2@test.local', password: 'password123', name: 'Push Fan 2' },
    });
    user2Token = s2.json.token as string;
  });

  after(async () => {
    if (instance) {
      await new Promise<void>((r) => instance.server.close(() => r()));
      await instance.close();
    }
    if (mongo) {
      await mongo.stop();
    }
  });

  it('enforces authentication on all protected notification endpoints', async () => {
    assert.equal((await api('/api/notifications')).status, 401);
    assert.equal((await api('/api/notifications/preferences')).status, 401);
    assert.equal((await api('/api/notifications/preferences', { method: 'PUT', body: { wicket: false } })).status, 401);
    assert.equal((await api('/api/notifications/subscribe', { method: 'POST', body: {} })).status, 401);
    assert.equal((await api('/api/notifications/unsubscribe', { method: 'POST', body: {} })).status, 401);
    assert.equal((await api('/api/notifications/test', { method: 'POST', body: {} })).status, 401);

    const keyRes = await api('/api/notifications/public-key');
    assert.equal(keyRes.status, 200);
    assert.equal(keyRes.json.configured, true);
    assert.ok(typeof keyRes.json.publicKey === 'string' && (keyRes.json.publicKey as string).length >= 60);
  });

  it('creates, deduplicates, protects ownership, and deletes push subscriptions', async () => {
    const subPayload = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/device-user1',
      keys: {
        p256dh: 'BOr9s0ExampleKeyLengthOKForValidation12345',
        auth: 'AuthSecret123',
      },
    };

    const create1 = await api('/api/notifications/subscribe', {
      method: 'POST',
      token: user1Token,
      body: subPayload,
    });
    assert.equal(create1.status, 201);
    assert.equal(create1.json.created, true);

    // Duplicate subscription is idempotent (200, created=false)
    const create2 = await api('/api/notifications/subscribe', {
      method: 'POST',
      token: user1Token,
      body: subPayload,
    });
    assert.equal(create2.status, 200);
    assert.equal(create2.json.created, false);

    // Persistence verified
    const subs = await instance.db.getUserPushSubscriptions(user1Id);
    assert.equal(subs.length, 1);

    // User 2 cannot steal user 1's endpoint
    const steal = await api('/api/notifications/subscribe', {
      method: 'POST',
      token: user2Token,
      body: subPayload,
    });
    assert.equal(steal.status, 403);

    // User 2 cannot delete user 1's endpoint
    const unauthDel = await api('/api/notifications/unsubscribe', {
      method: 'POST',
      token: user2Token,
      body: { endpoint: subPayload.endpoint },
    });
    assert.equal(unauthDel.status, 200);
    assert.equal(unauthDel.json.removed, false);

    // User 1 unsubscribes cleanly
    const del = await api('/api/notifications/unsubscribe', {
      method: 'POST',
      token: user1Token,
      body: { endpoint: subPayload.endpoint },
    });
    assert.equal(del.status, 200);
    assert.equal(del.json.removed, true);
    assert.equal((await instance.db.getUserPushSubscriptions(user1Id)).length, 0);
  });

  it('updates and persists notification preferences per user', async () => {
    const putRes = await api('/api/notifications/preferences', {
      method: 'PUT',
      token: user1Token,
      body: { four: false, six: true, wicket: true },
    });
    assert.equal(putRes.status, 200);
    assert.equal((putRes.json.preferences as Record<string, unknown>).four, false);

    const getRes = await api('/api/notifications/preferences', { token: user1Token });
    assert.equal(getRes.status, 200);
    assert.equal((getRes.json.preferences as Record<string, unknown>).four, false);
    assert.equal((getRes.json.preferences as Record<string, unknown>).six, true);
  });

  it('dispatches real push payloads for wicket/six/four/breaks/result, respects preferences, deduplicates, cleans 410s, and never blocks scoring', async () => {
    sentPayloads.length = 0;
    failMode = 'none';

    const mockPush = new PushNotificationService(
      instance.db,
      {
        vapidPublicKey: 'mock-pub',
        vapidPrivateKey: 'mock-priv',
        vapidSubject: 'mailto:test@krikbuzz.live',
      },
      {
        async sendNotification(sub, rawPayload) {
          if (failMode === 'gone') {
            const err = new Error('Subscription expired') as Error & { statusCode?: number };
            err.statusCode = 410;
            throw err;
          }
          if (failMode === 'error') {
            throw new Error('Simulated push outage');
          }
          sentPayloads.push({
            endpoint: sub.endpoint,
            payload: JSON.parse(rawPayload) as Record<string, unknown>,
          });
        },
      },
    );

    await instance.db.upsertPushSubscription({
      userId: user1Id,
      endpoint: 'https://fcm.googleapis.com/fcm/send/mock-device-1',
      p256dh: 'mock-p256dh-key',
      auth: 'mock-auth-key',
      userAgent: 'TestBrowser',
    });

    // Test notification works
    const testRes = await mockPush.sendTestNotification(user1Id, 'demo');
    assert.equal(testRes.sent, 1);
    assert.equal(sentPayloads[0].payload.title, 'Krikbuzz Live');
    const history = async (token: string) => {
      const res = await api('/api/notifications', { token });
      return (res.json.notifications as Array<{ id: number }>).map((event) => event.id);
    };
    assert.ok(testRes.record);
    assert.ok((await history(user1Token)).includes(testRes.record.id));
    assert.ok(!(await history(user2Token)).includes(testRes.record.id));

    // Wicket & Six allowed, Four blocked by user1's preference (four: false)
    const rW = await mockPush.dispatchCricketEvent({
      eventKey: 'evt-unique-wicket-1',
      matchId: 'demo',
      eventType: 'wicket',
      title: 'WICKET!',
      body: 'Virat Kohli is out!',
    });
    assert.equal(rW.created, true);
    assert.equal(rW.delivered, 1);

    // Duplicate event prevented
    const rWDup = await mockPush.dispatchCricketEvent({
      eventKey: 'evt-unique-wicket-1',
      matchId: 'demo',
      eventType: 'wicket',
      title: 'WICKET!',
      body: 'Virat Kohli is out!',
    });
    assert.equal(rWDup.created, false);
    assert.equal(rWDup.skippedReason, 'duplicate');

    const rFour = await mockPush.dispatchCricketEvent({
      eventKey: 'evt-unique-four-1',
      matchId: 'demo',
      eventType: 'four',
      title: 'FOUR!',
      body: 'Excellent boundary by India!',
    });
    assert.equal(rFour.delivered, 0);
    assert.equal(rFour.skippedReason, 'filtered_by_preferences');

    const rSix = await mockPush.dispatchCricketEvent({
      eventKey: 'evt-unique-six-1',
      matchId: 'demo',
      eventType: 'six',
      title: 'SIX!',
      body: 'Massive six by India!',
    });
    assert.equal(rSix.delivered, 1);

    // Simulator push failure MUST NOT interrupt scoring
    failMode = 'error';
    const sim = new BallSimulator(instance.db, instance.bus, instance.ai, 2500, false, mockPush);
    const ball = await sim.deliverBall('demo', { runs: 6 });
    assert.ok(ball.seq > 0);
    await new Promise((r) => setTimeout(r, 80));

    // Match result push
    failMode = 'none';
    const rEnd = await mockPush.dispatchCricketEvent({
      eventKey: 'evt-unique-result-1',
      matchId: 'demo',
      eventType: 'match_result',
      title: 'MATCH RESULT',
      body: 'India won the match!',
    });
    assert.equal(rEnd.delivered, 1);

    // 410 Gone cleans up expired subscription automatically
    failMode = 'gone';
    await mockPush.dispatchCricketEvent({
      eventKey: 'evt-unique-break-1',
      matchId: 'demo',
      eventType: 'innings_break',
      title: 'INNINGS BREAK',
      body: 'India finishes its innings at 185/6.',
    });
    assert.equal((await instance.db.getUserPushSubscriptions(user1Id)).length, 0);
  });

  it('protects simultaneous subscription claims and merges concurrent preference edits', async () => {
    const endpoint = 'https://fcm.googleapis.com/fcm/send/concurrent-claims';
    const results = await Promise.all([user1Token, user2Token].map((token) =>
      api('/api/notifications/subscribe', {
        method: 'POST', token, body: { endpoint, keys: { p256dh: 'mock-application-key', auth: 'mock-secret' } },
      }),
    ));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 403]);
    await Promise.all([
      instance.db.saveNotificationPreferences(user1Id, { wicket: false }),
      instance.db.saveNotificationPreferences(user1Id, { six: false }),
    ]);
    const prefs = await instance.db.getNotificationPreferences(user1Id);
    assert.equal(prefs.wicket, false);
    assert.equal(prefs.six, false);
  });

  it('preserves PWA service worker push and notificationclick handlers', () => {
    const swPath = path.resolve(process.cwd(), 'client', 'public', 'sw.js');
    const sw = fs.readFileSync(swPath, 'utf8');
    assert.match(sw, /addEventListener\('push'/);
    assert.match(sw, /addEventListener\('notificationclick'/);
    assert.match(sw, /showNotification/);
    assert.match(sw, /openWindow/);
  });
});
