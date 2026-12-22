import { Sparkles } from 'lucide-react';
import type { Ball } from '../types';

interface BallFeedProps {
  balls: Ball[];
  loading: boolean;
}

function getBadgeStyle(ball: Ball): { text: string; className: string } {
  if (ball.wicket) {
    return {
      text: 'W',
      className: 'bg-rose-600 text-white ring-2 ring-rose-400/50 shadow-rose-950',
    };
  }
  if (ball.extraType === 'wide') {
    return {
      text: ball.extras > 1 ? `${ball.extras}wd` : 'WD',
      className: 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/50',
    };
  }
  if (ball.extraType === 'no_ball') {
    return {
      text: ball.totalRuns > 1 ? `${ball.totalRuns}nb` : 'NB',
      className: 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/50',
    };
  }
  if (ball.extraType === 'bye') {
    return {
      text: `${ball.extras}b`,
      className: 'bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-400/40',
    };
  }
  if (ball.extraType === 'leg_bye') {
    return {
      text: `${ball.extras}lb`,
      className: 'bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-400/40',
    };
  }
  if (ball.runsOffBat === 6) {
    return {
      text: '6',
      className: 'bg-amber-500 text-slate-950 ring-2 ring-amber-300/60',
    };
  }
  if (ball.runsOffBat === 4) {
    return {
      text: '4',
      className: 'bg-emerald-500 text-slate-950 ring-2 ring-emerald-300/60',
    };
  }
  if (ball.runsOffBat === 0) {
    return {
      text: '•',
      className: 'bg-slate-800 text-slate-400 ring-1 ring-slate-700',
    };
  }
  return {
    text: String(ball.runsOffBat),
    className: 'bg-slate-700 text-white ring-1 ring-slate-600',
  };
}

export function BallFeed({ balls, loading }: BallFeedProps) {
  if (loading) {
    return (
      <div className="space-y-3" aria-label="Loading ball-by-ball feed">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-20 animate-pulse rounded-xl border border-slate-800/70 bg-slate-900/60"
          />
        ))}
      </div>
    );
  }

  if (balls.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-8 text-center">
        <p className="text-sm font-medium text-slate-300">Waiting for the next delivery...</p>
        <p className="mt-1 text-xs text-slate-500">
          Balls appear here in real time with grounded AI commentary.
        </p>
      </div>
    );
  }

  // Newest ball first
  const ordered = [...balls].sort((a, b) => b.seq - a.seq);

  return (
    <div className="space-y-2.5" aria-label="Ball-by-ball commentary feed">
      {ordered.map((ball, idx) => {
        const badge = getBadgeStyle(ball);
        const isFirst = idx === 0;
        return (
          <article
            key={ball.seq}
            className={`rounded-xl border border-slate-800/80 bg-slate-900/75 p-3.5 transition ${
              isFirst ? 'animate-slide-in border-emerald-500/35 bg-slate-900' : ''
            } ${ball.wicket ? 'border-l-4 border-l-rose-500' : ball.runsOffBat === 6 ? 'border-l-4 border-l-amber-400' : ball.runsOffBat === 4 ? 'border-l-4 border-l-emerald-400' : ''}`}
          >
            <div className="flex items-start gap-3">
              <div className="flex shrink-0 flex-col items-center">
                <span
                  className={`flex h-9 min-w-9 items-center justify-center rounded-full px-1.5 font-mono text-xs font-extrabold shadow ${badge.className}`}
                >
                  {badge.text}
                </span>
                <span className="mt-1 font-mono text-[10px] font-semibold text-slate-400 tabular-nums">
                  {ball.ballLabel}
                </span>
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-200">
                    {ball.bowler} <span className="font-normal text-slate-500">to</span>{' '}
                    {ball.batter}
                  </div>
                  <div className="flex items-center gap-2 text-[11px] font-mono text-slate-400 tabular-nums">
                    <span className="rounded bg-slate-800/90 px-1.5 py-0.5 text-slate-200">
                      {ball.scoreSummary}
                    </span>
                    <span className="text-slate-600">#{ball.seq}</span>
                  </div>
                </div>

                {ball.commentary ? (
                  <div className="mt-1.5 flex items-start gap-1.5">
                    <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    <p className="text-sm leading-snug text-slate-300">
                      {ball.commentary}
                      {ball.commentarySource && (
                        <span className="ml-2 inline-block rounded bg-slate-800/80 px-1.5 py-0.5 align-middle font-mono text-[9px] uppercase tracking-wider text-slate-500">
                          {ball.commentarySource}
                        </span>
                      )}
                    </p>
                  </div>
                ) : (
                  <div className="mt-2 flex items-center gap-2">
                    <div className="h-3 w-48 animate-pulse rounded bg-slate-800" />
                    <span className="text-[10px] text-slate-500">AI commentary...</span>
                  </div>
                )}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
