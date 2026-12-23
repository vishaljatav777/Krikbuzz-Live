import { useCallback, useEffect, useState } from 'react';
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

  const load = useCallback(async () => {
    try {
      const [mRes, lbRes] = await Promise.all([
        api.getMatch(MATCH_ID),
        api.getLeaderboard(MATCH_ID),
      ]);
      setScoreboard(mRes.scoreboard);
      setLeaderboard(lbRes.leaderboard);
      if (user) {
        const my = await api.getMyPredictions(MATCH_ID).catch(() => ({ predictions: [] }));
        setMyPredictions(my.predictions);
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  useMatchSocket({
    matchId: MATCH_ID,
    initialLastSeq: scoreboard?.lastSeq ?? 0,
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
    onSnapshot: (nextSb) => setScoreboard(nextSb),
    onMatchReset: (nextSb) => setScoreboard(nextSb),
  });

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-white">
          <Target className="h-6 w-6 text-emerald-400" /> Over Predictions
        </h1>
        <p className="mt-1 text-xs text-slate-400">
          Live predictions for <strong>India vs Australia (demo)</strong> — locked the moment an over starts.
        </p>
      </div>

      {loading || !scoreboard ? (
        <div className="h-64 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/70" />
      ) : (
        <PredictionsPanel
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
