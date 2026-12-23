export type UserRole = 'fan' | 'admin';

export interface UserPublic {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt: string;
}

export interface UserRecord extends UserPublic {
  passwordHash: string;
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

export interface MatchRecord {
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
  createdAt: string;
}

export interface BallRecord {
  id: number;
  matchId: string;
  seq: number;
  cycle: number;
  innings: 1 | 2;
  over: number; // 1-based over number
  ballInOver: number; // 1..6 display position
  ballLabel: string; // e.g. "0.1", "1.4", "1.4 wd"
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
  scoreSummary: string; // e.g. "42/2 (3.4)"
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

export interface FallOfWicket {
  wicketNumber: number;
  runs: number;
  overs: string;
  batter: string;
  dismissal: string;
  bowler: string;
  seq: number;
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

export interface InningsScoreboard {
  innings: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: {
    total: number;
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
  };
  batters: BatterStats[];
  bowlers: BowlerStats[];
  fallOfWickets: FallOfWicket[];
  powerplay?: {
    overs: number;
    runs: number;
    wickets: number;
    active: boolean;
  };
  completed: boolean;
}

export interface Scoreboard {
  matchId: string;
  cycle: number;
  status: 'live' | 'completed';
  currentInnings: 1 | 2;
  currentOver: number; // 1-based over currently in progress (or next if not started)
  openPredictionInnings: 1 | 2 | null;
  openPredictionOver: number | null; // Next unlocked over accepting predictions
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
  partnership: {
    runs: number;
    balls: number;
    batter1: string;
    batter2: string;
  };
  lastBall: BallRecord | null;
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

export interface PredictionRecord {
  id: number;
  matchId: string;
  cycle: number;
  userId: string;
  userName?: string;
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

export interface OverResultRecord {
  matchId: string;
  cycle: number;
  innings: 1 | 2;
  over: number;
  actualRuns: number;
  winningBucket: PredictionBucket;
  processed: boolean;
  processedAt: string;
}

export interface ChatMessageRecord {
  id: number;
  matchId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  text: string;
  createdAt: string;
}

export interface InningsSummaryRecord {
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

export interface AskResponse {
  answer: string;
  grounded: boolean;
  refused: boolean;
  source: string;
  factsUsed: string[];
}

export interface BallWsMessage {
  type: 'ball';
  matchId: string;
  seq: number;
  ball: BallRecord;
  scoreboard: Scoreboard;
}

export interface CommentaryWsMessage {
  type: 'commentary';
  matchId: string;
  seq: number;
  commentary: string;
  source: string;
}

export interface ChatWsMessage {
  type: 'chat';
  matchId: string;
  message: ChatMessageRecord;
}

export interface ChatDeletedWsMessage {
  type: 'chat_deleted';
  matchId: string;
  messageId: number;
}

export interface LeaderboardWsMessage {
  type: 'leaderboard';
  matchId: string;
  innings: number;
  over: number;
  actualRuns: number;
  actualBucket: PredictionBucket;
  leaderboard: LeaderboardEntry[];
}

export interface InningsSummaryWsMessage {
  type: 'innings_summary';
  matchId: string;
  inningsSummary: InningsSummaryRecord;
}

export interface MatchResetWsMessage {
  type: 'match_reset';
  matchId: string;
  cycle: number;
  match?: MatchRecord;
  scoreboard: Scoreboard;
}

export interface SnapshotWsMessage {
  type: 'snapshot';
  matchId: string;
  match: MatchRecord;
  recentBalls: BallRecord[];
  replayedCount: number;
  lastSeq: number;
  scoreboard: Scoreboard;
  inningsSummaries: InningsSummaryRecord[];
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

export interface PushSubscriptionRecord {
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string;
  matchIds: string[];
  createdAt: string;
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

export interface PushPayload {
  title: string;
  body: string;
  icon: string;
  badge: string;
  tag: string;
  data: {
    matchId: string;
    eventType: NotificationEventType;
    url: string;
    timestamp: number;
  };
}

export type WsEvent =
  | BallWsMessage
  | CommentaryWsMessage
  | ChatWsMessage
  | ChatDeletedWsMessage
  | LeaderboardWsMessage
  | InningsSummaryWsMessage
  | MatchResetWsMessage
  | SnapshotWsMessage;
