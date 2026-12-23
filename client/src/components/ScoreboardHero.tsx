import { useState } from 'react';
import { ChevronDown, ChevronUp, Radio, Sparkles, Trophy, Users } from 'lucide-react';
import type { InningsSummary, MatchInfo, Scoreboard } from '../types';

interface ScoreboardHeroProps {
  match: MatchInfo;
  scoreboard: Scoreboard;
  inningsSummaries: InningsSummary[];
  flashType: 'none' | 'wicket' | 'boundary';
}

function ballChipClass(chip: { wicket: boolean; boundary: boolean; extra: boolean; runs: number }) {
  if (chip.wicket) return 'bg-rose-600 text-white border-rose-400/60 shadow-rose-900/50';
  if (chip.runs === 6 && !chip.extra) return 'bg-amber-500 text-slate-950 border-amber-300/70 font-extrabold';
  if (chip.runs === 4 && !chip.extra) return 'bg-emerald-500 text-slate-950 border-emerald-300/70 font-extrabold';
  if (chip.extra) return 'bg-sky-500/20 text-sky-200 border-sky-400/50';
  if (chip.runs === 0) return 'bg-slate-800 text-slate-400 border-slate-700';
  return 'bg-slate-700/80 text-white border-slate-600';
}

export function ScoreboardHero({
  match,
  scoreboard,
  inningsSummaries,
  flashType,
}: ScoreboardHeroProps) {
  const [showFullCard, setShowFullCard] = useState(false);
  const [showPlayingXI, setShowPlayingXI] = useState(false);

  const activeInn =
    scoreboard.inningsList.find((i) => i.innings === scoreboard.currentInnings) ??
    scoreboard.inningsList[0];
  const activeBatters = activeInn?.batters.filter((b) => !b.out).slice(0, 2) ?? [];
  const activeBowler = activeInn?.bowlers.find((bw) => bw.active) ?? activeInn?.bowlers[activeInn.bowlers.length - 1];
  const inn1 = scoreboard.inningsList.find((i) => i.innings === 1);

  return (
    <section
      aria-label="Live scoreboard"
      className={`overflow-hidden rounded-2xl border border-slate-800/90 bg-slate-900/85 shadow-xl backdrop-blur ${
        flashType === 'wicket'
          ? 'animate-wicket border-rose-500/70'
          : flashType === 'boundary'
            ? 'animate-boundary border-amber-400/60'
            : ''
      }`}
    >
      {/* Top Broadcast Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-gradient-to-r from-emerald-950/90 via-slate-900 to-slate-900 px-4 py-2.5 sm:px-5">
        <div className="flex items-center gap-2 text-xs font-medium text-emerald-200/90">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 px-2.5 py-0.5 font-semibold uppercase tracking-wide text-rose-300 ring-1 ring-rose-500/30">
            <Radio className="h-3 w-3 animate-pulse" />
            {scoreboard.status === 'completed' ? 'Result' : 'Live'}
          </span>
          <span className="truncate">{match.series}</span>
        </div>
        <div className="text-xs text-slate-400">
          {match.venue} · Cycle #{scoreboard.cycle}
        </div>
      </div>

      {/* Main Scoreboard */}
      <div className="p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm font-medium text-slate-400">
              <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-xs font-bold text-emerald-300">
                {scoreboard.battingTeam === match.teamA ? match.teamAShort : match.teamBShort}
              </span>
              <span>{scoreboard.battingTeam}</span>
              <span className="text-slate-600">vs</span>
              <span>{scoreboard.bowlingTeam}</span>
            </div>

            <div className="mt-1.5 flex items-baseline gap-3" aria-live="polite" aria-atomic="true">
              <span className="font-mono text-4xl font-extrabold tracking-tight text-white tabular-nums sm:text-5xl">
                {scoreboard.runs}/{scoreboard.wickets}
              </span>
              <span className="font-mono text-lg font-semibold text-emerald-300 tabular-nums sm:text-xl">
                ({scoreboard.overs}/{match.oversPerInnings})
              </span>
            </div>

            <p className="mt-1.5 text-sm font-medium text-amber-300/95">{scoreboard.statusText}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
              {match.toss && <span>{match.toss}</span>}
              {match.ballColor && (
                <span className="rounded-full bg-slate-800 px-2 py-0.5 font-mono text-[10px] uppercase text-slate-300">
                  {match.ballColor} ball
                </span>
              )}
              {activeInn?.powerplay && (
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                    activeInn.powerplay.active
                      ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  PP (1–{activeInn.powerplay.overs}): {activeInn.powerplay.runs}/{activeInn.powerplay.wickets}
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-center">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                CRR
              </div>
              <div className="font-mono text-base font-bold text-white tabular-nums">
                {scoreboard.runRate.toFixed(2)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-center">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                {scoreboard.target !== null ? 'RRR' : 'P’ship'}
              </div>
              <div className="font-mono text-base font-bold text-sky-300 tabular-nums">
                {scoreboard.target !== null
                  ? scoreboard.requiredRunRate !== null
                    ? scoreboard.requiredRunRate.toFixed(2)
                    : '—'
                  : `${scoreboard.partnership.runs}(${scoreboard.partnership.balls})`}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-center">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                {scoreboard.target !== null ? 'Target' : 'Inn'}
              </div>
              <div className="font-mono text-base font-bold text-amber-300 tabular-nums">
                {scoreboard.target !== null ? scoreboard.target : `${scoreboard.currentInnings}/2`}
              </div>
            </div>
          </div>
        </div>

        {/* Previous Innings Mini Line */}
        {inn1 && scoreboard.currentInnings === 2 && (
          <div className="mt-3 flex items-center justify-between rounded-lg bg-slate-950/60 px-3 py-1.5 text-xs text-slate-300">
            <span>
              1st Inn: <strong className="text-white">{inn1.battingTeam}</strong>
            </span>
            <span className="font-mono font-semibold tabular-nums text-emerald-300">
              {inn1.runs}/{inn1.wickets} ({inn1.overs} ov)
            </span>
          </div>
        )}

        {/* Active Batters & Bowler Strip */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3">
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              At the crease
            </div>
            {activeBatters.length === 0 ? (
              <div className="text-xs text-slate-500">Waiting for batters...</div>
            ) : (
              <div className="space-y-1.5">
                {activeBatters.map((b) => (
                  <div key={b.name} className="flex items-center justify-between text-sm">
                    <span className="truncate font-medium text-slate-100">
                      {b.name}
                      {b.onStrike && (
                        <span className="ml-1 text-emerald-400" title="On strike">
                          *
                        </span>
                      )}
                    </span>
                    <span className="font-mono text-xs tabular-nums text-slate-300">
                      <strong className="text-sm text-white">{b.runs}</strong> ({b.balls})
                      <span className="ml-2 hidden text-slate-500 sm:inline">SR {b.strikeRate}</span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3">
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Current bowler
            </div>
            {activeBowler ? (
              <div className="flex items-center justify-between text-sm">
                <span className="truncate font-medium text-slate-100">{activeBowler.name}</span>
                <span className="font-mono text-xs tabular-nums text-slate-300">
                  <strong className="text-sm text-white">
                    {activeBowler.wickets}-{activeBowler.runs}
                  </strong>{' '}
                  ({activeBowler.overs})
                  <span className="ml-2 hidden text-slate-500 sm:inline">
                    Ec {activeBowler.economy}
                  </span>
                </span>
              </div>
            ) : (
              <div className="text-xs text-slate-500">Waiting for first ball...</div>
            )}
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Recent
              </span>
              {scoreboard.lastSixBalls.length === 0 ? (
                <span className="text-xs text-slate-500">—</span>
              ) : (
                scoreboard.lastSixBalls.map((chip) => (
                  <span
                    key={chip.seq}
                    title={`Ball ${chip.label}`}
                    className={`inline-flex h-7 min-w-7 items-center justify-center rounded-full border px-1.5 font-mono text-xs font-bold shadow-sm transition ${ballChipClass(
                      chip,
                    )}`}
                  >
                    {chip.display}
                  </span>
                ))
              )}
            </div>
          </div>
        </div>

        {/* AI Innings Summaries (G2) */}
        {inningsSummaries.length > 0 && (
          <div className="mt-4 space-y-2.5">
            {inningsSummaries.map((sum) => (
              <div
                key={`${sum.cycle}-${sum.innings}`}
                className="rounded-xl border border-amber-500/30 bg-gradient-to-br from-amber-500/10 to-slate-950/60 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
                    <Sparkles className="h-3.5 w-3.5" />
                    Innings {sum.innings} AI Summary · {sum.battingTeam} {sum.runs}/{sum.wickets} ({sum.overs})
                  </div>
                  <span className="rounded bg-slate-900/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                    {sum.source}
                  </span>
                </div>
                <p className="mt-1.5 text-sm text-slate-200">{sum.summary}</p>
                <ul className="mt-2 space-y-1 text-xs text-slate-300">
                  {sum.highlights.map((h, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <Trophy className="mt-0.5 h-3 w-3 shrink-0 text-amber-400" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}

        {/* Full Scorecard Toggle */}
        <button
          type="button"
          onClick={() => setShowFullCard((v) => !v)}
          className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950/60 py-2 text-xs font-semibold text-slate-300 transition hover:border-emerald-500/40 hover:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
        >
          {showFullCard ? (
            <>
              <ChevronUp className="h-4 w-4" /> Hide full scorecard
            </>
          ) : (
            <>
              <ChevronDown className="h-4 w-4" /> View full scorecard ({scoreboard.inningsList.length}{' '}
              {scoreboard.inningsList.length === 1 ? 'innings' : 'innings'})
            </>
          )}
        </button>

        {showFullCard && (
          <div className="mt-4 space-y-5">
            {scoreboard.inningsList.map((inn) => (
              <div key={inn.innings} className="space-y-3">
                <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                  <h3 className="text-sm font-bold text-white">
                    {inn.battingTeam} — Innings {inn.innings}
                  </h3>
                  <span className="font-mono text-sm font-semibold text-emerald-300 tabular-nums">
                    {inn.runs}/{inn.wickets} ({inn.overs} ov · RR {inn.runRate.toFixed(2)})
                  </span>
                </div>

                {/* Batting Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-800/80 text-[10px] uppercase tracking-wider text-slate-500">
                        <th className="py-1.5 pr-2">Batter</th>
                        <th className="py-1.5 px-2 text-right">R</th>
                        <th className="py-1.5 px-2 text-right">B</th>
                        <th className="py-1.5 px-2 text-right">4s</th>
                        <th className="py-1.5 px-2 text-right">6s</th>
                        <th className="py-1.5 pl-2 text-right">SR</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/50">
                      {inn.batters.map((b) => (
                        <tr key={b.name} className={b.onStrike ? 'bg-emerald-500/5' : ''}>
                          <td className="py-1.5 pr-2">
                            <div className="font-medium text-slate-100">
                              {b.name}
                              {b.onStrike && <span className="ml-1 text-emerald-400">*</span>}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {b.out ? b.dismissal : 'not out'}
                            </div>
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono font-bold text-white tabular-nums">
                            {b.runs}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono text-slate-400 tabular-nums">
                            {b.balls}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono text-slate-400 tabular-nums">
                            {b.fours}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono text-slate-400 tabular-nums">
                            {b.sixes}
                          </td>
                          <td className="py-1.5 pl-2 text-right font-mono text-slate-400 tabular-nums">
                            {b.strikeRate}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="text-xs text-slate-400">
                  Extras: <strong className="text-slate-200">{inn.extras.total}</strong> (wd{' '}
                  {inn.extras.wides}, nb {inn.extras.noBalls}, b {inn.extras.byes}, lb{' '}
                  {inn.extras.legByes})
                </div>

                {/* Bowling Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-800/80 text-[10px] uppercase tracking-wider text-slate-500">
                        <th className="py-1.5 pr-2">Bowler</th>
                        <th className="py-1.5 px-2 text-right">O</th>
                        <th className="py-1.5 px-2 text-right">M</th>
                        <th className="py-1.5 px-2 text-right">R</th>
                        <th className="py-1.5 px-2 text-right">W</th>
                        <th className="py-1.5 pl-2 text-right">Econ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/50">
                      {inn.bowlers.map((bw) => (
                        <tr key={bw.name}>
                          <td className="py-1.5 pr-2 font-medium text-slate-100">
                            {bw.name}
                            {bw.active && <span className="ml-1 text-emerald-400">*</span>}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono text-slate-300 tabular-nums">
                            {bw.overs}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono text-slate-400 tabular-nums">
                            {bw.maidens}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono text-slate-300 tabular-nums">
                            {bw.runs}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono font-bold text-white tabular-nums">
                            {bw.wickets}
                          </td>
                          <td className="py-1.5 pl-2 text-right font-mono text-slate-400 tabular-nums">
                            {bw.economy.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {inn.fallOfWickets.length > 0 && (
                  <div className="rounded-lg bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400">
                    <span className="font-semibold text-slate-300">Fall of wickets: </span>
                    {inn.fallOfWickets
                      .map((f) => `${f.runs}/${f.wicketNumber} (${f.batter}, ${f.overs})`)
                      .join(', ')}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Playing XI Toggle */}
        {match.playingXI && (
          <>
            <button
              type="button"
              onClick={() => setShowPlayingXI((v) => !v)}
              className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-800/80 bg-slate-950/50 py-2 text-xs font-semibold text-slate-400 transition hover:border-slate-700 hover:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <Users className="h-3.5 w-3.5" />
              {showPlayingXI ? 'Hide Playing XI' : 'View Playing XI (11 vs 11)'}
            </button>

            {showPlayingXI && (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {[
                  { team: match.teamA, players: match.playingXI.teamA },
                  { team: match.teamB, players: match.playingXI.teamB },
                ].map((side) => (
                  <div key={side.team} className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3">
                    <h4 className="mb-2 text-xs font-bold text-emerald-300">
                      {side.team} ({side.players.length})
                    </h4>
                    <ul className="space-y-1 text-xs">
                      {side.players.map((p) => (
                        <li key={p.name} className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium text-slate-200">
                            {p.name}
                            {p.isCaptain && <span className="ml-1 text-[10px] font-bold text-amber-300">(C)</span>}
                            {p.isWicketKeeper && <span className="ml-1 text-[10px] font-bold text-sky-300">(WK)</span>}
                          </span>
                          <span className="shrink-0 text-[10px] text-slate-500">{p.role}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
