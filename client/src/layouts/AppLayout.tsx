import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  Home,
  LogOut,
  MessageSquare,
  Shield,
  Target,
  Trophy,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
    isActive
      ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40'
      : 'text-slate-400 hover:bg-slate-900 hover:text-white'
  }`;

const mobileLinkClass = ({ isActive }: { isActive: boolean }) =>
  `flex flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-medium transition ${
    isActive ? 'text-emerald-400' : 'text-slate-500 hover:text-slate-300'
  }`;

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  return (
    <div className="min-h-screen pb-20 md:pb-10">
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-5">
            <Link to="/" className="flex items-center gap-2.5 focus:outline-none">
              <img src="/icons/icon.svg" alt="" className="h-8 w-8 rounded-lg shadow" />
              <span className="text-base font-extrabold tracking-tight text-white sm:text-lg">
                Krikbuzz <span className="text-emerald-400">Live</span>
              </span>
            </Link>

            <nav aria-label="Main navigation" className="hidden items-center gap-1 md:flex">
              <NavLink to="/" end className={navLinkClass}>
                <Home className="h-3.5 w-3.5" /> Matches
              </NavLink>
              <NavLink to="/match/demo" className={navLinkClass}>
                <Activity className="h-3.5 w-3.5" /> Live
              </NavLink>
              <NavLink to="/predictions" className={navLinkClass}>
                <Target className="h-3.5 w-3.5" /> Predict
              </NavLink>
              <NavLink to="/chat" className={navLinkClass}>
                <MessageSquare className="h-3.5 w-3.5" /> Chat
              </NavLink>
              <NavLink to="/leaderboard" className={navLinkClass}>
                <Trophy className="h-3.5 w-3.5" /> Leaderboard
              </NavLink>
              {user?.role === 'admin' && (
                <NavLink to="/admin" className={navLinkClass}>
                  <Shield className="h-3.5 w-3.5 text-amber-400" /> Admin
                </NavLink>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {user ? (
              <>
                <Link
                  to="/profile"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/40 hover:text-white"
                >
                  {user.role === 'admin' ? (
                    <Shield className="h-3.5 w-3.5 text-amber-400" />
                  ) : (
                    <UserIcon className="h-3.5 w-3.5 text-emerald-400" />
                  )}
                  <span className="max-w-[110px] truncate">{user.name}</span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Log out"
                  title="Log out"
                  className="rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-400 transition hover:border-rose-500/40 hover:text-rose-300"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  to="/login"
                  className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-slate-700 hover:text-white"
                >
                  Log in
                </Link>
                <Link
                  to="/signup"
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500"
                >
                  Sign up
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-4">
        <Outlet />
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-800/90 bg-slate-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        <div
          className={`mx-auto grid max-w-lg ${
            user?.role === 'admin' ? 'grid-cols-5' : 'grid-cols-4'
          }`}
        >
          <NavLink to="/" end className={mobileLinkClass}>
            <Home className="h-5 w-5" />
            <span>Matches</span>
          </NavLink>
          <NavLink to="/match/demo" className={mobileLinkClass}>
            <Activity className="h-5 w-5" />
            <span>Live</span>
          </NavLink>
          <NavLink to="/leaderboard" className={mobileLinkClass}>
            <Trophy className="h-5 w-5" />
            <span>Ranks</span>
          </NavLink>
          <NavLink to={user ? '/profile' : '/login'} className={mobileLinkClass}>
            <UserIcon className="h-5 w-5" />
            <span>{user ? 'Profile' : 'Account'}</span>
          </NavLink>
          {user?.role === 'admin' && (
            <NavLink to="/admin" className={mobileLinkClass}>
              <Shield className="h-5 w-5" />
              <span>Admin</span>
            </NavLink>
          )}
        </div>
      </nav>
    </div>
  );
}

