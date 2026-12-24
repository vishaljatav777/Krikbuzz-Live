import type { AppDatabase } from '../db.js';
import type { MatchEventBus } from './bus.js';
import type { AiService } from './ai.js';
import type { PushNotificationService } from './push.js';
import {
  bucketForRuns,
  computeScoreboard,
  formatBallLabel,
  formatOvers,
  getOverRunTotal,
  nextBatters,
  scorePrediction,
} from '../cricket.js';
import type { BallRecord, ExtraType, MatchRecord, WicketType } from '../types.js';

const TEAM_ROSTERS: Record<string, { batters: string[]; bowlers: string[] }> = {
  India: {
    batters: [
      'Rohit Sharma',
      'Virat Kohli',
      'Suryakumar Yadav',
      'Rishabh Pant',
      'Hardik Pandya',
      'Ravindra Jadeja',
      'Axar Patel',
      'Kuldeep Yadav',
      'Jasprit Bumrah',
      'Arshdeep Singh',
      'Mohammed Siraj',
    ],
    bowlers: [
      'Jasprit Bumrah',
      'Arshdeep Singh',
      'Mohammed Siraj',
      'Hardik Pandya',
      'Kuldeep Yadav',
    ],
  },
  'Sri Lanka': {
    batters: [
      'Pathum Nissanka',
      'Kusal Mendis',
      'Kusal Perera',
      'Charith Asalanka',
      'Kamindu Mendis',
      'Dasun Shanaka',
      'Wanindu Hasaranga',
      'Maheesh Theekshana',
      'Matheesha Pathirana',
      'Dushmantha Chameera',
      'Dilshan Madushanka',
    ],
    bowlers: [
      'Matheesha Pathirana',
      'Wanindu Hasaranga',
      'Maheesh Theekshana',
      'Dushmantha Chameera',
      'Dilshan Madushanka',
    ],
  },
  Australia: {
    batters: [
      'Travis Head',
      'Mitchell Marsh',
      'David Warner',
      'Glenn Maxwell',
      'Marcus Stoinis',
      'Tim David',
      'Matthew Wade',
      'Pat Cummins',
      'Mitchell Starc',
      'Adam Zampa',
      'Josh Hazlewood',
    ],
    bowlers: [
      'Pat Cummins',
      'Mitchell Starc',
      'Josh Hazlewood',
      'Adam Zampa',
      'Glenn Maxwell',
    ],
  },
  England: {
    batters: [
      'Jos Buttler',
      'Phil Salt',
      'Will Jacks',
      'Jonny Bairstow',
      'Harry Brook',
      'Liam Livingstone',
      'Moeen Ali',
      'Sam Curran',
      'Jofra Archer',
      'Adil Rashid',
      'Mark Wood',
    ],
    bowlers: [
      'Jofra Archer',
      'Mark Wood',
      'Adil Rashid',
      'Sam Curran',
      'Liam Livingstone',
    ],
  },
  'South Africa': {
    batters: [
      'Quinton de Kock',
      'Reeza Hendricks',
      'Aiden Markram',
      'Heinrich Klaasen',
      'David Miller',
      'Tristan Stubbs',
      'Marco Jansen',
      'Keshav Maharaj',
      'Kagiso Rabada',
      'Anrich Nortje',
      'Tabraiz Shamsi',
    ],
    bowlers: [
      'Kagiso Rabada',
      'Anrich Nortje',
      'Marco Jansen',
      'Keshav Maharaj',
      'Tabraiz Shamsi',
    ],
  },
};

function toXI(team: string, captain: string, wk: string) {
  const roster = TEAM_ROSTERS[team] ?? TEAM_ROSTERS.India;
  return roster.batters.map((name, idx) => ({
    name,
    role:
      name === wk
        ? 'Wicketkeeper'
        : roster.bowlers.includes(name)
          ? idx >= 7
            ? 'Bowler'
            : 'All-Rounder'
          : idx < 2
            ? 'Opening Batter'
            : 'Batter',
    isCaptain: name === captain,
    isWicketKeeper: name === wk,
  }));
}

