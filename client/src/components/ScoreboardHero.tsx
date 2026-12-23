import { Sparkles, Trophy } from 'lucide-react';
import { TeamBadge } from './TeamBadge';
import type { InningsSummary, MatchInfo, Scoreboard } from '../types';

interface ScoreboardHeroProps {
  match: MatchInfo;
  scoreboard: Scoreboard;
  inningsSummaries: InningsSummary[];
  flashType: 'none' | 'wicket' | 'boundary';
}

function ballChipStyle(chip: { wicket: boolean; boundary: boolean; extra: boolean; runs: number }) {
  if (chip.wicket) return 'bg-[#E5484D] text-white border-[#E5484D]';
  if (chip.runs === 6 && !chip.extra) return 'bg-[#E9A23B] text-[#172B4D] border-[#D98E26] font-extrabold';
  if (chip.runs === 4 && !chip.extra) return 'bg-[#16A36A] text-white border-[#16A36A] font-extrabold';
  if (chip.extra) return 'bg-[#EFF6FF] text-[#2563EB] border-[#BFDBFE]';
  if (chip.runs === 0) return 'bg-[#F4F5F7] text-[#64748B] border-[#E2E8F0]';
  return 'bg-white text-[#172B4D] border-[#CBD5E1]';
}

export function ScoreboardHero({
  match,
  scoreboard,
  inningsSummaries,
  flashType,
}: ScoreboardHeroProps) {
  const activeInn =
    scoreboard.inningsList.find((i) => i.innings === scoreboard.currentInnings) ??
    scoreboard.inningsList[0];
  const inn1 = scoreboard.inningsList.find((i) => i.innings === 1);
  const battingCode = scoreboard.battingTeam === match.teamA ? match.teamAShort : match.teamBShort;
  const bowlingCode = scoreboard.battingTeam === match.teamA ? match.teamBShort : match.teamAShort;

  const progressPct = Math.min(
    100,
    Math.round((scoreboard.legalBalls / Math.max(1, match.oversPerInnings * 6)) * 100),
  );

  return (
    <section
      aria-label="Live scoreboard"
      className={`kb-card overflow-hidden ${
        flashType === 'wicket'
          ? 'animate-wicket'
          : flashType === 'boundary'
            ? 'animate-boundary'
            : ''
      }`}
    >
      {/* Top Broadcast Context Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5 sm:px-6">
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#64748B]">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
              scoreboard.status === 'completed'
                ? 'bg-[#E2E8F0] text-[#172B4D]'
                : 'bg-[#FEF2F2] text-[#E5484D]'
            }`}
          >
            {scoreboard.status !== 'completed' && (
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#E5484D]" aria-hidden="true" />
            )}
            {scoreboard.status === 'completed' ? 'Final' : 'Live'}
          </span>
          <span className="font-semibold text-[#172B4D]">{match.series}</span>
        </div>
        <div className="text-xs text-[#64748B]">
          {match.venue}
        </div>
      </div>

      {/* Main Score Centerpiece */}
      <div className="p-5 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <TeamBadge code={battingCode} size="lg" />
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="font-display text-lg font-extrabold text-[#172B4D] sm:text-xl">
                    {scoreboard.battingTeam}
                  </h1>
                  <span className="text-xs font-medium text-[#64748B]">vs {scoreboard.bowlingTeam}</span>
                  <TeamBadge code={bowlingCode} size="sm" />
                </div>
                <div className="mt-0.5 text-xs text-[#64748B]">
                  Innings {scoreboard.currentInnings} · {match.matchFormat ?? match.format}
                  {match.ballColor ? ` · ${match.ballColor === 'red' ? 'Red' : 'White'} ball` : ''}
                </div>
              </div>
            </div>

            {/* Bold Score */}
            <div className="mt-4 flex flex-wrap items-baseline gap-3" aria-live="polite" aria-atomic="true">
              <span className="font-mono text-5xl font-extrabold tracking-tight text-[#172B4D] tabular-nums sm:text-6xl">
                {scoreboard.runs}/{scoreboard.wickets}
              </span>
              <span className="font-mono text-xl font-bold text-[#64748B] tabular-nums sm:text-2xl">
                {scoreboard.overs}
                <span className="text-base font-medium text-[#94A3B8]">/{match.oversPerInnings} ov</span>
              </span>
            </div>

            <p className="mt-2 text-sm font-semibold text-[#2563EB]">{scoreboard.statusText}</p>
            {match.toss && <p className="mt-1 text-xs text-[#64748B]">{match.toss}</p>}
          </div>

          {/* Key Metrics Strip */}
          <div className="grid grid-cols-3 gap-2.5 sm:w-64 sm:shrink-0">
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-center">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">CRR</div>
              <div className="mt-0.5 font-mono text-lg font-extrabold text-[#172B4D] tabular-nums">
                {scoreboard.runRate.toFixed(2)}
              </div>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-center">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                {scoreboard.target !== null ? 'RRR' : 'P’ship'}
              </div>
              <div className="mt-0.5 font-mono text-lg font-extrabold text-[#2563EB] tabular-nums">
                {scoreboard.target !== null
                  ? scoreboard.requiredRunRate !== null
                    ? scoreboard.requiredRunRate.toFixed(2)
                    : '—'
                  : `${scoreboard.partnership.runs}(${scoreboard.partnership.balls})`}
              </div>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-center">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                {scoreboard.target !== null ? 'Target' : 'Inn'}
              </div>
              <div className="mt-0.5 font-mono text-lg font-extrabold text-[#172B4D] tabular-nums">
                {scoreboard.target !== null ? scoreboard.target : `${scoreboard.currentInnings}/2`}
              </div>
            </div>
          </div>
        </div>

        {/* Innings Progress Bar */}
        <div className="mt-5">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
            <span>
              {inn1 && scoreboard.currentInnings === 2 ? (
                <>
                  1st Inn: <strong className="text-[#172B4D]">{inn1.battingTeam}</strong>{' '}
                  <span className="font-mono font-semibold tabular-nums text-[#172B4D]">
                    {inn1.runs}/{inn1.wickets} ({inn1.overs} ov)
                  </span>
                </>
              ) : (
                `Overs progress: ${scoreboard.overs} / ${match.oversPerInnings}`
              )}
            </span>
            {activeInn?.powerplay && (
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                  activeInn.powerplay.active
                    ? 'bg-[#FEF3C7] text-[#B45309]'
                    : 'bg-[#F4F5F7] text-[#64748B]'
                }`}
              >
                Powerplay (1–{activeInn.powerplay.overs}): {activeInn.powerplay.runs}/{activeInn.powerplay.wickets}
              </span>
            )}
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
            <div
              className="h-full rounded-full bg-[#2563EB] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Recent 6 Balls Strip */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#E2E8F0] pt-4">
          <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-[#64748B]">
            Recent
          </span>
          {scoreboard.lastSixBalls.length === 0 ? (
            <span className="text-xs text-[#64748B]">Waiting for first ball...</span>
          ) : (
            scoreboard.lastSixBalls.map((chip) => (
              <span
                key={chip.seq}
                title={`Ball ${chip.label}`}
                className={`inline-flex h-8 min-w-8 items-center justify-center rounded-full border px-2 font-mono text-xs font-bold tabular-nums ${ballChipStyle(
                  chip,
                )}`}
              >
                {chip.display}
              </span>
            ))
          )}
        </div>

        {/* AI Innings Summaries (G2) */}
        {inningsSummaries.length > 0 && (
          <div className="mt-5 space-y-2.5">
            {inningsSummaries.map((sum) => (
              <div
                key={`${sum.cycle}-${sum.innings}`}
                className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#B45309]">
                    <Sparkles className="h-3.5 w-3.5" />
                    Innings {sum.innings} Summary · {sum.battingTeam} {sum.runs}/{sum.wickets} ({sum.overs})
                  </div>
                  <span className="rounded bg-white px-2 py-0.5 font-mono text-[10px] font-medium text-[#64748B] ring-1 ring-[#FDE68A]">
                    {sum.source}
                  </span>
                </div>
                <p className="mt-1.5 text-sm text-[#172B4D]">{sum.summary}</p>
                <ul className="mt-2 space-y-1 text-xs text-[#475569]">
                  {sum.highlights.map((h, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <Trophy className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E9A23B]" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
