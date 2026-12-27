import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Edit3,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useLearning } from '../context/LearningContext';
import { classifyMastery } from '../engine/adaptive';
import { Chapter, Subject } from '../engine/types';
import { MasteryLabel } from './ui/MasteryLabel';

interface SyllabusViewProps {
  onOpenChapter: (chapterId: string, stage?: number) => void;
  onStartTopicExam: (chapterId: string) => void;
  onOpenStudio: () => void;
}

export function SyllabusView({ onOpenChapter, onStartTopicExam, onOpenStudio }: SyllabusViewProps) {
  const {
    state,
    addSubject,
    updateSubject,
    deleteSubject,
    addChapter,
    updateChapter,
    deleteChapter,
  } = useLearning();

  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [expandedSubjects, setExpandedSubjects] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(state.subjects.map((s) => [s.id, true]))
  );

  // Subject modal state
  const [subjectModal, setSubjectModal] = useState<{ open: boolean; editing?: Subject }>({ open: false });
  const [subjName, setSubjName] = useState('');
  const [subjDesc, setSubjDesc] = useState('');

  // Chapter modal state
  const [chapterModal, setChapterModal] = useState<{ open: boolean; subjectId: string; editing?: Chapter }>({
    open: false,
    subjectId: state.subjects[0]?.id ?? 'polity',
  });
  const [chTitle, setChTitle] = useState('');
  const [chSubtitle, setChSubtitle] = useState('');
  const [chOverview, setChOverview] = useState('');
  const [chImportance, setChImportance] = useState<Chapter['examImportance']>('medium');

  const filteredSubjects = useMemo(() => {
    return state.subjects.filter((s) => selectedSubjectId === 'all' || s.id === selectedSubjectId);
  }, [state.subjects, selectedSubjectId]);

  const toggleExpand = (id: string) =>
    setExpandedSubjects((prev) => ({ ...prev, [id]: !prev[id] }));

  const openNewSubject = () => {
    setSubjName('');
    setSubjDesc('');
    setSubjectModal({ open: true });
  };

  const openEditSubject = (s: Subject) => {
    setSubjName(s.name);
    setSubjDesc(s.description);
    setSubjectModal({ open: true, editing: s });
  };

  const handleSaveSubject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjName.trim()) return;
    if (subjectModal.editing) {
      updateSubject(subjectModal.editing.id, {
        name: subjName.trim(),
        description: subjDesc.trim(),
      });
    } else {
      const created = addSubject({
        slug: subjName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        name: subjName.trim(),
        description: subjDesc.trim() || 'Custom SSC CGL GK/GS category.',
      });
      setExpandedSubjects((prev) => ({ ...prev, [created.id]: true }));
    }
    setSubjectModal({ open: false });
  };

  const openNewChapter = (subjectId: string) => {
    setChTitle('');
    setChSubtitle('');
    setChOverview('');
    setChImportance('high');
    setChapterModal({ open: true, subjectId });
  };

  const openEditChapter = (ch: Chapter) => {
    setChTitle(ch.title);
    setChSubtitle(ch.subtitle ?? '');
    setChOverview(ch.introduction.overview);
    setChImportance(ch.examImportance);
    setChapterModal({ open: true, subjectId: ch.subjectId, editing: ch });
  };

  const handleSaveChapter = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chTitle.trim()) return;
    if (chapterModal.editing) {
      updateChapter(chapterModal.editing.id, {
        title: chTitle.trim(),
        subtitle: chSubtitle.trim() || undefined,
        examImportance: chImportance,
        introduction: {
          ...chapterModal.editing.introduction,
          overview: chOverview.trim() || chapterModal.editing.introduction.overview,
        },
      });
    } else {
      const now = Date.now();
      const chId = `ch-${now.toString(36)}`;
      const newChapter: Chapter = {
        id: chId,
        subjectId: chapterModal.subjectId,
        title: chTitle.trim(),
        subtitle: chSubtitle.trim() || 'Custom chapter · Add chunks in Content Studio',
        isSample: false,
        examImportance: chImportance,
        estimatedMinutes: 20,
        introduction: {
          overview:
            chOverview.trim() ||
            'Supply source material via Content Studio to populate chunks, visuals, mnemonics, and traceable recall questions.',
          whatYouWillLearn: [],
          prerequisites: [],
          objectives: [],
        },
        subtopics: [],
        chunks: [
          {
            id: `chunk-${now.toString(36)}-0`,
            title: chTitle.trim(),
            summary: chOverview.trim().slice(0, 140) || 'Initial overview note.',
            body: chOverview.trim() || 'Use Edit or Content Studio to replace this starter note with your study material.',
            verifiedFacts: [],
            highlights: [],
          },
        ],
        visuals: [],
        memory: {
          mnemonics: [],
          chunkGroups: [],
          associations: [],
          whyHowQuestions: [],
          feynmanPrompt: {
            prompt: `Explain the core ideas of "${chTitle.trim()}" in your own words.`,
            essentialPoints: [
              { id: 'pt-1', label: 'Core concept', guidance: 'Summarize the central definition or event accurately.' },
            ],
          },
        },
        questions: [],
        sourceType: 'manual',
        createdAt: now,
        updatedAt: now,
      };
      addChapter(newChapter);
    }
    setChapterModal({ open: false, subjectId: chapterModal.subjectId });
  };

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#111827] dark:text-slate-100">
            Subjects & Syllabus
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Organize all nine SSC CGL GK/GS domains. Sample chapters are clearly labeled and fully editable or replaceable.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openNewSubject}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Add Subject
          </button>
          <button
            type="button"
            onClick={onOpenStudio}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1E3A5F] text-white hover:bg-[#162C49] dark:bg-[#5B9CF0] dark:text-[#0B111A] whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Import Chapter Notes
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <label htmlFor="syllabus-search" className="sr-only">Search chapters</label>
          <input
            id="syllabus-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search chapters, subtopics, or subjects..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#121B28] text-[#111827] dark:text-slate-100 placeholder:text-slate-400"
          />
        </div>
        <div>
          <label htmlFor="subject-filter" className="sr-only">Filter by subject</label>
          <select
            id="subject-filter"
            value={selectedSubjectId}
            onChange={(e) => setSelectedSubjectId(e.target.value)}
            className="w-full sm:w-56 px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#121B28] text-[#111827] dark:text-slate-100"
          >
            <option value="all">All Subjects ({state.subjects.length})</option>
            {state.subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Subjects Accordion List */}
      <div className="space-y-3">
        {filteredSubjects.map((subject) => {
          const chapters = state.chapters.filter((ch) => {
            if (ch.subjectId !== subject.id) return false;
            if (!search.trim()) return true;
            const q = search.toLowerCase();
            return (
              ch.title.toLowerCase().includes(q) ||
              (ch.subtitle ?? '').toLowerCase().includes(q) ||
              subject.name.toLowerCase().includes(q)
            );
          });
          const isOpen = expandedSubjects[subject.id] ?? false;

          return (
            <section
              key={subject.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] overflow-hidden"
            >
              <div className="px-5 py-4 flex items-center justify-between gap-4 border-b border-transparent data-[open=true]:border-slate-100 dark:data-[open=true]:border-slate-800" data-open={isOpen}>
                <button
                  type="button"
                  onClick={() => toggleExpand(subject.id)}
                  aria-expanded={isOpen}
                  className="flex items-center gap-3 text-left min-w-0 flex-1 cursor-pointer"
                >
                  {isOpen ? (
                    <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                  )}
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold text-[#111827] dark:text-slate-100 truncate">
                      {subject.order}. {subject.name}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                      {chapters.length} chapter{chapters.length === 1 ? '' : 's'} · {subject.description}
                    </p>
                  </div>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openNewChapter(subject.id)}
                    aria-label={`Add chapter to ${subject.name}`}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg text-[#1E3A5F] dark:text-[#7BB4F8] hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                  >
                    + Chapter
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditSubject(subject)}
                    aria-label={`Edit subject ${subject.name}`}
                    className="p-2 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  {subject.isCustom && (
                    <button
                      type="button"
                      onClick={() => deleteSubject(subject.id)}
                      aria-label={`Delete subject ${subject.name}`}
                      className="p-2 text-slate-500 hover:text-[#B91C1C] dark:hover:text-[#F87171] rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {isOpen && (
                <div>
                  {chapters.length === 0 ? (
                    <div className="px-5 py-6 text-sm text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-3">
                      <span>No chapters yet in {subject.name}. Ready for your SSC CGL notes.</span>
                      <button
                        type="button"
                        onClick={() => openNewChapter(subject.id)}
                        className="text-xs font-medium text-[#1E3A5F] dark:text-[#7BB4F8] hover:underline cursor-pointer"
                      >
                        Create first chapter →
                      </button>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {chapters.map((ch) => {
                        const profile = state.mastery[ch.id];
                        const status = profile ? classifyMastery(profile) : 'not_started';
                        return (
                          <div
                            key={ch.id}
                            className="px-5 py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/25 transition-colors"
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => onOpenChapter(ch.id, 1)}
                                  className="text-sm font-semibold text-[#111827] dark:text-slate-100 hover:text-[#1E3A5F] dark:hover:text-[#7BB4F8] text-left cursor-pointer"
                                >
                                  {ch.title}
                                </button>
                                {ch.isSample && (
                                  <span className="text-xs text-slate-500 dark:text-slate-400">
                                    · Sample Content
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                                <MasteryLabel status={status} />
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">{ch.chunks.length} chunk{ch.chunks.length === 1 ? '' : 's'}</span>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">{ch.questions.length} question{ch.questions.length === 1 ? '' : 's'}</span>
                                <span aria-hidden="true">·</span>
                                <span className="capitalize">{ch.examImportance} priority</span>
                                {profile && profile.totalAttempts > 0 && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono tabular-nums">{profile.accuracyPercent}% accuracy</span>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => onOpenChapter(ch.id, 1)}
                                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#1E3A5F] text-white hover:bg-[#162C49] dark:bg-[#5B9CF0] dark:text-[#0B111A] whitespace-nowrap cursor-pointer"
                              >
                                Learn
                              </button>
                              {ch.questions.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => onStartTopicExam(ch.id)}
                                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                                >
                                  Test
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditChapter(ch)}
                                aria-label={`Edit ${ch.title}`}
                                className="p-2 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteChapter(ch.id)}
                                aria-label={`Delete ${ch.title}`}
                                className="p-2 text-slate-500 hover:text-[#B91C1C] dark:hover:text-[#F87171] rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Add / Edit Subject Modal */}
      {subjectModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="subj-modal-title">
          <form
            onSubmit={handleSaveSubject}
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 id="subj-modal-title" className="text-lg font-semibold text-[#111827] dark:text-slate-100">
                {subjectModal.editing ? 'Edit Subject' : 'Add Subject'}
              </h2>
              <button
                type="button"
                onClick={() => setSubjectModal({ open: false })}
                aria-label="Close modal"
                className="p-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1">
              <label htmlFor="subj-name" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Subject Name
              </label>
              <input
                id="subj-name"
                required
                value={subjName}
                onChange={(e) => setSubjName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B111A] text-[#111827] dark:text-slate-100"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="subj-desc" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Description
              </label>
              <textarea
                id="subj-desc"
                rows={3}
                value={subjDesc}
                onChange={(e) => setSubjDesc(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B111A] text-[#111827] dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSubjectModal({ open: false })}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#1E3A5F] text-white dark:bg-[#5B9CF0] dark:text-[#0B111A] cursor-pointer"
              >
                Save Subject
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Chapter Modal */}
      {chapterModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="ch-modal-title">
          <form
            onSubmit={handleSaveChapter}
            className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121B28] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 id="ch-modal-title" className="text-lg font-semibold text-[#111827] dark:text-slate-100">
                {chapterModal.editing ? 'Edit Chapter' : 'Create Chapter'}
              </h2>
              <button
                type="button"
                onClick={() => setChapterModal({ open: false, subjectId: chapterModal.subjectId })}
                aria-label="Close modal"
                className="p-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1">
              <label htmlFor="ch-title" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Chapter Title
              </label>
              <input
                id="ch-title"
                required
                value={chTitle}
                onChange={(e) => setChTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B111A] text-[#111827] dark:text-slate-100"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="ch-subtitle" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Subtitle / Scope
                </label>
                <input
                  id="ch-subtitle"
                  value={chSubtitle}
                  onChange={(e) => setChSubtitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B111A] text-[#111827] dark:text-slate-100"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="ch-importance" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Exam Priority
                </label>
                <select
                  id="ch-importance"
                  value={chImportance}
                  onChange={(e) => setChImportance(e.target.value as Chapter['examImportance'])}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B111A] text-[#111827] dark:text-slate-100"
                >
                  <option value="high">High priority</option>
                  <option value="medium">Medium priority</option>
                  <option value="standard">Standard</option>
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor="ch-overview" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Overview / Introduction
              </label>
              <textarea
                id="ch-overview"
                rows={3}
                value={chOverview}
                onChange={(e) => setChOverview(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B111A] text-[#111827] dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setChapterModal({ open: false, subjectId: chapterModal.subjectId })}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#1E3A5F] text-white dark:bg-[#5B9CF0] dark:text-[#0B111A] cursor-pointer"
              >
                Save Chapter
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