export const TOURNAMENT_FIXTURES = [
  {
    title: 'India vs Australia',
    shortTitle: 'IND vs AUS',
    series: 'Krikbuzz Champions Series · Match 1 (T20)',
    venue: 'Wankhede Stadium, Mumbai',
    teamA: 'India',
    teamAShort: 'IND',
    teamB: 'Australia',
    teamBShort: 'AUS',
    toss: 'India won the toss and elected to bat first',
    playingXI: {
      teamA: toXI('India', 'Rohit Sharma', 'Rishabh Pant'),
      teamB: toXI('Australia', 'Mitchell Marsh', 'Matthew Wade'),
    },
  },
  {
    title: 'India vs Sri Lanka',
    shortTitle: 'IND vs SL',
    series: 'Asia T20 Championship · Match 2 (T20)',
    venue: 'Eden Gardens, Kolkata',
    teamA: 'India',
    teamAShort: 'IND',
    teamB: 'Sri Lanka',
    teamBShort: 'SL',
    toss: 'India won the toss and elected to bat first',
    playingXI: {
      teamA: toXI('India', 'Rohit Sharma', 'Rishabh Pant'),
      teamB: toXI('Sri Lanka', 'Charith Asalanka', 'Kusal Mendis'),
    },
  },
  {
    title: 'India vs England',
    shortTitle: 'IND vs ENG',
    series: 'World T20 Trophy · Semi-Final (T20)',
    venue: 'Narendra Modi Stadium, Ahmedabad',
    teamA: 'India',
    teamAShort: 'IND',
    teamB: 'England',
    teamBShort: 'ENG',
    toss: 'England won the toss and elected to bowl first',
    playingXI: {
      teamA: toXI('India', 'Rohit Sharma', 'Rishabh Pant'),
      teamB: toXI('England', 'Jos Buttler', 'Jos Buttler'),
    },
  },
  {
    title: 'India vs South Africa',
    shortTitle: 'IND vs SA',
    series: 'World T20 Trophy · Final (T20)',
    venue: 'M. Chinnaswamy Stadium, Bengaluru',
    teamA: 'India',
    teamAShort: 'IND',
    teamB: 'South Africa',
    teamBShort: 'SA',
    toss: 'India won the toss and elected to bat first',
    playingXI: {
      teamA: toXI('India', 'Rohit Sharma', 'Rishabh Pant'),
      teamB: toXI('South Africa', 'Aiden Markram', 'Quinton de Kock'),
    },
  },
];

export interface SimulateInput {
  runs?: number;
  extraType?: ExtraType;
  wicket?: boolean;
  wicketType?: WicketType;
}

interface MatchRuntimeState {
  cycle: number;
  cooldownTicks: number;
  inningsBreakTicks: number;
}

export class BallSimulator {
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly pending = new Map<string, Promise<void>>();
  private readonly background = new Set<Promise<unknown>>();
  private readonly states = new Map<string, MatchRuntimeState>();
  private readonly commentaryInFlight = new Set<string>();

  constructor(
    private readonly db: AppDatabase,
    private readonly bus: MatchEventBus,
    private readonly ai: AiService,
    private readonly intervalMs: number,
    autoStart = true,
    private readonly push?: PushNotificationService,
  ) {
    if (autoStart) {
      this.start();
    }
  }

  public isRunning(matchId?: string): boolean {
    return matchId === undefined ? this.timers.size > 0 : this.timers.has(matchId);
  }

  public start(matchId = 'demo'): void {
    if (this.timers.has(matchId)) return;
    const timer = setInterval(() => {
      if (this.pending.has(matchId)) return;
      void this.runForMatch(matchId, () => this.tick(matchId)).catch((err) => {
        console.error('[Simulator] Tick error:', err);
      });
    }, this.intervalMs);
    this.timers.set(matchId, timer);
    timer.unref();
  }

  public stop(matchId?: string): void {
    for (const [id, timer] of this.timers) {
      if (matchId !== undefined && id !== matchId) continue;
      clearInterval(timer);
      this.timers.delete(id);
    }
  }

  public async close(): Promise<void> {
    this.stop();
    // A pending delivery can still schedule commentary, summaries or notifications.
    await Promise.all(this.pending.values());
    await Promise.allSettled(this.background);
  }

