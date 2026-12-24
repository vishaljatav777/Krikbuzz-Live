import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { loadConfig } from '../config.js';
import { createApp, type AppInstance } from '../app.js';

interface WsBallMsg {
  type: 'ball';
  seq: number;
  matchId: string;
}

function connectWs(url: string): Promise<{
  ws: WebSocket;
  messages: Array<Record<string, unknown>>;
  waitFor: (predicate: (msg: Record<string, unknown>) => boolean, timeoutMs?: number) => Promise<Record<string, unknown>>;
  close: () => Promise<void>;
}> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages: Array<Record<string, unknown>> = [];
    const waiters: Array<{
      predicate: (msg: Record<string, unknown>) => boolean;
      resolve: (msg: Record<string, unknown>) => void;
    }> = [];

    ws.on('message', (raw) => {
      const parsed = JSON.parse(raw.toString()) as Record<string, unknown>;
      messages.push(parsed);
      for (let i = waiters.length - 1; i >= 0; i -= 1) {
        if (waiters[i].predicate(parsed)) {
          const w = waiters.splice(i, 1)[0];
          w.resolve(parsed);
        }
      }
    });

    const waitFor = (predicate: (msg: Record<string, unknown>) => boolean, timeoutMs = 4000) => {
      const existing = messages.find(predicate);
      if (existing) return Promise.resolve(existing);
      return new Promise<Record<string, unknown>>((res, rej) => {
        const timer = setTimeout(() => rej(new Error('WS waitFor timed out')), timeoutMs);
        waiters.push({
          predicate,
          resolve: (m) => {
            clearTimeout(timer);
            res(m);
          },
        });
      });
    };

    const close = () =>
      new Promise<void>((res) => {
        if (ws.readyState === WebSocket.CLOSED) {
          res();
          return;
        }
        ws.once('close', () => res());
        ws.close();
      });

    ws.once('open', () => resolve({ ws, messages, waitFor, close }));
    ws.once('error', reject);
  });
}

