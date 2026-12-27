export type SubjectId =
  | 'history'
  | 'geography'
  | 'polity'
  | 'economy'
  | 'science'
  | 'static-gk'
  | 'art-culture'
  | 'environment'
  | 'other';

export type MasteryStatus =
  | 'not_started'
  | 'learning'
  | 'needs_revision'
  | 'weak'
  | 'improving'
  | 'strong'
  | 'mastered';

export type QuestionType =
  | 'mcq'
  | 'fill_blank'
  | 'true_false'
  | 'match'
  | 'flashcard'
  | 'one_word'
  | 'short_answer'
  | 'chronological'
  | 'identification';

export type ConfidenceLevel = 1 | 2 | 3; // 1 = Low, 2 = Medium, 3 = High
export type DifficultyRating = 'again' | 'hard' | 'good' | 'easy';
export type TimeCategory = 'reading' | 'retrieving' | 'revising' | 'testing';

export type VisualKind =
  | 'timeline'
  | 'flowchart'
  | 'diagram'
  | 'concept_map'
  | 'geo_map'
  | 'comparison';

export interface Subject {
  id: string;
  slug: SubjectId | string;
  name: string;
  description: string;
  order: number;
  isCustom?: boolean;
}

export interface KeyTerm {
  term: string;
  definition: string;
  category: 'date' | 'person' | 'place' | 'article' | 'definition' | 'fact' | 'keyword';
}

export interface ComparisonRow {
  feature: string;
  values: string[];
}

export interface LearningChunk {
  id: string;
  title: string;
  summary: string;
  body: string;
  verifiedFacts: string[];
  explanatoryNote?: string;
  highlights: KeyTerm[];
  expandableDetail?: {
    label: string;
    content: string;
  };
  comparisonTable?: {
    columns: string[];
    rows: ComparisonRow[];
  };
  sourceExcerpt?: string;
}

export interface VisualNode {
  id: string;
  label: string;
  sublabel?: string;
  detail: string;
  tag?: string;
  group?: string;
  x?: number; // percentage or SVG coordinate (0-100)
  y?: number;
  year?: string;
  connections?: string[];
}

export interface VisualArtifact {
  id: string;
  kind: VisualKind;
  title: string;
  caption: string;
  nodes: VisualNode[];
  edges?: Array<{ from: string; to: string; label?: string }>;
}

export interface MnemonicItem {
  id: string;
  title: string;
  phrase: string;
  breakdown: Array<{ cue: string; meaning: string }>;
  targetFacts: string;
}

export interface MemoryOptimization {
  mnemonics: MnemonicItem[];
  storyNarrative?: {
    title: string;
    segments: Array<{ beat: string; text: string; factAnchor: string }>;
  };
  chunkGroups: Array<{ category: string; items: string[] }>;
  associations: Array<{ newConcept: string; priorConcept: string; bridge: string }>;
  whyHowQuestions: Array<{ id: string; question: string; reasoning: string }>;
  feynmanPrompt: {
    prompt: string;
    essentialPoints: Array<{ id: string; label: string; guidance: string }>;
  };
}

export interface MatchPair {
  left: string;
  right: string;
}

export interface Question {
  id: string;
  chapterId: string;
  subjectId: string;
  chunkId?: string;
  type: QuestionType;
  prompt: string;
  options?: string[];
  correctAnswer: string | string[]; // array for chronological / match ordering
  matchPairs?: MatchPair[];
  explanation: string;
  optionExplanations?: Record<string, string>;
  difficulty: 'easy' | 'medium' | 'hard';
  sourceFact?: string;
  isVerified: boolean;
  isApproved: boolean;
  isDifficult?: boolean;
  tags?: string[];
  examImportant?: boolean;
}

export interface Flashcard {
  id: string;
  chapterId: string;
  subjectId: string;
  chunkId?: string;
  front: string;
  back: string;
  hint?: string;
  sourceFact?: string;
  // Spaced repetition state
  repetitions: number;
  intervalDays: number;
  easeFactor: number;
  lapses: number;
  nextReviewAt: number; // epoch ms
  lastReviewedAt?: number;
  lastConfidence?: ConfidenceLevel;
  lastResponseTimeMs?: number;
  lastDifficulty?: DifficultyRating;
  isDifficult?: boolean;
}

export interface Subtopic {
  id: string;
  title: string;
  completed: boolean;
}

