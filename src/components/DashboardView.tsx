import { useMemo } from 'react';
import {
  ArrowRight,
  Clock,
  Flame,
  Layers,
  Play,
  RotateCcw,
  Target,
} from 'lucide-react';
import {
  classifyMastery,
  computeSubjectStats,
  recommendNextTopics,
  todayKey,
} from '../engine/adaptive';
import { formatInterval, getDueFlashcards, getUpcomingFlashcards } from '../engine/spacedRepetition';
import { useLearning } from '../context/LearningContext';
import { formatMinutes, MasteryLabel } from './ui/MasteryLabel';

interface DashboardViewProps {
  onOpenChapter: (chapterId: string, stage?: number) => void;
  onNavigate: (view: string) => void;
}

export function DashboardView({ onOpenChapter, onNavigate }: DashboardViewProps) {
  const { state } = useLearning();
  const now = Date.now();
  const today = todayKey(now);

  const stats = useMemo(() => {
    const totalChapters = state.chapters.length;
    const completedChapters = state.chapters.filter((ch) => {
      const m = state.mastery[ch.id];
      if (!m) return false;
      const st = classifyMastery(m, now);
      return st === 'strong' || st === 'mastered';
    }).length;
    const remainingChapters = Math.max(0, totalChapters - completedChapters);
    const completionPct = totalChapters > 0 ? Math.round((completedChapters / totalChapters) * 100) : 0;

    const totalStudySeconds = state.timeLogs.reduce((sum, l) => sum + l.seconds, 0);
    const todayLogs = state.timeLogs.filter((l) => l.date === today);
    const todayMinutes = Math.round(todayLogs.reduce((sum, l) => sum + l.seconds, 0) / 60);
    const todayRevisedCards = todayLogs
      .filter((l) => l.category === 'revising')
      .reduce((sum, l) => sum + (l.questionsCount ?? 0), 0);
    const todayQuestions = todayLogs.reduce((sum, l) => sum + (l.questionsCount ?? 0), 0);
    const todayCorrect = todayLogs.reduce((sum, l) => sum + (l.correctCount ?? 0), 0);
    const todayAccuracy = todayQuestions > 0 ? Math.round((todayCorrect / todayQuestions) * 100) : null;

    const masteryValues = Object.values(state.mastery);
    const totalAttempts = masteryValues.reduce((s, m) => s + m.totalAttempts, 0);
    const correctAttempts = masteryValues.reduce((s, m) => s + m.correctAttempts, 0);
    const overallRecall = totalAttempts > 0 ? Math.round((correctAttempts / totalAttempts) * 100) : 0;

    const subjectStats = computeSubjectStats(state.subjects, state.chapters, state.mastery)
      .filter((s) => s.totalAttempts > 0)
      .sort((a, b) => a.avgAccuracy - b.avgAccuracy);

    const weakestSubjects = subjectStats.slice(0, 2);
    const strongestSubjects = [...subjectStats].sort((a, b) => b.avgAccuracy - a.avgAccuracy).slice(0, 2);

    const dueCards = getDueFlashcards(state.flashcards, now);
    const upcomingCards = getUpcomingFlashcards(state.flashcards, now, 7);
    const recommendations = recommendNextTopics(
      state.chapters,
      state.mastery,
      state.wrongAnswers,
      state.flashcards,
      now
    );

    const dueTopics = state.chapters
      .filter((ch) => {
        const m = state.mastery[ch.id];
        const hasDueCard = dueCards.some((c) => c.chapterId === ch.id);
        return hasDueCard || (m?.nextRevisionAt !== undefined && m.nextRevisionAt <= now);
      })
      .map((ch) => ({
        chapter: ch,
        dueCardCount: dueCards.filter((c) => c.chapterId === ch.id).length,
        status: state.mastery[ch.id] ? classifyMastery(state.mastery[ch.id], now) : 'not_started' as const,
      }));

    return {
      totalChapters,
      completedChapters,
      remainingChapters,
      completionPct,
      totalStudySeconds,
      todayMinutes,
      todayRevisedCards,
      todayQuestions,
      todayAccuracy,
      overallRecall,
      weakestSubjects,
      strongestSubjects,
      dueCards,
      upcomingCards,
      recommendations,
      dueTopics,
    };
  }, [state, now, today]);

  const continueChapter =
    state.chapters.find((c) => c.id === state.lastChapterId) ??
    state.chapters[0];
  const continueStage = state.lastStage ?? 2;

  const subjectById = useMemo(
    () => new Map(state.subjects.map((s) => [s.id, s.name])),
    [state.subjects]
  );

  const unresolvedMistakes = state.wrongAnswers.filter((w) => !w.resolved).length;
  const learnPct = Math.min(100, Math.round((stats.todayMinutes / state.dailyGoals.learningMinutesTarget) * 100));
  const revPct = Math.min(100, Math.round((stats.todayRevisedCards / state.dailyGoals.revisionCardsTarget) * 100));

  return (
    <div className="space-y-8">
      {/* Primary Hero Anchor — Single clear focal action */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-6 lg:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            SSC CGL GK/GS Workspace · Adaptive Retention Schedule
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#111827] dark:text-slate-100">
            {continueChapter
              ? `Resume: ${continueChapter.title}`
              : 'Build your SSC CGL study library'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {continueChapter
              ? `${subjectById.get(continueChapter.subjectId) ?? 'General'} · Stage ${continueStage} of 8${continueChapter.isSample ? ' · Sample Content' : ''}`
              : 'Upload your notes, PDFs, or question banks in Content Studio to generate structured lessons and recall drills.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {continueChapter ? (
            <button
              type="button"
              onClick={() => onOpenChapter(continueChapter.id, continueStage)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#1E3A5F] text-white hover:bg-[#162C49] dark:bg-[#5B9CF0] dark:text-[#0B111A] dark:hover:bg-[#7BB4F8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              Continue Learning
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('studio')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#1E3A5F] text-white hover:bg-[#162C49] dark:bg-[#5B9CF0] dark:text-[#0B111A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Upload Notes
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('revision')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            Revise Due ({stats.dueCards.length})
          </button>
        </div>
      </section>

      {/* Core KPI Row — Full-width strip, tabular numerals, single hairline borders */}
      <section aria-label="Study summary metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-5 space-y-2">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Syllabus Completion</div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-[#111827] dark:text-slate-100">
            {stats.completionPct}%
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-[#1E3A5F] dark:bg-[#5B9CF0] transition-all"
              style={{ width: `${stats.completionPct}%` }}
            />
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {stats.completedChapters} completed · {stats.remainingChapters} remaining
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-5 space-y-2">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Retention & Recall</div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-[#111827] dark:text-slate-100">
            {stats.overallRecall}%
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {stats.dueCards.length} pending flashcards
          </div>
          <div className="text-xs text-[#B91C1C] dark:text-[#F87171] tabular-nums">
            {unresolvedMistakes} open mistake{unresolvedMistakes === 1 ? '' : 's'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Current Streak</span>
            <Flame className="w-4 h-4 text-[#B45309] dark:text-[#FBBF24]" aria-hidden="true" />
          </div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-[#111827] dark:text-slate-100">
            {state.streakDays} day{state.streakDays === 1 ? '' : 's'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Total study time: {formatMinutes(stats.totalStudySeconds)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Daily Summary</span>
            <Target className="w-4 h-4 text-[#0D7A5F] dark:text-[#34D399]" aria-hidden="true" />
          </div>
          <div className="font-mono text-2xl font-semibold tabular-nums text-[#111827] dark:text-slate-100">
            {stats.todayMinutes}m
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {stats.todayQuestions} questions · {stats.todayAccuracy !== null ? `${stats.todayAccuracy}% accuracy` : 'No quiz yet'}
          </div>
        </div>
      </section>

      {/* Main Split: Today's Revision + Daily Targets & Adaptive Recommendations */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <section className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28]">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-[#111827] dark:text-slate-100">
                Today&apos;s Revision
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Topics automatically flagged due by the spaced repetition engine
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('revision')}
              className="text-xs font-medium text-[#1E3A5F] dark:text-[#7BB4F8] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open queue →
            </button>
          </div>

          {stats.dueTopics.length === 0 ? (
            <div className="px-6 py-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                All scheduled revisions are caught up.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Continue studying a new chapter or launch an interleaved mixed-subject quiz.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {stats.dueTopics.map(({ chapter, dueCardCount, status }) => (
                <div
                  key={chapter.id}
                  className="px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="text-sm font-medium text-[#111827] dark:text-slate-100 truncate">
                      {chapter.title}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{subjectById.get(chapter.subjectId) ?? 'General'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{dueCardCount} flashcard{dueCardCount === 1 ? '' : 's'} due</span>
                      <span aria-hidden="true">·</span>
                      <MasteryLabel status={status} />
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenChapter(chapter.id, 5)}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                    >
                      Active Recall
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('revision')}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#1E3A5F] text-white hover:bg-[#162C49] dark:bg-[#5B9CF0] dark:text-[#0B111A] whitespace-nowrap cursor-pointer"
                    >
                      Revise
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Adaptive Recommended Next Queue */}
          <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 rounded-b-xl">
            <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-3">
              Adaptive Study Recommendations
            </h3>
            <div className="space-y-2.5">
              {stats.recommendations.slice(0, 3).map((rec, idx) => (
                <button
                  key={rec.chapterId}
                  type="button"
                  onClick={() => onOpenChapter(rec.chapterId, 1)}
                  className="w-full text-left flex items-center justify-between gap-3 py-2 border-b last:border-b-0 border-slate-200/70 dark:border-slate-800/80 hover:opacity-80 transition-opacity cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#111827] dark:text-slate-100 truncate">
                      0{idx + 1}. {rec.title}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {rec.reason}
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Right Column: Daily Targets, Subject Strength/Weakness, Upcoming */}
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-5 space-y-4">
            <h2 className="text-base font-semibold text-[#111827] dark:text-slate-100">Daily Targets</h2>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-300">Learning Time</span>
                  <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                    {stats.todayMinutes} / {state.dailyGoals.learningMinutesTarget}m
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full bg-[#1E3A5F] dark:bg-[#5B9CF0]" style={{ width: `${learnPct}%` }} />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-300">Flashcards Revised</span>
                  <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                    {stats.todayRevisedCards} / {state.dailyGoals.revisionCardsTarget}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div className="h-full bg-[#0D7A5F] dark:bg-[#34D399]" style={{ width: `${revPct}%` }} />
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-5 space-y-4">
            <h2 className="text-base font-semibold text-[#111827] dark:text-slate-100">Subject Balance</h2>
            <div className="space-y-3">
              <div>
                <div className="text-xs font-medium text-[#B91C1C] dark:text-[#F87171] mb-1.5">
                  Needs Focus (Weakest)
                </div>
                {stats.weakestSubjects.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">Attempt quizzes to identify weak subjects.</p>
                ) : (
                  <div className="space-y-1.5">
                    {stats.weakestSubjects.map((s) => (
                      <div key={s.subjectId} className="flex items-center justify-between text-sm">
                        <span className="text-slate-700 dark:text-slate-200">{s.name}</span>
                        <span className="font-mono text-xs tabular-nums text-[#B91C1C] dark:text-[#F87171]">
                          {s.avgAccuracy}%
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="text-xs font-medium text-[#0D7A5F] dark:text-[#34D399] mb-1.5">
                  Strongest Subjects
                </div>
                {stats.strongestSubjects.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">No recall history yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {stats.strongestSubjects.map((s) => (
                      <div key={s.subjectId} className="flex items-center justify-between text-sm">
                        <span className="text-slate-700 dark:text-slate-200">{s.name}</span>
                        <span className="font-mono text-xs tabular-nums text-[#0D7A5F] dark:text-[#34D399]">
                          {s.avgAccuracy}%
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#111827] dark:text-slate-100">Upcoming Reviews</h2>
              <Clock className="w-4 h-4 text-slate-400" aria-hidden="true" />
            </div>
            {stats.upcomingCards.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">No upcoming cards scheduled in the next 7 days.</p>
            ) : (
              <div className="space-y-2.5">
                {stats.upcomingCards.slice(0, 4).map((card) => {
                  const daysAway = Math.max(1, Math.round((card.nextReviewAt - now) / (24 * 3600 * 1000)));
                  return (
                    <div key={card.id} className="flex items-start justify-between gap-2 text-xs">
                      <span className="text-slate-700 dark:text-slate-300 line-clamp-1">{card.front}</span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                        in {formatInterval(daysAway)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            <button
              type="button"
              onClick={() => onNavigate('exam')}
              className="w-full mt-2 inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
              Launch Mixed Practice / Exam
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
