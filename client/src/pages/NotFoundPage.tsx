import { Link } from 'react-router-dom';
import { Home } from 'lucide-react';

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <div className="font-mono text-6xl font-extrabold text-emerald-500/70">404</div>
      <h1 className="mt-3 text-xl font-bold text-white">Bowled out — page not found</h1>
      <p className="mt-2 text-sm text-slate-400">
        That match centre route does not exist. Head back to the live action.
      </p>
      <Link
        to="/"
        className="mt-6 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500"
      >
        <Home className="h-4 w-4" /> Back to Match Centre
      </Link>
    </div>
  );
}

