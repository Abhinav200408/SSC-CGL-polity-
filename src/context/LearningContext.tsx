import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createInitialSampleState } from '../data/sampleCurriculum';
import { POLITY_CHAPTERS, POLITY_FLASHCARDS } from '../data/polityCurriculum';
import {
  classifyMastery,
  computeStudyStreak,
  createEmptyMastery,
  todayKey,
} from '../engine/adaptive';
import { computeNextReview, ReviewInput } from '../engine/spacedRepetition';
import {
  AppState,
  Chapter,
  ConfidenceLevel,
  DAY_MS,
  ExamAttempt,
  FeynmanSubmission,
  Flashcard,
  Question,
  StudyTimeLog,
  Subject,
  TimeCategory,
  TopicMasteryProfile,
  WrongAnswerEntry,
} from '../engine/types';
import { useAuth } from '../firebase/AuthContext';
import {
  deleteUserRecord,
  loadUserWorkspace,
  pushFullWorkspaceToCloud,
  saveWorkspaceMeta,
  upsertUserRecord,
} from '../firebase/firestoreService';

const STORAGE_KEY = 'smarana_ssc_cgl_state_v1';

interface LearningContextValue {
  state: AppState;
  cloudStatus: 'local' | 'loading' | 'synced' | 'needs_sync' | 'error';
  cloudError: string | null;
  syncWorkspaceToCloud: () => Promise<void>;
  toggleTheme: () => void;
  updateDailyGoals: (goals: AppState['dailyGoals']) => void;
  setLastSession: (chapterId: string, stage: number) => void;
  addSubject: (subject: Omit<Subject, 'id' | 'order'>) => Subject;
  updateSubject: (id: string, patch: Partial<Subject>) => void;
  deleteSubject: (id: string) => void;
  addChapter: (chapter: Chapter, flashcards?: Flashcard[]) => void;
  updateChapter: (id: string, patch: Partial<Chapter>) => void;
  deleteChapter: (id: string) => void;
  markChunkComplete: (chapterId: string, chunkId: string) => void;
  markStageComplete: (chapterId: string, stage: number) => void;
  recordQuestionAttempt: (payload: {
    question: Question;
    studentAnswer: string;
    isCorrect: boolean;
    responseTimeMs: number;
    confidence: ConfidenceLevel;
    markedDifficult?: boolean;
  }) => void;
  reviewFlashcard: (cardId: string, input: ReviewInput) => void;
  addFlashcard: (card: Flashcard) => void;
  toggleQuestionDifficult: (chapterId: string, questionId: string) => void;
  resolveWrongAnswer: (entryId: string) => void;
  recordExamAttempt: (attempt: ExamAttempt) => void;
  logStudyTime: (
    category: TimeCategory,
    seconds: number,
    meta?: { subjectId?: string; chapterId?: string; accuracy?: number; questionsCount?: number; correctCount?: number }
  ) => void;
  saveFeynmanSubmission: (sub: FeynmanSubmission) => void;
  resetToSample: () => void;
}

const LearningContext = createContext<LearningContextValue | null>(null);

function loadLocalState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialSampleState();
    const parsed = JSON.parse(raw) as AppState;
    if (!Array.isArray(parsed.subjects) || !Array.isArray(parsed.chapters)) {
      return createInitialSampleState();
    }
    // Seamlessly integrate bundled Polity PDF chapters into returning local workspaces
    // while keeping all custom chapters, edits, and study history intact.
    const existingIds = new Set(parsed.chapters.map((c) => c.id));
    const missingPolity = POLITY_CHAPTERS.filter((c) => !existingIds.has(c.id));
    const hasOldSample = existingIds.has('sample-polity-fr');
    const mergedChapters = hasOldSample || missingPolity.length > 0
      ? [
          ...missingPolity,
          ...parsed.chapters.filter((c) => c.id !== 'sample-polity-fr'),
        ]
      : parsed.chapters;

    const existingCardIds = new Set((parsed.flashcards ?? []).map((f) => f.id));
    const missingCards = POLITY_FLASHCARDS.filter((f) => !existingCardIds.has(f.id));
    const mergedCards = hasOldSample || missingCards.length > 0
      ? [
          ...missingCards,
          ...(parsed.flashcards ?? []).filter((f) => f.chapterId !== 'sample-polity-fr'),
        ]
      : parsed.flashcards;

    const subjects = parsed.subjects.map((s) =>
      s.id === 'polity' && !s.isCustom && s.description.startsWith('Constitution, Articles')
        ? { ...s, description: '14 complete chapters from Parmar SSC Polity Notes (118 pp.) + verified PYQs & constitutional updates.' }
        : s
    );

    return {
      ...parsed,
      subjects,
      chapters: mergedChapters,
      flashcards: mergedCards,
      lastChapterId:
        parsed.lastChapterId === 'sample-polity-fr' ? 'polity-01-making' : parsed.lastChapterId,
    };
  } catch {
    return createInitialSampleState();
  }
}