  private defer(task: () => Promise<unknown>): void {
    const job = new Promise<void>((resolve) => setImmediate(resolve)).then(task);
    this.background.add(job);
    const cleanup = () => this.background.delete(job);
    // Optional updates must never interrupt the live feed.
    void job.then(cleanup, cleanup);
  }

  // Serialize each match's read/modify/write operations within this server process.
  public async runForMatch<T>(matchId: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.pending.get(matchId) ?? Promise.resolve();
    const result = previous.then(operation);
    const tail = result.then(() => undefined, () => undefined);
    this.pending.set(matchId, tail);
    try {
      return await result;
    } finally {
      if (this.pending.get(matchId) === tail) this.pending.delete(matchId);
    }
  }

  public resetMatch(matchId: string, options: { rotateFixture?: boolean } = {}) {
    return this.runForMatch(matchId, () => this.resetNow(matchId, options));
  }

  private async resetNow(
    matchId: string,
    options: { rotateFixture?: boolean } = {},
  ): Promise<{ cycle: number; match: MatchRecord }> {
    let nextFixture;
    if (options.rotateFixture && matchId === 'demo') {
      const current = await this.db.getMatch(matchId);
      const index = TOURNAMENT_FIXTURES.findIndex((f) => f.title === current?.title);
      nextFixture = TOURNAMENT_FIXTURES[(index + 1) % TOURNAMENT_FIXTURES.length];
    }

    // Readers should never observe a new cycle with the previous teams.
    const match = await this.db.advanceMatch(matchId, nextFixture);
    if (!match) throw new Error(`Match '${matchId}' not found`);
    const cycle = match.currentCycle;
    this.states.delete(matchId);
    this.bus.publish({
      type: 'match_reset',
      matchId,
      cycle,
      match,
      scoreboard: computeScoreboard(match, []),
    });
    return { cycle, match };
  }

  private pauseState(match: MatchRecord): MatchRuntimeState {
    let state = this.states.get(match.id);
    if (!state || state.cycle !== match.currentCycle) {
      state = { cycle: match.currentCycle, cooldownTicks: 0, inningsBreakTicks: 0 };
      this.states.set(match.id, state);
    }
    return state;
  }

  private async tick(matchId: string): Promise<void> {
    const match = await this.db.getMatch(matchId);
    if (!match) return;

    const cycleBalls = await this.db.getBallsForCycle(matchId, match.currentCycle);
    const sb = computeScoreboard(match, cycleBalls);

    // 1. Both innings completed -> pause briefly showing final winner, then rotate to next tournament match
    if (sb.status === 'completed') {
      const state = this.pauseState(match);
      if (state.cooldownTicks < 3) {
        state.cooldownTicks += 1;
        return;
      }
      await this.resetNow(matchId, { rotateFixture: true });
      return;
    }

    if (sb.currentInnings === 2 && !cycleBalls.some((b) => b.innings === 2)) {
      const state = this.pauseState(match);
      if (state.inningsBreakTicks < 2) {
        state.inningsBreakTicks += 1;
        return;
      }
    }
    await this.deliverNow(matchId);
  }

  public deliverBall(matchId: string, override?: SimulateInput): Promise<BallRecord> {
    return this.runForMatch(matchId, () => this.deliverNow(matchId, override));
  }

