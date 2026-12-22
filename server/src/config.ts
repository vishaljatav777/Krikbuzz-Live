import dotenv from 'dotenv';
import path from 'node:path';

// Load root .env when running inside server/ workspace, then local .env if present
dotenv.config({ path: path.resolve(process.cwd(), '..', '.env') });
dotenv.config();

export interface AppConfig {
  port: number;
  nodeEnv: string;
  jwtSecret: string;
  mongodbUri: string;
  mongodbDbName: string;
  corsOrigin: string;
  adminEmail: string;
  adminPassword: string;
  adminName: string;
  simulatorEnabled: boolean;
  simulatorIntervalMs: number;
  simulatorOversPerInnings: number;
  cricApiKey: string;
  liveFeedIntervalMs: number;
  redisUrl: string;
  geminiApiKey: string;
  geminiModel: string;
  groqApiKey: string;
  groqModel: string;
  openRouterApiKey: string;
  openRouterModel: string;
  aiTimeoutMs: number;
  clientDistPath: string;
  instanceId: string;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const defaultClientDist = path.resolve(process.cwd(), '..', 'client', 'dist');
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const rawJwtSecret = (process.env.JWT_SECRET ?? '').trim();
  const mongodbUri = (overrides.mongodbUri ?? process.env.MONGODB_URI ?? '').trim();

  if (nodeEnv === 'production' && !rawJwtSecret && !overrides.jwtSecret) {
    console.warn(
      '[Config] WARNING: JWT_SECRET is not set in production. Set a strong random secret via environment variable.',
    );
  }

  return {
    port: Number(process.env.PORT ?? 3000),
    nodeEnv,
    jwtSecret: rawJwtSecret || 'krikbuzz-local-dev-only-jwt-secret',
    mongodbUri,
    mongodbDbName: (process.env.MONGODB_DB_NAME ?? 'krikbuzz_live').trim(),
    corsOrigin: process.env.CORS_ORIGIN ?? '*',
    adminEmail: process.env.ADMIN_EMAIL ?? 'admin@krikbuzz.live',
    adminPassword: process.env.ADMIN_PASSWORD ?? 'Admin@1234',
    adminName: process.env.ADMIN_NAME ?? 'Match Admin',
    simulatorEnabled: (process.env.SIMULATOR_ENABLED ?? 'true').toLowerCase() !== 'false',
    simulatorIntervalMs: Math.max(500, Number(process.env.SIMULATOR_INTERVAL_MS ?? 2500)),
    simulatorOversPerInnings: Math.max(1, Number(process.env.SIMULATOR_OVERS_PER_INNINGS ?? 5)),
    cricApiKey: (process.env.CRICAPI_KEY ?? '').trim(),
    liveFeedIntervalMs: Math.max(15_000, Number(process.env.LIVE_FEED_INTERVAL_MS ?? 60_000)),
    redisUrl: (process.env.REDIS_URL ?? '').trim(),
    geminiApiKey: (process.env.GEMINI_API_KEY ?? '').trim(),
    geminiModel: process.env.GEMINI_MODEL ?? 'gemini-2.0-flash',
    groqApiKey: (process.env.GROQ_API_KEY ?? '').trim(),
    groqModel: process.env.GROQ_MODEL ?? 'llama-3.1-8b-instant',
    openRouterApiKey: (process.env.OPENROUTER_API_KEY ?? '').trim(),
    openRouterModel: process.env.OPENROUTER_MODEL ?? 'meta-llama/llama-3.1-8b-instruct:free',
    aiTimeoutMs: Math.max(1500, Number(process.env.AI_TIMEOUT_MS ?? 6000)),
    clientDistPath: defaultClientDist,
    instanceId: process.env.INSTANCE_ID ?? `kb-${process.pid}-${Math.random().toString(36).slice(2, 6)}`,
    ...overrides,
  };
}
