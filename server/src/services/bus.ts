import { Redis } from 'ioredis';
import type { WsEvent } from '../types.js';

export type EventHandler = (event: WsEvent) => void;

const CHANNEL = 'krikbuzz:events';

export class MatchEventBus {
  private pub: Redis | null = null;
  private sub: Redis | null = null;
  private readonly handlers = new Set<EventHandler>();
  public readonly mode: 'redis' | 'memory';
  private ready = false;

  constructor(private readonly redisUrl: string, private readonly instanceId: string) {
    this.mode = redisUrl ? 'redis' : 'memory';

    if (redisUrl) {
      this.initRedis(redisUrl);
    } else {
      this.ready = true;
    }
  }

  private initRedis(redisUrl: string): void {
    try {
      this.pub = new Redis(redisUrl, {
        maxRetriesPerRequest: 2,
        lazyConnect: false,
      });
      this.sub = new Redis(redisUrl, {
        maxRetriesPerRequest: 2,
        lazyConnect: false,
      });

      this.pub.on('error', (err) => {
        console.error(`[EventBus:${this.instanceId}] Redis pub error:`, err.message);
      });
      this.sub.on('error', (err) => {
        console.error(`[EventBus:${this.instanceId}] Redis sub error:`, err.message);
      });

      this.sub.subscribe(CHANNEL, (err) => {
        if (err) {
          console.error(`[EventBus:${this.instanceId}] Failed to subscribe:`, err.message);
        } else {
          this.ready = true;
          console.log(`[EventBus:${this.instanceId}] Subscribed to Redis channel ${CHANNEL}`);
        }
      });

      this.sub.on('message', (_channel, message) => {
        try {
          const event = JSON.parse(message) as WsEvent;
          this.dispatchLocal(event);
        } catch {
          // ignore malformed messages
        }
      });
    } catch (err) {
      console.error(`[EventBus:${this.instanceId}] Redis init error, falling back to memory:`, err);
      this.pub = null;
      this.sub = null;
      this.ready = true;
    }
  }

  public isReady(): boolean {
    return this.ready;
  }

  public async waitUntilReady(timeoutMs = 5000): Promise<boolean> {
    if (this.ready && (!this.pub || this.pub.status === 'ready')) return true;
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (this.ready && (!this.pub || this.pub.status === 'ready')) return true;
      await new Promise((r) => setTimeout(r, 50));
    }
    return this.ready;
  }

  public subscribe(handler: EventHandler): () => void {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }

  public publish(event: WsEvent): void {
    if (this.pub && this.pub.status === 'ready') {
      void this.pub.publish(CHANNEL, JSON.stringify(event)).catch(() => {
        // Fallback to local delivery if Redis momentarily drops
        this.dispatchLocal(event);
      });
      return;
    }
    this.dispatchLocal(event);
  }

  private dispatchLocal(event: WsEvent): void {
    for (const handler of this.handlers) {
      try {
        handler(event);
      } catch (err) {
        console.error(`[EventBus:${this.instanceId}] Handler error:`, err);
      }
    }
  }

  public async close(): Promise<void> {
    this.handlers.clear();
    if (this.pub) await this.pub.quit().catch(() => undefined);
    if (this.sub) await this.sub.quit().catch(() => undefined);
  }
}
