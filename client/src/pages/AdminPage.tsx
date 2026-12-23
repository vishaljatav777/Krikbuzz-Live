import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, MessageSquare, RefreshCw, ShieldAlert, Target, Trash2, Users } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { AdminPanel } from '../components/AdminPanel';
import type { ChatMessage, HealthInfo, MatchInfo, Prediction, Scoreboard, User } from '../types';

type AdminTab = 'simulator' | 'users' | 'predictions' | 'chat';

export function AdminPage() {
  const { user, loading } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>('simulator');
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [matches, setMatches] = useState<Array<MatchInfo & { scoreboard: Scoreboard }>>([]);
  const [matchId, setMatchId] = useState('demo');
  const [users, setUsers] = useState<User[]>([]);
  const [predictions, setPredictions] = useState<Array<Prediction & { userName: string; userEmail: string }>>([]);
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

  if (loading) return <div className="kb-card h-48 animate-pulse" />;

  if (!user || user.role !== 'admin') {
    return (
      <div className="kb-card mx-auto max-w-md border-[#FECACA] bg-[#FEF2F2] p-8 text-center">
        <ShieldAlert className="mx-auto h-9 w-9 text-[#E5484D]" />
        <h1 className="mt-3 font-display text-lg font-bold text-[#172B4D]">Admin Access Required</h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Simulator controls, user lists, chat moderation, and prediction audits require the{' '}
          <code className="font-mono font-semibold text-[#172B4D]">admin</code> role.
        </p>
        <Link
          to={user ? '/' : '/login'}
          className="mt-5 inline-flex rounded-xl bg-[#172B4D] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0F172A]"
        >
          {user ? 'Back to Home' : 'Log in as Admin'}
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#172B4D]">Admin Dashboard</h1>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Control simulation, inspect users &amp; predictions, and moderate fan chat.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={matchId}
            onChange={(e) => setMatchId(e.target.value)}
            aria-label="Target match"
            className="rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#172B4D] focus:border-[#2563EB] focus:outline-none"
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
            className="rounded-xl border border-[#CBD5E1] bg-white p-2 text-[#64748B] transition hover:border-[#2563EB] hover:text-[#2563EB]"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="kb-card grid grid-cols-2 gap-1 p-1 sm:grid-cols-4" role="tablist">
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
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                active ? 'bg-[#2563EB] text-white' : 'text-[#64748B] hover:bg-[#F4F5F7] hover:text-[#172B4D]'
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
        <section className="kb-card overflow-x-auto p-5">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                <th className="py-2 pr-3">Name</th>
                <th className="py-2 px-3">Email</th>
                <th className="py-2 px-3">Role</th>
                <th className="py-2 pl-3 text-right">Joined</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 pr-3 font-semibold text-[#172B4D]">{u.name}</td>
                  <td className="py-2.5 px-3 font-mono text-[#475569]">{u.email}</td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                        u.role === 'admin'
                          ? 'bg-[#EFF6FF] text-[#2563EB]'
                          : 'bg-[#F0FDF4] text-[#16A36A]'
                      }`}
                    >
                      {u.role}
                    </span>
                  </td>
                  <td className="py-2.5 pl-3 text-right text-[#64748B]">
                    {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {activeTab === 'predictions' && (
        <section className="kb-card overflow-x-auto p-5">
          {predictions.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#64748B]">No predictions recorded for {matchId}.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                  <th className="py-2 pr-3">Fan</th>
                  <th className="py-2 px-3">Target</th>
                  <th className="py-2 px-3">Pick</th>
                  <th className="py-2 px-3">Actual</th>
                  <th className="py-2 pl-3 text-right">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {predictions.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 pr-3 font-semibold text-[#172B4D]">{p.userName}</td>
                    <td className="py-2.5 px-3 font-mono text-[#475569]">
                      C{p.cycle} · Inn {p.innings} Ov {p.over}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-semibold text-[#2563EB]">{p.bucket}</td>
                    <td className="py-2.5 px-3 font-mono text-[#64748B]">
                      {p.scored ? `${p.actualRuns} (${p.actualBucket})` : 'Pending'}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono font-bold text-[#172B4D]">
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
        <section className="kb-card divide-y divide-[#E2E8F0] p-2">
          {chatMessages.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#64748B]">No chat messages recorded for {matchId}.</p>
          ) : (
            chatMessages.map((m) => (
              <div key={m.id} className="flex items-start justify-between gap-3 px-4 py-3 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-semibold text-[#172B4D]">
                    <span>{m.userName}</span>
                    <span className="text-[10px] font-normal text-[#64748B]">
                      {new Date(m.createdAt).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="mt-0.5 break-words text-[#475569]">{m.text}</p>
                </div>
                <button
                  type="button"
                  disabled={busyDelete === m.id}
                  onClick={() => void handleDeleteChat(m.id)}
                  aria-label={`Delete message ${m.id}`}
                  className="shrink-0 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-1.5 text-[#E5484D] transition hover:bg-[#FEE2E2] disabled:opacity-50"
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
