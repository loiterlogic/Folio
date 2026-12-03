import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CalendarClock,
  CheckSquare,
  ClipboardCheck,
  Download,
  Shuffle,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  BookId,
  BookProgress,
  SortMode,
  StudyList,
  UserPreferences,
  WordItem,
} from '../types/vocab';
import { WORDBOOK_META, WORDBOOK_WORD_MAPS } from '../data/wordbooks';
import {
  computeListAverageFamiliarity,
  isStudyListReviewDue,
  MAX_FAMILIARITY,
  partitionAndSortListWords,
  REVIEW_INTERVALS,
} from '../utils/studyEngine';
import { useWordRowActions } from './useWordRowActions';
import { WordRowCard } from './WordRowCard';

interface StudyViewProps {
  bookId: BookId;
  list: StudyList;
  progress: BookProgress;
  preferences: UserPreferences;
  today: string;
  onBack: () => void;
  onChangeFamiliarity: (wordId: string, update: (current: number) => number) => void;
  onCompleteList: (listId: string) => boolean;
  onOpenWordList: () => void;
  onExportList: (list: StudyList) => void;
  onStartQuiz: (sourceTitle: string, words: WordItem[]) => void;
  onOpenAgent: (list: StudyList) => void;
}

const GESTURE_TIP_STORAGE_KEY = 'folio_study_tip_dismissed_v2';

type CompletedStudy = 'learned' | 'reviewed';

