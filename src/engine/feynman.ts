export interface FeynmanChecklistItem {
  id: string;
  label: string;
  guidance: string;
}

export interface FeynmanReadinessCheck {
  wordCount: number;
  hasSufficientDepth: boolean;
  checkedCount: number;
  totalPoints: number;
  coveragePercent: number;
  status: 'needs_draft' | 'needs_review' | 'partial' | 'complete';
  feedback: string;
}

/**
 * Evaluates a student's Feynman explanation using deliberate structural reflection and
 * explicit rubric verification — intentionally does NOT mark answers correct merely for keyword overlap.
 */
export function assessFeynmanSelfCheck(
  explanationText: string,
  essentialPoints: FeynmanChecklistItem[],
  checkedPointIds: string[]
): FeynmanReadinessCheck {
  const words = explanationText
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const wordCount = words.length;
  const totalPoints = essentialPoints.length;
  const validIds = new Set(essentialPoints.map((p) => p.id));
  const checkedCount = checkedPointIds.filter((id) => validIds.has(id)).length;
  const coveragePercent = totalPoints > 0 ? Math.round((checkedCount / totalPoints) * 100) : 0;

  if (wordCount < 15) {
    return {
      wordCount,
      hasSufficientDepth: false,
      checkedCount,
      totalPoints,
      coveragePercent,
      status: 'needs_draft',
      feedback: 'Write at least a few complete sentences in your own words before checking off rubric points.',
    };
  }

  if (checkedCount === 0) {
    return {
      wordCount,
      hasSufficientDepth: true,
      checkedCount,
      totalPoints,
      coveragePercent,
      status: 'needs_review',
      feedback: 'Review each essential concept below and confirm honestly whether your explanation accurately conveys its meaning.',
    };
  }

  if (checkedCount < totalPoints) {
    return {
      wordCount,
      hasSufficientDepth: true,
      checkedCount,
      totalPoints,
      coveragePercent,
      status: 'partial',
      feedback: `You covered ${checkedCount} of ${totalPoints} essential points. Revisit the missing ideas and refine your explanation without copying notes.`,
    };
  }

  return {
    wordCount,
    hasSufficientDepth: true,
    checkedCount,
    totalPoints,
    coveragePercent,
    status: 'complete',
    feedback: 'All essential rubric points verified. For deeper retention, revisit this explanation during your next spaced revision.',
  };
}
