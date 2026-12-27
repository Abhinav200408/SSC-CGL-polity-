import { useState } from 'react';
import { AlertTriangle, CheckCircle2, FileUp, Sparkles, Trash2 } from 'lucide-react';
import { useLearning } from '../context/LearningContext';
import { Chapter, DraftParsedContent } from '../engine/types';
import { parseContentDeterministically } from '../engine/contentParser';

interface ContentStudioViewProps {
  onPublished: (chapterId: string) => void;
}

export function ContentStudioView({ onPublished }: ContentStudioViewProps) {
  const { state, addChapter } = useLearning();

  const [title, setTitle] = useState('');
  const [subjectId, setSubjectId] = useState(state.subjects[2]?.id ?? state.subjects[0]?.id ?? 'polity');
  const [sourceType, setSourceType] = useState<DraftParsedContent['sourceType']>('notes');
  const [rawText, setRawText] = useState('');
  const [uploadedFileMeta, setUploadedFileMeta] = useState<{
    name: string;
    mimeType: 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/webp';
    base64: string;
  } | null>(null);

  const [loading, setLoading] = useState(false);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftParsedContent | null>(null);
  const [approvedQIds, setApprovedQIds] = useState<Record<string, boolean>>({});

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);

    if (
      file.type === 'text/plain' ||
      file.type === 'text/markdown' ||
      file.type === 'text/csv' ||
      /\.(txt|md|csv|tsv)$/i.test(file.name)
    ) {
      const reader = new FileReader();
      reader.onload = () => {
        setRawText(String(reader.result ?? ''));
        setUploadedFileMeta(null);
        if (!title) setTitle(file.name.replace(/\.[^.]+$/, ''));
        if (/csv|tsv/i.test(file.name)) setSourceType('table');
      };
      reader.readAsText(file);
      return;
    }

    if (['application/pdf', 'image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      if (file.size > 4 * 1024 * 1024) {
        setError('Please upload PDFs or images smaller than 4 MB.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result ?? '');
        const base64 = res.includes(',') ? res.split(',')[1] : res;
        setUploadedFileMeta({
          name: file.name,
          mimeType: file.type as 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/webp',
          base64,
        });
        setSourceType(file.type === 'application/pdf' ? 'pdf' : 'image');
        if (!title) setTitle(file.name.replace(/\.[^.]+$/, ''));
      };
      reader.readAsDataURL(file);
      return;
    }

    setError('For .docx files, paste the copied text directly or export as PDF/TXT to preserve exact table and formatting integrity.');
  };

  const handleParse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Enter a chapter title before parsing.');
      return;
    }
    if (!rawText.trim() && !uploadedFileMeta) {
      setError('Paste educational notes or upload a file to parse.');
      return;
    }

    setError(null);
    setFallbackNotice(null);
    setLoading(true);

    try {
      const resp = await fetch('/api/content/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          subjectId,
          rawText,
          sourceType,
          fileDataBase64: uploadedFileMeta?.base64,
          fileMimeType: uploadedFileMeta?.mimeType,
        }),
      });
      const data = (await resp.json()) as {
        mode?: 'gemini' | 'deterministic';
        fallbackReason?: string;
        draft?: DraftParsedContent;
        error?: string;
      };
      if (!resp.ok || !data.draft) {
        throw new Error(data.error || 'Server parsing failed.');
      }
      setDraft(data.draft);
      if (data.fallbackReason) setFallbackNotice(data.fallbackReason);
      // Leave questions unchecked by default so user explicitly approves before publishing
      setApprovedQIds({});
    } catch {
      const localDraft = parseContentDeterministically({
        title: title.trim(),
        subjectId,
        rawText,
        sourceType,
      });
      setDraft(localDraft);
      setFallbackNotice('Server endpoint unreachable. Applied local deterministic structural parser.');
      setApprovedQIds({});
    } finally {
      setLoading(false);
    }
  };

  const handlePublish = () => {
    if (!draft) return;
    const now = Date.now();
    const chapterId = `ch-${now.toString(36)}`;
    const approvedQuestions = draft.questions
      .filter((q) => approvedQIds[q.id])
      .map((q) => ({ ...q, chapterId, isApproved: true }));
    const flashcards = draft.flashcards.map((fc) => ({
      ...fc,
      chapterId,
      subjectId: draft.subjectId,
    }));

    const newChapter: Chapter = {
      id: chapterId,
      subjectId: draft.subjectId,
      title: draft.title,
      subtitle: `Uploaded via Content Studio (${draft.mode === 'gemini' ? 'AI-structured' : 'Deterministic parse'})`,
      isSample: false,
      examImportance: 'high',
      estimatedMinutes: Math.max(10, draft.chunks.length * 8),
      introduction: {
        overview: draft.overview,
        whatYouWillLearn: draft.chunks.map((c) => c.title),
        prerequisites: [],
        objectives: draft.objectives,
      },
      subtopics: draft.chunks.map((c, i) => ({
        id: `st-${now.toString(36)}-${i}`,
        title: c.title,
        completed: false,
      })),
      chunks: draft.chunks,
      visuals: draft.visualSuggestion ? [draft.visualSuggestion] : [],
      memory: {
        mnemonics: draft.mnemonicSuggestion ? [draft.mnemonicSuggestion] : [],
        chunkGroups: [
          {
            category: 'Verified Source Facts',
            items: draft.verifiedFacts.slice(0, 8),
          },
        ],
        associations: [],
        whyHowQuestions: [],
        feynmanPrompt: {
          prompt: `Explain "${draft.title}" in your own words using only the verified facts from your notes.`,
          essentialPoints: draft.chunks.slice(0, 4).map((c, idx) => ({
            id: `fp-${idx}`,
            label: c.title,
            guidance: c.summary,
          })),
        },
      },
      questions: approvedQuestions,
      sourceRawText: draft.sourceRawText,
      sourceType: draft.sourceType,
      ambiguityFlags: draft.ambiguityFlags,
      createdAt: now,
      updatedAt: now,
    };

    addChapter(newChapter, flashcards);
    setDraft(null);
    setRawText('');
    setTitle('');
    setUploadedFileMeta(null);
    onPublished(chapterId);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#111827] dark:text-slate-100">
          Content Studio
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Your supplied notes are treated as the primary source of truth. Review verified facts, ambiguity flags, and approve generated questions before publishing.
        </p>
      </div>

      {!draft ? (
        <form
          onSubmit={handleParse}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-6 lg:p-8 space-y-5 max-w-4xl"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2 space-y-1">
              <label htmlFor="cms-title" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Chapter Title
              </label>
              <input
                id="cms-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Directive Principles of State Policy (Articles 36–51)"
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F7F8FA] dark:bg-[#0B111A]"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="cms-subject" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Target Subject
              </label>
              <select
                id="cms-subject"
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F7F8FA] dark:bg-[#0B111A]"
              >
                {state.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div className="space-y-1">
              <label htmlFor="cms-type" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Content Format
              </label>
              <select
                id="cms-type"
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value as DraftParsedContent['sourceType'])}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F7F8FA] dark:bg-[#0B111A]"
              >
                <option value="notes">Structured Notes / Plain Text</option>
                <option value="table">Table (CSV / Pipe-separated)</option>
                <option value="question_bank">Existing Question Bank (Q:/A:)</option>
                <option value="pdf">PDF Document</option>
                <option value="image">Image / Scanned Page</option>
              </select>
            </div>

            <label className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-dashed border-slate-400 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer">
              <FileUp className="w-4 h-4" aria-hidden="true" />
              <span>{uploadedFileMeta ? uploadedFileMeta.name : 'Upload TXT, MD, CSV, PDF, or Image'}</span>
              <input
                type="file"
                className="sr-only"
                accept=".txt,.md,.csv,.tsv,.pdf,.png,.jpg,.jpeg,.webp"
                onChange={handleFileUpload}
              />
            </label>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label htmlFor="cms-raw" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Source Material (preserved verbatim)
              </label>
              <button
                type="button"
                onClick={() => {
                  setTitle('Directive Principles (Sample Paste)');
                  setRawText(`Article 36-51: Contained in Part IV of the Constitution of India; non-justiciable guidelines for governance.\n\nArticle 40: Organization of Village Panchayats.\n\nArticle 44: Uniform Civil Code for citizens.\n\nArticle 50: Separation of judiciary from executive.\n\nQ: Which Part of the Constitution contains Directive Principles?\nA: Part IV`);
                }}
                className="text-xs text-[#1E3A5F] dark:text-[#7BB4F8] hover:underline cursor-pointer"
              >
                Insert sample format
              </button>
            </div>
            <textarea
              id="cms-raw"
              rows={9}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Paste your SSC CGL notes, tables (Col1 | Col2), or Q:/A: question banks here..."
              className="w-full px-4 py-3 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F7F8FA] dark:bg-[#0B111A] leading-relaxed"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-red-300 dark:border-red-800 bg-red-50/70 dark:bg-red-950/30 px-4 py-3 text-xs text-[#991B1B] dark:text-[#FCA5A5]">
              {error}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#1E3A5F] text-white dark:bg-[#5B9CF0] dark:text-[#0B111A] disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              {loading ? 'Parsing Source Material…' : 'Parse & Review Draft'}
            </button>
          </div>
        </form>
      ) : (
        /* Review & Approval Stage */
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Review Draft · Mode: {draft.mode === 'gemini' ? 'AI-Assisted Extraction' : 'Structured Non-AI Parser'}
              </div>
              <h2 className="text-lg font-semibold text-[#111827] dark:text-slate-100">{draft.title}</h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Discard
              </button>
              <button
                type="button"
                onClick={handlePublish}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0D7A5F] text-white hover:bg-[#0A644D] cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Publish Chapter ({Object.values(approvedQIds).filter(Boolean).length} Q approved)
              </button>
            </div>
          </div>

          {fallbackNotice && (
            <div className="rounded-lg border border-amber-300/60 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/25 px-4 py-3 text-xs text-[#92400E] dark:text-[#FCD34D]">
              {fallbackNotice}
            </div>
          )}

          {draft.ambiguityFlags.length > 0 && (
            <div className="rounded-xl border border-amber-300/60 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20 p-5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#92400E] dark:text-[#FCD34D]">
                <AlertTriangle className="w-4 h-4" />
                Ambiguity / Missing Information Flags
              </div>
              <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300 list-disc pl-5">
                {draft.ambiguityFlags.map((flag, i) => (
                  <li key={i}>{flag}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Extracted Chunks */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-[#111827] dark:text-slate-100">
              Parsed Learning Chunks ({draft.chunks.length})
            </h3>
            {draft.chunks.map((c) => (
              <div
                key={c.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-5 space-y-2"
              >
                <div className="text-sm font-semibold text-[#111827] dark:text-slate-100">{c.title}</div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{c.body}</p>
                <div className="text-[11px] text-[#0D7A5F] dark:text-[#34D399]">
                  {c.verifiedFacts.length} verified source fact(s) · {c.highlights.length} key term(s) extracted
                </div>
              </div>
            ))}
          </section>

          {/* Draft Questions Approval Queue */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#111827] dark:text-slate-100">
                Approve Draft Recall Questions ({draft.questions.length})
              </h3>
              {draft.questions.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setApprovedQIds(Object.fromEntries(draft.questions.map((q) => [q.id, true])))
                  }
                  className="text-xs font-medium text-[#1E3A5F] dark:text-[#7BB4F8] hover:underline cursor-pointer"
                >
                  Approve all
                </button>
              )}
            </div>

            {draft.questions.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No questions drafted from this submission. You can still publish the chunks and add questions later.
              </p>
            ) : (
              <div className="space-y-2.5">
                {draft.questions.map((q) => {
                  const checked = Boolean(approvedQIds[q.id]);
                  return (
                    <label
                      key={q.id}
                      className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setApprovedQIds((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                        }
                        className="mt-1 accent-[#0D7A5F]"
                      />
                      <div className="space-y-1 text-xs flex-1">
                        <div className="text-sm font-medium text-[#111827] dark:text-slate-100">{q.prompt}</div>
                        <div className="text-slate-600 dark:text-slate-300">
                          <strong>Answer:</strong> {Array.isArray(q.correctAnswer) ? q.correctAnswer.join(' → ') : q.correctAnswer}
                        </div>
                        {q.sourceFact && (
                          <div className="text-slate-500 dark:text-slate-400">Source trace: &ldquo;{q.sourceFact}&rdquo;</div>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
