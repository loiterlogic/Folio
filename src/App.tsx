import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppStoreData,
  BookId,
  PrintLayoutMode,
  StudyList,
  UserPreferences,
  WordItem,
} from './types/vocab';
import type { AiSettings } from './types/ai';
import type { AgentProfile } from './types/agent';
import { loadAiSettings, saveAiSettings } from './utils/aiStorage';
import { loadAgentProfile, saveAgentProfile } from './utils/agentStorage';
import { App as CapacitorApp } from '@capacitor/app';
import {
  BACK_PRIORITY_ROUTE,
  installAndroidBackHandler,
  pushBackHandler,
} from './utils/backButton';
import { WORDBOOK_META, WORDBOOK_WORD_MAPS, WORDBOOK_WORDS } from './data/wordbooks';
import {
  applyDailyTargetToBook,
  buildFilteredWordsMarkdown,
  buildListMarkdown,
  completeStudyList,
  createInitialStoreData,
  formatLocalDate,
  MIN_FAMILIARITY,
  resetSingleBookProgress,
  updateWordFamiliarity,
} from './utils/studyEngine';
import {
  canShareMarkdownFile,
  downloadTextFile,
  loadAppStore,
  saveAppStore,
  shareMarkdownFile,
} from './utils/storage';
import { HomeView } from './components/HomeView';
import { StudyView } from './components/StudyView';
import { AllWordsView } from './components/AllWordsView';
import { PersonalSpaceView } from './components/PersonalSpaceView';
import { SettingsView } from './components/SettingsView';
import { CalendarView } from './components/CalendarView';
import { AgentView } from './components/AgentView';
import { QuizView } from './components/QuizView';
import { PrintSheetView } from './components/PrintSheetView';
import { PlanSetupPanel } from './components/PlanSetupModal';
import { ExportSheet } from './components/ExportSheet';
import { BottomTabBar, type PrimaryTab } from './components/BottomTabBar';
import { FolioLogo } from './components/FolioLogo';
import { SearchSheet } from './components/SearchSheet';
import { WordInsightSheet } from './components/WordInsightSheet';

type SettingsReturnTarget =
  | { view: 'profile' }
  | { view: 'home' }
  | { view: 'allWords' }
  | { view: 'agent' }
  | { view: 'study'; listId: string };

type AppRoute =
  | { view: 'home' }
  | { view: 'study'; listId: string; returnTo?: 'home' | 'calendar' }
  | { view: 'allWords' }
  | { view: 'profile' }
  | { view: 'settings'; returnTo?: SettingsReturnTarget; focusSection?: 'ai' }
  | { view: 'calendar' }
  | { view: 'agent' }
  | {
      view: 'quiz';
      bookId: BookId;
      sourceTitle: string;
      words: WordItem[];
      returnRoute: { view: 'study'; listId: string } | { view: 'allWords' };
    }
  | {
      view: 'print';
      title: string;
      subtitle: string;
      words: WordItem[];
      initialMode: PrintLayoutMode;
      returnRoute: { view: 'home' } | { view: 'study'; listId: string } | { view: 'allWords' };
    };

interface ExportPayload {
  filename: string;
  content: string;
  title: string;
  subtitle: string;
  words: WordItem[];
  canShare: boolean;
  returnRoute: { view: 'home' } | { view: 'study'; listId: string } | { view: 'allWords' };
}

