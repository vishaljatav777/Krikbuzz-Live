import WebSocket from 'ws';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { loadConfig } from '../config.js';
import { createApp } from '../app.js';

/**
 * Two-instance Redis Pub/Sub verification test (G1):
 * Boots app-1 and app-2 sharing one MongoDB database and REDIS_URL.
 * Verifies:
 *  1. Ball triggered on app-1 broadcasts to client on app-2 (and app-1) with zero duplicates.
 *  2. Client disconnected from app-1 reconnects to app-2 with ?since=<seq> and receives
 *     every missed ball in strictly ascending order.
 *
 * Usage:
 *   REDIS_URL=redis://127.0.0.1:6379 npm run test:redis
 */

function openWs(url: string) {
  return new Promise<{
    ws: WebSocket;
    balls: number[];
    waitForBall: (seq: number, timeoutMs?: number) => Promise<void>;
    waitForSnapshot: (timeoutMs?: number) => Promise<void>;
    close: () => Promise<void>;
  }>((resolve, reject) => {
    const ws = new WebSocket(url);
    const balls: number[] = [];
    const waiters: Array<() => void> = [];
    let gotSnapshot = false;

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString()) as { type?: string; seq?: number };
      if (msg.type === 'ball' && typeof msg.seq === 'number') balls.push(msg.seq);
      if (msg.type === 'snapshot') gotSnapshot = true;
      waiters.forEach((fn) => fn());
    });

    const waitForBall = (seq: number, timeoutMs = 4000) =>
      new Promise<void>((res, rej) => {
        if (balls.includes(seq)) {
          res();
          return;
        }
        const timer = setTimeout(() => rej(new Error(`Timed out waiting for ball seq=${seq}`)), timeoutMs);
        waiters.push(() => {
          if (balls.includes(seq)) {
            clearTimeout(timer);
            res();
          }
        });
      });

    const waitForSnapshot = (timeoutMs = 4000) =>
      new Promise<void>((res, rej) => {
        if (gotSnapshot) {
          res();
          return;
        }
        const timer = setTimeout(() => rej(new Error('Timed out waiting for snapshot')), timeoutMs);
        waiters.push(() => {
          if (gotSnapshot) {
            clearTimeout(timer);
            res();
          }
        });
      });

    const close = () =>
      new Promise<void>((res) => {
        if (ws.readyState === WebSocket.CLOSED) return res();
        ws.once('close', () => res());
        ws.close();
      });

    ws.once('open', () => resolve({ ws, balls, waitForBall, waitForSnapshot, close }));
    ws.once('error', reject);
  });
}

async function main(): Promise<void> {
  const redisUrl = (process.env.REDIS_URL ?? '').trim();
  if (!redisUrl) {
    console.log(
      '[RedisScaleTest] SKIPPED: REDIS_URL is not set. Run with REDIS_URL=redis://127.0.0.1:6379 npm run test:redis (or docker compose up redis).',
    );
    return;
  }

  const mongo = await MongoMemoryServer.create();
  const baseOverrides = {
    port: 0,
    mongodbUri: mongo.getUri(),
    mongodbDbName: `krikbuzz_redis_test_${Date.now()}`,
    redisUrl,
    simulatorEnabled: false,
    geminiApiKey: '',
    groqApiKey: '',
    openRouterApiKey: '',
    adminEmail: 'admin@redis.test',
    adminPassword: 'RedisTestPassword!',
  };

  const app1 = await createApp(loadConfig({ ...baseOverrides, instanceId: 'test-app-1' }));
  const app2 = await createApp(loadConfig({ ...baseOverrides, instanceId: 'test-app-2' }));

  try {
    await Promise.all([
      app1.bus.waitUntilReady(5000),
      app2.bus.waitUntilReady(5000),
      new Promise<void>((r) => app1.server.listen(0, '127.0.0.1', () => r())),
      new Promise<void>((r) => app2.server.listen(0, '127.0.0.1', () => r())),
    ]);

    const port1 = (app1.server.address() as { port: number }).port;
    const port2 = (app2.server.address() as { port: number }).port;

    const loginRes = await fetch(`http://127.0.0.1:${port1}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@redis.test', password: 'RedisTestPassword!' }),
    }).then((r) => r.json() as Promise<{ token: string }>);

    const c1 = await openWs(`ws://127.0.0.1:${port1}/ws?matchId=demo`);
    const c2 = await openWs(`ws://127.0.0.1:${port2}/ws?matchId=demo`);

    // Deliver ball seq=1 on app-1 -> both app-1 and app-2 must receive it exactly once
    await fetch(`http://127.0.0.1:${port1}/api/matches/demo/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginRes.token}` },
      body: JSON.stringify({ runs: 4 }),
    });

    await Promise.all([c1.waitForBall(1), c2.waitForBall(1)]);
    assert.deepEqual(c1.balls, [1]);
    assert.deepEqual(c2.balls, [1]);
    console.log('[RedisScaleTest] PASS: Cross-instance fan-out delivered seq=1 to app-1 & app-2 with zero duplicates.');

    // Disconnect c2, deliver seq=2,3,4 on app-1, then reconnect c2 to app-2 with ?since=1
    await c2.close();
    for (const runs of [1, 6, 0]) {
      await fetch(`http://127.0.0.1:${port1}/api/matches/demo/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${loginRes.token}` },
        body: JSON.stringify({ runs }),
      });
    }

    const c2Re = await openWs(`ws://127.0.0.1:${port2}/ws?matchId=demo&since=1`);
    await c2Re.waitForSnapshot();
    assert.deepEqual(c2Re.balls, [2, 3, 4]);
    console.log('[RedisScaleTest] PASS: Cross-instance reconnect replay (?since=1) on app-2 delivered [2, 3, 4].');

    await Promise.all([c1.close(), c2Re.close()]);
  } finally {
    await new Promise<void>((r) => app1.server.close(() => r()));
    await new Promise<void>((r) => app2.server.close(() => r()));
    await Promise.all([app1.close(), app2.close()]);
    await mongo.stop();
  }
}

main().catch((err) => {
  console.error('[RedisScaleTest] FAILED:', err instanceof Error ? err.message : err);
  process.exit(1);
});
