import type http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { AppDatabase } from '../db.js';
import type { MatchEventBus } from './bus.js';
import { computeScoreboard } from '../cricket.js';
import type { BallWsMessage, WsEvent } from '../types.js';

interface ClientSession {
  ws: WebSocket;
  matchId: string;
  lastSentSeq: number;
  replaying: boolean;
  buffer: WsEvent[];
  alive: boolean;
}

export class WsHub {
  private readonly wss: WebSocketServer;
  private readonly clientsByMatch = new Map<string, Set<ClientSession>>();
  private readonly unsubscribeBus: () => void;
  private readonly heartbeatTimer: NodeJS.Timeout;

  constructor(
    server: http.Server,
    private readonly db: AppDatabase,
    private readonly bus: MatchEventBus,
  ) {
    this.wss = new WebSocketServer({ noServer: true, perMessageDeflate: false });

    server.on('upgrade', (req, socket, head) => {
      try {
        const url = new URL(req.url ?? '/', 'http://localhost');
        if (url.pathname !== '/ws') {
          socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
          socket.destroy();
          return;
        }
        this.wss.handleUpgrade(req, socket, head, (ws) => {
          void this.handleConnection(ws, url);
        });
      } catch {
        socket.destroy();
      }
    });

    this.unsubscribeBus = this.bus.subscribe((event) => {
      this.broadcast(event);
    });

    this.heartbeatTimer = setInterval(() => {
      for (const sessions of this.clientsByMatch.values()) {
        for (const session of sessions) {
          if (!session.alive) {
            session.ws.terminate();
            sessions.delete(session);
            continue;
          }
          session.alive = false;
          if (session.ws.readyState === WebSocket.OPEN) {
            session.ws.ping();
          }
        }
      }
    }, 25_000);
    this.heartbeatTimer.unref();
  }

