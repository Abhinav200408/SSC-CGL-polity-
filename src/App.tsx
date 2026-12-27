import { useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  ClipboardCheck,
  Cloud,
  CloudOff,
  FilePlus2,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Moon,
  NotebookPen,
  RotateCcw,
  Sun,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider, useAuth } from './firebase/AuthContext';
import { LearningProvider, useLearning } from './context/LearningContext';
import { DashboardView } from './components/DashboardView';
import { SyllabusView } from './components/SyllabusView';
import { LearningWorkspace } from './components/LearningWorkspace';
import { RevisionQueueView } from './components/RevisionQueueView';
import { WrongAnswerNotebookView } from './components/WrongAnswerNotebookView';
import { ExamModeView } from './components/ExamModeView';
import { ContentStudioView } from './components/ContentStudioView';
import { AnalyticsView } from './components/AnalyticsView';
import { getDueFlashcards } from './engine/spacedRepetition';

type ViewId = 'dashboard' | 'syllabus' | 'learn' | 'revision' | 'notebook' | 'exam' | 'studio' | 'analytics';

function AppShell() {
  const { user, signInWithGoogle, signOutUser } = useAuth();
  const { state, cloudStatus, syncWorkspaceToCloud, toggleTheme } = useLearning();

  const [view, setView] = useState<ViewId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeChapterId, setActiveChapterId] = useState<string>(
    state.lastChapterId ?? state.chapters[0]?.id ?? ''
  );
  const [activeStage, setActiveStage] = useState<number>(state.lastStage ?? 1);
  const [examInitialChapterId, setExamInitialChapterId] = useState<string | null>(null);

  const dueCount = useMemo(() => getDueFlashcards(state.flashcards).length, [state.flashcards]);
  const openMistakes = useMemo(
    () => state.wrongAnswers.filter((w) => !w.resolved).length,
    [state.wrongAnswers]
  );

  const navItems: Array<{
    id: ViewId;
    label: string;
    icon: typeof LayoutDashboard;
    count?: number;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'syllabus', label: 'Subjects', icon: BookOpen },
    { id: 'revision', label: 'Revision', icon: RotateCcw, count: dueCount },
    { id: 'notebook', label: 'Mistakes', icon: NotebookPen, count: openMistakes },
    { id: 'exam', label: 'Exam Mode', icon: ClipboardCheck },
    { id: 'studio', label: 'Content Studio', icon: FilePlus2 },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  ];

  const navigate = (next: string) => {
    setView(next as ViewId);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0 });
  };

  const openChapter = (chapterId: string, stage = 1) => {
    setActiveChapterId(chapterId);
    setActiveStage(stage);
    setView('learn');
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0 });
  };

  const startTopicExam = (chapterId: string) => {
    setExamInitialChapterId(chapterId);
    setView('exam');
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0 });
  };

  const viewTitles: Record<ViewId, string> = {
    dashboard: 'Overview',
    syllabus: 'Subjects & Syllabus',
    learn: 'Learning Session',
    revision: 'Spaced Revision',
    notebook: 'Wrong Answer Notebook',
    exam: 'Examination Mode',
    studio: 'Content Studio',
    analytics: 'Performance Analytics',
  };

  return (
    <div className="min-h-screen flex bg-[#F7F8FA] dark:bg-[#0B111A] text-[#111827] dark:text-[#E6ECF5]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F1723] sticky top-0 h-screen">
        <div className="h-16 px-6 flex items-center border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="font-display text-xl font-semibold tracking-tight text-[#1E3A5F] dark:text-slate-100 whitespace-nowrap cursor-pointer"
          >
            Smarana
          </button>
        </div>

        <nav aria-label="Main navigation" className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = view === item.id || (view === 'learn' && item.id === 'syllabus');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-slate-100 dark:bg-[#1A2637] text-[#1E3A5F] dark:text-[#7BB4F8]'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/40 hover:text-[#111827] dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {item.count !== undefined && item.count > 0 && (
                  <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
          {user ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 truncate">
                <Cloud className="w-3.5 h-3.5 shrink-0 text-[#0D7A5F] dark:text-[#34D399]" aria-hidden="true" />
                <span className="truncate">{user.displayName || user.email}</span>
              </div>
              {cloudStatus === 'needs_sync' && (
                <button
                  type="button"
                  onClick={syncWorkspaceToCloud}
                  className="w-full px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#1E3A5F] text-white dark:bg-[#5B9CF0] dark:text-[#0B111A] cursor-pointer"
                >
                  Save Workspace to Cloud
                </button>
              )}
              <button
                type="button"
                onClick={signOutUser}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Sign out
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <CloudOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Saved locally</span>
              </div>
              <button
                type="button"
                onClick={signInWithGoogle}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-[#111827] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                Sign in to sync
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/40" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-64 max-w-[80vw] bg-white dark:bg-[#0F1723] h-full flex flex-col border-r border-slate-200 dark:border-slate-800">
            <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <span className="font-display text-lg font-semibold text-[#1E3A5F] dark:text-slate-100">
                Smarana
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav aria-label="Mobile navigation" className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium cursor-pointer ${
                      active
                        ? 'bg-slate-100 dark:bg-[#1A2637] text-[#1E3A5F] dark:text-[#7BB4F8]'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      {item.label}
                    </span>
                    {item.count !== undefined && item.count > 0 && (
                      <span className="font-mono text-xs tabular-nums">{item.count}</span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 dark:border-slate-800">
              {user ? (
                <button
                  type="button"
                  onClick={signOutUser}
                  className="w-full py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
                >
                  Sign out
                </button>
              ) : (
                <button
                  type="button"
                  onClick={signInWithGoogle}
                  className="w-full py-2 text-xs font-semibold rounded-lg bg-[#1E3A5F] text-white dark:bg-[#5B9CF0] dark:text-[#0B111A] cursor-pointer"
                >
                  Sign in with Google
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 lg:h-16 px-4 sm:px-6 lg:px-8 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0F1723]/95 sticky top-0 z-30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-semibold text-[#111827] dark:text-slate-100 truncate">
              {viewTitles[view]}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={state.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {state.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 lg:py-8 max-w-6xl w-full mx-auto">
          {view === 'dashboard' && (
            <DashboardView onOpenChapter={openChapter} onNavigate={navigate} />
          )}
          {view === 'syllabus' && (
            <SyllabusView
              onOpenChapter={openChapter}
              onStartTopicExam={startTopicExam}
              onOpenStudio={() => navigate('studio')}
            />
          )}
          {view === 'learn' && (
            <LearningWorkspace
              chapterId={activeChapterId}
              initialStage={activeStage}
              onBack={() => navigate('syllabus')}
              onStartTopicExam={startTopicExam}
              onNavigateRevision={() => navigate('revision')}
            />
          )}
          {view === 'revision' && <RevisionQueueView />}
          {view === 'notebook' && <WrongAnswerNotebookView />}
          {view === 'exam' && (
            <ExamModeView
              initialChapterId={examInitialChapterId}
              onClearInitial={() => setExamInitialChapterId(null)}
            />
          )}
          {view === 'studio' && (
            <ContentStudioView onPublished={(newId) => openChapter(newId, 1)} />
          )}
          {view === 'analytics' && <AnalyticsView />}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <LearningProvider>
          <AppShell />
        </LearningProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
