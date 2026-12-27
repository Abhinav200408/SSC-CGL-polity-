import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Flag,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { normalizeAnswer } from '../../engine/adaptive';
import { ConfidenceLevel, Question } from '../../engine/types';

interface ActiveRecallStageProps {
  questions: Question[];
  modeLabel?: string;
  onAttempt: (payload: {
    question: Question;
    studentAnswer: string;
    isCorrect: boolean;
    responseTimeMs: number;
    confidence: ConfidenceLevel;
    markedDifficult?: boolean;
  }) => void;
  onComplete?: (summary: { total: number; correct: number }) => void;
}

export function ActiveRecallStage({
  questions,
  modeLabel = 'Active Recall',
  onAttempt,
  onComplete,
}: ActiveRecallStageProps) {
  const [idx, setIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string>('');
  const [textAnswer, setTextAnswer] = useState('');
  const [chronoOrder, setChronoOrder] = useState<string[]>([]);
  const [matchSelections, setMatchSelections] = useState<Record<string, string>>({});
  const [confidence, setConfidence] = useState<ConfidenceLevel>(2);
  const [submitted, setSubmitted] = useState(false);
  const [isCorrect, setIsCorrect] = useState(false);
  const [markedDifficult, setMarkedDifficult] = useState(false);
  const [sessionScore, setSessionScore] = useState({ answered: 0, correct: 0 });
  const [finished, setFinished] = useState(false);
  const startedAtRef = useRef<number>(Date.now());

  const q = questions[idx];

  const shuffledRight = useMemo(() => {
    if (!q || q.type !== 'match' || !q.matchPairs) return [];
    return [...q.matchPairs.map((p) => p.right)].reverse();
  }, [q]);

  useEffect(() => {
    if (!q) return;
    setSelectedOption('');
    setTextAnswer('');
    setMatchSelections({});
    setConfidence(2);
    setSubmitted(false);
    setIsCorrect(false);
    setMarkedDifficult(Boolean(q.isDifficult));
    if (q.type === 'chronological' && q.options) {
      setChronoOrder([...q.options]);
    } else {
      setChronoOrder([]);
    }
    startedAtRef.current = Date.now();
  }, [q?.id]);

  if (questions.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-2">
        <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
          No approved recall questions available here yet.
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Import notes in Content Studio and approve the generated draft questions to practice active recall.
        </p>
      </div>
    );
  }

  if (finished) {
    const pct = sessionScore.answered > 0 ? Math.round((sessionScore.correct / sessionScore.answered) * 100) : 0;
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-8 text-center space-y-4">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{modeLabel} Complete</div>
        <h3 className="font-display text-3xl font-semibold tabular-nums text-[#111827] dark:text-slate-100">
          {sessionScore.correct} / {sessionScore.answered} ({pct}%)
        </h3>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
          Incorrect answers have been automatically added to your Wrong Answer Notebook and scheduled for earlier spaced revision.
        </p>
        <button
          type="button"
          onClick={() => {
            setIdx(0);
            setSessionScore({ answered: 0, correct: 0 });
            setFinished(false);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-[#1E3A5F] text-white dark:bg-[#5B9CF0] dark:text-[#0B111A] cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" aria-hidden="true" />
          Practice Again
        </button>
      </div>
    );
  }

  const moveChrono = (index: number, dir: -1 | 1) => {
    const nextIdx = index + dir;
    if (nextIdx < 0 || nextIdx >= chronoOrder.length) return;
    const copy = [...chronoOrder];
    [copy[index], copy[nextIdx]] = [copy[nextIdx], copy[index]];
    setChronoOrder(copy);
  };

  const canSubmit = (() => {
    if (!q) return false;
    if (q.type === 'mcq' || q.type === 'true_false') return Boolean(selectedOption);
    if (q.type === 'match') {
      return Boolean(q.matchPairs?.every((p) => matchSelections[p.left]));
    }
    if (q.type === 'chronological') return chronoOrder.length > 0;
    return textAnswer.trim().length > 0;
  })();

  const handleSubmit = () => {
    if (!q || submitted || !canSubmit) return;
    const elapsedMs = Date.now() - startedAtRef.current;

    let studentAnswer = '';
    let correct = false;

    if (q.type === 'mcq' || q.type === 'true_false') {
      studentAnswer = selectedOption;
      correct = normalizeAnswer(selectedOption) === normalizeAnswer(String(q.correctAnswer));
    } else if (q.type === 'match' && q.matchPairs) {
      studentAnswer = q.matchPairs.map((p) => `${p.left} → ${matchSelections[p.left]}`).join(' | ');
      correct = q.matchPairs.every(
        (p) => normalizeAnswer(matchSelections[p.left] ?? '') === normalizeAnswer(p.right)
      );
    } else if (q.type === 'chronological' && Array.isArray(q.correctAnswer)) {
      studentAnswer = chronoOrder.join(' → ');
      correct = chronoOrder.every(
        (val, i) => normalizeAnswer(val) === normalizeAnswer(String(q.correctAnswer[i] ?? ''))
      );
    } else {
      studentAnswer = textAnswer.trim();
      const expected = String(q.correctAnswer);
      correct =
        normalizeAnswer(studentAnswer) === normalizeAnswer(expected) ||
        (q.type === 'short_answer' && normalizeAnswer(studentAnswer).includes(normalizeAnswer(expected)));
    }

    setIsCorrect(correct);
    setSubmitted(true);
    setSessionScore((prev) => ({
      answered: prev.answered + 1,
      correct: prev.correct + (correct ? 1 : 0),
    }));

    onAttempt({
      question: q,
      studentAnswer,
      isCorrect: correct,
      responseTimeMs: elapsedMs,
      confidence,
      markedDifficult,
    });
  };

  const handleNext = () => {
    if (idx + 1 < questions.length) {
      setIdx((i) => i + 1);
    } else {
      setFinished(true);
      onComplete?.({ total: sessionScore.answered, correct: sessionScore.correct });
    }
  };

  const formatLabels: Record<Question['type'], string> = {
    mcq: 'Multiple Choice',
    fill_blank: 'Fill in the Blank',
    true_false: 'True / False',
    match: 'Match the Following',
    flashcard: 'Flashcard',
    one_word: 'One-Word Answer',
    short_answer: 'Short Answer',
    chronological: 'Chronological Order',
    identification: 'Identification',
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-6 space-y-5">
      {/* Meta header */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-2">
          <span className="font-mono tabular-nums font-medium text-[#111827] dark:text-slate-100">
            Question {idx + 1} of {questions.length}
          </span>
          <span aria-hidden="true">·</span>
          <span>{formatLabels[q.type]}</span>
          <span aria-hidden="true">·</span>
          <span className="capitalize">{q.difficulty}</span>
        </div>
        <button
          type="button"
          onClick={() => setMarkedDifficult((d) => !d)}
          className={`inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer ${
            markedDifficult
              ? 'text-[#B45309] dark:text-[#FBBF24]'
              : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <Flag className="w-3.5 h-3.5" aria-hidden="true" />
          {markedDifficult ? 'Marked difficult' : 'Mark difficult'}
        </button>
      </div>

      {/* Progress bar */}
      <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
        <div
          className="h-full bg-[#1E3A5F] dark:bg-[#5B9CF0] transition-all"
          style={{ width: `${((idx + (submitted ? 1 : 0)) / questions.length) * 100}%` }}
        />
      </div>

      {/* Prompt */}
      <h3 className="text-lg font-medium text-[#111827] dark:text-slate-100 leading-relaxed">
        {q.prompt}
      </h3>

      {/* Format-specific answer input — answers strictly hidden until submitted */}
      {(q.type === 'mcq' || q.type === 'true_false') && q.options && (
        <div className="space-y-2.5">
          {q.options.map((opt) => {
            const isSelected = selectedOption === opt;
            const isRight = normalizeAnswer(opt) === normalizeAnswer(String(q.correctAnswer));
            let cls =
              'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-[#111827] dark:text-slate-100';
            if (submitted) {
              if (isRight) {
                cls = 'border-[#0D7A5F] bg-emerald-50/70 dark:bg-emerald-950/30 text-[#065F46] dark:text-[#6EE7B7]';
              } else if (isSelected && !isRight) {
                cls = 'border-[#B91C1C] bg-red-50/70 dark:bg-red-950/30 text-[#991B1B] dark:text-[#FCA5A5]';
              }
            } else if (isSelected) {
              cls = 'border-[#1E3A5F] bg-slate-50 dark:border-[#5B9CF0] dark:bg-[#1B2B42] text-[#111827] dark:text-slate-100';
            }
            return (
              <div key={opt} className="space-y-1">
                <button
                  type="button"
                  disabled={submitted}
                  onClick={() => setSelectedOption(opt)}
                  className={`w-full text-left px-4 py-3 rounded-lg border text-sm transition-colors flex items-center justify-between gap-3 cursor-pointer disabled:cursor-default ${cls}`}
                >
                  <span>{opt}</span>
                  {submitted && isRight && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                  {submitted && isSelected && !isRight && <XCircle className="w-4 h-4 shrink-0" />}
                </button>
                {submitted && q.optionExplanations?.[opt] && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 pl-3">
                    {q.optionExplanations[opt]}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {(q.type === 'fill_blank' || q.type === 'one_word' || q.type === 'short_answer' || q.type === 'identification') && (
        <div className="space-y-2">
          <label htmlFor="recall-text-input" className="block text-xs font-medium text-slate-500 dark:text-slate-400">
            Retrieve your answer from memory before revealing:
          </label>
          <input
            id="recall-text-input"
            type="text"
            disabled={submitted}
            value={textAnswer}
            onChange={(e) => setTextAnswer(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !submitted && canSubmit) handleSubmit();
            }}
            placeholder="Type your answer..."
            className="w-full px-4 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F7F8FA] dark:bg-[#0B111A] text-[#111827] dark:text-slate-100"
          />
        </div>
      )}

      {q.type === 'match' && q.matchPairs && (
        <div className="space-y-2.5">
          {q.matchPairs.map((pair) => (
            <div
              key={pair.left}
              draggable={false}
              className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F7F8FA] dark:bg-[#0B111A]/60"
            >
              <div className="text-sm font-medium text-[#111827] dark:text-slate-100">{pair.left}</div>
              <div>
                <label className="sr-only">Match for {pair.left}</label>
                <select
                  disabled={submitted}
                  value={matchSelections[pair.left] ?? ''}
                  onChange={(e) =>
                    setMatchSelections((prev) => ({ ...prev, [pair.left]: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#121B28] text-[#111827] dark:text-slate-100"
                >
                  <option value="">Select matching meaning…</option>
                  {shuffledRight.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ))}
        </div>
      )}

      {q.type === 'chronological' && (
        <div className="space-y-2">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Use the arrow buttons to order events from earliest (top) to latest (bottom).
          </div>
          {chronoOrder.map((item, i) => (
            <div
              key={item}
              className="flex items-center justify-between gap-3 px-4 py-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F7F8FA] dark:bg-[#0B111A]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="font-mono text-xs font-semibold tabular-nums text-slate-400 w-5">{i + 1}.</span>
                <span className="text-sm text-[#111827] dark:text-slate-100">{item}</span>
              </div>
              {!submitted && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={i === 0}
                    onClick={() => moveChrono(i, -1)}
                    aria-label={`Move "${item}" up`}
                    className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={i === chronoOrder.length - 1}
                    onClick={() => moveChrono(i, 1)}
                    aria-label={`Move "${item}" down`}
                    className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Pre-submit confidence selector */}
      {!submitted && (
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Confidence:</span>
            {([1, 2, 3] as ConfidenceLevel[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setConfidence(lvl)}
                className={`px-2.5 py-1 rounded-md border text-xs font-medium cursor-pointer ${
                  confidence === lvl
                    ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white dark:border-[#5B9CF0] dark:bg-[#5B9CF0] dark:text-[#0B111A]'
                    : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {lvl === 1 ? 'Low' : lvl === 2 ? 'Medium' : 'High'}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={!canSubmit}
            onClick={handleSubmit}
            className="px-5 py-2 text-sm font-semibold rounded-lg bg-[#1E3A5F] text-white dark:bg-[#5B9CF0] dark:text-[#0B111A] hover:bg-[#162C49] dark:hover:bg-[#7BB4F8] disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            Check Answer
          </button>
        </div>
      )}

      {/* Revealed Feedback (only after attempt) */}
      {submitted && (
        <div
          className={`rounded-lg border p-4 space-y-2 ${
            isCorrect
              ? 'border-emerald-300/70 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/25'
              : 'border-red-300/70 dark:border-red-800 bg-red-50/50 dark:bg-red-950/25'
          }`}
        >
          <div className="flex items-center gap-2 text-sm font-semibold">
            {isCorrect ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-[#0D7A5F] dark:text-[#34D399]" />
                <span className="text-[#065F46] dark:text-[#6EE7B7]">Correct retrieval</span>
              </>
            ) : (
              <>
                <XCircle className="w-4 h-4 text-[#B91C1C] dark:text-[#F87171]" />
                <span className="text-[#991B1B] dark:text-[#FCA5A5]">
                  Logged to Wrong Answer Notebook
                </span>
              </>
            )}
          </div>
          <div className="text-xs text-slate-700 dark:text-slate-200">
            <strong>Correct Answer:</strong>{' '}
            {Array.isArray(q.correctAnswer) ? q.correctAnswer.join(' → ') : q.correctAnswer}
          </div>
          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{q.explanation}</p>
          {q.sourceFact && (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Source basis: {q.sourceFact}
            </div>
          )}
          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={handleNext}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#1E3A5F] text-white dark:bg-[#5B9CF0] dark:text-[#0B111A] cursor-pointer"
            >
              {idx + 1 < questions.length ? 'Next Question →' : 'View Session Summary'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
