import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, ShieldAlert, Loader2, Clock } from 'lucide-react';
import { api, ApiError } from '../api';
import type { ChatMessage, User } from '../types';

interface ChatPanelProps {
  matchId: string;
  user: User | null;
  messages: ChatMessage[];
  onRequireAuth: () => void;
}

export function ChatPanel({ matchId, user, messages, onRequireAuth }: ChatPanelProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ kind: 'mod' | 'rate' | 'generic'; text: string } | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    setError(null);
    try {
      await api.sendChat(matchId, trimmed);
      setText('');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422) {
          setError({ kind: 'mod', text: `Blocked by AI moderation: ${err.message}` });
        } else if (err.status === 429) {
          setError({ kind: 'rate', text: err.message });
        } else {
          setError({ kind: 'generic', text: err.message });
        }
      } else {
        setError({ kind: 'generic', text: 'Failed to send message.' });
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="flex h-[520px] flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/80 shadow-lg">
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-emerald-400" />
          <h3 className="text-sm font-bold text-white">Live Fan Chat</h3>
        </div>
        <span className="text-[11px] text-slate-400">AI moderated · 5 msgs / 10s</span>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5" aria-live="polite">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-xs text-slate-500">
            <MessageSquare className="mb-2 h-6 w-6 opacity-40" />
            <p>No messages yet. Kick off the stadium banter!</p>
          </div>
        ) : (
          messages.map((m) => {
            const isMe = user?.id === m.userId;
            return (
              <div
                key={m.id}
                className={`rounded-xl px-3 py-2 text-sm ${
                  isMe
                    ? 'ml-6 border border-emerald-500/30 bg-emerald-500/10'
                    : 'mr-6 bg-slate-950/75'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-200">
                    {m.userName}
                    {m.userRole === 'admin' && (
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.2 text-[9px] font-bold uppercase text-amber-300">
                        Admin
                      </span>
                    )}
                  </span>
                  <span className="text-[10px] text-slate-500">
                    {new Date(m.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="mt-0.5 break-words text-slate-300">{m.text}</p>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {error && (
        <div
          role="alert"
          className={`mx-3 mb-2 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
            error.kind === 'mod'
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
          }`}
        >
          {error.kind === 'mod' ? (
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          ) : (
            <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          )}
          <span>{error.text}</span>
        </div>
      )}

      <form onSubmit={handleSend} className="flex gap-2 border-t border-slate-800 p-3">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={400}
          placeholder={user ? 'Cheer your team...' : 'Sign in to chat with fans...'}
          aria-label="Chat message"
          className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
        />
        <button
          type="submit"
          disabled={sending}
          className="flex shrink-0 items-center justify-center rounded-xl bg-emerald-600 px-3.5 py-2 text-white transition hover:bg-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-400 disabled:opacity-60"
          aria-label="Send message"
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </form>
    </section>
  );
}