export function LearningProvider({ children }: { children: React.ReactNode }) {
  const { user, authReady } = useAuth();
  const [state, setState] = useState<AppState>(() => loadLocalState());
  const [cloudStatus, setCloudStatus] = useState<'local' | 'loading' | 'synced' | 'needs_sync' | 'error'>('local');
  const [cloudError, setCloudError] = useState<string | null>(null);
  const loadedUidRef = useRef<string | null>(null);

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (state.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [state.theme]);

  // Persist locally on every change (debounced lightly via effect)
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors on large attachments
    }
  }, [state]);

  // Hydrate from Firestore when authenticated
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      loadedUidRef.current = null;
      setCloudStatus('local');
      setCloudError(null);
      return;
    }
    if (loadedUidRef.current === user.uid) return;
    loadedUidRef.current = user.uid;

    let cancelled = false;
    setCloudStatus('loading');
    setCloudError(null);

    loadUserWorkspace(user.uid)
      .then((cloud) => {
        if (cancelled) return;
        if (!cloud) {
          setCloudStatus('needs_sync');
          return;
        }
        setState((prev) => ({
          ...prev,
          ...cloud,
          subjects: cloud.subjects ?? prev.subjects,
          chapters: cloud.chapters ?? prev.chapters,
          mastery: cloud.mastery ?? prev.mastery,
          flashcards: cloud.flashcards ?? prev.flashcards,
          wrongAnswers: cloud.wrongAnswers ?? prev.wrongAnswers,
          examAttempts: cloud.examAttempts ?? prev.examAttempts,
          timeLogs: cloud.timeLogs ?? prev.timeLogs,
          feynmanSubmissions: cloud.feynmanSubmissions ?? prev.feynmanSubmissions,
        }));
        setCloudStatus('synced');
      })
      .catch((err) => {
        if (cancelled) return;
        setCloudStatus('error');
        setCloudError(err instanceof Error ? err.message : 'Unable to sync with cloud storage.');
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  const syncWorkspaceToCloud = useCallback(async () => {
    if (!user) return;
    setCloudStatus('loading');
    setCloudError(null);
    try {
      await pushFullWorkspaceToCloud(user.uid, state, user.displayName);
      setCloudStatus('synced');
    } catch (err) {
      setCloudStatus('error');
      setCloudError(err instanceof Error ? err.message : 'Sync failed.');
    }
  }, [user, state]);

  const persistMetaIfSynced = useCallback(
    (next: AppState) => {
      if (user && cloudStatus === 'synced') {
        void saveWorkspaceMeta(user.uid, next, user.displayName).catch(() => {});
      }
    },
    [user, cloudStatus]
  );

  const persistRecordIfSynced = useCallback(
    (sub: string, id: string, kind: Parameters<typeof upsertUserRecord>[3], payload: unknown) => {
      if (user && cloudStatus === 'synced') {
        void upsertUserRecord(user.uid, sub, id, kind, payload).catch(() => {});
      }
    },
    [user, cloudStatus]
  );

  const removeRecordIfSynced = useCallback(
    (sub: string, id: string) => {
      if (user && cloudStatus === 'synced') {
        void deleteUserRecord(user.uid, sub, id).catch(() => {});
      }
    },
    [user, cloudStatus]
  );

  const toggleTheme = useCallback(() => {
    setState((prev) => {
      const next: AppState = { ...prev, theme: prev.theme === 'dark' ? 'light' : 'dark' };
      persistMetaIfSynced(next);
      return next;
    });
  }, [persistMetaIfSynced]);

  const updateDailyGoals = useCallback(
    (goals: AppState['dailyGoals']) => {
      setState((prev) => {
        const next: AppState = { ...prev, dailyGoals: goals };
        persistMetaIfSynced(next);
        return next;
      });
    },
    [persistMetaIfSynced]
  );

  const setLastSession = useCallback(
    (chapterId: string, stage: number) => {
      setState((prev) => {
        if (prev.lastChapterId === chapterId && prev.lastStage === stage) return prev;
        const next = { ...prev, lastChapterId: chapterId, lastStage: stage };
        persistMetaIfSynced(next);
        return next;
      });
    },
    [persistMetaIfSynced]
  );

  const addSubject = useCallback(
    (input: Omit<Subject, 'id' | 'order'>): Subject => {
      const subject: Subject = {
        id: `subj-${Date.now().toString(36)}`,
        order: state.subjects.length + 1,
        isCustom: true,
        ...input,
      };
      setState((prev) => ({
        ...prev,
        subjects: [...prev.subjects, subject],
      }));
      persistRecordIfSynced('subjects', subject.id, 'subject', subject);
      return subject;
    },
    [state.subjects.length, persistRecordIfSynced]
  );

  const updateSubject = useCallback(
    (id: string, patch: Partial<Subject>) => {
      setState((prev) => {
        const subjects = prev.subjects.map((s) => (s.id === id ? { ...s, ...patch } : s));
        const updated = subjects.find((s) => s.id === id);
        if (updated) persistRecordIfSynced('subjects', id, 'subject', updated);
        return { ...prev, subjects };
      });
    },
    [persistRecordIfSynced]
  );

  const deleteSubject = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        subjects: prev.subjects.filter((s) => s.id !== id),
        chapters: prev.chapters.filter((c) => c.subjectId !== id),
        flashcards: prev.flashcards.filter((f) => f.subjectId !== id),
      }));
      removeRecordIfSynced('subjects', id);
    },
    [removeRecordIfSynced]
  );

  const addChapter = useCallback(
    (chapter: Chapter, extraFlashcards: Flashcard[] = []) => {
      setState((prev) => {
        const profile = prev.mastery[chapter.id] ?? createEmptyMastery(chapter);
        const next = {
          ...prev,
          chapters: [chapter, ...prev.chapters],
          flashcards: [...extraFlashcards, ...prev.flashcards],
          mastery: { ...prev.mastery, [chapter.id]: profile },
          lastChapterId: chapter.id,
          lastStage: 1,
        };
        persistRecordIfSynced('chapters', chapter.id, 'chapter', chapter);
        persistRecordIfSynced('mastery', chapter.id, 'mastery', profile);
        extraFlashcards.forEach((fc) => persistRecordIfSynced('flashcards', fc.id, 'flashcard', fc));
        return next;
      });
    },
    [persistRecordIfSynced]
  );

  const updateChapter = useCallback(
    (id: string, patch: Partial<Chapter>) => {
      setState((prev) => {
        const chapters = prev.chapters.map((c) =>
          c.id === id ? { ...c, ...patch, updatedAt: Date.now() } : c
        );
        const updated = chapters.find((c) => c.id === id);
        if (updated) persistRecordIfSynced('chapters', id, 'chapter', updated);
        return { ...prev, chapters };
      });
    },
    [persistRecordIfSynced]
  );

  const deleteChapter = useCallback(
    (id: string) => {
      setState((prev) => {
        const nextMastery = { ...prev.mastery };
        delete nextMastery[id];
        return {
          ...prev,
          chapters: prev.chapters.filter((c) => c.id !== id),
          flashcards: prev.flashcards.filter((f) => f.chapterId !== id),
          wrongAnswers: prev.wrongAnswers.filter((w) => w.chapterId !== id),
          mastery: nextMastery,
          lastChapterId: prev.lastChapterId === id ? prev.chapters.find((c) => c.id !== id)?.id : prev.lastChapterId,
        };
      });
      removeRecordIfSynced('chapters', id);
      removeRecordIfSynced('mastery', id);
    },
    [removeRecordIfSynced]
  );

  const markChunkComplete = useCallback(
    (chapterId: string, chunkId: string) => {
      setState((prev) => {
        const ch = prev.chapters.find((c) => c.id === chapterId);
        if (!ch) return prev;
        const current = prev.mastery[chapterId] ?? createEmptyMastery(ch);
        if (current.completedChunkIds.includes(chunkId)) return prev;
        const updated: TopicMasteryProfile = {
          ...current,
          completedChunkIds: [...current.completedChunkIds, chunkId],
          lastStudiedAt: Date.now(),
        };
        updated.status = classifyMastery(updated);
        persistRecordIfSynced('mastery', chapterId, 'mastery', updated);
        return { ...prev, mastery: { ...prev.mastery, [chapterId]: updated } };
      });
    },
    [persistRecordIfSynced]
  );

  const markStageComplete = useCallback(
    (chapterId: string, stage: number) => {
      setState((prev) => {
        const ch = prev.chapters.find((c) => c.id === chapterId);
        if (!ch) return prev;
        const current = prev.mastery[chapterId] ?? createEmptyMastery(ch);
        const stages = current.completedStages.includes(stage)
          ? current.completedStages
          : [...current.completedStages, stage].sort((a, b) => a - b);
        const updated: TopicMasteryProfile = {
          ...current,
          completedStages: stages,
          lastStudiedAt: Date.now(),
        };
        updated.status = classifyMastery(updated);
        persistRecordIfSynced('mastery', chapterId, 'mastery', updated);
        return { ...prev, mastery: { ...prev.mastery, [chapterId]: updated } };
      });
    },
    [persistRecordIfSynced]
  );

  const recordQuestionAttempt = useCallback(
    ({
      question,
      studentAnswer,
      isCorrect,
      responseTimeMs,
      confidence,
      markedDifficult,
    }: {
      question: Question;
      studentAnswer: string;
      isCorrect: boolean;
      responseTimeMs: number;
      confidence: ConfidenceLevel;
      markedDifficult?: boolean;
    }) => {
      const now = Date.now();
      setState((prev) => {
        const ch = prev.chapters.find((c) => c.id === question.chapterId);
        const current =
          prev.mastery[question.chapterId] ??
          (ch
            ? createEmptyMastery(ch)
            : {
                chapterId: question.chapterId,
                subjectId: question.subjectId,
                status: 'learning' as const,
                completedChunkIds: [],
                completedStages: [],
                totalAttempts: 0,
                correctAttempts: 0,
                accuracyPercent: 0,
                avgResponseTimeMs: 0,
                recallSuccessRate: 0,
                avgConfidence: 0,
                revisionCount: 0,
                sessionSuccessStreak: 0,
                forgottenCount: 0,
                recentSessionAccuracies: [],
              });

        const totalAttempts = current.totalAttempts + 1;
        const correctAttempts = current.correctAttempts + (isCorrect ? 1 : 0);
        const accuracyPercent = Math.round((correctAttempts / totalAttempts) * 100);
        const avgResponseTimeMs = Math.round(
          (current.avgResponseTimeMs * current.totalAttempts + responseTimeMs) / totalAttempts
        );
        const avgConfidence = Number(
          ((current.avgConfidence * current.totalAttempts + confidence) / totalAttempts).toFixed(2)
        );
        const forgottenCount = current.forgottenCount + (isCorrect ? 0 : 1);
        const nextAcc = [...current.recentSessionAccuracies.slice(-5), isCorrect ? 100 : 0];

        const updatedMastery: TopicMasteryProfile = {
          ...current,
          totalAttempts,
          correctAttempts,
          accuracyPercent,
          recallSuccessRate: accuracyPercent,
          avgResponseTimeMs,
          avgConfidence,
          forgottenCount,
          lastStudiedAt: now,
          sessionSuccessStreak: isCorrect ? current.sessionSuccessStreak + 1 : 0,
          nextRevisionAt: isCorrect ? now + DAY_MS : now + 12 * 3600 * 1000,
          recentSessionAccuracies: nextAcc,
        };
        updatedMastery.status = classifyMastery(updatedMastery, now);
        persistRecordIfSynced('mastery', question.chapterId, 'mastery', updatedMastery);

        // Update Wrong Answer Notebook
        let wrongAnswers = [...prev.wrongAnswers];
        const existingIdx = wrongAnswers.findIndex((w) => w.questionId === question.id);
        const expected = Array.isArray(question.correctAnswer)
          ? question.correctAnswer.join(' → ')
          : String(question.correctAnswer);

        if (!isCorrect) {
          if (existingIdx >= 0) {
            const existing = wrongAnswers[existingIdx];
            const updatedEntry: WrongAnswerEntry = {
              ...existing,
              studentAnswer,
              mistakeDate: now,
              incorrectCount: existing.incorrectCount + 1,
              isRecurringWeakness: existing.incorrectCount + 1 >= 2,
              nextRevisionAt: now + 12 * 3600 * 1000,
              resolved: false,
            };
            wrongAnswers[existingIdx] = updatedEntry;
            persistRecordIfSynced('wrongAnswers', updatedEntry.id, 'wrong_answer', updatedEntry);
          } else {
            const newEntry: WrongAnswerEntry = {
              id: `wa-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
              questionId: question.id,
              chapterId: question.chapterId,
              subjectId: question.subjectId,
              prompt: question.prompt,
              studentAnswer,
              correctAnswer: expected,
              explanation: question.explanation,
              mistakeDate: now,
              incorrectCount: 1,
              isRecurringWeakness: false,
              nextRevisionAt: now + DAY_MS,
              resolved: false,
            };
            wrongAnswers = [newEntry, ...wrongAnswers];
            persistRecordIfSynced('wrongAnswers', newEntry.id, 'wrong_answer', newEntry);
          }
        } else if (existingIdx >= 0) {
          const updatedEntry = { ...wrongAnswers[existingIdx], resolved: true };
          wrongAnswers[existingIdx] = updatedEntry;
          persistRecordIfSynced('wrongAnswers', updatedEntry.id, 'wrong_answer', updatedEntry);
        }

        // Optional mark difficult flag on question
        let chapters = prev.chapters;
        if (markedDifficult !== undefined) {
          chapters = prev.chapters.map((c) => {
            if (c.id !== question.chapterId) return c;
            const nextCh = {
              ...c,
              questions: c.questions.map((q) =>
                q.id === question.id ? { ...q, isDifficult: markedDifficult } : q
              ),
            };
            persistRecordIfSynced('chapters', c.id, 'chapter', nextCh);
            return nextCh;
          });
        }

        return {
          ...prev,
          chapters,
          mastery: { ...prev.mastery, [question.chapterId]: updatedMastery },
          wrongAnswers,
        };
      });
    },
    [persistRecordIfSynced]
  );

  const reviewFlashcard = useCallback(
    (cardId: string, input: ReviewInput) => {
      const now = input.now ?? Date.now();
      setState((prev) => {
        const card = prev.flashcards.find((f) => f.id === cardId);
        if (!card) return prev;
        const result = computeNextReview(card, { ...input, now });
        const updatedCard: Flashcard = { ...card, ...result };
        persistRecordIfSynced('flashcards', updatedCard.id, 'flashcard', updatedCard);

        const flashcards = prev.flashcards.map((f) => (f.id === cardId ? updatedCard : f));

        // Feed revision metrics back into topic mastery profile
        const ch = prev.chapters.find((c) => c.id === card.chapterId);
        const existingM = prev.mastery[card.chapterId] ?? (ch ? createEmptyMastery(ch) : undefined);
        const nextMastery = { ...prev.mastery };
        if (existingM) {
          const updatedM: TopicMasteryProfile = {
            ...existingM,
            revisionCount: existingM.revisionCount + 1,
            forgottenCount: existingM.forgottenCount + (input.isCorrect ? 0 : 1),
            nextRevisionAt: Math.min(
              result.nextReviewAt,
              existingM.nextRevisionAt && existingM.nextRevisionAt > now
                ? existingM.nextRevisionAt
                : result.nextReviewAt
            ),
            lastStudiedAt: now,
            recentSessionAccuracies: [
              ...existingM.recentSessionAccuracies.slice(-5),
              input.isCorrect ? (input.confidence === 3 ? 95 : 85) : 40,
            ],
          };
          updatedM.status = classifyMastery(updatedM, now);
          nextMastery[card.chapterId] = updatedM;
          persistRecordIfSynced('mastery', card.chapterId, 'mastery', updatedM);
        }

        const log: StudyTimeLog = {
          id: `tl-${now.toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          date: todayKey(now),
          category: 'revising',
          seconds: Math.max(10, Math.round(input.responseTimeMs / 1000)),
          subjectId: card.subjectId,
          chapterId: card.chapterId,
          accuracy: input.isCorrect ? 100 : 0,
          questionsCount: 1,
          correctCount: input.isCorrect ? 1 : 0,
          timestamp: now,
        };
        const timeLogs = [...prev.timeLogs, log];
        persistRecordIfSynced('timeLogs', log.id, 'time_log', log);

        return {
          ...prev,
          flashcards,
          mastery: nextMastery,
          timeLogs,
          streakDays: computeStudyStreak(timeLogs, todayKey(now)),
          lastActiveDate: todayKey(now),
        };
      });
    },
    [persistRecordIfSynced]
  );

  const addFlashcard = useCallback(
    (card: Flashcard) => {
      setState((prev) => ({
        ...prev,
        flashcards: [card, ...prev.flashcards],
      }));
      persistRecordIfSynced('flashcards', card.id, 'flashcard', card);
    },
    [persistRecordIfSynced]
  );

  const toggleQuestionDifficult = useCallback(
    (chapterId: string, questionId: string) => {
      setState((prev) => {
        const chapters = prev.chapters.map((c) => {
          if (c.id !== chapterId) return c;
          const next = {
            ...c,
            questions: c.questions.map((q) =>
              q.id === questionId ? { ...q, isDifficult: !q.isDifficult } : q
            ),
          };
          persistRecordIfSynced('chapters', c.id, 'chapter', next);
          return next;
        });
        return { ...prev, chapters };
      });
    },
    [persistRecordIfSynced]
  );

  const resolveWrongAnswer = useCallback(
    (entryId: string) => {
      setState((prev) => {
        const wrongAnswers = prev.wrongAnswers.map((w) => {
          if (w.id !== entryId) return w;
          const updated = { ...w, resolved: !w.resolved, nextRevisionAt: Date.now() + 3 * DAY_MS };
          persistRecordIfSynced('wrongAnswers', updated.id, 'wrong_answer', updated);
          return updated;
        });
        return { ...prev, wrongAnswers };
      });
    },
    [persistRecordIfSynced]
  );

  const recordExamAttempt = useCallback(
    (attempt: ExamAttempt) => {
      setState((prev) => {
        const examAttempts = [attempt, ...prev.examAttempts];
        persistRecordIfSynced('examAttempts', attempt.id, 'exam_attempt', attempt);

        const log: StudyTimeLog = {
          id: `tl-exam-${attempt.id}`,
          date: todayKey(attempt.completedAt),
          category: 'testing',
          seconds: attempt.durationSeconds,
          accuracy: attempt.accuracyPercent,
          questionsCount: attempt.totalQuestions,
          correctCount: attempt.correct,
          timestamp: attempt.completedAt,
        };
        const timeLogs = [...prev.timeLogs, log];
        persistRecordIfSynced('timeLogs', log.id, 'time_log', log);

        // Log wrong answers from the exam directly into the Wrong Answer Notebook
        let wrongAnswers = [...prev.wrongAnswers];
        for (const item of attempt.questionBreakdown) {
          if (item.selectedAnswer !== null && !item.isCorrect) {
            const chapter = prev.chapters.find((c) => c.id === item.chapterId);
            const q = chapter?.questions.find((qq) => qq.id === item.questionId);
            const existingIdx = wrongAnswers.findIndex((w) => w.questionId === item.questionId);
            if (existingIdx >= 0) {
              const ex = wrongAnswers[existingIdx];
              const upd: WrongAnswerEntry = {
                ...ex,
                studentAnswer: item.selectedAnswer,
                incorrectCount: ex.incorrectCount + 1,
                isRecurringWeakness: ex.incorrectCount + 1 >= 2,
                mistakeDate: attempt.completedAt,
                resolved: false,
                nextRevisionAt: attempt.completedAt + DAY_MS,
              };
              wrongAnswers[existingIdx] = upd;
              persistRecordIfSynced('wrongAnswers', upd.id, 'wrong_answer', upd);
            } else if (q) {
              const ne: WrongAnswerEntry = {
                id: `wa-${attempt.completedAt.toString(36)}-${item.questionId}`,
                questionId: q.id,
                chapterId: q.chapterId,
                subjectId: q.subjectId,
                prompt: q.prompt,
                studentAnswer: item.selectedAnswer,
                correctAnswer: item.correctAnswer,
                explanation: q.explanation,
                mistakeDate: attempt.completedAt,
                incorrectCount: 1,
                isRecurringWeakness: false,
                nextRevisionAt: attempt.completedAt + DAY_MS,
                resolved: false,
              };
              wrongAnswers = [ne, ...wrongAnswers];
              persistRecordIfSynced('wrongAnswers', ne.id, 'wrong_answer', ne);
            }
          }
        }

        return {
          ...prev,
          examAttempts,
          timeLogs,
          wrongAnswers,
          streakDays: computeStudyStreak(timeLogs, todayKey(attempt.completedAt)),
          lastActiveDate: todayKey(attempt.completedAt),
        };
      });
    },
    [persistRecordIfSynced]
  );

  const logStudyTime = useCallback(
    (
      category: TimeCategory,
      seconds: number,
      meta?: { subjectId?: string; chapterId?: string; accuracy?: number; questionsCount?: number; correctCount?: number }
    ) => {
      if (seconds < 5) return;
      const now = Date.now();
      const log: StudyTimeLog = {
        id: `tl-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        date: todayKey(now),
        category,
        seconds: Math.round(seconds),
        ...meta,
        timestamp: now,
      };
      setState((prev) => {
        const timeLogs = [...prev.timeLogs, log];
        persistRecordIfSynced('timeLogs', log.id, 'time_log', log);
        return {
          ...prev,
          timeLogs,
          streakDays: computeStudyStreak(timeLogs, todayKey(now)),
          lastActiveDate: todayKey(now),
        };
      });
    },
    [persistRecordIfSynced]
  );

  const saveFeynmanSubmission = useCallback(
    (sub: FeynmanSubmission) => {
      setState((prev) => ({
        ...prev,
        feynmanSubmissions: { ...prev.feynmanSubmissions, [sub.chapterId]: sub },
      }));
      persistRecordIfSynced('feynman', sub.chapterId, 'feynman', sub);
    },
    [persistRecordIfSynced]
  );

  const resetToSample = useCallback(() => {
    const fresh = createInitialSampleState();
    setState(fresh);
  }, []);

  const value = useMemo<LearningContextValue>(
    () => ({
      state,
      cloudStatus,
      cloudError,
      syncWorkspaceToCloud,
      toggleTheme,
      updateDailyGoals,
      setLastSession,
      addSubject,
      updateSubject,
      deleteSubject,
      addChapter,
      updateChapter,
      deleteChapter,
      markChunkComplete,
      markStageComplete,
      recordQuestionAttempt,
      reviewFlashcard,
      addFlashcard,
      toggleQuestionDifficult,
      resolveWrongAnswer,
      recordExamAttempt,
      logStudyTime,
      saveFeynmanSubmission,
      resetToSample,
    }),
    [
      state,
      cloudStatus,
      cloudError,
      syncWorkspaceToCloud,
      toggleTheme,
      updateDailyGoals,
      setLastSession,
      addSubject,
      updateSubject,
      deleteSubject,
      addChapter,
      updateChapter,
      deleteChapter,
      markChunkComplete,
      markStageComplete,
      recordQuestionAttempt,
      reviewFlashcard,
      addFlashcard,
      toggleQuestionDifficult,
      resolveWrongAnswer,
      recordExamAttempt,
      logStudyTime,
      saveFeynmanSubmission,
      resetToSample,
    ]
  );

  return <LearningContext.Provider value={value}>{children}</LearningContext.Provider>;
}

export function useLearning(): LearningContextValue {
  const ctx = useContext(LearningContext);
  if (!ctx) throw new Error('useLearning must be used inside LearningProvider');
  return ctx;
}
