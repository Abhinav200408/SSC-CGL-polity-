import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeNextReview,
  formatInterval,
  getDueFlashcards,
} from './spacedRepetition';
import {
  buildInterleavedQuiz,
  classifyMastery,
  computeStudyStreak,
  recommendNextTopics,
  scoreExamAttempt,
} from './adaptive';
import { parseContentDeterministically } from './contentParser';
import { assessFeynmanSelfCheck } from './feynman';
import { Chapter, DAY_MS, Flashcard, TopicMasteryProfile } from './types';

function makeCard(overrides: Partial<Flashcard> = {}): Flashcard {
  return {
    id: 'c1',
    chapterId: 'ch1',
    subjectId: 'polity',
    front: 'Article 17?',
    back: 'Abolition of Untouchability',
    repetitions: 0,
    intervalDays: 0,
    easeFactor: 2.5,
    lapses: 0,
    nextReviewAt: 1000,
    ...overrides,
  };
}

function makeChapter(overrides: Partial<Chapter> = {}): Chapter {
  return {
    id: overrides.id ?? 'ch1',
    subjectId: overrides.subjectId ?? 'polity',
    title: overrides.title ?? 'Fundamental Rights',
    examImportance: overrides.examImportance ?? 'high',
    estimatedMinutes: 25,
    introduction: {
      overview: 'Sample',
      whatYouWillLearn: [],
      prerequisites: [],
      objectives: [],
    },
    subtopics: [],
    chunks: [],
    visuals: [],
    memory: {
      mnemonics: [],
      chunkGroups: [],
      associations: [],
      whyHowQuestions: [],
      feynmanPrompt: { prompt: '', essentialPoints: [] },
    },
    questions: overrides.questions ?? [],
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

test('spaced repetition follows 1 -> 3 -> 7 -> 14 -> 30 initial ladder on good steady recall', () => {
  const now = 1_700_000_000_000;
  let card = makeCard();
  const expected: number[] = [];

  for (let i = 0; i < 5; i++) {
    const res = computeNextReview(card, {
      isCorrect: true,
      responseTimeMs: 7000,
      confidence: 2,
      difficulty: 'good',
      now,
    });
    expected.push(res.intervalDays);
    card = { ...card, ...res };
  }

  assert.deepEqual(expected, [1, 3, 7, 14, 30]);
});

test('forgetting resets repetitions and schedules shorter interval on repeated lapses', () => {
  const now = 1_700_000_000_000;
  const strongCard = makeCard({ repetitions: 4, intervalDays: 14, lapses: 0 });
  const firstFail = computeNextReview(strongCard, {
    isCorrect: false,
    responseTimeMs: 11000,
    confidence: 1,
    difficulty: 'again',
    now,
  });
  assert.equal(firstFail.repetitions, 0);
  assert.equal(firstFail.lapses, 1);
  assert.equal(firstFail.intervalDays, 1);

  const secondFail = computeNextReview(
    { ...strongCard, ...firstFail },
    {
      isCorrect: false,
      responseTimeMs: 9000,
      confidence: 1,
      difficulty: 'again',
      now,
    }
  );
  assert.equal(secondFail.lapses, 2);
  assert.equal(secondFail.intervalDays, 0.5);
  assert.equal(secondFail.isDifficult, true);
  assert.equal(formatInterval(secondFail.intervalDays), '12h');
});

test('low confidence dampens interval even when answer is correct', () => {
  const now = 1_700_000_000_000;
  const base = makeCard({ repetitions: 2, intervalDays: 3 });
  const confident = computeNextReview(base, {
    isCorrect: true,
    responseTimeMs: 4000,
    confidence: 3,
    difficulty: 'good',
    now,
  });
  const guessing = computeNextReview(base, {
    isCorrect: true,
    responseTimeMs: 16000,
    confidence: 1,
    difficulty: 'good',
    now,
  });
  assert.ok(confident.intervalDays > guessing.intervalDays);
});

test('due flashcard selector sorts oldest overdue first', () => {
  const now = 5000;
  const due = getDueFlashcards(
    [
      makeCard({ id: 'a', nextReviewAt: 4000 }),
      makeCard({ id: 'b', nextReviewAt: 2000 }),
      makeCard({ id: 'c', nextReviewAt: 9000 }),
    ],
    now
  );
  assert.deepEqual(
    due.map((c) => c.id),
    ['b', 'a']
  );
});

test('classifyMastery never marks a topic mastered after a single correct answer', () => {
  const now = 1_700_000_000_000;
  const singleSuccess: TopicMasteryProfile = {
    chapterId: 'ch1',
    subjectId: 'polity',
    status: 'learning',
    completedChunkIds: ['k1'],
    completedStages: [1, 5],
    totalAttempts: 1,
    correctAttempts: 1,
    accuracyPercent: 100,
    avgResponseTimeMs: 4000,
    recallSuccessRate: 100,
    avgConfidence: 3,
    revisionCount: 0,
    sessionSuccessStreak: 1,
    forgottenCount: 0,
    recentSessionAccuracies: [100],
  };
  assert.notEqual(classifyMastery(singleSuccess, now), 'mastered');

  const trulyMastered: TopicMasteryProfile = {
    ...singleSuccess,
    totalAttempts: 10,
    correctAttempts: 9,
    accuracyPercent: 90,
    revisionCount: 3,
    sessionSuccessStreak: 3,
    recentSessionAccuracies: [88, 92, 95],
    nextRevisionAt: now + 7 * DAY_MS,
  };
  assert.equal(classifyMastery(trulyMastered, now), 'mastered');
});

test('recommendNextTopics prioritizes overdue revisions and weak topics over mastered easy topics', () => {
  const now = 1_700_000_000_000;
  const masteredCh = makeChapter({ id: 'ch-mastered', subjectId: 'static-gk', title: 'Mastered Easy' });
  const weakCh = makeChapter({ id: 'ch-weak', subjectId: 'history', title: 'Weak History' });
  const overdueCh = makeChapter({ id: 'ch-overdue', subjectId: 'polity', title: 'Overdue Polity' });

  const mastery: Record<string, TopicMasteryProfile> = {
    'ch-mastered': {
      chapterId: 'ch-mastered',
      subjectId: 'static-gk',
      status: 'mastered',
      completedChunkIds: ['k1'],
      completedStages: [1, 2, 3, 4, 5, 6, 7, 8],
      totalAttempts: 12,
      correctAttempts: 11,
      accuracyPercent: 92,
      avgResponseTimeMs: 4000,
      recallSuccessRate: 92,
      avgConfidence: 3,
      revisionCount: 3,
      sessionSuccessStreak: 3,
      forgottenCount: 0,
      nextRevisionAt: now + 10 * DAY_MS,
      recentSessionAccuracies: [90, 92, 95],
    },
    'ch-weak': {
      chapterId: 'ch-weak',
      subjectId: 'history',
      status: 'weak',
      completedChunkIds: ['k1'],
      completedStages: [1, 2],
      totalAttempts: 5,
      correctAttempts: 1,
      accuracyPercent: 20,
      avgResponseTimeMs: 12000,
      recallSuccessRate: 20,
      avgConfidence: 1,
      revisionCount: 1,
      sessionSuccessStreak: 0,
      forgottenCount: 3,
      nextRevisionAt: now + 2 * DAY_MS,
      recentSessionAccuracies: [20],
    },
    'ch-overdue': {
      chapterId: 'ch-overdue',
      subjectId: 'polity',
      status: 'needs_revision',
      completedChunkIds: ['k1'],
      completedStages: [1, 2, 5],
      totalAttempts: 4,
      correctAttempts: 3,
      accuracyPercent: 75,
      avgResponseTimeMs: 6000,
      recallSuccessRate: 75,
      avgConfidence: 2,
      revisionCount: 1,
      sessionSuccessStreak: 1,
      forgottenCount: 0,
      nextRevisionAt: now - 3 * DAY_MS,
      recentSessionAccuracies: [75],
    },
  };

  const recs = recommendNextTopics([masteredCh, weakCh, overdueCh], mastery, [], [], now);
  assert.equal(recs[0].chapterId, 'ch-overdue');
  assert.equal(recs[1].chapterId, 'ch-weak');
  assert.equal(recs[2].chapterId, 'ch-mastered');
});

test('buildInterleavedQuiz mixes subjects instead of blocking a single subject', () => {
  const ch1 = makeChapter({
    id: 'ch1',
    subjectId: 'history',
    questions: [
      { id: 'h1', chapterId: 'ch1', subjectId: 'history', type: 'mcq', prompt: 'H1', options: ['a', 'b'], correctAnswer: 'a', explanation: 'e', difficulty: 'easy', isVerified: true, isApproved: true },
      { id: 'h2', chapterId: 'ch1', subjectId: 'history', type: 'mcq', prompt: 'H2', options: ['a', 'b'], correctAnswer: 'a', explanation: 'e', difficulty: 'medium', isVerified: true, isApproved: true },
    ],
  });
  const ch2 = makeChapter({
    id: 'ch2',
    subjectId: 'polity',
    questions: [
      { id: 'p1', chapterId: 'ch2', subjectId: 'polity', type: 'mcq', prompt: 'P1', options: ['a', 'b'], correctAnswer: 'a', explanation: 'e', difficulty: 'easy', isVerified: true, isApproved: true },
      { id: 'p2', chapterId: 'ch2', subjectId: 'polity', type: 'mcq', prompt: 'P2', options: ['a', 'b'], correctAnswer: 'a', explanation: 'e', difficulty: 'medium', isVerified: true, isApproved: true },
    ],
  });

  const mixed = buildInterleavedQuiz([ch1, ch2], 4);
  assert.deepEqual(
    mixed.map((q) => q.subjectId),
    ['history', 'polity', 'history', 'polity']
  );
});

test('scoreExamAttempt applies configurable negative marking accurately', () => {
  const questions = [
    { id: 'q1', chapterId: 'c1', subjectId: 'polity', type: 'mcq' as const, prompt: 'Q1', options: ['A', 'B'], correctAnswer: 'A', explanation: '', difficulty: 'easy' as const, isVerified: true, isApproved: true },
    { id: 'q2', chapterId: 'c1', subjectId: 'polity', type: 'mcq' as const, prompt: 'Q2', options: ['A', 'B'], correctAnswer: 'B', explanation: '', difficulty: 'easy' as const, isVerified: true, isApproved: true },
    { id: 'q3', chapterId: 'c1', subjectId: 'polity', type: 'mcq' as const, prompt: 'Q3', options: ['A', 'B'], correctAnswer: 'A', explanation: '', difficulty: 'easy' as const, isVerified: true, isApproved: true },
  ];
  const summary = scoreExamAttempt(
    questions,
    { q1: 'A', q2: 'A', q3: null },
    { q1: 10, q2: 12, q3: 0 },
    2,
    0.5
  );
  assert.equal(summary.correct, 1);
  assert.equal(summary.incorrect, 1);
  assert.equal(summary.skipped, 1);
  assert.equal(summary.score, 1.5);
  assert.equal(summary.maxScore, 6);
  assert.equal(summary.accuracyPercent, 50);
});

test('parseContentDeterministically preserves source facts, builds flashcards, and flags sparse notes', () => {
  const parsed = parseContentDeterministically({
    title: 'Sample Polity Notes',
    subjectId: 'polity',
    rawText: `Article 14\nEquality before Law: The State shall not deny to any person equality before the law within the territory of India.\n\n1950\nConstitution came into force in 1950.\n\nQ: Which article guarantees equality before law?\nA: Article 14`,
    sourceType: 'notes',
  });

  assert.equal(parsed.mode, 'deterministic');
  assert.ok(parsed.chunks.length >= 2);
  assert.ok(parsed.flashcards.length >= 1);
  assert.ok(parsed.questions.some((q) => q.type === 'short_answer'));
  assert.ok(parsed.questions.every((q) => q.isApproved === false));

  const sparse = parseContentDeterministically({
    title: 'Tiny Note',
    subjectId: 'history',
    rawText: 'Brief line only.',
    sourceType: 'manual',
  });
  assert.ok(sparse.ambiguityFlags.length >= 1);
});

test('assessFeynmanSelfCheck requires depth and explicit checklist verification', () => {
  const points = [
    { id: 'p1', label: 'Core rule', guidance: 'Explain main principle' },
    { id: 'p2', label: 'Exception', guidance: 'Name exception' },
  ];
  const shortDraft = assessFeynmanSelfCheck('too short', points, ['p1', 'p2']);
  assert.equal(shortDraft.status, 'needs_draft');

  const partial = assessFeynmanSelfCheck(
    'This concept establishes a foundational legal guarantee protecting individuals against arbitrary state action in everyday situations and legal disputes.',
    points,
    ['p1']
  );
  assert.equal(partial.status, 'partial');
  assert.equal(partial.coveragePercent, 50);
});

test('computeStudyStreak counts consecutive active days accurately', () => {
  const streak = computeStudyStreak(
    [
      { id: '1', date: '2026-12-27', category: 'reading', seconds: 300, timestamp: 1 },
      { id: '2', date: '2026-12-26', category: 'revising', seconds: 240, timestamp: 2 },
      { id: '3', date: '2026-12-25', category: 'retrieving', seconds: 180, timestamp: 3 },
      { id: '4', date: '2026-12-23', category: 'testing', seconds: 600, timestamp: 4 },
    ],
    '2026-12-27'
  );
  assert.equal(streak, 3);
});
