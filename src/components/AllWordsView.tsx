import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ClipboardCheck,
  Download,
  Eye,
  EyeOff,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  AllWordsFilterState,
  AllWordsSortBy,
  BookId,
  BookProgress,
  UserPreferences,
  WordItem,
} from '../types/vocab';
import { WORDBOOK_META, WORDBOOK_WORDS } from '../data/wordbooks';
import {
  countActiveAllWordsFilters,
  DEFAULT_ALL_WORDS_FILTER,
  filterAndSortAllBookWords,
  MAX_FAMILIARITY,
  MIN_FAMILIARITY,
} from '../utils/studyEngine';
import { useWordRowActions } from './useWordRowActions';
import { WordRowCard } from './WordRowCard';
import { AllWordsFilterSheet } from './AllWordsFilterSheet';
import { BookPickerSheet } from './BookPickerSheet';
import { EmptyState } from './EmptyState';

interface AllWordsViewProps {
  bookId: BookId;
  books: Record<BookId, BookProgress>;
  progress: BookProgress;
  preferences: UserPreferences;
  onSelectBook: (bookId: BookId) => void;
  onChangeFamiliarity: (wordId: string, update: (current: number) => number) => void;
  onExportFiltered: (subtitle: string, words: WordItem[]) => void;
  onStartQuiz: (sourceTitle: string, words: WordItem[]) => void;
  onInspectWord: (word: WordItem) => void;
}

const WORD_PAGE_SIZE = 60;
const ANIMATED_APPEND_ROWS = 12;

const SORT_OPTIONS: ReadonlyArray<{ id: AllWordsSortBy; label: string }> = [
  { id: 'listNumber', label: 'List 号' },
  { id: 'familiarity', label: '熟记度' },
  { id: 'alphabetical', label: '首字母' },
];

