import {
  Chapter,
  DAY_MS,
  ExamAttempt,
  Flashcard,
  MasteryStatus,
  Question,
  StudyTimeLog,
  Subject,
  TopicMasteryProfile,
  WrongAnswerEntry,
} from './types';

export function createEmptyMastery(chapter: Chapter): TopicMasteryProfile {
  return {
    chapterId: chapter.id,
    subjectId: chapter.subjectId,
    status: 'not_started',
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
  };
}

/**
 * Classifies a topic into one of the 7 adaptive mastery states.
 * Mastered strictly requires consistent high accuracy across multiple sessions (>= 3)
 * and multiple revisions — never granted from a single correct answer.
 */
export function classifyMastery(
  profile: TopicMasteryProfile,
  now = Date.now()
): MasteryStatus {
  const hasStudied =
    profile.completedChunkIds.length > 0 ||
    profile.completedStages.length > 0 ||
    profile.totalAttempts > 0;

  if (!hasStudied) return 'not_started';

  const isOverdue = profile.nextRevisionAt !== undefined && profile.nextRevisionAt <= now;

  // Check Mastered gate first: >= 3 sessions, >= 85% accuracy, >= 2 revisions, no overdue, streak >= 2
  const recent = profile.recentSessionAccuracies;
  const recentAllHigh = recent.length >= 3 && recent.slice(-3).every((a) => a >= 85);
  if (
    profile.totalAttempts >= 6 &&
    profile.accuracyPercent >= 85 &&
    profile.revisionCount >= 2 &&
    recentAllHigh &&
    !isOverdue &&
    profile.forgottenCount <= 1
  ) {
    return 'mastered';
  }

  if (profile.totalAttempts >= 3 && profile.accuracyPercent < 55) {
    return 'weak';
  }

  if (isOverdue && profile.totalAttempts > 0) {
    return 'needs_revision';
  }

  if (
    profile.totalAttempts >= 4 &&
    profile.accuracyPercent >= 78 &&
    profile.revisionCount >= 1
  ) {
    return 'strong';
  }

  // Improving: accuracy rising across recent sessions or moderate recovery after weakness
  if (
    recent.length >= 2 &&
    recent[recent.length - 1] > recent[recent.length - 2] &&
    profile.accuracyPercent >= 55
  ) {
    return 'improving';
  }

  if (profile.totalAttempts >= 3 && profile.accuracyPercent >= 55 && profile.accuracyPercent < 78) {
    return isOverdue ? 'needs_revision' : 'improving';
  }

  return 'learning';
}

export interface StudyRecommendation {
  chapterId: string;
  subjectId: string;
  title: string;
  priorityScore: number;
  reason: string;
  actionType: 'overdue_revision' | 'weak_topic' | 'forgotten_facts' | 'high_importance' | 'continue_chapter';
}

/**
 * Ranks what the student should study next:
 * Priority: overdue revisions > frequently forgotten > weak topics > exam-important unfinished > other unfinished.
 * Deliberately penalizes already mastered topics so easy topics are never favored.
 */
