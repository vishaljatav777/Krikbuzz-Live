import { useEffect, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  MessageSquare,
  Newspaper,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { api } from '../api';
import { useMatchSocket } from '../hooks/useMatchSocket';
import { TeamBadge } from '../components/TeamBadge';
import type { LeaderboardEntry, MatchInfo, Scoreboard } from '../types';

const FIXTURES = [
  {
    id: 'fix-aus',
    series: 'Krikbuzz Champions Series · Match 1',
    teamA: 'India',
    codeA: 'IND',
    teamB: 'Australia',
    codeB: 'AUS',
    venue: 'Wankhede Stadium, Mumbai',
  },
  {
    id: 'fix-sl',
    series: 'Asia T20 Championship · Match 2',
    teamA: 'India',
    codeA: 'IND',
    teamB: 'Sri Lanka',
    codeB: 'SL',
    venue: 'Eden Gardens, Kolkata',
  },
  {
    id: 'fix-eng',
    series: 'World T20 Trophy · Semi-Final',
    teamA: 'India',
    codeA: 'IND',
    teamB: 'England',
    codeB: 'ENG',
    venue: 'Narendra Modi Stadium, Ahmedabad',
  },
  {
    id: 'fix-sa',
    series: 'World T20 Trophy · Final',
    teamA: 'India',
    codeA: 'IND',
    teamB: 'South Africa',
    codeB: 'SA',
    venue: 'M. Chinnaswamy Stadium, Bengaluru',
  },
];

const EDITORIAL_STORIES = [
  {
    category: 'Match Centre',
    title: 'Real-time ball-by-ball updates delivered with sub-second WebSocket sync',
    summary:
      'Every legal delivery, wide, no-ball, boundary, and wicket is persisted sequentially with gap-free reconnect replay.',
  },
  {
    category: 'AI Insights',
    title: 'Grounded commentary & Ask the Match powered strictly by verified stats',
    summary:
      'Ask about top scorers, bowling figures, overs completed, or the last over — zero invented numbers.',
  },
  {
    category: 'Predictions',
    title: 'Predict next-over runs before ball one and climb the live leaderboard',
    summary:
      'Score 10 points for an exact bucket (0–5, 6–10, 11+) and 3 points for the adjacent bucket.',
  },
];

export function HomePage() {
  const [searchParams] = useSearchParams();
  const [featured, setFeatured] = useState<(MatchInfo & { scoreboard: Scoreboard }) | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const matchRedirect = searchParams.get('match');

  useEffect(() => {
    let active = true;
    void Promise.all([
      api.getMatches().catch(() => ({ matches: [] })),
      api.getLeaderboard('demo').catch(() => ({ leaderboard: [] })),
    ])
      .then(([mRes, lbRes]) => {
        if (!active) return;
        const liveNow = mRes.matches.find((m) => m.id === 'demo') ?? mRes.matches[0] ?? null;
        setFeatured(liveNow);
        setLeaderboard(lbRes.leaderboard.slice(0, 5));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const updateScore = (scoreboard: Scoreboard, match?: MatchInfo) => {
    setFeatured((prev) => prev && prev.id === scoreboard.matchId ? { ...prev, ...match, scoreboard } : prev);
  };
  useMatchSocket({
    matchId: featured?.id ?? 'demo',
    enabled: Boolean(featured) && !matchRedirect,
    initialLastSeq: -1,
    onBall: (_ball, scoreboard) => updateScore(scoreboard),
    onSnapshot: (scoreboard, _summaries, replayed, match) => {
      updateScore(scoreboard, match);
      if (replayed) {
        void api.getLeaderboard(scoreboard.matchId).then((r) => setLeaderboard(r.leaderboard.slice(0, 5))).catch(() => undefined);
      }
    },
    onMatchReset: (scoreboard, _cycle, match) => updateScore(scoreboard, match),
    onLeaderboard: (entries) => setLeaderboard(entries.slice(0, 5)),
    onCommentary: () => undefined,
    onInningsSummary: () => undefined,
    onChat: () => undefined,
  });

  const index = Math.max(0, FIXTURES.findIndex((fix) => fix.codeB === featured?.teamBShort));
  const upcoming = [...FIXTURES.slice(index + 1), ...FIXTURES.slice(0, index)];

  if (matchRedirect) {
    return <Navigate to={`/match/${encodeURIComponent(matchRedirect)}`} replace />;
  }

  return (
    <div className="space-y-8">
      {/* Main Grid: Dominant Featured Live Match + Leaderboard Sidebar */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Featured Live Match */}
        <section className="lg:col-span-8" aria-label="Featured live match">
          <div className="mb-3 flex items-center justify-between">
            <h1 className="font-display text-xl font-extrabold text-[#172B4D] sm:text-2xl">
              Live Match Centre
            </h1>
            <Link
              to="/match/demo"
              className="inline-flex items-center gap-1 text-xs font-bold text-[#2563EB] hover:underline"
            >
              Full match view <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {loading ? (
            <div className="kb-card h-72 animate-pulse p-6" />
          ) : featured ? (
            <Link
              to={`/match/${encodeURIComponent(featured.id)}`}
              className="kb-card kb-card-hover block overflow-hidden"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-6 py-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#172B4D]">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF2F2] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#E5484D]">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#E5484D]" />
                    {featured.scoreboard.status === 'completed' ? 'Final' : 'Live'}
                  </span>
                  <span>{featured.series}</span>
                </div>
                <span className="text-xs text-[#64748B]">{featured.venue}</span>
              </div>

              <div className="p-6">
                <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-4">
                    {/* Team A */}
                    <div className="flex items-center gap-3">
                      <TeamBadge code={featured.teamAShort} size="lg" />
                      <div>
                        <div className="text-base font-bold text-[#172B4D]">{featured.teamA}</div>
                        <div className="text-xs text-[#64748B]">
                          {featured.scoreboard.inningsList[0]?.battingTeam === featured.teamA
                            ? `1st Innings`
                            : `Chasing`}
                        </div>
                      </div>
                    </div>

                    {/* Team B */}
                    <div className="flex items-center gap-3">
                      <TeamBadge code={featured.teamBShort} size="lg" />
                      <div>
                        <div className="text-base font-bold text-[#172B4D]">{featured.teamB}</div>
                        <div className="text-xs text-[#64748B]">
                          {featured.scoreboard.target !== null
                            ? `Target ${featured.scoreboard.target}`
                            : 'To bat'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Bold Editorial Score */}
                  <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-6 py-4 text-left sm:text-right">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                      {featured.scoreboard.battingTeam} · Inn {featured.scoreboard.currentInnings}
                    </div>
                    <div className="mt-1 font-mono text-4xl font-extrabold tracking-tight text-[#172B4D] tabular-nums sm:text-5xl">
                      {featured.scoreboard.runs}/{featured.scoreboard.wickets}
                    </div>
                    <div className="mt-1 font-mono text-sm font-semibold text-[#64748B] tabular-nums">
                      {featured.scoreboard.overs}/{featured.oversPerInnings} overs · CRR{' '}
                      <span className="text-[#172B4D]">{featured.scoreboard.runRate.toFixed(2)}</span>
                    </div>
                  </div>
                </div>

                {/* Recent balls + CTA */}
                <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#E2E8F0] pt-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[#2563EB]">
                      {featured.scoreboard.statusText}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-bold text-white">
                    Watch Live Ball-by-Ball <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </div>
            </Link>
          ) : (
            <div className="kb-card p-8 text-center text-sm text-[#64748B]">
              No active match found. Start the backend server to resume live scoring.
            </div>
          )}

          {/* Quick Actions */}
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {[
              {
                to: '/predictions',
                icon: Target,
                title: 'Next-Over Picks',
                desc: 'Predict 0–5, 6–10, or 11+',
                accent: 'text-[#2563EB] bg-[#EFF6FF]',
              },
              {
                to: '/chat',
                icon: MessageSquare,
                title: 'Live Fan Chat',
                desc: 'AI-moderated discussion',
                accent: 'text-[#16A36A] bg-[#F0FDF4]',
              },
              {
                to: '/match/demo?tab=ask',
                icon: Sparkles,
                title: 'Ask the Match',
                desc: 'Grounded stats & voice AI',
                accent: 'text-[#B45309] bg-[#FFFBEB]',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.title}
                  to={item.to}
                  className="kb-card kb-card-hover flex items-center gap-3.5 p-4"
                >
                  <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${item.accent}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[#172B4D]">{item.title}</div>
                    <div className="text-xs text-[#64748B]">{item.desc}</div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Leaderboard Preview Sidebar */}
        <aside className="lg:col-span-4" aria-label="Leaderboard preview">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-lg font-extrabold text-[#172B4D]">
              Top Predictors
            </h2>
            <Link to="/leaderboard" className="text-xs font-bold text-[#2563EB] hover:underline">
              See all
            </Link>
          </div>
          <div className="kb-card p-5">
            {leaderboard.length === 0 ? (
              <div className="py-8 text-center">
                <Trophy className="mx-auto h-7 w-7 text-[#E9A23B]" />
                <p className="mt-2 text-sm font-semibold text-[#172B4D]">Leaderboard opens soon</p>
                <p className="mt-1 text-xs text-[#64748B]">
                  Submit an over prediction to claim the #1 spot.
                </p>
                <Link
                  to="/predictions"
                  className="mt-4 inline-flex rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8]"
                >
                  Make a Prediction
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {leaderboard.map((entry) => (
                  <div key={entry.userId} className="flex items-center justify-between py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold ${
                          entry.rank === 1
                            ? 'bg-[#E9A23B] text-[#172B4D]'
                            : entry.rank === 2
                              ? 'bg-[#CBD5E1] text-[#172B4D]'
                              : entry.rank === 3
                                ? 'bg-[#FED7AA] text-[#9A3412]'
                                : 'bg-[#F4F5F7] text-[#64748B]'
                        }`}
                      >
                        {entry.rank}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-[#172B4D]">
                          {entry.name}
                        </div>
                        <div className="text-[11px] text-[#64748B]">
                          {entry.exactHits} exact · {entry.closeHits} close
                        </div>
                      </div>
                    </div>
                    <div className="font-mono text-sm font-extrabold text-[#172B4D] tabular-nums">
                      {entry.points} <span className="text-[11px] font-medium text-[#64748B]">pts</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Upcoming Tournament Rotation */}
      <section aria-label="Upcoming tournament fixtures">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-display text-lg font-extrabold text-[#172B4D]">
            <Calendar className="h-4 w-4 text-[#2563EB]" /> Tournament Rotation
          </h2>
          <span className="text-xs text-[#64748B]">Auto-advances after each completed T20</span>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {upcoming.map((fix, position) => (
            <div key={fix.id} className="kb-card p-5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-[#64748B]">{fix.series}</span>
                <span className="shrink-0 rounded-full bg-[#EFF6FF] px-2 py-0.5 font-semibold text-[#2563EB]">
                  {position === 0 ? 'Up next in rotation' : `Next +${position + 1}`}
                </span>
              </div>
              <div className="mt-4 space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <TeamBadge code={fix.codeA} size="sm" />
                  <span className="text-sm font-bold text-[#172B4D]">{fix.teamA}</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <TeamBadge code={fix.codeB} size="sm" />
                  <span className="text-sm font-bold text-[#172B4D]">{fix.teamB}</span>
                </div>
              </div>
              <p className="mt-4 border-t border-[#E2E8F0] pt-3 text-xs text-[#64748B]">
                {fix.venue}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Editorial Highlights / News */}
      <section aria-label="Platform news and highlights">
        <h2 className="mb-3 flex items-center gap-2 font-display text-lg font-extrabold text-[#172B4D]">
          <Newspaper className="h-4 w-4 text-[#2563EB]" /> Match Centre Highlights
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          {EDITORIAL_STORIES.map((story) => (
            <article key={story.title} className="kb-card p-5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
                {story.category}
              </span>
              <h3 className="mt-2 font-display text-base font-bold leading-snug text-[#172B4D]">
                {story.title}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#64748B]">{story.summary}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
