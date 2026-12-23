import { useCallback, useEffect, useState } from 'react';
import { Bell, BellOff, CheckCircle2, Loader2, Send, ShieldAlert } from 'lucide-react';
import { api, ApiError } from '../api';
import type { NotificationPreferences, NotificationRecord } from '../types';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replaceAll('-', '+').replaceAll('_', '/');
  const raw = window.atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

const PREF_ITEMS: Array<{
  key: keyof Omit<NotificationPreferences, 'userId' | 'updatedAt'>;
  label: string;
  desc: string;
}> = [
  { key: 'wicket', label: 'Wickets', desc: 'WICKET! alerts when a batter is out' },
  { key: 'six', label: 'Sixes', desc: 'SIX! alerts on maximum hits' },
  { key: 'four', label: 'Fours', desc: 'FOUR! alerts on boundaries' },
  { key: 'matchStart', label: 'Match Start', desc: 'When a live match begins' },
  { key: 'inningsBreak', label: 'Innings Break & 2nd Innings', desc: 'Innings totals and chase start' },
  { key: 'matchResult', label: 'Match Result', desc: 'Final winner announcement' },
];

export function NotificationSettingsCard() {
  const supported =
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window;

  const [permission, setPermission] = useState<NotificationPermission>(
    supported ? Notification.permission : 'default',
  );
  const [subscribed, setSubscribed] = useState(false);
  const [subscriptionCount, setSubscriptionCount] = useState(0);
  const [vapidConfigured, setVapidConfigured] = useState(false);
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [history, setHistory] = useState<NotificationRecord[]>([]);
  const [busy, setBusy] = useState(true);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadState = useCallback(async () => {
    try {
      const data = await api.getNotifications();
      setPrefs(data.preferences);
      setHistory(data.notifications);
      setSubscriptionCount(data.subscriptionCount);
      setVapidConfigured(data.vapidConfigured);

      if (supported) {
        setPermission(Notification.permission);
        const reg = await navigator.serviceWorker.getRegistration('/sw.js');
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        setSubscribed(Boolean(sub && data.endpoints.includes(sub.endpoint)));
      }
    } catch {
      setStatusMsg({ type: 'err', text: 'Could not refresh notification settings. Please try again.' });
    }
  }, [supported]);

  useEffect(() => {
    void loadState().finally(() => setBusy(false));
  }, [loadState]);

  const handleEnable = async () => {
    if (!supported) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== 'granted') {
        setStatusMsg({
          type: 'err',
          text:
            perm === 'denied'
              ? 'Permission denied. Enable Notifications in Chrome settings (lock icon → Site settings → Notifications → Allow).'
              : 'Notification permission was dismissed.',
        });
        return;
      }

      const keyInfo = await api.getVapidPublicKey();
      if (!keyInfo.configured || !keyInfo.publicKey) {
        setStatusMsg({
          type: 'err',
          text: 'Server VAPID keys are not configured. Set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY in .env.',
        });
        return;
      }

      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      await navigator.serviceWorker.ready;

      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(keyInfo.publicKey),
        });
      }

      const json = sub.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error('Browser returned an incomplete push subscription.');
      }

      await api.subscribePush({
        endpoint: json.endpoint,
        keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
      });

      setSubscribed(true);
      setStatusMsg({
        type: 'ok',
        text: 'Desktop notifications enabled. Send a test to check delivery.',
      });
      await loadState();
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Failed to enable notifications.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async () => {
    if (!supported) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration('/sw.js');
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) {
        await api.unsubscribePush(sub.endpoint);
        if (!(await sub.unsubscribe()) && await reg?.pushManager.getSubscription()) {
          throw new Error('Alerts stopped on the server, but the browser subscription could not be removed.');
        }
      }
      setSubscribed(false);
      setStatusMsg({ type: 'ok', text: 'Desktop notifications disabled on this device.' });
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof Error ? err.message : 'Failed to unsubscribe.' });
    } finally {
      await loadState();
      setBusy(false);
    }
  };

  const handleTest = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await api.sendTestNotification('demo');
      if (res.total === 0) {
        setStatusMsg({ type: 'err', text: 'No active push subscription found. Click Enable first.' });
      } else if (res.sent > 0) {
        setStatusMsg({
          type: 'ok',
          text: `Test notification sent to ${res.sent}/${res.total} device(s). Check your Windows desktop!`,
        });
      } else {
        setStatusMsg({ type: 'err', text: 'Push delivery failed — try disabling and re-enabling notifications.' });
      }
      await loadState();
    } catch (err) {
      setStatusMsg({ type: 'err', text: err instanceof ApiError ? err.message : 'Failed to send test notification.' });
    } finally {
      setBusy(false);
    }
  };

  const togglePref = async (key: keyof Omit<NotificationPreferences, 'userId' | 'updatedAt'>) => {
    if (!prefs || busy) return;
    setBusy(true);
    setStatusMsg(null);
    const nextValue = !prefs[key];
    setPrefs({ ...prefs, [key]: nextValue });
    try {
      const res = await api.updateNotificationPreferences({ [key]: nextValue });
      setPrefs(res.preferences);
    } catch {
      setPrefs(prefs);
      setStatusMsg({ type: 'err', text: 'Could not save this preference. Please try again.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="kb-card space-y-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-[#172B4D]">
            <Bell className="h-4 w-4 text-[#2563EB]" /> Desktop Push Notifications
          </h2>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Real Windows desktop popups via Chrome Web Push — delivered even when minimized or on another tab.
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1 rounded-full px-3 py-1 font-mono text-[11px] font-bold uppercase ${
            subscribed
              ? 'bg-[#F0FDF4] text-[#16A36A] ring-1 ring-[#BBF7D0]'
              : permission === 'denied'
                ? 'bg-[#FEF2F2] text-[#E5484D] ring-1 ring-[#FECACA]'
                : 'bg-[#F4F5F7] text-[#64748B]'
          }`}
        >
          {subscribed ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" /> Enabled ({subscriptionCount})
            </>
          ) : permission === 'denied' ? (
            'Blocked'
          ) : (
            'Not Enabled'
          )}
        </span>
      </div>

      {!supported ? (
        <div className="flex items-start gap-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#92400E]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>This browser does not support Web Push notifications. Use Google Chrome or Microsoft Edge.</span>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2.5">
          {subscribed ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDisable()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-[#172B4D] transition hover:border-[#E5484D]/40 hover:text-[#E5484D] disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BellOff className="h-3.5 w-3.5" />}
              Disable Notifications
            </button>
          ) : (
            <button
              type="button"
              disabled={busy || !vapidConfigured || permission === 'denied'}
              onClick={() => void handleEnable()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Bell className="h-3.5 w-3.5" />}
              Enable Desktop Notifications
            </button>
          )}

          <button
            type="button"
            disabled={busy || !subscribed || !vapidConfigured}
            onClick={() => void handleTest()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-2 text-xs font-semibold text-[#2563EB] transition hover:bg-[#DBEAFE] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" /> Test Notification
          </button>
        </div>
      )}

      {supported && !busy && !vapidConfigured && !statusMsg && (
        <p className="text-xs text-[#64748B]">Desktop notifications are unavailable on this server.</p>
      )}

      {permission === 'denied' && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C]">
          Blocked in Chrome: click the <strong>site settings / lock icon</strong> left of the address bar → set <strong>Notifications</strong> to <strong>Allow</strong> → refresh.
        </div>
      )}

      {statusMsg && (
        <div
          role="status"
          className={`rounded-xl border px-3.5 py-2 text-xs font-medium ${
            statusMsg.type === 'ok'
              ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
              : 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {prefs && (
        <div className="border-t border-[#E2E8F0] pt-4">
          <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#64748B]">
            Alert Categories
          </h3>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {PREF_ITEMS.map((item) => (
              <label
                key={item.key}
                className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 transition hover:border-[#CBD5E1]"
              >
                <div>
                  <div className="text-xs font-semibold text-[#172B4D]">{item.label}</div>
                  <div className="text-[11px] text-[#64748B]">{item.desc}</div>
                </div>
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={prefs[item.key]}
                  onChange={() => void togglePref(item.key)}
                  className="h-4 w-4 accent-[#2563EB]"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      <div className="border-t border-[#E2E8F0] pt-4">
        <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[#64748B]">
          Recent Alert History ({history.length})
        </h3>
        {history.length === 0 ? (
          <p className="text-xs text-[#64748B]">No alerts recorded yet.</p>
        ) : (
          <div className="max-h-56 divide-y divide-[#E2E8F0] overflow-y-auto rounded-xl border border-[#E2E8F0]">
            {history.slice(0, 12).map((n) => (
              <div key={n.id} className="flex items-start justify-between gap-3 bg-white px-3.5 py-2.5 text-xs">
                <div className="min-w-0">
                  <span className="font-bold text-[#2563EB]">{n.title}</span>{' '}
                  <span className="text-[#475569]">{n.body}</span>
                </div>
                <span className="shrink-0 font-mono text-[10px] text-[#64748B]">
                  {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
