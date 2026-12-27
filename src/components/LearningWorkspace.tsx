import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { useLearning } from '../context/LearningContext';
import { buildInterleavedQuiz, classifyMastery } from '../engine/adaptive';
import { formatInterval } from '../engine/spacedRepetition';
import { TimeCategory } from '../engine/types';
import { MasteryLabel } from './ui/MasteryLabel';
import { InteractiveVisuals } from './visuals/InteractiveVisuals';
import { MemoryOptimizationStage } from './stages/MemoryOptimizationStage';
import { ActiveRecallStage } from './stages/ActiveRecallStage';

const STAGES = [
  { id: 1, title: 'Intro', timeCategory: 'reading' as TimeCategory },
  { id: 2, title: 'Chunks', timeCategory: 'reading' as TimeCategory },
  { id: 3, title: 'Visuals', timeCategory: 'reading' as TimeCategory },
  { id: 4, title: 'Memory', timeCategory: 'revising' as TimeCategory },
  { id: 5, title: 'Active Recall', timeCategory: 'retrieving' as TimeCategory },
  { id: 6, title: 'Schedule', timeCategory: 'revising' as TimeCategory },
  { id: 7, title: 'Interleaved', timeCategory: 'retrieving' as TimeCategory },
  { id: 8, title: 'Assessment', timeCategory: 'testing' as TimeCategory },
];

interface LearningWorkspaceProps {
  chapterId: string;
  initialStage?: number;
  onBack: () => void;
  onStartTopicExam: (chapterId: string) => void;
  onNavigateRevision: () => void;
}

