import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, Shield, Target, User as UserIcon } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { NotificationSettingsCard } from '../components/NotificationSettingsCard';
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

  if (loading) return <div className="kb-card h-48 animate-pulse" />;

  if (!user) {
    return (
      <div className="kb-card mx-auto max-w-md p-8 text-center">
        <UserIcon className="mx-auto h-8 w-8 text-[#94A3B8]" />
        <h1 className="mt-3 font-display text-lg font-bold text-[#172B4D]">Log in to view your profile</h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Manage desktop push notifications, view your predictions, and track your points.
        </p>
        <Link
          to="/login"
          className="mt-5 inline-flex rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1D4ED8]"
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
      <section className="kb-card flex flex-wrap items-center justify-between gap-4 p-6">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EFF6FF] ring-1 ring-[#BFDBFE]">
            {user.role === 'admin' ? (
              <Shield className="h-7 w-7 text-[#2563EB]" />
            ) : (
              <UserIcon className="h-7 w-7 text-[#2563EB]" />
            )}
          </div>
          <div>
            <h1 className="font-display text-xl font-extrabold text-[#172B4D]">{user.name}</h1>
            <p className="text-sm text-[#64748B]">{user.email}</p>
            <span className="mt-1.5 inline-block rounded-full bg-[#EFF6FF] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#2563EB]">
              Role: {user.role}
            </span>
          </div>
        </div>

        <Link
          to="/predictions"
          className="rounded-xl bg-[#2563EB] px-4 py-2 text-xs font-bold text-white hover:bg-[#1D4ED8]"
        >
          Make a Prediction
        </Link>
      </section>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Total Points', value: totalPoints, cls: 'text-[#2563EB]' },
          { label: 'Predictions', value: predictions.length, cls: 'text-[#172B4D]' },
          { label: 'Exact Hits', value: exactHits, cls: 'text-[#16A36A]' },
          { label: 'Close Hits', value: closeHits, cls: 'text-[#B45309]' },
        ].map((stat) => (
          <div key={stat.label} className="kb-card p-4 text-center">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">{stat.label}</div>
            <div className={`mt-1 font-mono text-2xl font-extrabold tabular-nums ${stat.cls}`}>{stat.value}</div>
          </div>
        ))}
      </div>

      <NotificationSettingsCard />

      <section className="kb-card p-6">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#172B4D]">
          <Target className="h-4 w-4 text-[#2563EB]" /> Prediction History
        </h2>
        {fetching ? (
          <div className="h-24 animate-pulse rounded-xl bg-[#F4F5F7]" />
        ) : predictions.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#64748B]">
            No predictions yet. Predict the next over on the live match page!
          </p>
        ) : (
          <div className="divide-y divide-[#E2E8F0]">
            {predictions.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                <div className="flex items-center gap-2 text-[#475569]">
                  <Award className="h-3.5 w-3.5 text-[#2563EB]" />
                  <span>
                    Cycle {p.cycle} · Inn {p.innings}, Ov {p.over} · Pick:{' '}
                    <strong className="font-mono text-[#172B4D]">{p.bucket}</strong>
                  </span>
                </div>
                {p.scored ? (
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-mono font-bold ${
                      p.points === 10
                        ? 'bg-[#F0FDF4] text-[#16A36A]'
                        : p.points === 3
                          ? 'bg-[#FFFBEB] text-[#B45309]'
                          : 'bg-[#F4F5F7] text-[#64748B]'
                    }`}
                  >
                    +{p.points} pts ({p.actualRuns}r · {p.actualBucket})
                  </span>
                ) : (
                  <span className="rounded-full bg-[#EFF6FF] px-2.5 py-0.5 font-semibold text-[#2563EB]">
                    Pending
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