export interface Chapter {
  id: string;
  subjectId: string;
  title: string;
  subtitle?: string;
  isSample?: boolean;
  examImportance: 'high' | 'medium' | 'standard';
  estimatedMinutes: number;
  introduction: {
    overview: string;
    whatYouWillLearn: string[];
    prerequisites: string[];
    objectives: string[];
  };
  subtopics: Subtopic[];
  chunks: LearningChunk[];
  visuals: VisualArtifact[];
  memory: MemoryOptimization;
  questions: Question[];
  sourceRawText?: string;
  sourceType?: 'manual' | 'notes' | 'table' | 'pdf' | 'docx' | 'image' | 'question_bank';
  ambiguityFlags?: string[];
  createdAt: number;
  updatedAt: number;
}

export interface TopicMasteryProfile {
  chapterId: string;
  subjectId: string;
  status: MasteryStatus;
  completedChunkIds: string[];
  completedStages: number[]; // 1..8
  totalAttempts: number;
  correctAttempts: number;
  accuracyPercent: number;
  avgResponseTimeMs: number;
  recallSuccessRate: number;
  avgConfidence: number;
  revisionCount: number;
  sessionSuccessStreak: number;
  forgottenCount: number;
  lastStudiedAt?: number;
  nextRevisionAt?: number;
  recentSessionAccuracies: number[]; // last 6 sessions for mastery gate
}

export interface WrongAnswerEntry {
  id: string;
  questionId: string;
  chapterId: string;
  subjectId: string;
  prompt: string;
  studentAnswer: string;
  correctAnswer: string;
  explanation: string;
  mistakeDate: number;
  incorrectCount: number;
  isRecurringWeakness: boolean;
  nextRevisionAt: number;
  resolved: boolean;
}

export interface ExamAttempt {
  id: string;
  mode: 'topic' | 'subject' | 'mixed' | 'full_mock';
  title: string;
  startedAt: number;
  completedAt: number;
  durationSeconds: number;
  totalQuestions: number;
  attempted: number;
  correct: number;
  incorrect: number;
  skipped: number;
  positiveMark: number;
  negativeMark: number;
  score: number;
  maxScore: number;
  accuracyPercent: number;
  questionBreakdown: Array<{
    questionId: string;
    subjectId: string;
    chapterId: string;
    selectedAnswer: string | null;
    correctAnswer: string;
    isCorrect: boolean;
    timeSpentSeconds: number;
  }>;
}

export interface StudyTimeLog {
  id: string;
  date: string; // YYYY-MM-DD
  category: TimeCategory;
  seconds: number;
  subjectId?: string;
  chapterId?: string;
  accuracy?: number; // optional session accuracy %
  questionsCount?: number;
  correctCount?: number;
  timestamp: number;
}

export interface FeynmanSubmission {
  id: string;
  chapterId: string;
  explanationText: string;
  checkedPointIds: string[];
  reflectionNote?: string;
  aiFeedback?: {
    summary: string;
    missingConcepts: string[];
    misconceptions: string[];
    pointAssessments: Array<{ id: string; met: boolean; reason: string }>;
  };
  updatedAt: number;
}

export interface DailyGoals {
  learningMinutesTarget: number;
  revisionCardsTarget: number;
  questionsTarget: number;
}

export interface DraftParsedContent {
  title: string;
  subjectId: string;
  sourceRawText: string;
  sourceType: Chapter['sourceType'];
  mode: 'gemini' | 'deterministic';
  overview: string;
  objectives: string[];
  chunks: LearningChunk[];
  verifiedFacts: string[];
  ambiguityFlags: string[];
  questions: Question[];
  flashcards: Flashcard[];
  visualSuggestion?: VisualArtifact;
  mnemonicSuggestion?: MnemonicItem;
}

export interface AppState {
  subjects: Subject[];
  chapters: Chapter[];
  mastery: Record<string, TopicMasteryProfile>;
  flashcards: Flashcard[];
  wrongAnswers: WrongAnswerEntry[];
  examAttempts: ExamAttempt[];
  timeLogs: StudyTimeLog[];
  feynmanSubmissions: Record<string, FeynmanSubmission>;
  dailyGoals: DailyGoals;
  streakDays: number;
  lastActiveDate: string;
  theme: 'light' | 'dark';
  lastChapterId?: string;
  lastStage?: number;
}

export const INITIAL_REVISION_INTERVALS = [1, 3, 7, 14, 30] as const;

export const MASTERY_LABELS: Record<MasteryStatus, string> = {
  not_started: 'Not started',
  learning: 'Learning',
  needs_revision: 'Needs revision',
  weak: 'Weak',
  improving: 'Improving',
  strong: 'Strong',
  mastered: 'Mastered',
};

export const DAY_MS = 24 * 60 * 60 * 1000;
