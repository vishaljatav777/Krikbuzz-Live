import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, Shield, Target, User as UserIcon } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import type { Prediction } from '../types';

export function ProfilePage() {
  const { user, loading } = useAuth();
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [fetching, setFetching] = useState(false);

  useEffect(() => {
    if (!user) return;
    setFetching(true);
    void api
      .getMyPredictions('demo')
      .then((res) => setPredictions(res.predictions))
      .catch(() => undefined)
      .finally(() => setFetching(false));
  }, [user]);

  if (loading) {
    return <div className="h-48 animate-pulse rounded-2xl bg-slate-900/70" />;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-slate-900/80 p-8 text-center">
        <UserIcon className="mx-auto h-8 w-8 text-slate-500" />
        <h1 className="mt-3 text-lg font-bold text-white">Sign in to view your profile</h1>
        <p className="mt-1 text-sm text-slate-400">
          Track your over predictions, points, and leaderboard rank.
        </p>
        <Link
          to="/login"
          className="mt-5 inline-flex rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500"
        >
          Log in
        </Link>
      </div>
    );
  }

  const scored = predictions.filter((p) => p.scored);
  const totalPoints = scored.reduce((sum, p) => sum + (p.points ?? 0), 0);
  const exactHits = scored.filter((p) => p.points === 10).length;
  const closeHits = scored.filter((p) => p.points === 3).length;

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/85 p-6">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 ring-1 ring-emerald-500/30">
            {user.role === 'admin' ? (
              <Shield className="h-7 w-7 text-amber-400" />
            ) : (
              <UserIcon className="h-7 w-7 text-emerald-400" />
            )}
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-white">{user.name}</h1>
            <p className="text-sm text-slate-400">{user.email}</p>
            <span
              className={`mt-1.5 inline-block rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                user.role === 'admin'
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-emerald-500/15 text-emerald-300'
              }`}
            >
              Role: {user.role}
            </span>
          </div>
        </div>

        <Link
          to="/match/demo"
          className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
        >
          Make a Prediction
        </Link>
      </section>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Total Points', value: totalPoints, cls: 'text-amber-300' },
          { label: 'Predictions', value: predictions.length, cls: 'text-white' },
          { label: 'Exact Hits', value: exactHits, cls: 'text-emerald-300' },
          { label: 'Close Hits', value: closeHits, cls: 'text-sky-300' },
        ].map((stat) => (
          <div key={stat.label} className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 text-center">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{stat.label}</div>
            <div className={`mt-1 font-mono text-2xl font-extrabold tabular-nums ${stat.cls}`}>{stat.value}</div>
          </div>
        ))}
      </div>

      <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
          <Target className="h-4 w-4 text-emerald-400" /> Prediction History (`demo`)
        </h2>
        {fetching ? (
          <div className="h-24 animate-pulse rounded-xl bg-slate-800/60" />
        ) : predictions.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            No predictions yet. Head to the live match to predict the next over!
          </p>
        ) : (
          <div className="space-y-2">
            {predictions.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-950/60 px-4 py-2.5 text-xs">
                <div className="flex items-center gap-2 text-slate-300">
                  <Award className="h-3.5 w-3.5 text-sky-400" />
                  <span>
                    Cycle {p.cycle} · Innings {p.innings}, Over {p.over} · Pick:{' '}
                    <strong className="font-mono text-white">{p.bucket}</strong>
                  </span>
                </div>
                {p.scored ? (
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-mono font-bold ${
                      p.points === 10
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : p.points === 3
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    +{p.points} pts ({p.actualRuns}r · {p.actualBucket})
                  </span>
                ) : (
                  <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 text-sky-300">Pending</span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