export function LearningWorkspace({
  chapterId,
  initialStage = 1,
  onBack,
  onStartTopicExam,
  onNavigateRevision,
}: LearningWorkspaceProps) {
  const {
    state,
    setLastSession,
    markChunkComplete,
    markStageComplete,
    recordQuestionAttempt,
    saveFeynmanSubmission,
    logStudyTime,
  } = useLearning();

  const [stage, setStage] = useState(Math.min(8, Math.max(1, initialStage)));
  const [chunkIdx, setChunkIdx] = useState(0);
  const [expandDetail, setExpandDetail] = useState(false);
  const stageEnteredRef = useRef<number>(Date.now());
  const prevStageRef = useRef<number>(stage);

  const chapter = state.chapters.find((c) => c.id === chapterId);
  const subject = state.subjects.find((s) => s.id === chapter?.subjectId);
  const mastery = chapter ? state.mastery[chapter.id] : undefined;

  // Record active study time cleanly when switching stages or leaving
  useEffect(() => {
    if (!chapter) return;
    setLastSession(chapter.id, stage);

    const prevStage = prevStageRef.current;
    if (prevStage !== stage) {
      const elapsedSec = Math.floor((Date.now() - stageEnteredRef.current) / 1000);
      const cat = STAGES.find((s) => s.id === prevStage)?.timeCategory ?? 'reading';
      if (elapsedSec >= 5) {
        logStudyTime(cat, elapsedSec, { subjectId: chapter.subjectId, chapterId: chapter.id });
      }
      stageEnteredRef.current = Date.now();
      prevStageRef.current = stage;
    }
  }, [stage, chapter?.id]);

  useEffect(() => {
    return () => {
      if (!chapter) return;
      const elapsedSec = Math.floor((Date.now() - stageEnteredRef.current) / 1000);
      const cat = STAGES.find((s) => s.id === prevStageRef.current)?.timeCategory ?? 'reading';
      if (elapsedSec >= 5) {
        logStudyTime(cat, elapsedSec, { subjectId: chapter.subjectId, chapterId: chapter.id });
      }
    };
  }, [chapter?.id]);

  const interleavedQuestions = useMemo(
    () => buildInterleavedQuiz(state.chapters, 8),
    [state.chapters]
  );

  const chapterCards = useMemo(
    () => state.flashcards.filter((f) => f.chapterId === chapterId),
    [state.flashcards, chapterId]
  );

  if (!chapter) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400 hover:text-[#111827] dark:hover:text-slate-100 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Back to syllabus
        </button>
        <p className="text-sm text-slate-500">Chapter not found.</p>
      </div>
    );
  }

  const activeChunk = chapter.chunks[chunkIdx];
  const approvedQuestions = chapter.questions.filter((q) => q.isApproved);
  const completedChunks = mastery?.completedChunkIds ?? [];
  const completedStages = mastery?.completedStages ?? [];
  const currentStatus = mastery ? classifyMastery(mastery) : 'not_started';

  const goStage = (next: number) => {
    markStageComplete(chapter.id, stage);
    setStage(next);
    setExpandDetail(false);
  };

  return (
    <div className="space-y-6">
      {/* Chapter Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-[#111827] dark:hover:text-slate-100 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            {subject?.name ?? 'Syllabus'}
          </button>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#111827] dark:text-slate-100">
            {chapter.title}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <MasteryLabel status={currentStatus} />
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{chapter.chunks.length} chunks</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{approvedQuestions.length} recall questions</span>
            {chapter.isSample && (
              <>
                <span aria-hidden="true">·</span>
                <span>Sample Content</span>
              </>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onStartTopicExam(chapter.id)}
          className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Launch Timed Test
        </button>
      </div>

      {/* 8-Stage Learning Stepper */}
      <nav
        aria-label="Learning stages"
        className="flex gap-1.5 overflow-x-auto pb-1 border-b border-slate-200 dark:border-slate-800"
      >
        {STAGES.map((st) => {
          const active = st.id === stage;
          const done = completedStages.includes(st.id);
          return (
            <button
              key={st.id}
              type="button"
              onClick={() => setStage(st.id)}
              className={`px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
                active
                  ? 'border-[#1E3A5F] text-[#1E3A5F] dark:border-[#5B9CF0] dark:text-[#7BB4F8]'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-[#111827] dark:hover:text-slate-200'
              }`}
            >
              <span className="font-mono tabular-nums">{st.id}.</span>
              <span>{st.title}</span>
              {done && <CheckCircle2 className="w-3.5 h-3.5 text-[#0D7A5F] dark:text-[#34D399]" aria-hidden="true" />}
            </button>
          );
        })}
      </nav>

      {/* Stage 1: Introduction */}
      {stage === 1 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-6 lg:p-8 space-y-6">
          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Stage 1 · Orientation</div>
            <h2 className="text-xl font-semibold text-[#111827] dark:text-slate-100">Chapter Overview</h2>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed max-w-3xl">
              {chapter.introduction.overview}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 border-t border-slate-100 dark:border-slate-800">
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-[#111827] dark:text-slate-100">What You Will Learn</h3>
              <ul className="space-y-1.5 text-sm text-slate-600 dark:text-slate-300">
                {chapter.introduction.whatYouWillLearn.length > 0 ? (
                  chapter.introduction.whatYouWillLearn.map((item, i) => <li key={i}>• {item}</li>)
                ) : (
                  <li className="text-xs text-slate-400">Defined across chapter chunks.</li>
                )}
              </ul>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-[#111827] dark:text-slate-100">Prerequisites</h3>
              <ul className="space-y-1.5 text-sm text-slate-600 dark:text-slate-300">
                {chapter.introduction.prerequisites.length > 0 ? (
                  chapter.introduction.prerequisites.map((item, i) => <li key={i}>• {item}</li>)
                ) : (
                  <li className="text-xs text-slate-400">No prerequisites required.</li>
                )}
              </ul>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-[#111827] dark:text-slate-100">Learning Objectives</h3>
              <ul className="space-y-1.5 text-sm text-slate-600 dark:text-slate-300">
                {chapter.introduction.objectives.length > 0 ? (
                  chapter.introduction.objectives.map((item, i) => <li key={i}>• {item}</li>)
                ) : (
                  <li className="text-xs text-slate-400">Recall key verified facts accurately under exam timing.</li>
                )}
              </ul>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={() => goStage(2)}
              className="px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#1E3A5F] text-white dark:bg-[#5B9CF0] dark:text-[#0B111A] cursor-pointer"
            >
              Start Chunk Learning →
            </button>
          </div>
        </div>
      )}

      {/* Stage 2: Chunk-Based Learning */}
      {stage === 2 && activeChunk && (
        <div className="space-y-5">
          {/* Chunk Selector Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {chapter.chunks.map((c, i) => {
                const done = completedChunks.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setChunkIdx(i);
                      setExpandDetail(false);
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors flex items-center gap-1.5 cursor-pointer ${
                      i === chunkIdx
                        ? 'bg-[#1E3A5F] text-white border-[#1E3A5F] dark:bg-[#5B9CF0] dark:text-[#0B111A] dark:border-[#5B9CF0]'
                        : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span className="font-mono">{i + 1}</span>
                    <span className="max-w-[160px] truncate">{c.title}</span>
                    {done && <CheckCircle2 className="w-3 h-3" />}
                  </button>
                );
              })}
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {completedChunks.filter((id) => chapter.chunks.some((c) => c.id === id)).length} / {chapter.chunks.length} completed
            </div>
          </div>

          <article className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-6 lg:p-8 space-y-6">
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Chunk {chunkIdx + 1} of {chapter.chunks.length}
              </div>
              <h2 className="font-display text-2xl font-semibold text-[#111827] dark:text-slate-100">
                {activeChunk.title}
              </h2>
              <p className="text-sm font-medium text-[#1E3A5F] dark:text-[#7BB4F8]">{activeChunk.summary}</p>
            </div>

            <p className="text-[15px] text-slate-700 dark:text-slate-300 leading-relaxed max-w-3xl">
              {activeChunk.body}
            </p>

            {/* Verified Source Facts */}
            {activeChunk.verifiedFacts.length > 0 && (
              <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <h3 className="text-xs font-semibold text-[#0D7A5F] dark:text-[#34D399]">
                  Verified Key Facts (Source Grounded)
                </h3>
                <ul className="space-y-2 text-sm text-[#111827] dark:text-slate-200">
                  {activeChunk.verifiedFacts.map((fact, idx) => (
                    <li key={idx} className="pb-2 border-b last:border-b-0 border-slate-100 dark:border-slate-800/70">
                      {fact}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Highlighted Keywords/Dates/Articles */}
            {activeChunk.highlights.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
                {activeChunk.highlights.map((hl, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg bg-[#F7F8FA] dark:bg-[#0B111A] border border-slate-200 dark:border-slate-800 p-3 space-y-1"
                  >
                    <div className="text-xs font-mono font-semibold text-[#1E3A5F] dark:text-[#7BB4F8]">
                      {hl.term}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-400">{hl.definition}</div>
                  </div>
                ))}
              </div>
            )}

            {/* Explanatory framing clearly separated from source facts */}
            {activeChunk.explanatoryNote && (
              <div className="rounded-lg bg-slate-50 dark:bg-[#0B111A]/60 border border-slate-200 dark:border-slate-800 p-4 space-y-1">
                <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Explanatory Note (Separate from Verified Facts)
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {activeChunk.explanatoryNote}
                </p>
              </div>
            )}

            {/* Expandable Deeper Context */}
            {activeChunk.expandableDetail && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setExpandDetail((v) => !v)}
                  aria-expanded={expandDetail}
                  className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/30 cursor-pointer"
                >
                  <span>{activeChunk.expandableDetail.label}</span>
                  {expandDetail ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </button>
                {expandDetail && (
                  <div className="px-4 pb-3 pt-1 text-sm text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800">
                    {activeChunk.expandableDetail.content}
                  </div>
                )}
              </div>
            )}

            {/* Comparison Table */}
            {activeChunk.comparisonTable && (
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 dark:bg-[#0B111A] text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <tr>
                      {activeChunk.comparisonTable.columns.map((col, idx) => (
                        <th key={idx} className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {activeChunk.comparisonTable.rows.map((row, idx) => (
                      <tr key={idx}>
                        <td className="px-4 py-2.5 font-medium text-[#111827] dark:text-slate-100">{row.feature}</td>
                        {row.values.map((val, vi) => (
                          <td key={vi} className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                            {val}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                disabled={chunkIdx === 0}
                onClick={() => setChunkIdx((i) => Math.max(0, i - 1))}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
              >
                ← Previous Chunk
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => markChunkComplete(chapter.id, activeChunk.id)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-[#0D7A5F] text-[#0D7A5F] dark:border-[#34D399] dark:text-[#34D399] cursor-pointer"
                >
                  {completedChunks.includes(activeChunk.id) ? 'Chunk Completed' : 'Mark Chunk Done'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    markChunkComplete(chapter.id, activeChunk.id);
                    if (chunkIdx + 1 < chapter.chunks.length) {
                      setChunkIdx((i) => i + 1);
                      setExpandDetail(false);
                    } else {
                      goStage(3);
                    }
                  }}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#1E3A5F] text-white dark:bg-[#5B9CF0] dark:text-[#0B111A] cursor-pointer"
                >
                  {chunkIdx + 1 < chapter.chunks.length ? 'Next Chunk →' : 'Continue to Visuals →'}
                </button>
              </div>
            </div>
          </article>
        </div>
      )}

      {/* Stage 3: Interactive Visual Learning */}
      {stage === 3 && (
        <div className="space-y-5">
          <InteractiveVisuals visuals={chapter.visuals} />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => goStage(4)}
              className="px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#1E3A5F] text-white dark:bg-[#5B9CF0] dark:text-[#0B111A] cursor-pointer"
            >
              Proceed to Memory Tools →
            </button>
          </div>
        </div>
      )}

      {/* Stage 4: Memory Optimization */}
      {stage === 4 && (
        <div className="space-y-5">
          <MemoryOptimizationStage
            chapter={chapter}
            savedSubmission={state.feynmanSubmissions[chapter.id]}
            onSaveFeynman={saveFeynmanSubmission}
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => goStage(5)}
              className="px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#1E3A5F] text-white dark:bg-[#5B9CF0] dark:text-[#0B111A] cursor-pointer"
            >
              Start Active Recall →
            </button>
          </div>
        </div>
      )}

      {/* Stage 5: Active Recall */}
      {stage === 5 && (
        <div className="space-y-5">
          <ActiveRecallStage
            questions={approvedQuestions}
            modeLabel="Chapter Active Recall"
            onAttempt={recordQuestionAttempt}
            onComplete={() => markStageComplete(chapter.id, 5)}
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => goStage(6)}
              className="px-5 py-2.5 text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              View Spaced Schedule →
            </button>
          </div>
        </div>
      )}

      {/* Stage 6: Spaced Repetition Schedule */}
      {stage === 6 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-6 space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-[#111827] dark:text-slate-100">
              Adaptive Spaced Repetition Schedule
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Initial review ladder: 1 day → 3 days → 7 days → 14 days → 30 days. Intervals shorten automatically on misses or low confidence.
            </p>
          </div>

          {chapterCards.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No flashcards linked to this chapter yet.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {chapterCards.map((fc) => {
                const isDue = fc.nextReviewAt <= Date.now();
                return (
                  <div key={fc.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#111827] dark:text-slate-100">{fc.front}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        Reps: {fc.repetitions} · Lapses: {fc.lapses} · Interval: {formatInterval(fc.intervalDays)} · Ease: {fc.easeFactor.toFixed(2)}
                      </div>
                    </div>
                    <span className={`text-xs font-medium shrink-0 ${isDue ? 'text-[#B45309] dark:text-[#FBBF24]' : 'text-[#0D7A5F] dark:text-[#34D399]'}`}>
                      {isDue ? 'Due now' : `Next in ${formatInterval(Math.max(1, Math.round((fc.nextReviewAt - Date.now()) / (24 * 3600 * 1000))))}`}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onNavigateRevision}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Open Full Revision Queue
            </button>
            <button
              type="button"
              onClick={() => goStage(7)}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#1E3A5F] text-white dark:bg-[#5B9CF0] dark:text-[#0B111A] cursor-pointer"
            >
              Try Interleaved Practice →
            </button>
          </div>
        </div>
      )}

      {/* Stage 7: Interleaved Practice */}
      {stage === 7 && (
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B111A]/60 px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
            Interleaved Practice mixes questions from multiple subjects (Polity, History, Science, Geography) to train exam-style topic switching.
          </div>
          <ActiveRecallStage
            questions={interleavedQuestions}
            modeLabel="Interleaved Mixed Practice"
            onAttempt={recordQuestionAttempt}
            onComplete={() => markStageComplete(chapter.id, 7)}
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => goStage(8)}
              className="px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#1E3A5F] text-white dark:bg-[#5B9CF0] dark:text-[#0B111A] cursor-pointer"
            >
              Go to Chapter Assessment →
            </button>
          </div>
        </div>
      )}

      {/* Stage 8: Assessment */}
      {stage === 8 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-6 space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-[#111827] dark:text-slate-100">
              Chapter Assessment Options
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Evaluate long-term recall under timed examination conditions with negative marking.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="text-sm font-semibold text-[#111827] dark:text-slate-100">Chapter-Level Timed Test</div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                All approved questions from {chapter.title} in authentic CBT exam mode (+2 / -0.5).
              </p>
              <button
                type="button"
                onClick={() => onStartTopicExam(chapter.id)}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#1E3A5F] text-white dark:bg-[#5B9CF0] dark:text-[#0B111A] cursor-pointer"
              >
                Start Chapter Exam
              </button>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="text-sm font-semibold text-[#111827] dark:text-slate-100">Difficult Questions Drill</div>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {chapter.questions.filter((q) => q.isDifficult || q.difficulty === 'hard').length} flagged / hard question(s) in this chapter.
              </p>
              <button
                type="button"
                onClick={() => setStage(5)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Review in Recall Mode
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