export function recommendNextTopics(
  chapters: Chapter[],
  masteryMap: Record<string, TopicMasteryProfile>,
  wrongAnswers: WrongAnswerEntry[],
  flashcards: Flashcard[],
  now = Date.now()
): StudyRecommendation[] {
  const recs: StudyRecommendation[] = chapters.map((chapter) => {
    const profile = masteryMap[chapter.id] ?? createEmptyMastery(chapter);
    const status = classifyMastery(profile, now);
    const unresolvedWrongs = wrongAnswers.filter(
      (w) => w.chapterId === chapter.id && !w.resolved
    );
    const dueCards = flashcards.filter(
      (f) => f.chapterId === chapter.id && f.nextReviewAt <= now
    );
    const recurringWrongs = unresolvedWrongs.filter((w) => w.isRecurringWeakness).length;

    let score = 0;
    let reason = 'Continue building mastery in this chapter';
    let actionType: StudyRecommendation['actionType'] = 'continue_chapter';

    const overdueRevision =
      (profile.nextRevisionAt !== undefined && profile.nextRevisionAt <= now) || dueCards.length > 0;

    if (overdueRevision) {
      const overdueDays = profile.nextRevisionAt
        ? Math.max(1, Math.round((now - profile.nextRevisionAt) / DAY_MS))
        : 1;
      score += 400 + dueCards.length * 6 + overdueDays * 3;
      reason =
        dueCards.length > 0
          ? `${dueCards.length} flashcard${dueCards.length > 1 ? 's' : ''} due for revision`
          : `Revision overdue by ${overdueDays} day${overdueDays > 1 ? 's' : ''}`;
      actionType = 'overdue_revision';
    }

    if (recurringWrongs > 0 || profile.forgottenCount >= 2) {
      score += 200 + recurringWrongs * 15 + profile.forgottenCount * 8;
      if (actionType !== 'overdue_revision') {
        reason = `${recurringWrongs || profile.forgottenCount} frequently forgotten concept${
          (recurringWrongs || profile.forgottenCount) > 1 ? 's' : ''
        } detected`;
        actionType = 'forgotten_facts';
      }
    }

    if (status === 'weak') {
      score += 100 + Math.max(0, 60 - profile.accuracyPercent);
      if (actionType === 'continue_chapter') {
        reason = `Accuracy is ${profile.accuracyPercent}% — targeted reinforcement recommended`;
        actionType = 'weak_topic';
      }
    }

    if (chapter.examImportance === 'high' && status !== 'mastered') {
      score += 40;
      if (actionType === 'continue_chapter') {
        reason = 'High exam weightage topic not yet mastered';
        actionType = 'high_importance';
      }
    } else if (chapter.examImportance === 'medium' && status !== 'mastered') {
      score += 18;
    }

    if (status === 'learning' || status === 'not_started') {
      score += status === 'learning' ? 30 : 20;
    }

    if (status === 'mastered') {
      score -= 80;
      reason = 'Mastered across multiple sessions — scheduled maintenance only';
    }

    return {
      chapterId: chapter.id,
      subjectId: chapter.subjectId,
      title: chapter.title,
      priorityScore: score,
      reason,
      actionType,
    };
  });

  return recs.sort((a, b) => b.priorityScore - a.priorityScore);
}

/**
 * Generates an interleaved mixed-topic practice set pulling evenly across subjects
 * (e.g., 2 History, 2 Geography, 2 Polity, 2 Science, 2 Static GK) rather than blocking one topic.
 */
export function buildInterleavedQuiz(
  chapters: Chapter[],
  targetCount = 10,
  preferredSubjectIds?: string[]
): Question[] {
  const bySubject = new Map<string, Question[]>();
  const allowed = preferredSubjectIds && preferredSubjectIds.length > 0
    ? new Set(preferredSubjectIds)
    : null;

  for (const ch of chapters) {
    if (allowed && !allowed.has(ch.subjectId)) continue;
    for (const q of ch.questions) {
      if (!q.isApproved) continue;
      if (q.type === 'flashcard' || q.type === 'short_answer') continue;
      const list = bySubject.get(ch.subjectId) ?? [];
      list.push(q);
      bySubject.set(ch.subjectId, list);
    }
  }

  // Round-robin pick across subjects to guarantee interleaving
  const buckets = Array.from(bySubject.values()).filter((b) => b.length > 0);
  const result: Question[] = [];
  let cursor = 0;

  // Prefer mixing difficulties: easy -> medium -> hard alternating
  for (const bucket of buckets) {
    bucket.sort((a, b) => {
      const rank = { easy: 0, medium: 1, hard: 2 };
      return rank[a.difficulty] - rank[b.difficulty];
    });
  }

  while (result.length < targetCount && buckets.some((b) => b.length > 0)) {
    const bucket = buckets[cursor % buckets.length];
    if (bucket.length > 0) {
      const next = bucket.shift();
      if (next) result.push(next);
    }
    cursor += 1;
  }

  return result;
}

