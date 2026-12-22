import WebSocket from 'ws';

/**
 * Live-link realtime evaluation test:
 * Connects 50 concurrent WebSocket clients to /ws?matchId=demo and verifies
 * every client receives the next ball within 1,000 ms, then tests reconnect replay.
 *
 * Usage:
 *   npm run test:load
 *   TARGET_URL=https://your-live-app.onrender.com npm run test:load
 */

const TARGET_URL = (process.env.TARGET_URL ?? 'http://127.0.0.1:3000').replace(/\/+$/, '');
const CLIENT_COUNT = Math.max(1, Number(process.env.CLIENT_COUNT ?? 50));
const TIMEOUT_MS = Math.max(2000, Number(process.env.LOAD_TIMEOUT_MS ?? 12000));
const WS_URL = TARGET_URL.replace(/^http/i, 'ws') + '/ws?matchId=demo';

interface ClientResult {
  index: number;
  seq: number;
  receivedAt: number;
}

async function main(): Promise<void> {
  console.log(`[LoadTest] Target: ${TARGET_URL}`);
  const health = await fetch(`${TARGET_URL}/api/health`).then((r) => r.json());
  console.log(`[LoadTest] Health:`, JSON.stringify(health));

  console.log(`[LoadTest] Opening ${CLIENT_COUNT} concurrent WebSocket clients...`);
  const sockets: WebSocket[] = [];
  const results = new Map<number, ClientResult[]>();
  const firstSeenBySeq = new Map<number, number>();

  await Promise.all(
    Array.from({ length: CLIENT_COUNT }, (_, idx) =>
      new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(WS_URL);
        sockets.push(ws);
        ws.on('open', () => resolve());
        ws.on('error', (err) => reject(err));
        ws.on('message', (raw) => {
          try {
            const msg = JSON.parse(raw.toString()) as { type?: string; seq?: number };
            if (msg.type === 'ball' && typeof msg.seq === 'number') {
              const now = Date.now();
              if (!firstSeenBySeq.has(msg.seq)) firstSeenBySeq.set(msg.seq, now);
              const list = results.get(msg.seq) ?? [];
              list.push({ index: idx, seq: msg.seq, receivedAt: now });
              results.set(msg.seq, list);
            }
          } catch {
            // ignore
          }
        });
      }),
    ),
  );

  console.log(`[LoadTest] All ${CLIENT_COUNT} clients connected. Waiting for next live ball...`);

  const targetSeq = await new Promise<number>((resolve, reject) => {
    const start = Date.now();
    const timer = setInterval(() => {
      for (const [seq, list] of results.entries()) {
        if (list.length >= CLIENT_COUNT) {
          clearInterval(timer);
          resolve(seq);
          return;
        }
      }
      if (Date.now() - start > TIMEOUT_MS) {
        clearInterval(timer);
        reject(
          new Error(
            `Timed out waiting for all ${CLIENT_COUNT} clients to receive a ball (ensure simulator is running).`,
          ),
        );
      }
    }, 50);
  });

  const deliveries = results.get(targetSeq)!;
  const firstAt = firstSeenBySeq.get(targetSeq)!;
  const lastAt = Math.max(...deliveries.map((d) => d.receivedAt));
  const spreadMs = lastAt - firstAt;

  console.log(
    `[LoadTest] PASS: seq=${targetSeq} delivered to ${deliveries.length}/${CLIENT_COUNT} clients (fan-out spread: ${spreadMs} ms)`,
  );
  if (spreadMs >= 1000) {
    throw new Error(`Fan-out spread ${spreadMs}ms exceeded 1000ms SLA!`);
  }

  // Test reconnect replay
  const replaySince = Math.max(0, targetSeq - 3);
  const replayedSeqs = await new Promise<number[]>((resolve, reject) => {
    const ws = new WebSocket(`${WS_URL}&since=${replaySince}`);
    const seqs: number[] = [];
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error('Replay test timed out'));
    }, 6000);
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString()) as { type?: string; seq?: number };
      if (msg.type === 'ball' && typeof msg.seq === 'number') seqs.push(msg.seq);
      if (msg.type === 'snapshot') {
        clearTimeout(timer);
        ws.close();
        resolve(seqs);
      }
    });
    ws.on('error', reject);
  });

  const strictlyAsc = replayedSeqs.every((s, i) => s > replaySince && (i === 0 || s > replayedSeqs[i - 1]));
  if (!strictlyAsc || replayedSeqs.length === 0) {
    throw new Error(`Replay ordering check failed for since=${replaySince}: ${JSON.stringify(replayedSeqs)}`);
  }
  console.log(
    `[LoadTest] PASS: Reconnect replay (?since=${replaySince}) received ${replayedSeqs.length} ordered balls: [${replayedSeqs.join(', ')}]`,
  );

  for (const ws of sockets) ws.close();
}

main().catch((err) => {
  console.error('[LoadTest] FAILED:', err instanceof Error ? err.message : err);
  process.exit(1);
});
