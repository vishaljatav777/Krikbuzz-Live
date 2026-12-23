import { useCallback, useEffect, useRef, useState } from 'react';
import type { Ball, ChatMessage, InningsSummary, LeaderboardEntry, MatchInfo, Scoreboard } from '../types';

export type WsStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

interface UseMatchSocketOptions {
  matchId: string;
  initialLastSeq: number;
  enabled?: boolean;
  onBall: (ball: Ball, scoreboard: Scoreboard) => void;
  onCommentary: (seq: number, commentary: string, source: string) => void;
  onChat: (message: ChatMessage) => void;
  onChatDeleted?: (messageId: number) => void;
  onLeaderboard: (leaderboard: LeaderboardEntry[], info: { innings: number; over: number; actualRuns: number; actualBucket: string }) => void;
  onInningsSummary: (summary: InningsSummary) => void;
  onSnapshot: (scoreboard: Scoreboard, inningsSummaries: InningsSummary[], replayedCount: number, match: MatchInfo, recentBalls: Ball[]) => void;
  onMatchReset: (scoreboard: Scoreboard, cycle: number, nextMatch?: MatchInfo) => void;
}

export function useMatchSocket(opts: UseMatchSocketOptions) {
  const [status, setStatus] = useState<WsStatus>('connecting');
  const [lastReplayCount, setLastReplayCount] = useState<number>(0);
  const clearReplayBadge = useCallback(() => setLastReplayCount(0), []);
  const lastSeqRef = useRef<number>(opts.initialLastSeq);
  const prevMatchIdRef = useRef<string>(opts.matchId);
  const callbacksRef = useRef(opts);
  callbacksRef.current = opts;

  useEffect(() => {
    if (prevMatchIdRef.current !== opts.matchId) {
      prevMatchIdRef.current = opts.matchId;
      lastSeqRef.current = opts.initialLastSeq;
    } else if (opts.initialLastSeq > lastSeqRef.current) {
      lastSeqRef.current = opts.initialLastSeq;
    }
  }, [opts.matchId, opts.initialLastSeq]);

  useEffect(() => {
    if (opts.enabled === false) return;
    let disposed = false;
    let socket: WebSocket | null = null;
    let retryTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (disposed) return;
      if (socket && socket.readyState < WebSocket.CLOSING) return;
      if (!navigator.onLine) {
        setStatus('offline');
        return;
      }

      setStatus(attempt === 0 ? 'connecting' : 'reconnecting');
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const since = lastSeqRef.current;
      const sinceParam = since >= 0 ? `&since=${since}` : '';
      const wsUrl = `${protocol}//${window.location.host}/ws?matchId=${encodeURIComponent(
        opts.matchId,
      )}${sinceParam}`;

      const connection = new WebSocket(wsUrl);
      socket = connection;
      let currentCycle: number | null = null;

      connection.onmessage = (event) => {
        if (disposed || connection !== socket) return;
        try {
          const msg = JSON.parse(event.data as string);
          switch (msg.type) {
            case 'ball': {
              // The snapshot contains the replayed history. Only live balls should trigger alerts.
              if (currentCycle === null || msg.ball.cycle < currentCycle ||
                  typeof msg.seq !== 'number' || msg.seq <= lastSeqRef.current) break;
              if (msg.ball.cycle > currentCycle) {
                // A missed reset requires a new snapshot with the correct teams.
                connection.close();
                break;
              }
              lastSeqRef.current = msg.seq;
              callbacksRef.current.onBall(msg.ball, msg.scoreboard);
              break;
            }
            case 'commentary': {
              callbacksRef.current.onCommentary(msg.seq, msg.commentary, msg.source);
              break;
            }
            case 'chat': {
              callbacksRef.current.onChat(msg.message);
              break;
            }
            case 'chat_deleted': {
              if (typeof msg.messageId === 'number') {
                callbacksRef.current.onChatDeleted?.(msg.messageId);
              }
              break;
            }
            case 'leaderboard': {
              callbacksRef.current.onLeaderboard(msg.leaderboard, {
                innings: msg.innings,
                over: msg.over,
                actualRuns: msg.actualRuns,
                actualBucket: msg.actualBucket,
              });
              break;
            }
            case 'innings_summary': {
              if (msg.inningsSummary.cycle === currentCycle) {
                callbacksRef.current.onInningsSummary(msg.inningsSummary);
              }
              break;
            }
            case 'snapshot': {
              currentCycle = msg.scoreboard.cycle;
              lastSeqRef.current = msg.lastSeq;
              attempt = 0;
              setStatus('live');
              setLastReplayCount(msg.replayedCount ?? 0);
              callbacksRef.current.onSnapshot(
                msg.scoreboard,
                msg.inningsSummaries ?? [],
                msg.replayedCount ?? 0,
                msg.match,
                msg.recentBalls ?? [],
              );
              break;
            }
            case 'match_reset': {
              if (currentCycle !== null && msg.cycle <= currentCycle) break;
              currentCycle = msg.cycle;
              callbacksRef.current.onMatchReset(msg.scoreboard, msg.cycle, msg.match);
              break;
            }
            default:
              break;
          }
        } catch {
          // ignore malformed frames
        }
      };

      connection.onclose = () => {
        if (disposed || connection !== socket) return;
        if (!navigator.onLine) {
          setStatus('offline');
          return;
        }
        setStatus('reconnecting');
        attempt += 1;
        const delay = Math.min(8000, 600 * Math.pow(1.6, attempt));
        retryTimer = window.setTimeout(connect, delay);
      };

      connection.onerror = () => connection.close();
    };

    const handleOnline = () => {
      if (disposed) return;
      attempt = 1;
      if (retryTimer) window.clearTimeout(retryTimer);
      connect();
    };
    const handleOffline = () => {
      if (disposed) return;
      setStatus('offline');
      socket?.close();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connect();

    return () => {
      disposed = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (retryTimer) window.clearTimeout(retryTimer);
      socket?.close();
    };
  }, [opts.matchId, opts.enabled]);

  return { status, lastReplayCount, clearReplayBadge };
}
