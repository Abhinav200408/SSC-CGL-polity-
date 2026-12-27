import { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, Sparkles } from 'lucide-react';
import { Chapter, FeynmanSubmission } from '../../engine/types';
import { assessFeynmanSelfCheck } from '../../engine/feynman';

interface MemoryOptimizationStageProps {
  chapter: Chapter;
  savedSubmission?: FeynmanSubmission;
  onSaveFeynman: (sub: FeynmanSubmission) => void;
}

type MemoryTab = 'mnemonics' | 'story' | 'chunks' | 'associations' | 'why_how' | 'feynman';

export function MemoryOptimizationStage({
  chapter,
  savedSubmission,
  onSaveFeynman,
}: MemoryOptimizationStageProps) {
  const [tab, setTab] = useState<MemoryTab>('mnemonics');
  const [openWhyIds, setOpenWhyIds] = useState<Record<string, boolean>>({});

  // Feynman state
  const [feynmanText, setFeynmanText] = useState(savedSubmission?.explanationText ?? '');
  const [checkedIds, setCheckedIds] = useState<string[]>(savedSubmission?.checkedPointIds ?? []);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiFeedback, setAiFeedback] = useState(savedSubmission?.aiFeedback);

  const mem = chapter.memory;
  const check = assessFeynmanSelfCheck(
    feynmanText,
    mem.feynmanPrompt.essentialPoints,
    checkedIds
  );

  const toggleCheck = (id: string) => {
    const next = checkedIds.includes(id)
      ? checkedIds.filter((c) => c !== id)
      : [...checkedIds, id];
    setCheckedIds(next);
    onSaveFeynman({
      id: `feyn-${chapter.id}`,
      chapterId: chapter.id,
      explanationText: feynmanText,
      checkedPointIds: next,
      aiFeedback,
      updatedAt: Date.now(),
    });
  };

  const handleSaveText = () => {
    onSaveFeynman({
      id: `feyn-${chapter.id}`,
      chapterId: chapter.id,
      explanationText: feynmanText,
      checkedPointIds: checkedIds,
      aiFeedback,
      updatedAt: Date.now(),
    });
  };

  const handleEvaluateWithAI = async () => {
    setAiError(null);
    setAiLoading(true);
    try {
      const resp = await fetch('/api/feynman/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topicTitle: chapter.title,
          sourceSummary: chapter.chunks.map((c) => c.summary).join(' '),
          explanationText: feynmanText,
          essentialPoints: mem.feynmanPrompt.essentialPoints,
        }),
      });
      const data = (await resp.json()) as {
        feedback?: FeynmanSubmission['aiFeedback'];
        error?: string;
      };
      if (!resp.ok || !data.feedback) {
        setAiError(data.error || 'Conceptual evaluation service unavailable.');
      } else {
        setAiFeedback(data.feedback);
        onSaveFeynman({
          id: `feyn-${chapter.id}`,
          chapterId: chapter.id,
          explanationText: feynmanText,
          checkedPointIds: checkedIds,
          aiFeedback: data.feedback,
          updatedAt: Date.now(),
        });
      }
    } catch {
      setAiError('Could not reach evaluation service. Use the essential-point self-check rubric below.');
    } finally {
      setAiLoading(false);
    }
  };

  const tabs: Array<{ id: MemoryTab; label: string }> = [
    { id: 'mnemonics', label: 'Mnemonics' },
    { id: 'story', label: 'Story Narrative' },
    { id: 'chunks', label: 'Chunk Groups' },
    { id: 'associations', label: 'Associations' },
    { id: 'why_how', label: 'Why & How' },
    { id: 'feynman', label: 'Feynman Check' },
  ];

  return (
    <div className="space-y-5">
      {/* Sub-technique switcher */}
      <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/70 w-fit">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === t.id
                ? 'bg-white dark:bg-[#121B28] text-[#111827] dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-[#111827] dark:hover:text-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'mnemonics' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {mem.mnemonics.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 col-span-full py-6">
              No mnemonics attached yet. Add custom memory cues for lists, sequences, or Constitutional Articles.
            </p>
          ) : (
            mem.mnemonics.map((mn) => (
              <div
                key={mn.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-5 space-y-4"
              >
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">{mn.targetFacts}</div>
                  <h3 className="text-base font-semibold text-[#111827] dark:text-slate-100 mt-0.5">{mn.title}</h3>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-[#0B111A] border border-slate-200 dark:border-slate-800 px-4 py-3 font-display text-lg font-semibold text-[#1E3A5F] dark:text-[#7BB4F8]">
                  &ldquo;{mn.phrase}&rdquo;
                </div>
                <dl className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                  {mn.breakdown.map((b, idx) => (
                    <div key={idx} className="py-2 flex items-baseline gap-3">
                      <dt className="font-mono text-xs font-semibold text-[#1E3A5F] dark:text-[#7BB4F8] w-20 shrink-0">
                        {b.cue}
                      </dt>
                      <dd className="text-slate-700 dark:text-slate-300">{b.meaning}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'story' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-6 space-y-5">
          {!mem.storyNarrative ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No chronological narrative attached to this chapter yet.
            </p>
          ) : (
            <>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Story-Based Memory Sequence</div>
                <h3 className="text-lg font-semibold text-[#111827] dark:text-slate-100 mt-0.5">
                  {mem.storyNarrative.title}
                </h3>
              </div>
              <ol className="space-y-4">
                {mem.storyNarrative.segments.map((seg, i) => (
                  <li
                    key={i}
                    className="pb-4 border-b last:border-b-0 border-slate-100 dark:border-slate-800/80 flex flex-col sm:flex-row sm:items-start gap-3"
                  >
                    <div className="sm:w-44 shrink-0">
                      <div className="text-xs font-semibold text-[#1E3A5F] dark:text-[#7BB4F8]">{seg.beat}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Anchor: {seg.factAnchor}</div>
                    </div>
                    <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{seg.text}</p>
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>
      )}

      {tab === 'chunks' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {mem.chunkGroups.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">No grouped memory chunks defined yet.</p>
          ) : (
            mem.chunkGroups.map((group, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-5 space-y-3"
              >
                <h3 className="text-sm font-semibold text-[#111827] dark:text-slate-100">{group.category}</h3>
                <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
                  {group.items.map((item, i) => (
                    <li key={i} className="py-1 border-b last:border-b-0 border-slate-100 dark:border-slate-800/80">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'associations' && (
        <div className="space-y-4">
          {mem.associations.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No concept bridges recorded yet. Link new topics to familiar ideas to strengthen retrieval cues.
            </p>
          ) : (
            mem.associations.map((assoc, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-5 space-y-2"
              >
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  New: {assoc.newConcept} · Prior Knowledge: {assoc.priorConcept}
                </div>
                <p className="text-sm text-[#111827] dark:text-slate-200 leading-relaxed">{assoc.bridge}</p>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'why_how' && (
        <div className="space-y-3">
          {mem.whyHowQuestions.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">No elaborative interrogation prompts yet.</p>
          ) : (
            mem.whyHowQuestions.map((wh) => {
              const open = openWhyIds[wh.id] ?? false;
              return (
                <div
                  key={wh.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenWhyIds((p) => ({ ...p, [wh.id]: !p[wh.id] }))}
                    aria-expanded={open}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/30"
                  >
                    <span className="text-sm font-semibold text-[#111827] dark:text-slate-100">
                      {wh.question}
                    </span>
                    {open ? (
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                  </button>
                  {open && (
                    <div className="px-5 pb-4 pt-1 text-sm text-slate-700 dark:text-slate-300 leading-relaxed border-t border-slate-100 dark:border-slate-800/80">
                      {wh.reasoning}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {tab === 'feynman' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-6 space-y-5">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Feynman Technique · Meaning Check</div>
            <h3 className="text-base font-semibold text-[#111827] dark:text-slate-100 mt-0.5">
              {mem.feynmanPrompt.prompt}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Explanations are never marked correct solely for containing matching keywords. Verify conceptual accuracy honestly against each rubric point.
            </p>
          </div>

          <div className="space-y-2">
            <label htmlFor="feynman-input" className="sr-only">Your explanation</label>
            <textarea
              id="feynman-input"
              rows={5}
              value={feynmanText}
              onChange={(e) => setFeynmanText(e.target.value)}
              onBlur={handleSaveText}
              placeholder="Write your explanation in plain language without looking at the chapter notes..."
              className="w-full px-4 py-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F7F8FA] dark:bg-[#0B111A] text-[#111827] dark:text-slate-100 leading-relaxed"
            />
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                {check.wordCount} words · {check.checkedCount}/{check.totalPoints} rubric points checked
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveText}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  onClick={handleEvaluateWithAI}
                  disabled={aiLoading || check.wordCount < 10}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1E3A5F] text-white dark:bg-[#5B9CF0] dark:text-[#0B111A] font-medium disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  {aiLoading ? 'Evaluating…' : 'Check Conceptual Accuracy'}
                </button>
              </div>
            </div>
          </div>

          {aiError && (
            <div className="rounded-lg border border-amber-300/60 dark:border-amber-700/60 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 text-xs text-[#92400E] dark:text-[#FCD34D]">
              {aiError}
            </div>
          )}

          {aiFeedback && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B111A]/60 p-4 space-y-2">
              <div className="text-xs font-semibold text-[#1E3A5F] dark:text-[#7BB4F8]">Conceptual Review</div>
              <p className="text-sm text-slate-700 dark:text-slate-300">{aiFeedback.summary}</p>
              {aiFeedback.missingConcepts.length > 0 && (
                <div className="text-xs text-[#B45309] dark:text-[#FBBF24]">
                  Missing: {aiFeedback.missingConcepts.join(' · ')}
                </div>
              )}
              {aiFeedback.misconceptions.length > 0 && (
                <div className="text-xs text-[#B91C1C] dark:text-[#F87171]">
                  Refine: {aiFeedback.misconceptions.join(' · ')}
                </div>
              )}
            </div>
          )}

          {/* Essential-point self-verification checklist */}
          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Essential Points Rubric
            </div>
            {mem.feynmanPrompt.essentialPoints.map((pt) => {
              const checked = checkedIds.includes(pt.id);
              const aiPoint = aiFeedback?.pointAssessments.find((p) => p.id === pt.id);
              return (
                <label
                  key={pt.id}
                  className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/30 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleCheck(pt.id)}
                    className="mt-1 accent-[#1E3A5F] dark:accent-[#5B9CF0]"
                  />
                  <div className="space-y-0.5 text-sm">
                    <div className="font-medium text-[#111827] dark:text-slate-100 flex items-center gap-2">
                      {pt.label}
                      {checked && <CheckCircle2 className="w-3.5 h-3.5 text-[#0D7A5F] dark:text-[#34D399]" />}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">{pt.guidance}</div>
                    {aiPoint && (
                      <div className={`text-xs ${aiPoint.met ? 'text-[#0D7A5F] dark:text-[#34D399]' : 'text-[#B91C1C] dark:text-[#F87171]'}`}>
                        {aiPoint.met ? 'Covered:' : 'Needs work:'} {aiPoint.reason}
                      </div>
                    )}
                  </div>
                </label>
              );
            })}
            <p className="text-xs text-slate-600 dark:text-slate-400 pt-1">{check.feedback}</p>
          </div>
        </div>
      )}
    </div>
  );
}
