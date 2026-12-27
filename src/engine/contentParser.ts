import type {
  DraftParsedContent,
  Flashcard,
  KeyTerm,
  LearningChunk,
  Question,
} from './types.ts';

function makeId(prefix: string, idx: number): string {
  return `${prefix}-${Date.now().toString(36)}-${idx}`;
}

/**
 * Extracts explicit dates, constitutional articles, and definition patterns directly from
 * user-supplied source text without inventing any facts.
 */
export function extractKeyTermsFromText(text: string): KeyTerm[] {
  const terms: KeyTerm[] = [];
  const seen = new Set<string>();

  const pushTerm = (term: KeyTerm) => {
    const key = term.term.toLowerCase();
    if (seen.has(key) || term.term.length < 2) return;
    seen.add(key);
    terms.push(term);
  };

  // Constitutional Articles (e.g. "Article 14", "Articles 12-35")
  const articleMatches = text.match(/\bArticles?\s+\d+[A-Z]?(?:\s*(?:[-–]|to)\s*\d+[A-Z]?)?\b/gi) ?? [];
  for (const m of articleMatches.slice(0, 8)) {
    pushTerm({ term: m.trim(), definition: 'Cited in source material', category: 'article' });
  }

  // Years (1000-2099)
  const yearMatches = text.match(/\b(1[0-9]{3}|20[0-9]{2})\b/g) ?? [];
  for (const y of yearMatches.slice(0, 8)) {
    pushTerm({ term: y, definition: 'Date/year referenced in source text', category: 'date' });
  }

  // Explicit "Term: Definition" or "Term - Definition" lines
  const lines = text.split('\n');
  for (const line of lines) {
    const cleaned = line.replace(/^[-*•\d.)\s]+/, '').trim();
    const match = cleaned.match(/^([A-Za-z0-9\s()/'&-]{3,48}):\s+(.{8,240})$/);
    if (match) {
      pushTerm({
        term: match[1].trim(),
        definition: match[2].trim(),
        category: 'definition',
      });
    }
  }

  return terms.slice(0, 16);
}

/**
 * Deterministic non-AI structural parser.
 * Preserves supplied educational content verbatim, breaks it into digestible chunks,
 * detects tabular rows / existing Q&A blocks, flags missing context, and creates
 * traceable draft questions & flashcards strictly from explicit source lines.
 */
export function parseContentDeterministically(input: {
  title: string;
  subjectId: string;
  rawText: string;
  sourceType: DraftParsedContent['sourceType'];
}): DraftParsedContent {
  const raw = input.rawText.trim();
  const chapterId = `ch-draft-${Date.now().toString(36)}`;
  const paragraphs = raw
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: LearningChunk[] = [];
  const verifiedFacts: string[] = [];
  const ambiguityFlags: string[] = [];
  const questions: Question[] = [];
  const flashcards: Flashcard[] = [];

  if (raw.length < 40) {
    ambiguityFlags.push(
      'Source material is very brief. Add more detailed notes, definitions, or facts before generating a full assessment.'
    );
  }

  // Split into sections by headings or grouped paragraphs
  const sections: Array<{ title: string; body: string }> = [];
  let currentTitle = input.title || 'Core Concept';
  let currentLines: string[] = [];

  for (const block of paragraphs) {
    const firstLine = block.split('\n')[0].trim();
    const isHeading =
      /^#{1,3}\s+/.test(firstLine) ||
      (/^[A-Z0-9][A-Za-z0-9\s&(),:'-]{2,60}$/.test(firstLine) && !firstLine.endsWith('.'));

    if (isHeading && block.split('\n').length === 1 && currentLines.length > 0) {
      sections.push({ title: currentTitle, body: currentLines.join('\n\n') });
      currentTitle = firstLine.replace(/^#{1,3}\s+/, '');
      currentLines = [];
    } else if (isHeading && block.split('\n').length > 1) {
      if (currentLines.length > 0) {
        sections.push({ title: currentTitle, body: currentLines.join('\n\n') });
        currentLines = [];
      }
      currentTitle = firstLine.replace(/^#{1,3}\s+/, '');
      currentLines.push(block.split('\n').slice(1).join('\n').trim());
    } else {
      currentLines.push(block);
    }
  }
  if (currentLines.length > 0) {
    sections.push({ title: currentTitle, body: currentLines.join('\n\n') });
  }

  if (sections.length === 0) {
    sections.push({ title: input.title || 'Source Notes', body: raw });
  }

  sections.forEach((sec, idx) => {
    const sentences = sec.body
      .split(/(?<=[.!?])\s+|\n+/)
      .map((s) => s.replace(/^[-*•]\s*/, '').trim())
      .filter((s) => s.length > 12);

    const highlights = extractKeyTermsFromText(sec.body);
    const chunkFacts = sentences.slice(0, 6);
    chunkFacts.forEach((f) => {
      if (!verifiedFacts.includes(f)) verifiedFacts.push(f);
    });

    // Detect CSV / pipe tables inside section
    let comparisonTable: LearningChunk['comparisonTable'];
    const tableLines = sec.body
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.includes('|') || (l.split('\t').length >= 2));

    if (tableLines.length >= 2) {
      const sep = tableLines[0].includes('|') ? '|' : '\t';
      const parsed = tableLines
        .filter((l) => !/^[-|\s:]+$/.test(l))
        .map((l) => l.split(sep).map((c) => c.trim()).filter((c) => c.length > 0));
      if (parsed.length >= 2 && parsed[0].length >= 2) {
        comparisonTable = {
          columns: parsed[0],
          rows: parsed.slice(1).map((r) => ({
            feature: r[0] ?? '',
            values: r.slice(1),
          })),
        };
      }
    }

    const chunkId = makeId('chunk', idx);
    chunks.push({
      id: chunkId,
      title: sec.title,
      summary: sentences[0]?.slice(0, 140) || sec.body.slice(0, 140),
      body: sec.body,
      verifiedFacts: chunkFacts,
      highlights,
      comparisonTable,
      sourceExcerpt: sec.body.slice(0, 260),
    });

    // Detect explicit Q:/A: pairs in supplied notes
    const qaRegex = /Q[:.)]\s*(.+?)\s*(?:\n|\s+)A[:.)]\s*(.+?)(?=\n|$)/gi;
    let qaMatch: RegExpExecArray | null;
    while ((qaMatch = qaRegex.exec(sec.body)) !== null) {
      const qPrompt = qaMatch[1].trim();
      const qAns = qaMatch[2].trim();
      questions.push({
        id: makeId('q', questions.length),
        chapterId,
        subjectId: input.subjectId,
        chunkId,
        type: 'short_answer',
        prompt: qPrompt,
        correctAnswer: qAns,
        explanation: `Directly taken from supplied source section "${sec.title}".`,
        difficulty: 'medium',
        sourceFact: qaMatch[0].trim(),
        isVerified: true,
        isApproved: false,
      });
    }

    // Create traceable flashcards from explicit "Term: Definition" highlights
    highlights
      .filter((h) => h.category === 'definition' && h.definition !== 'Cited in source material')
      .slice(0, 4)
      .forEach((h) => {
        flashcards.push({
          id: makeId('fc', flashcards.length),
          chapterId,
          subjectId: input.subjectId,
          chunkId,
          front: `Define or explain: ${h.term}`,
          back: h.definition,
          sourceFact: `${h.term}: ${h.definition}`,
          repetitions: 0,
          intervalDays: 1,
          easeFactor: 2.5,
          lapses: 0,
          nextReviewAt: Date.now(),
        });

        questions.push({
          id: makeId('q-fb', questions.length),
          chapterId,
          subjectId: input.subjectId,
          chunkId,
          type: 'fill_blank',
          prompt: `____ refers to: ${h.definition}`,
          correctAnswer: h.term,
          explanation: `According to your source notes under "${sec.title}", ${h.term} matches this definition.`,
          difficulty: 'medium',
          sourceFact: `${h.term}: ${h.definition}`,
          isVerified: true,
          isApproved: false,
        });
      });

    // If a sentence has an explicit year, create a chronological/one-word draft card without inventing distractors
    const datedSentence = chunkFacts.find((f) => /\b(1[0-9]{3}|20[0-9]{2})\b/.test(f));
    if (datedSentence) {
      const yr = datedSentence.match(/\b(1[0-9]{3}|20[0-9]{2})\b/)?.[1];
      if (yr) {
        const masked = datedSentence.replace(yr, '____');
        questions.push({
          id: makeId('q-yr', questions.length),
          chapterId,
          subjectId: input.subjectId,
          chunkId,
          type: 'fill_blank',
          prompt: `Complete the year from your source notes: ${masked}`,
          correctAnswer: yr,
          explanation: `Verified directly from your supplied sentence: "${datedSentence}"`,
          difficulty: 'easy',
          sourceFact: datedSentence,
          isVerified: true,
          isApproved: false,
        });
      }
    }
  });

  if (questions.length === 0) {
    ambiguityFlags.push(
      'No explicit Term: Definition pairs, Q:/A: blocks, or dated statements were detected automatically. Add colon-separated definitions or use AI-assisted parsing to draft questions.'
    );
  }

  return {
    title: input.title || 'Untitled Chapter',
    subjectId: input.subjectId,
    sourceRawText: raw,
    sourceType: input.sourceType,
    mode: 'deterministic',
    overview: chunks[0]?.summary || raw.slice(0, 180),
    objectives: chunks.slice(0, 4).map((c) => `Understand and recall: ${c.title}`),
    chunks,
    verifiedFacts,
    ambiguityFlags,
    questions,
    flashcards,
  };
}
