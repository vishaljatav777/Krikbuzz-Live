import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { AdminPanel } from '../components/AdminPanel';
import type { HealthInfo, MatchInfo, Scoreboard } from '../types';

export function AdminPage() {
  const { user, loading } = useAuth();
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [matches, setMatches] = useState<Array<MatchInfo & { scoreboard: Scoreboard }>>([]);
  const [matchId, setMatchId] = useState('demo');

  const refreshHealth = () => {
    void api.health().then(setHealth).catch(() => undefined);
  };

  useEffect(() => {
    if (user?.role !== 'admin') return;
    refreshHealth();
    void api.getMatches().then((r) => setMatches(r.matches)).catch(() => undefined);
  }, [user]);

  if (loading) return <div className="h-48 animate-pulse rounded-2xl bg-slate-900/70" />;

  if (!user || user.role !== 'admin') {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-rose-500/30 bg-rose-500/10 p-8 text-center">
        <ShieldAlert className="mx-auto h-9 w-9 text-rose-400" />
        <h1 className="mt-3 text-lg font-bold text-white">Admin Access Required</h1>
        <p className="mt-1 text-sm text-rose-200/80">
          Simulator controls and system diagnostics are restricted to accounts with the{' '}
          <code className="font-mono">admin</code> role.
        </p>
        <Link
          to={user ? '/' : '/login'}
          className="mt-5 inline-flex rounded-xl bg-slate-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-700"
        >
          {user ? 'Back to Matches' : 'Sign in as Admin'}
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-white">Admin Dashboard</h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Control live match simulation, inject deliveries, and inspect backend health.
          </p>
        </div>

        <select
          value={matchId}
          onChange={(e) => setMatchId(e.target.value)}
          aria-label="Target match for simulator"
          className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-white focus:border-amber-500 focus:outline-none"
        >
          {matches.length === 0 ? (
            <option value="demo">India vs Australia (demo)</option>
          ) : (
            matches.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title} ({m.id})
              </option>
            ))
          )}
        </select>
      </div>

      <AdminPanel matchId={matchId} health={health} onRefreshHealth={refreshHealth} />
    </div>
  );
}