export interface ExamScoreSummary {
  attempted: number;
  correct: number;
  incorrect: number;
  skipped: number;
  score: number;
  maxScore: number;
  accuracyPercent: number;
  breakdown: ExamAttempt['questionBreakdown'];
}

export function scoreExamAttempt(
  questions: Question[],
  answers: Record<string, string | null>,
  timePerQuestion: Record<string, number>,
  positiveMark: number,
  negativeMark: number
): ExamScoreSummary {
  let attempted = 0;
  let correct = 0;
  let incorrect = 0;
  let skipped = 0;

  const breakdown: ExamAttempt['questionBreakdown'] = questions.map((q) => {
    const raw = answers[q.id] ?? null;
    const expected = Array.isArray(q.correctAnswer)
      ? q.correctAnswer.join(' → ')
      : String(q.correctAnswer);

    if (raw === null || raw.trim() === '') {
      skipped += 1;
      return {
        questionId: q.id,
        subjectId: q.subjectId,
        chapterId: q.chapterId,
        selectedAnswer: null,
        correctAnswer: expected,
        isCorrect: false,
        timeSpentSeconds: timePerQuestion[q.id] ?? 0,
      };
    }

    attempted += 1;
    const isCorrect = normalizeAnswer(raw) === normalizeAnswer(expected);
    if (isCorrect) correct += 1;
    else incorrect += 1;

    return {
      questionId: q.id,
      subjectId: q.subjectId,
      chapterId: q.chapterId,
      selectedAnswer: raw,
      correctAnswer: expected,
      isCorrect,
      timeSpentSeconds: timePerQuestion[q.id] ?? 0,
    };
  });

  const rawScore = correct * positiveMark - incorrect * negativeMark;
  const maxScore = questions.length * positiveMark;
  const accuracyPercent = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;

  return {
    attempted,
    correct,
    incorrect,
    skipped,
    score: Number(rawScore.toFixed(2)),
    maxScore: Number(maxScore.toFixed(2)),
    accuracyPercent,
    breakdown,
  };
}

export function normalizeAnswer(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ').replace(/[.,;:!?]+$/g, '');
}

export function computeSubjectStats(
  subjects: Subject[],
  chapters: Chapter[],
  masteryMap: Record<string, TopicMasteryProfile>
): Array<{
  subjectId: string;
  name: string;
  totalChapters: number;
  completedChapters: number;
  avgAccuracy: number;
  totalAttempts: number;
  weakCount: number;
}> {
  return subjects.map((subject) => {
    const chs = chapters.filter((c) => c.subjectId === subject.id);
    let totalAttempts = 0;
    let totalCorrect = 0;
    let completedChapters = 0;
    let weakCount = 0;

    for (const ch of chs) {
      const m = masteryMap[ch.id];
      if (!m) continue;
      totalAttempts += m.totalAttempts;
      totalCorrect += m.correctAttempts;
      const status = classifyMastery(m);
      if (status === 'strong' || status === 'mastered') {
        completedChapters += 1;
      }
      if (status === 'weak') {
        weakCount += 1;
      }
    }

    const avgAccuracy = totalAttempts > 0 ? Math.round((totalCorrect / totalAttempts) * 100) : 0;
    return {
      subjectId: subject.id,
      name: subject.name,
      totalChapters: chs.length,
      completedChapters,
      avgAccuracy,
      totalAttempts,
      weakCount,
    };
  });
}

export function computeStudyStreak(logs: StudyTimeLog[], todayStr: string): number {
  const activeDates = new Set(logs.filter((l) => l.seconds >= 60).map((l) => l.date));
  if (activeDates.size === 0) return 0;

  let streak = 0;
  const cursor = new Date(`${todayStr}T12:00:00Z`);

  // Allow streak to continue if today has no log yet but yesterday does
  if (!activeDates.has(cursor.toISOString().slice(0, 10))) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  while (activeDates.has(cursor.toISOString().slice(0, 10))) {
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

export function todayKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}
