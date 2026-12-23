import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  Bell,
  BellOff,
  MessageSquare,
  RefreshCw,
  Sparkles,
  Target,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { api, loadCachedScorecard, saveCachedScorecard } from '../api';
import { useAuth } from '../context/AuthContext';
import { useMatchSocket } from '../hooks/useMatchSocket';
import { ScoreboardHero } from '../components/ScoreboardHero';
import { BallFeed } from '../components/BallFeed';
import { PredictionsPanel } from '../components/PredictionsPanel';
import { ChatPanel } from '../components/ChatPanel';
import { AskPanel } from '../components/AskPanel';
import type {
  Ball,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  MatchInfo,
  Prediction,
  Scoreboard,
} from '../types';

type PanelTab = 'feed' | 'predict' | 'chat' | 'ask';

export function MatchPage() {
  const { id } = useParams<{ id: string }>();
  const matchId = id || 'demo';
  const navigate = useNavigate();
  const { user } = useAuth();

  const [tab, setTab] = useState<PanelTab>('predict');
  const [match, setMatch] = useState<MatchInfo | null>(null);
  const [scoreboard, setScoreboard] = useState<Scoreboard | null>(null);
  const [balls, setBalls] = useState<Ball[]>([]);
  const [inningsSummaries, setInningsSummaries] = useState<InningsSummary[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myPredictions, setMyPredictions] = useState<Prediction[]>([]);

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

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setBalls([]);
    setChatMessages([]);
    setLeaderboard([]);
    setInningsSummaries([]);

    try {
      const [matchRes, ballsRes, chatRes, lbRes] = await Promise.all([
        api.getMatch(matchId),
        api.getBalls(matchId, 0),
        api.getChat(matchId),
        api.getLeaderboard(matchId),
      ]);

      setMatch(matchRes.match);
      setScoreboard(matchRes.scoreboard);
      setInningsSummaries(matchRes.inningsSummaries ?? []);
      setBalls(ballsRes.balls.slice(-40));
      setInitialLastSeq(Math.max(matchRes.scoreboard.lastSeq, ballsRes.lastSeq));
      setChatMessages(chatRes.messages);
      setLeaderboard(lbRes.leaderboard);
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
        setLoadError('Offline mode — showing cached scorecard.');
      } else {
        setLoadError(`Could not load match "${matchId}".`);
      }
    } finally {
      setLoading(false);
    }
  }, [matchId]);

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
    void loadData();
  }, [loadData]);

  useEffect(() => {
    void refreshMyPredictions();
  }, [refreshMyPredictions]);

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
      if (match) {
        saveCachedScorecard(matchId, { match, scoreboard: nextSb, inningsSummaries });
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
        prev.map((b) => (b.seq === seq ? { ...b, commentary, commentarySource: source } : b)),
      );
    },
    onChat: (message) => {
      setChatMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message].slice(-80)));
    },
    onChatDeleted: (messageId) => {
      setChatMessages((prev) => prev.filter((m) => m.id !== messageId));
    },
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
    onSnapshot: (nextSb, summaries) => {
      setScoreboard(nextSb);
      setInningsSummaries(summaries);
    },
    onMatchReset: (nextSb, cycle, nextMatch) => {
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
  };

  const wsBadge =
    wsStatus === 'live'
      ? { label: 'Live WS', cls: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30', icon: Wifi }
      : wsStatus === 'reconnecting'
        ? { label: 'Syncing...', cls: 'bg-amber-500/15 text-amber-300 ring-amber-500/30', icon: RefreshCw }
        : wsStatus === 'offline'
          ? { label: 'Offline', cls: 'bg-rose-500/15 text-rose-300 ring-rose-500/30', icon: WifiOff }
          : { label: 'Connecting', cls: 'bg-slate-800 text-slate-300 ring-slate-700', icon: RefreshCw };
  const WsIcon = wsBadge.icon;

  return (
    <div className="space-y-4">
      {/* Sub-header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 transition hover:text-white">
          <ArrowLeft className="h-3.5 w-3.5" /> All matches
        </Link>
        <div className="flex items-center gap-2">
          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${wsBadge.cls}`}>
            <WsIcon className={`h-3 w-3 ${wsStatus === 'reconnecting' ? 'animate-spin' : ''}`} />
            {wsBadge.label}
          </span>
          <button
            type="button"
            onClick={() => void toggleNotifications()}
            aria-label={notifEnabled ? 'Disable wicket alerts' : 'Enable wicket alerts'}
            title={notifEnabled ? 'Disable wicket alerts' : 'Enable wicket alerts'}
            className={`rounded-lg border p-1.5 transition ${
              notifEnabled
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-white'
            }`}
          >
            {notifEnabled ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {wicketToast && (
        <div role="alert" aria-live="assertive" className="animate-slide-in rounded-xl border border-rose-400/50 bg-rose-600/20 px-4 py-2.5 text-sm font-semibold text-rose-100 shadow-lg">
          {wicketToast}
        </div>
      )}

      {lastReplayCount > 0 && (
        <div role="status" className="rounded-xl border border-sky-400/40 bg-sky-500/15 px-4 py-2 text-xs font-medium text-sky-200">
          Reconnected cleanly — replayed {lastReplayCount} missed {lastReplayCount === 1 ? 'ball' : 'balls'} in order.
        </div>
      )}

      {usingCache && (
        <div role="status" className="flex items-center justify-between rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
          <span>Offline mode — displaying cached scorecard snapshot.</span>
          <button type="button" onClick={() => void loadData()} className="font-semibold underline">
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          <div className="h-56 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/70" />
          <div className="h-24 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/60" />
        </div>
      ) : loadError && !scoreboard ? (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-8 text-center">
          <p className="text-sm font-semibold text-rose-200">{loadError}</p>
          <button
            type="button"
            onClick={() => void loadData()}
            className="mt-4 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
          >
            Retry
          </button>
        </div>
      ) : (
        match &&
        scoreboard && (
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Left column */}
            <div className="space-y-5 lg:col-span-7">
              <ScoreboardHero
                match={match}
                scoreboard={scoreboard}
                inningsSummaries={inningsSummaries}
                flashType={flashType}
              />

              {/* Recent Overs Strip */}
              {scoreboard.recentOvers.length > 0 && (
                <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
                  <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Recent Overs
                  </h2>
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {scoreboard.recentOvers.slice(-6).reverse().map((ov) => (
                      <div
                        key={`${ov.innings}-${ov.over}`}
                        className="shrink-0 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-semibold text-slate-300">
                            Inn {ov.innings} · Ov {ov.over}
                          </span>
                          <span className="font-mono font-bold text-amber-300">{ov.runs}r</span>
                        </div>
                        <div className="mt-1 flex gap-1 font-mono text-[10px] text-slate-400">
                          {ov.balls.map((t, i) => (
                            <span key={i} className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-200">
                              {t}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Mobile Panel Tabs */}
              <div className="grid grid-cols-4 gap-1 rounded-xl border border-slate-800 bg-slate-900/90 p-1 lg:hidden">
                {(
                  [
                    { key: 'feed', label: 'Feed', icon: Activity },
                    { key: 'predict', label: 'Predict', icon: Target },
                    { key: 'chat', label: 'Chat', icon: MessageSquare },
                    { key: 'ask', label: 'Ask AI', icon: Sparkles },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setTab(item.key)}
                      className={`flex items-center justify-center gap-1 rounded-lg py-2 text-xs font-semibold transition ${
                        active ? 'bg-emerald-600 text-white' : 'text-slate-400'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" /> {item.label}
                    </button>
                  );
                })}
              </div>

              <div className="lg:hidden">
                {tab === 'feed' && <BallFeed balls={balls} loading={false} />}
                {tab === 'predict' && (
                  <PredictionsPanel
                    matchId={matchId}
                    scoreboard={scoreboard}
                    user={user}
                    myPredictions={myPredictions}
                    leaderboard={leaderboard}
                    onPredictionCreated={(p) => setMyPredictions((prev) => [p, ...prev])}
                    onRequireAuth={() => navigate('/login')}
                  />
                )}
                {tab === 'chat' && (
                  <ChatPanel
                    matchId={matchId}
                    user={user}
                    messages={chatMessages}
                    onRequireAuth={() => navigate('/login')}
                  />
                )}
                {tab === 'ask' && <AskPanel matchId={matchId} />}
              </div>

              {/* Desktop Ball Feed */}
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
            </div>

            {/* Right column (desktop) */}
            <div className="hidden space-y-4 lg:col-span-5 lg:block">
              <div className="sticky top-20 space-y-4">
                <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-800 bg-slate-900/90 p-1">
                  {(
                    [
                      { key: 'predict', label: 'Predict', icon: Target },
                      { key: 'chat', label: 'Chat', icon: MessageSquare },
                      { key: 'ask', label: 'Ask AI', icon: Sparkles },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    const active = tab === item.key || (tab === 'feed' && item.key === 'predict');
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => setTab(item.key)}
                        className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                          active ? 'bg-emerald-600 text-white shadow' : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" /> {item.label}
                      </button>
                    );
                  })}
                </div>

                {(tab === 'predict' || tab === 'feed') && (
                  <PredictionsPanel
                    matchId={matchId}
                    scoreboard={scoreboard}
                    user={user}
                    myPredictions={myPredictions}
                    leaderboard={leaderboard}
                    onPredictionCreated={(p) => setMyPredictions((prev) => [p, ...prev])}
                    onRequireAuth={() => navigate('/login')}
                  />
                )}
                {tab === 'chat' && (
                  <ChatPanel
                    matchId={matchId}
                    user={user}
                    messages={chatMessages}
                    onRequireAuth={() => navigate('/login')}
                  />
                )}
                {tab === 'ask' && <AskPanel matchId={matchId} />}
              </div>
            </div>
          </div>
        )
      )}
    </div>
  );
}

