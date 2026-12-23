import type {
  BallRecord,
  BatterStats,
  BowlerStats,
  FallOfWicket,
  InningsScoreboard,
  LeaderboardEntry,
  MatchFormat,
  MatchRecord,
  OverSummary,
  PredictionBucket,
  Scoreboard,
} from './types.js';

export interface FormatSpec {
  format: MatchFormat;
  label: string;
  oversPerInnings: number | null; // null for Test (unlimited overs)
  maxInnings: number;
  powerplayOvers: number;
  ballColor: 'white' | 'red';
  maxOversPerBowler: number | null;
}

export const FORMAT_CONFIG: Record<MatchFormat, FormatSpec> = {
  T10: {
    format: 'T10',
    label: 'T10',
    oversPerInnings: 10,
    maxInnings: 2,
    powerplayOvers: 3,
    ballColor: 'white',
    maxOversPerBowler: 2,
  },
  T20: {
    format: 'T20',
    label: 'T20 International',
    oversPerInnings: 20,
    maxInnings: 2,
    powerplayOvers: 6,
    ballColor: 'white',
    maxOversPerBowler: 4,
  },
  ODI: {
    format: 'ODI',
    label: 'One Day International',
    oversPerInnings: 50,
    maxInnings: 2,
    powerplayOvers: 10,
    ballColor: 'white',
    maxOversPerBowler: 10,
  },
  TEST: {
    format: 'TEST',
    label: 'Test Match',
    oversPerInnings: null,
    maxInnings: 4,
    powerplayOvers: 0,
    ballColor: 'red',
    maxOversPerBowler: null,
  },
};

export const BUCKETS: readonly PredictionBucket[] = ['0-5', '6-10', '11+'] as const;

export function isValidBucket(value: string): value is PredictionBucket {
  return value === '0-5' || value === '6-10' || value === '11+';
}

export function formatOvers(legalBalls: number): string {
  const safe = Math.max(0, Math.floor(legalBalls));
  return `${Math.floor(safe / 6)}.${safe % 6}`;
}

