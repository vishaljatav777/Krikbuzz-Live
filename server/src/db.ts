import { MongoClient, type Collection, type Db } from 'mongodb';
import type {
  BallRecord,
  ChatMessageRecord,
  InningsSummaryRecord,
  LeaderboardEntry,
  MatchRecord,
  OverResultRecord,
  PredictionBucket,
  PredictionRecord,
  UserRecord,
  UserRole,
} from './types.js';
import { hashPassword } from './auth.js';

export interface DbOptions {
  mongodbUri: string;
  mongodbDbName: string;
  adminEmail: string;
  adminPassword: string;
  adminName: string;
  oversPerInnings: number;
}

interface CounterDoc {
  _id: string;
  value: number;
}

interface PushSubDoc {
  userId: string | null;
  endpoint: string;
  p256dh: string | null;
  auth: string | null;
  createdAt: string;
}

export function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 11000
  );
}

export class AppDatabase {
  private readonly client: MongoClient;
  public readonly db: Db;

  private readonly counters: Collection<CounterDoc>;
  private readonly users: Collection<UserRecord>;
  private readonly matches: Collection<MatchRecord>;
  private readonly balls: Collection<BallRecord>;
  private readonly predictions: Collection<PredictionRecord>;
  private readonly chatMessages: Collection<ChatMessageRecord>;
  private readonly inningsSummaries: Collection<InningsSummaryRecord>;
  private readonly overResults: Collection<OverResultRecord>;
  private readonly pushSubscriptions: Collection<PushSubDoc>;

  private constructor(client: MongoClient, dbName: string) {
    this.client = client;
    this.db = client.db(dbName);
    this.counters = this.db.collection<CounterDoc>('counters');
    this.users = this.db.collection<UserRecord>('users');
    this.matches = this.db.collection<MatchRecord>('matches');
    this.balls = this.db.collection<BallRecord>('balls');
    this.predictions = this.db.collection<PredictionRecord>('predictions');
    this.chatMessages = this.db.collection<ChatMessageRecord>('chat_messages');
    this.inningsSummaries = this.db.collection<InningsSummaryRecord>('innings_summaries');
    this.overResults = this.db.collection<OverResultRecord>('over_results');
    this.pushSubscriptions = this.db.collection<PushSubDoc>('push_subscriptions');
  }

  public static async connect(options: DbOptions): Promise<AppDatabase> {
    if (!options.mongodbUri) {
      throw new Error(
        'MONGODB_URI is required. Set it in .env or environment variables (local MongoDB or MongoDB Atlas).',
      );
    }

    let client: MongoClient | null = null;
    let lastErr: unknown;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const candidate = new MongoClient(options.mongodbUri, {
        serverSelectionTimeoutMS: 8000,
      });
      try {
        await candidate.connect();
        client = candidate;
        break;
      } catch (err) {
        lastErr = err;
        await candidate.close().catch(() => undefined);
        if (attempt < 3) {
          console.warn(
            `[MongoDB] Connection attempt ${attempt} failed, retrying...`,
          );
          await new Promise((r) => setTimeout(r, 1200 * attempt));
        }
      }
    }
    if (!client) {
      throw lastErr instanceof Error
        ? lastErr
        : new Error('Failed to connect to MongoDB.');
    }

