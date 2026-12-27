import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Play, RotateCcw } from 'lucide-react';
import { useLearning } from '../context/LearningContext';
import { Question } from '../engine/types';
import { ActiveRecallStage } from './stages/ActiveRecallStage';

export function WrongAnswerNotebookView() {
  const { state, resolveWrongAnswer, recordQuestionAttempt } = useLearning();
  const [filter, setFilter] = useState<'open' | 'recurring' | 'resolved' | 'all'>('open');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [practiceMode, setPracticeMode] = useState(false);

  const subjectById = useMemo(
    () => new Map(state.subjects.map((s) => [s.id, s.name])),
    [state.subjects]
  );
  const chapterById = useMemo(
    () => new Map(state.chapters.map((c) => [c.id, c.title])),
    [state.chapters]
  );

  const filtered = useMemo(() => {
    return state.wrongAnswers
      .filter((w) => {
        if (subjectFilter !== 'all' && w.subjectId !== subjectFilter) return false;
        if (filter === 'open') return !w.resolved;
        if (filter === 'recurring') return w.isRecurringWeakness && !w.resolved;
        if (filter === 'resolved') return w.resolved;
        return true;
      })
      .sort((a, b) => Number(b.isRecurringWeakness) - Number(a.isRecurringWeakness) || b.mistakeDate - a.mistakeDate);
  }, [state.wrongAnswers, filter, subjectFilter]);

  const practiceQuestions = useMemo<Question[]>(() => {
    const targetIds = new Set(filtered.map((w) => w.questionId));
    const found: Question[] = [];
    for (const ch of state.chapters) {
      for (const q of ch.questions) {
        if (targetIds.has(q.id)) found.push(q);
      }
    }
    // Synthesize fallback question if original was deleted
    for (const w of filtered) {
      if (!found.some((f) => f.id === w.questionId)) {
        found.push({
          id: w.questionId,
          chapterId: w.chapterId,
          subjectId: w.subjectId,
          type: 'short_answer',
          prompt: w.prompt,
          correctAnswer: w.correctAnswer,
          explanation: w.explanation,
          difficulty: 'medium',
          isVerified: true,
          isApproved: true,
        });
      }
    }
    return found;
  }, [filtered, state.chapters]);

  const recurringCount = state.wrongAnswers.filter((w) => w.isRecurringWeakness && !w.resolved).length;
  const openCount = state.wrongAnswers.filter((w) => !w.resolved).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#111827] dark:text-slate-100">
            Wrong Answer Notebook
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Every missed recall or exam item is tracked here. Repeated mistakes are automatically flagged as recurring weaknesses.
          </p>
        </div>
        {practiceMode ? (
          <button
            type="button"
            onClick={() => setPracticeMode(false)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Back to Notebook
          </button>
        ) : (
          <button
            type="button"
            disabled={practiceQuestions.length === 0}
            onClick={() => setPracticeMode(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1E3A5F] text-white dark:bg-[#5B9CF0] dark:text-[#0B111A] disabled:opacity-40 whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            Practice Mistakes ({practiceQuestions.length})
          </button>
        )}
      </div>

      {practiceMode ? (
        <ActiveRecallStage
          questions={practiceQuestions}
          modeLabel="Wrong Answer Drill"
          onAttempt={recordQuestionAttempt}
        />
      ) : (
        <>
          {/* Filter Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/70 w-fit">
              {(
                [
                  { id: 'open', label: `Open (${openCount})` },
                  { id: 'recurring', label: `Recurring (${recurringCount})` },
                  { id: 'resolved', label: 'Resolved' },
                  { id: 'all', label: 'All' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    filter === tab.id
                      ? 'bg-white dark:bg-[#121B28] text-[#111827] dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              aria-label="Filter mistakes by subject"
              className="w-full sm:w-52 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#121B28]"
            >
              <option value="all">All Subjects</option>
              {state.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No mistakes match the selected filter.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Any incorrect attempt in Active Recall or Examination Mode is automatically recorded here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((entry) => (
                <article
                  key={entry.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <div className="flex flex-wrap items-center gap-2">
                      <span>{subjectById.get(entry.subjectId) ?? 'General'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{chapterById.get(entry.chapterId) ?? 'Topic'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">Missed {entry.incorrectCount}×</span>
                      <span aria-hidden="true">·</span>
                      <span>{new Date(entry.mistakeDate).toLocaleDateString()}</span>
                    </div>
                    {entry.isRecurringWeakness && !entry.resolved && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#B91C1C] dark:text-[#F87171]">
                        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                        Recurring Weakness
                      </span>
                    )}
                  </div>

                  <h3 className="text-sm sm:text-base font-medium text-[#111827] dark:text-slate-100 leading-relaxed">
                    {entry.prompt}
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="rounded-lg bg-red-50/70 dark:bg-red-950/25 border border-red-200/70 dark:border-red-900 px-3 py-2">
                      <div className="font-medium text-[#991B1B] dark:text-[#FCA5A5]">Your Answer</div>
                      <div className="text-slate-800 dark:text-slate-200 mt-0.5">{entry.studentAnswer}</div>
                    </div>
                    <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/70 dark:border-emerald-900 px-3 py-2">
                      <div className="font-medium text-[#065F46] dark:text-[#6EE7B7]">Correct Answer</div>
                      <div className="text-slate-800 dark:text-slate-200 mt-0.5">{entry.correctAnswer}</div>
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {entry.explanation}
                  </p>

                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">
                      Next revision: {new Date(entry.nextRevisionAt).toLocaleDateString()}
                    </span>
                    <button
                      type="button"
                      onClick={() => resolveWrongAnswer(entry.id)}
                      className="inline-flex items-center gap-1.5 font-medium text-[#0D7A5F] dark:text-[#34D399] hover:underline cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      {entry.resolved ? 'Reopen entry' : 'Mark resolved'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
