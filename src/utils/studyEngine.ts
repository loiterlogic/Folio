import type {
  AllWordsFilterState,
  AppFontSize,
  AppStoreData,
  AppTheme,
  AppWordFont,
  BookId,
  BookProgress,
  CalendarDayCell,
  CalendarScheduledList,
  EnrichedWordItem,
  ExamCountdownSummary,
  FamiliarityBucket,
  GroupedSearchResult,
  HeatmapDay,
  PrintLayoutMode,
  QuizMode,
  QuizQuestion,
  SearchResultItem,
  SortMode,
  SpeechAccent,
  StudyList,
  UserPreferences,
  WordItem,
  WordListMeta,
} from '../types/vocab';

export const REVIEW_INTERVALS = [1, 2, 4, 7, 15, 30] as const;
export const MAX_FAMILIARITY = 20;
export const MIN_FAMILIARITY = 0;
export const STORE_VERSION = 2;

export const BOOK_IDS: BookId[] = ['high', 'mid', 'low', 'all'];

export const DEFAULT_PREFERENCES: UserPreferences = {
  accent: 'en-US',
  speechRate: 0.94,
  theme: 'light',
  fontSize: 'normal',
  wordFont: 'serif',
  examDate: null,
};

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateString(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return (
    dt.getFullYear() === y &&
    dt.getMonth() === m - 1 &&
    dt.getDate() === d
  );
}

/** Returns local YYYY-MM-DD date string */
export function formatLocalDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Adds whole days to a YYYY-MM-DD date string safely in local calendar math */
export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return formatLocalDate(dt);
}

/** Calculates day difference (target - base) in whole calendar days */
export function diffDays(baseDateStr: string, targetDateStr: string): number {
  const [by, bm, bd] = baseDateStr.split('-').map(Number);
  const [ty, tm, td] = targetDateStr.split('-').map(Number);
  const baseUtc = Date.UTC(by, bm - 1, bd);
  const targetUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((targetUtc - baseUtc) / 86_400_000);
}

/**
 * Automatically merges multiple wordbooks and deduplicates by English word
 * (case-insensitive), keeping first occurrence order and generating unique IDs
 * for the merged "all" book.
 */
export function buildMergedAllWords(
  high: WordItem[],
  mid: WordItem[],
  low: WordItem[],
): WordItem[] {
  const seen = new Set<string>();
  const merged: WordItem[] = [];
  const combined = [...high, ...mid, ...low];

  for (const item of combined) {
    const key = item.word.trim().toLowerCase();
    if (!key || seen.has(key)) {
      continue;
    }
    seen.add(key);
    merged.push({
      id: `all-${merged.length + 1}`,
      word: item.word.trim(),
      meaning: item.meaning.trim(),
    });
  }

  return merged;
}

export function createEmptyBookProgress(bookId: BookId): BookProgress {
  return {
    bookId,
    dailyTarget: null,
    lists: [],
    familiarity: {},
    dailyLogs: {},
  };
}

export function createInitialStoreData(): AppStoreData {
  return {
    version: STORE_VERSION,
    activeBookId: 'high',
    books: {
      high: createEmptyBookProgress('high'),
      mid: createEmptyBookProgress('mid'),
      low: createEmptyBookProgress('low'),
      all: createEmptyBookProgress('all'),
    },
    preferences: { ...DEFAULT_PREFERENCES },
  };
}

/** Resets only a single wordbook's progress, keeping other books and preferences intact */
export function resetSingleBookProgress(
  store: AppStoreData,
  bookId: BookId,
): AppStoreData {
  return {
    ...store,
    books: {
      ...store.books,
      [bookId]: createEmptyBookProgress(bookId),
    },
  };
}

/**
 * Splits a wordbook into sequential Lists or re-partitions only unlearned words
 * when modifying dailyTarget mid-way.
 * Completed ("learned") Lists remain completely untouched with all history preserved.
 */
export function applyDailyTargetToBook(
  progress: BookProgress,
  allBookWords: WordItem[],
  newDailyTarget: number,
): BookProgress {
  const safeTarget = Math.max(
    1,
    Math.min(Math.floor(newDailyTarget), Math.max(1, allBookWords.length)),
  );

  const learnedLists = progress.lists.filter((l) => l.status === 'learned');
  const learnedWordIds = new Set<string>();
  const usedListNumbers = new Set<number>();

  for (const list of learnedLists) {
    usedListNumbers.add(list.listNumber);
    for (const wid of list.wordIds) {
      learnedWordIds.add(wid);
    }
  }

  const remainingWordIds = allBookWords
    .map((w) => w.id)
    .filter((id) => !learnedWordIds.has(id));

  const newUnlearnedLists: StudyList[] = [];
  let nextCandidateNum = 1;
  const allocateListNumber = (): number => {
    while (usedListNumbers.has(nextCandidateNum)) {
      nextCandidateNum += 1;
    }
    const allocated = nextCandidateNum;
    usedListNumbers.add(allocated);
    nextCandidateNum += 1;
    return allocated;
  };

  for (let i = 0; i < remainingWordIds.length; i += safeTarget) {
    const chunk = remainingWordIds.slice(i, i + safeTarget);
    const listNumber = allocateListNumber();
    newUnlearnedLists.push({
      id: `${progress.bookId}-list-${listNumber}-${Date.now().toString(36)}-${i}`,
      listNumber,
      wordIds: chunk,
      status: 'unlearned',
      reviewStage: 0,
      nextReviewDate: null,
      learnedDate: null,
      lastCompletedDate: null,
    });
  }

  const combined = [...learnedLists, ...newUnlearnedLists].sort(
    (a, b) => a.listNumber - b.listNumber,
  );

  return {
    ...progress,
    dailyTarget: safeTarget,
    lists: combined,
  };
}