export const AllWordsView: React.FC<AllWordsViewProps> = ({
  bookId,
  books,
  progress,
  preferences,
  onSelectBook,
  onChangeFamiliarity,
  onExportFiltered,
  onStartQuiz,
  onInspectWord,
}) => {
  const allBookWords: WordItem[] = WORDBOOK_WORDS[bookId];
  const bookMeta = WORDBOOK_META[bookId];

  const [filter, setFilter] = useState<AllWordsFilterState>(DEFAULT_ALL_WORDS_FILTER);
  const [showFilterSheet, setShowFilterSheet] = useState(false);
  const [showBookPicker, setShowBookPicker] = useState(false);
  const {
    revealedIds,
    setRevealedIds,
    openSwipeWordId,
    setOpenSwipeWordId,
    toggleMeaning,
    pronounce,
    master,
    decrement,
  } = useWordRowActions(preferences, onChangeFamiliarity);
  const [visibleCount, setVisibleCount] = useState(WORD_PAGE_SIZE);
  // Only the first visible portion of the newly appended page needs an entrance.
  const [freshRowFrom, setFreshRowFrom] = useState<number | null>(null);

  const handleLoadMore = () => {
    setFreshRowFrom(visibleItems.length);
    setVisibleCount((c) => c + WORD_PAGE_SIZE);
  };

  useEffect(() => {
    setFilter((prev) => ({
      ...prev,
      listScope: prev.listScope === 'custom' ? 'all' : prev.listScope,
      selectedListNumbers: [],
    }));
    setRevealedIds(new Set());
    setOpenSwipeWordId(null);
    setVisibleCount(WORD_PAGE_SIZE);
    setFreshRowFrom(null);
  }, [bookId]);

  const filteredItems = useMemo(
    () => filterAndSortAllBookWords(allBookWords, progress, filter),
    [allBookWords, progress, filter],
  );

  const filteredWords = useMemo(
    () => filteredItems.map((item) => item.word),
    [filteredItems],
  );

  const visibleItems = useMemo(
    () => filteredItems.slice(0, visibleCount),
    [filteredItems, visibleCount],
  );

  const remainingCount = Math.max(0, filteredItems.length - visibleItems.length);
  const activeFilterCount = countActiveAllWordsFilters(filter);
  const isWeakWordsActive =
    filter.minFamiliarity === 0 && filter.maxFamiliarity === 5;

  const allRevealed =
    filteredItems.length > 0 &&
    filteredItems.every((item) => revealedIds.has(item.word.id));

  const handleToggleAllMask = () => {
    setOpenSwipeWordId(null);
    if (allRevealed) {
      setRevealedIds(new Set());
    } else {
      setRevealedIds(new Set(filteredItems.map((item) => item.word.id)));
    }
  };

  const handleSortSelect = (sortBy: AllWordsSortBy) => {
    setOpenSwipeWordId(null);
    setVisibleCount(WORD_PAGE_SIZE);
    setFreshRowFrom(null);
    setFilter((prev) => {
      if (prev.sortBy === sortBy) {
        return {
          ...prev,
          sortOrder: prev.sortOrder === 'asc' ? 'desc' : 'asc',
        };
      }
      return {
        ...prev,
        sortBy,
        sortOrder: 'asc',
      };
    });
  };

  const handleToggleWeakWords = () => {
    setOpenSwipeWordId(null);
    setVisibleCount(WORD_PAGE_SIZE);
    setFreshRowFrom(null);
    setFilter((prev) =>
      prev.minFamiliarity === 0 && prev.maxFamiliarity === 5
        ? { ...prev, minFamiliarity: MIN_FAMILIARITY, maxFamiliarity: MAX_FAMILIARITY }
        : { ...prev, minFamiliarity: 0, maxFamiliarity: 5 },
    );
  };

  const handleResetFilters = () => {
    setOpenSwipeWordId(null);
    setVisibleCount(WORD_PAGE_SIZE);
    setFreshRowFrom(null);
    setFilter((prev) => ({
      ...DEFAULT_ALL_WORDS_FILTER,
      sortBy: prev.sortBy,
      sortOrder: prev.sortOrder,
    }));
  };

  const scopeSummaryText = useMemo(() => {
    if (filter.listScope === 'learned') return '仅已学 List';
    if (filter.listScope === 'unlearned') return '仅未学 List';
    if (filter.listScope === 'custom') {
      if (filter.selectedListNumbers.length === 0) return '未选 List';
      if (filter.selectedListNumbers.length <= 4) {
        return filter.selectedListNumbers.map((n) => `L${n}`).join(' / ');
      }
      return `已选 ${filter.selectedListNumbers.length} 个 List`;
    }
    return null;
  }, [filter.listScope, filter.selectedListNumbers]);

  const familiaritySummaryText =
    filter.minFamiliarity > MIN_FAMILIARITY || filter.maxFamiliarity < MAX_FAMILIARITY
      ? filter.minFamiliarity === filter.maxFamiliarity
        ? `熟记 ${filter.minFamiliarity}`
        : `熟记 ${filter.minFamiliarity}–${filter.maxFamiliarity}`
      : null;

  const filterDescriptor = [scopeSummaryText, familiaritySummaryText]
    .filter(Boolean)
    .join(' · ') || '全部词表';

  return (
    <div
      className="min-h-dvh flex flex-col bg-[#F5F5F2] dark:bg-[#111312] transition-colors animate-page-enter"
      onClick={() => {
        if (openSwipeWordId !== null) setOpenSwipeWordId(null);
      }}
    >
      {/* Clean Frosted Sticky Header with Custom Book Picker */}
      <header
        className="sticky top-0 z-30 bg-[#F5F5F2]/90 dark:bg-[#111312]/90 backdrop-blur-xl border-b border-black/[0.055] dark:border-white/[0.065]"
      >
        <div className="h-[52px] px-3.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowBookPicker(true)}
            aria-label={`切换词书，当前 ${bookMeta.shortName}`}
            className="min-h-[44px] px-1 -ml-1 rounded-xl hover:bg-black/[0.04] dark:hover:bg-white/[0.06] flex items-center gap-1.5 min-w-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#124938]"
          >
            <h1 className="folio-section-title text-[17px] text-[#161918] dark:text-[#EAECEB] truncate">
              词表 · {bookMeta.shortName}
            </h1>
            <ChevronDown className="w-4 h-4 text-[#5F6A65] dark:text-[#8E9894] shrink-0" />
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleAllMask}
              aria-label={allRevealed ? '全部隐藏释义' : '全部显示释义'}
              className="min-h-[44px] px-2.5 rounded-xl bg-white dark:bg-[#191D1B] border border-black/[0.07] dark:border-white/[0.08] hover:bg-[#FAFAF8] dark:hover:bg-[#222825] text-xs font-medium text-[#2A312E] dark:text-[#D1D8D5] flex items-center gap-1 whitespace-nowrap transition-colors"
            >
              {allRevealed ? (
                <>
                  <EyeOff className="w-3.5 h-3.5 text-[#646B68] dark:text-[#8E9894]" />
                  <span>全隐</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5 text-[#124938] dark:text-[#6EC49F]" />
                  <span>全显</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setOpenSwipeWordId(null);
                setShowFilterSheet(true);
              }}
              aria-label="打开筛选条件面板"
              className={`min-h-[44px] px-2.5 rounded-xl text-xs font-medium flex items-center gap-1 whitespace-nowrap transition-colors ${
                activeFilterCount > 0
                  ? 'bg-[#EAF4EF] dark:bg-[#1B3128] text-[#124938] dark:text-[#6EC49F] font-semibold ring-1 ring-[#124938]/25 dark:ring-[#5FB892]/30'
                  : 'bg-white dark:bg-[#191D1B] border border-black/[0.07] dark:border-white/[0.08] text-[#2A312E] dark:text-[#D1D8D5]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span>
                筛选{activeFilterCount > 0 ? ` · ${activeFilterCount}` : ''}
              </span>
            </button>
          </div>
        </div>

        {/* Row 2: 3-Way Sort Segmented Bar + One-Tap Weak Words Toggle */}
        <div className="px-3.5 pb-2.5 flex items-center gap-2">
          <div
            role="group"
            aria-label="词表排序方式"
            className="grid grid-cols-3 gap-1 folio-segment-track flex-1 min-w-0"
          >
            {SORT_OPTIONS.map((opt) => {
              const active = filter.sortBy === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSortSelect(opt.id)}
                  className={`min-h-[44px] px-1.5 text-xs whitespace-nowrap flex items-center justify-center gap-0.5 transition-colors ${
                    active
                      ? 'folio-segment-active text-[#161918] dark:text-[#EAECEB] font-semibold'
                      : 'text-[#646B68] dark:text-[#8E9894] hover:text-[#161918] dark:hover:text-[#EAECEB]'
                  }`}
                >
                  <span>{opt.label}</span>
                  {active &&
                    (filter.sortOrder === 'asc' ? (
                      <ArrowUp
                        className="w-3 h-3 text-[#124938] dark:text-[#6EC49F] shrink-0"
                        aria-label="升序"
                      />
                    ) : (
                      <ArrowDown
                        className="w-3 h-3 text-[#124938] dark:text-[#6EC49F] shrink-0"
                        aria-label="降序"
                      />
                    ))}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            aria-pressed={isWeakWordsActive}
            onClick={handleToggleWeakWords}
            className={`min-h-[44px] px-2.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              isWeakWordsActive
                ? 'bg-[#124938] dark:bg-[#236B50] text-white font-semibold'
                : 'bg-white dark:bg-[#191D1B] border border-black/[0.07] dark:border-white/[0.08] text-[#363D3A] dark:text-[#CFD6D3] hover:bg-[#FAFAF8]'
            }`}
          >
            薄弱词 0–5
          </button>
        </div>
      </header>

      {/* Summary & Filtered Actions */}
      <div className="px-4 pt-3 pb-2 space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-xs text-[#646B68] dark:text-[#949E99] font-num">
          <div className="flex flex-wrap items-center gap-x-1.5 min-w-0">
            <span
              data-testid="all-words-count"
              className="font-semibold text-[#161918] dark:text-[#EAECEB]"
            >
              共 {filteredItems.length} / {allBookWords.length} 词
            </span>
            {scopeSummaryText && (
              <>
                <span aria-hidden="true">·</span>
                <span>{scopeSummaryText}</span>
              </>
            )}
            {familiaritySummaryText && (
              <>
                <span aria-hidden="true">·</span>
                <span>{familiaritySummaryText}</span>
              </>
            )}
          </div>

          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="text-xs font-semibold text-[#124938] dark:text-[#6EC49F] hover:underline shrink-0 whitespace-nowrap"
            >
              重置
            </button>
          )}
        </div>

        {filteredWords.length > 0 && (
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onStartQuiz(filterDescriptor, filteredWords)}
              className="min-h-[44px] px-3 rounded-xl bg-[#EAF4EF] dark:bg-[#1B3128] hover:bg-[#DCECE4] dark:hover:bg-[#234034] text-xs font-semibold text-[#124938] dark:text-[#6EC49F] flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
              <span>自测当前词表</span>
            </button>
            <button
              type="button"
              onClick={() => onExportFiltered(filterDescriptor, filteredWords)}
              className="min-h-[44px] px-3 rounded-xl folio-card hover:bg-[#FAFAF8] dark:hover:bg-[#1C211F] text-xs font-semibold text-[#2A312E] dark:text-[#D1D8D5] flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>导出 / A4 打印</span>
            </button>
          </div>
        )}
      </div>

      {/* Main Word List */}
      <main className="flex-1 px-2.5 pt-1 pb-24">
        {filteredItems.length === 0 ? (
          <div className="mx-1.5 my-8 folio-card rounded-2xl overflow-hidden">
            <EmptyState
              art="words"
              title="当前筛选条件下暂无符合的单词"
              description={
                filter.listScope === 'learned'
                  ? '本词书目前还没有已完成的 List，可切换为「全部单词」或调整筛选区间。'
                  : filter.listScope === 'custom' && filter.selectedListNumbers.length === 0
                    ? '尚未勾选任何 List，请点击顶栏「筛选」选择至少一个 List。'
                    : '可尝试放宽熟记度区间或重置筛选条件查看全部词条。'
              }
              action={
                <div className="flex items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="min-h-[44px] px-4 rounded-xl bg-[#124938] dark:bg-[#236B50] text-white text-xs font-semibold transition-colors"
                  >
                    清除筛选条件
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowFilterSheet(true)}
                    className="min-h-[44px] px-4 rounded-xl bg-black/[0.045] dark:bg-white/[0.07] text-[#2A312E] dark:text-[#D1D8D5] text-xs font-medium transition-colors"
                  >
                    调整筛选
                  </button>
                </div>
              }
            />
          </div>
        ) : (
          <>
            <div data-testid="all-words-list" className="folio-card rounded-2xl overflow-hidden">
              {visibleItems.map((item, idx) => (
                <WordRowCard
                  key={item.word.id}
                  word={item.word}
                  familiarity={item.familiarity}
                  isRevealed={revealedIds.has(item.word.id)}
                  isSwipedOpen={openSwipeWordId === item.word.id}
                  theme={preferences.theme}
                  fontSize={preferences.fontSize}
                  metaLabel={item.listNumber !== null ? `L${item.listNumber}` : null}
                  enterDelayMs={
                    freshRowFrom !== null && idx >= freshRowFrom && idx < freshRowFrom + ANIMATED_APPEND_ROWS
                      ? (idx - freshRowFrom) * 6
                      : null
                  }
                  onToggleMeaning={toggleMeaning}
                  onWordClick={pronounce}
                  onMasterWord={master}
                  onDecrementFamiliarity={decrement}
                  onSwipeOpenChange={setOpenSwipeWordId}
                  onInspect={onInspectWord}
                />
              ))}
            </div>

            {remainingCount > 0 && (
              <div className="px-1.5 pt-4">
                <button
                  type="button"
                  onClick={handleLoadMore}
                  className="w-full min-h-[48px] rounded-2xl folio-card hover:bg-[#FAFBF9] dark:hover:bg-[#1C211F] text-xs font-semibold text-[#124938] dark:text-[#6EC49F] transition-colors font-num"
                >
                  加载更多单词（已显示 {visibleItems.length} / {filteredItems.length}）
                </button>
              </div>
            )}
          </>
        )}
      </main>

      {/* Bottom Sheet Filter Drawer */}
      {showFilterSheet && (
        <AllWordsFilterSheet
          words={allBookWords}
          progress={progress}
          currentFilter={filter}
          onApply={(nextFilter) => {
            setFilter(nextFilter);
            setVisibleCount(WORD_PAGE_SIZE);
            setFreshRowFrom(null);
            setOpenSwipeWordId(null);
            window.scrollTo({ top: 0 });
          }}
          onClose={() => setShowFilterSheet(false)}
        />
      )}

      {/* Custom Wordbook Picker Sheet */}
      {showBookPicker && (
        <BookPickerSheet
          selectedBookId={bookId}
          books={books}
          title="切换词表所属词书"
          onSelect={onSelectBook}
          onClose={() => setShowBookPicker(false)}
        />
      )}
    </div>
  );
};
