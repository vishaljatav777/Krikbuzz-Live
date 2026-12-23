import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  Bell,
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
  `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-semibold transition focus:outline-none focus:ring-2 focus:ring-[#2563EB]/40 ${
    isActive
      ? 'bg-[#EFF6FF] text-[#2563EB]'
      : 'text-[#64748B] hover:bg-[#F4F5F7] hover:text-[#172B4D]'
  }`;

const mobileLinkClass = ({ isActive }: { isActive: boolean }) =>
  `flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-semibold transition ${
    isActive ? 'text-[#2563EB]' : 'text-[#64748B]'
  }`;

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  return (
    <div className="min-h-screen bg-[#F4F5F7] text-[#172B4D] pb-20 md:pb-12">
      {/* Global Light Editorial Navigation */}
      <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link to="/" className="flex items-center gap-2.5 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/40 rounded-lg">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#2563EB] text-white shadow-sm">
                <span className="font-mono text-sm font-extrabold">KB</span>
              </div>
              <div className="leading-none">
                <div className="font-display text-base font-extrabold tracking-tight text-[#172B4D]">
                  Krikbuzz <span className="text-[#2563EB]">Live</span>
                </div>
                <div className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-[#64748B]">
                  Match Centre
                </div>
              </div>
            </Link>

            <nav aria-label="Main navigation" className="hidden items-center gap-1 lg:flex">
              <NavLink to="/" end className={navLinkClass}>
                Home
              </NavLink>
              <NavLink to="/match/demo" className={navLinkClass}>
                <span className="h-1.5 w-1.5 rounded-full bg-[#E5484D]" aria-hidden="true" />
                Live
              </NavLink>
              <NavLink to="/predictions" className={navLinkClass}>
                Predictions
              </NavLink>
              <NavLink to="/leaderboard" className={navLinkClass}>
                Leaderboard
              </NavLink>
              <NavLink to="/chat" className={navLinkClass}>
                Fan Chat
              </NavLink>
              {user?.role === 'admin' && (
                <NavLink to="/admin" className={navLinkClass}>
                  <Shield className="h-3.5 w-3.5" /> Admin
                </NavLink>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to={user ? '/profile' : '/login'}
              aria-label="Notification settings"
              title="Notification settings"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#64748B] transition hover:border-[#2563EB]/40 hover:text-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30"
            >
              <Bell className="h-4 w-4" />
            </Link>

            {user ? (
              <>
                <Link
                  to="/profile"
                  className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3 text-[13px] font-semibold text-[#172B4D] transition hover:border-[#CBD5E1] hover:bg-[#F8FAFC]"
                >
                  {user.role === 'admin' ? (
                    <Shield className="h-3.5 w-3.5 text-[#2563EB]" />
                  ) : (
                    <UserIcon className="h-3.5 w-3.5 text-[#64748B]" />
                  )}
                  <span className="max-w-[110px] truncate">{user.name}</span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Log out"
                  title="Log out"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#64748B] transition hover:border-[#E5484D]/40 hover:text-[#E5484D]"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  to="/login"
                  className="hidden h-9 items-center rounded-lg border border-[#E2E8F0] bg-white px-3.5 text-[13px] font-semibold text-[#172B4D] transition hover:bg-[#F8FAFC] sm:inline-flex"
                >
                  Log in
                </Link>
                <Link
                  to="/signup"
                  className="inline-flex h-9 items-center rounded-lg bg-[#2563EB] px-3.5 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#1D4ED8]"
                >
                  Sign up
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      <main key={user?.id ?? 'guest'} className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-6">
        <Outlet />
      </main>

      {/* Footer */}
      <footer className="mx-auto mt-10 hidden max-w-7xl border-t border-[#E2E8F0] px-6 py-5 text-xs text-[#64748B] md:flex md:items-center md:justify-between">
        <span>Krikbuzz Live — Real-time cricket scores, grounded AI commentary &amp; predictions.</span>
        <div className="flex items-center gap-5">
          <Link to="/" className="hover:text-[#172B4D]">Home</Link>
          <Link to="/match/demo" className="hover:text-[#172B4D]">Live Match</Link>
          <Link to="/predictions" className="hover:text-[#172B4D]">Predictions</Link>
          <Link to="/leaderboard" className="hover:text-[#172B4D]">Leaderboard</Link>
        </div>
      </footer>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E2E8F0] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        <div
          className={`mx-auto grid max-w-lg ${
            user?.role === 'admin' ? 'grid-cols-6' : 'grid-cols-5'
          }`}
        >
          <NavLink to="/" end className={mobileLinkClass}>
            <Home className="h-5 w-5" />
            <span>Home</span>
          </NavLink>
          <NavLink to="/match/demo" className={mobileLinkClass}>
            <Activity className="h-5 w-5" />
            <span>Live</span>
          </NavLink>
          <NavLink to="/predictions" className={mobileLinkClass}>
            <Target className="h-5 w-5" />
            <span>Predict</span>
          </NavLink>
          <NavLink to="/leaderboard" className={mobileLinkClass}>
            <Trophy className="h-5 w-5" />
            <span>Ranks</span>
          </NavLink>
          <NavLink to="/chat" className={mobileLinkClass}>
            <MessageSquare className="h-5 w-5" />
            <span>Chat</span>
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
