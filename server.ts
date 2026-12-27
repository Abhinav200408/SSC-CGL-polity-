import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { parseContentDeterministically } from './src/engine/contentParser.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();

app.use(express.json({ limit: '8mb' }));

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const parseSchema = z.object({
  title: z.string().trim().min(1).max(160),
  subjectId: z.string().trim().min(1).max(80),
  rawText: z.string().max(40000).default(''),
  sourceType: z
    .enum(['manual', 'notes', 'table', 'pdf', 'docx', 'image', 'question_bank'])
    .default('notes'),
  fileDataBase64: z.string().max(6_500_000).optional(),
  fileMimeType: z
    .enum(['application/pdf', 'image/png', 'image/jpeg', 'image/webp'])
    .optional(),
});

const feynmanSchema = z.object({
  topicTitle: z.string().trim().min(1).max(160),
  sourceSummary: z.string().trim().max(8000),
  explanationText: z.string().trim().min(5).max(8000),
  essentialPoints: z
    .array(
      z.object({
        id: z.string().max(64),
        label: z.string().max(160),
        guidance: z.string().max(400),
      })
    )
    .min(1)
    .max(10),
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    aiConfigured: Boolean(getGeminiClient()),
  });
});

app.post('/api/content/parse', async (req, res) => {
  const parsedBody = parseSchema.safeParse(req.body);
  if (!parsedBody.success) {
    return res.status(400).json({
      error: 'Invalid content submission payload.',
      details: parsedBody.error.flatten(),
    });
  }

  const { title, subjectId, rawText, sourceType, fileDataBase64, fileMimeType } = parsedBody.data;
  const fallbackDraft = parseContentDeterministically({
    title,
    subjectId,
    rawText: rawText || `[Uploaded ${fileMimeType ?? sourceType} file — please supply text notes or enable AI extraction]`,
    sourceType,
  });

  const ai = getGeminiClient();
  if (!ai) {
    return res.json({
      mode: 'deterministic',
      fallbackReason: 'AI parsing service is not configured in this environment. Structured non-AI parsing was applied.',
      draft: fallbackDraft,
    });
  }

  try {
    const inputBlocks: Array<
      | { type: 'text'; text: string }
      | { type: 'image'; mime_type: string; data: string }
      | { type: 'document'; mime_type: string; data: string }
    > = [];

    if (fileDataBase64 && fileMimeType) {
      if (fileMimeType === 'application/pdf') {
        inputBlocks.push({
          type: 'document',
          mime_type: fileMimeType,
          data: fileDataBase64,
        });
      } else {
        inputBlocks.push({
          type: 'image',
          mime_type: fileMimeType,
          data: fileDataBase64,
        });
      }
    }

    inputBlocks.push({
      type: 'text',
      text: `You are extracting structured study material strictly from the user's supplied content for SSC CGL GK/GS preparation.
CRITICAL ACCURACY RULES:
1. NEVER invent historical dates, constitutional articles, scientific facts, names, or statistics not present in the source.
2. Preserve original facts faithfully; clearly separate verifiedFacts (direct from source) from explanatoryNote (clarifying framing only).
3. Record any missing, ambiguous, or incomplete source items in ambiguityFlags.
4. Every question MUST include sourceFact quoting the exact basis from the source.
5. Do not mark questions approved (the client will hold them for review).

Chapter Title: ${title}
Subject ID: ${subjectId}
Source Notes:
${rawText}`,
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: inputBlocks,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            overview: { type: 'string' },
            objectives: { type: 'array', items: { type: 'string' } },
            verifiedFacts: { type: 'array', items: { type: 'string' } },
            ambiguityFlags: { type: 'array', items: { type: 'string' } },
            chunks: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  summary: { type: 'string' },
                  body: { type: 'string' },
                  verifiedFacts: { type: 'array', items: { type: 'string' } },
                  explanatoryNote: { type: 'string' },
                  highlights: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        term: { type: 'string' },
                        definition: { type: 'string' },
                        category: {
                          type: 'string',
                          enum: ['date', 'person', 'place', 'article', 'definition', 'fact', 'keyword'],
                        },
                      },
                      required: ['term', 'definition', 'category'],
                    },
                  },
                },
                required: ['title', 'summary', 'body', 'verifiedFacts', 'highlights'],
              },
            },
            questions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  type: { type: 'string', enum: ['mcq', 'fill_blank', 'true_false', 'one_word', 'short_answer'] },
                  prompt: { type: 'string' },
                  options: { type: 'array', items: { type: 'string' } },
                  correctAnswer: { type: 'string' },
                  explanation: { type: 'string' },
                  sourceFact: { type: 'string' },
                  difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
                },
                required: ['type', 'prompt', 'correctAnswer', 'explanation', 'sourceFact', 'difficulty'],
              },
            },
            flashcards: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  front: { type: 'string' },
                  back: { type: 'string' },
                  sourceFact: { type: 'string' },
                },
                required: ['front', 'back', 'sourceFact'],
              },
            },
          },
          required: ['overview', 'objectives', 'verifiedFacts', 'ambiguityFlags', 'chunks', 'questions', 'flashcards'],
        },
      },
    });

    const outputText = interaction.output_text?.trim();
    if (!outputText) {
      throw new Error('Model returned an empty response.');
    }

    const aiData = JSON.parse(outputText) as {
      overview: string;
      objectives: string[];
      verifiedFacts: string[];
      ambiguityFlags: string[];
      chunks: Array<{
        title: string;
        summary: string;
        body: string;
        verifiedFacts: string[];
        explanatoryNote?: string;
        highlights: Array<{ term: string; definition: string; category: 'date' | 'person' | 'place' | 'article' | 'definition' | 'fact' | 'keyword' }>;
      }>;
      questions: Array<{
        type: 'mcq' | 'fill_blank' | 'true_false' | 'one_word' | 'short_answer';
        prompt: string;
        options?: string[];
        correctAnswer: string;
        explanation: string;
        sourceFact: string;
        difficulty: 'easy' | 'medium' | 'hard';
      }>;
      flashcards: Array<{ front: string; back: string; sourceFact: string }>;
    };

    const stamp = Date.now().toString(36);
    const chapterId = `ch-ai-${stamp}`;

    const draft = {
      title,
      subjectId,
      sourceRawText: rawText,
      sourceType,
      mode: 'gemini' as const,
      overview: aiData.overview,
      objectives: aiData.objectives.slice(0, 6),
      verifiedFacts: aiData.verifiedFacts.slice(0, 30),
      ambiguityFlags: aiData.ambiguityFlags.slice(0, 12),
      chunks: aiData.chunks.slice(0, 12).map((c, idx) => ({
        id: `chunk-${stamp}-${idx}`,
        title: c.title,
        summary: c.summary,
        body: c.body,
        verifiedFacts: c.verifiedFacts ?? [],
        explanatoryNote: c.explanatoryNote,
        highlights: c.highlights ?? [],
        sourceExcerpt: c.body.slice(0, 260),
      })),
      questions: aiData.questions.slice(0, 20).map((q, idx) => ({
        id: `q-${stamp}-${idx}`,
        chapterId,
        subjectId,
        type: q.type,
        prompt: q.prompt,
        options: q.options,
        correctAnswer: q.correctAnswer,
        explanation: q.explanation,
        sourceFact: q.sourceFact,
        difficulty: q.difficulty,
        isVerified: true,
        isApproved: false,
      })),
      flashcards: aiData.flashcards.slice(0, 20).map((f, idx) => ({
        id: `fc-${stamp}-${idx}`,
        chapterId,
        subjectId,
        front: f.front,
        back: f.back,
        sourceFact: f.sourceFact,
        repetitions: 0,
        intervalDays: 1,
        easeFactor: 2.5,
        lapses: 0,
        nextReviewAt: Date.now(),
      })),
    };

    return res.json({ mode: 'gemini', draft });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected parsing error';
    return res.json({
      mode: 'deterministic',
      fallbackReason: `AI extraction unavailable (${message}). Returning deterministic structured parse of your notes instead.`,
      draft: fallbackDraft,
    });
  }
});

