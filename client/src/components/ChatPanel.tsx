import React, { useEffect, useRef, useState } from 'react';
import { Clock, Loader2, MessageSquare, Send, ShieldAlert } from 'lucide-react';
import { api, ApiError } from '../api';
import type { ChatMessage, User } from '../types';

interface ChatPanelProps {
  matchId: string;
  user: User | null;
  messages: ChatMessage[];
  onSent: (message: ChatMessage) => void;
  onRequireAuth: () => void;
}

export function ChatPanel({ matchId, user, messages, onSent, onRequireAuth }: ChatPanelProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ kind: 'mod' | 'rate' | 'generic'; text: string } | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages.at(-1)?.id]);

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
      const { message } = await api.sendChat(matchId, trimmed);
      onSent(message);
      setText((draft) => draft.trim() === trimmed ? '' : draft);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422) {
          setError({ kind: 'mod', text: `Blocked by moderation: ${err.message}` });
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
    <section className="kb-card flex h-[520px] flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
        <h3 className="flex items-center gap-2 text-sm font-bold text-[#172B4D]">
          <MessageSquare className="h-4 w-4 text-[#2563EB]" /> Fan Chat
        </h3>
        <span className="text-[11px] font-medium text-[#64748B]">AI moderated · 5 / 10s</span>
      </div>

      <div ref={listRef} className="flex-1 space-y-2.5 overflow-y-auto bg-white p-4" aria-live="polite">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-xs text-[#64748B]">
            <MessageSquare className="mb-2 h-6 w-6 opacity-40" />
            <p className="font-medium text-[#172B4D]">Start the match conversation</p>
            <p className="mt-0.5">Friendly cricket banter is welcome.</p>
          </div>
        ) : (
          messages.map((m) => {
            const isMe = user?.id === m.userId;
            return (
              <div
                key={m.id}
                className={`rounded-xl px-3.5 py-2.5 text-sm ${
                  isMe
                    ? 'ml-8 border border-[#BFDBFE] bg-[#EFF6FF]'
                    : 'mr-8 border border-[#E2E8F0] bg-[#F4F5F7]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="flex items-center gap-1.5 font-semibold text-[#172B4D]">
                    {m.userName}
                    {m.userRole === 'admin' && (
                      <span className="rounded bg-[#2563EB] px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                        Admin
                      </span>
                    )}
                  </span>
                  <span className="text-[10px] text-[#64748B]">
                    {new Date(m.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="mt-1 break-words text-[#334155]">{m.text}</p>
              </div>
            );
          })
        )}
      </div>

      {error && (
        <div
          role="alert"
          className={`mx-3 mb-2 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
            error.kind === 'mod'
              ? 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
              : 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]'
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

      <form onSubmit={handleSend} className="flex gap-2 border-t border-[#E2E8F0] bg-[#F8FAFC] p-3">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={400}
          placeholder={user ? 'Share your take on the match...' : 'Log in to chat with fans...'}
          aria-label="Chat message"
          className="min-w-0 flex-1 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2 text-sm text-[#172B4D] placeholder-[#94A3B8] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
        />
        <button
          type="submit"
          disabled={sending}
          aria-label="Send message"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#2563EB] text-white transition hover:bg-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/40 disabled:opacity-50"
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </form>
    </section>
  );
}