  private async deliverNow(matchId: string, override?: SimulateInput): Promise<BallRecord> {
    const match = await this.db.getMatch(matchId);
    if (!match) {
      throw new Error(`Match '${matchId}' not found`);
    }

    const cycleBalls = await this.db.getBallsForCycle(matchId, match.currentCycle);
    const sb = computeScoreboard(match, cycleBalls);

    if (sb.status === 'completed') {
      await this.resetNow(matchId, { rotateFixture: true });
      return this.deliverNow(matchId, override);
    }

    const currentInnings = sb.currentInnings;
    const battingTeam = currentInnings === 1 ? match.teamA : match.teamB;
    const bowlingTeam = currentInnings === 1 ? match.teamB : match.teamA;

    const lineup = currentInnings === 1 ? match.playingXI?.teamA : match.playingXI?.teamB;
    const batters = lineup?.length ? lineup.map((p) => p.name)
      : TEAM_ROSTERS[battingTeam]?.batters ?? TEAM_ROSTERS.India.batters;
    const bowlers = TEAM_ROSTERS[bowlingTeam]?.bowlers ?? TEAM_ROSTERS.Australia.bowlers;

    const innBallsBefore = cycleBalls.filter((b) => b.innings === currentInnings);
    const legalBallsBefore = innBallsBefore.filter((b) => b.legal).length;
    const overIndex = Math.floor(legalBallsBefore / 6);
    const bowler = bowlers[overIndex % bowlers.length];

    const [batter, nonStriker] = nextBatters(innBallsBefore, legalBallsBefore, batters);

    const outcome = override ? this.normalizeOverride(override) : this.rollOutcome();
    const legal = outcome.extraType !== 'wide' && outcome.extraType !== 'no_ball';
    const { over, ballInOver, ballLabel } = formatBallLabel(legalBallsBefore, outcome.extraType);

    const prevInnRuns = innBallsBefore.reduce((sum, b) => sum + b.totalRuns, 0);
    const prevInnWickets = innBallsBefore.filter((b) => b.wicket).length;
    const nextInnRuns = prevInnRuns + outcome.totalRuns;
    const nextInnWickets = prevInnWickets + (outcome.wicket ? 1 : 0);
    const nextLegalBalls = legalBallsBefore + (legal ? 1 : 0);
    const scoreSummary = `${nextInnRuns}/${nextInnWickets} (${formatOvers(nextLegalBalls)})`;

    const seq = await this.db.nextBallSeq(matchId);
    const now = new Date().toISOString();

    const savedBall = await this.db.insertBall({
      matchId,
      seq,
      cycle: match.currentCycle,
      innings: currentInnings,
      over,
      ballInOver,
      ballLabel,
      legal,
      battingTeam,
      bowlingTeam,
      batter,
      nonStriker,
      bowler,
      runsOffBat: outcome.runsOffBat,
      extras: outcome.extras,
      extraType: outcome.extraType,
      totalRuns: outcome.totalRuns,
      wicket: outcome.wicket,
      wicketType: outcome.wicketType,
      dismissedBatter: outcome.wicket ? batter : null,
      commentary: null,
      commentarySource: null,
      scoreSummary,
      createdAt: now,
    });

    const overJustFinished = legal && nextLegalBalls % 6 === 0;

    const updatedCycleBalls = [...cycleBalls, savedBall];
    const updatedScoreboard = computeScoreboard(match, updatedCycleBalls);

    // 1. IMMEDIATELY broadcast the live ball (never wait for AI commentary!)
    this.bus.publish({
      type: 'ball',
      matchId,
      seq: savedBall.seq,
      ball: savedBall,
      scoreboard: updatedScoreboard,
    });

    // 2. Fire-and-forget async AI commentary with dedup guard (M6a)
    const commKey = `${matchId}:${savedBall.seq}`;
    if (!this.commentaryInFlight.has(commKey) && !savedBall.commentary) {
      this.commentaryInFlight.add(commKey);
      this.defer(() => {
        return this.ai
          .generateBallCommentary(savedBall)
          .then(async ({ commentary, source }) => {
            await this.db.updateBallCommentary(matchId, savedBall.seq, commentary, source);
            this.bus.publish({
              type: 'commentary',
              matchId,
              seq: savedBall.seq,
              commentary,
              source,
            });
          })
          .finally(() => {
            this.commentaryInFlight.delete(commKey);
          });
      });
    }

    const activeInnAfter = updatedScoreboard.inningsList.find((i) => i.innings === currentInnings);
    const inningsJustEnded = Boolean(activeInnAfter?.completed);

    // 3. Score predictions when an over completes or innings ends (M4)
    if (overJustFinished || inningsJustEnded) {
      await this.scoreOverPredictions(
        matchId,
        match.currentCycle,
        currentInnings,
        over,
        updatedCycleBalls,
      );
    }

    // 4. Generate AI innings summary with 3 highlights when an innings finishes (G2)
    if (inningsJustEnded && activeInnAfter) {
      this.defer(() => {
        return this.ai
          .generateInningsSummary(match.title, activeInnAfter)
          .then(async (res) => {
            const summaryRecord = await this.db.saveInningsSummary({
              matchId,
              cycle: match.currentCycle,
              innings: currentInnings,
              battingTeam: activeInnAfter.battingTeam,
              runs: activeInnAfter.runs,
              wickets: activeInnAfter.wickets,
              overs: activeInnAfter.overs,
              summary: res.summary,
              highlights: res.highlights,
              source: res.source,
            });
            this.bus.publish({
              type: 'innings_summary',
              matchId,
              inningsSummary: summaryRecord,
            });
          });
      });
    }

    // 5. Non-blocking real Web Push desktop notifications (only after ball persisted)
    if (this.push) {
      const pushSvc = this.push;
      const isMatchStart = currentInnings === 1 && innBallsBefore.length === 0;
      const isSecondInningsStart = currentInnings === 2 && innBallsBefore.length === 0;
      const matchCompleted = updatedScoreboard.status === 'completed';

      this.defer(() => {
        const tasks: Array<Promise<unknown>> = [];
        const baseKey = `${matchId}:c${match.currentCycle}`;

        if (isMatchStart) {
          tasks.push(
            pushSvc.dispatchCricketEvent({
              eventKey: `${baseKey}:match_start`,
              matchId,
              eventType: 'match_start',
              title: 'MATCH STARTED',
              body: `${match.title} is live at ${match.venue}!`,
            }),
          );
        }

        if (isSecondInningsStart) {
          tasks.push(
            pushSvc.dispatchCricketEvent({
              eventKey: `${baseKey}:inn2_start`,
              matchId,
              eventType: 'second_innings_start',
              title: 'MATCH ALERT',
              body: `${battingTeam} has started its second innings (target ${updatedScoreboard.target}).`,
            }),
          );
        }

        if (savedBall.wicket) {
          tasks.push(
            pushSvc.dispatchCricketEvent({
              eventKey: `${baseKey}:seq:${savedBall.seq}:wicket`,
              matchId,
              eventType: 'wicket',
              title: 'WICKET!',
              body: `${savedBall.dismissedBatter ?? savedBall.batter} is out! (${savedBall.battingTeam} ${savedBall.scoreSummary})`,
            }),
          );
        } else if (savedBall.runsOffBat === 6 && savedBall.extraType === 'none') {
          tasks.push(
            pushSvc.dispatchCricketEvent({
              eventKey: `${baseKey}:seq:${savedBall.seq}:six`,
              matchId,
              eventType: 'six',
              title: 'SIX!',
              body: `Massive six by ${savedBall.battingTeam}! (${savedBall.batter} off ${savedBall.bowler})`,
            }),
          );
        } else if (savedBall.runsOffBat === 4 && savedBall.extraType === 'none') {
          tasks.push(
            pushSvc.dispatchCricketEvent({
              eventKey: `${baseKey}:seq:${savedBall.seq}:four`,
              matchId,
              eventType: 'four',
              title: 'FOUR!',
              body: `Excellent boundary by ${savedBall.battingTeam}! (${savedBall.batter} off ${savedBall.bowler})`,
            }),
          );
        }

        if (inningsJustEnded && currentInnings === 1 && activeInnAfter) {
          tasks.push(
            pushSvc.dispatchCricketEvent({
              eventKey: `${baseKey}:inn1_break`,
              matchId,
              eventType: 'innings_break',
              title: 'INNINGS BREAK',
              body: `${activeInnAfter.battingTeam} finishes its innings at ${activeInnAfter.runs}/${activeInnAfter.wickets}.`,
            }),
          );
        }

        if (matchCompleted && updatedScoreboard.resultText) {
          tasks.push(
            pushSvc.dispatchCricketEvent({
              eventKey: `${baseKey}:match_result`,
              matchId,
              eventType: 'match_result',
              title: 'MATCH RESULT',
              body: updatedScoreboard.resultText,
            }),
          );
        }

        return Promise.allSettled(tasks);
      });
    }

    return savedBall;
  }

