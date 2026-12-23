import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
  Target,
  Trash2,
  Users,
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { AdminPanel } from '../components/AdminPanel';
import type {
  ChatMessage,
  HealthInfo,
  MatchInfo,
  Prediction,
  Scoreboard,
  User,
} from '../types';

type AdminTab = 'simulator' | 'users' | 'predictions' | 'chat';

export function AdminPage() {
  const { user, loading } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>('simulator');
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [matches, setMatches] = useState<Array<MatchInfo & { scoreboard: Scoreboard }>>([]);
  const [matchId, setMatchId] = useState('demo');
  const [users, setUsers] = useState<User[]>([]);
  const [predictions, setPredictions] = useState<
    Array<Prediction & { userName: string; userEmail: string }>
  >([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [busyDelete, setBusyDelete] = useState<number | null>(null);

  const refreshHealth = useCallback(() => {
    void api.health().then(setHealth).catch(() => undefined);
  }, []);

  const refreshAdminData = useCallback(() => {
    if (user?.role !== 'admin') return;
    refreshHealth();
    void api.getMatches().then((r) => setMatches(r.matches)).catch(() => undefined);
    void api.adminGetUsers().then((r) => setUsers(r.users)).catch(() => undefined);
    void api.adminGetPredictions(matchId).then((r) => setPredictions(r.predictions)).catch(() => undefined);
    void api.adminGetChat(matchId).then((r) => setChatMessages(r.messages)).catch(() => undefined);
  }, [user, matchId, refreshHealth]);

  useEffect(() => {
    refreshAdminData();
  }, [refreshAdminData]);

  const handleDeleteChat = async (id: number) => {
    setBusyDelete(id);
    try {
      await api.adminDeleteChat(id);
      setChatMessages((prev) => prev.filter((m) => m.id !== id));
    } finally {
      setBusyDelete(null);
    }
  };

  if (loading) return <div className="h-48 animate-pulse rounded-2xl bg-slate-900/70" />;

  if (!user || user.role !== 'admin') {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-rose-500/30 bg-rose-500/10 p-8 text-center">
        <ShieldAlert className="mx-auto h-9 w-9 text-rose-400" />
        <h1 className="mt-3 text-lg font-bold text-white">Admin Access Required</h1>
        <p className="mt-1 text-sm text-rose-200/80">
          Simulator controls, user lists, chat moderation, and prediction audits are restricted to
          accounts with the <code className="font-mono">admin</code> role.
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
            Manage simulation, monitor users, inspect predictions, and moderate live fan chat.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={matchId}
            onChange={(e) => setMatchId(e.target.value)}
            aria-label="Target match"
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
          <button
            type="button"
            onClick={refreshAdminData}
            aria-label="Refresh admin data"
            className="rounded-xl border border-slate-700 bg-slate-900 p-2 text-slate-300 transition hover:border-emerald-500 hover:text-white"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Admin sections"
        className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-800 bg-slate-900/80 p-1 sm:grid-cols-4"
      >
        {(
          [
            { key: 'simulator', label: 'Simulator', icon: Activity },
            { key: 'users', label: `Users (${users.length})`, icon: Users },
            { key: 'predictions', label: `Predictions (${predictions.length})`, icon: Target },
            { key: 'chat', label: `Chat (${chatMessages.length})`, icon: MessageSquare },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(item.key)}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                active ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-500/40' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {item.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'simulator' && (
        <AdminPanel matchId={matchId} health={health} onRefreshHealth={refreshHealth} />
      )}

      {activeTab === 'users' && (
        <section className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-500">
                <th className="py-2 pr-3">Name</th>
                <th className="py-2 px-3">Email</th>
                <th className="py-2 px-3">Role</th>
                <th className="py-2 pl-3 text-right">Joined</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 pr-3 font-medium text-white">{u.name}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-300">{u.email}</td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                        u.role === 'admin'
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-emerald-500/15 text-emerald-300'
                      }`}
                    >
                      {u.role}
                    </span>
                  </td>
                  <td className="py-2.5 pl-3 text-right text-slate-500">
                    {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {activeTab === 'predictions' && (
        <section className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
          {predictions.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              No predictions recorded for {matchId}.
            </p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-500">
                  <th className="py-2 pr-3">Fan</th>
                  <th className="py-2 px-3">Target</th>
                  <th className="py-2 px-3">Pick</th>
                  <th className="py-2 px-3">Actual</th>
                  <th className="py-2 pl-3 text-right">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {predictions.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2 pr-3 font-medium text-white">{p.userName}</td>
                    <td className="py-2 px-3 font-mono text-slate-300">
                      C{p.cycle} · Inn {p.innings} Ov {p.over}
                    </td>
                    <td className="py-2 px-3 font-mono text-sky-300">{p.bucket}</td>
                    <td className="py-2 px-3 font-mono text-slate-400">
                      {p.scored ? `${p.actualRuns} (${p.actualBucket})` : 'Pending'}
                    </td>
                    <td className="py-2 pl-3 text-right font-mono font-bold text-amber-300">
                      {p.scored ? `+${p.points}` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {activeTab === 'chat' && (
        <section className="space-y-2 rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
          {chatMessages.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              No chat messages recorded for {matchId}.
            </p>
          ) : (
            chatMessages.map((m) => (
              <div
                key={m.id}
                className="flex items-start justify-between gap-3 rounded-xl bg-slate-950/70 px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-semibold text-slate-200">
                    <span>{m.userName}</span>
                    <span className="text-[10px] font-normal text-slate-500">
                      {new Date(m.createdAt).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="mt-0.5 break-words text-slate-300">{m.text}</p>
                </div>
                <button
                  type="button"
                  disabled={busyDelete === m.id}
                  onClick={() => void handleDeleteChat(m.id)}
                  aria-label={`Delete message ${m.id}`}
                  className="shrink-0 rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </section>
      )}
    </div>
  );
}
