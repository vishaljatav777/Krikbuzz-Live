import React, { useRef, useState } from 'react';
import { Loader2, Mic, MicOff, Send, ShieldCheck, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { api, ApiError } from '../api';
import type { AskResult } from '../types';

interface AskPanelProps {
  matchId: string;
}

interface QaTurn {
  id: number;
  question: string;
  result?: AskResult;
  error?: string;
}

const SUGGESTIONS = [
  'Who is the top scorer?',
  'Best bowler so far?',
  'Current run rate?',
  'How many wickets have fallen?',
  'What happened in the last over?',
  'Will it rain tomorrow?',
];

export function AskPanel({ matchId }: AskPanelProps) {
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState<QaTurn[]>([]);
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const nextId = useRef(1);

  const ask = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    const id = nextId.current++;
    setTurns((prev) => [...prev, { id, question: trimmed }]);
    setQuestion('');
    setLoading(true);
    setVoiceNote(null);

    try {
      const res = await api.askMatch(matchId, trimmed);
      setTurns((prev) => prev.map((t) => (t.id === id ? { ...t, result: res } : t)));
      if (speakReplies && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(res.answer);
        utter.rate = 1.05;
        window.speechSynthesis.speak(utter);
      }
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Unable to reach Ask AI right now.';
      setTurns((prev) => prev.map((t) => (t.id === id ? { ...t, error: message } : t)));
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void ask(question);
  };

  const toggleVoice = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognition; webkitSpeechRecognition?: new () => SpeechRecognition })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognition })
        .webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceNote('Voice input is not supported in this browser. Try Chrome or Edge.');
      return;
    }

    if (listening) {
      setListening(false);
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = 'en-IN';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      setVoiceNote('Listening — ask your match question.');
      setListening(true);

      recognition.onresult = (event: SpeechRecognitionEvent) => {
        const transcript = event.results?.[0]?.[0]?.transcript ?? '';
        setListening(false);
        setVoiceNote(null);
        if (transcript) void ask(transcript);
      };
      recognition.onerror = () => {
        setListening(false);
        setVoiceNote('Could not capture voice. Please try again or type your question.');
      };
      recognition.onend = () => setListening(false);
      recognition.start();
    } catch {
      setListening(false);
      setVoiceNote('Microphone access was blocked.');
    }
  };

  return (
    <section className="kb-card flex h-[520px] flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#2563EB]" />
          <h3 className="text-sm font-bold text-[#172B4D]">Ask the Match</h3>
          <span className="hidden items-center gap-1 rounded-full bg-[#F0FDF4] px-2 py-0.5 text-[10px] font-bold text-[#16A36A] sm:inline-flex">
            <ShieldCheck className="h-3 w-3" /> Grounded
          </span>
        </div>
        <button
          type="button"
          onClick={() => setSpeakReplies((v) => !v)}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-[#64748B] transition hover:bg-[#E2E8F0]/60 hover:text-[#172B4D]"
        >
          {speakReplies ? <Volume2 className="h-3.5 w-3.5 text-[#2563EB]" /> : <VolumeX className="h-3.5 w-3.5" />}
          {speakReplies ? 'Voice On' : 'Voice Off'}
        </button>
      </div>

      {/* Suggestion Chips */}
      <div className="flex gap-1.5 overflow-x-auto border-b border-[#E2E8F0] bg-white px-3 py-2">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            disabled={loading}
            onClick={() => void ask(s)}
            className="shrink-0 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1 text-xs font-medium text-[#475569] transition hover:border-[#2563EB] hover:bg-[#EFF6FF] hover:text-[#2563EB] disabled:opacity-50"
          >
            {s}
          </button>
        ))}
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto bg-white p-4">
        {turns.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-4 text-center">
            <div className="mb-3 rounded-2xl bg-[#EFF6FF] p-3">
              <Sparkles className="h-6 w-6 text-[#2563EB]" />
            </div>
            <p className="text-sm font-bold text-[#172B4D]">Verified answers from live match data</p>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-[#64748B]">
              Ask about scores, batters, bowlers, overs, or recent events. Off-topic questions are safely refused.
            </p>
          </div>
        ) : (
          turns.map((turn) => (
            <div key={turn.id} className="space-y-2">
              <div className="ml-8 rounded-2xl rounded-tr-sm bg-[#2563EB] px-3.5 py-2 text-sm font-medium text-white">
                {turn.question}
              </div>

              {turn.error ? (
                <div className="mr-8 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2 text-xs text-[#B91C1C]">
                  {turn.error}
                </div>
              ) : turn.result ? (
                <div
                  className={`mr-6 rounded-2xl rounded-tl-sm border px-3.5 py-2.5 text-sm ${
                    turn.result.refused
                      ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
                      : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#172B4D]'
                  }`}
                >
                  <p className="leading-relaxed">{turn.result.answer}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px]">
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono font-bold uppercase ${
                        turn.result.refused
                          ? 'bg-white text-[#B45309] ring-1 ring-[#FDE68A]'
                          : 'bg-[#F0FDF4] text-[#16A36A] ring-1 ring-[#BBF7D0]'
                      }`}
                    >
                      {turn.result.refused ? 'Unavailable in Data' : 'Verified'}
                    </span>
                    <span className="font-mono text-[#64748B]">{turn.result.source}</span>
                  </div>
                </div>
              ) : (
                <div className="mr-8 flex items-center gap-2 rounded-xl bg-[#F4F5F7] px-3.5 py-2 text-xs text-[#64748B]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2563EB]" />
                  Checking stored match data...
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {voiceNote && (
        <div className="mx-3 mb-2 rounded-lg bg-[#EFF6FF] px-3 py-1.5 text-xs font-medium text-[#2563EB]">
          {voiceNote}
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex gap-2 border-t border-[#E2E8F0] bg-[#F8FAFC] p-3">
        <button
          type="button"
          onClick={toggleVoice}
          aria-label="Ask with voice"
          title="Ask with voice"
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition focus:outline-none focus:ring-2 focus:ring-[#2563EB]/40 ${
            listening
              ? 'animate-pulse border-[#E5484D] bg-[#E5484D] text-white'
              : 'border-[#CBD5E1] bg-white text-[#64748B] hover:border-[#2563EB] hover:text-[#2563EB]'
          }`}
        >
          {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>

        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={300}
          placeholder="Ask about score, top scorer, best bowler..."
          aria-label="Question about the match"
          className="min-w-0 flex-1 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2 text-sm text-[#172B4D] placeholder-[#94A3B8] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
        />

        <button
          type="submit"
          disabled={loading}
          aria-label="Ask question"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#2563EB] text-white transition hover:bg-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/40 disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </form>
    </section>
  );
}

interface SpeechRecognitionEvent {
  results: { [index: number]: { [index: number]: { transcript: string } } };
}
interface SpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
}