/** A review can count once its scheduled day arrives, even if that day was missed. */
export function isStudyListReviewDue(list: StudyList, today: string): boolean {
  return list.status === 'learned' &&
    list.reviewStage < REVIEW_INTERVALS.length &&
    list.nextReviewDate !== null &&
    list.nextReviewDate <= today &&
    (list.lastCompletedDate === null || list.lastCompletedDate < today);
}

/**
 * Checks off initial learning or one due review. Missed reviews are rescheduled from `today`.
 * Ineligible requests leave both the schedule and the daily log unchanged.
 */
export function completeStudyList(
  progress: BookProgress,
  listId: string,
  today: string = formatLocalDate(),
): { nextProgress: BookProgress; mode: 'learned' | 'reviewed' | null; wordCount: number } {
  const target = progress.lists.find((l) => l.id === listId);
  if (!target || (target.status === 'learned' && !isStudyListReviewDue(target, today))) {
    return { nextProgress: progress, mode: null, wordCount: 0 };
  }

  const wordCount = target.wordIds.length;
  const existingDay = progress.dailyLogs[today] ?? { learned: 0, reviewed: 0 };

  let mode: 'learned' | 'reviewed';
  let updatedList: StudyList;

  if (target.status === 'unlearned') {
    mode = 'learned';
    updatedList = {
      ...target,
      status: 'learned',
      reviewStage: 0, // 0 = 刚新学完成，进入第 1 轮复习
      nextReviewDate: addDays(today, REVIEW_INTERVALS[0]),
      learnedDate: today,
      lastCompletedDate: today,
    };
  } else {
    mode = 'reviewed';
    const nextStage = target.reviewStage + 1;
    const nextInterval =
      nextStage < REVIEW_INTERVALS.length ? REVIEW_INTERVALS[nextStage] : null;
    updatedList = {
      ...target,
      reviewStage: Math.min(nextStage, REVIEW_INTERVALS.length),
      nextReviewDate: nextInterval !== null ? addDays(today, nextInterval) : null,
      lastCompletedDate: today,
    };
  }

  const nextDailyLogs = {
    ...progress.dailyLogs,
    [today]: {
      learned: existingDay.learned + (mode === 'learned' ? wordCount : 0),
      reviewed: existingDay.reviewed + (mode === 'reviewed' ? wordCount : 0),
    },
  };

  return {
    mode,
    wordCount,
    nextProgress: {
      ...progress,
      lists: progress.lists.map((l) => (l.id === listId ? updatedList : l)),
      dailyLogs: nextDailyLogs,
    },
  };
}

/** Updates a single word's familiarity within a specific book (clamped 0..20) */
export function updateWordFamiliarity(
  progress: BookProgress,
  wordId: string,
  nextScore: number,
): BookProgress {
  const clamped = Math.max(MIN_FAMILIARITY, Math.min(MAX_FAMILIARITY, Math.round(nextScore)));
  if ((progress.familiarity[wordId] ?? MIN_FAMILIARITY) === clamped) return progress;
  return {
    ...progress,
    familiarity: {
      ...progress.familiarity,
      [wordId]: clamped,
    },
  };
}

/** Lists due for review today (nextReviewDate <= today) */
export function getDueReviewLists(
  progress: BookProgress,
  today: string = formatLocalDate(),
): StudyList[] {
  return progress.lists
    .filter((list) => isStudyListReviewDue(list, today))
    .sort((a, b) => {
      if (a.nextReviewDate && b.nextReviewDate && a.nextReviewDate !== b.nextReviewDate) {
        return a.nextReviewDate.localeCompare(b.nextReviewDate);
      }
      return a.listNumber - b.listNumber;
    });
}

/** Next unlearned list recommended for today's new study */
export function getNextNewList(progress: BookProgress): StudyList | null {
  return progress.lists.find((list) => list.status === 'unlearned') ?? null;
}

/**
 * Deterministic Fisher-Yates shuffle using a numeric seed so React renders
 * stay pure and users can click "乱序打乱" repeatedly for a fresh order.
 */