  private async scoreOverPredictions(
    matchId: string,
    cycle: number,
    innings: 1 | 2,
    over: number,
    cycleBalls: BallRecord[],
  ): Promise<void> {
    const actualRuns = getOverRunTotal(cycleBalls, innings, over);
    const actualBucket = bucketForRuns(actualRuns);

    // Idempotent OverResult guard: prevents duplicate scoring even under retries
    const { created } = await this.db.recordOverResult({
      matchId,
      cycle,
      innings,
      over,
      actualRuns,
      winningBucket: actualBucket,
    });
    if (!created) return;

    const unscored = await this.db.getUnscoredPredictionsForOver(matchId, cycle, innings, over);
    if (unscored.length === 0) return;

    await Promise.all(
      unscored.map((pred) => {
        const points = scorePrediction(pred.bucket, actualBucket);
        return this.db.scorePredictionRecord(pred.id, actualRuns, actualBucket, points);
      }),
    );

    const leaderboard = await this.db.getLeaderboard(matchId);
    this.bus.publish({
      type: 'leaderboard',
      matchId,
      innings,
      over,
      actualRuns,
      actualBucket,
      leaderboard,
    });
  }

  private normalizeOverride(input: SimulateInput): {
    runsOffBat: number;
    extras: number;
    extraType: ExtraType;
    totalRuns: number;
    wicket: boolean;
    wicketType: WicketType;
  } {
    const extraType: ExtraType = input.extraType ?? 'none';
    const wicket = Boolean(input.wicket);
    const runsInput = Math.max(0, Math.min(6, Number(input.runs ?? 0)));

    if (extraType === 'wide') {
      const extras = Math.max(1, runsInput > 0 ? runsInput : 1);
      return {
        runsOffBat: 0,
        extras,
        extraType,
        totalRuns: extras,
        wicket: false,
        wicketType: 'none',
      };
    }

    if (extraType === 'no_ball') {
      return {
        runsOffBat: runsInput,
        extras: 1,
        extraType,
        totalRuns: runsInput + 1,
        wicket: false,
        wicketType: 'none',
      };
    }

    if (extraType === 'bye' || extraType === 'leg_bye') {
      const extras = Math.max(1, runsInput);
      return {
        runsOffBat: 0,
        extras,
        extraType,
        totalRuns: extras,
        wicket,
        wicketType: wicket ? (input.wicketType ?? 'run_out') : 'none',
      };
    }

    return {
      runsOffBat: wicket ? 0 : runsInput,
      extras: 0,
      extraType: 'none',
      totalRuns: wicket ? 0 : runsInput,
      wicket,
      wicketType: wicket
        ? input.wicketType && input.wicketType !== 'none'
          ? input.wicketType
          : 'caught'
        : 'none',
    };
  }

