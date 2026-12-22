import React, { useState } from 'react';
import { Award, CheckCircle2, Lock, Target, Trophy, Loader2 } from 'lucide-react';
import { api, ApiError } from '../api';
import type { LeaderboardEntry, Prediction, PredictionBucket, Scoreboard, User } from '../types';

interface PredictionsPanelProps {
  matchId: string;
  scoreboard: Scoreboard;
  user: User | null;
  myPredictions: Prediction[];
  leaderboard: LeaderboardEntry[];
  onPredictionCreated: (prediction: Prediction) => void;
  onRequireAuth: () => void;
}

const BUCKET_OPTIONS: Array<{ value: PredictionBucket; label: string; desc: string }> = [
  { value: '0-5', label: '0–5', desc: 'Quiet over / wickets' },
  { value: '6-10', label: '6–10', desc: 'Steady run rate' },
  { value: '11+', label: '11+', desc: 'Big boundary over' },
];

export function PredictionsPanel({
  matchId,
  scoreboard,
  user,
  myPredictions,
  leaderboard,
  onPredictionCreated,
  onRequireAuth,
}: PredictionsPanelProps) {
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket>('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const openInn = scoreboard.openPredictionInnings;
  const openOver = scoreboard.openPredictionOver;

  const alreadyPredictedOpenOver = Boolean(
    openInn &&
      openOver &&
      myPredictions.some(
        (p) => p.cycle === scoreboard.cycle && p.innings === openInn && p.over === openOver,
      ),
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!openInn || !openOver) return;

    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await api.submitPrediction(matchId, {
        innings: openInn,
        over: openOver,
        bucket: selectedBucket,
      });
      onPredictionCreated(res.prediction);
      setFeedback({
        type: 'ok',
        text: `Locked in "${selectedBucket}" for Innings ${openInn}, Over ${openOver}!`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to submit prediction.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Prediction Card */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-emerald-400" />
            <h3 className="text-sm font-bold text-white">Predict Next Over Runs</h3>
          </div>
          <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
            10 pts exact · 3 pts adjacent
          </span>
        </div>

        {openInn && openOver ? (
          <form onSubmit={handleSubmit} className="mt-3 space-y-3">
            <div className="flex items-center justify-between rounded-lg bg-slate-950/70 px-3 py-2 text-xs">
              <span className="text-slate-300">
                Open target:{' '}
                <strong className="text-emerald-300">
                  Innings {openInn}, Over {openOver}
                </strong>
              </span>
              {alreadyPredictedOpenOver ? (
                <span className="inline-flex items-center gap-1 font-medium text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Submitted
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-slate-400">
                  <Lock className="h-3.5 w-3.5" /> Locks at first ball
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Runs bucket">
              {BUCKET_OPTIONS.map((opt) => {
                const active = selectedBucket === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    disabled={alreadyPredictedOpenOver}
                    onClick={() => setSelectedBucket(opt.value)}
                    className={`rounded-xl border p-3 text-center transition focus:outline-none focus:ring-2 focus:ring-emerald-400 disabled:opacity-50 ${
                      active
                        ? 'border-emerald-400 bg-emerald-500/15 text-white shadow'
                        : 'border-slate-700/80 bg-slate-950/60 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="font-mono text-lg font-extrabold">{opt.label}</div>
                    <div className="mt-0.5 text-[10px] text-slate-400">{opt.desc}</div>
                  </button>
                );
              })}
            </div>

            <button
              type="submit"
              disabled={submitting || alreadyPredictedOpenOver}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {!user
                ? 'Sign in to submit prediction'
                : alreadyPredictedOpenOver
                  ? `Already predicted Over ${openOver}`
                  : `Lock prediction: ${selectedBucket} runs`}
            </button>
          </form>
        ) : (
          <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-center text-xs text-slate-400">
            All overs in this cycle are locked or finished. A new cycle begins automatically!
          </div>
        )}

        {feedback && (
          <div
            role="status"
            className={`mt-3 rounded-xl border px-3 py-2 text-xs ${
              feedback.type === 'ok'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </section>

      {/* Personal Predictions */}
      {user && myPredictions.length > 0 && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4">
          <h4 className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <Award className="h-3.5 w-3.5 text-sky-400" /> Your Recent Predictions
          </h4>
          <div className="space-y-1.5">
            {myPredictions.slice(0, 6).map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-lg bg-slate-950/60 px-3 py-2 text-xs"
              >
                <span className="text-slate-300">
                  C{p.cycle} · Inn {p.innings}, Ov {p.over} · Pick:{' '}
                  <strong className="font-mono text-white">{p.bucket}</strong>
                </span>
                {p.scored ? (
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono font-bold ${
                      p.points === 10
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : p.points === 3
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    +{p.points} pts ({p.actualRuns}r)
                  </span>
                ) : (
                  <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-sky-300">
                    Pending
                  </span>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Live Leaderboard */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 shadow-lg">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
          <Trophy className="h-4 w-4 text-amber-400" /> Live Prediction Leaderboard
        </h3>

        {leaderboard.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-500">
            No predictions yet — be the first fan on the board!
          </p>
        ) : (
          <div className="space-y-1.5">
            {leaderboard.slice(0, 15).map((entry) => {
              const isMe = user?.id === entry.userId;
              return (
                <div
                  key={entry.userId}
                  className={`flex items-center justify-between rounded-xl px-3 py-2 text-sm ${
                    isMe
                      ? 'border border-emerald-500/40 bg-emerald-500/10'
                      : 'bg-slate-950/60'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold ${
                        entry.rank === 1
                          ? 'bg-amber-500 text-slate-950'
                          : entry.rank === 2
                            ? 'bg-slate-300 text-slate-950'
                            : entry.rank === 3
                              ? 'bg-amber-700 text-white'
                              : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {entry.rank}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-100">
                        {entry.name} {isMe && <span className="text-xs text-emerald-400">(you)</span>}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {entry.exactHits} exact · {entry.closeHits} close · {entry.totalPredictions} picks
                      </div>
                    </div>
                  </div>
                  <div className="font-mono text-sm font-extrabold text-amber-300 tabular-nums">
                    {entry.points} <span className="text-[10px] font-medium text-slate-400">pts</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