export function shuffleWordsWithSeed<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  let state = (seed >>> 0) || 1;
  const nextRand = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(nextRand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Splits a List's words into active (<20) and mastered (===20).
 * Mastered words are ALWAYS pinned to the bottom regardless of sort mode.
 */
export function partitionAndSortListWords(
  words: WordItem[],
  familiarity: Record<string, number>,
  sortMode: SortMode,
  shuffleSeed: number,
): { activeWords: WordItem[]; masteredWords: WordItem[] } {
  const active: WordItem[] = [];
  const mastered: WordItem[] = [];

  for (const w of words) {
    const score = familiarity[w.id] ?? 0;
    if (score >= MAX_FAMILIARITY) {
      mastered.push(w);
    } else {
      active.push(w);
    }
  }

  let sortedActive = active;
  if (sortMode === 'shuffle') {
    sortedActive = shuffleWordsWithSeed(active, shuffleSeed);
  } else if (sortMode === 'familiarityAsc') {
    sortedActive = [...active].sort((a, b) => {
      const sa = familiarity[a.id] ?? 0;
      const sb = familiarity[b.id] ?? 0;
      return sa - sb;
    });
  }

  return { activeWords: sortedActive, masteredWords: mastered };
}

/**
 * Computes average familiarity across ALL words in all completed (learned) Lists
 * of the given wordbook, rounded to 1 decimal place.
 */
export function computeLearnedAverageFamiliarity(progress: BookProgress): number {
  const learnedLists = progress.lists.filter((l) => l.status === 'learned');
  let totalWords = 0;
  let totalScore = 0;

  for (const list of learnedLists) {
    for (const wid of list.wordIds) {
      totalWords += 1;
      totalScore += progress.familiarity[wid] ?? 0;
    }
  }

  if (totalWords === 0) {
    return 0;
  }

  return Math.round((totalScore / totalWords) * 10) / 10;
}

/** Computes average familiarity for a single List */
export function computeListAverageFamiliarity(
  wordIds: string[],
  familiarity: Record<string, number>,
): number {
  if (wordIds.length === 0) return 0;
  let sum = 0;
  for (const id of wordIds) {
    sum += familiarity[id] ?? 0;
  }
  return Math.round((sum / wordIds.length) * 10) / 10;
}

/** Returns last N days of study records ending on `today` */
export function getRecentDailyStats(
  progress: BookProgress,
  days: number = 7,
  today: string = formatLocalDate(),
): Array<{ date: string; label: string; learned: number; reviewed: number; total: number }> {
  const result = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = addDays(today, -offset);
    const log = progress.dailyLogs[date] ?? { learned: 0, reviewed: 0 };
    const [, mm, dd] = date.split('-');
    result.push({
      date,
      label: offset === 0 ? '今日' : `${Number(mm)}/${Number(dd)}`,
      learned: log.learned,
      reviewed: log.reviewed,
      total: log.learned + log.reviewed,
    });
  }
  return result;
}

/** Generates the exact Markdown filename and plain-text body for a List */
export function buildListMarkdown(
  bookName: string,
  listNumber: number,
  words: WordItem[],
): { filename: string; content: string } {
  const filename = `${bookName}_List${listNumber}.md`;
  const lines = [
    `# ${bookName} - List ${listNumber}`,
    '',
    ...words.map((w) => `${w.word} - ${w.meaning}`),
  ];
  return {
    filename,
    content: `${lines.join('\n')}\n`,
  };
}

