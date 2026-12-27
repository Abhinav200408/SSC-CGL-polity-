import { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Flag, RotateCcw } from 'lucide-react';
import { useLearning } from '../context/LearningContext';
import { buildInterleavedQuiz, scoreExamAttempt } from '../engine/adaptive';
import { ExamAttempt, Question } from '../engine/types';

interface ExamModeViewProps {
  initialChapterId?: string | null;
  onClearInitial?: () => void;
}

type ExamMode = 'topic' | 'subject' | 'mixed' | 'full_mock';

export function ExamModeView({ initialChapterId, onClearInitial }: ExamModeViewProps) {
  const { state, recordExamAttempt } = useLearning();

  // Setup state
  const [mode, setMode] = useState<ExamMode>(initialChapterId ? 'topic' : 'mixed');
  const [chapterId, setChapterId] = useState(initialChapterId ?? state.chapters[0]?.id ?? '');
  const [subjectId, setSubjectId] = useState(state.subjects[2]?.id ?? state.subjects[0]?.id ?? '');
  const [durationMins, setDurationMins] = useState(10);
  const [positiveMark, setPositiveMark] = useState(2);
  const [negativeMark, setNegativeMark] = useState(0.5);

  // Active exam state
  const [status, setStatus] = useState<'setup' | 'running' | 'result'>('setup');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string | null>>({});
  const [markedReview, setMarkedReview] = useState<Record<string, boolean>>({});
  const [timeLeftSec, setTimeLeftSec] = useState(600);
  const [result, setResult] = useState<ExamAttempt | null>(null);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);

  const startedAtRef = useRef<number>(Date.now());
  const qEnteredRef = useRef<number>(Date.now());
  const timePerQRef = useRef<Record<string, number>>({});

  useEffect(() => {
    if (initialChapterId) {
      setMode('topic');
      setChapterId(initialChapterId);
      onClearInitial?.();
    }
  }, [initialChapterId]);

  const pool = useMemo(() => {
    const isSelectable = (q: Question) => q.isApproved && q.options && q.options.length >= 2 && q.type !== 'chronological';
    if (mode === 'topic') {
      return state.chapters
        .find((c) => c.id === chapterId)
        ?.questions.filter(isSelectable) ?? [];
    }
    if (mode === 'subject') {
      return state.chapters
        .filter((c) => c.subjectId === subjectId)
        .flatMap((c) => c.questions.filter(isSelectable));
    }
    const target = mode === 'full_mock' ? 25 : 10;
    return buildInterleavedQuiz(state.chapters, target).filter(isSelectable);
  }, [mode, chapterId, subjectId, state.chapters]);

  const submitExam = () => {
    const now = Date.now();
    const curQ = questions[currentIdx];
    if (curQ) {
      timePerQRef.current[curQ.id] =
        (timePerQRef.current[curQ.id] ?? 0) + Math.max(1, Math.round((now - qEnteredRef.current) / 1000));
    }
    const summary = scoreExamAttempt(questions, answers, timePerQRef.current, positiveMark, negativeMark);
    const attempt: ExamAttempt = {
      id: `exam-${now.toString(36)}`,
      mode,
      title:
        mode === 'topic'
          ? state.chapters.find((c) => c.id === chapterId)?.title ?? 'Topic Test'
          : mode === 'subject'
          ? `${state.subjects.find((s) => s.id === subjectId)?.name ?? 'Subject'} Test`
          : mode === 'full_mock'
          ? 'Full SSC CGL GK/GS Mock'
          : 'Mixed GK/GS Practice Test',
      startedAt: startedAtRef.current,
      completedAt: now,
      durationSeconds: Math.max(1, Math.round((now - startedAtRef.current) / 1000)),
      totalQuestions: questions.length,
      attempted: summary.attempted,
      correct: summary.correct,
      incorrect: summary.incorrect,
      skipped: summary.skipped,
      positiveMark,
      negativeMark,
      score: summary.score,
      maxScore: summary.maxScore,
      accuracyPercent: summary.accuracyPercent,
      questionBreakdown: summary.breakdown,
    };
    recordExamAttempt(attempt);
    setResult(attempt);
    setShowSubmitConfirm(false);
    setStatus('result');
  };

  // Countdown timer
  useEffect(() => {
    if (status !== 'running') return;
    const id = window.setInterval(() => {
      setTimeLeftSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          submitExam();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [status, questions, answers]);

  const startExam = () => {
    if (pool.length === 0) return;
    setQuestions(pool);
    setAnswers({});
    setMarkedReview({});
    setCurrentIdx(0);
    setTimeLeftSec(durationMins * 60);
    startedAtRef.current = Date.now();
    qEnteredRef.current = Date.now();
    timePerQRef.current = {};
    setResult(null);
    setStatus('running');
  };

  const jumpQuestion = (nextIdx: number) => {
    const curQ = questions[currentIdx];
    const now = Date.now();
    if (curQ) {
      timePerQRef.current[curQ.id] =
        (timePerQRef.current[curQ.id] ?? 0) + Math.max(1, Math.round((now - qEnteredRef.current) / 1000));
    }
    qEnteredRef.current = now;
    setCurrentIdx(nextIdx);
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (status === 'setup') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#111827] dark:text-slate-100">
            Examination Mode
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Simulate SSC CGL computer-based testing conditions — zero explanations or hints until submission.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-6 lg:p-8 space-y-6 max-w-3xl">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">Test Format</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { id: 'topic', label: 'Topic Test' },
                  { id: 'subject', label: 'Subject Test' },
                  { id: 'mixed', label: 'Mixed GK/GS' },
                  { id: 'full_mock', label: 'Full Mock' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`px-3 py-2.5 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                    mode === m.id
                      ? 'bg-[#1E3A5F] text-white border-[#1E3A5F] dark:bg-[#5B9CF0] dark:text-[#0B111A] dark:border-[#5B9CF0]'
                      : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {mode === 'topic' && (
            <div className="space-y-1">
              <label htmlFor="exam-topic" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Select Chapter
              </label>
              <select
                id="exam-topic"
                value={chapterId}
                onChange={(e) => setChapterId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B111A]"
              >
                {state.chapters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {mode === 'subject' && (
            <div className="space-y-1">
              <label htmlFor="exam-subj" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Select Subject
              </label>
              <select
                id="exam-subj"
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B111A]"
              >
                {state.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label htmlFor="exam-duration" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Duration (minutes)
              </label>
              <input
                id="exam-duration"
                type="number"
                min={1}
                max={120}
                value={durationMins}
                onChange={(e) => setDurationMins(Math.max(1, Number(e.target.value)))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B111A]"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="exam-pos" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Marks per Correct
              </label>
              <input
                id="exam-pos"
                type="number"
                step="0.5"
                min={0.5}
                value={positiveMark}
                onChange={(e) => setPositiveMark(Math.max(0.5, Number(e.target.value)))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B111A]"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="exam-neg" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Negative Marking
              </label>
              <input
                id="exam-neg"
                type="number"
                step="0.25"
                min={0}
                value={negativeMark}
                onChange={(e) => setNegativeMark(Math.max(0, Number(e.target.value)))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B111A]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
              {pool.length} eligible MCQ / True-False question{pool.length === 1 ? '' : 's'} ready
            </div>
            <button
              type="button"
              disabled={pool.length === 0}
              onClick={startExam}
              className="px-6 py-2.5 text-sm font-semibold rounded-lg bg-[#1E3A5F] text-white dark:bg-[#5B9CF0] dark:text-[#0B111A] disabled:opacity-40 cursor-pointer"
            >
              Start Examination
            </button>
          </div>
        </div>

        {/* Past Attempts */}
        {state.examAttempts.length > 0 && (
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] overflow-hidden max-w-3xl">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-[#111827] dark:text-slate-100">Recent Attempts</h2>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {state.examAttempts.slice(0, 6).map((a) => (
                <div key={a.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-medium text-[#111827] dark:text-slate-100">{a.title}</div>
                    <div className="text-slate-500 dark:text-slate-400 tabular-nums">
                      {new Date(a.completedAt).toLocaleDateString()} · {a.correct}C / {a.incorrect}W / {a.skipped}S
                    </div>
                  </div>
                  <div className="font-mono font-semibold tabular-nums text-[#1E3A5F] dark:text-[#7BB4F8]">
                    {a.score} / {a.maxScore}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  if (status === 'result' && result) {
    return (
      <div className="space-y-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-6 lg:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs text-slate-500 dark:text-slate-400">Exam Performance Analysis</div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#111827] dark:text-slate-100">
              {result.title}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Scheme: +{result.positiveMark} correct / −{result.negativeMark} wrong · Time: {formatTimer(result.durationSeconds)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setStatus('setup')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1E3A5F] text-white dark:bg-[#5B9CF0] dark:text-[#0B111A] cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            New Test
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Final Score</div>
            <div className="font-mono text-2xl font-semibold tabular-nums mt-1">
              {result.score} <span className="text-sm text-slate-400">/ {result.maxScore}</span>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Accuracy</div>
            <div className="font-mono text-2xl font-semibold tabular-nums mt-1 text-[#0D7A5F] dark:text-[#34D399]">
              {result.accuracyPercent}%
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Correct / Wrong</div>
            <div className="font-mono text-2xl font-semibold tabular-nums mt-1">
              <span className="text-[#0D7A5F] dark:text-[#34D399]">{result.correct}</span>
              <span className="text-slate-400 mx-1">/</span>
              <span className="text-[#B91C1C] dark:text-[#F87171]">{result.incorrect}</span>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Skipped</div>
            <div className="font-mono text-2xl font-semibold tabular-nums mt-1 text-slate-600 dark:text-slate-300">
              {result.skipped}
            </div>
          </div>
        </div>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] divide-y divide-slate-100 dark:divide-slate-800">
          {questions.map((q, i) => {
            const b = result.questionBreakdown[i];
            return (
              <div key={q.id} className="p-5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono tabular-nums text-slate-500">Q{i + 1} · {b.timeSpentSeconds}s</span>
                  <span
                    className={`font-semibold ${
                      b.selectedAnswer === null
                        ? 'text-slate-500'
                        : b.isCorrect
                        ? 'text-[#0D7A5F] dark:text-[#34D399]'
                        : 'text-[#B91C1C] dark:text-[#F87171]'
                    }`}
                  >
                    {b.selectedAnswer === null ? 'Skipped' : b.isCorrect ? `Correct (+${result.positiveMark})` : `Incorrect (−${result.negativeMark})`}
                  </span>
                </div>
                <p className="text-sm font-medium text-[#111827] dark:text-slate-100">{q.prompt}</p>
                <div className="text-xs text-slate-600 dark:text-slate-400">
                  Selected: <strong>{b.selectedAnswer ?? '—'}</strong> · Correct: <strong>{b.correctAnswer}</strong>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{q.explanation}</p>
              </div>
            );
          })}
        </section>
      </div>
    );
  }

  // Running Examination Interface
  const q = questions[currentIdx];
  const answeredCount = Object.values(answers).filter(Boolean).length;

  return (
    <div className="space-y-5">
      {/* Top Exam Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Examination Mode · No Hints</div>
          <div className="text-sm font-semibold text-[#111827] dark:text-slate-100">
            Question {currentIdx + 1} of {questions.length} · +{positiveMark} / −{negativeMark}
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div
            className={`inline-flex items-center gap-1.5 font-mono text-lg font-semibold tabular-nums ${
              timeLeftSec < 60 ? 'text-[#B91C1C] dark:text-[#F87171]' : 'text-[#111827] dark:text-slate-100'
            }`}
          >
            <Clock className="w-4 h-4" aria-hidden="true" />
            {formatTimer(timeLeftSec)}
          </div>
          <button
            type="button"
            onClick={() => setShowSubmitConfirm(true)}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0D7A5F] text-white hover:bg-[#0A644D] cursor-pointer whitespace-nowrap"
          >
            Submit Test
          </button>
        </div>
      </div>

      {/* CBT Split Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5 items-start">
        <div className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-6 space-y-6">
          <p className="text-base sm:text-lg font-medium text-[#111827] dark:text-slate-100 leading-relaxed">
            {q.prompt}
          </p>

          <div className="space-y-2.5">
            {(q.options ?? []).map((opt) => {
              const selected = answers[q.id] === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                  className={`w-full text-left px-4 py-3 rounded-lg border text-sm transition-colors cursor-pointer ${
                    selected
                      ? 'border-[#1E3A5F] bg-slate-100 dark:border-[#5B9CF0] dark:bg-[#1B2B42] font-medium'
                      : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMarkedReview((p) => ({ ...p, [q.id]: !p[q.id] }))}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                  markedReview[q.id]
                    ? 'border-[#B45309] text-[#B45309] dark:border-[#FBBF24] dark:text-[#FBBF24]'
                    : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Flag className="w-3.5 h-3.5" />
                {markedReview[q.id] ? 'Marked' : 'Mark for Review'}
              </button>
              <button
                type="button"
                onClick={() => setAnswers((p) => ({ ...p, [q.id]: null }))}
                className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Clear Response
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentIdx === 0}
                onClick={() => jumpQuestion(currentIdx - 1)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={currentIdx + 1 >= questions.length}
                onClick={() => jumpQuestion(currentIdx + 1)}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#1E3A5F] text-white dark:bg-[#5B9CF0] dark:text-[#0B111A] disabled:opacity-40 cursor-pointer"
              >
                Save & Next
              </button>
            </div>
          </div>
        </div>

        {/* Question Palette */}
        <aside className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-5 space-y-4">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Question Palette ({answeredCount}/{questions.length})
          </div>
          <div className="grid grid-cols-5 gap-2">
            {questions.map((item, i) => {
              const isAns = Boolean(answers[item.id]);
              const isMark = Boolean(markedReview[item.id]);
              const active = i === currentIdx;
              let tone = 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300';
              if (isMark) tone = 'bg-[#B45309] text-white border-[#B45309]';
              else if (isAns) tone = 'bg-[#0D7A5F] text-white border-[#0D7A5F]';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => jumpQuestion(i)}
                  className={`h-9 rounded-lg border font-mono text-xs font-semibold tabular-nums cursor-pointer ${tone} ${
                    active ? 'ring-2 ring-[#1E3A5F] dark:ring-[#5B9CF0] ring-offset-1 dark:ring-offset-[#121B28]' : ''
                  }`}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
          <div className="space-y-1 text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>Green: Answered</div>
            <div>Amber: Marked for review</div>
            <div>Outlined: Not answered</div>
          </div>
        </aside>
      </div>

      {showSubmitConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="submit-exam-title">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-6 space-y-4">
            <h2 id="submit-exam-title" className="text-lg font-semibold text-[#111827] dark:text-slate-100">
              Submit Examination?
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 tabular-nums">
              You have answered {answeredCount} of {questions.length} questions. Unanswered items carry zero penalty.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSubmitConfirm(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
              >
                Continue Test
              </button>
              <button
                type="button"
                onClick={submitExam}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0D7A5F] text-white cursor-pointer"
              >
                Confirm Submit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
