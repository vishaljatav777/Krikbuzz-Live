import { useNavigate } from 'react-router-dom';
import { MessageSquare } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useMatchSocket } from '../hooks/useMatchSocket';
import { ChatPanel } from '../components/ChatPanel';
import { AskPanel } from '../components/AskPanel';
import { useMatchChat } from '../hooks/useMatchChat';

const MATCH_ID = 'demo';

export function ChatPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const chat = useMatchChat(MATCH_ID);

  useMatchSocket({
    matchId: MATCH_ID,
    initialLastSeq: -1,
    onBall: () => undefined,
    onCommentary: () => undefined,
    onChat: chat.receive,
    onChatDeleted: chat.remove,
    onLeaderboard: () => undefined,
    onInningsSummary: () => undefined,
    onSnapshot: () => void chat.refresh(),
    onMatchReset: () => undefined,
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2 font-display text-2xl font-extrabold text-[#172B4D]">
          <MessageSquare className="h-6 w-6 text-[#2563EB]" /> Fan Chat &amp; Ask the Match
        </h1>
        <p className="mt-1 text-xs text-[#64748B]">
          Join AI-moderated live chat or ask verified questions about the ongoing match.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <ChatPanel
          matchId={MATCH_ID}
          user={user}
          messages={chat.messages}
          onSent={chat.receive}
          onRequireAuth={() => navigate('/login')}
        />
        <AskPanel matchId={MATCH_ID} />
      </div>
    </div>
  );
}