/** Generates Markdown for any filtered word selection (e.g. weak words from AllWordsView) */
export function buildFilteredWordsMarkdown(
  bookName: string,
  subtitle: string,
  words: WordItem[],
  today: string = formatLocalDate(),
): { filename: string; content: string } {
  const safeTag = subtitle.replace(/[^\u4e00-\u9fa5a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || '筛选词表';
  const filename = `${bookName}_${safeTag}_${today}.md`;
  const lines = [
    `# ${bookName} · ${subtitle}（共 ${words.length} 词）`,
    '',
    ...words.map((w) => `${w.word} - ${w.meaning}`),
  ];
  return {
    filename,
    content: `${lines.join('\n')}\n`,
  };
}

/** Generates a standalone A4 printable HTML document (for mobile download / fallback) */
export function buildPrintableA4Html(
  title: string,
  subtitle: string,
  words: WordItem[],
  mode: PrintLayoutMode,
  today: string = formatLocalDate(),
): { filename: string; content: string } {
  const escapeHtml = (str: string) =>
    str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const modeLabel = mode === 'dictation' ? '默写版' : '对照版';
  const safeTitle = title.replace(/[^\u4e00-\u9fa5a-zA-Z0-9_-]+/g, '_') || 'Folio_词表';
  const filename = `${safeTitle}_${modeLabel}_${today}.html`;

  const rowsHtml = words
    .map(
      (w, idx) => `
      <div class="row">
        <span class="num">${idx + 1}.</span>
        <span class="word">${escapeHtml(w.word)}</span>
        ${
          mode === 'dictation'
            ? '<span class="blank"></span>'
            : `<span class="meaning">${escapeHtml(w.meaning)}</span>`
        }
      </div>`,
    )
    .join('');

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)} - ${modeLabel}</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", sans-serif; color: #1B1D1B; background: #fff; padding: 16px; }
  header { border-bottom: 1.5px solid #1B1D1B; padding-bottom: 8px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: baseline; }
  h1 { margin: 0; font-size: 16px; }
  .meta { font-size: 11px; color: #555; }
  .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 20px; }
  .row { display: flex; align-items: baseline; gap: 6px; padding: 6px 0; border-bottom: 1px solid #E2E2DE; font-size: 12px; break-inside: avoid; }
  .num { color: #777; font-size: 10px; min-width: 24px; font-variant-numeric: tabular-nums; }
  .word { font-weight: 600; min-width: 96px; flex-shrink: 0; }
  .meaning { color: #333; line-height: 1.4; flex: 1; }
  .blank { flex: 1; border-bottom: 1px dashed #999; height: 14px; }
</style>
</head>
<body>
  <header>
    <h1>${escapeHtml(title)}（${modeLabel}）</h1>
    <div class="meta">${escapeHtml(subtitle)} · 共 ${words.length} 词 · ${escapeHtml(today)}</div>
  </header>
  <main class="grid">${rowsHtml}</main>
</body>
</html>`;

  return { filename, content: html };
}

/**
 * 21-step eye-care familiarity color scale (0..20) with WCAG AA text contrast
 * at every step: 0 = soft stone gray, 1..5 = pale sage, 6..12 = medium botanical green,
 * 13..20 = deep forest emerald with crisp white numerals.
 */
const FAMILIARITY_PALETTE: ReadonlyArray<{ bg: string; text: string }> = [
  { bg: '#ECEEEB', text: '#575C57' }, // 0
  { bg: '#E6F4EA', text: '#1A542F' }, // 1
  { bg: '#DCF0E2', text: '#18502C' }, // 2
  { bg: '#D1EBDA', text: '#164B29' }, // 3
  { bg: '#C5E5D0', text: '#144626' }, // 4
  { bg: '#B7DFC6', text: '#124223' }, // 5
  { bg: '#A7D8B9', text: '#103D20' }, // 6
  { bg: '#95CFAA', text: '#0E381D' }, // 7
  { bg: '#81C59B', text: '#0C3219' }, // 8
  { bg: '#6DB98B', text: '#092B15' }, // 9
  { bg: '#57AC7A', text: '#072411' }, // 10
  { bg: '#2F8251', text: '#FFFFFF' }, // 11
  { bg: '#2B7B4C', text: '#FFFFFF' }, // 12
  { bg: '#277447', text: '#FFFFFF' }, // 13
  { bg: '#236D42', text: '#FFFFFF' }, // 14
  { bg: '#1F663D', text: '#FFFFFF' }, // 15
  { bg: '#1C5F38', text: '#FFFFFF' }, // 16
  { bg: '#195833', text: '#FFFFFF' }, // 17
  { bg: '#16522F', text: '#FFFFFF' }, // 18
  { bg: '#144C2B', text: '#FFFFFF' }, // 19
  { bg: '#114426', text: '#FFFFFF' }, // 20
];

const DARK_FAMILIARITY_PALETTE: ReadonlyArray<{ bg: string; text: string }> = [
  { bg: '#252927', text: '#9EA6A1' }, // 0
  { bg: '#1D2B25', text: '#84BFA3' }, // 1
  { bg: '#1E2F28', text: '#8AC5A9' }, // 2
  { bg: '#1F342B', text: '#91CBAF' }, // 3
  { bg: '#20392F', text: '#98D1B5' }, // 4
  { bg: '#213F33', text: '#A0D7BC' }, // 5
  { bg: '#234538', text: '#A9DDC3' }, // 6
  { bg: '#244C3D', text: '#B3E3CA' }, // 7
  { bg: '#255342', text: '#BEE9D2' }, // 8
  { bg: '#275A47', text: '#C9EEDA' }, // 9
  { bg: '#28624D', text: '#D6F3E3' }, // 10
  { bg: '#2A6952', text: '#F4F7F5' }, // 11
  { bg: '#2C7057', text: '#F4F7F5' }, // 12
  { bg: '#2F775C', text: '#F4F7F5' }, // 13
  { bg: '#327D61', text: '#F4F7F5' }, // 14
  { bg: '#368366', text: '#F4F7F5' }, // 15
  { bg: '#39896B', text: '#F4F7F5' }, // 16
  { bg: '#3D8F70', text: '#F4F7F5' }, // 17
  { bg: '#419575', text: '#F4F7F5' }, // 18
  { bg: '#459B7A', text: '#F4F7F5' }, // 19
  { bg: '#4BA180', text: '#F4F7F5' }, // 20
];

export function getFamiliarityColors(
  score: number,
  theme: AppTheme = 'light',
): { bg: string; text: string } {
  const idx = Math.max(MIN_FAMILIARITY, Math.min(MAX_FAMILIARITY, Math.round(score)));
  return theme === 'dark' ? DARK_FAMILIARITY_PALETTE[idx] : FAMILIARITY_PALETTE[idx];
}

/** Splits Chinese meaning string into POS-tagged segments for clean inline typography */
export function parseMeaningSegments(
  meaning: string,
): Array<{ pos: string | null; text: string }> {
  const parts = meaning
    .split(/[；;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  return parts.map((segment) => {
    const match = segment.match(/^([a-zA-Z]+\.(?:\/[a-zA-Z]+\.)*)\s*(.*)$/);
    if (match) {
      return { pos: match[1], text: match[2] };
    }
    return { pos: null, text: segment };
  });
}

function sanitizePreferences(raw: unknown): UserPreferences {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PREFERENCES };
  }
  const obj = raw as Record<string, unknown>;
  const accent: SpeechAccent = obj.accent === 'en-GB' ? 'en-GB' : 'en-US';
  const speechRate =
    typeof obj.speechRate === 'number' && Number.isFinite(obj.speechRate)
      ? Math.max(0.7, Math.min(1.3, Math.round(obj.speechRate * 100) / 100))
      : DEFAULT_PREFERENCES.speechRate;
  const theme: AppTheme = obj.theme === 'dark' ? 'dark' : 'light';
  const fontSize: AppFontSize = obj.fontSize === 'large' ? 'large' : 'normal';
  const wordFont: AppWordFont = obj.wordFont === 'sans' ? 'sans' : 'serif';
  const examDate = isValidDateString(obj.examDate) ? obj.examDate : null;

  return { accent, speechRate, theme, fontSize, wordFont, examDate };
}

/** Validates imported backup JSON safely before overwriting persisted state */
export function validateBackupData(raw: unknown): AppStoreData | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Record<string, unknown>;
  if (candidate.version !== STORE_VERSION) return null;
  if (
    candidate.activeBookId !== 'high' &&
    candidate.activeBookId !== 'mid' &&
    candidate.activeBookId !== 'low' &&
    candidate.activeBookId !== 'all'
  ) {
    return null;
  }
  if (!candidate.books || typeof candidate.books !== 'object') return null;

  const rawBooks = candidate.books as Record<string, unknown>;
  const validatedBooks: Record<BookId, BookProgress> = {
    high: createEmptyBookProgress('high'),
    mid: createEmptyBookProgress('mid'),
    low: createEmptyBookProgress('low'),
    all: createEmptyBookProgress('all'),
  };

  for (const bookId of BOOK_IDS) {
    const b = rawBooks[bookId];
    if (!b || typeof b !== 'object') return null;
    const bookObj = b as Record<string, unknown>;
    if (
      bookObj.dailyTarget !== null &&
      (typeof bookObj.dailyTarget !== 'number' ||
        !Number.isFinite(bookObj.dailyTarget) ||
        bookObj.dailyTarget < 1)
    ) {
      return null;
    }
    if (!Array.isArray(bookObj.lists)) return null;
    if (!bookObj.familiarity || typeof bookObj.familiarity !== 'object') return null;
    if (!bookObj.dailyLogs || typeof bookObj.dailyLogs !== 'object') return null;

    const cleanFamiliarity: Record<string, number> = {};
    for (const [k, v] of Object.entries(bookObj.familiarity as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        cleanFamiliarity[k] = Math.max(MIN_FAMILIARITY, Math.min(MAX_FAMILIARITY, Math.round(v)));
      }
    }

    const cleanLogs: Record<string, { learned: number; reviewed: number }> = {};
    for (const [dateKey, val] of Object.entries(bookObj.dailyLogs as Record<string, unknown>)) {
      if (val && typeof val === 'object') {
        const logObj = val as Record<string, unknown>;
        cleanLogs[dateKey] = {
          learned:
            typeof logObj.learned === 'number' && logObj.learned >= 0
              ? Math.round(logObj.learned)
              : 0,
          reviewed:
            typeof logObj.reviewed === 'number' && logObj.reviewed >= 0
              ? Math.round(logObj.reviewed)
              : 0,
        };
      }
    }

    const cleanLists: StudyList[] = [];
    for (const item of bookObj.lists) {
      if (!item || typeof item !== 'object') return null;
      const l = item as Record<string, unknown>;
      if (
        typeof l.id !== 'string' ||
        typeof l.listNumber !== 'number' ||
        !Array.isArray(l.wordIds) ||
        (l.status !== 'unlearned' && l.status !== 'learned')
      ) {
        return null;
      }
      cleanLists.push({
        id: l.id,
        listNumber: l.listNumber,
        wordIds: l.wordIds.filter((id): id is string => typeof id === 'string'),
        status: l.status,
        reviewStage: typeof l.reviewStage === 'number' ? l.reviewStage : 0,
        nextReviewDate: typeof l.nextReviewDate === 'string' ? l.nextReviewDate : null,
        learnedDate: typeof l.learnedDate === 'string' ? l.learnedDate : null,
        lastCompletedDate: typeof l.lastCompletedDate === 'string' ? l.lastCompletedDate : null,
      });
    }

    validatedBooks[bookId] = {
      bookId,
      dailyTarget: bookObj.dailyTarget === null ? null : Math.floor(bookObj.dailyTarget),
      lists: cleanLists,
      familiarity: cleanFamiliarity,
      dailyLogs: cleanLogs,
    };
  }

  return {
    version: STORE_VERSION,
    activeBookId: candidate.activeBookId,
    books: validatedBooks,
    preferences: sanitizePreferences(candidate.preferences),
  };
}

export const DEFAULT_ALL_WORDS_FILTER: AllWordsFilterState = {
  listScope: 'all',
  selectedListNumbers: [],
  minFamiliarity: MIN_FAMILIARITY,
  maxFamiliarity: MAX_FAMILIARITY,
  sortBy: 'listNumber',
  sortOrder: 'asc',
};

/** Clamps familiarity bounds to [0, 20] and ensures min <= max */
export function normalizeFamiliarityRange(
  minRaw: number,
  maxRaw: number,
): { min: number; max: number } {
  const clamp = (v: number) =>
    Math.max(
      MIN_FAMILIARITY,
      Math.min(MAX_FAMILIARITY, Number.isFinite(v) ? Math.round(v) : MIN_FAMILIARITY),
    );
  const a = clamp(minRaw);
  const b = clamp(maxRaw);
  return a <= b ? { min: a, max: b } : { min: b, max: a };
}

/** Maps each wordId in a wordbook to its assigned List number and learned status */
export function buildWordListLookup(lists: StudyList[]): Map<string, WordListMeta> {
  const map = new Map<string, WordListMeta>();
  for (const list of lists) {
    for (const wordId of list.wordIds) {
      map.set(wordId, {
        listNumber: list.listNumber,
        status: list.status,
      });
    }
  }
  return map;
}

/** Counts how many non-default filter dimensions (list scope / familiarity range) are active */
export function countActiveAllWordsFilters(filter: AllWordsFilterState): number {
  let count = 0;
  if (filter.listScope !== 'all') {
    count += 1;
  }
  const { min, max } = normalizeFamiliarityRange(
    filter.minFamiliarity,
    filter.maxFamiliarity,
  );
  if (min > MIN_FAMILIARITY || max < MAX_FAMILIARITY) {
    count += 1;
  }
  return count;
}

/**
 * Filters and sorts all words in a single wordbook for All-Words Free Review.
 * Honors user's exact sort & filter criteria without forcing mastered words to sink.
 */
export function filterAndSortAllBookWords(
  words: WordItem[],
  progress: BookProgress,
  filter: AllWordsFilterState,
): EnrichedWordItem[] {
  const listLookup = buildWordListLookup(progress.lists);
  const selectedSet =
    filter.listScope === 'custom' ? new Set(filter.selectedListNumbers) : null;
  const { min, max } = normalizeFamiliarityRange(
    filter.minFamiliarity,
    filter.maxFamiliarity,
  );

  const matched: EnrichedWordItem[] = [];

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const meta = listLookup.get(word.id) ?? null;
    const score = progress.familiarity[word.id] ?? 0;

    if (score < min || score > max) {
      continue;
    }

    if (filter.listScope === 'learned') {
      if (!meta || meta.status !== 'learned') continue;
    } else if (filter.listScope === 'unlearned') {
      if (!meta || meta.status !== 'unlearned') continue;
    } else if (filter.listScope === 'custom') {
      if (!meta || !selectedSet || !selectedSet.has(meta.listNumber)) continue;
    }

    matched.push({
      word,
      familiarity: score,
      listNumber: meta ? meta.listNumber : null,
      listStatus: meta ? meta.status : null,
      originalIndex: i,
    });
  }

  const dir = filter.sortOrder === 'desc' ? -1 : 1;

  matched.sort((a, b) => {
    let cmp = 0;
    if (filter.sortBy === 'familiarity') {
      cmp = a.familiarity - b.familiarity;
      if (cmp === 0) {
        cmp = a.originalIndex - b.originalIndex;
        return cmp;
      }
      return cmp * dir;
    }

    if (filter.sortBy === 'alphabetical') {
      cmp = a.word.word.localeCompare(b.word.word, 'en', { sensitivity: 'base' });
      if (cmp === 0) {
        cmp = a.word.word.localeCompare(b.word.word, 'en');
      }
      return cmp * dir;
    }

    // sortBy === 'listNumber'
    const la = a.listNumber ?? Number.MAX_SAFE_INTEGER;
    const lb = b.listNumber ?? Number.MAX_SAFE_INTEGER;
    if (la !== lb) {
      return (la - lb) * dir;
    }
    return (a.originalIndex - b.originalIndex) * dir;
  });

  return matched;
}

/**
 * Searches English words or Chinese meanings across either the active book
 * or all 4 books, ranking exact word match > prefix match > substring > meaning match.
 */
export function searchWordsAcrossBooks(
  query: string,
  scope: 'active' | 'all',
  activeBookId: BookId,
  wordsByBook: Record<BookId, WordItem[]>,
  booksProgress: Record<BookId, BookProgress>,
  bookShortNames: Record<BookId, string>,
  limit: number = 60,
): SearchResultItem[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [];

  const targetBooks: BookId[] =
    scope === 'active' ? [activeBookId] : ['high', 'mid', 'low', 'all'];

  const scored: Array<{ rank: number; item: SearchResultItem }> = [];

  for (const bId of targetBooks) {
    const words = wordsByBook[bId];
    const progress = booksProgress[bId];
    const listMap = new Map<string, { listId: string; listNumber: number; status: 'learned' | 'unlearned' }>();
    for (const list of progress.lists) {
      for (const wid of list.wordIds) {
        listMap.set(wid, { listId: list.id, listNumber: list.listNumber, status: list.status });
      }
    }

    for (const w of words) {
      const lowerWord = w.word.toLowerCase();
      const lowerMeaning = w.meaning.toLowerCase();
      let rank = -1;

      if (lowerWord === normalized) {
        rank = 0;
      } else if (lowerWord.startsWith(normalized)) {
        rank = 1;
      } else if (lowerWord.includes(normalized)) {
        rank = 2;
      } else if (lowerMeaning.includes(normalized)) {
        rank = 3;
      }

      if (rank >= 0) {
        const listInfo = listMap.get(w.id) ?? null;
        // Slightly prioritize active book when searching all books
        const bookTieBreaker = bId === activeBookId ? 0 : 0.1;
        scored.push({
          rank: rank + bookTieBreaker,
          item: {
            bookId: bId,
            bookShortName: bookShortNames[bId],
            word: w,
            familiarity: progress.familiarity[w.id] ?? 0,
            listId: listInfo ? listInfo.listId : null,
            listNumber: listInfo ? listInfo.listNumber : null,
            listStatus: listInfo ? listInfo.status : null,
          },
        });
      }
    }
  }

  scored.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    return a.item.word.word.localeCompare(b.item.word.word, 'en');
  });

  return scored.slice(0, limit).map((s) => s.item);
}

/**
 * Deduplicates cross-book search results by lowercase English word while preserving
 * each book's independent familiarity score and List reference, ordered with the
 * active book first inside each word group.
 */
export function groupSearchResultsByWord(
  items: SearchResultItem[],
  activeBookId: BookId,
): GroupedSearchResult[] {
  const groups = new Map<string, GroupedSearchResult>();

  for (const item of items) {
    const key = item.word.word.trim().toLowerCase();
    const existing = groups.get(key);
    if (!existing) {
      groups.set(key, {
        key,
        word: item.word.word,
        meaning: item.word.meaning,
        entries: [item],
      });
    } else if (!existing.entries.some((e) => e.bookId === item.bookId)) {
      existing.entries.push(item);
    }
  }

  const orderWeight = (bookId: BookId) => {
    if (bookId === activeBookId) return 0;
    return BOOK_IDS.indexOf(bookId) + 1;
  };

  const result = Array.from(groups.values());
  for (const group of result) {
    group.entries.sort((a, b) => orderWeight(a.bookId) - orderWeight(b.bookId));
  }
  return result;
}

/**
 * Generates visual/written quiz questions (NO audio/listening — Kaoyan does not test listening).
 * In 'choice' mode, draws 3 unique distractors from the distractorPool (e.g. entire book).
 */
export function buildQuizQuestions(
  targetWords: WordItem[],
  distractorPool: WordItem[],
  mode: QuizMode,
  count: number,
  seed: number = 1,
): QuizQuestion[] {
  if (targetWords.length === 0) return [];
  const shuffledTargets = shuffleWordsWithSeed(targetWords, seed);
  const selected = shuffledTargets.slice(0, Math.max(1, Math.min(count, shuffledTargets.length)));

  const usablePool = distractorPool.length >= 4 ? distractorPool : targetWords;

  return selected.map((word, idx) => {
    if (mode === 'spelling') {
      return { word, options: [] };
    }

    // Build 3 unique distractors with distinct meanings
    const seenMeanings = new Set<string>([word.meaning.trim()]);
    const distractors: WordItem[] = [];
    const poolShuffled = shuffleWordsWithSeed(usablePool, seed + (idx + 1) * 97);

    for (const cand of poolShuffled) {
      if (cand.id === word.id) continue;
      const m = cand.meaning.trim();
      if (!m || seenMeanings.has(m)) continue;
      seenMeanings.add(m);
      distractors.push(cand);
      if (distractors.length === 3) break;
    }

    const rawOptions = [
      { id: word.id, meaning: word.meaning, isCorrect: true },
      ...distractors.map((d) => ({ id: d.id, meaning: d.meaning, isCorrect: false })),
    ];

    return {
      word,
      options: shuffleWordsWithSeed(rawOptions, seed + (idx + 1) * 313),
    };
  });
}

/** Checks user spelling answer case-insensitively with whitespace normalized */
export function checkSpellingAnswer(input: string, targetWord: string): boolean {
  const cleanInput = input.trim().toLowerCase().replace(/\s+/g, ' ');
  const cleanTarget = targetWord.trim().toLowerCase().replace(/\s+/g, ' ');
  return cleanInput.length > 0 && cleanInput === cleanTarget;
}

/** Generates a partial spelling hint (e.g. "ab___on" for "abandon") */
export function buildSpellingHint(word: string): string {
  const trimmed = word.trim();
  if (trimmed.length <= 2) return `${trimmed[0] ?? ''}_`;
  if (trimmed.length <= 4) {
    return `${trimmed[0]}${'_'.repeat(trimmed.length - 1)}`;
  }
  return `${trimmed[0]}${'_'.repeat(trimmed.length - 2)}${trimmed[trimmed.length - 1]}`;
}

/**
 * Builds a 42-cell (6-week, Mon-Sun) calendar month grid for the Ebbinghaus review calendar.
 * Overdue review lists (nextReviewDate < today) are attributed to `today` so users can act on them.
 */
export function buildCalendarMonthGrid(
  year: number,
  monthIndex: number, // 0..11
  progress: BookProgress,
  today: string = formatLocalDate(),
): CalendarDayCell[] {
  const firstDay = new Date(year, monthIndex, 1);
  // Convert Sunday=0..Saturday=6 into Monday=0..Sunday=6
  const startWeekday = (firstDay.getDay() + 6) % 7;
  const gridStart = new Date(year, monthIndex, 1 - startWeekday);

  const scheduledByDate = new Map<string, number>();
  let overdueCountForToday = 0;

  for (const list of progress.lists) {
    if (list.status !== 'learned' || !list.nextReviewDate) continue;
    if (list.nextReviewDate < today) {
      overdueCountForToday += 1;
    } else {
      scheduledByDate.set(
        list.nextReviewDate,
        (scheduledByDate.get(list.nextReviewDate) ?? 0) + 1,
      );
    }
  }

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < 42; i += 1) {
    const dt = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
    const dateStr = formatLocalDate(dt);
    const log = progress.dailyLogs[dateStr] ?? { learned: 0, reviewed: 0 };
    const isToday = dateStr === today;
    const exactScheduled = scheduledByDate.get(dateStr) ?? 0;

    cells.push({
      date: dateStr,
      dayOfMonth: dt.getDate(),
      inCurrentMonth: dt.getMonth() === monthIndex,
      isToday,
      learnedCount: log.learned,
      reviewedCount: log.reviewed,
      scheduledCount: exactScheduled + (isToday ? overdueCountForToday : 0),
      overdueCount: isToday ? overdueCountForToday : 0,
    });
  }

  return cells;
}

/** Returns detailed review lists & study log for a specific date on the calendar */
export function getCalendarDayDetail(
  dateStr: string,
  progress: BookProgress,
  today: string = formatLocalDate(),
): {
  date: string;
  learned: number;
  reviewed: number;
  scheduledLists: CalendarScheduledList[];
} {
  const log = progress.dailyLogs[dateStr] ?? { learned: 0, reviewed: 0 };
  const scheduledLists: CalendarScheduledList[] = [];

  for (const list of progress.lists) {
    if (list.status !== 'learned' || !list.nextReviewDate) continue;
    const isOverdue = list.nextReviewDate < today;
    const belongsHere =
      list.nextReviewDate === dateStr || (dateStr === today && isOverdue);

    if (belongsHere) {
      scheduledLists.push({
        list,
        round: Math.min(list.reviewStage + 1, REVIEW_INTERVALS.length),
        isOverdue,
      });
    }
  }

  scheduledLists.sort((a, b) => a.list.listNumber - b.list.listNumber);

  return {
    date: dateStr,
    learned: log.learned,
    reviewed: log.reviewed,
    scheduledLists,
  };
}

/** Returns next N days review list load forecast starting from `today` */
export function getUpcomingReviewForecast(
  progress: BookProgress,
  days: number = 7,
  today: string = formatLocalDate(),
): Array<{ date: string; label: string; listCount: number; wordCount: number }> {
  const result = [];
  for (let i = 0; i < days; i += 1) {
    const date = addDays(today, i);
    const detail = getCalendarDayDetail(date, progress, today);
    const [, mm, dd] = date.split('-');
    result.push({
      date,
      label: i === 0 ? '今日' : i === 1 ? '明日' : `${Number(mm)}/${Number(dd)}`,
      listCount: detail.scheduledLists.length,
      wordCount: detail.scheduledLists.reduce((acc, item) => acc + item.list.wordIds.length, 0),
    });
  }
  return result;
}

/** Computes Kaoyan exam countdown & pace projection for a specific book */
export function computeExamCountdown(
  examDate: string | null,
  totalWords: number,
  progress: BookProgress,
  today: string = formatLocalDate(),
): ExamCountdownSummary | null {
  if (!examDate || !isValidDateString(examDate)) return null;

  const learnedWords = progress.lists
    .filter((l) => l.status === 'learned')
    .reduce((acc, l) => acc + l.wordIds.length, 0);
  const remainingWords = Math.max(0, totalWords - learnedWords);
  const daysRemaining = diffDays(today, examDate);
  const currentDailyTarget = progress.dailyTarget;

  const recommendedDailyTarget =
    remainingWords === 0
      ? 0
      : daysRemaining > 0
        ? Math.ceil(remainingWords / daysRemaining)
        : remainingWords;

  if (remainingWords === 0) {
    return {
      examDate,
      daysRemaining,
      remainingWords: 0,
      currentDailyTarget,
      daysToFinishAtCurrentPace: 0,
      estimatedFinishDate: today,
      recommendedDailyTarget: 0,
      bufferDays: daysRemaining,
      status: 'completed',
    };
  }

  if (daysRemaining <= 0) {
    return {
      examDate,
      daysRemaining,
      remainingWords,
      currentDailyTarget,
      daysToFinishAtCurrentPace: currentDailyTarget
        ? Math.ceil(remainingWords / currentDailyTarget)
        : null,
      estimatedFinishDate: currentDailyTarget
        ? addDays(today, Math.ceil(remainingWords / currentDailyTarget))
        : null,
      recommendedDailyTarget,
      bufferDays: null,
      status: 'past',
    };
  }

  if (!currentDailyTarget) {
    return {
      examDate,
      daysRemaining,
      remainingWords,
      currentDailyTarget: null,
      daysToFinishAtCurrentPace: null,
      estimatedFinishDate: null,
      recommendedDailyTarget,
      bufferDays: null,
      status: 'unplanned',
    };
  }

  const daysToFinishAtCurrentPace = Math.ceil(remainingWords / currentDailyTarget);
  const estimatedFinishDate = addDays(today, daysToFinishAtCurrentPace);
  const bufferDays = daysRemaining - daysToFinishAtCurrentPace;

  return {
    examDate,
    daysRemaining,
    remainingWords,
    currentDailyTarget,
    daysToFinishAtCurrentPace,
    estimatedFinishDate,
    recommendedDailyTarget,
    bufferDays,
    status: bufferDays >= 0 ? 'onTrack' : 'behind',
  };
}

/** Computes current consecutive check-in streak and total active study days for a book */
export function computeStudyStreak(
  progress: BookProgress,
  today: string = formatLocalDate(),
): { currentStreak: number; totalActiveDays: number } {
  const activeDates = new Set<string>();
  for (const [dateStr, log] of Object.entries(progress.dailyLogs)) {
    if (log.learned + log.reviewed > 0) {
      activeDates.add(dateStr);
    }
  }

  let currentStreak = 0;
  // Streak counts from today if studied today, otherwise from yesterday if studied yesterday
  let cursor = activeDates.has(today) ? today : addDays(today, -1);
  while (activeDates.has(cursor)) {
    currentStreak += 1;
    cursor = addDays(cursor, -1);
  }

  return {
    currentStreak,
    totalActiveDays: activeDates.size,
  };
}

/** Computes 4-tier familiarity distribution across all words in a book */
export function computeFamiliarityDistribution(
  words: WordItem[],
  familiarity: Record<string, number>,
): FamiliarityBucket[] {
  const counts = { weak: 0, learning: 0, familiar: 0, mastered: 0 };
  const total = words.length;

  for (const w of words) {
    const score = familiarity[w.id] ?? 0;
    if (score >= MAX_FAMILIARITY) {
      counts.mastered += 1;
    } else if (score >= 13) {
      counts.familiar += 1;
    } else if (score >= 6) {
      counts.learning += 1;
    } else {
      counts.weak += 1;
    }
  }

  const pct = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);

  return [
    { id: 'weak', label: '薄弱', rangeLabel: '0–5', count: counts.weak, percent: pct(counts.weak) },
    {
      id: 'learning',
      label: '熟悉',
      rangeLabel: '6–12',
      count: counts.learning,
      percent: pct(counts.learning),
    },
    {
      id: 'familiar',
      label: '较熟',
      rangeLabel: '13–19',
      count: counts.familiar,
      percent: pct(counts.familiar),
    },
    {
      id: 'mastered',
      label: '掌握',
      rangeLabel: '20',
      count: counts.mastered,
      percent: pct(counts.mastered),
    },
  ];
}

export const HEATMAP_MAX_LEVEL_MIN_WORDS = 400;

/** Builds a study activity heatmap with a fixed scale for new and reviewed words combined. */
export function getStudyHeatmapDays(
  progress: BookProgress,
  days: number = 91,
  today: string = formatLocalDate(),
): HeatmapDay[] {
  const results: HeatmapDay[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = addDays(today, -offset);
    const { learned, reviewed } = progress.dailyLogs[date] ?? { learned: 0, reviewed: 0 };
    const total = learned + reviewed;
    const level = total >= HEATMAP_MAX_LEVEL_MIN_WORDS ? 4
      : total >= 200 ? 3
      : total >= 100 ? 2
      : total > 0 ? 1 : 0;
    results.push({ date, total, learned, reviewed, level });
  }
  return results;
}
