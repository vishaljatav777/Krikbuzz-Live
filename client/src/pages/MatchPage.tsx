import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  Bell,
  MessageSquare,
  RefreshCw,
  Sparkles,
  Target,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { api, ApiError, loadCachedScorecard, saveCachedScorecard } from '../api';
import { useAuth } from '../context/AuthContext';
import { useMatchSocket } from '../hooks/useMatchSocket';
import { useMatchChat } from '../hooks/useMatchChat';
import { ScoreboardHero } from '../components/ScoreboardHero';
import { BallFeed } from '../components/BallFeed';
import { PredictionsPanel } from '../components/PredictionsPanel';
import { ChatPanel } from '../components/ChatPanel';
import { AskPanel } from '../components/AskPanel';
import { TeamBadge } from '../components/TeamBadge';
import type {
  Ball,
  InningsSummary,
  LeaderboardEntry,
  MatchInfo,
  Prediction,
  Scoreboard,
} from '../types';

type MainTab = 'overview' | 'scorecard' | 'commentary' | 'xi' | 'stats';
type SideTab = 'predict' | 'chat' | 'ask';

export function MatchPage() {
  const { id } = useParams<{ id: string }>();
  const matchId = id || 'demo';
  return <MatchView key={matchId} matchId={matchId} />;
}