    const instance = new AppDatabase(client, options.mongodbDbName);
    await instance.initIndexes();
    await instance.seed(options);
    return instance;
  }

  private async initIndexes(): Promise<void> {
    await Promise.all([
      this.users.createIndex({ id: 1 }, { unique: true }),
      this.users.createIndex({ email: 1 }, { unique: true }),

      this.matches.createIndex({ id: 1 }, { unique: true }),

      this.balls.createIndex({ matchId: 1, seq: 1 }, { unique: true }),
      this.balls.createIndex({ matchId: 1, cycle: 1, seq: 1 }),

      this.predictions.createIndex(
        { matchId: 1, cycle: 1, userId: 1, innings: 1, over: 1 },
        { unique: true },
      ),
      this.predictions.createIndex({ matchId: 1, cycle: 1, innings: 1, over: 1, scored: 1 }),
      this.predictions.createIndex({ matchId: 1, userId: 1 }),

      this.chatMessages.createIndex({ matchId: 1, id: -1 }),

      this.inningsSummaries.createIndex(
        { matchId: 1, cycle: 1, innings: 1 },
        { unique: true },
      ),

      this.overResults.createIndex(
        { matchId: 1, cycle: 1, innings: 1, over: 1 },
        { unique: true },
      ),

      this.pushSubscriptions.createIndex({ endpoint: 1 }, { unique: true }),
    ]);
  }

  private async seed(options: DbOptions): Promise<void> {
    const now = new Date().toISOString();
    const adminEmail = options.adminEmail.toLowerCase();
    const existingAdmin = await this.getUserByEmail(adminEmail);
    if (!existingAdmin) {
      await this.createUser({
        id: 'user-admin-seed',
        email: adminEmail,
        name: options.adminName,
        passwordHash: hashPassword(options.adminPassword),
        role: 'admin',
      });
    }

    const indiaXI = [
      { name: 'Rohit Sharma', role: 'Opening Batter', isCaptain: true },
      { name: 'Virat Kohli', role: 'Top-Order Batter' },
      { name: 'Suryakumar Yadav', role: 'Middle-Order Batter' },
      { name: 'Rishabh Pant', role: 'Wicketkeeper', isWicketKeeper: true },
      { name: 'Hardik Pandya', role: 'All-Rounder' },
      { name: 'Ravindra Jadeja', role: 'All-Rounder' },
      { name: 'Axar Patel', role: 'All-Rounder' },
      { name: 'Kuldeep Yadav', role: 'Spin Bowler' },
      { name: 'Jasprit Bumrah', role: 'Fast Bowler' },
      { name: 'Arshdeep Singh', role: 'Fast Bowler' },
      { name: 'Mohammed Siraj', role: 'Fast Bowler' },
    ];
    const ausXI = [
      { name: 'Travis Head', role: 'Opening Batter' },
      { name: 'Mitchell Marsh', role: 'All-Rounder', isCaptain: true },
      { name: 'David Warner', role: 'Opening Batter' },
      { name: 'Glenn Maxwell', role: 'All-Rounder' },
      { name: 'Marcus Stoinis', role: 'All-Rounder' },
      { name: 'Tim David', role: 'Finisher' },
      { name: 'Matthew Wade', role: 'Wicketkeeper', isWicketKeeper: true },
      { name: 'Pat Cummins', role: 'Fast Bowler' },
      { name: 'Mitchell Starc', role: 'Fast Bowler' },
      { name: 'Adam Zampa', role: 'Spin Bowler' },
      { name: 'Josh Hazlewood', role: 'Fast Bowler' },
    ];
    const slXI = [
      { name: 'Pathum Nissanka', role: 'Opening Batter' },
      { name: 'Kusal Mendis', role: 'Wicketkeeper', isWicketKeeper: true },
      { name: 'Kusal Perera', role: 'Top-Order Batter' },
      { name: 'Charith Asalanka', role: 'Middle-Order Batter', isCaptain: true },
      { name: 'Kamindu Mendis', role: 'All-Rounder' },
      { name: 'Dasun Shanaka', role: 'All-Rounder' },
      { name: 'Wanindu Hasaranga', role: 'All-Rounder' },
      { name: 'Maheesh Theekshana', role: 'Spin Bowler' },
      { name: 'Matheesha Pathirana', role: 'Fast Bowler' },
      { name: 'Dushmantha Chameera', role: 'Fast Bowler' },
      { name: 'Dilshan Madushanka', role: 'Fast Bowler' },
    ];

    const ppOvers = Math.max(1, Math.min(options.oversPerInnings, Math.round(options.oversPerInnings * 0.3)));

    await this.matches.updateOne(
      { id: 'demo' },
      {
        $set: {
          oversPerInnings: options.oversPerInnings,
          format: `T${options.oversPerInnings}`,
          matchFormat: 'T20',
          maxInnings: 2,
          powerplayOvers: ppOvers,
          ballColor: 'white',
          toss: 'India won the toss and elected to bat first',
          playingXI: { teamA: indiaXI, teamB: ausXI },
        },
        $setOnInsert: {
          id: 'demo',
          title: 'India vs Australia',
          shortTitle: 'IND vs AUS',
          series: 'Krikbuzz Champions Series · T20 Demo',
          venue: 'Wankhede Stadium, Mumbai',
          teamA: 'India',
          teamAShort: 'IND',
          teamB: 'Australia',
          teamBShort: 'AUS',
          status: 'live',
          currentCycle: 1,
          createdAt: now,
        },
      },
      { upsert: true },
    );

    await this.matches.updateOne(
      { id: 'ind-sl-1st-t20i-2026' },
      {
        $set: {
          oversPerInnings: options.oversPerInnings,
          matchFormat: 'T20',
          maxInnings: 2,
          powerplayOvers: ppOvers,
          ballColor: 'white',
          toss: 'Sri Lanka won the toss and elected to bowl first',
          playingXI: { teamA: indiaXI, teamB: slXI },
        },
        $setOnInsert: {
          id: 'ind-sl-1st-t20i-2026',
          title: 'India vs Sri Lanka, 1st T20I',
          shortTitle: 'IND vs SL',
          series: 'Sri Lanka tour of India, 2026 · 1st T20I (Simulated)',
          venue: 'Eden Gardens, Kolkata',
          teamA: 'India',
          teamAShort: 'IND',
          teamB: 'Sri Lanka',
          teamBShort: 'SL',
          format: 'T20I',
          status: 'live',
          currentCycle: 1,
          createdAt: now,
        },
      },
      { upsert: true },
    );
  }

  private async nextCounter(key: string): Promise<number> {
    const doc = await this.counters.findOneAndUpdate(
      { _id: key },
      { $inc: { value: 1 } },
      { upsert: true, returnDocument: 'after' },
    );
    return Number(doc?.value ?? 1);
  }

  // ---- Users ----
  async createUser(input: {
    id: string;
    email: string;
    name: string;
    passwordHash: string;
    role: UserRole;
  }): Promise<UserRecord> {
    const record: UserRecord = {
      id: input.id,
      email: input.email.toLowerCase(),
      name: input.name,
      passwordHash: input.passwordHash,
      role: input.role,
      createdAt: new Date().toISOString(),
    };
    await this.users.insertOne({ ...record });
    return record;
  }

  async getUserByEmail(email: string): Promise<UserRecord | null> {
    const doc = await this.users.findOne(
      { email: email.toLowerCase() },
      { projection: { _id: 0 } },
    );
    return doc ?? null;
  }

  async getUserById(id: string): Promise<UserRecord | null> {
    const doc = await this.users.findOne({ id }, { projection: { _id: 0 } });
    return doc ?? null;
  }

  async listUsersPublic(limit = 100): Promise<Array<Omit<UserRecord, 'passwordHash'>>> {
    const docs = await this.users
      .find({}, { projection: { _id: 0, passwordHash: 0 } })
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray();
    return docs.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      createdAt: u.createdAt,
    }));
  }

  // ---- Matches ----
  async listMatches(): Promise<MatchRecord[]> {
    const docs = await this.matches.find({}, { projection: { _id: 0 } }).toArray();
    return docs.sort((a, b) => {
      if (a.id === 'demo') return -1;
      if (b.id === 'demo') return 1;
      return a.createdAt.localeCompare(b.createdAt);
    });
  }

  async getMatch(id: string): Promise<MatchRecord | null> {
    const doc = await this.matches.findOne({ id }, { projection: { _id: 0 } });
    return doc ?? null;
  }

  async incrementMatchCycle(matchId: string): Promise<number> {
    const updated = await this.matches.findOneAndUpdate(
      { id: matchId },
      { $inc: { currentCycle: 1 }, $set: { status: 'live' } },
      { returnDocument: 'after', projection: { _id: 0 } },
    );
    return updated?.currentCycle ?? 1;
  }

  async updateMatchFixture(
    matchId: string,
    fixture: Pick<
      MatchRecord,
      | 'title'
      | 'shortTitle'
      | 'series'
      | 'venue'
      | 'teamA'
      | 'teamAShort'
      | 'teamB'
      | 'teamBShort'
      | 'toss'
      | 'playingXI'
    >,
  ): Promise<MatchRecord | null> {
    const updated = await this.matches.findOneAndUpdate(
      { id: matchId },
      { $set: { ...fixture, status: 'live' } },
      { returnDocument: 'after', projection: { _id: 0 } },
    );
    return updated ?? null;
  }

  // ---- Balls ----
  async getMaxSeq(matchId: string): Promise<number> {
    const doc = await this.balls
      .find({ matchId }, { projection: { _id: 0, seq: 1 } })
      .sort({ seq: -1 })
      .limit(1)
      .next();
    return Number(doc?.seq ?? 0);
  }

  async nextBallSeq(matchId: string): Promise<number> {
    const existingMax = await this.getMaxSeq(matchId);
    const key = `ball_seq:${matchId}`;
    // Ensure counter is never behind existing documents
    await this.counters.updateOne(
      { _id: key },
      { $max: { value: existingMax } },
      { upsert: true },
    );
    return this.nextCounter(key);
  }

  async insertBall(ball: Omit<BallRecord, 'id'>): Promise<BallRecord> {
    const id = await this.nextCounter('ball_id');
    const record: BallRecord = { ...ball, id };
    await this.balls.insertOne({ ...record });
    return record;
  }

  async updateBallCommentary(
    matchId: string,
    seq: number,
    commentary: string,
    source: string,
  ): Promise<void> {
    await this.balls.updateOne(
      { matchId, seq },
      { $set: { commentary, commentarySource: source } },
    );
  }

  async getBallsSince(matchId: string, sinceSeq: number, limit = 500): Promise<BallRecord[]> {
    return this.balls
      .find({ matchId, seq: { $gt: sinceSeq } }, { projection: { _id: 0 } })
      .sort({ seq: 1 })
      .limit(limit)
      .toArray();
  }

  async getBallsForCycle(matchId: string, cycle: number): Promise<BallRecord[]> {
    return this.balls
      .find({ matchId, cycle }, { projection: { _id: 0 } })
      .sort({ seq: 1 })
      .toArray();
  }

  // ---- Predictions ----
  async createPrediction(input: {
    matchId: string;
    cycle: number;
    userId: string;
    innings: 1 | 2;
    over: number;
    bucket: PredictionBucket;
  }): Promise<PredictionRecord> {
    const id = await this.nextCounter('prediction_id');
    const record: PredictionRecord = {
      id,
      matchId: input.matchId,
      cycle: input.cycle,
      userId: input.userId,
      innings: input.innings,
      over: input.over,
      bucket: input.bucket,
      actualRuns: null,
      actualBucket: null,
      points: null,
      scored: false,
      createdAt: new Date().toISOString(),
    };
    await this.predictions.insertOne({ ...record });
    return record;
  }

  async getUnscoredPredictionsForOver(
    matchId: string,
    cycle: number,
    innings: number,
    over: number,
  ): Promise<PredictionRecord[]> {
    return this.predictions
      .find({ matchId, cycle, innings: innings as 1 | 2, over, scored: false }, { projection: { _id: 0 } })
      .toArray();
  }

  async scorePredictionRecord(
    id: number,
    actualRuns: number,
    actualBucket: PredictionBucket,
    points: number,
  ): Promise<void> {
    await this.predictions.updateOne(
      { id },
      { $set: { actualRuns, actualBucket, points, scored: true } },
    );
  }

  async getUserPredictions(matchId: string, userId: string): Promise<PredictionRecord[]> {
    return this.predictions
      .find({ matchId, userId }, { projection: { _id: 0 } })
      .sort({ id: -1 })
      .limit(50)
      .toArray();
  }

  async listRecentPredictions(
    matchId?: string,
    limit = 100,
  ): Promise<Array<PredictionRecord & { userName: string; userEmail: string }>> {
    const filter = matchId ? { matchId } : {};
    const preds = await this.predictions
      .find(filter, { projection: { _id: 0 } })
      .sort({ id: -1 })
      .limit(limit)
      .toArray();
    if (preds.length === 0) return [];
    const userIds = Array.from(new Set(preds.map((p) => p.userId)));
    const users = await this.users
      .find({ id: { $in: userIds } }, { projection: { _id: 0, id: 1, name: 1, email: 1 } })
      .toArray();
    const userMap = new Map(users.map((u) => [u.id, u]));
    return preds.map((p) => ({
      ...p,
      userName: userMap.get(p.userId)?.name ?? 'Unknown',
      userEmail: userMap.get(p.userId)?.email ?? '',
    }));
  }

  async getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
    const rows = await this.predictions
      .aggregate<{
        userId: string;
        name: string;
        points: number;
        exactHits: number;
        closeHits: number;
        totalPredictions: number;
      }>([
        { $match: { matchId } },
        {
          $group: {
            _id: '$userId',
            points: {
              $sum: { $cond: [{ $eq: ['$scored', true] }, { $ifNull: ['$points', 0] }, 0] },
            },
            exactHits: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ['$scored', true] }, { $eq: ['$points', 10] }] },
                  1,
                  0,
                ],
              },
            },
            closeHits: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ['$scored', true] }, { $eq: ['$points', 3] }] },
                  1,
                  0,
                ],
              },
            },
            totalPredictions: { $sum: 1 },
          },
        },
        {
          $lookup: {
            from: 'users',
            localField: '_id',
            foreignField: 'id',
            as: 'user',
          },
        },
        { $unwind: '$user' },
        {
          $project: {
            _id: 0,
            userId: '$_id',
            name: '$user.name',
            points: 1,
            exactHits: 1,
            closeHits: 1,
            totalPredictions: 1,
          },
        },
        { $sort: { points: -1, exactHits: -1, closeHits: -1, name: 1 } },
      ])
      .toArray();

    return rows.map((r, idx) => ({
      rank: idx + 1,
      userId: r.userId,
      name: r.name,
      points: r.points,
      exactHits: r.exactHits,
      closeHits: r.closeHits,
      totalPredictions: r.totalPredictions,
    }));
  }

  // ---- Chat ----
  async insertChatMessage(input: {
    matchId: string;
    userId: string;
    userName: string;
    userRole: UserRole;
    text: string;
  }): Promise<ChatMessageRecord> {
    const id = await this.nextCounter('chat_id');
    const record: ChatMessageRecord = {
      id,
      matchId: input.matchId,
      userId: input.userId,
      userName: input.userName,
      userRole: input.userRole,
      text: input.text,
      createdAt: new Date().toISOString(),
    };
    await this.chatMessages.insertOne({ ...record });
    return record;
  }

  async getRecentChatMessages(matchId: string, limit = 50): Promise<ChatMessageRecord[]> {
    const docs = await this.chatMessages
      .find({ matchId }, { projection: { _id: 0 } })
      .sort({ id: -1 })
      .limit(limit)
      .toArray();
    return docs.reverse();
  }

  async listAllRecentChat(matchId?: string, limit = 100): Promise<ChatMessageRecord[]> {
    const filter = matchId ? { matchId } : {};
    return this.chatMessages
      .find(filter, { projection: { _id: 0 } })
      .sort({ id: -1 })
      .limit(limit)
      .toArray();
  }

  async deleteChatMessage(id: number): Promise<ChatMessageRecord | null> {
    const doc = await this.chatMessages.findOneAndDelete(
      { id },
      { projection: { _id: 0 } },
    );
    return doc ?? null;
  }

  // ---- Innings Summaries (G2) ----
  async saveInningsSummary(
    input: Omit<InningsSummaryRecord, 'id' | 'createdAt'>,
  ): Promise<InningsSummaryRecord> {
    const existing = await this.inningsSummaries.findOne(
      { matchId: input.matchId, cycle: input.cycle, innings: input.innings },
      { projection: { _id: 0 } },
    );
    const id = existing?.id ?? (await this.nextCounter('summary_id'));
    const now = new Date().toISOString();

    await this.inningsSummaries.updateOne(
      { matchId: input.matchId, cycle: input.cycle, innings: input.innings },
      {
        $set: {
          battingTeam: input.battingTeam,
          runs: input.runs,
          wickets: input.wickets,
          overs: input.overs,
          summary: input.summary,
          highlights: input.highlights,
          source: input.source,
        },
        $setOnInsert: {
          id,
          matchId: input.matchId,
          cycle: input.cycle,
          innings: input.innings,
          createdAt: now,
        },
      },
      { upsert: true },
    );

    const saved = await this.inningsSummaries.findOne(
      { matchId: input.matchId, cycle: input.cycle, innings: input.innings },
      { projection: { _id: 0 } },
    );
    return saved!;
  }

  async getInningsSummariesForCycle(
    matchId: string,
    cycle: number,
  ): Promise<InningsSummaryRecord[]> {
    return this.inningsSummaries
      .find({ matchId, cycle }, { projection: { _id: 0 } })
      .sort({ innings: 1 })
      .toArray();
  }

  // ---- Over Results (idempotent over scoring) ----
  async recordOverResult(input: {
    matchId: string;
    cycle: number;
    innings: 1 | 2;
    over: number;
    actualRuns: number;
    winningBucket: PredictionBucket;
  }): Promise<{ created: boolean; result: OverResultRecord }> {
    const now = new Date().toISOString();
    const res = await this.overResults.updateOne(
      {
        matchId: input.matchId,
        cycle: input.cycle,
        innings: input.innings,
        over: input.over,
      },
      {
        $setOnInsert: {
          matchId: input.matchId,
          cycle: input.cycle,
          innings: input.innings,
          over: input.over,
          actualRuns: input.actualRuns,
          winningBucket: input.winningBucket,
          processed: true,
          processedAt: now,
        },
      },
      { upsert: true },
    );

    const saved = await this.overResults.findOne(
      {
        matchId: input.matchId,
        cycle: input.cycle,
        innings: input.innings,
        over: input.over,
      },
      { projection: { _id: 0 } },
    );
    return { created: res.upsertedCount > 0, result: saved! };
  }

  async getOverResults(matchId: string, limit = 50): Promise<OverResultRecord[]> {
    return this.overResults
      .find({ matchId }, { projection: { _id: 0 } })
      .sort({ cycle: -1, innings: -1, over: -1 })
      .limit(limit)
      .toArray();
  }

  // ---- Push Subscriptions (Bonus) ----
  async savePushSubscription(input: {
    userId: string | null;
    endpoint: string;
    p256dh?: string;
    auth?: string;
  }): Promise<void> {
    const now = new Date().toISOString();
    await this.pushSubscriptions.updateOne(
      { endpoint: input.endpoint },
      {
        $set: {
          userId: input.userId,
          p256dh: input.p256dh ?? null,
          auth: input.auth ?? null,
        },
        $setOnInsert: {
          endpoint: input.endpoint,
          createdAt: now,
        },
      },
      { upsert: true },
    );
  }

  async close(): Promise<void> {
    await this.client.close();
  }
}
