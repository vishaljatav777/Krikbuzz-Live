import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  BellOff,
  LogOut,
  MessageSquare,
  RefreshCw,
  Shield,
  Sparkles,
  Target,
  User as UserIcon,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  api,
  clearAuth,
  getStoredUser,
  loadCachedScorecard,
  saveCachedScorecard,
} from './api';
import { useMatchSocket } from './hooks/useMatchSocket';
import { ScoreboardHero } from './components/ScoreboardHero';
import { BallFeed } from './components/BallFeed';
import { PredictionsPanel } from './components/PredictionsPanel';
import { ChatPanel } from './components/ChatPanel';
import { AskPanel } from './components/AskPanel';
import { AdminPanel } from './components/AdminPanel';
import { AuthModal } from './components/AuthModal';
import { LiveMatchesStrip } from './components/LiveMatchesStrip';
import type {
  Ball,
  ChatMessage,
  HealthInfo,
  InningsSummary,
  LeaderboardEntry,
  LiveApiMatch,
  LiveFeedState,
  MatchInfo,
  Prediction,
  Scoreboard,
  User,
} from './types';

type TabKey = 'live' | 'predict' | 'chat' | 'ask' | 'admin';

const DEFAULT_MATCH_ID = 'demo';

export default function App() {
  const [user, setUser] = useState<User | null>(() => getStoredUser());
  const [authOpen, setAuthOpen] = useState(false);
  const [tab, setTab] = useState<TabKey>('live');

  const [matchId, setMatchId] = useState<string>(() => {
    const param = new URLSearchParams(window.location.search).get('match');
    return param || DEFAULT_MATCH_ID;
  });
  const [availableMatches, setAvailableMatches] = useState<Array<MatchInfo & { scoreboard: Scoreboard }>>([]);
  const [match, setMatch] = useState<MatchInfo | null>(null);
  const [scoreboard, setScoreboard] = useState<Scoreboard | null>(null);
  const [balls, setBalls] = useState<Ball[]>([]);
  const [inningsSummaries, setInningsSummaries] = useState<InningsSummary[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myPredictions, setMyPredictions] = useState<Prediction[]>([]);
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [liveApiMatches, setLiveApiMatches] = useState<LiveApiMatch[]>([]);
  const [liveFeedState, setLiveFeedState] = useState<LiveFeedState | null>(null);
  const [refreshingLive, setRefreshingLive] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [usingCache, setUsingCache] = useState(false);
  const [flashType, setFlashType] = useState<'none' | 'wicket' | 'boundary'>('none');
  const [wicketToast, setWicketToast] = useState<string | null>(null);
  const [notifEnabled, setNotifEnabled] = useState<boolean>(
    () => typeof Notification !== 'undefined' && Notification.permission === 'granted',
  );
  const [initialLastSeq, setInitialLastSeq] = useState(0);

  const triggerWicketNotification = useCallback(
    (ball: Ball) => {
      const title = `WICKET! ${ball.batter} OUT`;
      const body = `${ball.bowler} strikes (${ball.wicketType}) · ${ball.battingTeam} ${ball.scoreSummary}`;
      setWicketToast(`${title} — ${body}`);
      window.setTimeout(() => setWicketToast(null), 5000);

      if (notifEnabled && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
          void navigator.serviceWorker.ready.then((reg) =>
            reg.showNotification(title, {
              body,
              icon: '/icons/icon.svg',
              tag: `wicket-${ball.seq}`,
            }),
          );
        } else {
          new Notification(title, { body, icon: '/icons/icon.svg' });
        }
      }
    },
    [notifEnabled],
  );

  const loadInitialData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [matchesRes, matchRes, ballsRes, chatRes, lbRes, healthRes, liveRes] = await Promise.all([
        api.getMatches().catch(() => ({ matches: [] })),
        api.getMatch(matchId),
        api.getBalls(matchId, 0),
        api.getChat(matchId),
        api.getLeaderboard(matchId),
        api.health().catch(() => null),
        api.getLiveMatches().catch(() => null),
      ]);

      setAvailableMatches(matchesRes.matches);
      if (liveRes) {
        setLiveApiMatches(liveRes.matches);
        setLiveFeedState(liveRes.state);
      }
      setMatch(matchRes.match);
      setScoreboard(matchRes.scoreboard);
      setInningsSummaries(matchRes.inningsSummaries ?? []);
      setBalls(ballsRes.balls.slice(-40));
      setInitialLastSeq(Math.max(matchRes.scoreboard.lastSeq, ballsRes.lastSeq));
      setChatMessages(chatRes.messages);
      setLeaderboard(lbRes.leaderboard);
      if (healthRes) setHealth(healthRes);
      setUsingCache(false);

      saveCachedScorecard(matchId, {
        match: matchRes.match,
        scoreboard: matchRes.scoreboard,
        inningsSummaries: matchRes.inningsSummaries ?? [],
      });
    } catch {
      const cached = loadCachedScorecard(matchId);
      if (cached) {
        setMatch(cached.match);
        setScoreboard(cached.scoreboard);
        setInningsSummaries(cached.inningsSummaries);
        setUsingCache(true);
        setLoadError('You appear offline. Showing last cached scorecard.');
      } else {
        setLoadError('Unable to connect to Krikbuzz Live server.');
      }
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  const refreshUserPredictions = useCallback(async () => {
    if (!user) {
      setMyPredictions([]);
      return;
    }
    try {
      const res = await api.getMyPredictions(matchId);
      setMyPredictions(res.predictions);
    } catch {
      // ignore if token expired
    }
  }, [user, matchId]);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  useEffect(() => {
    void refreshUserPredictions();
  }, [refreshUserPredictions]);

  // Verify stored token on boot
  useEffect(() => {
    if (!user) return;
    void api.me().then((r) => setUser(r.user)).catch(() => {
      clearAuth();
      setUser(null);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { status: wsStatus, lastReplayCount, clearReplayBadge } = useMatchSocket({
    matchId,
    initialLastSeq,
    onBall: (ball, nextSb) => {
      setScoreboard(nextSb);
      setUsingCache(false);
      setBalls((prev) => {
        if (prev.some((b) => b.seq === ball.seq)) return prev;
        return [...prev, ball].slice(-40);
      });
      setAvailableMatches((prev) =>
        prev.map((m) => (m.id === nextSb.matchId ? { ...m, scoreboard: nextSb } : m)),
      );
      if (match) {
        saveCachedScorecard(matchId, {
          match,
          scoreboard: nextSb,
          inningsSummaries,
        });
      }

      if (ball.wicket) {
        setFlashType('wicket');
        triggerWicketNotification(ball);
        window.setTimeout(() => setFlashType('none'), 1500);
      } else if (ball.runsOffBat === 4 || ball.runsOffBat === 6) {
        setFlashType('boundary');
        window.setTimeout(() => setFlashType('none'), 900);
      }
    },
    onCommentary: (seq, commentary, source) => {
      setBalls((prev) =>
        prev.map((b) =>
          b.seq === seq ? { ...b, commentary, commentarySource: source } : b,
        ),
      );
    },
    onChat: (message) => {
      setChatMessages((prev) => {
        if (prev.some((m) => m.id === message.id)) return prev;
        return [...prev, message].slice(-80);
      });
    },
    onLeaderboard: (nextLb) => {
      setLeaderboard(nextLb);
      void refreshUserPredictions();
    },
    onInningsSummary: (summary) => {
      setInningsSummaries((prev) => {
        const filtered = prev.filter(
          (s) => !(s.cycle === summary.cycle && s.innings === summary.innings),
        );
        return [...filtered, summary].sort((a, b) => a.innings - b.innings);
      });
    },
    onSnapshot: (nextSb, summaries) => {
      setScoreboard(nextSb);
      setInningsSummaries(summaries);
    },
    onMatchReset: (nextSb, cycle) => {
      setScoreboard(nextSb);
      setInningsSummaries([]);
      setMatch((prev) => (prev ? { ...prev, currentCycle: cycle } : prev));
    },
  });

  useEffect(() => {
    if (lastReplayCount <= 0) return;
    const t = window.setTimeout(clearReplayBadge, 4500);
    return () => window.clearTimeout(t);
  }, [lastReplayCount, clearReplayBadge]);

  const toggleNotifications = async () => {
    if (typeof Notification === 'undefined') {
      setWicketToast('Notifications are not supported in this browser.');
      return;
    }
    if (notifEnabled) {
      setNotifEnabled(false);
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifEnabled(perm === 'granted');
    if (perm !== 'granted') {
      setWicketToast('Enable browser notifications to get wicket alerts.');
      window.setTimeout(() => setWicketToast(null), 3500);
    }
  };

  const handleLogout = () => {
    clearAuth();
    setUser(null);
    setMyPredictions([]);
    if (tab === 'admin') setTab('live');
  };

  const wsBadge =
    wsStatus === 'live'
      ? { label: 'Live', cls: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30', icon: Wifi }
      : wsStatus === 'reconnecting'
        ? { label: 'Syncing...', cls: 'bg-amber-500/15 text-amber-300 ring-amber-500/30', icon: RefreshCw }
        : wsStatus === 'offline'
          ? { label: 'Offline', cls: 'bg-rose-500/15 text-rose-300 ring-rose-500/30', icon: WifiOff }
          : { label: 'Connecting', cls: 'bg-slate-800 text-slate-300 ring-slate-700', icon: RefreshCw };

  const WsIcon = wsBadge.icon;

  return (
    <div className="min-h-screen pb-24 lg:pb-10">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <img src="/icons/icon.svg" alt="" className="h-8 w-8 rounded-lg shadow" />
            <div>
              <h1 className="text-base font-extrabold tracking-tight text-white sm:text-lg">
                Krikbuzz <span className="text-emerald-400">Live</span>
              </h1>
            </div>
            <span
              className={`ml-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${wsBadge.cls}`}
            >
              <WsIcon className={`h-3 w-3 ${wsStatus === 'reconnecting' ? 'animate-spin' : ''}`} />
              {wsBadge.label}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void toggleNotifications()}
              title={notifEnabled ? 'Disable wicket alerts' : 'Enable wicket push alerts'}
              aria-label={notifEnabled ? 'Disable wicket alerts' : 'Enable wicket alerts'}
              className={`rounded-lg border p-2 transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
                notifEnabled
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
              }`}
            >
              {notifEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
            </button>

            {user ? (
              <div className="flex items-center gap-2">
                <div className="hidden items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 sm:flex">
                  {user.role === 'admin' ? (
                    <Shield className="h-3.5 w-3.5 text-amber-400" />
                  ) : (
                    <UserIcon className="h-3.5 w-3.5 text-emerald-400" />
                  )}
                  <span className="max-w-[120px] truncate font-medium">{user.name}</span>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Log out"
                  title="Log out"
                  className="rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-400 transition hover:border-rose-500/40 hover:text-rose-300"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthOpen(true)}
                className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-400"
              >
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Match Switcher */}
      {availableMatches.length > 1 && (
        <div className="border-b border-slate-800/70 bg-slate-950/70">
          <div className="mx-auto flex max-w-6xl gap-2 overflow-x-auto px-4 py-2" role="tablist" aria-label="Switch match">
            {availableMatches.map((m) => {
              const selected = m.id === matchId;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => {
                    if (m.id === matchId) return;
                    setBalls([]);
                    setInningsSummaries([]);
                    setChatMessages([]);
                    setLeaderboard([]);
                    setMyPredictions([]);
                    setInitialLastSeq(m.scoreboard?.lastSeq ?? 0);
                    setMatchId(m.id);
                    const url = new URL(window.location.href);
                    url.searchParams.set('match', m.id);
                    window.history.replaceState({}, '', url);
                  }}
                  className={`flex shrink-0 items-center gap-2 rounded-xl border px-3 py-1.5 text-xs transition ${
                    selected
                      ? 'border-emerald-500/60 bg-emerald-500/15 font-semibold text-white'
                      : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${selected ? 'animate-pulse bg-emerald-400' : 'bg-slate-500'}`} />
                  <span>{m.title}</span>
                  <span className="font-mono text-[11px] text-emerald-300 tabular-nums">
                    {m.scoreboard.runs}/{m.scoreboard.wickets} ({m.scoreboard.overs})
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Banners */}
      <div className="mx-auto max-w-6xl space-y-2 px-4 pt-3">
        {wicketToast && (
          <div
            role="alert"
            aria-live="assertive"
            className="animate-slide-in rounded-xl border border-rose-400/50 bg-rose-600/20 px-4 py-2.5 text-sm font-semibold text-rose-100 shadow-lg"
          >
            {wicketToast}
          </div>
        )}

        {lastReplayCount > 0 && (
          <div
            role="status"
            className="rounded-xl border border-sky-400/40 bg-sky-500/15 px-4 py-2 text-xs font-medium text-sky-200"
          >
            Reconnected cleanly — replayed {lastReplayCount} missed{' '}
            {lastReplayCount === 1 ? 'ball' : 'balls'} in order with zero gaps.
          </div>
        )}

        {usingCache && (
          <div
            role="status"
            className="flex items-center justify-between rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs text-amber-200"
          >
            <span>Offline mode — displaying your cached scorecard snapshot.</span>
            <button
              type="button"
              onClick={() => void loadInitialData()}
              className="font-semibold underline"
            >
              Retry
            </button>
          </div>
        )}
      </div>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl space-y-4 px-4 pt-3">
        <LiveMatchesStrip
          matches={liveApiMatches}
          state={liveFeedState}
          refreshing={refreshingLive}
          onRefresh={() => {
            setRefreshingLive(true);
            void api
              .refreshLiveMatches()
              .then((res) => {
                setLiveApiMatches(res.matches);
                setLiveFeedState(res.state);
              })
              .finally(() => setRefreshingLive(false));
          }}
        />
        {loading ? (
          <div className="space-y-4">
            <div className="h-56 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/70" />
            <div className="h-24 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/60" />
            <div className="h-24 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/60" />
          </div>
        ) : loadError && !scoreboard ? (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-8 text-center">
            <p className="text-sm font-semibold text-rose-200">{loadError}</p>
            <button
              type="button"
              onClick={() => void loadInitialData()}
              className="mt-4 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              Retry connection
            </button>
          </div>
        ) : (
          match &&
          scoreboard && (
            <div className="grid gap-5 lg:grid-cols-12">
              {/* Left Column: Scoreboard + Desktop Feed */}
              <div className="space-y-5 lg:col-span-7">
                <ScoreboardHero
                  match={match}
                  scoreboard={scoreboard}
                  inningsSummaries={inningsSummaries}
                  flashType={flashType}
                />

                {/* Desktop Ball Feed always visible */}
                <div className="hidden lg:block">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                      <Activity className="h-4 w-4 text-emerald-400" /> Ball-by-Ball Commentary
                    </h2>
                    <span className="font-mono text-xs text-slate-500">
                      {balls.length} recent · seq #{scoreboard.lastSeq}
                    </span>
                  </div>
                  <BallFeed balls={balls} loading={false} />
                </div>

                {/* Mobile Active Tab Content */}
                <div className="lg:hidden">
                  {tab === 'live' && <BallFeed balls={balls} loading={false} />}
                  {tab === 'predict' && (
                    <PredictionsPanel
                      matchId={matchId}
                      scoreboard={scoreboard}
                      user={user}
                      myPredictions={myPredictions}
                      leaderboard={leaderboard}
                      onPredictionCreated={(p) =>
                        setMyPredictions((prev) => [p, ...prev])
                      }
                      onRequireAuth={() => setAuthOpen(true)}
                    />
                  )}
                  {tab === 'chat' && (
                    <ChatPanel
                      matchId={matchId}
                      user={user}
                      messages={chatMessages}
                      onRequireAuth={() => setAuthOpen(true)}
                    />
                  )}
                  {tab === 'ask' && <AskPanel matchId={matchId} />}
                  {tab === 'admin' && user?.role === 'admin' && (
                    <AdminPanel
                      matchId={matchId}
                      health={health}
                      onRefreshHealth={() => void api.health().then(setHealth).catch(() => undefined)}
                    />
                  )}
                </div>
              </div>

              {/* Right Column: Desktop Interactive Hub */}
              <div className="hidden space-y-4 lg:col-span-5 lg:block">
                <div className="sticky top-20 space-y-4">
                  <div
                    role="tablist"
                    aria-label="Match centre panels"
                    className={`grid gap-1 rounded-xl border border-slate-800 bg-slate-900/90 p-1 ${
                      user?.role === 'admin' ? 'grid-cols-4' : 'grid-cols-3'
                    }`}
                  >
                    {(
                      [
                        { key: 'predict', label: 'Predict', icon: Target },
                        { key: 'chat', label: 'Chat', icon: MessageSquare },
                        { key: 'ask', label: 'Ask AI', icon: Sparkles },
                        ...(user?.role === 'admin'
                          ? [{ key: 'admin' as const, label: 'Admin', icon: Shield }]
                          : []),
                      ] as const
                    ).map((item) => {
                      const active =
                        tab === item.key || (tab === 'live' && item.key === 'predict');
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setTab(item.key)}
                          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
                            active
                              ? 'bg-emerald-600 text-white shadow'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          {item.label}
                        </button>
                      );
                    })}
                  </div>

                  {(tab === 'predict' || tab === 'live') && (
                    <PredictionsPanel
                      matchId={matchId}
                      scoreboard={scoreboard}
                      user={user}
                      myPredictions={myPredictions}
                      leaderboard={leaderboard}
                      onPredictionCreated={(p) =>
                        setMyPredictions((prev) => [p, ...prev])
                      }
                      onRequireAuth={() => setAuthOpen(true)}
                    />
                  )}
                  {tab === 'chat' && (
                    <ChatPanel
                      matchId={matchId}
                      user={user}
                      messages={chatMessages}
                      onRequireAuth={() => setAuthOpen(true)}
                    />
                  )}
                  {tab === 'ask' && <AskPanel matchId={matchId} />}
                  {tab === 'admin' && user?.role === 'admin' && (
                    <AdminPanel
                      matchId={matchId}
                      health={health}
                      onRefreshHealth={() => void api.health().then(setHealth).catch(() => undefined)}
                    />
                  )}
                </div>
              </div>
            </div>
          )
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Primary navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-800/90 bg-slate-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
      >
        <div className={`mx-auto grid max-w-lg ${user?.role === 'admin' ? 'grid-cols-5' : 'grid-cols-4'}`}>
          {(
            [
              { key: 'live', label: 'Live', icon: Activity },
              { key: 'predict', label: 'Predict', icon: Target },
              { key: 'chat', label: 'Chat', icon: MessageSquare },
              { key: 'ask', label: 'Ask AI', icon: Sparkles },
              ...(user?.role === 'admin'
                ? [{ key: 'admin' as const, label: 'Admin', icon: Shield }]
                : []),
            ] as const
          ).map((item) => {
            const active = tab === item.key;
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`flex flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-medium transition ${
                  active ? 'text-emerald-400' : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onSuccess={(u) => setUser(u)}
      />
    </div>
  );
}
