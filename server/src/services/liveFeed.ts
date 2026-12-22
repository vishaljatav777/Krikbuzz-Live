import type { LiveApiMatch } from '../types.js';

interface CricApiRawScore {
  r?: number;
  w?: number;
  o?: number;
  inning?: string;
}

interface CricApiRawMatch {
  id?: string;
  name?: string;
  matchType?: string;
  status?: string;
  venue?: string;
  date?: string;
  teams?: string[];
  teamInfo?: Array<{ name?: string; shortname?: string; img?: string }>;
  score?: CricApiRawScore[];
  matchStarted?: boolean;
  matchEnded?: boolean;
}

interface CricApiResponse {
  status?: string;
  reason?: string;
  data?: CricApiRawMatch[];
}

export interface LiveFeedState {
  configured: boolean;
  status: 'idle' | 'ok' | 'error' | 'disabled';
  error: string | null;
  lastSyncAt: string | null;
  matchCount: number;
}

export class LiveCricketFeedService {
  private matches: LiveApiMatch[] = [];
  private timer: NodeJS.Timeout | null = null;
  private status: LiveFeedState['status'];
  private error: string | null = null;
  private lastSyncAt: string | null = null;
  private polling = false;

  constructor(
    private readonly apiKey: string,
    private readonly intervalMs: number,
  ) {
    this.status = apiKey ? 'idle' : 'disabled';
    if (apiKey) {
      void this.refresh();
      this.timer = setInterval(() => {
        void this.refresh();
      }, this.intervalMs);
      this.timer.unref();
    }
  }

  public getState(): LiveFeedState {
    return {
      configured: Boolean(this.apiKey),
      status: this.status,
      error: this.error,
      lastSyncAt: this.lastSyncAt,
      matchCount: this.matches.length,
    };
  }

  public getMatches(): LiveApiMatch[] {
    return this.matches;
  }

  public async refresh(): Promise<{ matches: LiveApiMatch[]; state: LiveFeedState }> {
    if (!this.apiKey) {
      this.status = 'disabled';
      this.error = 'CRICAPI_KEY is not set in .env.';
      return { matches: [], state: this.getState() };
    }

    if (this.polling) {
      return { matches: this.matches, state: this.getState() };
    }

    this.polling = true;
    try {
      const url = `https://api.cricapi.com/v1/currentMatches?apikey=${encodeURIComponent(this.apiKey)}&offset=0`;
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      const json = (await res.json()) as CricApiResponse;

      if (!res.ok || json.status !== 'success') {
        this.status = 'error';
        this.error = json.reason ?? `CricAPI returned status '${json.status ?? res.status}'`;
        console.error(`[LiveFeed] CricAPI error: ${this.error}`);
        return { matches: this.matches, state: this.getState() };
      }

      const now = new Date().toISOString();
      const raw = Array.isArray(json.data) ? json.data : [];
      this.matches = raw
        .filter((m): m is CricApiRawMatch & { id: string; name: string } =>
          Boolean(m.id && m.name),
        )
        .map((m) => ({
          id: m.id,
          name: m.name,
          matchType: (m.matchType ?? 'match').toUpperCase(),
          status: m.status ?? 'Status unavailable',
          venue: m.venue ?? 'Venue TBA',
          date: m.date ?? '',
          teams: Array.isArray(m.teams) ? m.teams : [],
          teamInfo: Array.isArray(m.teamInfo)
            ? m.teamInfo.map((t) => ({
                name: t.name ?? '',
                shortname: t.shortname,
                img: t.img,
              }))
            : [],
          score: Array.isArray(m.score)
            ? m.score.map((s) => ({
                inning: s.inning ?? 'Innings',
                runs: Number(s.r ?? 0),
                wickets: Number(s.w ?? 0),
                overs: Number(s.o ?? 0),
              }))
            : [],
          matchStarted: Boolean(m.matchStarted),
          matchEnded: Boolean(m.matchEnded),
          source: 'cricapi',
          updatedAt: now,
        }));

      this.status = 'ok';
      this.error = null;
      this.lastSyncAt = now;
      console.log(`[LiveFeed] Synced ${this.matches.length} real matches from CricAPI.`);
      return { matches: this.matches, state: this.getState() };
    } catch (err) {
      this.status = 'error';
      this.error = err instanceof Error ? err.message : 'Failed to reach CricAPI.';
      console.error(`[LiveFeed] Network error: ${this.error}`);
      return { matches: this.matches, state: this.getState() };
    } finally {
      this.polling = false;
    }
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
