import { Sparkles } from 'lucide-react';
import type { Ball } from '../types';

interface BallFeedProps {
  balls: Ball[];
  loading: boolean;
}

function getBadgeStyle(ball: Ball): { text: string; srLabel: string; className: string } {
  if (ball.wicket) {
    return { text: 'W', srLabel: 'Wicket', className: 'bg-[#E5484D] text-white' };
  }
  if (ball.extraType === 'wide') {
    return {
      text: ball.extras > 1 ? `${ball.extras}wd` : 'Wd',
      srLabel: 'Wide',
      className: 'bg-[#EFF6FF] text-[#2563EB] ring-1 ring-[#BFDBFE]',
    };
  }
  if (ball.extraType === 'no_ball') {
    return {
      text: ball.totalRuns > 1 ? `${ball.totalRuns}nb` : 'Nb',
      srLabel: 'No ball',
      className: 'bg-[#EFF6FF] text-[#2563EB] ring-1 ring-[#BFDBFE]',
    };
  }
  if (ball.extraType === 'bye') {
    return {
      text: `${ball.extras}b`,
      srLabel: 'Bye',
      className: 'bg-[#F1F5F9] text-[#475569] ring-1 ring-[#CBD5E1]',
    };
  }
  if (ball.extraType === 'leg_bye') {
    return {
      text: `${ball.extras}lb`,
      srLabel: 'Leg bye',
      className: 'bg-[#F1F5F9] text-[#475569] ring-1 ring-[#CBD5E1]',
    };
  }
  if (ball.runsOffBat === 6) {
    return { text: '6', srLabel: 'Six runs', className: 'bg-[#E9A23B] text-[#172B4D]' };
  }
  if (ball.runsOffBat === 4) {
    return { text: '4', srLabel: 'Four runs', className: 'bg-[#16A36A] text-white' };
  }
  if (ball.runsOffBat === 0) {
    return {
      text: '0',
      srLabel: 'Dot ball',
      className: 'bg-[#F4F5F7] text-[#64748B] ring-1 ring-[#E2E8F0]',
    };
  }
  return {
    text: String(ball.runsOffBat),
    srLabel: `${ball.runsOffBat} runs`,
    className: 'bg-white text-[#172B4D] ring-1 ring-[#CBD5E1]',
  };
}

export function BallFeed({ balls, loading }: BallFeedProps) {
  if (loading) {
    return (
      <div className="kb-card divide-y divide-[#E2E8F0]" aria-label="Loading commentary">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="flex gap-3 p-4">
            <div className="h-9 w-9 animate-pulse rounded-full bg-[#E2E8F0]" />
            <div className="flex-1 space-y-2">
              <div className="h-3 w-40 animate-pulse rounded bg-[#E2E8F0]" />
              <div className="h-3.5 w-3/4 animate-pulse rounded bg-[#F1F5F9]" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (balls.length === 0) {
    return (
      <div className="kb-card p-10 text-center">
        <p className="text-sm font-semibold text-[#172B4D]">Waiting for the next delivery</p>
        <p className="mt-1 text-xs text-[#64748B]">
          Live ball-by-ball updates and AI commentary appear here automatically.
        </p>
      </div>
    );
  }

  const ordered = [...balls].sort((a, b) => b.seq - a.seq);

  return (
    <div className="kb-card divide-y divide-[#E2E8F0] overflow-hidden" aria-label="Ball-by-ball commentary">
      {ordered.map((ball, idx) => {
        const badge = getBadgeStyle(ball);
        const accentBorder = ball.wicket
          ? 'border-l-[3px] border-l-[#E5484D]'
          : ball.runsOffBat === 6
            ? 'border-l-[3px] border-l-[#E9A23B]'
            : ball.runsOffBat === 4
              ? 'border-l-[3px] border-l-[#16A36A]'
              : 'border-l-[3px] border-l-transparent';

        return (
          <article
            key={ball.seq}
            className={`px-4 py-3.5 transition ${accentBorder} ${
              idx === 0 ? 'animate-slide-in bg-[#F8FAFC]' : 'bg-white'
            }`}
          >
            <div className="flex items-start gap-3.5">
              <div className="flex shrink-0 flex-col items-center">
                <span
                  aria-label={badge.srLabel}
                  className={`flex h-9 min-w-9 items-center justify-center rounded-full px-1.5 font-mono text-xs font-extrabold ${badge.className}`}
                >
                  {badge.text}
                </span>
                <span className="mt-1 font-mono text-[11px] font-semibold text-[#64748B] tabular-nums">
                  {ball.ballLabel}
                </span>
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[13px] font-semibold text-[#172B4D]">
                    {ball.bowler} <span className="font-normal text-[#64748B]">to</span>{' '}
                    {ball.batter}
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
                    <span className="rounded-md bg-[#F4F5F7] px-1.5 py-0.5 font-semibold text-[#172B4D]">
                      {ball.scoreSummary}
                    </span>
                  </div>
                </div>

                {ball.commentary ? (
                  <p className="mt-1 text-sm leading-relaxed text-[#475569]">
                    {ball.commentary}
                    {ball.commentarySource && (
                      <span className="ml-2 inline-flex items-center gap-1 rounded bg-[#EFF6FF] px-1.5 py-0.5 align-middle font-mono text-[10px] font-medium text-[#2563EB]">
                        <Sparkles className="h-2.5 w-2.5" />
                        {ball.commentarySource === 'grounded-local' ? 'AI' : ball.commentarySource}
                      </span>
                    )}
                  </p>
                ) : (
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-3 w-48 animate-pulse rounded bg-[#E2E8F0]" />
                    <span className="text-[11px] text-[#64748B]">Generating commentary...</span>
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
