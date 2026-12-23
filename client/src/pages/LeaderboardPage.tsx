import { useEffect, useState } from 'react';
import { Award, CheckCircle2, Trophy } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import type { LeaderboardEntry, MatchInfo, OverResult, Scoreboard } from '../types';

export function LeaderboardPage() {
  const { user } = useAuth();
  const [matches, setMatches] = useState<Array<MatchInfo & { scoreboard: Scoreboard }>>([]);
  const [selectedMatchId, setSelectedMatchId] = useState('demo');
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [overs, setOvers] = useState<OverResult[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void api.getMatches().then((res) => setMatches(res.matches)).catch(() => undefined);
  }, []);

  useEffect(() => {
    setLoading(true);
    void Promise.all([
      api.getLeaderboard(selectedMatchId).catch(() => ({ leaderboard: [] })),
      api.getOverResults(selectedMatchId).catch(() => ({ overs: [] })),
    ])
      .then(([lb, ov]) => {
        setLeaderboard(lb.leaderboard);
        setOvers(ov.overs);
      })
      .finally(() => setLoading(false));
  }, [selectedMatchId]);

  const top3 = leaderboard.slice(0, 3);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold text-white">
            <Trophy className="h-6 w-6 text-amber-400" /> Prediction Leaderboard
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            10 pts for exact bucket · 3 pts for adjacent bucket · 0 pts otherwise
          </p>
        </div>

        <select
          value={selectedMatchId}
          onChange={(e) => setSelectedMatchId(e.target.value)}
          aria-label="Filter leaderboard by match"
          className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-white focus:border-emerald-500 focus:outline-none"
        >
          {matches.length === 0 ? (
            <option value="demo">India vs Australia (demo)</option>
          ) : (
            matches.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))
          )}
        </select>
      </div>

      {/* Top 3 Podium */}
      {top3.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-3">
          {top3.map((entry) => (
            <div
              key={entry.userId}
              className={`rounded-2xl border p-4 text-center ${
                entry.rank === 1
                  ? 'border-amber-400/50 bg-gradient-to-b from-amber-500/15 to-slate-900'
                  : 'border-slate-800 bg-slate-900/80'
              }`}
            >
              <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-full bg-amber-500/20 font-mono text-sm font-extrabold text-amber-300">
                #{entry.rank}
              </div>
              <div className="mt-2 truncate text-sm font-bold text-white">{entry.name}</div>
              <div className="mt-1 font-mono text-2xl font-extrabold text-emerald-300 tabular-nums">
                {entry.points} <span className="text-xs font-medium text-slate-400">pts</span>
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                {entry.exactHits} exact · {entry.closeHits} close · {entry.totalPredictions} picks
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Full Rankings */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 lg:col-span-7">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
            <Award className="h-4 w-4 text-emerald-400" /> Standings
          </h2>
          {loading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-xl bg-slate-800/60" />
              ))}
            </div>
          ) : leaderboard.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              No predictions scored yet for this match.
            </p>
          ) : (
            <div className="space-y-1.5">
              {leaderboard.map((entry) => {
                const isMe = user?.id === entry.userId;
                return (
                  <div
                    key={entry.userId}
                    className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm ${
                      isMe ? 'border border-emerald-500/40 bg-emerald-500/10' : 'bg-slate-950/60'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-6 font-mono text-xs font-bold text-slate-400">#{entry.rank}</span>
                      <div>
                        <div className="font-semibold text-white">
                          {entry.name} {isMe && <span className="text-xs text-emerald-400">(you)</span>}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {entry.exactHits} exact · {entry.closeHits} close · {entry.totalPredictions} picks
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-base font-extrabold text-amber-300 tabular-nums">
                      {entry.points} pts
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Persisted OverResult History */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 lg:col-span-5">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
            <CheckCircle2 className="h-4 w-4 text-sky-400" /> Verified Over Results
          </h2>
          {overs.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              Completed over results appear here once scored.
            </p>
          ) : (
            <div className="space-y-1.5">
              {overs.slice(0, 12).map((ov) => (
                <div
                  key={`${ov.cycle}-${ov.innings}-${ov.over}`}
                  className="flex items-center justify-between rounded-lg bg-slate-950/60 px-3 py-2 text-xs"
                >
                  <span className="text-slate-300">
                    C{ov.cycle} · Inn {ov.innings}, Ov {ov.over}
                  </span>
                  <div className="flex items-center gap-2 font-mono">
                    <span className="text-slate-400">{ov.actualRuns} runs</span>
                    <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-bold text-emerald-300">
                      {ov.winningBucket}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

