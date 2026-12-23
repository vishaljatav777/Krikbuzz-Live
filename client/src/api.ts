import type {
  AskResult,
  Ball,
  ChatMessage,
  HealthInfo,
  InningsSummary,
  LeaderboardEntry,
  MatchInfo,
  OverResult,
  Prediction,
  PredictionBucket,
  Scoreboard,
  User,
} from './types';

const TOKEN_KEY = 'krikbuzz_auth_token';
const USER_KEY = 'krikbuzz_auth_user';
const CACHE_PREFIX = 'krikbuzz_scorecard_cache_';

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
    public readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getStoredUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

export function storeAuth(token: string, user: User): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuth(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function saveCachedScorecard(matchId: string, data: { match: MatchInfo; scoreboard: Scoreboard; inningsSummaries: InningsSummary[] }): void {
  try {
    localStorage.setItem(`${CACHE_PREFIX}${matchId}`, JSON.stringify({ ...data, cachedAt: new Date().toISOString() }));
  } catch {
    // ignore quota errors
  }
}

export function loadCachedScorecard(matchId: string): { match: MatchInfo; scoreboard: Scoreboard; inningsSummaries: InningsSummary[]; cachedAt: string } | null {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${matchId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string>) ?? {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, { ...init, headers });
  let body: Record<string, unknown> = {};
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  if (!res.ok) {
    throw new ApiError(
      typeof body.error === 'string' ? body.error : `Request failed (${res.status})`,
      res.status,
      typeof body.code === 'string' ? body.code : undefined,
      typeof body.retryAfterMs === 'number' ? body.retryAfterMs : undefined,
    );
  }
  return body as T;
}

export const api = {
  health: () => request<HealthInfo>('/api/health'),

  signup: (payload: { email: string; password: string; name: string }) =>
    request<{ token: string; user: User }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    request<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  me: () => request<{ user: User }>('/api/auth/me'),

  getMatches: () =>
    request<{ matches: Array<MatchInfo & { scoreboard: Scoreboard }> }>('/api/matches'),

  getMatch: (matchId: string) =>
    request<{ match: MatchInfo; scoreboard: Scoreboard; inningsSummaries: InningsSummary[] }>(
      `/api/matches/${encodeURIComponent(matchId)}`,
    ),

  getBalls: (matchId: string, since = 0) =>
    request<{ balls: Ball[]; lastSeq: number }>(
      `/api/matches/${encodeURIComponent(matchId)}/balls?since=${since}`,
    ),

  submitPrediction: (matchId: string, payload: { innings: number; over: number; bucket: PredictionBucket }) =>
    request<{ prediction: Prediction }>(`/api/matches/${encodeURIComponent(matchId)}/predictions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getMyPredictions: (matchId: string) =>
    request<{ predictions: Prediction[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/predictions/me`,
    ),

  getLeaderboard: (matchId: string) =>
    request<{ leaderboard: LeaderboardEntry[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/leaderboard`,
    ),

  getOverResults: (matchId: string) =>
    request<{ overs: OverResult[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/overs`,
    ),

  getChat: (matchId: string) =>
    request<{ messages: ChatMessage[] }>(`/api/matches/${encodeURIComponent(matchId)}/chat?limit=60`),

  sendChat: (matchId: string, text: string) =>
    request<{ message: ChatMessage; remainingInWindow: number }>(
      `/api/matches/${encodeURIComponent(matchId)}/chat`,
      {
        method: 'POST',
        body: JSON.stringify({ text }),
      },
    ),

  askMatch: (matchId: string, question: string) =>
    request<AskResult>(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),

  simulate: (
    matchId: string,
    payload: {
      action?: 'step' | 'start' | 'stop' | 'reset';
      runs?: number;
      extraType?: 'none' | 'wide' | 'no_ball' | 'bye' | 'leg_bye';
      wicket?: boolean;
      wicketType?: 'none' | 'bowled' | 'caught' | 'lbw' | 'run_out' | 'stumped';
    },
  ) =>
    request<{ ball?: Ball; scoreboard?: Scoreboard; simulatorRunning?: boolean; status?: string; cycle?: number }>(
      `/api/matches/${encodeURIComponent(matchId)}/simulate`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  adminGetUsers: () => request<{ users: User[] }>('/api/admin/users'),

  adminGetPredictions: (matchId?: string) =>
    request<{
      predictions: Array<Prediction & { userName: string; userEmail: string }>;
    }>(`/api/admin/predictions${matchId ? `?matchId=${encodeURIComponent(matchId)}` : ''}`),

  adminGetChat: (matchId?: string) =>
    request<{ messages: ChatMessage[] }>(
      `/api/admin/chat${matchId ? `?matchId=${encodeURIComponent(matchId)}` : ''}`,
    ),

  adminDeleteChat: (id: number) =>
    request<{ deleted: boolean; id: number }>(`/api/admin/chat/${id}`, {
      method: 'DELETE',
    }),
};
