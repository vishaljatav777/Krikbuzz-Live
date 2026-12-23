import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import type { ChatMessage } from '../types';

export function useMatchChat(matchId: string) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const pending = useRef<Map<number, ChatMessage | null> | null>(null);

  const refresh = useCallback(async () => {
    // Apply live messages and deletions received while history was loading.
    const changes = new Map<number, ChatMessage | null>();
    pending.current = changes;
    try {
      const history = await api.getChat(matchId);
      if (pending.current !== changes) return;
      const byId = new Map(history.messages.map((m) => [m.id, m]));
      for (const [id, message] of changes) {
        if (message) byId.set(id, message);
        else byId.delete(id);
      }
      setMessages([...byId.values()].sort((a, b) => a.id - b.id).slice(-80));
    } catch {
      // Keep the existing conversation until the next connection.
    } finally {
      if (pending.current === changes) pending.current = null;
    }
  }, [matchId]);

  useEffect(() => {
    void refresh();
    return () => { pending.current = null; };
  }, [refresh]);

  function receive(message: ChatMessage) {
    pending.current?.set(message.id, message);
    setMessages((prev) => prev.some((m) => m.id === message.id)
      ? prev : [...prev, message].sort((a, b) => a.id - b.id).slice(-80));
  }

  function remove(id: number) {
    pending.current?.set(id, null);
    setMessages((prev) => prev.filter((m) => m.id !== id));
  }

  return { messages, refresh, receive, remove };
}