  private rollOutcome(): {
    runsOffBat: number;
    extras: number;
    extraType: ExtraType;
    totalRuns: number;
    wicket: boolean;
    wicketType: WicketType;
  } {
    const r = Math.random();
    if (r < 0.24) {
      return { runsOffBat: 0, extras: 0, extraType: 'none', totalRuns: 0, wicket: false, wicketType: 'none' };
    }
    if (r < 0.56) {
      return { runsOffBat: 1, extras: 0, extraType: 'none', totalRuns: 1, wicket: false, wicketType: 'none' };
    }
    if (r < 0.68) {
      return { runsOffBat: 2, extras: 0, extraType: 'none', totalRuns: 2, wicket: false, wicketType: 'none' };
    }
    if (r < 0.81) {
      return { runsOffBat: 4, extras: 0, extraType: 'none', totalRuns: 4, wicket: false, wicketType: 'none' };
    }
    if (r < 0.89) {
      return { runsOffBat: 6, extras: 0, extraType: 'none', totalRuns: 6, wicket: false, wicketType: 'none' };
    }
    if (r < 0.945) {
      const wicketTypes: WicketType[] = ['bowled', 'caught', 'caught', 'lbw', 'run_out'];
      const wt = wicketTypes[Math.floor(Math.random() * wicketTypes.length)];
      return { runsOffBat: 0, extras: 0, extraType: 'none', totalRuns: 0, wicket: true, wicketType: wt };
    }
    if (r < 0.975) {
      return { runsOffBat: 0, extras: 1, extraType: 'wide', totalRuns: 1, wicket: false, wicketType: 'none' };
    }
    if (r < 0.99) {
      return { runsOffBat: 0, extras: 1, extraType: 'leg_bye', totalRuns: 1, wicket: false, wicketType: 'none' };
    }
    return { runsOffBat: 1, extras: 1, extraType: 'no_ball', totalRuns: 2, wicket: false, wicketType: 'none' };
  }
}
