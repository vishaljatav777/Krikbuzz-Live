import { useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { Activity, ArrowRight, MessageSquare, Radio, Sparkles, Target, Trophy } from 'lucide-react';
import { api } from '../api';
import { LiveMatchesStrip } from '../components/LiveMatchesStrip';
import type { HealthInfo, LiveApiMatch, LiveFeedState, MatchInfo, Scoreboard } from '../types';

export function HomePage() {
  const [searchParams] = useSearchParams();
  const [matches, setMatches] = useState<Array<MatchInfo & { scoreboard: Scoreboard }>>([]);
  const [liveMatches, setLiveMatches] = useState<LiveApiMatch[]>([]);
  const [liveState, setLiveState] = useState<LiveFeedState | null>(null);
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshingLive, setRefreshingLive] = useState(false);

  const matchRedirect = searchParams.get('match');

  useEffect(() => {
    void Promise.all([
      api.getMatches().catch(() => ({ matches: [] })),
      api.getLiveMatches().catch(() => null),
      api.health().catch(() => null),
    ])
      .then(([mRes, lRes, hRes]) => {
        setMatches(mRes.matches);
        if (lRes) {
          setLiveMatches(lRes.matches);
          setLiveState(lRes.state);
        }
        if (hRes) setHealth(hRes);
      })
      .finally(() => setLoading(false));
  }, []);

  if (matchRedirect) {
    return <Navigate to={`/match/${encodeURIComponent(matchRedirect)}`} replace />;
  }

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <section className="overflow-hidden rounded-3xl border border-emerald-500/25 bg-gradient-to-br from-emerald-950/80 via-slate-900 to-slate-950 p-6 shadow-2xl sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-300 ring-1 ring-emerald-500/30">
              <Radio className="h-3 w-3 animate-pulse" /> Real-Time Match Centre
            </span>
            <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Every Ball. <span className="text-emerald-400">Under a Second.</span>
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-300 sm:text-base">
              Live cricket scores with gap-free WebSocket replay, AI-generated ball commentary,
              strictly grounded match Q&amp;A, over-by-over predictions, and moderated fan chat.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link
                to="/match/demo"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow transition hover:bg-emerald-500"
              >
                <Activity className="h-4 w-4" /> Open Live Match <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/leaderboard"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/80 px-5 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-amber-400/50 hover:text-white"
              >
                <Trophy className="h-4 w-4 text-amber-400" /> View Leaderboard
              </Link>
            </div>
          </div>

          {health && (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-2 lg:w-64">
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-center">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Status</div>
                <div className="mt-0.5 font-mono text-sm font-bold text-emerald-300">{health.status.toUpperCase()}</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-center">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Fans Online</div>
                <div className="mt-0.5 font-mono text-sm font-bold text-white tabular-nums">{health.wsClients}</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-center">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Event Bus</div>
                <div className="mt-0.5 font-mono text-xs font-bold text-sky-300">{health.busMode}</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-center">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">AI Engine</div>
                <div className="mt-0.5 truncate font-mono text-xs font-bold text-amber-300">{health.aiProvider}</div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* External Real Live Matches Strip (shown only when valid CricAPI data loads) */}
      <LiveMatchesStrip
        matches={liveMatches}
        state={liveState}
        refreshing={refreshingLive}
        onRefresh={() => {
          setRefreshingLive(true);
          void api
            .refreshLiveMatches()
            .then((res) => {
              setLiveMatches(res.matches);
              setLiveState(res.state);
            })
            .finally(() => setRefreshingLive(false));
        }}
      />

      {/* Match Cards */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-white">Featured Matches</h2>
          <span className="text-xs text-slate-400">{matches.length} active</span>
        </div>

        {loading ? (
          <div className="grid gap-4 md:grid-cols-2">
            {[1, 2].map((i) => (
              <div key={i} className="h-44 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/70" />
            ))}
          </div>
        ) : matches.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-8 text-center text-sm text-slate-400">
            No matches available right now. Check that the backend server is running.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {matches.map((m) => (
              <Link
                key={m.id}
                to={`/match/${encodeURIComponent(m.id)}`}
                className="group flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-lg transition hover:border-emerald-500/50 hover:bg-slate-900"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 px-2.5 py-0.5 font-semibold uppercase tracking-wider text-rose-300 ring-1 ring-rose-500/30">
                      <Radio className="h-3 w-3 animate-pulse" />
                      {m.scoreboard.status === 'completed' ? 'Result' : 'Live'}
                    </span>
                    <span className="truncate text-slate-400">{m.venue}</span>
                  </div>
                  <h3 className="mt-3 text-lg font-extrabold text-white transition group-hover:text-emerald-300">
                    {m.title}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">{m.series}</p>

                  <div className="mt-4 flex items-baseline justify-between rounded-xl border border-slate-800/80 bg-slate-950/70 px-4 py-3">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        {m.scoreboard.battingTeam}
                      </div>
                      <div className="font-mono text-2xl font-extrabold text-white tabular-nums">
                        {m.scoreboard.runs}/{m.scoreboard.wickets}
                        <span className="ml-2 text-sm font-semibold text-emerald-300">
                          ({m.scoreboard.overs} ov)
                        </span>
                      </div>
                    </div>
                    <div className="text-right font-mono text-xs tabular-nums">
                      <div className="text-slate-500">CRR</div>
                      <div className="font-bold text-sky-300">{m.scoreboard.runRate.toFixed(2)}</div>
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between text-xs">
                  <span className="truncate font-medium text-amber-300">{m.scoreboard.statusText}</span>
                  <span className="ml-2 inline-flex shrink-0 items-center gap-1 font-semibold text-emerald-400 group-hover:translate-x-0.5 transition">
                    Open <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Feature Highlights */}
      <section className="grid gap-3 sm:grid-cols-3">
        {[
          {
            icon: Target,
            title: 'Over Predictions',
            desc: 'Predict 0–5, 6–10, or 11+ runs before each over locks. 10 pts exact, 3 pts close.',
            color: 'text-emerald-400',
          },
          {
            icon: MessageSquare,
            title: 'Moderated Fan Chat',
            desc: 'Real-time stadium chat with 5 msg / 10s rate limits and AI abuse moderation.',
            color: 'text-sky-400',
          },
          {
            icon: Sparkles,
            title: 'Grounded Match AI',
            desc: 'Non-blocking ball commentary and Ask the Match powered strictly by verified DB facts.',
            color: 'text-amber-400',
          },
        ].map((f) => {
          const Icon = f.icon;
          return (
            <div key={f.title} className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-4">
              <Icon className={`h-5 w-5 ${f.color}`} />
              <h3 className="mt-2.5 text-sm font-bold text-white">{f.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">{f.desc}</p>
            </div>
          );
        })}
      </section>
    </div>
  );
}
