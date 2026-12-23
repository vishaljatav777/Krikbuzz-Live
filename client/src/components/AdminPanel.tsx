import { useState } from 'react';
import { Pause, Play, RotateCcw, Shield, Zap } from 'lucide-react';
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
      setNote(`Completed: ${label}`);
      onRefreshHealth();
    } catch (err) {
      setNote(err instanceof ApiError ? `Error (${err.status}): ${err.message}` : 'Command failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="kb-card space-y-5 p-5">
      <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-[#2563EB]" />
          <h3 className="text-sm font-bold text-[#172B4D]">Match Simulator Controls</h3>
        </div>
        <span className="rounded-full bg-[#EFF6FF] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#2563EB]">
          Admin Only
        </span>
      </div>

      {health && (
        <div className="grid grid-cols-3 gap-3 text-center text-xs">
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">WS Clients</div>
            <div className="mt-1 font-mono text-lg font-extrabold text-[#16A36A]">{health.wsClients}</div>
          </div>
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">Event Bus</div>
            <div className="mt-1 font-mono text-sm font-bold text-[#2563EB]">{health.busMode}</div>
          </div>
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">AI Mode</div>
            <div className="mt-1 truncate font-mono text-sm font-bold text-[#172B4D]">{health.aiProvider}</div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <button
          type="button"
          disabled={busy}
          onClick={() => void run('Random ball', { action: 'step' })}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-[#1D4ED8] disabled:opacity-50"
        >
          <Zap className="h-3.5 w-3.5" /> Next Ball
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void run('Start simulator', { action: 'start' })}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3 py-2.5 text-xs font-semibold text-[#16A36A] transition hover:bg-[#F0FDF4] disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" /> Auto Start
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void run('Pause simulator', { action: 'stop' })}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-3 py-2.5 text-xs font-semibold text-[#B45309] transition hover:bg-[#FFFBEB] disabled:opacity-50"
        >
          <Pause className="h-3.5 w-3.5" /> Auto Pause
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void run('Reset cycle', { action: 'reset' })}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-xs font-semibold text-[#E5484D] transition hover:bg-[#FEE2E2] disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Reset Cycle
        </button>
      </div>

      <div>
        <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
          Inject delivery
        </div>
        <div className="grid grid-cols-4 gap-2">
          {[
            { label: 'Dot (0)', payload: { runs: 0 }, cls: 'border-[#E2E8F0] bg-[#F8FAFC] text-[#172B4D]' },
            { label: 'Single (1)', payload: { runs: 1 }, cls: 'border-[#E2E8F0] bg-[#F8FAFC] text-[#172B4D]' },
            { label: 'FOUR (4)', payload: { runs: 4 }, cls: 'border-[#BBF7D0] bg-[#F0FDF4] text-[#16A36A]' },
            { label: 'SIX (6)', payload: { runs: 6 }, cls: 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]' },
            { label: 'WICKET', payload: { wicket: true, wicketType: 'caught' as const }, cls: 'border-[#FECACA] bg-[#FEF2F2] text-[#E5484D]' },
            { label: 'Wide', payload: { extraType: 'wide' as const, runs: 1 }, cls: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#2563EB]' },
            { label: 'No Ball', payload: { extraType: 'no_ball' as const, runs: 1 }, cls: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#2563EB]' },
            { label: 'Two (2)', payload: { runs: 2 }, cls: 'border-[#E2E8F0] bg-[#F8FAFC] text-[#172B4D]' },
          ].map((btn) => (
            <button
              key={btn.label}
              type="button"
              disabled={busy}
              onClick={() => void run(btn.label, btn.payload)}
              className={`rounded-lg border px-2 py-2 text-xs font-bold transition hover:opacity-85 disabled:opacity-50 ${btn.cls}`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {note && (
        <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 font-mono text-xs text-[#475569]">
          {note}
        </div>
      )}
    </section>
  );
}
