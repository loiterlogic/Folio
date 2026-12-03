export type BookId = 'high' | 'mid' | 'low' | 'all';

export interface WordItem {
  id: string;
  word: string;
  meaning: string;
}

export interface WordBookMeta {
  id: BookId;
  name: string;
  shortName: string;
  description: string;
}

export type ListStatus = 'unlearned' | 'learned';

export interface StudyList {
  id: string;
  listNumber: number;
  wordIds: string[];
  status: ListStatus;
  /**
   * 0 = 刚新学完成，进入第 1 轮复习（nextReviewDate = 首次完成日 + 1 天）
   * 1..5 = 已完成第 1..5 轮复习，进入下一轮复习
   * 6 = 已完成全部 6 轮艾宾浩斯复习周期
   */
  reviewStage: number;
  /** YYYY-MM-DD local date string, or null if unlearned / all review cycles completed */
  nextReviewDate: string | null;
  /** YYYY-MM-DD date when first learned */
  learnedDate: string | null;
  /** YYYY-MM-DD date of the most recent check-off (learn or review) */
  lastCompletedDate: string | null;
}

export interface DailyLog {
  learned: number;
  reviewed: number;
}

export interface BookProgress {
  bookId: BookId;
  /** null means user has not configured a study plan for this book yet */
  dailyTarget: number | null;
  lists: StudyList[];
  /** Independent familiarity score (0..20) per wordId within this book */
  familiarity: Record<string, number>;
  /** Independent daily completion records keyed by YYYY-MM-DD */
  dailyLogs: Record<string, DailyLog>;
}

export type SpeechAccent = 'en-US' | 'en-GB';
export type AppTheme = 'light' | 'dark';
export type AppFontSize = 'normal' | 'large';
export type AppWordFont = 'serif' | 'sans';

export interface UserPreferences {
  accent: SpeechAccent;
  speechRate: number;
  theme: AppTheme;
  fontSize: AppFontSize;
  wordFont: AppWordFont;
  /** Target Kaoyan exam date in YYYY-MM-DD format, or null if unset */
  examDate: string | null;
}

export interface AppStoreData {
  version: number;
  activeBookId: BookId;
  books: Record<BookId, BookProgress>;
  preferences: UserPreferences;
}

export type SortMode = 'default' | 'shuffle' | 'familiarityAsc';

export type AllWordsListScope = 'all' | 'learned' | 'unlearned' | 'custom';
export type AllWordsSortBy = 'listNumber' | 'familiarity' | 'alphabetical';
export type SortOrder = 'asc' | 'desc';

export interface AllWordsFilterState {
  listScope: AllWordsListScope;
  selectedListNumbers: number[];
  minFamiliarity: number;
  maxFamiliarity: number;
  sortBy: AllWordsSortBy;
  sortOrder: SortOrder;
}

export interface WordListMeta {
  listNumber: number;
  status: ListStatus;
}

export interface EnrichedWordItem {
  word: WordItem;
  familiarity: number;
  listNumber: number | null;
  listStatus: ListStatus | null;
  originalIndex: number;
}

export interface SearchResultItem {
  bookId: BookId;
  bookShortName: string;
  word: WordItem;
  familiarity: number;
  listId: string | null;
  listNumber: number | null;
  listStatus: ListStatus | null;
}

export interface GroupedSearchResult {
  key: string;
  word: string;
  meaning: string;
  entries: SearchResultItem[];
}

export type QuizMode = 'choice' | 'spelling';

export interface QuizQuestion {
  word: WordItem;
  /** 4 meaning options for 'choice' mode (empty for 'spelling') */
  options: Array<{ id: string; meaning: string; isCorrect: boolean }>;
}

export interface CalendarScheduledList {
  list: StudyList;
  round: number;
  isOverdue: boolean;
}

export interface CalendarDayCell {
  date: string;
  dayOfMonth: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  learnedCount: number;
  reviewedCount: number;
  scheduledCount: number;
  overdueCount: number;
}

export interface ExamCountdownSummary {
  examDate: string;
  daysRemaining: number;
  remainingWords: number;
  currentDailyTarget: number | null;
  daysToFinishAtCurrentPace: number | null;
  estimatedFinishDate: string | null;
  recommendedDailyTarget: number;
  bufferDays: number | null;
  status: 'completed' | 'past' | 'onTrack' | 'behind' | 'unplanned';
}

export interface FamiliarityBucket {
  id: 'weak' | 'learning' | 'familiar' | 'mastered';
  label: string;
  rangeLabel: string;
  count: number;
  percent: number;
}

export interface HeatmapDay {
  date: string;
  total: number;
  learned: number;
  reviewed: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export type PrintLayoutMode = 'dictation' | 'reference';
