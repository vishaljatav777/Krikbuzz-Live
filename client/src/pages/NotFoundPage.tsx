import { Link } from 'react-router-dom';
import { Home } from 'lucide-react';

export function NotFoundPage() {
  return (
    <div className="kb-card mx-auto my-12 max-w-md p-10 text-center">
      <div className="font-mono text-6xl font-extrabold text-[#2563EB]">404</div>
      <h1 className="mt-3 font-display text-xl font-bold text-[#172B4D]">Page not found</h1>
      <p className="mt-2 text-sm text-[#64748B]">
        That match centre page doesn&apos;t exist. Head back to the live action.
      </p>
      <Link
        to="/"
        className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1D4ED8]"
      >
        <Home className="h-4 w-4" /> Back to Home
      </Link>
    </div>
  );
}
