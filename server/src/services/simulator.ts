import type { AppDatabase } from '../db.js';
import type { MatchEventBus } from './bus.js';
import type { AiService } from './ai.js';
import {
  bucketForRuns,
  computeScoreboard,
  formatBallLabel,
  formatOvers,
  getOverRunTotal,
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
};

export interface SimulateInput {
  runs?: number;
  extraType?: ExtraType;
  wicket?: boolean;
  wicketType?: WicketType;
}

interface MatchRuntimeState {
  innings: 1 | 2;
  strikerIdx: number;
  nonStrikerIdx: number;
  nextBatterIdx: number;
  cooldownTicks: number;
}

export class BallSimulator {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private tickInFlight = false;
  private readonly states = new Map<string, MatchRuntimeState>();
  private readonly commentaryInFlight = new Set<string>();

  constructor(
    private readonly db: AppDatabase,
    private readonly bus: MatchEventBus,
    private readonly ai: AiService,
    private readonly intervalMs: number,
    autoStart = true,
  ) {
    if (autoStart) {
      this.start();
    }
  }

  public isRunning(): boolean {
    return this.running;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.timer = setInterval(() => {
      if (this.tickInFlight) return;
      this.tickInFlight = true;
      void this.tick('demo')
        .catch((err) => {
          console.error('[Simulator] Tick error:', err);
        })
        .finally(() => {
          this.tickInFlight = false;
        });
    }, this.intervalMs);
    this.timer.unref();
  }

  public stop(): void {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public async resetMatch(matchId: string): Promise<{ cycle: number }> {
    const cycle = await this.db.incrementMatchCycle(matchId);
    this.states.delete(matchId);
    const match = await this.db.getMatch(matchId);
    if (match) {
      const scoreboard = computeScoreboard(match, []);
      this.bus.publish({
        type: 'match_reset',
        matchId,
        cycle,
        scoreboard,
      });
    }
    return { cycle };
  }

  private getOrRecoverState(match: MatchRecord, cycleBalls: BallRecord[]): MatchRuntimeState {
    let state = this.states.get(match.id);
    if (state) return state;

    const inn2Started = cycleBalls.some((b) => b.innings === 2);
    const sb = computeScoreboard(match, cycleBalls);
    const currentInnings: 1 | 2 = inn2Started || sb.inningsList[0]?.completed ? 2 : 1;

    const battingTeam = currentInnings === 1 ? match.teamA : match.teamB;
    const roster = TEAM_ROSTERS[battingTeam]?.batters ?? TEAM_ROSTERS.India.batters;
    const innBalls = cycleBalls.filter((b) => b.innings === currentInnings);
    const dismissedCount = innBalls.filter((b) => b.wicket).length;

    const lastBall = innBalls[innBalls.length - 1];
    let strikerIdx = 0;
    let nonStrikerIdx = 1;
    const nextBatterIdx = Math.min(roster.length - 1, 2 + dismissedCount);

    if (lastBall) {
      const sIdx = roster.indexOf(lastBall.batter);
      const nsIdx = roster.indexOf(lastBall.nonStriker);
      if (sIdx >= 0) strikerIdx = sIdx;
      if (nsIdx >= 0) nonStrikerIdx = nsIdx;
    }

    state = {
      innings: currentInnings,
      strikerIdx,
      nonStrikerIdx,
      nextBatterIdx,
      cooldownTicks: 0,
    };
    this.states.set(match.id, state);
    return state;
  }

  private async tick(matchId: string): Promise<void> {
    const match = await this.db.getMatch(matchId);
    if (!match) return;

    const cycleBalls = await this.db.getBallsForCycle(matchId, match.currentCycle);
    const sb = computeScoreboard(match, cycleBalls);

    if (sb.status === 'completed') {
      const state = this.getOrRecoverState(match, cycleBalls);
      if (state.cooldownTicks < 2) {
        state.cooldownTicks += 1;
        return;
      }
      await this.resetMatch(matchId);
      return;
    }

    await this.deliverBall(matchId);
  }

  public async deliverBall(matchId: string, override?: SimulateInput): Promise<BallRecord> {
    const match = await this.db.getMatch(matchId);
    if (!match) {
      throw new Error(`Match '${matchId}' not found`);
    }

    const cycleBalls = await this.db.getBallsForCycle(matchId, match.currentCycle);
    const sb = computeScoreboard(match, cycleBalls);

    if (sb.status === 'completed') {
      await this.resetMatch(matchId);
      return this.deliverBall(matchId, override);
    }

    const state = this.getOrRecoverState(match, cycleBalls);
    const inn1Done = sb.inningsList[0]?.completed ?? false;

    if (inn1Done && state.innings === 1) {
      state.innings = 2;
      state.strikerIdx = 0;
      state.nonStrikerIdx = 1;
      state.nextBatterIdx = 2;
    }

    const currentInnings: 1 | 2 = state.innings;
    const battingTeam = currentInnings === 1 ? match.teamA : match.teamB;
    const bowlingTeam = currentInnings === 1 ? match.teamB : match.teamA;

    const batters = TEAM_ROSTERS[battingTeam]?.batters ?? TEAM_ROSTERS.India.batters;
    const bowlers = TEAM_ROSTERS[bowlingTeam]?.bowlers ?? TEAM_ROSTERS.Australia.bowlers;

    const innBallsBefore = cycleBalls.filter((b) => b.innings === currentInnings);
    const legalBallsBefore = innBallsBefore.filter((b) => b.legal).length;
    const overIndex = Math.floor(legalBallsBefore / 6);
    const bowler = bowlers[overIndex % bowlers.length];

    const batter = batters[state.strikerIdx] ?? batters[0];
    const nonStriker = batters[state.nonStrikerIdx] ?? batters[1];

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

    if (outcome.wicket) {
      if (state.nextBatterIdx < batters.length) {
        state.strikerIdx = state.nextBatterIdx;
        state.nextBatterIdx += 1;
      }
    } else if (outcome.runsOffBat % 2 === 1) {
      const tmp = state.strikerIdx;
      state.strikerIdx = state.nonStrikerIdx;
      state.nonStrikerIdx = tmp;
    }

    const overJustFinished = legal && nextLegalBalls % 6 === 0;
    if (overJustFinished) {
      const tmp = state.strikerIdx;
      state.strikerIdx = state.nonStrikerIdx;
      state.nonStrikerIdx = tmp;
    }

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
      setImmediate(() => {
        void this.ai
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
          .catch(() => {
            // Never crash live feed on commentary error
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
      setImmediate(() => {
        void this.ai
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
          })
          .catch(() => {
            // non-blocking
          });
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