export function computeRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function bucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(predicted: PredictionBucket, actual: PredictionBucket): number {
  const pIdx = BUCKETS.indexOf(predicted);
  const aIdx = BUCKETS.indexOf(actual);
  if (pIdx === -1 || aIdx === -1) return 0;
  const diff = Math.abs(pIdx - aIdx);
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

export function ballDisplayToken(ball: BallRecord): string {
  if (ball.wicket) return 'W';
  if (ball.extraType === 'wide') return ball.extras > 1 ? `${ball.extras}wd` : 'Wd';
  if (ball.extraType === 'no_ball') return ball.totalRuns > 1 ? `${ball.totalRuns}nb` : 'Nb';
  if (ball.extraType === 'bye') return `${ball.extras}b`;
  if (ball.extraType === 'leg_bye') return `${ball.extras}lb`;
  return String(ball.runsOffBat);
}

export function formatBallLabel(
  legalBallsBefore: number,
  extraType: BallRecord['extraType'],
): { over: number; ballInOver: number; ballLabel: string } {
  const over = Math.floor(legalBallsBefore / 6) + 1;
  const ballInOver = (legalBallsBefore % 6) + 1;
  const base = `${over - 1}.${ballInOver}`;
  if (extraType === 'wide') return { over, ballInOver, ballLabel: `${base} wd` };
  if (extraType === 'no_ball') return { over, ballInOver, ballLabel: `${base} nb` };
  return { over, ballInOver, ballLabel: base };
}

export function nextBatters(balls: BallRecord[], legalBalls: number, lineup: string[]): [string, string] {
  const last = balls.at(-1);
  if (!last) return [lineup[0] ?? '', lineup[1] ?? ''];

  let striker = last.batter;
  let partner = last.nonStriker;
  if (last.wicket) {
    const batted = new Set(balls.flatMap((ball) => [ball.batter, ball.nonStriker]));
    const incoming = lineup.find((name) => !batted.has(name)) ?? '';
    if (last.dismissedBatter === partner) partner = incoming;
    else striker = incoming;
  }

  // A wide or no-ball includes one penalty run that does not change ends.
  const runningRuns = last.totalRuns - (last.legal ? 0 : 1);
  const endOfOver = last.legal && legalBalls % 6 === 0;
  return (runningRuns % 2 === 1) !== endOfOver ? [partner, striker] : [striker, partner];
}

function buildInningsScoreboard(
  innings: 1 | 2,
  balls: BallRecord[],
  defaultBattingTeam: string,
  defaultBowlingTeam: string,
  oversPerInnings: number,
  target: number | null,
  lineup: string[],
  powerplayOvers = 0,
): InningsScoreboard {
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  const extras = { total: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0 };

  const batterMap = new Map<string, BatterStats>();
  const bowlerMap = new Map<string, BowlerStats>();
  const fallOfWickets: FallOfWicket[] = [];
  // Track runs conceded by bowler per over for accurate maiden calculation
  const bowlerOvers = new Map<string, { bowler: string; legalBalls: number; runsCharged: number }>();
  let ppRuns = 0;
  let ppWickets = 0;

  const ensureBatter = (name: string): BatterStats => {
    let entry = batterMap.get(name);
    if (!entry) {
      entry = {
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        out: false,
        dismissal: null,
        onStrike: false,
      };
      batterMap.set(name, entry);
    }
    return entry;
  };

  const ensureBowler = (name: string): BowlerStats => {
    let entry = bowlerMap.get(name);
    if (!entry) {
      entry = {
        name,
        legalBalls: 0,
        overs: '0.0',
        maidens: 0,
        runs: 0,
        wickets: 0,
        economy: 0,
        wides: 0,
        noBalls: 0,
        dots: 0,
        active: false,
      };
      bowlerMap.set(name, entry);
    }
    return entry;
  };

  const lastBall = balls[balls.length - 1] ?? null;

  for (const ball of balls) {
    runs += ball.totalRuns;
    if (ball.legal) legalBalls += 1;

    if (ball.extras > 0) {
      extras.total += ball.extras;
      if (ball.extraType === 'wide') extras.wides += ball.extras;
      else if (ball.extraType === 'no_ball') extras.noBalls += ball.extras;
      else if (ball.extraType === 'bye') extras.byes += ball.extras;
      else if (ball.extraType === 'leg_bye') extras.legByes += ball.extras;
    }

    const batter = ensureBatter(ball.batter);
    ensureBatter(ball.nonStriker);
    if (ball.extraType !== 'wide') {
      batter.balls += 1;
    }
    batter.runs += ball.runsOffBat;
    if (ball.runsOffBat === 4) batter.fours += 1;
    if (ball.runsOffBat === 6) batter.sixes += 1;

    const bowler = ensureBowler(ball.bowler);
    if (ball.legal) bowler.legalBalls += 1;
    let runsChargedToBowler = 0;
    if (ball.extraType === 'wide') {
      bowler.wides += 1;
      runsChargedToBowler = ball.totalRuns;
    } else if (ball.extraType === 'no_ball') {
      bowler.noBalls += 1;
      runsChargedToBowler = ball.totalRuns;
    } else if (ball.extraType === 'bye' || ball.extraType === 'leg_bye') {
      // byes and leg-byes are NOT charged to the bowler
      runsChargedToBowler = 0;
    } else {
      runsChargedToBowler = ball.totalRuns;
    }
    bowler.runs += runsChargedToBowler;

    const overKey = `${ball.over}:${ball.bowler}`;
    let bo = bowlerOvers.get(overKey);
    if (!bo) {
      bo = { bowler: ball.bowler, legalBalls: 0, runsCharged: 0 };
      bowlerOvers.set(overKey, bo);
    }
    if (ball.legal) bo.legalBalls += 1;
    bo.runsCharged += runsChargedToBowler;

    if (powerplayOvers > 0 && ball.over <= powerplayOvers) {
      ppRuns += ball.totalRuns;
      if (ball.wicket) ppWickets += 1;
    }

    if (ball.legal && ball.totalRuns === 0 && !ball.wicket) {
      bowler.dots += 1;
    }

    if (ball.wicket) {
      wickets += 1;
      const outName = ball.dismissedBatter ?? ball.batter;
      const outBatter = ensureBatter(outName);
      outBatter.out = true;
      const dismissalLabel =
        ball.wicketType === 'run_out'
          ? `run out`
          : ball.wicketType === 'caught'
            ? `c & b / caught b ${ball.bowler}`
            : `${ball.wicketType} b ${ball.bowler}`;
      outBatter.dismissal = dismissalLabel;
      if (ball.wicketType !== 'run_out') {
        bowler.wickets += 1;
      }
      fallOfWickets.push({
        wicketNumber: wickets,
        runs,
        overs: formatOvers(legalBalls),
        batter: outName,
        dismissal: dismissalLabel,
        bowler: ball.bowler,
        seq: ball.seq,
      });
    }
  }

  // Apply maidens (completed 6-legal-ball over with 0 runs charged to bowler)
  for (const bo of bowlerOvers.values()) {
    if (bo.legalBalls >= 6 && bo.runsCharged === 0) {
      const bw = bowlerMap.get(bo.bowler);
      if (bw) bw.maidens += 1;
    }
  }

  const maxBalls = oversPerInnings * 6;
  const completed =
    wickets >= 10 || legalBalls >= maxBalls || (target !== null && runs >= target);
  const [striker, partner] = nextBatters(balls, legalBalls, lineup);
  if (lastBall && !completed) {
    if (striker) ensureBatter(striker);
    if (partner) ensureBatter(partner);
  }

  const batters = Array.from(batterMap.values()).map((b) => ({
    ...b,
    strikeRate: b.balls > 0 ? Number(((b.runs * 100) / b.balls).toFixed(1)) : 0,
    onStrike: !completed && !b.out && b.name === striker,
  }));

  const bowlers = Array.from(bowlerMap.values()).map((bw) => ({
    ...bw,
    overs: formatOvers(bw.legalBalls),
    economy: computeRunRate(bw.runs, bw.legalBalls),
    active: !completed && bw.name === lastBall?.bowler,
  }));

  return {
    innings,
    battingTeam: balls[0]?.battingTeam ?? defaultBattingTeam,
    bowlingTeam: balls[0]?.bowlingTeam ?? defaultBowlingTeam,
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: computeRunRate(runs, legalBalls),
    extras,
    batters,
    bowlers,
    fallOfWickets,
    powerplay:
      powerplayOvers > 0
        ? {
            overs: powerplayOvers,
            runs: ppRuns,
            wickets: ppWickets,
            active: !completed && legalBalls < powerplayOvers * 6,
          }
        : undefined,
    completed,
  };
}

export function buildOverSummaries(balls: BallRecord[]): OverSummary[] {
  const map = new Map<string, { innings: 1 | 2; over: number; runs: number; wickets: number; legalBalls: number; tokens: string[] }>();
  for (const ball of balls) {
    const key = `${ball.innings}:${ball.over}`;
    let entry = map.get(key);
    if (!entry) {
      entry = { innings: ball.innings, over: ball.over, runs: 0, wickets: 0, legalBalls: 0, tokens: [] };
      map.set(key, entry);
    }
    entry.runs += ball.totalRuns;
    if (ball.wicket) entry.wickets += 1;
    if (ball.legal) entry.legalBalls += 1;
    entry.tokens.push(ballDisplayToken(ball));
  }

  return Array.from(map.values())
    .sort((a, b) => (a.innings !== b.innings ? a.innings - b.innings : a.over - b.over))
    .map((o) => ({
      innings: o.innings,
      over: o.over,
      runs: o.runs,
      wickets: o.wickets,
      legalBalls: o.legalBalls,
      completed: o.legalBalls >= 6,
      bucket: bucketForRuns(o.runs),
      balls: o.tokens,
    }));
}

export function computeScoreboard(match: MatchRecord, cycleBalls: BallRecord[]): Scoreboard {
  const inn1Balls = cycleBalls.filter((b) => b.innings === 1);
  const inn2Balls = cycleBalls.filter((b) => b.innings === 2);

  const ppOvers =
    match.powerplayOvers ??
    Math.max(0, Math.min(match.oversPerInnings, Math.round(match.oversPerInnings * 0.3)));

  const inn1 = buildInningsScoreboard(
    1,
    inn1Balls,
    match.teamA,
    match.teamB,
    match.oversPerInnings,
    null,
    match.playingXI?.teamA.map((p) => p.name) ?? [],
    ppOvers,
  );
  const target = inn1.completed ? inn1.runs + 1 : null;
  const inn2 = buildInningsScoreboard(
    2,
    inn2Balls,
    match.teamB,
    match.teamA,
    match.oversPerInnings,
    target,
    match.playingXI?.teamB.map((p) => p.name) ?? [],
    ppOvers,
  );

  const isInnings2 = inn2Balls.length > 0 || inn1.completed;
  const activeInn = isInnings2 ? inn2 : inn1;
  const activeBalls = isInnings2 ? inn2Balls : inn1Balls;
  const currentInnings: 1 | 2 = isInnings2 ? 2 : 1;

  const maxBalls = match.oversPerInnings * 6;
  const matchCompleted = Boolean(inn1.completed && inn2.completed);

  // Determine current over (1-based). If 0 legal balls and no illegal balls yet in active innings, over 1 hasn't started.
  const maxOverInInnings = activeBalls.reduce((acc, b) => Math.max(acc, b.over), 0);
  const currentOverStarted = activeBalls.length > 0;
  const currentOver = currentOverStarted
    ? Math.min(match.oversPerInnings, Math.floor(activeInn.legalBalls / 6) + (activeInn.legalBalls % 6 === 0 && activeBalls.some((b) => b.over === maxOverInInnings && b.legal) && maxOverInInnings * 6 === activeInn.legalBalls ? 0 : 1))
    : 1;

  // Next unlocked over accepting predictions
  let openPredictionInnings: 1 | 2 | null = null;
  let openPredictionOver: number | null = null;
  if (!matchCompleted) {
    const startedOvers = new Set(activeBalls.map((b) => b.over));
    for (let o = 1; o <= match.oversPerInnings; o += 1) {
      if (!startedOvers.has(o)) {
        openPredictionInnings = currentInnings;
        openPredictionOver = o;
        break;
      }
    }
    if (openPredictionOver === null && currentInnings === 1) {
      openPredictionInnings = 2;
      openPredictionOver = 1;
    }
  }

  // Partnership since last wicket in active innings
  let partnershipRuns = 0;
  let partnershipBalls = 0;
  const pBatter1 = activeInn.batters.find((b) => b.onStrike)?.name ?? '';
  const pBatter2 = activeInn.batters.find((b) => !b.out && !b.onStrike)?.name ?? '';
  for (let i = activeBalls.length - 1; i >= 0; i -= 1) {
    const b = activeBalls[i];
    if (b.wicket) break;
    partnershipRuns += b.totalRuns;
    if (b.legal) partnershipBalls += 1;
  }

  const ballsRemaining = target !== null ? Math.max(0, maxBalls - inn2.legalBalls) : null;
  const runsNeeded = target !== null ? Math.max(0, target - inn2.runs) : null;
  const requiredRunRate =
    target !== null && ballsRemaining !== null && ballsRemaining > 0 && runsNeeded !== null
      ? Number(((runsNeeded * 6) / ballsRemaining).toFixed(2))
      : null;

  let resultText: string | null = null;
  let statusText = 'Waiting for first ball';

  if (matchCompleted) {
    if (inn2.runs >= (target ?? Infinity)) {
      const wicketsLeft = 10 - inn2.wickets;
      resultText = `${inn2.battingTeam} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
    } else if (inn2.runs === inn1.runs) {
      resultText = 'Match tied!';
    } else {
      const margin = inn1.runs - inn2.runs;
      resultText = `${inn1.battingTeam} won by ${margin} run${margin === 1 ? '' : 's'}`;
    }
    statusText = resultText;
  } else if (currentInnings === 2 && target !== null && runsNeeded !== null && ballsRemaining !== null) {
    statusText =
      inn2Balls.length === 0
        ? `Innings Break · ${inn2.battingTeam} need ${runsNeeded} run${runsNeeded === 1 ? '' : 's'} in ${ballsRemaining} balls`
        : `${inn2.battingTeam} need ${runsNeeded} run${runsNeeded === 1 ? '' : 's'} in ${ballsRemaining} ball${ballsRemaining === 1 ? '' : 's'}`;
  } else if (activeBalls.length > 0) {
    statusText = `1st Innings · ${inn1.battingTeam} batting (CRR ${inn1.runRate.toFixed(2)})`;
  }

  const lastBall = cycleBalls[cycleBalls.length - 1] ?? null;
  const lastSixBalls = activeBalls.slice(-6).map((b) => ({
    seq: b.seq,
    label: b.ballLabel,
    display: ballDisplayToken(b),
    runs: b.totalRuns,
    wicket: b.wicket,
    boundary: b.runsOffBat === 4 || b.runsOffBat === 6,
    extra: b.extraType !== 'none',
  }));

  const inningsList: InningsScoreboard[] =
    inn2Balls.length > 0 || inn1.completed ? [inn1, inn2] : [inn1];

  return {
    matchId: match.id,
    cycle: match.currentCycle,
    status: matchCompleted ? 'completed' : 'live',
    currentInnings,
    currentOver: Math.max(1, currentOver),
    openPredictionInnings,
    openPredictionOver,
    battingTeam: activeInn.battingTeam,
    bowlingTeam: activeInn.bowlingTeam,
    runs: activeInn.runs,
    wickets: activeInn.wickets,
    legalBalls: activeInn.legalBalls,
    overs: activeInn.overs,
    runRate: activeInn.runRate,
    target,
    runsNeeded,
    ballsRemaining,
    requiredRunRate,
    partnership: {
      runs: partnershipRuns,
      balls: partnershipBalls,
      batter1: pBatter1,
      batter2: pBatter2,
    },
    lastBall,
    lastSixBalls,
    recentOvers: buildOverSummaries(cycleBalls),
    inningsList,
    statusText,
    resultText,
    lastSeq: lastBall?.seq ?? 0,
    oversPerInnings: match.oversPerInnings,
  };
}

export function isOverLocked(
  cycleBalls: BallRecord[],
  innings: 1 | 2,
  over: number,
  match: MatchRecord,
): { locked: boolean; reason?: string } {
  const scoreboard = computeScoreboard(match, cycleBalls);
  if (scoreboard.status === 'completed') {
    return { locked: true, reason: 'This match cycle has already completed.' };
  }
  if (innings < scoreboard.currentInnings) {
    return { locked: true, reason: `Innings ${innings} is already finished.` };
  }
  const hasBallInOver = cycleBalls.some((b) => b.innings === innings && b.over === over);
  if (hasBallInOver) {
    return {
      locked: true,
      reason: `Innings ${innings}, Over ${over} has already started and is locked.`,
    };
  }
  if (innings === scoreboard.currentInnings) {
    const activeOversCompleted = Math.floor(scoreboard.legalBalls / 6);
    if (over <= activeOversCompleted) {
      return {
        locked: true,
        reason: `Innings ${innings}, Over ${over} is already completed.`,
      };
    }
  }
  return { locked: false };
}

export function getOverRunTotal(
  cycleBalls: BallRecord[],
  innings: 1 | 2,
  over: number,
): number {
  return cycleBalls
    .filter((b) => b.innings === innings && b.over === over)
    .reduce((sum, b) => sum + b.totalRuns, 0);
}

export interface MatchFactSheet {
  matchTitle: string;
  venue: string;
  format: string;
  cycle: number;
  status: string;
  statusText: string;
  resultText: string | null;
  totalBallsRecorded: number;
  currentInnings: 1 | 2;
  target: number | null;
  runsNeeded: number | null;
  ballsRemaining: number | null;
  requiredRunRate: number | null;
  innings: InningsScoreboard[];
  topScorer: BatterStats | null;
  topBowler: BowlerStats | null;
  recentBalls: Array<{
    seq: number;
    ballLabel: string;
    batter: string;
    bowler: string;
    runs: number;
    extraType: string;
    wicket: boolean;
    scoreSummary: string;
  }>;
  recentOvers: OverSummary[];
  lastWicket: FallOfWicket | null;
  totalFours: number;
  totalSixes: number;
  leaderboardTop3: LeaderboardEntry[];
  allowedNumbers: string[];
}

export function buildFactSheet(
  match: MatchRecord,
  cycleBalls: BallRecord[],
  leaderboard: LeaderboardEntry[],
): MatchFactSheet {
  const sb = computeScoreboard(match, cycleBalls);
  const allBatters = sb.inningsList.flatMap((i) => i.batters);
  const allBowlers = sb.inningsList.flatMap((i) => i.bowlers);
  const allFow = sb.inningsList.flatMap((i) => i.fallOfWickets);

  const topScorer =
    allBatters.length > 0
      ? [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0]
      : null;

  const topBowler =
    allBowlers.length > 0
      ? [...allBowlers].sort(
          (a, b) => b.wickets - a.wickets || a.runs - b.runs || b.legalBalls - a.legalBalls,
        )[0]
      : null;

  const totalFours = allBatters.reduce((sum, b) => sum + b.fours, 0);
  const totalSixes = allBatters.reduce((sum, b) => sum + b.sixes, 0);

  const factSheet: Omit<MatchFactSheet, 'allowedNumbers'> = {
    matchTitle: match.title,
    venue: match.venue,
    format: match.format,
    cycle: match.currentCycle,
    status: sb.status,
    statusText: sb.statusText,
    resultText: sb.resultText,
    totalBallsRecorded: cycleBalls.length,
    currentInnings: sb.currentInnings,
    target: sb.target,
    runsNeeded: sb.runsNeeded,
    ballsRemaining: sb.ballsRemaining,
    requiredRunRate: sb.requiredRunRate,
    innings: sb.inningsList,
    topScorer,
    topBowler,
    recentBalls: cycleBalls.slice(-6).map((b) => ({
      seq: b.seq,
      ballLabel: b.ballLabel,
      batter: b.batter,
      bowler: b.bowler,
      runs: b.totalRuns,
      extraType: b.extraType,
      wicket: b.wicket,
      scoreSummary: b.scoreSummary,
    })),
    recentOvers: sb.recentOvers,
    lastWicket: allFow[allFow.length - 1] ?? null,
    totalFours,
    totalSixes,
    leaderboardTop3: leaderboard.slice(0, 3),
  };

  // Extract every numeric token from the ground-truth fact sheet for numeric hallucination verification
  const raw = JSON.stringify(factSheet);
  const matches = raw.match(/\d+(?:\.\d+)?/g) ?? [];
  const allowedSet = new Set<string>(matches);
  // Allow common ordinal/structural numbers 0, 1, 2, 3, 4, 6
  for (const n of ['0', '1', '2', '3', '4', '6']) allowedSet.add(n);

  return {
    ...factSheet,
    allowedNumbers: Array.from(allowedSet),
  };
}
