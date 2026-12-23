export type UserRole = 'fan' | 'admin';

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt?: string;
}

export type ExtraType = 'none' | 'wide' | 'no_ball' | 'bye' | 'leg_bye';
export type WicketType = 'none' | 'bowled' | 'caught' | 'lbw' | 'run_out' | 'stumped';
export type PredictionBucket = '0-5' | '6-10' | '11+';

export type MatchFormat = 'T10' | 'T20' | 'ODI' | 'TEST';
export type BallColor = 'white' | 'red' | 'pink';

export interface PlayerInfo {
  name: string;
  role: string;
  isCaptain?: boolean;
  isWicketKeeper?: boolean;
}

export interface MatchInfo {
  id: string;
  title: string;
  shortTitle: string;
  series: string;
  venue: string;
  teamA: string;
  teamAShort: string;
  teamB: string;
  teamBShort: string;
  format: string;
  matchFormat?: MatchFormat;
  oversPerInnings: number;
  maxInnings?: number;
  powerplayOvers?: number;
  ballColor?: BallColor;
  toss?: string;
  playingXI?: {
    teamA: PlayerInfo[];
    teamB: PlayerInfo[];
  };
  status: 'live' | 'upcoming' | 'completed';
  currentCycle: number;
}

export interface Ball {
  id?: number;
  matchId: string;
  seq: number;
  cycle: number;
  innings: 1 | 2;
  over: number;
  ballInOver: number;
  ballLabel: string;
  legal: boolean;
  battingTeam: string;
  bowlingTeam: string;
  batter: string;
  nonStriker: string;
  bowler: string;
  runsOffBat: number;
  extras: number;
  extraType: ExtraType;
  totalRuns: number;
  wicket: boolean;
  wicketType: WicketType;
  dismissedBatter: string | null;
  commentary: string | null;
  commentarySource: string | null;
  scoreSummary: string;
  createdAt: string;
}

export interface BatterStats {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  out: boolean;
  dismissal: string | null;
  onStrike: boolean;
}

export interface BowlerStats {
  name: string;
  legalBalls: number;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  economy: number;
  wides: number;
  noBalls: number;
  dots: number;
  active: boolean;
}

export interface InningsScoreboard {
  innings: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: { total: number; wides: number; noBalls: number; byes: number; legByes: number };
  batters: BatterStats[];
  bowlers: BowlerStats[];
  fallOfWickets: Array<{
    wicketNumber: number;
    runs: number;
    overs: string;
    batter: string;
    dismissal: string;
    bowler: string;
    seq: number;
  }>;
  powerplay?: {
    overs: number;
    runs: number;
    wickets: number;
    active: boolean;
  };
  completed: boolean;
}

export interface OverSummary {
  innings: 1 | 2;
  over: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  completed: boolean;
  bucket: PredictionBucket;
  balls: string[];
}

export interface Scoreboard {
  matchId: string;
  cycle: number;
  status: 'live' | 'completed';
  currentInnings: 1 | 2;
  currentOver: number;
  openPredictionInnings: 1 | 2 | null;
  openPredictionOver: number | null;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  target: number | null;
  runsNeeded: number | null;
  ballsRemaining: number | null;
  requiredRunRate: number | null;
  partnership: { runs: number; balls: number; batter1: string; batter2: string };
  lastBall: Ball | null;
  lastSixBalls: Array<{
    seq: number;
    label: string;
    display: string;
    runs: number;
    wicket: boolean;
    boundary: boolean;
    extra: boolean;
  }>;
  recentOvers: OverSummary[];
  inningsList: InningsScoreboard[];
  statusText: string;
  resultText: string | null;
  lastSeq: number;
  oversPerInnings: number;
}

export interface Prediction {
  id: number;
  matchId: string;
  cycle: number;
  userId: string;
  innings: 1 | 2;
  over: number;
  bucket: PredictionBucket;
  actualRuns: number | null;
  actualBucket: PredictionBucket | null;
  points: number | null;
  scored: boolean;
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exactHits: number;
  closeHits: number;
  totalPredictions: number;
}

export interface OverResult {
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  over: number;
  actualRuns: number;
  winningBucket: PredictionBucket;
  processed: boolean;
  processedAt: string;
}

export interface ChatMessage {
  id: number;
  matchId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  text: string;
  createdAt: string;
}

export interface InningsSummary {
  id: number;
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  battingTeam: string;
  runs: number;
  wickets: number;
  overs: string;
  summary: string;
  highlights: string[];
  source: string;
  createdAt: string;
}

export interface AskResult {
  answer: string;
  grounded: boolean;
  refused: boolean;
  source: string;
  factsUsed: string[];
}

export type NotificationEventType =
  | 'wicket'
  | 'six'
  | 'four'
  | 'match_start'
  | 'innings_break'
  | 'second_innings_start'
  | 'match_result'
  | 'test';

export interface NotificationPreferences {
  userId: string;
  wicket: boolean;
  six: boolean;
  four: boolean;
  matchStart: boolean;
  inningsBreak: boolean;
  matchResult: boolean;
  updatedAt: string;
}

export interface NotificationRecord {
  id: number;
  eventKey: string;
  matchId: string;
  eventType: NotificationEventType;
  title: string;
  body: string;
  url: string;
  deliveredCount: number;
  createdAt: string;
}

export interface HealthInfo {
  status: string;
  instanceId: string;
  busMode: 'redis' | 'memory';
  aiProvider: string;
  wsClients: number;
  simulatorRunning: boolean;
}
