import {
  ConfidenceLevel,
  DAY_MS,
  DifficultyRating,
  Flashcard,
  INITIAL_REVISION_INTERVALS,
} from './types';

export interface ReviewInput {
  isCorrect: boolean;
  responseTimeMs: number;
  confidence: ConfidenceLevel;
  difficulty: DifficultyRating;
  now?: number;
}

export interface ReviewResult {
  repetitions: number;
  intervalDays: number;
  easeFactor: number;
  lapses: number;
  nextReviewAt: number;
  lastReviewedAt: number;
  lastConfidence: ConfidenceLevel;
  lastResponseTimeMs: number;
  lastDifficulty: DifficultyRating;
  isDifficult: boolean;
}

/**
 * Adaptive spaced-repetition algorithm anchored to the 1 -> 3 -> 7 -> 14 -> 30 day ladder.
 * Dynamically adapts intervals using correctness, response latency, confidence, difficulty rating,
 * and prior failure count (lapses). Never treats a single correct recall as mastery.
 */
export function computeNextReview(card: Flashcard, input: ReviewInput): ReviewResult {
  const now = input.now ?? Date.now();
  const minEase = 1.3;
  const maxEase = 3.0;
  let ease = Number.isFinite(card.easeFactor) ? card.easeFactor : 2.5;
  let reps = card.repetitions ?? 0;
  let lapses = card.lapses ?? 0;
  let intervalDays = card.intervalDays ?? 0;

  const isEffectiveFailure = !input.isCorrect || input.difficulty === 'again';

  if (isEffectiveFailure) {
    lapses += 1;
    reps = 0;
    // Schedule an earlier revision on forget; repeated failures shorten to 0.5 day (12 hours)
    intervalDays = lapses >= 2 ? 0.5 : 1;
    ease = Math.max(minEase, Number((ease - 0.2).toFixed(2)));

    return {
      repetitions: reps,
      intervalDays,
      easeFactor: ease,
      lapses,
      nextReviewAt: now + Math.round(intervalDays * DAY_MS),
      lastReviewedAt: now,
      lastConfidence: input.confidence,
      lastResponseTimeMs: Math.max(0, Math.round(input.responseTimeMs)),
      lastDifficulty: input.difficulty,
      isDifficult: lapses >= 2 || card.isDifficult === true,
    };
  }

  // Correct recall path
  reps += 1;

  // Base ladder: 1, 3, 7, 14, 30 days
  if (reps <= INITIAL_REVISION_INTERVALS.length) {
    intervalDays = INITIAL_REVISION_INTERVALS[reps - 1];
  } else {
    intervalDays = Math.round(Math.max(30, intervalDays) * ease);
  }

  // Dynamic multipliers from difficulty rating, confidence, and retrieval latency
  let multiplier = 1.0;

  if (input.difficulty === 'hard') {
    multiplier *= 0.75;
    ease = Math.max(minEase, Number((ease - 0.12).toFixed(2)));
  } else if (input.difficulty === 'easy') {
    multiplier *= 1.25;
    ease = Math.min(maxEase, Number((ease + 0.12).toFixed(2)));
  } else {
    // 'good'
    ease = Math.min(maxEase, Number((ease + 0.02).toFixed(2)));
  }

  // Low confidence dampens interval even when correct (guessing guard)
  if (input.confidence === 1) {
    multiplier *= 0.7;
  } else if (input.confidence === 3) {
    multiplier *= 1.1;
  }

  // Slow response (> 15s) signals fragile retrieval; fast (< 5s) with high confidence rewards spacing
  if (input.responseTimeMs > 15000) {
    multiplier *= 0.85;
  } else if (input.responseTimeMs < 5000 && input.confidence >= 2) {
    multiplier *= 1.08;
  }

  // Prior lapses introduce cautious recovery
  if (lapses >= 2 && reps <= 2) {
    multiplier *= 0.8;
  }

  intervalDays = Math.max(1, Math.round(intervalDays * multiplier));

  return {
    repetitions: reps,
    intervalDays,
    easeFactor: ease,
    lapses,
    nextReviewAt: now + intervalDays * DAY_MS,
    lastReviewedAt: now,
    lastConfidence: input.confidence,
    lastResponseTimeMs: Math.max(0, Math.round(input.responseTimeMs)),
    lastDifficulty: input.difficulty,
    isDifficult: input.difficulty === 'hard' || (lapses >= 2 && reps < 3),
  };
}

export function previewIntervals(card: Flashcard): Record<DifficultyRating, number> {
  return {
    again: computeNextReview(card, {
      isCorrect: false,
      responseTimeMs: 8000,
      confidence: 1,
      difficulty: 'again',
    }).intervalDays,
    hard: computeNextReview(card, {
      isCorrect: true,
      responseTimeMs: 12000,
      confidence: 2,
      difficulty: 'hard',
    }).intervalDays,
    good: computeNextReview(card, {
      isCorrect: true,
      responseTimeMs: 7000,
      confidence: 2,
      difficulty: 'good',
    }).intervalDays,
    easy: computeNextReview(card, {
      isCorrect: true,
      responseTimeMs: 3500,
      confidence: 3,
      difficulty: 'easy',
    }).intervalDays,
  };
}

export function formatInterval(days: number): string {
  if (days < 1) {
    const hrs = Math.max(1, Math.round(days * 24));
    return `${hrs}h`;
  }
  if (days === 1) return '1 day';
  if (days < 30) return `${days} days`;
  const months = (days / 30).toFixed(days % 30 === 0 ? 0 : 1);
  return `${months} mo`;
}

export function getDueFlashcards(cards: Flashcard[], now = Date.now()): Flashcard[] {
  return cards
    .filter((c) => c.nextReviewAt <= now)
    .sort((a, b) => a.nextReviewAt - b.nextReviewAt);
}

export function getUpcomingFlashcards(
  cards: Flashcard[],
  now = Date.now(),
  horizonDays = 7
): Flashcard[] {
  const cutoff = now + horizonDays * DAY_MS;
  return cards
    .filter((c) => c.nextReviewAt > now && c.nextReviewAt <= cutoff)
    .sort((a, b) => a.nextReviewAt - b.nextReviewAt);
}
