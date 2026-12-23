import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Target } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { useMatchSocket } from '../hooks/useMatchSocket';
import { PredictionsPanel } from '../components/PredictionsPanel';
import type { LeaderboardEntry, Prediction, Scoreboard } from '../types';

const MATCH_ID = 'demo';

export function PredictionsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [scoreboard, setScoreboard] = useState<Scoreboard | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myPredictions, setMyPredictions] = useState<Prediction[]>([]);
  const [loading, setLoading] = useState(true);

  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void Promise.all([
      api.getMatch(MATCH_ID),
      api.getLeaderboard(MATCH_ID).catch(() => ({ leaderboard: [] })),
      user ? api.getMyPredictions(MATCH_ID).catch(() => ({ predictions: [] })) : { predictions: [] },
    ]).then(([match, ranks, mine]) => {
      if (!active) return;
      setScoreboard(match.scoreboard);
      setLeaderboard(ranks.leaderboard);
      setMyPredictions(mine.predictions);
    }).catch(() => {
      if (active) setScoreboard(null);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [user?.id, reload]);

  useMatchSocket({
    matchId: MATCH_ID,
    initialLastSeq: scoreboard?.lastSeq || -1,
    enabled: !loading && Boolean(scoreboard),
    onBall: (_ball, nextSb) => setScoreboard(nextSb),
    onCommentary: () => undefined,
    onChat: () => undefined,
    onLeaderboard: (nextLb) => {
      setLeaderboard(nextLb);
      if (user) {
        void api.getMyPredictions(MATCH_ID).then((r) => setMyPredictions(r.predictions)).catch(() => undefined);
      }
    },
    onInningsSummary: () => undefined,
    onSnapshot: (nextSb, _summaries, replayed) => {
      setScoreboard(nextSb);
      if (replayed) {
        void api.getLeaderboard(MATCH_ID).then((r) => setLeaderboard(r.leaderboard)).catch(() => undefined);
        if (user) void api.getMyPredictions(MATCH_ID).then((r) => setMyPredictions(r.predictions)).catch(() => undefined);
      }
    },
    onMatchReset: (nextSb) => setScoreboard(nextSb),
  });

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="flex items-center gap-2 font-display text-2xl font-extrabold text-[#172B4D]">
          <Target className="h-6 w-6 text-[#2563EB]" /> Over Predictions
        </h1>
        <p className="mt-1 text-xs text-[#64748B]">
          Predict runs for the upcoming over — locks automatically when the first ball is bowled.
        </p>
      </div>

      {loading ? (
        <div className="kb-card h-64 animate-pulse" />
      ) : !scoreboard ? (
        <div role="alert" className="kb-card p-6 text-center text-sm">
          Could not load the match.
          <button type="button" onClick={() => setReload((n) => n + 1)} className="ml-3 font-bold text-[#2563EB] underline">
            Retry
          </button>
        </div>
      ) : (
        <PredictionsPanel
          key={scoreboard.cycle}
          matchId={MATCH_ID}
          scoreboard={scoreboard}
          user={user}
          myPredictions={myPredictions}
          leaderboard={leaderboard}
          onPredictionCreated={(p) => setMyPredictions((prev) => [p, ...prev])}
          onRequireAuth={() => navigate('/login')}
        />
      )}
    </div>
  );
}