export const StudyView: React.FC<StudyViewProps> = ({
  bookId,
  list,
  progress,
  preferences,
  today,
  onBack,
  onChangeFamiliarity,
  onCompleteList,
  onOpenWordList,
  onExportList,
  onStartQuiz,
  onOpenAgent,
}) => {
  const bookMeta = WORDBOOK_META[bookId];
  const wordMap = WORDBOOK_WORD_MAPS[bookId];

  const listWords: WordItem[] = useMemo(
    () =>
      list.wordIds
        .map((id) => wordMap.get(id))
        .filter((w): w is WordItem => Boolean(w)),
    [list.wordIds, wordMap],
  );

  // Per-word meaning visibility (default all masked)
  const [sortMode, setSortMode] = useState<SortMode>('default');
  const [shuffleSeed, setShuffleSeed] = useState<number>(1);
  const {
    revealedIds,
    openSwipeWordId,
    setOpenSwipeWordId,
    toggleMeaning,
    pronounce,
    master,
    decrement,
  } = useWordRowActions(preferences, onChangeFamiliarity, true);
  const [justCompleted, setJustCompleted] = useState<CompletedStudy | null>(null);
  const completionHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (justCompleted) completionHeading.current?.focus();
  }, [justCompleted]);
  const [showTip, setShowTip] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(GESTURE_TIP_STORAGE_KEY) !== '1';
    } catch {
      return true;
    }
  });

  const dismissTip = () => {
    setShowTip(false);
    try {
      window.localStorage.setItem(GESTURE_TIP_STORAGE_KEY, '1');
    } catch {
      // Ignore storage failures
    }
  };

  const { activeWords, masteredWords } = useMemo(
    () =>
      partitionAndSortListWords(
        listWords,
        progress.familiarity,
        sortMode,
        shuffleSeed,
      ),
    [listWords, progress.familiarity, sortMode, shuffleSeed],
  );

  const avgFamiliarity = computeListAverageFamiliarity(
    list.wordIds,
    progress.familiarity,
  );

  const masteryPct =
    listWords.length > 0
      ? Math.round((masteredWords.length / listWords.length) * 100)
      : 0;

  const handleSortClick = (mode: SortMode) => {
    setOpenSwipeWordId(null);
    setSortMode(mode);
    if (mode === 'shuffle') {
      setShuffleSeed((s) => s + 1);
    }
  };

  const canComplete = list.status === 'unlearned' || isStudyListReviewDue(list, today);
  const completedToday = list.lastCompletedDate === today;
  const completionFeedback = completedToday ? justCompleted : null;
  const isFirstCompletion = completionFeedback === 'learned';
  const allReviewsDone = list.reviewStage >= REVIEW_INTERVALS.length;
  const nextScheduleText = allReviewsDone
    ? `已完成全部 ${REVIEW_INTERVALS.length} 轮艾宾浩斯复习`
    : list.nextReviewDate && `下次复习：${list.nextReviewDate}（第 ${list.reviewStage + 1} 轮）`;

  const handleCompleteClick = () => {
    setOpenSwipeWordId(null);
    if (onCompleteList(list.id)) {
      setJustCompleted(list.status === 'unlearned' ? 'learned' : 'reviewed');
    }
  };

  return (
    <div
      className="min-h-dvh flex flex-col bg-[#F5F5F2] dark:bg-[#111312] transition-colors animate-page-enter"
      onClick={() => {
        if (openSwipeWordId !== null) setOpenSwipeWordId(null);
      }}
    >
      {/* Sleek Frosted Sticky Study Header */}
      <header
        className="sticky top-0 z-30 bg-[#F5F5F2]/92 dark:bg-[#111312]/92 backdrop-blur-xl border-b border-black/[0.045] dark:border-white/[0.06]"
      >
        <div className="h-[50px] pl-1 pr-2 flex items-center justify-between gap-1">
          <div className="flex items-center gap-0.5 flex-1 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="返回"
              className="min-h-[44px] min-w-[44px] -ml-0.5 flex items-center justify-center rounded-xl text-[#2F3633] dark:text-[#CFD6D3] hover:bg-black/[0.045] dark:hover:bg-white/[0.07] transition-colors shrink-0"
            >
              <ArrowLeft className="w-[19px] h-[19px]" />
            </button>
            <div className="min-w-0 flex flex-col justify-center">
              <h1 className="font-display text-[18px] font-semibold tracking-[-0.02em] text-[#161918] dark:text-[#EAECEB] whitespace-nowrap leading-tight">
                List {list.listNumber}
              </h1>
              <span className="text-[11px] text-[#646E69] dark:text-[#8A9490] truncate font-num leading-tight mt-0.5">
                <span className="hidden [@media(min-width:420px)]:inline">{bookMeta.shortName} · </span>
                {listWords.length}词 · 均熟 {avgFamiliarity.toFixed(1)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() =>
                onStartQuiz(
                  `List ${list.listNumber}`,
                  activeWords.length > 0 ? activeWords : listWords,
                )
              }
              aria-label={`开始 List ${list.listNumber} 快速自测`}
              className="min-h-[44px] min-w-[44px] px-2 max-[379px]:px-1.5 rounded-xl bg-[#EAF4EF] dark:bg-[#1A2F26] hover:bg-[#DCECE4] dark:hover:bg-[#223D32] text-xs font-semibold text-[#124938] dark:text-[#72C8A4] flex items-center gap-1 whitespace-nowrap transition-colors"
            >
              <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
              <span className="max-[379px]:hidden">自测</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenAgent(list)}
              aria-label={`用短文教练练 List ${list.listNumber}`}
              title={`把这组 ${listWords.length} 个词交给短文教练，生成 100% 覆盖的考研短文`}
              className="min-h-[44px] min-w-[44px] px-2 max-[379px]:px-1.5 rounded-xl bg-[#124938] hover:bg-[#0D392C] dark:bg-[#236B50] dark:hover:bg-[#2A7C5D] text-xs font-semibold text-white flex items-center gap-1 whitespace-nowrap transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="max-[379px]:hidden">教练</span>
            </button>

            <button
              type="button"
              onClick={() => onExportList(list)}
              aria-label="导出或打印当前 List"
              title={`导出 / 打印 List ${list.listNumber}`}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#525A57] dark:text-[#9CA7A2] hover:text-[#124938] dark:hover:text-[#72C8A4] hover:bg-black/[0.045] dark:hover:bg-white/[0.07] transition-colors"
            >
              <Download className="w-[16px] h-[16px]" />
            </button>
          </div>
        </div>

        {/* Compact Sort, Editorial Font Toggle & Mastery Counter */}
        <div className="px-3 pb-2 flex items-center justify-between gap-2">
          <div
            role="group"
            aria-label="单词排序方式"
            className="grid grid-cols-2 gap-1 folio-segment-track flex-1"
          >
            <button
              type="button"
              aria-pressed={sortMode === 'default'}
              onClick={() => handleSortClick('default')}
              className={`min-h-[44px] px-2 text-xs whitespace-nowrap transition-colors ${
                sortMode === 'default'
                  ? 'folio-segment-active text-[#161918] dark:text-[#EAECEB] font-semibold'
                  : 'text-[#646B68] dark:text-[#8E9894] hover:text-[#161918] dark:hover:text-[#EAECEB]'
              }`}
            >
              默认顺序
            </button>
            <button
              type="button"
              aria-pressed={sortMode === 'shuffle'}
              onClick={() => handleSortClick('shuffle')}
              className={`min-h-[44px] px-2 text-xs whitespace-nowrap inline-flex items-center justify-center gap-1 transition-colors ${
                sortMode === 'shuffle'
                  ? 'folio-segment-active text-[#124938] dark:text-[#72C8A4] font-semibold'
                  : 'text-[#646B68] dark:text-[#8E9894] hover:text-[#161918] dark:hover:text-[#EAECEB]'
              }`}
            >
              <Shuffle className="w-3 h-3 shrink-0" />
              <span>{sortMode === 'shuffle' ? '再洗一次' : '乱序打乱'}</span>
            </button>
          </div>

          <span className="text-[11.5px] text-[#646E69] dark:text-[#8A9490] whitespace-nowrap shrink-0 font-num">
            掌握{' '}
            <strong className="font-semibold text-[#124938] dark:text-[#72C8A4]">
              {masteredWords.length}/{listWords.length}
            </strong>
          </span>
        </div>

        {/* Subtle Mastery Progress Hairline */}
        <div className="h-[2px] w-full bg-black/[0.035] dark:bg-white/[0.045]">
          <div
            className="h-full origin-left bg-[#124938] dark:bg-[#5FB892] transition-transform duration-200 ease-out"
            style={{ transform: `scaleX(${masteryPct / 100})` }}
          />
        </div>
      </header>

      {/* Elevated Word List Stream */}
      <main className="flex-1 px-2.5 pt-2.5">
        {/* Dismissible One-Line Gesture Tip */}
        {showTip && (
          <div className="mb-2.5 px-3 py-2 rounded-xl bg-[#EDF5F1] dark:bg-[#192922] text-[11.5px] text-[#1A503E] dark:text-[#96CEB4] flex items-center justify-between gap-2">
            <span>
              点开释义会自动发音；显义后点单词可重听并 +1。左划或点圆形数字可调整熟记度。
            </span>
            <button
              type="button"
              onClick={dismissTip}
              aria-label="关闭操作提示"
              className="min-h-[44px] min-w-[44px] -my-2 -mr-1.5 flex items-center justify-center rounded-lg hover:bg-black/[0.06] dark:hover:bg-white/[0.08] shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {activeWords.length > 0 && (
          <div
            data-testid="active-words-list"
            className="folio-card rounded-2xl overflow-hidden"
          >
            {activeWords.map((word) => (
              <WordRowCard
                key={word.id}
                word={word}
                familiarity={progress.familiarity[word.id] ?? 0}
                isRevealed={revealedIds.has(word.id)}
                isSwipedOpen={openSwipeWordId === word.id}
                theme={preferences.theme}
                fontSize={preferences.fontSize}
                onToggleMeaning={toggleMeaning}
                onWordClick={pronounce}
                onMasterWord={master}
                onDecrementFamiliarity={decrement}
                onSwipeOpenChange={setOpenSwipeWordId}
              />
            ))}
          </div>
        )}

        {/* Sunk Mastered Words */}
        {masteredWords.length > 0 && (
          <section
            aria-label="已完全掌握的单词"
            data-testid="mastered-words-list"
            className="mt-5 space-y-2"
          >
            <div className="px-2 flex items-center justify-between text-xs font-medium text-[#7B837F] dark:text-[#8E9A94]">
              <span>已完全掌握（沉底）</span>
              <span className="font-num">{masteredWords.length} 词</span>
            </div>
            <div className="folio-card rounded-2xl overflow-hidden opacity-90">
              {masteredWords.map((word) => (
                <WordRowCard
                  key={word.id}
                  word={word}
                  familiarity={progress.familiarity[word.id] ?? MAX_FAMILIARITY}
                  isRevealed={revealedIds.has(word.id)}
                  isSwipedOpen={openSwipeWordId === word.id}
                  theme={preferences.theme}
                  fontSize={preferences.fontSize}
                  onToggleMeaning={toggleMeaning}
                  onWordClick={pronounce}
                  onMasterWord={master}
                  onDecrementFamiliarity={decrement}
                  onSwipeOpenChange={setOpenSwipeWordId}
                />
              ))}
            </div>
          </section>
        )}

        {/* Bottom Completion Check-off Section */}
        <section className="px-1 pt-6 pb-12 space-y-3">
          {!canComplete ? (
            <div
              data-testid={completedToday ? 'study-completion-card' : 'study-schedule-card'}
              className={`folio-card rounded-[22px] p-5 space-y-4 overflow-hidden relative ${
                completionFeedback ? 'animate-celebrate' : ''
              }`}
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-10 -top-10 w-36 h-36 rounded-full bg-[#124938]/[0.06] dark:bg-[#6EC49F]/[0.08] blur-2xl"
              />

              <div className="relative flex items-start gap-3.5">
                <span aria-hidden="true" className="relative mt-0.5 shrink-0">
                  {isFirstCompletion && (
                    <>
                      <span className="folio-celebrate-halo absolute inset-0 rounded-full border-2 border-[#4CA77D] dark:border-[#78D0AA]" />
                      <Sparkles className="folio-celebrate-spark absolute -right-2.5 -top-2.5 z-10 size-5 text-[#A36A16] dark:text-[#F0BF70]" />
                    </>
                  )}
                  <span className={`relative flex size-11 items-center justify-center rounded-full bg-[#EAF4EF] text-[#124938] dark:bg-[#1B3229] dark:text-[#72C8A4] ${
                    isFirstCompletion ? 'folio-celebrate-badge' : ''
                  }`}>
                    {completedToday || allReviewsDone ? (
                      <svg viewBox="0 0 24 24" fill="none" className="size-6">
                        <path
                          d="M5 12.5L9.8 17.2L19 7.8"
                          stroke="currentColor"
                          strokeWidth="2.4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className={completionFeedback ? 'animate-check-draw' : undefined}
                        />
                      </svg>
                    ) : (
                      <CalendarClock className="size-5" />
                    )}
                  </span>
                </span>
                <div className="min-w-0 flex-1">
                  <h2 ref={completionHeading} tabIndex={-1} className="text-[15px] font-semibold text-[#161918] dark:text-[#EAECEB]">
                    {isFirstCompletion
                      ? `新词打卡成功！已学 ${listWords.length} 个新词`
                      : completionFeedback === 'reviewed'
                        ? `复习打卡成功！已复习 ${listWords.length} 个词`
                        : completedToday
                          ? `今日已完成 List ${list.listNumber} 打卡`
                          : allReviewsDone ? '复习计划已完成' : '还没到下次复习日'}
                  </h2>
                  {nextScheduleText && (
                    <p className="mt-1.5 text-xs font-medium text-[#124938] dark:text-[#72C8A4] font-num">
                      {nextScheduleText}
                    </p>
                  )}
                  <p className="mt-1.5 text-xs leading-relaxed text-[#646B68] dark:text-[#8E9894]">
                    {isFirstCompletion && '又学完一组，给今天的自己点个赞！'}
                    {allReviewsDone ? '可以继续在词表巩固，不再计入计划。' : '想提前巩固？可以去词表练习，不计入复习轮次。'}
                  </p>
                </div>
              </div>

              <div className="relative flex items-center gap-2.5 pt-0.5">
                <button
                  type="button"
                  onClick={onBack}
                  className="flex-1 min-h-[46px] rounded-xl bg-[#124938] hover:bg-[#0D392C] dark:bg-[#236B50] dark:hover:bg-[#2A7C5D] text-white text-sm font-semibold transition-colors"
                >
                  返回
                </button>
                <button
                  type="button"
                  onClick={onOpenWordList}
                  className="min-h-[46px] px-3.5 rounded-xl bg-black/[0.045] dark:bg-white/[0.07] hover:bg-black/[0.08] dark:hover:bg-white/[0.11] text-xs font-medium text-[#3A423F] dark:text-[#D1D8D5] flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <BookOpen aria-hidden="true" className="size-4" />
                  去词表巩固
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleCompleteClick}
              className="w-full min-h-[52px] rounded-2xl bg-[#124938] hover:bg-[#0D392C] dark:bg-[#236B50] dark:hover:bg-[#2A7C5D] active:scale-[0.985] text-white text-[15px] font-semibold flex items-center justify-center gap-2 shadow-[0_10px_24px_-10px_rgba(18,73,56,0.48)] transition-[color,background-color,border-color,transform,opacity]"
            >
              <CheckSquare className="w-[18px] h-[18px]" />
              <span>
                {list.status === 'unlearned'
                  ? '勾选完成本次学习'
                  : '勾选完成本次复习'}
              </span>
            </button>
          )}
        </section>
      </main>
    </div>
  );
};
