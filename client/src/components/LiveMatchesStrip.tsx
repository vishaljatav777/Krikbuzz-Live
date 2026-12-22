import { Radio, RefreshCw } from 'lucide-react';
import type { LiveApiMatch, LiveFeedState } from '../types';

interface LiveMatchesStripProps {
  matches: LiveApiMatch[];
  state: LiveFeedState | null;
  refreshing: boolean;
  onRefresh: () => void;
}

export function LiveMatchesStrip({
  matches,
  state,
  refreshing,
  onRefresh,
}: LiveMatchesStripProps) {
  // Only show the external CricAPI strip on the fan screen when real live matches are loaded.
  // Error/disabled diagnostics remain visible in /api/health, /api/live/matches, and Admin Panel.
  if (!state || state.status !== 'ok' || matches.length === 0) return null;

  return (
    <section
      aria-label="Real live matches from CricAPI"
      className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3.5 shadow-lg"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
          <Radio className="h-3.5 w-3.5 animate-pulse" />
          Live Cricket Data Feed (CricAPI)
        </div>
        <div className="flex items-center gap-2 text-[11px] text-slate-400">
          {state.lastSyncAt && (
            <span>
              Synced {new Date(state.lastSyncAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          )}
          <button
            type="button"
            disabled={refreshing}
            onClick={onRefresh}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition hover:border-emerald-500/60 hover:text-white disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {matches.slice(0, 6).map((m) => (
            <article
              key={m.id}
              className="rounded-xl border border-slate-800/90 bg-slate-950/80 p-3 transition hover:border-emerald-500/40"
            >
              <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider">
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">
                  {m.matchType}
                </span>
                <span className={m.matchStarted && !m.matchEnded ? 'text-rose-400' : 'text-slate-500'}>
                  {m.matchEnded ? 'Completed' : m.matchStarted ? 'Live' : 'Upcoming'}
                </span>
              </div>
              <h4 className="mt-1.5 text-xs font-bold text-white">{m.name}</h4>
              <p className="truncate text-[10px] text-slate-500">{m.venue}</p>

              {m.score.length > 0 && (
                <div className="mt-2 space-y-1 border-t border-slate-800/70 pt-2 font-mono text-xs tabular-nums">
                  {m.score.map((s, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-2">
                      <span className="truncate text-slate-400">{s.inning}</span>
                      <span className="font-bold text-emerald-300">
                        {s.runs}/{s.wickets} ({s.overs})
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <p className="mt-2 text-[11px] font-medium text-amber-300/90">{m.status}</p>
            </article>
          ))}
        </div>
    </section>
  );
}
