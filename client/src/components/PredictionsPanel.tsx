import React, { useState } from 'react';
import { Award, CheckCircle2, Loader2, Lock, Target, Trophy } from 'lucide-react';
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
  { value: '0-5', label: '0–5', desc: 'Quiet / wickets' },
  { value: '6-10', label: '6–10', desc: 'Steady over' },
  { value: '11+', label: '11+', desc: 'Big over' },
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
        cycle: scoreboard.cycle,
        innings: openInn,
        over: openOver,
        bucket: selectedBucket,
      });
      onPredictionCreated(res.prediction);
      setFeedback({
        type: 'ok',
        text: `Locked "${selectedBucket}" for Innings ${openInn}, Over ${openOver}.`,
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
      <section className="kb-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[#172B4D]">
            <Target className="h-4 w-4 text-[#2563EB]" /> Predict Next Over
          </h3>
          <span className="rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#2563EB]">
            10 pts exact · 3 pts close
          </span>
        </div>

        {openInn && openOver ? (
          <form onSubmit={handleSubmit} className="mt-3.5 space-y-3">
            <div className="flex items-center justify-between rounded-lg bg-[#F4F5F7] px-3 py-2 text-xs">
              <span className="text-[#475569]">
                Target:{' '}
                <strong className="text-[#172B4D]">
                  Innings {openInn}, Over {openOver}
                </strong>
              </span>
              {alreadyPredictedOpenOver ? (
                <span className="inline-flex items-center gap-1 font-semibold text-[#16A36A]">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Locked in
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[#64748B]">
                  <Lock className="h-3.5 w-3.5" /> Locks on ball 1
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
                    className={`rounded-xl border p-3 text-center transition focus:outline-none focus:ring-2 focus:ring-[#2563EB]/40 disabled:opacity-50 ${
                      active
                        ? 'border-[#2563EB] bg-[#EFF6FF] text-[#2563EB] shadow-xs'
                        : 'border-[#E2E8F0] bg-white text-[#172B4D] hover:border-[#CBD5E1]'
                    }`}
                  >
                    <div className="font-mono text-lg font-extrabold">{opt.label}</div>
                    <div className="mt-0.5 text-[11px] font-medium text-[#64748B]">{opt.desc}</div>
                  </button>
                );
              })}
            </div>

            <button
              type="submit"
              disabled={submitting || alreadyPredictedOpenOver}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/40 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {!user
                ? 'Log in to predict'
                : alreadyPredictedOpenOver
                  ? `Already predicted Over ${openOver}`
                  : `Lock Prediction: ${selectedBucket} runs`}
            </button>
          </form>
        ) : (
          <div className="mt-3 rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8FAFC] p-4 text-center text-xs text-[#64748B]">
            All overs in this match are locked or complete.
          </div>
        )}

        {feedback && (
          <div
            role="status"
            className={`mt-3 rounded-lg border px-3 py-2 text-xs font-medium ${
              feedback.type === 'ok'
                ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]'
                : 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </section>

      {user && myPredictions.length > 0 && (
        <section className="kb-card p-4">
          <h4 className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#64748B]">
            <Award className="h-3.5 w-3.5 text-[#2563EB]" /> Your Picks
          </h4>
          <div className="divide-y divide-[#E2E8F0]">
            {myPredictions.slice(0, 5).map((p) => (
              <div key={p.id} className="flex items-center justify-between py-2 text-xs">
                <span className="text-[#475569]">
                  Inn {p.innings}, Ov {p.over} · <strong className="font-mono text-[#172B4D]">{p.bucket}</strong>
                </span>
                {p.scored ? (
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono font-bold ${
                      p.points === 10
                        ? 'bg-[#F0FDF4] text-[#16A36A]'
                        : p.points === 3
                          ? 'bg-[#FFFBEB] text-[#B45309]'
                          : 'bg-[#F4F5F7] text-[#64748B]'
                    }`}
                  >
                    +{p.points} pts ({p.actualRuns}r)
                  </span>
                ) : (
                  <span className="rounded-full bg-[#EFF6FF] px-2 py-0.5 font-semibold text-[#2563EB]">
                    Pending
                  </span>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="kb-card p-5">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#172B4D]">
          <Trophy className="h-4 w-4 text-[#E9A23B]" /> Live Leaderboard
        </h3>
        {leaderboard.length === 0 ? (
          <p className="py-4 text-center text-xs text-[#64748B]">
            No predictions yet — be the first fan on the board.
          </p>
        ) : (
          <div className="divide-y divide-[#E2E8F0]">
            {leaderboard.slice(0, 8).map((entry) => {
              const isMe = user?.id === entry.userId;
              return (
                <div
                  key={entry.userId}
                  className={`flex items-center justify-between py-2.5 text-sm ${
                    isMe ? '-mx-2 rounded-lg bg-[#EFF6FF] px-2' : ''
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold ${
                        entry.rank === 1
                          ? 'bg-[#E9A23B] text-[#172B4D]'
                          : entry.rank === 2
                            ? 'bg-[#CBD5E1] text-[#172B4D]'
                            : entry.rank === 3
                              ? 'bg-[#FED7AA] text-[#9A3412]'
                              : 'bg-[#F4F5F7] text-[#64748B]'
                      }`}
                    >
                      {entry.rank}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-semibold text-[#172B4D]">
                        {entry.name} {isMe && <span className="text-xs font-medium text-[#2563EB]">(you)</span>}
                      </div>
                      <div className="text-[11px] text-[#64748B]">
                        {entry.exactHits} exact · {entry.closeHits} close
                      </div>
                    </div>
                  </div>
                  <div className="font-mono text-sm font-extrabold text-[#172B4D] tabular-nums">
                    {entry.points} <span className="text-[10px] font-medium text-[#64748B]">pts</span>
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
