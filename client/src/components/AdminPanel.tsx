import { useState } from 'react';
import { Play, Pause, RotateCcw, Shield, Zap } from 'lucide-react';
import { api, ApiError } from '../api';
import type { HealthInfo } from '../types';

interface AdminPanelProps {
  matchId: string;
  health: HealthInfo | null;
  onRefreshHealth: () => void;
}

export function AdminPanel({ matchId, health, onRefreshHealth }: AdminPanelProps) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const run = async (label: string, payload: Parameters<typeof api.simulate>[1]) => {
    setBusy(true);
    setNote(null);
    try {
      await api.simulate(matchId, payload);
      setNote(`Action succeeded: ${label}`);
      onRefreshHealth();
    } catch (err) {
      setNote(err instanceof ApiError ? `Error (${err.status}): ${err.message}` : 'Command failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-4 rounded-2xl border border-amber-500/30 bg-slate-900/85 p-4 shadow-lg">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-amber-400" />
          <h3 className="text-sm font-bold text-white">Admin Match Simulator</h3>
        </div>
        <span className="rounded bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-300">
          Admin Only
        </span>
      </div>

      {health && (
        <div className="space-y-2">
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-lg bg-slate-950/70 p-2">
              <div className="text-[10px] text-slate-500">WS Clients</div>
              <div className="font-mono font-bold text-emerald-300">{health.wsClients}</div>
            </div>
            <div className="rounded-lg bg-slate-950/70 p-2">
              <div className="text-[10px] text-slate-500">Event Bus</div>
              <div className="font-mono font-bold text-sky-300">{health.busMode}</div>
            </div>
            <div className="rounded-lg bg-slate-950/70 p-2">
              <div className="text-[10px] text-slate-500">AI Mode</div>
              <div className="truncate font-mono font-bold text-amber-300">{health.aiProvider}</div>
            </div>
          </div>
          {health.liveFeed && health.liveFeed.status === 'error' && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200">
              CricAPI feed: <strong>{health.liveFeed.error}</strong>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <button
          type="button"
          disabled={busy}
          onClick={() => void run('Random ball', { action: 'step' })}
          className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
        >
          <Zap className="h-3.5 w-3.5" /> Next Ball
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void run('Start simulator', { action: 'start' })}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-emerald-500 disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" /> Auto Start
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void run('Pause simulator', { action: 'stop' })}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-amber-500 disabled:opacity-50"
        >
          <Pause className="h-3.5 w-3.5" /> Auto Pause
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void run('New match cycle', { action: 'reset' })}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-rose-300 hover:border-rose-500 disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Reset Cycle
        </button>
      </div>

      <div>
        <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          Inject specific delivery
        </div>
        <div className="grid grid-cols-4 gap-2">
          {[
            { label: 'Dot (0)', payload: { runs: 0 }, cls: 'bg-slate-800 text-slate-200' },
            { label: 'Single (1)', payload: { runs: 1 }, cls: 'bg-slate-800 text-slate-200' },
            { label: 'FOUR (4)', payload: { runs: 4 }, cls: 'bg-emerald-600/25 text-emerald-300 ring-1 ring-emerald-500/40' },
            { label: 'SIX (6)', payload: { runs: 6 }, cls: 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/40' },
            { label: 'WICKET', payload: { wicket: true, wicketType: 'caught' as const }, cls: 'bg-rose-600/25 text-rose-300 ring-1 ring-rose-500/40' },
            { label: 'Wide', payload: { extraType: 'wide' as const, runs: 1 }, cls: 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/40' },
            { label: 'No Ball', payload: { extraType: 'no_ball' as const, runs: 1 }, cls: 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/40' },
            { label: 'Two (2)', payload: { runs: 2 }, cls: 'bg-slate-800 text-slate-200' },
          ].map((btn) => (
            <button
              key={btn.label}
              type="button"
              disabled={busy}
              onClick={() => void run(btn.label, btn.payload)}
              className={`rounded-lg px-2 py-2 text-xs font-semibold transition hover:brightness-125 disabled:opacity-50 ${btn.cls}`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {note && (
        <div className="rounded-lg bg-slate-950/70 px-3 py-2 font-mono text-xs text-slate-300">
          {note}
        </div>
      )}
    </section>
  );
}
