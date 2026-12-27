import { Chapter, Flashcard } from '../engine/types';
import { POLITY_PART1_CHAPTERS, POLITY_PART1_FLASHCARDS } from './polityPart1';
import { POLITY_PART2_CHAPTERS, POLITY_PART2_FLASHCARDS } from './polityPart2';

export const POLITY_CHAPTERS: Chapter[] = [
  ...POLITY_PART1_CHAPTERS,
  ...POLITY_PART2_CHAPTERS,
];

export const POLITY_FLASHCARDS: Flashcard[] = [
  ...POLITY_PART1_FLASHCARDS,
  ...POLITY_PART2_FLASHCARDS,
];
