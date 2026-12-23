import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

// Both server/src and server/dist are two levels below the project root.
const projectRoot = new URL('../../', import.meta.url);
dotenv.config({ path: fileURLToPath(new URL('.env', projectRoot)) });
dotenv.config({ path: fileURLToPath(new URL('server/.env', projectRoot)) });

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
  redisUrl: string;
  vapidPublicKey: string;
  vapidPrivateKey: string;
  vapidSubject: string;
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
  const defaultClientDist = fileURLToPath(new URL('client/dist', projectRoot));
  const nodeEnv = overrides.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const rawJwtSecret = (overrides.jwtSecret ?? process.env.JWT_SECRET ?? '').trim();
  const adminPassword = overrides.adminPassword ?? process.env.ADMIN_PASSWORD;
  const mongodbUri = (overrides.mongodbUri ?? process.env.MONGODB_URI ?? '').trim();

  if (nodeEnv === 'production' && !rawJwtSecret) {
    throw new Error('JWT_SECRET is required in production.');
  }
  if (nodeEnv === 'production' && !adminPassword?.trim()) {
    throw new Error('ADMIN_PASSWORD is required in production.');
  }

  return {
    port: Number(process.env.PORT ?? 3000),
    nodeEnv,
    mongodbUri,
    mongodbDbName: (process.env.MONGODB_DB_NAME ?? 'krikbuzz_live').trim(),
    corsOrigin: process.env.CORS_ORIGIN ?? '*',
    adminEmail: process.env.ADMIN_EMAIL ?? 'admin@krikbuzz.live',
    adminPassword: adminPassword || 'Admin@1234',
    adminName: process.env.ADMIN_NAME ?? 'Match Admin',
    simulatorEnabled: (process.env.SIMULATOR_ENABLED ?? 'true').toLowerCase() !== 'false',
    simulatorIntervalMs: Math.max(500, Number(process.env.SIMULATOR_INTERVAL_MS ?? 2500)),
    simulatorOversPerInnings: Math.max(1, Number(process.env.SIMULATOR_OVERS_PER_INNINGS ?? 20)),
    redisUrl: (process.env.REDIS_URL ?? '').trim(),
    vapidPublicKey: (process.env.VAPID_PUBLIC_KEY ?? '').trim(),
    vapidPrivateKey: (process.env.VAPID_PRIVATE_KEY ?? '').trim(),
    vapidSubject: (process.env.VAPID_SUBJECT ?? 'mailto:admin@krikbuzz.live').trim(),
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
    jwtSecret: rawJwtSecret || 'krikbuzz-local-dev-only-jwt-secret',
  };
}
