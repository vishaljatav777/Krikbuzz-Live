import React, { useRef, useState } from 'react';
import { Mic, MicOff, Send, ShieldCheck, Sparkles, Volume2, VolumeX, Loader2 } from 'lucide-react';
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
  'What is the current score?',
  'How many sixes and fours?',
  'What is the target?',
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
      setVoiceNote('Listening... ask about the match.');
      setListening(true);

      recognition.onresult = (event: SpeechRecognitionEvent) => {
        const transcript = event.results?.[0]?.[0]?.transcript ?? '';
        setListening(false);
        setVoiceNote(null);
        if (transcript) {
          void ask(transcript);
        }
      };
      recognition.onerror = () => {
        setListening(false);
        setVoiceNote('Could not capture voice. Please try again or type your question.');
      };
      recognition.onend = () => {
        setListening(false);
      };
      recognition.start();
    } catch {
      setListening(false);
      setVoiceNote('Microphone access was blocked.');
    }
  };

  return (
    <section className="flex h-[520px] flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/80 shadow-lg">
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-sky-400" />
          <h3 className="text-sm font-bold text-white">Ask the Match</h3>
          <span className="hidden items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 sm:inline-flex">
            <ShieldCheck className="h-3 w-3" /> Grounded
          </span>
        </div>
        <button
          type="button"
          onClick={() => setSpeakReplies((v) => !v)}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-slate-400 transition hover:bg-slate-800 hover:text-white"
          title="Read AI answers aloud"
        >
          {speakReplies ? <Volume2 className="h-3.5 w-3.5 text-emerald-400" /> : <VolumeX className="h-3.5 w-3.5" />}
          {speakReplies ? 'Voice On' : 'Voice Off'}
        </button>
      </div>

      {/* Suggestion Chips */}
      <div className="flex gap-1.5 overflow-x-auto border-b border-slate-800/70 px-3 py-2">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            disabled={loading}
            onClick={() => void ask(s)}
            className="shrink-0 rounded-full border border-slate-700/80 bg-slate-950/70 px-3 py-1 text-xs text-slate-300 transition hover:border-sky-400/50 hover:text-white disabled:opacity-50"
          >
            {s}
          </button>
        ))}
      </div>

      {/* Conversation */}
      <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
        {turns.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-4 text-center">
            <div className="mb-3 rounded-2xl bg-sky-500/10 p-3 ring-1 ring-sky-400/20">
              <Sparkles className="h-6 w-6 text-sky-400" />
            </div>
            <p className="text-sm font-semibold text-slate-200">
              Strictly grounded in live ball-by-ball data
            </p>
            <p className="mt-1 max-w-xs text-xs text-slate-500">
              Ask about scores, batters, bowlers, boundaries, or targets. Off-topic or unrecorded
              questions are safely refused — zero invented stats.
            </p>
          </div>
        ) : (
          turns.map((turn) => (
            <div key={turn.id} className="space-y-2">
              <div className="ml-8 rounded-2xl rounded-tr-sm bg-emerald-600/20 px-3.5 py-2 text-sm text-emerald-100 ring-1 ring-emerald-500/30">
                {turn.question}
              </div>

              {turn.error ? (
                <div className="mr-8 rounded-2xl rounded-tl-sm border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200">
                  {turn.error}
                </div>
              ) : turn.result ? (
                <div
                  className={`mr-6 rounded-2xl rounded-tl-sm border px-3.5 py-2.5 text-sm ${
                    turn.result.refused
                      ? 'border-amber-500/30 bg-amber-500/10 text-amber-100'
                      : 'border-slate-700/80 bg-slate-950/85 text-slate-200'
                  }`}
                >
                  <p className="leading-snug">{turn.result.answer}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono uppercase ${
                        turn.result.refused
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-emerald-500/15 text-emerald-300'
                      }`}
                    >
                      {turn.result.refused ? 'Safely Refused' : 'Verified from DB'}
                    </span>
                    <span className="font-mono">{turn.result.source}</span>
                  </div>
                </div>
              ) : (
                <div className="mr-8 flex items-center gap-2 rounded-2xl bg-slate-950/70 px-3.5 py-2 text-xs text-slate-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
                  Querying stored ball data...
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {voiceNote && (
        <div className="mx-3 mb-2 rounded-lg bg-sky-500/10 px-3 py-1.5 text-xs text-sky-200">
          {voiceNote}
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex gap-2 border-t border-slate-800 p-3">
        <button
          type="button"
          onClick={toggleVoice}
          className={`flex shrink-0 items-center justify-center rounded-xl border px-3 py-2 transition focus:outline-none focus:ring-2 focus:ring-sky-400 ${
            listening
              ? 'animate-pulse border-rose-400 bg-rose-600 text-white'
              : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-sky-400 hover:text-white'
          }`}
          title="Ask with voice (Web Speech API)"
          aria-label="Ask with voice"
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
          className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
        />

        <button
          type="submit"
          disabled={loading}
          className="flex shrink-0 items-center justify-center rounded-xl bg-sky-600 px-3.5 py-2 text-white transition hover:bg-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-400 disabled:opacity-60"
          aria-label="Ask question"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </form>
    </section>
  );
}

// Minimal browser SpeechRecognition ambient types
interface SpeechRecognitionEvent {
  results: {
    [index: number]: {
      [index: number]: {
        transcript: string;
      };
    };
  };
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