  private async handleConnection(ws: WebSocket, url: URL): Promise<void> {
    const matchId = (url.searchParams.get('matchId') ?? 'demo').trim() || 'demo';
    const rawSince = url.searchParams.get('since');
    const parsedSince = rawSince !== null && rawSince !== '' ? Number(rawSince) : null;
    const hasSince = parsedSince !== null && Number.isFinite(parsedSince) && parsedSince >= 0;
    const sinceSeq = hasSince ? Math.floor(parsedSince) : null;

    // Register session IMMEDIATELY with replaying=true so no live event is missed during async MongoDB lookups
    const session: ClientSession = {
      ws,
      matchId,
      lastSentSeq: sinceSeq ?? 0,
      replaying: true,
      buffer: [],
      alive: true,
    };

    let set = this.clientsByMatch.get(matchId);
    if (!set) {
      set = new Set();
      this.clientsByMatch.set(matchId, set);
    }
    set.add(session);

    ws.on('pong', () => {
      session.alive = true;
    });

    ws.on('close', () => {
      this.removeSession(session);
    });

    ws.on('error', () => {
      this.removeSession(session);
    });

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString()) as { type?: string; since?: number };
        if (msg.type === 'ping') {
          this.sendJson(session, { type: 'pong', ts: Date.now() });
        } else if (msg.type === 'sync' && typeof msg.since === 'number' && msg.since >= 0) {
          void this.replaySince(session, Math.floor(msg.since));
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    try {
      const match = await this.db.getMatch(matchId);
      if (!match) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'error', error: `Match '${matchId}' not found.` }));
          ws.close(1008, 'Match not found');
        }
        this.removeSession(session);
        return;
      }

      if (sinceSeq === null) {
        session.lastSentSeq = await this.db.getMaxSeq(matchId);
      }

      // Race-free replay:
      // 1. Live events emitted during DB queries are queued in session.buffer.
      // 2. Deliver every missed ball strictly after sinceSeq in ascending order.
      // 3. Send snapshot, then drain queued live events skipping seq <= lastSentSeq.
      let replayedCount = 0;
      if (sinceSeq !== null) {
        replayedCount = await this.replaySince(session, sinceSeq);
      }

      const [cycleBalls, inningsSummaries] = await Promise.all([
        this.db.getBallsForCycle(matchId, match.currentCycle),
        this.db.getInningsSummariesForCycle(matchId, match.currentCycle),
      ]);
      const scoreboard = computeScoreboard(match, cycleBalls);

      this.sendJson(session, {
        type: 'snapshot',
        matchId,
        replayedCount,
        lastSeq: Math.max(session.lastSentSeq, scoreboard.lastSeq),
        scoreboard,
        inningsSummaries,
      });

      session.replaying = false;
      const queued = session.buffer.splice(0, session.buffer.length);
      for (const ev of queued) {
        this.deliverEvent(session, ev);
      }
    } catch (err) {
      console.error('[WsHub] Connection init error:', err);
      session.replaying = false;
      this.removeSession(session);
      if (ws.readyState === WebSocket.OPEN) {
        ws.close(1011, 'Internal server error');
      }
    }
  }

  private async replaySince(session: ClientSession, sinceSeq: number): Promise<number> {
    const match = await this.db.getMatch(session.matchId);
    if (!match) return 0;

    let cursor = sinceSeq;
    let totalSent = 0;
    const cycleBallsCache = new Map<number, Awaited<ReturnType<AppDatabase['getBallsForCycle']>>>();

    while (session.ws.readyState === WebSocket.OPEN) {
      const missed = await this.db.getBallsSince(session.matchId, cursor, 500);
      if (missed.length === 0) break;

      for (const ball of missed) {
        if (ball.seq <= session.lastSentSeq && cursor === sinceSeq && totalSent > 0) {
          continue;
        }
        let cycleBalls = cycleBallsCache.get(ball.cycle);
        if (!cycleBalls) {
          cycleBalls = await this.db.getBallsForCycle(session.matchId, ball.cycle);
          cycleBallsCache.set(ball.cycle, cycleBalls);
        }
        const ballsUpToNow = cycleBalls.filter((b) => b.seq <= ball.seq);
        const matchView = { ...match, currentCycle: ball.cycle };
        const scoreboard = computeScoreboard(matchView, ballsUpToNow);
        const msg: BallWsMessage = {
          type: 'ball',
          matchId: session.matchId,
          seq: ball.seq,
          ball,
          scoreboard,
        };
        this.sendJson(session, msg);
        session.lastSentSeq = Math.max(session.lastSentSeq, ball.seq);
        cursor = ball.seq;
        totalSent += 1;
      }

      if (missed.length < 500) break;
    }

    return totalSent;
  }

  private broadcast(event: WsEvent): void {
    const serialized = JSON.stringify(event);

    if (event.type === 'live_matches') {
      for (const sessions of this.clientsByMatch.values()) {
        for (const session of sessions) {
          if (session.ws.readyState !== WebSocket.OPEN) {
            sessions.delete(session);
            continue;
          }
          if (!session.replaying) {
            this.deliverEvent(session, event, serialized);
          }
        }
      }
      return;
    }

    const sessions = this.clientsByMatch.get(event.matchId);
    if (!sessions || sessions.size === 0) return;

    for (const session of sessions) {
      if (session.ws.readyState !== WebSocket.OPEN) {
        sessions.delete(session);
        continue;
      }
      if (session.replaying) {
        session.buffer.push(event);
        continue;
      }
      this.deliverEvent(session, event, serialized);
    }
  }

  private deliverEvent(session: ClientSession, event: WsEvent, preSerialized?: string): void {
    if (session.ws.readyState !== WebSocket.OPEN) return;

    if (event.type === 'ball') {
      if (event.seq <= session.lastSentSeq) return;
      session.lastSentSeq = event.seq;
    }

    if (session.ws.bufferedAmount > 1_048_576) {
      return;
    }

    session.ws.send(preSerialized ?? JSON.stringify(event));
  }

  private sendJson(session: ClientSession, payload: unknown): void {
    if (session.ws.readyState === WebSocket.OPEN) {
      session.ws.send(JSON.stringify(payload));
    }
  }

  private removeSession(session: ClientSession): void {
    const set = this.clientsByMatch.get(session.matchId);
    if (!set) return;
    set.delete(session);
    if (set.size === 0) this.clientsByMatch.delete(session.matchId);
  }

  public getClientCount(matchId?: string): number {
    if (matchId) return this.clientsByMatch.get(matchId)?.size ?? 0;
    let total = 0;
    for (const set of this.clientsByMatch.values()) total += set.size;
    return total;
  }

  public async close(): Promise<void> {
    clearInterval(this.heartbeatTimer);
    this.unsubscribeBus();
    for (const set of this.clientsByMatch.values()) {
      for (const session of set) {
        session.ws.close(1001, 'Server shutting down');
      }
    }
    this.clientsByMatch.clear();
    await new Promise<void>((resolve) => this.wss.close(() => resolve()));
  }
}
