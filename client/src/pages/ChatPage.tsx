import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageSquare } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { useMatchSocket } from '../hooks/useMatchSocket';
import { ChatPanel } from '../components/ChatPanel';
import type { ChatMessage } from '../types';

const MATCH_ID = 'demo';

export function ChatPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  useEffect(() => {
    void api.getChat(MATCH_ID).then((r) => setMessages(r.messages)).catch(() => undefined);
  }, []);

  useMatchSocket({
    matchId: MATCH_ID,
    initialLastSeq: 0,
    onBall: () => undefined,
    onCommentary: () => undefined,
    onChat: (msg) =>
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg].slice(-80))),
    onChatDeleted: (id) => setMessages((prev) => prev.filter((m) => m.id !== id)),
    onLeaderboard: () => undefined,
    onInningsSummary: () => undefined,
    onSnapshot: () => undefined,
    onMatchReset: () => undefined,
  });

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-white">
          <MessageSquare className="h-6 w-6 text-emerald-400" /> Fan Chat Room
        </h1>
        <p className="mt-1 text-xs text-slate-400">
          Real-time chat for <strong>India vs Australia (`demo`)</strong> · Rate limit 5 msgs / 10s · AI moderated.
        </p>
      </div>

      <ChatPanel
        matchId={MATCH_ID}
        user={user}
        messages={messages}
        onRequireAuth={() => navigate('/login')}
      />
    </div>
  );
}