app.post('/api/feynman/evaluate', async (req, res) => {
  const parsed = feynmanSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid Feynman evaluation payload.' });
  }

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: 'AI evaluation is not configured. Please use the essential-point self-check rubric.',
    });
  }

  try {
    const { topicTitle, sourceSummary, explanationText, essentialPoints } = parsed.data;
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      input: `Evaluate a student's Feynman explanation for conceptual accuracy.
Do NOT reward mere keyword matches — verify whether the student actually explains the meaning and relationship accurately.

Topic: ${topicTitle}
Source Truth: ${sourceSummary}
Student Explanation: ${explanationText}
Essential Points: ${JSON.stringify(essentialPoints)}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            missingConcepts: { type: 'array', items: { type: 'string' } },
            misconceptions: { type: 'array', items: { type: 'string' } },
            pointAssessments: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  met: { type: 'boolean' },
                  reason: { type: 'string' },
                },
                required: ['id', 'met', 'reason'],
              },
            },
          },
          required: ['summary', 'missingConcepts', 'misconceptions', 'pointAssessments'],
        },
      },
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      return res.status(502).json({ error: 'Empty evaluation response from AI service.' });
    }
    return res.json({ feedback: JSON.parse(text) });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Evaluation failed';
    return res.status(502).json({ error: `Could not evaluate explanation (${message}).` });
  }
});

async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Smarana server listening on http://localhost:${PORT}`);
  });
}

startServer();