export default function App() {
  const [store, setStore] = useState<AppStoreData>(() => createInitialStoreData());
  const storeRef = useRef(store);
  const [aiSettings, setAiSettings] = useState<AiSettings>(() => loadAiSettings());
  const [agentProfile, setAgentProfile] = useState<AgentProfile>(() => loadAgentProfile());
  const [agentSeed, setAgentSeed] = useState<{ bookId: BookId; listId: string } | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [route, setRoute] = useState<AppRoute>(() => {
    // Deep link support: ?view=agent|calendar|allWords|profile (used by the
    // Android shell and for quick jumps back into a specific tab).
    if (typeof window === 'undefined') return { view: 'home' };
    const requested = new URLSearchParams(window.location.search).get('view');
    if (requested === 'agent') return { view: 'agent' };
    if (requested === 'calendar') return { view: 'calendar' };
    if (requested === 'allWords') return { view: 'allWords' };
    if (requested === 'profile') return { view: 'profile' };
    return { view: 'home' };
  });
  const [showEditPlan, setShowEditPlan] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [toastLeaving, setToastLeaving] = useState(false);
  const [exportPayload, setExportPayload] = useState<ExportPayload | null>(null);
  const [inspectWordPayload, setInspectWordPayload] = useState<{
    word: WordItem;
    bookName: string;
  } | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const toastExitTimerRef = useRef<number | null>(null);
  const [today, setToday] = useState(() => formatLocalDate());

  useEffect(() => {
    const refreshToday = () => setToday(formatLocalDate());
    const timer = window.setInterval(refreshToday, 30_000);
    window.addEventListener('focus', refreshToday);
    document.addEventListener('visibilitychange', refreshToday);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshToday);
      document.removeEventListener('visibilitychange', refreshToday);
    };
  }, []);

  const clearToastTimers = () => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    if (toastExitTimerRef.current) window.clearTimeout(toastExitTimerRef.current);
    toastTimerRef.current = null;
    toastExitTimerRef.current = null;
  };

  const dismissToast = () => {
    clearToastTimers();
    setToast(null);
    setToastLeaving(false);
  };

  // Two-stage: 2.4s readable, then a 160ms fade-out before unmounting, so the
  // toast stops vanishing mid-sentence.
  const showToast = (msg: string) => {
    clearToastTimers();
    setToast(msg);
    setToastLeaving(false);
    toastTimerRef.current = window.setTimeout(() => {
      setToastLeaving(true);
      toastExitTimerRef.current = window.setTimeout(() => {
        setToast(null);
        setToastLeaving(false);
      }, 160);
    }, 2400);
  };

  // Surface native TTS failures (e.g. missing English voice data) as a toast.
  useEffect(() => {
    const onTtsError = (event: Event) => {
      const message = (event as CustomEvent<string>).detail;
      if (message) showToast(message);
    };
    window.addEventListener('folio-tts-error', onTtsError);
    return () => window.removeEventListener('folio-tts-error', onTtsError);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync theme (.dark), font size, and word headword font preference to <html>.
  // A theme flip goes through a one-shot cross-fade when the browser supports
  // View Transitions; otherwise (and under reduced motion) it applies directly.
  const prevThemeRef = useRef(store.preferences.theme);
  useEffect(() => {
    const root = document.documentElement;
    const applyPreferences = () => {
      root.classList.toggle('dark', store.preferences.theme === 'dark');
      root.dataset.fontSize = store.preferences.fontSize;
      root.dataset.wordFont = store.preferences.wordFont;
    };

    const themeChanged = prevThemeRef.current !== store.preferences.theme;
    prevThemeRef.current = store.preferences.theme;
    const doc = document as Document & {
      startViewTransition?: (callback: () => void) => unknown;
    };
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (themeChanged && !reducedMotion && typeof doc.startViewTransition === 'function') {
      doc.startViewTransition(applyPreferences);
    } else {
      applyPreferences();
    }
  }, [store.preferences.theme, store.preferences.fontSize, store.preferences.wordFont]);

  useEffect(() => {
    let cancelled = false;
    loadAppStore().then((loaded) => {
      if (cancelled) return;
      let nextData = loaded;
      const params = new URLSearchParams(window.location.search);
      if (
        params.get('autostart') === '1' &&
        nextData.books[nextData.activeBookId].dailyTarget === null
      ) {
        const bookId = nextData.activeBookId;
        nextData = {
          ...nextData,
          books: {
            ...nextData.books,
            [bookId]: applyDailyTargetToBook(
              nextData.books[bookId],
              WORDBOOK_WORDS[bookId],
              20,
            ),
          },
        };
        void saveAppStore(nextData);
      }
      storeRef.current = nextData;
      setStore(nextData);
      setHydrated(true);
    });
    return () => {
      cancelled = true;
      clearToastTimers();
    };
  }, []);

  const commitStore = useCallback((updater: (prev: AppStoreData) => AppStoreData) => {
    // Batch UI renders without batching away rapid repeated study actions or replaying writes.
    const previous = storeRef.current;
    const next = updater(previous);
    if (next === previous) return false;
    storeRef.current = next;
    setStore(next);
    void saveAppStore(next);
    return true;
  }, []);

  const activeBookId: BookId = store.activeBookId;
  const activeBookProgress = store.books[activeBookId];
  const activeBookMeta = WORDBOOK_META[activeBookId];
  const handleInspectWord = useCallback((word: WordItem) => {
    setInspectWordPayload({ word, bookName: activeBookMeta.name });
  }, [activeBookMeta.name]);
  const activeBookWords = WORDBOOK_WORDS[activeBookId];

  const activeStudyList = useMemo(() => {
    if (route.view !== 'study') return null;
    return activeBookProgress.lists.find((l) => l.id === route.listId) ?? null;
  }, [route, activeBookProgress.lists]);

  const handleSelectBook = (bookId: BookId) => {
    commitStore((prev) => ({
      ...prev,
      activeBookId: bookId,
    }));
  };

  const handleSetDailyTarget = (dailyTarget: number) => {
    commitStore((prev) => {
      const bookId = prev.activeBookId;
      const updatedBook = applyDailyTargetToBook(
        prev.books[bookId],
        WORDBOOK_WORDS[bookId],
        dailyTarget,
      );
      return {
        ...prev,
        books: {
          ...prev.books,
          [bookId]: updatedBook,
        },
      };
    });
    setShowEditPlan(false);
    showToast(`已更新「${activeBookMeta.shortName}」每日计划为 ${dailyTarget} 词`);
  };

  const handleUpdateFamiliarityForBook = useCallback((
    bookId: BookId,
    wordId: string,
    update: number | ((current: number) => number),
  ) => {
    commitStore((previous) => {
      const book = previous.books[bookId];
      const score = typeof update === 'function' ? update(book.familiarity[wordId] ?? MIN_FAMILIARITY) : update;
      const updated = updateWordFamiliarity(book, wordId, score);
      return updated === book ? previous : { ...previous, books: { ...previous.books, [bookId]: updated } };
    });
  }, [commitStore]);

  const handleChangeFamiliarity = useCallback((wordId: string, update: (current: number) => number) => {
    handleUpdateFamiliarityForBook(activeBookId, wordId, update);
  }, [activeBookId, handleUpdateFamiliarityForBook]);

  const handleCompleteList = (listId: string) => {
    const completedDate = formatLocalDate();
    setToday(completedDate);
    return commitStore((prev) => {
      const bookId = prev.activeBookId;
      const book = prev.books[bookId];
      const { nextProgress } = completeStudyList(book, listId, completedDate);
      if (nextProgress === book) return prev;
      return {
        ...prev,
        books: { ...prev.books, [bookId]: nextProgress },
      };
    });
  };

  const handleUpdatePreferences = (patch: Partial<UserPreferences>) => {
    commitStore((prev) => ({
      ...prev,
      preferences: {
        ...prev.preferences,
        ...patch,
      },
    }));
  };

  const handleUpdateAiSettings = (next: AiSettings) => {
    setAiSettings(next);
    saveAiSettings(next);
  };

  const handleUpdateAgentProfile = (next: AgentProfile) => {
    setAgentProfile(next);
    saveAgentProfile(next);
  };

  const handleOpenAiSettingsFromCurrentRoute = () => {
    setShowSearch(false);
    setInspectWordPayload(null);
    let returnTo: SettingsReturnTarget = { view: 'home' };
    if (route.view === 'study') {
      returnTo = { view: 'study', listId: route.listId };
    } else if (route.view === 'allWords') {
      returnTo = { view: 'allWords' };
    } else if (route.view === 'profile') {
      returnTo = { view: 'profile' };
    } else if (route.view === 'agent') {
      returnTo = { view: 'agent' };
    }
    setRoute({ view: 'settings', returnTo, focusSection: 'ai' });
    window.scrollTo({ top: 0 });
  };

  const handleResetBook = (bookId: BookId) => {
    commitStore((prev) => resetSingleBookProgress(prev, bookId));
    showToast(`已重置「${WORDBOOK_META[bookId].name}」进度`);
  };

  const handleExportList = (
    list: StudyList,
    returnRoute: { view: 'home' } | { view: 'study'; listId: string },
  ) => {
    const wordMap = WORDBOOK_WORD_MAPS[activeBookId];
    const words: WordItem[] = list.wordIds
      .map((id) => wordMap.get(id))
      .filter((w): w is WordItem => Boolean(w));
    const { filename, content } = buildListMarkdown(
      activeBookMeta.name,
      list.listNumber,
      words,
    );
    const canShare = canShareMarkdownFile(filename, content);

    setExportPayload({
      filename,
      content,
      title: `${activeBookMeta.shortName} List ${list.listNumber}`,
      subtitle: activeBookMeta.name,
      words,
      canShare,
      returnRoute,
    });
  };

  const handleExportFilteredWords = (subtitle: string, words: WordItem[]) => {
    const { filename, content } = buildFilteredWordsMarkdown(
      activeBookMeta.name,
      subtitle,
      words,
      today,
    );
    const canShare = canShareMarkdownFile(filename, content);

    setExportPayload({
      filename,
      content,
      title: `${activeBookMeta.shortName} · ${subtitle}`,
      subtitle: activeBookMeta.name,
      words,
      canShare,
      returnRoute: { view: 'allWords' },
    });
  };

  const handleImportBackup = (data: AppStoreData) => {
    commitStore(() => data);
    showToast('学习进度已恢复');
  };

  const handleSelectPrimaryTab = (tab: PrimaryTab) => {
    dismissToast();
    if (tab === 'home') setRoute({ view: 'home' });
    else if (tab === 'allWords') setRoute({ view: 'allWords' });
    else if (tab === 'agent') setRoute({ view: 'agent' });
    else if (tab === 'profile') setRoute({ view: 'profile' });
    window.scrollTo({ top: 0 });
  };

  /**
   * Android back: dismiss the topmost sheet, else walk one route step back,
   * else leave the app from a root tab. The handler is re-registered whenever
   * the route or an overlay changes so it always sees current state.
   */
  useEffect(() => {
    return installAndroidBackHandler(() => {
      void CapacitorApp.exitApp();
    });
  }, []);

  useEffect(() => {
    // Overlays register themselves (SheetShell / CoachDialog / SearchSheet),
    // so this handler only has to move between routes. It sits at the lowest
    // priority, which is why an open sheet always closes first.
    return pushBackHandler(() => {
      switch (route.view) {
        case 'settings':
          setRoute(route.returnTo ?? { view: 'profile' });
          window.scrollTo({ top: 0 });
          return true;
        case 'quiz':
        case 'print':
          setRoute(route.returnRoute);
          window.scrollTo({ top: 0 });
          return true;
        case 'study':
          setRoute(route.returnTo === 'calendar' ? { view: 'calendar' } : { view: 'home' });
          window.scrollTo({ top: 0 });
          return true;
        case 'calendar':
        case 'allWords':
          setRoute({ view: 'home' });
          window.scrollTo({ top: 0 });
          return true;
        case 'agent':
        case 'profile':
        case 'home':
        default:
          // Root tabs: let the press fall through so Android exits the app.
          return false;
      }
    }, BACK_PRIORITY_ROUTE);
  }, [route]);

  const learnedListsCount = activeBookProgress.lists.filter(
    (l) => l.status === 'learned',
  ).length;
  const learnedWordsCount = activeBookProgress.lists
    .filter((l) => l.status === 'learned')
    .reduce((acc, l) => acc + l.wordIds.length, 0);
  const remainingWordsCount = Math.max(0, activeBookWords.length - learnedWordsCount);

  const isPrintView = route.view === 'print';
  const primaryTab: PrimaryTab | null =
    route.view === 'home' ||
    route.view === 'allWords' ||
    route.view === 'agent' ||
    route.view === 'profile'
      ? route.view
      : null;

  return (
    <div
      className={`min-h-dvh w-full bg-[#ECEBE6] dark:bg-[#0B0D0C] flex justify-center sm:py-0 transition-colors ${
        isPrintView ? 'print:block print:bg-white' : ''
      }`}
    >
      <div
        className={`w-full ${
          isPrintView ? 'max-w-3xl print-shell' : 'max-w-md'
        } min-h-dvh bg-[#F5F5F2] dark:bg-[#111312] sm:border-x sm:border-black/[0.06] dark:sm:border-white/[0.07] relative shadow-[0_0_60px_rgba(15,28,22,0.07)] dark:shadow-[0_0_80px_rgba(0,0,0,0.65)] transition-colors`}
      >
        {!hydrated ? (
          <div
            className="min-h-dvh flex flex-col items-center justify-center gap-4 bg-[#F5F5F2] dark:bg-[#111312]"
            role="status"
            aria-live="polite"
            aria-label="正在加载本地词书进度"
          >
            <FolioLogo className="w-14 h-14 rounded-[14px] animate-logo-breathe" />
            <span className="text-sm text-[#767D84] dark:text-[#8A9490]">
              正在加载本地词书进度…
            </span>
          </div>
        ) : route.view === 'study' && activeStudyList ? (
          <StudyView
            key={`${activeBookId}:${activeStudyList.id}`}
            bookId={activeBookId}
            list={activeStudyList}
            progress={activeBookProgress}
            preferences={store.preferences}
            today={today}
            onBack={() => {
              setRoute(
                route.returnTo === 'calendar' ? { view: 'calendar' } : { view: 'home' },
              );
              window.scrollTo({ top: 0 });
            }}
            onChangeFamiliarity={handleChangeFamiliarity}
            onCompleteList={handleCompleteList}
            onOpenWordList={() => handleSelectPrimaryTab('allWords')}
            onExportList={(list) =>
              handleExportList(list, { view: 'study', listId: list.id })
            }
            onStartQuiz={(sourceTitle, words) => {
              setToast(null);
              setRoute({
                view: 'quiz',
                bookId: activeBookId,
                sourceTitle,
                words,
                returnRoute: { view: 'study', listId: activeStudyList.id },
              });
              window.scrollTo({ top: 0 });
            }}
            onOpenAgent={(list) => {
              setToast(null);
              setAgentSeed({ bookId: activeBookId, listId: list.id });
              setRoute({ view: 'agent' });
              window.scrollTo({ top: 0 });
            }}
          />
        ) : route.view === 'allWords' ? (
          <AllWordsView
            bookId={activeBookId}
            books={store.books}
            progress={activeBookProgress}
            preferences={store.preferences}
            onSelectBook={handleSelectBook}
            onChangeFamiliarity={handleChangeFamiliarity}
            onExportFiltered={handleExportFilteredWords}
            onStartQuiz={(sourceTitle, words) => {
              setToast(null);
              setRoute({
                view: 'quiz',
                bookId: activeBookId,
                sourceTitle,
                words,
                returnRoute: { view: 'allWords' },
              });
              window.scrollTo({ top: 0 });
            }}
            onInspectWord={handleInspectWord}
          />
        ) : route.view === 'profile' ? (
          <PersonalSpaceView
            store={store}
            today={today}
            onOpenSettings={() => {
              setRoute({ view: 'settings', returnTo: { view: 'profile' } });
              window.scrollTo({ top: 0 });
            }}
            onImportBackup={handleImportBackup}
            onNotify={showToast}
          />
        ) : route.view === 'settings' ? (
          <SettingsView
            preferences={store.preferences}
            aiSettings={aiSettings}
            books={store.books}
            today={today}
            focusSection={route.focusSection}
            onUpdatePreferences={handleUpdatePreferences}
            onUpdateAiSettings={handleUpdateAiSettings}
            onResetBook={handleResetBook}
            onNotify={showToast}
            onBack={() => {
              setRoute(route.returnTo ?? { view: 'profile' });
              window.scrollTo({ top: 0 });
            }}
          />
        ) : route.view === 'agent' ? (
          <AgentView
            profile={agentProfile}
            aiSettings={aiSettings}
            preferences={store.preferences}
            today={today}
            books={store.books}
            activeBookId={activeBookId}
            seedList={agentSeed}
            onConsumeSeed={() => setAgentSeed(null)}
            onChangeProfile={handleUpdateAgentProfile}
            onOpenAiSettings={handleOpenAiSettingsFromCurrentRoute}
            onNotify={showToast}
          />
        ) : route.view === 'calendar' ? (
          <CalendarView
            activeBookId={activeBookId}
            books={store.books}
            today={today}
            onSelectBook={handleSelectBook}
            onOpenList={(bookId, listId) => {
              if (bookId !== activeBookId) {
                handleSelectBook(bookId);
              }
              setRoute({ view: 'study', listId, returnTo: 'calendar' });
              window.scrollTo({ top: 0 });
            }}
            onBack={() => {
              setRoute({ view: 'home' });
              window.scrollTo({ top: 0 });
            }}
          />
        ) : route.view === 'quiz' ? (
          <QuizView
            bookId={route.bookId}
            sourceTitle={route.sourceTitle}
            targetWords={route.words}
            progress={store.books[route.bookId]}
            preferences={store.preferences}
            onUpdateFamiliarity={(wordId, nextScore) =>
              handleUpdateFamiliarityForBook(route.bookId, wordId, nextScore)
            }
            onBack={() => {
              setRoute(route.returnRoute);
              window.scrollTo({ top: 0 });
            }}
          />
        ) : route.view === 'print' ? (
          <PrintSheetView
            title={route.title}
            subtitle={route.subtitle}
            words={route.words}
            initialMode={route.initialMode}
            today={today}
            onNotify={showToast}
            onBack={() => {
              setRoute(route.returnRoute);
              window.scrollTo({ top: 0 });
            }}
          />
        ) : (
          <HomeView
            store={store}
            activeBookId={activeBookId}
            progress={activeBookProgress}
            today={today}
            onSelectBook={handleSelectBook}
            onSetDailyTarget={handleSetDailyTarget}
            onOpenEditPlan={() => setShowEditPlan(true)}
            onOpenSearch={() => setShowSearch(true)}
            onOpenList={(listId, targetBookId) => {
              setToast(null);
              if (targetBookId && targetBookId !== activeBookId) {
                handleSelectBook(targetBookId);
              }
              setRoute({ view: 'study', listId, returnTo: 'home' });
              window.scrollTo({ top: 0 });
            }}
            onExportList={(list) => handleExportList(list, { view: 'home' })}
            onOpenSettings={() => {
              setToast(null);
              setRoute({ view: 'settings', returnTo: { view: 'home' } });
              window.scrollTo({ top: 0 });
            }}
            onOpenCalendar={() => {
              setToast(null);
              setRoute({ view: 'calendar' });
              window.scrollTo({ top: 0 });
            }}
          />
        )}

        {/* Primary 4-Tab Thumb-Zone Navigation */}
        {hydrated && primaryTab && (
          <BottomTabBar
            activeTab={primaryTab}
            onSelectTab={handleSelectPrimaryTab}
          />
        )}

        {/* Dedicated Full-Height Cross-Book Search Overlay */}
        {showSearch && (
          <SearchSheet
            store={store}
            activeBookId={activeBookId}
            onUpdateFamiliarityForBook={handleUpdateFamiliarityForBook}
            onOpenList={(listId, targetBookId) => {
              setShowSearch(false);
              setToast(null);
              if (targetBookId !== activeBookId) {
                handleSelectBook(targetBookId);
              }
              setRoute({ view: 'study', listId, returnTo: 'home' });
              window.scrollTo({ top: 0 });
            }}
            onInspectWord={(word, bookName) =>
              setInspectWordPayload({ word, bookName })
            }
            onClose={() => setShowSearch(false)}
          />
        )}

        {/* Word AI 考研精讲 Bottom Sheet */}
        {inspectWordPayload && (
          <WordInsightSheet
            word={inspectWordPayload.word}
            bookName={inspectWordPayload.bookName}
            preferences={store.preferences}
            aiSettings={aiSettings}
            onOpenAiSettings={handleOpenAiSettingsFromCurrentRoute}
            onClose={() => setInspectWordPayload(null)}
          />
        )}

        {/* Mid-way Daily Target Editor Modal */}
        {showEditPlan && (
          <PlanSetupPanel
            book={activeBookMeta}
            totalWords={activeBookWords.length}
            learnedListCount={learnedListsCount}
            remainingWords={remainingWordsCount}
            currentDailyTarget={activeBookProgress.dailyTarget}
            mode="edit"
            onConfirm={handleSetDailyTarget}
            onCancel={() => setShowEditPlan(false)}
          />
        )}

        {/* Export & A4 Print Sheet */}
        {exportPayload && (
          <ExportSheet
            filename={exportPayload.filename}
            title={exportPayload.title}
            wordCount={exportPayload.words.length}
            canShare={exportPayload.canShare}
            onDownload={() => {
              downloadTextFile(
                exportPayload.filename,
                exportPayload.content,
                'text/markdown;charset=utf-8',
              );
              showToast(`已导出 ${exportPayload.filename}`);
              setExportPayload(null);
            }}
            onShare={async () => {
              const ok = await shareMarkdownFile(
                exportPayload.filename,
                exportPayload.content,
                exportPayload.title,
              );
              if (ok) {
                showToast(`已分享 ${exportPayload.filename}`);
              }
              setExportPayload(null);
            }}
            onOpenPrint={(mode) => {
              const payload = exportPayload;
              setExportPayload(null);
              setRoute({
                view: 'print',
                title: payload.title,
                subtitle: payload.subtitle,
                words: payload.words,
                initialMode: mode,
                returnRoute: payload.returnRoute,
              });
              window.scrollTo({ top: 0 });
            }}
            onClose={() => setExportPayload(null)}
          />
        )}

        {/* Quiet Non-Intrusive Toast */}
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className={`no-print pointer-events-none fixed ${
              primaryTab ? 'bottom-20' : 'bottom-6'
            } left-1/2 -translate-x-1/2 z-50 max-w-[90vw] px-4 py-2.5 rounded-xl bg-[#1B1F1D]/95 dark:bg-[#26302B]/95 text-[#FAFAF8] text-xs font-medium shadow-lg text-center leading-relaxed ${
              toastLeaving ? 'animate-toast-out' : 'animate-toast-in'
            }`}
          >
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}