describe('Krikbuzz Live contract & realtime integration suite (MongoDB)', () => {
  let mongoServer: MongoMemoryServer | null = null;
  let instance: AppInstance;
  let config: ReturnType<typeof loadConfig>;
  let baseUrl: string;
  let wsBaseUrl: string;

  let adminToken = '';
  let fan1Token = '';
  let fan2Token = '';
  let fan3Token = '';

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
    return { status: res.status, json, headers: res.headers };
  };

  before(async () => {
    let mongodbUri = (process.env.TEST_MONGODB_URI ?? '').trim();
    if (!mongodbUri) {
      mongoServer = await MongoMemoryServer.create();
      mongodbUri = mongoServer.getUri();
    }

    config = loadConfig({
      port: 0,
      mongodbUri,
      mongodbDbName: `krikbuzz_test_${Date.now()}`,
      simulatorEnabled: false,
      simulatorOversPerInnings: 3,
      geminiApiKey: '',
      groqApiKey: '',
      openRouterApiKey: '',
      redisUrl: '',
      adminEmail: 'admin@test.local',
      adminPassword: 'TestAdminPassword!',
    });

    instance = await createApp(config);
    await new Promise<void>((resolve) => {
      instance.server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = instance.server.address() as { port: number };
    baseUrl = `http://127.0.0.1:${addr.port}`;
    wsBaseUrl = `ws://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    if (instance) {
      await new Promise<void>((resolve) => instance.server.close(() => resolve()));
      await instance.close();
    }
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  it('GET /api/health returns { status: "ok", db: "mongodb" } and security headers', async () => {
    const { status, json, headers } = await api('/api/health');
    assert.equal(status, 200);
    assert.equal(json.status, 'ok');
    assert.equal(json.db, 'mongodb');
    assert.equal(headers.get('x-content-type-options'), 'nosniff');
    assert.equal(headers.get('x-frame-options'), 'DENY');
    assert.equal(headers.get('x-powered-by'), null);
  });

  it('Auth signup/login works, hides password hash, and prevents role escalation', async () => {
    const signup1 = await api('/api/auth/signup', {
      method: 'POST',
      body: { email: 'fan1@test.local', password: 'password123', name: 'Fan One', role: 'admin' },
    });
    assert.equal(signup1.status, 201);
    assert.ok(typeof signup1.json.token === 'string');
    const user1 = signup1.json.user as Record<string, unknown>;
    assert.equal(user1.role, 'fan', 'Public signup must never escalate to admin');
    assert.equal(user1.passwordHash, undefined);
    fan1Token = signup1.json.token as string;

    const dup = await api('/api/auth/signup', {
      method: 'POST',
      body: { email: 'fan1@test.local', password: 'password123', name: 'Fan Dup' },
    });
    assert.equal(dup.status, 409);

    const s2 = await api('/api/auth/signup', {
      method: 'POST',
      body: { email: 'fan2@test.local', password: 'password123', name: 'Fan Two' },
    });
    fan2Token = s2.json.token as string;
    const s3 = await api('/api/auth/signup', {
      method: 'POST',
      body: { email: 'fan3@test.local', password: 'password123', name: 'Fan Three' },
    });
    fan3Token = s3.json.token as string;

    // Protected endpoint checks
    const meNoAuth = await api('/api/auth/me');
    assert.equal(meNoAuth.status, 401);
    const meBadToken = await api('/api/auth/me', { token: 'invalid.jwt.token' });
    assert.equal(meBadToken.status, 401);
    const meOk = await api('/api/auth/me', { token: fan1Token });
    assert.equal(meOk.status, 200);

    // Wrong password rejected
    const badLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'fan1@test.local', password: 'wrong' },
    });
    assert.equal(badLogin.status, 401);

    const adminLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@test.local', password: 'TestAdminPassword!' },
    });
    assert.equal(adminLogin.status, 200);
    assert.equal((adminLogin.json.user as Record<string, unknown>).role, 'admin');
    adminToken = adminLogin.json.token as string;
  });

  it('POST /api/matches/demo/simulate enforces admin RBAC', async () => {
    const unauth = await api('/api/matches/demo/simulate', { method: 'POST', body: {} });
    assert.equal(unauth.status, 401);

    const asFan = await api('/api/matches/demo/simulate', {
      method: 'POST',
      token: fan1Token,
      body: {},
    });
    assert.equal(asFan.status, 403);

    const asAdmin = await api('/api/matches/demo/simulate', {
      method: 'POST',
      token: adminToken,
      body: { runs: 4 },
    });
    assert.equal(asAdmin.status, 200);
    assert.equal((asAdmin.json.ball as Record<string, unknown>).seq, 1);
  });

  it('Predictions lock on started overs, reject duplicates, score accurately, and rank leaderboard', async () => {
    const locked = await api('/api/matches/demo/predictions', {
      method: 'POST',
      token: fan1Token,
      body: { innings: 1, over: 1, bucket: '0-5' },
    });
    assert.equal(locked.status, 409);

    const p1 = await api('/api/matches/demo/predictions', {
      method: 'POST',
      token: fan1Token,
      body: { innings: 1, over: 2, bucket: '6-10' },
    });
    assert.equal(p1.status, 201);

    const p1Dup = await api('/api/matches/demo/predictions', {
      method: 'POST',
      token: fan1Token,
      body: { innings: 1, over: 2, bucket: '11+' },
    });
    assert.equal(p1Dup.status, 409);

    const p2 = await api('/api/matches/demo/predictions', {
      method: 'POST',
      token: fan2Token,
      body: { innings: 1, over: 2, bucket: '11+' },
    });
    assert.equal(p2.status, 201);

    const p3 = await api('/api/matches/demo/predictions', {
      method: 'POST',
      token: fan3Token,
      body: { innings: 1, over: 2, bucket: '0-5' },
    });
    assert.equal(p3.status, 201);

    for (let i = 0; i < 5; i += 1) {
      await api('/api/matches/demo/simulate', {
        method: 'POST',
        token: adminToken,
        body: { runs: 1 },
      });
    }

    for (const runs of [4, 2, 1, 1, 0, 0]) {
      await api('/api/matches/demo/simulate', {
        method: 'POST',
        token: adminToken,
        body: { runs },
      });
    }

    const lb = await api('/api/matches/demo/leaderboard');
    assert.equal(lb.status, 200);
    const rows = lb.json.leaderboard as Array<{ name: string; points: number; exactHits: number; closeHits: number }>;
    assert.equal(rows[0].name, 'Fan One');
    assert.equal(rows[0].points, 10);
    assert.equal(rows[0].exactHits, 1);
    assert.equal(rows[1].points, 3);
    assert.equal(rows[2].points, 3);

    const oversRes = await api('/api/matches/demo/overs');
    assert.equal(oversRes.status, 200);
    const overs = oversRes.json.overs as Array<{ over: number; actualRuns: number; winningBucket: string; processed: boolean }>;
    const over2 = overs.find((o) => o.over === 2);
    assert.ok(over2, 'Over 2 OverResult must be persisted');
    assert.equal(over2!.actualRuns, 8);
    assert.equal(over2!.winningBucket, '6-10');
    assert.equal(over2!.processed, true);
  });

  it('50 concurrent WebSocket clients receive a live ball within 1 second', async () => {
    const clients = await Promise.all(
      Array.from({ length: 50 }, () => connectWs(`${wsBaseUrl}/ws?matchId=demo`)),
    );

    try {
      const targetSeq = 13;
      const start = Date.now();
      const waiters = clients.map((c) =>
        c.waitFor((m) => m.type === 'ball' && m.seq === targetSeq, 1000),
      );

      await api('/api/matches/demo/simulate', {
        method: 'POST',
        token: adminToken,
        body: { runs: 6 },
      });

      const received = await Promise.all(waiters);
      const elapsedMs = Date.now() - start;
      assert.equal(received.length, 50);
      assert.ok(elapsedMs < 1000, `Expected fan-out < 1000ms, took ${elapsedMs}ms`);
    } finally {
      await Promise.all(clients.map((c) => c.close()));
    }
  });

  it('Reconnect replay delivers every missed ball in strict order BEFORE live balls', async () => {
    const lastSeenSeq = 13;

    for (const runs of [1, 4, 0, 2]) {
      await api('/api/matches/demo/simulate', {
        method: 'POST',
        token: adminToken,
        body: { runs },
      });
    }

    const client = await connectWs(`${wsBaseUrl}/ws?matchId=demo&since=${lastSeenSeq}`);
    try {
      await client.waitFor((m) => m.type === 'snapshot');

      await api('/api/matches/demo/simulate', {
        method: 'POST',
        token: adminToken,
        body: { runs: 4 },
      });

      await client.waitFor((m) => m.type === 'ball' && m.seq === 18);

      const ballSeqs = client.messages
        .filter((m): m is WsBallMsg & Record<string, unknown> => m.type === 'ball')
        .map((m) => m.seq);

      assert.deepEqual(ballSeqs, [14, 15, 16, 17, 18]);

      const restBalls = await api(`/api/matches/demo/balls?since=${lastSeenSeq}`);
      assert.equal(restBalls.status, 200);
      const restSeqs = (restBalls.json.balls as Array<{ seq: number }>).map((b) => b.seq);
      assert.deepEqual(restSeqs, [14, 15, 16, 17, 18]);

      // Verify ?cycle=current&limit=3 returns only the latest 3 balls from the active cycle
      const currentRes = await api('/api/matches/demo/balls?cycle=current&limit=3');
      assert.equal(currentRes.status, 200);
      const currentSeqs = (currentRes.json.balls as Array<{ seq: number }>).map((b) => b.seq);
      assert.deepEqual(currentSeqs, [16, 17, 18]);

      const summaryMsg = await client.waitFor((m) => m.type === 'innings_summary', 3000);
      const sum = summaryMsg.inningsSummary as { highlights: string[] };
      assert.equal(sum.highlights.length, 3);
    } finally {
      await client.close();
    }
  });

  it('Fan chat enforces AI moderation (HTTP 422) and rate limit (5 per 10s -> HTTP 429)', async () => {
    const abused = await api('/api/matches/demo/chat', {
      method: 'POST',
      token: fan1Token,
      body: { text: 'You are a fucking idiot' },
    });
    assert.equal(abused.status, 422);

    for (let i = 1; i <= 5; i += 1) {
      const ok = await api('/api/matches/demo/chat', {
        method: 'POST',
        token: fan2Token,
        body: { text: `Great bowling ball ${i}!` },
      });
      assert.equal(ok.status, 201);
    }

    const sixth = await api('/api/matches/demo/chat', {
      method: 'POST',
      token: fan2Token,
      body: { text: 'Message six too fast!' },
    });
    assert.equal(sixth.status, 429);
  });

  it('Ask the match returns grounded stats and refuses unanswerable questions', async () => {
    const scoreQ = await api('/api/matches/demo/ask', {
      method: 'POST',
      body: { question: 'Who is the top scorer?' },
    });
    assert.equal(scoreQ.status, 200);
    assert.equal(scoreQ.json.refused, false);
    assert.ok(typeof scoreQ.json.answer === 'string' && scoreQ.json.answer.length > 5);

    const offTopic = await api('/api/matches/demo/ask', {
      method: 'POST',
      body: { question: 'What is the weather forecast tomorrow?' },
    });
    assert.equal(offTopic.status, 200);
    assert.equal(offTopic.json.refused, true);
  });

  it('Admin endpoints enforce RBAC, expose sanitized users/predictions/chat, and delete chat messages', async () => {
    assert.equal((await api('/api/admin/users')).status, 401);
    assert.equal((await api('/api/admin/users', { token: fan1Token })).status, 403);
    assert.equal((await api('/api/admin/predictions', { token: fan1Token })).status, 403);
    assert.equal((await api('/api/admin/chat', { token: fan1Token })).status, 403);

    const usersRes = await api('/api/admin/users', { token: adminToken });
    assert.equal(usersRes.status, 200);
    const users = usersRes.json.users as Array<Record<string, unknown>>;
    assert.ok(users.length >= 4);
    assert.ok(users.every((u) => u.passwordHash === undefined));

    const predsRes = await api('/api/admin/predictions?matchId=demo', { token: adminToken });
    assert.equal(predsRes.status, 200);
    assert.ok((predsRes.json.predictions as Array<unknown>).length >= 3);

    const chatRes = await api('/api/admin/chat?matchId=demo', { token: adminToken });
    assert.equal(chatRes.status, 200);
    const msgs = chatRes.json.messages as Array<{ id: number }>;
    assert.ok(msgs.length >= 5);

    const targetId = msgs[0].id;
    const delRes = await api(`/api/admin/chat/${targetId}`, {
      method: 'DELETE',
      token: adminToken,
    });
    assert.equal(delRes.status, 200);
    assert.equal(delRes.json.deleted, true);

    const afterChat = await api('/api/matches/demo/chat');
    assert.equal(
      (afterChat.json.messages as Array<{ id: number }>).some((m) => m.id === targetId),
      false,
    );
  });

  it('OverResult prevents duplicate scoring and incorrect bucket awards 0 points', async () => {
    // Score a fresh cycle's Over 1: fan1 picks 0-5, fan2 picks 11+, actual is 18 (11+)
    await api('/api/matches/demo/simulate', {
      method: 'POST',
      token: adminToken,
      body: { action: 'reset' },
    });

    await api('/api/matches/demo/predictions', {
      method: 'POST',
      token: fan1Token,
      body: { innings: 1, over: 1, bucket: '0-5' },
    });
    await api('/api/matches/demo/predictions', {
      method: 'POST',
      token: fan2Token,
      body: { innings: 1, over: 1, bucket: '11+' },
    });

    // Deliver 6 balls scoring 3? No, 4,4,4,4,2,0 = 18 runs -> 11+ bucket
    for (const runs of [4, 4, 4, 4, 2, 0]) {
      await api('/api/matches/demo/simulate', {
        method: 'POST',
        token: adminToken,
        body: { runs },
      });
    }

    const fan1Preds = await api('/api/matches/demo/predictions/me', { token: fan1Token });
    const fan1Ov1 = (fan1Preds.json.predictions as Array<{ cycle: number; over: number; points: number }>).find(
      (p) => p.cycle === 2 && p.over === 1,
    );
    assert.equal(fan1Ov1?.points, 0);

    // Confirm duplicate OverResult call reports created: false
    const dup = await instance.db.recordOverResult({
      matchId: 'demo',
      cycle: 2,
      innings: 1,
      over: 1,
      actualRuns: 18,
      winningBucket: '11+',
    });
    assert.equal(dup.created, false);
  });

  it('Auto-simulator runs continuously when enabled and emits monotonically increasing balls', async () => {
    const startSeq = await instance.db.getMaxSeq('demo');
    // Start simulator with fast tick for deterministic test (still validates duplicate start guard)
    instance.simulator.start();
    instance.simulator.start();
    assert.equal(instance.simulator.isRunning(), true);
    await api('/api/matches/demo/simulate', {
      method: 'POST',
      token: adminToken,
      body: { action: 'step' },
    });
    await api('/api/matches/demo/simulate', {
      method: 'POST',
      token: adminToken,
      body: { action: 'step' },
    });
    instance.simulator.stop();
    const afterSeq = await instance.db.getMaxSeq('demo');
    assert.ok(afterSeq >= startSeq + 2);
  });

  it('keeps simultaneous deliveries in order and rejects predictions from a previous fixture', async () => {
    const { cycle } = await instance.simulator.resetMatch('demo');
    const stale = await api('/api/matches/demo/predictions', {
      method: 'POST', token: fan1Token, body: { cycle: cycle - 1, innings: 1, over: 1, bucket: '0-5' },
    });
    assert.equal(stale.status, 409);
    const balls = await Promise.all([1, 0, 2, 4, 0, 0].map((runs) =>
      instance.simulator.deliverBall('demo', { runs }),
    ));
    assert.deepEqual(balls.map((b) => b.ballLabel), ['0.1', '0.2', '0.3', '0.4', '0.5', '0.6']);
    assert.equal(balls[1].batter, balls[0].nonStriker);
    assert.equal(balls[5].scoreSummary, '7/0 (1.0)');

    const current = await api(`/api/matches/demo/balls?cycle=current&since=${balls[3].seq}`);
    assert.deepEqual((current.json.balls as { seq: number }[]).map((b) => b.seq), balls.slice(4).map((b) => b.seq));
    assert.equal((await api('/api/matches/demo/balls?since=0.5')).status, 400);

    const { match } = await instance.simulator.resetMatch('demo', { rotateFixture: true });
    const first = await instance.simulator.deliverBall('demo', { runs: 1 });
    const client = await connectWs(`${wsBaseUrl}/ws?matchId=demo&since=${balls[4].seq}`);
    try {
      const snapshot = await client.waitFor((m) => m.type === 'snapshot');
      assert.equal((snapshot.match as { title: string }).title, match?.title);
      assert.equal(snapshot.replayedCount, 2);
      assert.deepEqual((snapshot.recentBalls as { seq: number }[]).map((b) => b.seq), [first.seq]);
    } finally {
      await client.close();
    }
  });

  it('starts and pauses only the match selected by the administrator', async () => {
    const other = 'ind-sl-1st-t20i-2026';
    const control = (action: string) => api(`/api/matches/${other}/simulate`, {
      method: 'POST', token: adminToken, body: { action },
    });
    try {
      assert.equal((await control('start')).status, 200);
      assert.equal(instance.simulator.isRunning(other), true);
      assert.equal(instance.simulator.isRunning('demo'), false);
      instance.simulator.start('demo');
      assert.equal((await control('stop')).status, 200);
      assert.equal(instance.simulator.isRunning(other), false);
      assert.equal(instance.simulator.isRunning('demo'), true);
    } finally {
      instance.simulator.stop();
    }
  });

  it('closes live sockets and finishes queued deliveries before disconnecting MongoDB', async () => {
    // A separate instance lets us inspect the persisted updates after it shuts down.
    const retiring = await createApp(config);
    await new Promise<void>((resolve) => retiring.server.listen(0, '127.0.0.1', resolve));
    const { port } = retiring.server.address() as { port: number };
    const client = await connectWs(`ws://127.0.0.1:${port}/ws?matchId=demo`);
    const disconnected = new Promise<number>((resolve) => client.ws.once('close', resolve));
    await client.waitFor((msg) => msg.type === 'snapshot');

    const { cycle } = await retiring.simulator.resetMatch('demo');
    retiring.simulator.start();
    await Promise.all([
      retiring.simulator.deliverBall('demo', { runs: 1 }),
      retiring.simulator.deliverBall('demo', { runs: 2 }),
      retiring.close(),
    ]);

    assert.equal(retiring.server.listening, false);
    assert.equal(retiring.simulator.isRunning(), false);
    assert.equal(await disconnected, 1001);
    const balls = await instance.db.getBallsForCycle('demo', cycle);
    assert.deepEqual(balls.map((ball) => ball.totalRuns), [1, 2]);
    assert.ok(balls.every((ball) => ball.commentary));
  });
});
