import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, RotateCw, X } from 'lucide-react';
import { useLearning } from '../context/LearningContext';
import {
  formatInterval,
  getDueFlashcards,
  getUpcomingFlashcards,
  previewIntervals,
} from '../engine/spacedRepetition';
import { ConfidenceLevel, DifficultyRating } from '../engine/types';

export function RevisionQueueView() {
  const { state, reviewFlashcard, addFlashcard } = useLearning();
  const [flipped, setFlipped] = useState(false);
  const [confidence, setConfidence] = useState<ConfidenceLevel>(2);
  const [showAdd, setShowAdd] = useState(false);
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [hint, setHint] = useState('');
  const [chapterId, setChapterId] = useState(state.chapters[0]?.id ?? '');
  const [reviewedToday, setReviewedToday] = useState(0);
  const startRef = useRef<number>(Date.now());

  const dueCards = useMemo(() => getDueFlashcards(state.flashcards), [state.flashcards]);
  const upcomingCards = useMemo(() => getUpcomingFlashcards(state.flashcards, Date.now(), 14), [state.flashcards]);
  const current = dueCards[0];

  const subjectById = useMemo(
    () => new Map(state.subjects.map((s) => [s.id, s.name])),
    [state.subjects]
  );
  const chapterById = useMemo(
    () => new Map(state.chapters.map((c) => [c.id, c.title])),
    [state.chapters]
  );

  useEffect(() => {
    setFlipped(false);
    setConfidence(2);
    startRef.current = Date.now();
  }, [current?.id]);

  const handleRate = (difficulty: DifficultyRating) => {
    if (!current) return;
    const elapsed = Date.now() - startRef.current;
    reviewFlashcard(current.id, {
      isCorrect: difficulty !== 'again',
      responseTimeMs: elapsed,
      confidence: difficulty === 'again' ? 1 : confidence,
      difficulty,
    });
    setReviewedToday((n) => n + 1);
  };

  // Keyboard shortcuts: Space to flip, 1-4 to rate once flipped
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (showAdd || !current) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (flipped) {
        if (e.key === '1') handleRate('again');
        if (e.key === '2') handleRate('hard');
        if (e.key === '3') handleRate('good');
        if (e.key === '4') handleRate('easy');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [flipped, current?.id, showAdd, confidence]);

  const handleCreateCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!front.trim() || !back.trim()) return;
    const ch = state.chapters.find((c) => c.id === chapterId);
    addFlashcard({
      id: `fc-${Date.now().toString(36)}`,
      chapterId: ch?.id ?? 'custom',
      subjectId: ch?.subjectId ?? 'other',
      front: front.trim(),
      back: back.trim(),
      hint: hint.trim() || undefined,
      repetitions: 0,
      intervalDays: 1,
      easeFactor: 2.5,
      lapses: 0,
      nextReviewAt: Date.now(),
    });
    setFront('');
    setBack('');
    setHint('');
    setShowAdd(false);
  };

  const previews = current ? previewIntervals(current) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#111827] dark:text-slate-100">
            Spaced Repetition Queue
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Adaptive intervals: 1 day → 3 days → 7 days → 14 days → 30 days. Shortcuts: Space to flip, 1–4 to rate.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1E3A5F] text-white dark:bg-[#5B9CF0] dark:text-[#0B111A] whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          New Flashcard
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Due Now</div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-[#B45309] dark:text-[#FBBF24] mt-1">
            {dueCards.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Reviewed This Session</div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-[#0D7A5F] dark:text-[#34D399] mt-1">
            {reviewedToday}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Upcoming (14 days)</div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-[#111827] dark:text-slate-100 mt-1">
            {upcomingCards.length}
          </div>
        </div>
      </div>

      {/* Active Flashcard Stage */}
      {current ? (
        <div className="max-w-2xl mx-auto space-y-5">
          <div className="perspective-1000">
            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              aria-label={flipped ? 'Show question front' : 'Flip card to reveal answer'}
              className="w-full min-h-[260px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-8 text-center flex flex-col items-center justify-between transition-transform duration-200 cursor-pointer hover:border-[#1E3A5F]/40 dark:hover:border-[#5B9CF0]/40"
            >
              <div className="w-full flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>
                  {subjectById.get(current.subjectId) ?? 'General'} · {chapterById.get(current.chapterId) ?? 'Chapter'}
                </span>
                <span className="font-mono tabular-nums">
                  Reps: {current.repetitions} · Lapses: {current.lapses}
                </span>
              </div>

              <div className="py-6 space-y-3">
                <div className="text-xs font-medium text-[#1E3A5F] dark:text-[#7BB4F8]">
                  {flipped ? 'Verified Answer' : 'Recall Prompt'}
                </div>
                <p className="font-display text-xl sm:text-2xl font-semibold text-[#111827] dark:text-slate-100 leading-snug">
                  {flipped ? current.back : current.front}
                </p>
                {!flipped && current.hint && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">Hint: {current.hint}</p>
                )}
                {flipped && current.sourceFact && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">Source: {current.sourceFact}</p>
                )}
              </div>

              <div className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                {flipped ? 'Click to view question again' : 'Click or press Space to reveal answer'}
              </div>
            </button>
          </div>

          {flipped && previews && (
            <div className="space-y-4">
              <div className="flex items-center justify-center gap-2 text-xs">
                <span className="text-slate-500 dark:text-slate-400">Confidence before revealing:</span>
                {([1, 2, 3] as ConfidenceLevel[]).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setConfidence(lvl)}
                    className={`px-2.5 py-1 rounded-md border font-medium cursor-pointer ${
                      confidence === lvl
                        ? 'bg-[#1E3A5F] text-white border-[#1E3A5F] dark:bg-[#5B9CF0] dark:text-[#0B111A] dark:border-[#5B9CF0]'
                        : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {lvl === 1 ? 'Low' : lvl === 2 ? 'Medium' : 'High'}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(
                  [
                    { key: 'again', label: 'Again (1)', sub: formatInterval(previews.again), cls: 'border-red-300 dark:border-red-800 text-[#B91C1C] dark:text-[#F87171] hover:bg-red-50 dark:hover:bg-red-950/30' },
                    { key: 'hard', label: 'Hard (2)', sub: formatInterval(previews.hard), cls: 'border-amber-300 dark:border-amber-800 text-[#B45309] dark:text-[#FBBF24] hover:bg-amber-50 dark:hover:bg-amber-950/30' },
                    { key: 'good', label: 'Good (3)', sub: formatInterval(previews.good), cls: 'border-[#1E3A5F]/50 dark:border-[#5B9CF0]/60 text-[#1E3A5F] dark:text-[#7BB4F8] hover:bg-slate-50 dark:hover:bg-slate-800' },
                    { key: 'easy', label: 'Easy (4)', sub: formatInterval(previews.easy), cls: 'border-emerald-300 dark:border-emerald-800 text-[#0D7A5F] dark:text-[#34D399] hover:bg-emerald-50 dark:hover:bg-emerald-950/30' },
                  ] as const
                ).map((btn) => (
                  <button
                    key={btn.key}
                    type="button"
                    onClick={() => handleRate(btn.key)}
                    className={`rounded-xl border bg-white dark:bg-[#121B28] py-3 px-2 text-center transition-colors cursor-pointer ${btn.cls}`}
                  >
                    <div className="text-sm font-semibold">{btn.label}</div>
                    <div className="text-xs font-mono tabular-nums opacity-80 mt-0.5">{btn.sub}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-10 text-center space-y-2">
          <h2 className="font-display text-xl font-semibold text-[#111827] dark:text-slate-100">
            All due flashcards reviewed
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Your next scheduled revisions will surface automatically here and on the Dashboard.
          </p>
        </div>
      )}

      {/* Upcoming Schedule Table */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-[#111827] dark:text-slate-100">Upcoming Schedule</h2>
        </div>
        {upcomingCards.length === 0 ? (
          <p className="px-5 py-6 text-sm text-slate-500 dark:text-slate-400">No upcoming cards scheduled yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-[#0B111A] text-xs font-medium text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-2.5">Prompt</th>
                  <th className="px-5 py-2.5">Subject</th>
                  <th className="px-5 py-2.5 text-right">Interval</th>
                  <th className="px-5 py-2.5 text-right">Ease</th>
                  <th className="px-5 py-2.5 text-right">Due In</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {upcomingCards.map((c) => {
                  const daysAway = Math.max(1, Math.round((c.nextReviewAt - Date.now()) / (24 * 3600 * 1000)));
                  return (
                    <tr key={c.id}>
                      <td className="px-5 py-3 text-[#111827] dark:text-slate-100 max-w-sm truncate">{c.front}</td>
                      <td className="px-5 py-3 text-slate-500 dark:text-slate-400">{subjectById.get(c.subjectId) ?? 'General'}</td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-xs">{formatInterval(c.intervalDays)}</td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-xs">{c.easeFactor.toFixed(2)}</td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-xs text-[#0D7A5F] dark:text-[#34D399]">
                        {formatInterval(daysAway)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* New Flashcard Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="fc-modal-title">
          <form
            onSubmit={handleCreateCard}
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 id="fc-modal-title" className="text-lg font-semibold text-[#111827] dark:text-slate-100">
                Create Flashcard
              </h2>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                aria-label="Close modal"
                className="p-1 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1">
              <label htmlFor="fc-chapter" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Chapter
              </label>
              <select
                id="fc-chapter"
                value={chapterId}
                onChange={(e) => setChapterId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B111A]"
              >
                {state.chapters.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="fc-front" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Front (Question / Prompt)
              </label>
              <textarea
                id="fc-front"
                required
                rows={2}
                value={front}
                onChange={(e) => setFront(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B111A]"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="fc-back" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Back (Verified Answer)
              </label>
              <textarea
                id="fc-back"
                required
                rows={3}
                value={back}
                onChange={(e) => setBack(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B111A]"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="fc-hint" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Optional Hint
              </label>
              <input
                id="fc-hint"
                value={hint}
                onChange={(e) => setHint(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B111A]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#1E3A5F] text-white dark:bg-[#5B9CF0] dark:text-[#0B111A] cursor-pointer"
              >
                Save Flashcard
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