function MatchView({ matchId }: { matchId: string }) {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [mainTab, setMainTab] = useState<MainTab>('overview');
  const [search] = useSearchParams();
  const [sideTab, setSideTab] = useState<SideTab>(search.get('tab') === 'ask' ? 'ask' : 'predict');
  const [match, setMatch] = useState<MatchInfo | null>(null);
  const [scoreboard, setScoreboard] = useState<Scoreboard | null>(null);
  const [balls, setBalls] = useState<Ball[]>([]);
  const [inningsSummaries, setInningsSummaries] = useState<InningsSummary[]>([]);
  const chat = useMatchChat(matchId);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myPredictions, setMyPredictions] = useState<Prediction[]>([]);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [usingCache, setUsingCache] = useState(false);
  const [flashType, setFlashType] = useState<'none' | 'wicket' | 'boundary'>('none');
  const [wicketToast, setWicketToast] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const loadData = () => setReload((n) => n + 1);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    setUsingCache(false);
    setScoreboard(null);

    const load = async () => {
      try {
        const snapshot = await api.getMatch(matchId);
        if (!active) return;
        setMatch(snapshot.match);
        setScoreboard(snapshot.scoreboard);
        setInningsSummaries(snapshot.inningsSummaries);
        setBalls(snapshot.recentBalls ?? []);
      } catch (err) {
        if (!active) return;
        const cached = err instanceof ApiError && err.status === 404 ? null : loadCachedScorecard(matchId);
        if (cached) {
          setMatch(cached.match);
          setScoreboard(cached.scoreboard);
          setInningsSummaries(cached.inningsSummaries);
          setBalls(cached.recentBalls ?? []);
          setUsingCache(true);
        } else {
          setLoadError(`Could not load match "${matchId}".`);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => { active = false; };
  }, [matchId, reload]);

  useEffect(() => {
    if (!match || !scoreboard || usingCache || match.currentCycle !== scoreboard.cycle) return;
    saveCachedScorecard(matchId, { match, scoreboard, inningsSummaries, recentBalls: balls });
  }, [matchId, match, scoreboard, inningsSummaries, balls, usingCache]);

  const refreshMyPredictions = useCallback(async () => {
    if (!user) {
      setMyPredictions([]);
      return;
    }
    try {
      const res = await api.getMyPredictions(matchId);
      setMyPredictions(res.predictions);
    } catch {
      // ignore
    }
  }, [user, matchId]);

  useEffect(() => {
    let active = true;
    void api.getLeaderboard(matchId).then((res) => {
      if (active) setLeaderboard(res.leaderboard);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [matchId, reload]);

  useEffect(() => {
    void refreshMyPredictions();
  }, [refreshMyPredictions]);

  const { status: wsStatus, lastReplayCount, clearReplayBadge } = useMatchSocket({
    matchId,
    initialLastSeq: scoreboard?.lastSeq || -1,
    enabled: !loading && Boolean(scoreboard),
    onBall: (ball, nextSb) => {
      setScoreboard(nextSb);
      setUsingCache(false);
      setBalls((prev) => (prev.some((b) => b.seq === ball.seq) ? prev : [...prev, ball].slice(-40)));
      if (ball.wicket) {
        setWicketToast(
          `WICKET! ${ball.dismissedBatter ?? ball.batter} is out (${ball.wicketType}) · ${ball.battingTeam} ${ball.scoreSummary}`,
        );
        setFlashType('wicket');
        window.setTimeout(() => setWicketToast(null), 5000);
        window.setTimeout(() => setFlashType('none'), 1400);
      } else if (ball.runsOffBat === 4 || ball.runsOffBat === 6) {
        setFlashType('boundary');
        window.setTimeout(() => setFlashType('none'), 900);
      }
    },
    onCommentary: (seq, commentary, source) => {
      setBalls((prev) =>
        prev.map((b) => (b.seq === seq ? { ...b, commentary, commentarySource: source } : b)),
      );
    },
    onChat: chat.receive,
    onChatDeleted: chat.remove,
    onLeaderboard: (nextLb) => {
      setLeaderboard(nextLb);
      void refreshMyPredictions();
    },
    onInningsSummary: (summary) => {
      setInningsSummaries((prev) =>
        [...prev.filter((s) => !(s.cycle === summary.cycle && s.innings === summary.innings)), summary].sort(
          (a, b) => a.innings - b.innings,
        ),
      );
    },
    onSnapshot: (nextSb, summaries, replayed, fixture, recentBalls) => {
      void chat.refresh();
      setMatch(fixture);
      setScoreboard(nextSb);
      setInningsSummaries(summaries);
      setBalls(recentBalls);
      setUsingCache(false);
      if (replayed || usingCache) {
        void refreshMyPredictions();
        void api.getLeaderboard(matchId).then((r) => setLeaderboard(r.leaderboard)).catch(() => undefined);
      }
    },
    onMatchReset: (nextSb, cycle, nextMatch) => {
      setWicketToast(null);
      setFlashType('none');
      setScoreboard(nextSb);
      setInningsSummaries([]);
      setBalls([]);
      setMatch((prev) => (nextMatch ? nextMatch : prev ? { ...prev, currentCycle: cycle } : prev));
    },
  });

  useEffect(() => {
    if (lastReplayCount <= 0) return;
    const t = window.setTimeout(clearReplayBadge, 4500);
    return () => window.clearTimeout(t);
  }, [lastReplayCount, clearReplayBadge]);

  const wsBadge =
    wsStatus === 'live'
      ? { label: 'Live Sync', cls: 'bg-[#F0FDF4] text-[#16A36A] ring-[#BBF7D0]', icon: Wifi }
      : wsStatus === 'reconnecting'
        ? { label: 'Syncing...', cls: 'bg-[#FFFBEB] text-[#B45309] ring-[#FDE68A]', icon: RefreshCw }
        : wsStatus === 'offline'
          ? { label: 'Offline', cls: 'bg-[#FEF2F2] text-[#E5484D] ring-[#FECACA]', icon: WifiOff }
          : { label: 'Connecting', cls: 'bg-[#F4F5F7] text-[#64748B] ring-[#E2E8F0]', icon: RefreshCw };
  const WsIcon = wsBadge.icon;

  const activeInn =
    scoreboard?.inningsList.find((i) => i.innings === scoreboard.currentInnings) ??
    scoreboard?.inningsList[0];
  const activeBatters = activeInn?.batters.filter((b) => !b.out).slice(0, 2) ?? [];
  const activeBowler =
    activeInn?.bowlers.find((bw) => bw.active) ?? activeInn?.bowlers[activeInn.bowlers.length - 1];

  return (
    <div className="space-y-4">
      {/* Sub-header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#64748B] transition hover:text-[#172B4D]"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Home
        </Link>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ${wsBadge.cls}`}
          >
            <WsIcon className={`h-3 w-3 ${wsStatus === 'reconnecting' ? 'animate-spin' : ''}`} />
            {wsBadge.label}
          </span>
          <Link
            to={user ? '/profile' : '/login'}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-3 py-1 text-[11px] font-semibold text-[#172B4D] transition hover:border-[#2563EB] hover:text-[#2563EB]"
          >
            <Bell className="h-3 w-3" /> Alerts
          </Link>
        </div>
      </div>

      {wicketToast && (
        <div
          role="alert"
          aria-live="assertive"
          className="animate-slide-in rounded-xl border border-[#FECACA] bg-[#E5484D] px-4 py-3 text-sm font-bold text-white shadow-sm"
        >
          {wicketToast}
        </div>
      )}

      {lastReplayCount > 0 && (
        <div
          role="status"
          className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-2 text-xs font-semibold text-[#2563EB]"
        >
          Reconnected — replayed {lastReplayCount} missed {lastReplayCount === 1 ? 'ball' : 'balls'} in order.
        </div>
      )}

      {usingCache && (
        <div
          role="status"
          className="flex items-center justify-between rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-2 text-xs font-medium text-[#92400E]"
        >
          <span>Offline mode — showing your cached scorecard.</span>
          <button type="button" onClick={() => void loadData()} className="font-bold underline">
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          <div className="kb-card h-64 animate-pulse p-6" />
          <div className="kb-card h-40 animate-pulse p-6" />
        </div>
      ) : loadError && !scoreboard ? (
        <div className="kb-card p-10 text-center">
          <p className="text-sm font-semibold text-[#E5484D]">{loadError}</p>
          <button
            type="button"
            onClick={() => void loadData()}
            className="mt-4 rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8]"
          >
            Retry
          </button>
        </div>
      ) : (
        match &&
        scoreboard && (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Main Content Area */}
            <div className="space-y-5 lg:col-span-8">
              <ScoreboardHero
                match={match}
                scoreboard={scoreboard}
                inningsSummaries={inningsSummaries}
                flashType={flashType}
              />

              {/* Clear 5-Tab Navigation */}
              <div
                role="tablist"
                aria-label="Match sections"
                className="flex gap-1 overflow-x-auto border-b border-[#E2E8F0]"
              >
                {(
                  [
                    { key: 'overview', label: 'Overview' },
                    { key: 'scorecard', label: 'Scorecard' },
                    { key: 'commentary', label: 'Commentary' },
                    { key: 'xi', label: 'Playing XI' },
                    { key: 'stats', label: 'Stats' },
                  ] as const
                ).map((item) => {
                  const active = mainTab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setMainTab(item.key)}
                      className={`shrink-0 border-b-2 px-4 py-2.5 text-sm font-semibold transition focus:outline-none ${
                        active
                          ? 'border-[#2563EB] text-[#2563EB]'
                          : 'border-transparent text-[#64748B] hover:text-[#172B4D]'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              {/* OVERVIEW TAB */}
              {mainTab === 'overview' && (
                <div className="space-y-5">
                  {/* Live Batters & Bowler Card */}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <section className="kb-card p-4">
                      <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#64748B]">
                        At the Crease
                      </h2>
                      {activeBatters.length === 0 ? (
                        <p className="text-xs text-[#64748B]">Waiting for batters...</p>
                      ) : (
                        <div className="divide-y divide-[#E2E8F0]">
                          {activeBatters.map((b) => (
                            <div key={b.name} className="flex items-center justify-between py-2">
                              <div>
                                <div className="text-sm font-bold text-[#172B4D]">
                                  {b.name}
                                  {b.onStrike && <span className="ml-1 text-[#2563EB]">*</span>}
                                </div>
                                <div className="text-[11px] text-[#64748B]">
                                  {b.fours} fours · {b.sixes} sixes · SR {b.strikeRate}
                                </div>
                              </div>
                              <div className="font-mono text-base font-extrabold text-[#172B4D] tabular-nums">
                                {b.runs} <span className="text-xs font-medium text-[#64748B]">({b.balls})</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    <section className="kb-card p-4">
                      <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#64748B]">
                        Current Bowler
                      </h2>
                      {activeBowler ? (
                        <div>
                          <div className="flex items-center justify-between py-2">
                            <div>
                              <div className="text-sm font-bold text-[#172B4D]">{activeBowler.name}</div>
                              <div className="text-[11px] text-[#64748B]">
                                {activeBowler.maidens} maidens · {activeBowler.dots} dots · Econ {activeBowler.economy.toFixed(2)}
                              </div>
                            </div>
                            <div className="font-mono text-base font-extrabold text-[#172B4D] tabular-nums">
                              {activeBowler.wickets}-{activeBowler.runs}{' '}
                              <span className="text-xs font-medium text-[#64748B]">({activeBowler.overs})</span>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-[#64748B]">Waiting for first delivery...</p>
                      )}
                    </section>
                  </div>

                  {/* Recent Overs */}
                  {scoreboard.recentOvers.length > 0 && (
                    <section className="kb-card p-4">
                      <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#64748B]">
                        Recent Overs
                      </h2>
                      <div className="flex gap-2.5 overflow-x-auto pb-1">
                        {scoreboard.recentOvers.slice(-6).reverse().map((ov) => (
                          <div
                            key={`${ov.innings}-${ov.over}`}
                            className="shrink-0 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-4">
                              <span className="font-bold text-[#172B4D]">
                                Inn {ov.innings} · Ov {ov.over}
                              </span>
                              <span className="font-mono font-extrabold text-[#2563EB]">{ov.runs}r</span>
                            </div>
                            <div className="mt-1.5 flex gap-1 font-mono text-[11px]">
                              {ov.balls.map((t, i) => (
                                <span
                                  key={i}
                                  className="rounded border border-[#E2E8F0] bg-white px-1.5 py-0.5 font-semibold text-[#172B4D]"
                                >
                                  {t}
                                </span>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Latest Commentary Preview */}
                  <div>
                    <div className="mb-2.5 flex items-center justify-between">
                      <h2 className="flex items-center gap-2 text-sm font-bold text-[#172B4D]">
                        <Activity className="h-4 w-4 text-[#2563EB]" /> Latest Commentary
                      </h2>
                      <button
                        type="button"
                        onClick={() => setMainTab('commentary')}
                        className="text-xs font-bold text-[#2563EB] hover:underline"
                      >
                        View all
                      </button>
                    </div>
                    <BallFeed balls={balls.slice(-8)} loading={false} />
                  </div>
                </div>
              )}

              {/* SCORECARD TAB */}
              {mainTab === 'scorecard' && (
                <div className="space-y-5">
                  {scoreboard.inningsList.map((inn) => (
                    <section key={inn.innings} className="kb-card overflow-hidden">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3">
                        <h2 className="font-display text-sm font-bold text-[#172B4D]">
                          {inn.battingTeam} — Innings {inn.innings}
                        </h2>
                        <span className="font-mono text-sm font-extrabold text-[#172B4D] tabular-nums">
                          {inn.runs}/{inn.wickets}{' '}
                          <span className="text-xs font-medium text-[#64748B]">
                            ({inn.overs} ov · RR {inn.runRate.toFixed(2)})
                          </span>
                        </span>
                      </div>

                      <div className="overflow-x-auto p-5">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#E2E8F0] text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                              <th className="py-2 pr-3">Batter</th>
                              <th className="py-2 px-2 text-right">R</th>
                              <th className="py-2 px-2 text-right">B</th>
                              <th className="py-2 px-2 text-right">4s</th>
                              <th className="py-2 px-2 text-right">6s</th>
                              <th className="py-2 pl-2 text-right">SR</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E2E8F0]">
                            {inn.batters.map((b) => (
                              <tr key={b.name} className={b.onStrike ? 'bg-[#EFF6FF]/60' : ''}>
                                <td className="py-2.5 pr-3">
                                  <div className="font-semibold text-[#172B4D]">
                                    {b.name}
                                    {b.onStrike && <span className="ml-1 text-[#2563EB]">*</span>}
                                  </div>
                                  <div className="text-[11px] text-[#64748B]">
                                    {b.out ? b.dismissal : 'not out'}
                                  </div>
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono font-bold text-[#172B4D] tabular-nums">{b.runs}</td>
                                <td className="py-2.5 px-2 text-right font-mono text-[#64748B] tabular-nums">{b.balls}</td>
                                <td className="py-2.5 px-2 text-right font-mono text-[#64748B] tabular-nums">{b.fours}</td>
                                <td className="py-2.5 px-2 text-right font-mono text-[#64748B] tabular-nums">{b.sixes}</td>
                                <td className="py-2.5 pl-2 text-right font-mono text-[#64748B] tabular-nums">{b.strikeRate}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>

                        <div className="mt-3 rounded-lg bg-[#F8FAFC] px-3 py-2 text-xs text-[#64748B]">
                          Extras: <strong className="text-[#172B4D]">{inn.extras.total}</strong>{' '}
                          (wd {inn.extras.wides}, nb {inn.extras.noBalls}, b {inn.extras.byes}, lb {inn.extras.legByes})
                        </div>

                        <table className="mt-5 w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#E2E8F0] text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                              <th className="py-2 pr-3">Bowler</th>
                              <th className="py-2 px-2 text-right">O</th>
                              <th className="py-2 px-2 text-right">M</th>
                              <th className="py-2 px-2 text-right">R</th>
                              <th className="py-2 px-2 text-right">W</th>
                              <th className="py-2 pl-2 text-right">Econ</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E2E8F0]">
                            {inn.bowlers.map((bw) => (
                              <tr key={bw.name}>
                                <td className="py-2.5 pr-3 font-semibold text-[#172B4D]">
                                  {bw.name}
                                  {bw.active && <span className="ml-1 text-[#2563EB]">*</span>}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono text-[#475569] tabular-nums">{bw.overs}</td>
                                <td className="py-2.5 px-2 text-right font-mono text-[#64748B] tabular-nums">{bw.maidens}</td>
                                <td className="py-2.5 px-2 text-right font-mono text-[#475569] tabular-nums">{bw.runs}</td>
                                <td className="py-2.5 px-2 text-right font-mono font-bold text-[#172B4D] tabular-nums">{bw.wickets}</td>
                                <td className="py-2.5 pl-2 text-right font-mono text-[#64748B] tabular-nums">{bw.economy.toFixed(2)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>

                        {inn.fallOfWickets.length > 0 && (
                          <div className="mt-4 border-t border-[#E2E8F0] pt-3 text-xs text-[#64748B]">
                            <strong className="text-[#172B4D]">Fall of wickets: </strong>
                            {inn.fallOfWickets
                              .map((f) => `${f.runs}/${f.wicketNumber} (${f.batter}, ${f.overs})`)
                              .join(', ')}
                          </div>
                        )}
                      </div>
                    </section>
                  ))}
                </div>
              )}

              {/* COMMENTARY TAB */}
              {mainTab === 'commentary' && <BallFeed balls={balls} loading={false} />}

              {/* PLAYING XI TAB */}
              {mainTab === 'xi' && (
                <div className="grid gap-4 sm:grid-cols-2">
                  {match.playingXI ? (
                    [
                      { team: match.teamA, code: match.teamAShort, players: match.playingXI.teamA },
                      { team: match.teamB, code: match.teamBShort, players: match.playingXI.teamB },
                    ].map((side) => (
                      <section key={side.team} className="kb-card p-5">
                        <div className="mb-3 flex items-center gap-2.5 border-b border-[#E2E8F0] pb-3">
                          <TeamBadge code={side.code} size="md" />
                          <h2 className="font-display text-sm font-bold text-[#172B4D]">
                            {side.team} Playing XI
                          </h2>
                        </div>
                        <ul className="divide-y divide-[#E2E8F0]">
                          {side.players.map((p) => (
                            <li key={p.name} className="flex items-center justify-between py-2 text-xs">
                              <span className="font-semibold text-[#172B4D]">
                                {p.name}
                                {p.isCaptain && <span className="ml-1.5 rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-bold text-[#B45309]">C</span>}
                                {p.isWicketKeeper && <span className="ml-1 rounded bg-[#EFF6FF] px-1.5 py-0.5 text-[10px] font-bold text-[#2563EB]">WK</span>}
                              </span>
                              <span className="text-[#64748B]">{p.role}</span>
                            </li>
                          ))}
                        </ul>
                      </section>
                    ))
                  ) : (
                    <div className="kb-card p-8 text-center text-xs text-[#64748B] sm:col-span-2">
                      Playing XI details unavailable for this match.
                    </div>
                  )}
                </div>
              )}

              {/* STATS TAB */}
              {mainTab === 'stats' && (
                <div className="grid gap-4 sm:grid-cols-2">
                  {scoreboard.inningsList.map((inn) => {
                    const totalFours = inn.batters.reduce((s, b) => s + b.fours, 0);
                    const totalSixes = inn.batters.reduce((s, b) => s + b.sixes, 0);
                    const totalDots = inn.bowlers.reduce((s, bw) => s + bw.dots, 0);
                    return (
                      <section key={inn.innings} className="kb-card p-5 space-y-3">
                        <h2 className="font-display text-sm font-bold text-[#172B4D]">
                          Innings {inn.innings} Breakdown ({inn.battingTeam})
                        </h2>
                        <div className="grid grid-cols-2 gap-2.5 text-center">
                          <div className="rounded-xl bg-[#F0FDF4] p-3">
                            <div className="text-[11px] font-bold uppercase text-[#16A36A]">Fours</div>
                            <div className="mt-0.5 font-mono text-2xl font-extrabold text-[#172B4D]">{totalFours}</div>
                          </div>
                          <div className="rounded-xl bg-[#FFFBEB] p-3">
                            <div className="text-[11px] font-bold uppercase text-[#B45309]">Sixes</div>
                            <div className="mt-0.5 font-mono text-2xl font-extrabold text-[#172B4D]">{totalSixes}</div>
                          </div>
                          <div className="rounded-xl bg-[#F4F5F7] p-3">
                            <div className="text-[11px] font-bold uppercase text-[#64748B]">Dot Balls</div>
                            <div className="mt-0.5 font-mono text-2xl font-extrabold text-[#172B4D]">{totalDots}</div>
                          </div>
                          <div className="rounded-xl bg-[#EFF6FF] p-3">
                            <div className="text-[11px] font-bold uppercase text-[#2563EB]">Extras</div>
                            <div className="mt-0.5 font-mono text-2xl font-extrabold text-[#172B4D]">{inn.extras.total}</div>
                          </div>
                        </div>
                      </section>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right Interactive Sidebar (Predictions / Chat / Ask AI) */}
            <aside className="space-y-4 lg:col-span-4" aria-label="Interactive match tools">
              <div className="sticky top-20 space-y-4">
                <div className="kb-card grid grid-cols-3 gap-1 p-1">
                  {(
                    [
                      { key: 'predict', label: 'Predict', icon: Target },
                      { key: 'chat', label: 'Chat', icon: MessageSquare },
                      { key: 'ask', label: 'Ask AI', icon: Sparkles },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    const active = sideTab === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => setSideTab(item.key)}
                        className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                          active
                            ? 'bg-[#2563EB] text-white'
                            : 'text-[#64748B] hover:bg-[#F4F5F7] hover:text-[#172B4D]'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" /> {item.label}
                      </button>
                    );
                  })}
                </div>

                {sideTab === 'predict' && (
                  <PredictionsPanel
                    key={scoreboard.cycle}
                    matchId={matchId}
                    scoreboard={scoreboard}
                    user={user}
                    myPredictions={myPredictions}
                    leaderboard={leaderboard}
                    onPredictionCreated={(p) => setMyPredictions((prev) => [p, ...prev])}
                    onRequireAuth={() => navigate('/login')}
                  />
                )}
                {sideTab === 'chat' && (
                  <ChatPanel
                    matchId={matchId}
                    user={user}
                    messages={chat.messages}
                    onSent={chat.receive}
                    onRequireAuth={() => navigate('/login')}
                  />
                )}
                {sideTab === 'ask' && <AskPanel matchId={matchId} />}
              </div>
            </aside>
          </div>
        )
      )}
    </div>
  );
}
