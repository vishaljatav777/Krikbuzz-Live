import * as webPush from 'web-push';
import type { AppDatabase } from '../db.js';
import type {
  NotificationEventType,
  NotificationPreferences,
  NotificationRecord,
  PushPayload,
  PushSubscriptionRecord,
} from '../types.js';

export interface PushSender {
  sendNotification(
    sub: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload: string,
  ): Promise<unknown>;
}

export interface PushConfig {
  vapidPublicKey: string;
  vapidPrivateKey: string;
  vapidSubject: string;
}

export interface CricketNotificationEvent {
  eventKey: string;
  matchId: string;
  eventType: NotificationEventType;
  title: string;
  body: string;
  url?: string;
}

export function preferenceAllowsEvent(
  prefs: NotificationPreferences,
  eventType: NotificationEventType,
): boolean {
  switch (eventType) {
    case 'wicket':
      return prefs.wicket;
    case 'six':
      return prefs.six;
    case 'four':
      return prefs.four;
    case 'match_start':
      return prefs.matchStart;
    case 'innings_break':
    case 'second_innings_start':
      return prefs.inningsBreak;
    case 'match_result':
      return prefs.matchResult;
    case 'test':
      return true;
    default:
      return false;
  }
}

export function isExpiredPushError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const code = (err as { statusCode?: unknown }).statusCode;
  return code === 404 || code === 410;
}

export class PushNotificationService {
  private readonly configured: boolean;
  private readonly sender: PushSender;

  constructor(
    private readonly db: AppDatabase,
    private readonly config: PushConfig,
    customSender?: PushSender,
  ) {
    if (customSender) {
      this.sender = customSender;
      this.configured = true;
      return;
    }

    this.configured = Boolean(config.vapidPublicKey && config.vapidPrivateKey);
    if (this.configured) {
      webPush.setVapidDetails(
        config.vapidSubject || 'mailto:admin@krikbuzz.live',
        config.vapidPublicKey,
        config.vapidPrivateKey,
      );
    }
    this.sender = {
      sendNotification: (sub, payload) =>
        webPush.sendNotification(sub, payload, { TTL: 60 * 60 }),
    };
  }

  public isConfigured(): boolean {
    return this.configured;
  }

  public getPublicKey(): string {
    return this.config.vapidPublicKey;
  }

  private buildPayload(event: {
    matchId: string;
    eventType: NotificationEventType;
    title: string;
    body: string;
    url: string;
  }): PushPayload {
    return {
      title: event.title,
      body: event.body,
      icon: '/icons/icon.svg',
      badge: '/icons/icon.svg',
      tag: `krikbuzz-${event.matchId}-${event.eventType}`,
      data: {
        matchId: event.matchId,
        eventType: event.eventType,
        url: event.url,
        timestamp: Date.now(),
      },
    };
  }

  private async deliverToSubscription(
    sub: PushSubscriptionRecord,
    payloadJson: string,
  ): Promise<boolean> {
    try {
      await this.sender.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        payloadJson,
      );
      return true;
    } catch (err) {
      if (isExpiredPushError(err)) {
        await this.db.deletePushSubscription(sub.userId, sub.endpoint).catch(() => undefined);
      } else {
        const msg = err instanceof Error ? err.message : 'Unknown push error';
        console.error(`[Push] Failed delivery to subscription: ${msg}`);
      }
      return false;
    }
  }

  public async sendTestNotification(
    userId: string,
    matchId = 'demo',
  ): Promise<{ sent: number; total: number; configured: boolean; record: NotificationRecord | null }> {
    const subs = await this.db.getUserPushSubscriptions(userId);
    if (!this.configured) {
      return { sent: 0, total: subs.length, configured: false, record: null };
    }

    const url = `/match/${encodeURIComponent(matchId)}`;
    const payload = this.buildPayload({
      matchId,
      eventType: 'test',
      title: 'Krikbuzz Live',
      body: 'Desktop notifications are working on this device!',
      url,
    });
    const payloadJson = JSON.stringify(payload);

    const results = await Promise.all(subs.map((s) => this.deliverToSubscription(s, payloadJson)));
    const sent = results.filter(Boolean).length;

    const { record } = await this.db.recordNotificationOnce({
      eventKey: `test:${userId}:${Date.now()}`,
      userId,
      matchId,
      eventType: 'test',
      title: payload.title,
      body: payload.body,
      url,
      deliveredCount: sent,
    });

    return { sent, total: subs.length, configured: true, record };
  }

  public async dispatchCricketEvent(
    event: CricketNotificationEvent,
  ): Promise<{ created: boolean; delivered: number; skippedReason?: string }> {
    const url = event.url ?? `/match/${encodeURIComponent(event.matchId)}`;

    // 1. Atomic dedup check so the same cricket event is NEVER notified twice
    const { created, record } = await this.db.recordNotificationOnce({
      eventKey: event.eventKey,
      matchId: event.matchId,
      eventType: event.eventType,
      title: event.title,
      body: event.body,
      url,
      deliveredCount: 0,
    });

    if (!created) {
      return { created: false, delivered: 0, skippedReason: 'duplicate' };
    }

    if (!this.configured) {
      return { created: true, delivered: 0, skippedReason: 'vapid_not_configured' };
    }

    // 2. Gather subscriptions and respect match filter + per-user preferences
    const subs = await this.db.getAllPushSubscriptions();
    if (subs.length === 0) {
      return { created: true, delivered: 0, skippedReason: 'no_subscribers' };
    }

    const prefsCache = new Map<string, NotificationPreferences>();
    const payloadJson = JSON.stringify(
      this.buildPayload({
        matchId: event.matchId,
        eventType: event.eventType,
        title: event.title,
        body: event.body,
        url,
      }),
    );

    const targets: PushSubscriptionRecord[] = [];
    for (const sub of subs) {
      // Older subscriptions can lack an owner, keys or a match filter.
      if (!sub.userId || !sub.p256dh || !sub.auth) continue;
      if (sub.matchIds?.length && !sub.matchIds.includes(event.matchId)) continue;
      let prefs = prefsCache.get(sub.userId);
      if (!prefs) {
        prefs = await this.db.getNotificationPreferences(sub.userId);
        prefsCache.set(sub.userId, prefs);
      }
      if (!preferenceAllowsEvent(prefs, event.eventType)) continue;
      targets.push(sub);
    }

    if (targets.length === 0) {
      return { created: true, delivered: 0, skippedReason: 'filtered_by_preferences' };
    }

    const results = await Promise.all(
      targets.map((sub) => this.deliverToSubscription(sub, payloadJson)),
    );
    const delivered = results.filter(Boolean).length;

    await this.db.updateNotificationDeliveredCount(record.id, delivered);
    return { created: true, delivered };
  }
}
