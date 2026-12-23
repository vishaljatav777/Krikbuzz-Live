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
    let active = true;
    setLoading(true);
    void Promise.all([
      api.getLeaderboard(selectedMatchId).catch(() => ({ leaderboard: [] })),
      api.getOverResults(selectedMatchId).catch(() => ({ overs: [] })),
    ])
      .then(([lb, ov]) => {
        if (!active) return;
        setLeaderboard(lb.leaderboard);
        setOvers(ov.overs);
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [selectedMatchId]);

  const top3 = leaderboard.slice(0, 3);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-display text-2xl font-extrabold text-[#172B4D]">
            <Trophy className="h-6 w-6 text-[#E9A23B]" /> Prediction Leaderboard
          </h1>
          <p className="mt-1 text-xs text-[#64748B]">
            10 pts for exact bucket · 3 pts for adjacent bucket · 0 pts otherwise
          </p>
        </div>

        <select
          value={selectedMatchId}
          onChange={(e) => setSelectedMatchId(e.target.value)}
          aria-label="Filter leaderboard by match"
          className="rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#172B4D] focus:border-[#2563EB] focus:outline-none"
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

      {top3.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-3">
          {top3.map((entry) => {
            const accuracy =
              entry.totalPredictions > 0
                ? Math.round(((entry.exactHits + entry.closeHits) / entry.totalPredictions) * 100)
                : 0;
            return (
              <div
                key={entry.userId}
                className={`kb-card p-5 text-center ${
                  entry.rank === 1 ? 'border-[#FDE68A] bg-[#FFFBEB]' : ''
                }`}
              >
                <div
                  className={`mx-auto flex h-10 w-10 items-center justify-center rounded-full font-mono text-sm font-extrabold ${
                    entry.rank === 1
                      ? 'bg-[#E9A23B] text-[#172B4D]'
                      : entry.rank === 2
                        ? 'bg-[#CBD5E1] text-[#172B4D]'
                        : 'bg-[#FED7AA] text-[#9A3412]'
                  }`}
                >
                  #{entry.rank}
                </div>
                <div className="mt-2.5 truncate text-base font-bold text-[#172B4D]">{entry.name}</div>
                <div className="mt-1 font-mono text-3xl font-extrabold text-[#2563EB] tabular-nums">
                  {entry.points} <span className="text-xs font-medium text-[#64748B]">pts</span>
                </div>
                <div className="mt-1.5 text-xs text-[#64748B]">
                  {entry.exactHits} exact · {entry.closeHits} close · {accuracy}% accuracy
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="kb-card p-5 lg:col-span-7">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#172B4D]">
            <Award className="h-4 w-4 text-[#2563EB]" /> Full Standings
          </h2>
          {loading ? (
            <div className="space-y-2">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-xl bg-[#F4F5F7]" />
              ))}
            </div>
          ) : leaderboard.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#64748B]">
              No predictions scored yet for this match.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                    <th className="py-2 pr-2">#</th>
                    <th className="py-2 px-2">Fan</th>
                    <th className="py-2 px-2 text-right">Picks</th>
                    <th className="py-2 px-2 text-right">Exact</th>
                    <th className="py-2 px-2 text-right">Acc</th>
                    <th className="py-2 pl-2 text-right">Pts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {leaderboard.map((entry) => {
                    const isMe = user?.id === entry.userId;
                    const acc =
                      entry.totalPredictions > 0
                        ? Math.round(((entry.exactHits + entry.closeHits) / entry.totalPredictions) * 100)
                        : 0;
                    return (
                      <tr key={entry.userId} className={isMe ? 'bg-[#EFF6FF]' : ''}>
                        <td className="py-2.5 pr-2 font-mono font-bold text-[#64748B]">{entry.rank}</td>
                        <td className="py-2.5 px-2 font-semibold text-[#172B4D]">
                          {entry.name} {isMe && <span className="text-[11px] text-[#2563EB]">(you)</span>}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono text-[#64748B]">{entry.totalPredictions}</td>
                        <td className="py-2.5 px-2 text-right font-mono text-[#16A36A]">{entry.exactHits}</td>
                        <td className="py-2.5 px-2 text-right font-mono text-[#64748B]">{acc}%</td>
                        <td className="py-2.5 pl-2 text-right font-mono font-extrabold text-[#172B4D]">{entry.points}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="kb-card p-5 lg:col-span-5">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#172B4D]">
            <CheckCircle2 className="h-4 w-4 text-[#16A36A]" /> Completed Over Results
          </h2>
          {overs.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#64748B]">
              Completed over results appear here once scored.
            </p>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {overs.slice(0, 12).map((ov) => (
                <div
                  key={`${ov.cycle}-${ov.innings}-${ov.over}`}
                  className="flex items-center justify-between py-2.5 text-xs"
                >
                  <span className="font-medium text-[#475569]">
                    Cycle {ov.cycle} · Inn {ov.innings}, Ov {ov.over}
                  </span>
                  <div className="flex items-center gap-2 font-mono">
                    <span className="text-[#64748B]">{ov.actualRuns} runs</span>
                    <span className="rounded-full bg-[#F0FDF4] px-2.5 py-0.5 font-bold text-[#16A36A]">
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
