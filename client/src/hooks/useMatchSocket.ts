import { useEffect, useRef, useState } from 'react';
import type { Ball, ChatMessage, InningsSummary, LeaderboardEntry, MatchInfo, Scoreboard } from '../types';

export type WsStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

interface UseMatchSocketOptions {
  matchId: string;
  initialLastSeq: number;
  onBall: (ball: Ball, scoreboard: Scoreboard) => void;
  onCommentary: (seq: number, commentary: string, source: string) => void;
  onChat: (message: ChatMessage) => void;
  onChatDeleted?: (messageId: number) => void;
  onLeaderboard: (leaderboard: LeaderboardEntry[], info: { innings: number; over: number; actualRuns: number; actualBucket: string }) => void;
  onInningsSummary: (summary: InningsSummary) => void;
  onSnapshot: (scoreboard: Scoreboard, inningsSummaries: InningsSummary[], replayedCount: number) => void;
  onMatchReset: (scoreboard: Scoreboard, cycle: number, nextMatch?: MatchInfo) => void;
}

export function useMatchSocket(opts: UseMatchSocketOptions) {
  const [status, setStatus] = useState<WsStatus>('connecting');
  const [lastReplayCount, setLastReplayCount] = useState<number>(0);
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
    let disposed = false;
    let socket: WebSocket | null = null;
    let retryTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (disposed) return;
      if (!navigator.onLine) {
        setStatus('offline');
        return;
      }

      setStatus(attempt === 0 ? 'connecting' : 'reconnecting');
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const since = lastSeqRef.current;
      const wsUrl = `${protocol}//${window.location.host}/ws?matchId=${encodeURIComponent(
        opts.matchId,
      )}&since=${since}`;

      socket = new WebSocket(wsUrl);

      socket.onopen = () => {
        if (disposed) return;
        attempt = 0;
        setStatus('live');
      };

      socket.onmessage = (event) => {
        if (disposed) return;
        try {
          const msg = JSON.parse(event.data as string);
          switch (msg.type) {
            case 'ball': {
              if (typeof msg.seq === 'number' && msg.seq > lastSeqRef.current) {
                lastSeqRef.current = msg.seq;
              }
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
              callbacksRef.current.onInningsSummary(msg.inningsSummary);
              break;
            }
            case 'snapshot': {
              if (typeof msg.lastSeq === 'number' && msg.lastSeq > lastSeqRef.current) {
                lastSeqRef.current = msg.lastSeq;
              }
              if (msg.replayedCount > 0) {
                setLastReplayCount(msg.replayedCount);
              }
              callbacksRef.current.onSnapshot(
                msg.scoreboard,
                msg.inningsSummaries ?? [],
                msg.replayedCount ?? 0,
              );
              break;
            }
            case 'match_reset': {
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

      socket.onclose = () => {
        if (disposed) return;
        if (!navigator.onLine) {
          setStatus('offline');
          return;
        }
        setStatus('reconnecting');
        attempt += 1;
        const delay = Math.min(8000, 600 * Math.pow(1.6, attempt));
        retryTimer = window.setTimeout(connect, delay);
      };

      socket.onerror = () => {
        socket?.close();
      };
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
  }, [opts.matchId]);

  return { status, lastReplayCount, clearReplayBadge: () => setLastReplayCount(0) };
}
