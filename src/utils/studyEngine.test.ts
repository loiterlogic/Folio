import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ALL_WORDS_FILTER,
  REVIEW_INTERVALS,
  addDays,
  applyDailyTargetToBook,
  buildListMarkdown,
  buildMergedAllWords,
  buildWordListLookup,
  completeStudyList,
  computeLearnedAverageFamiliarity,
  countActiveAllWordsFilters,
  createEmptyBookProgress,
  createInitialStoreData,
  filterAndSortAllBookWords,
  getDueReviewLists,
  getFamiliarityColors,
  getStudyHeatmapDays,
  normalizeFamiliarityRange,
  parseMeaningSegments,
  partitionAndSortListWords,
  updateWordFamiliarity,
  validateBackupData,
} from './studyEngine';
import type { WordItem } from '../types/vocab';
import { WORDBOOK_WORD_MAPS, WORDBOOK_WORDS } from '../data/wordbooks';

test('unchanged familiarity at either limit leaves progress untouched', () => {
  const fresh = createEmptyBookProgress('high');
  assert.equal(updateWordFamiliarity(fresh, 'high-1', -1), fresh);
  const mastered = updateWordFamiliarity(fresh, 'high-1', 20);
  assert.notEqual(mastered, fresh);
  assert.equal(updateWordFamiliarity(mastered, 'high-1', 21), mastered);
  assert.equal(updateWordFamiliarity(mastered, 'high-1', 19).familiarity['high-1'], 19);
});

const makeWords = (prefix: string, words: string[]): WordItem[] =>
  words.map((w, i) => ({
    id: `${prefix}-${i + 1}`,
    word: w,
    meaning: `v. meaning of ${w}`,
  }));

test('buildMergedAllWords merges three books and deduplicates case-insensitively', () => {
  const high = makeWords('high', ['abandon', 'Abstract', 'boost']);
  const mid = makeWords('mid', ['abstract', 'curb', 'BOOST']);
  const low = makeWords('low', ['ephemeral', 'Abandon']);

  const merged = buildMergedAllWords(high, mid, low);
  assert.deepEqual(
    merged.map((w) => w.word),
    ['abandon', 'Abstract', 'boost', 'curb', 'ephemeral'],
  );
  assert.deepEqual(
    merged.map((w) => w.id),
    ['all-1', 'all-2', 'all-3', 'all-4', 'all-5'],
  );
});

test('applyDailyTargetToBook slices words sequentially and preserves completed lists on mid-way plan update', () => {
  const words = makeWords(
    'high',
    Array.from({ length: 10 }, (_, i) => `word${i + 1}`),
  );
  let progress = createEmptyBookProgress('high');
  progress = applyDailyTargetToBook(progress, words, 3);

  assert.equal(progress.dailyTarget, 3);
  assert.deepEqual(
    progress.lists.map((l) => [l.listNumber, l.wordIds.length]),
    [
      [1, 3],
      [2, 3],
      [3, 3],
      [4, 1],
    ],
  );

  // Complete List 1 (3 words)
  const completed = completeStudyList(progress, progress.lists[0].id, '2026-12-01');
  progress = completed.nextProgress;
  const completedList1Snapshot = { ...progress.lists[0] };

  // Change daily target mid-way from 3 to 5 -> List 1 must remain 3 words untouched; remaining 7 words become 5 + 2
  progress = applyDailyTargetToBook(progress, words, 5);
  assert.equal(progress.dailyTarget, 5);
  assert.equal(progress.lists.length, 3);
  assert.deepEqual(progress.lists[0], completedList1Snapshot);
  assert.deepEqual(progress.lists[1].wordIds, ['high-4', 'high-5', 'high-6', 'high-7', 'high-8']);
  assert.equal(progress.lists[1].listNumber, 2);
  assert.deepEqual(progress.lists[2].wordIds, ['high-9', 'high-10']);
  assert.equal(progress.lists[2].listNumber, 3);
});

test('Ebbinghaus review schedule applies [1, 2, 4, 7, 15, 30] with auto-delay on missed days', () => {
  assert.deepEqual([...REVIEW_INTERVALS], [1, 2, 4, 7, 15, 30]);
  const words = makeWords('high', ['a', 'b', 'c', 'd']);
  let progress = applyDailyTargetToBook(createEmptyBookProgress('high'), words, 4);
  const listId = progress.lists[0].id;

  // Initial learn on 2026-12-01
  const r0 = completeStudyList(progress, listId, '2026-12-01');
  progress = r0.nextProgress;
  assert.equal(r0.mode, 'learned');
  assert.equal(progress.lists[0].status, 'learned');
  assert.equal(progress.lists[0].reviewStage, 0);
  assert.equal(progress.lists[0].nextReviewDate, '2026-12-02');
  assert.deepEqual(progress.dailyLogs['2026-12-01'], { learned: 4, reviewed: 0 });

  // Not due on 2026-12-01
  assert.equal(getDueReviewLists(progress, '2026-12-01').length, 0);
  // Due on 2026-12-02 and still only 1 task even if missed until 2026-12-06
  assert.equal(getDueReviewLists(progress, '2026-12-02').length, 1);
  assert.equal(getDueReviewLists(progress, '2026-12-06').length, 1);

  // User misses 4 days and finally reviews on 2026-12-06 -> next review is 2026-12-06 + 2 days = 2026-12-08
  const r1 = completeStudyList(progress, listId, '2026-12-06');
  progress = r1.nextProgress;
  assert.equal(r1.mode, 'reviewed');
  assert.equal(progress.lists[0].reviewStage, 1);
  assert.equal(progress.lists[0].nextReviewDate, '2026-12-08');
  assert.deepEqual(progress.dailyLogs['2026-12-06'], { learned: 0, reviewed: 4 });

  // Advance remaining stages: +4, +7, +15, +30, then complete (null)
  let currentDate = '2026-12-08';
  const expectedNextIntervals = [4, 7, 15, 30, null];
  for (let i = 0; i < expectedNextIntervals.length; i += 1) {
    const res = completeStudyList(progress, listId, currentDate);
    progress = res.nextProgress;
    const expectedInterval = expectedNextIntervals[i];
    if (expectedInterval === null) {
      assert.equal(progress.lists[0].nextReviewDate, null);
      assert.equal(progress.lists[0].reviewStage, 6);
    } else {
      const expectedDate = addDays(currentDate, expectedInterval);
      assert.equal(progress.lists[0].nextReviewDate, expectedDate);
      currentDate = expectedDate;
    }
  }
});

test('early, duplicate, and exhausted check-ins never change progress or daily totals', () => {
  const words = makeWords('high', ['a', 'b']);
  const fresh = applyDailyTargetToBook(createEmptyBookProgress('high'), words, 2);
  const listId = fresh.lists[0].id;
  const learned = completeStudyList(fresh, listId, '2026-12-01').nextProgress;

  const assertBlocked = (progress: typeof fresh, date: string, id = listId) => {
    const result = completeStudyList(progress, id, date);
    assert.equal(result.nextProgress, progress);
    assert.equal(result.mode, null);
    assert.equal(result.wordCount, 0);
    assert.deepEqual(getDueReviewLists(progress, date), []);
  };

  assertBlocked(fresh, '2026-12-01', 'missing-list');
  assertBlocked(learned, '2026-12-01');
  const firstReview = completeStudyList(learned, listId, '2026-12-02');
  assert.equal(firstReview.mode, 'reviewed');
  assert.equal(firstReview.nextProgress.lists[0].nextReviewDate, '2026-12-04');
  assert.deepEqual(firstReview.nextProgress.dailyLogs['2026-12-02'], { learned: 0, reviewed: 2 });
  assertBlocked(firstReview.nextProgress, '2026-12-02');
  assertBlocked(firstReview.nextProgress, '2026-12-03');

  let progress = firstReview.nextProgress;
  for (let stage = 1; stage < REVIEW_INTERVALS.length; stage += 1) {
    const date = progress.lists[0].nextReviewDate!;
    progress = completeStudyList(progress, listId, date).nextProgress;
  }
  assert.equal(progress.lists[0].reviewStage, REVIEW_INTERVALS.length);
  assertBlocked(progress, '2027-12-31');
});

test('partitionAndSortListWords always pins mastered words (score 20) to bottom in all sort modes', () => {
  const words = makeWords('high', ['alpha', 'beta', 'gamma', 'delta']);
  const familiarity: Record<string, number> = {
    'high-1': 5,
    'high-2': 20, // mastered
    'high-3': 1,
    'high-4': 12,
  };

  const def = partitionAndSortListWords(words, familiarity, 'default', 1);
  assert.deepEqual(def.activeWords.map((w) => w.word), ['alpha', 'gamma', 'delta']);
  assert.deepEqual(def.masteredWords.map((w) => w.word), ['beta']);

  const asc = partitionAndSortListWords(words, familiarity, 'familiarityAsc', 1);
  assert.deepEqual(asc.activeWords.map((w) => w.word), ['gamma', 'alpha', 'delta']);
  assert.deepEqual(asc.masteredWords.map((w) => w.word), ['beta']);

  const shuf = partitionAndSortListWords(words, familiarity, 'shuffle', 42);
  assert.equal(shuf.activeWords.length, 3);
  assert.deepEqual(shuf.masteredWords.map((w) => w.word), ['beta']);
});

test('computeLearnedAverageFamiliarity only averages words inside learned Lists to 1 decimal', () => {
  const words = makeWords('high', ['a', 'b', 'c', 'd']);
  let progress = applyDailyTargetToBook(createEmptyBookProgress('high'), words, 2);

  // Set familiarity on unlearned words -> average must stay 0
  progress = updateWordFamiliarity(progress, 'high-3', 18);
  assert.equal(computeLearnedAverageFamiliarity(progress), 0);

  // Complete List 1 (high-1, high-2) with scores 3 and 8 -> avg = 5.5
  progress = updateWordFamiliarity(progress, 'high-1', 3);
  progress = updateWordFamiliarity(progress, 'high-2', 8);
  progress = completeStudyList(progress, progress.lists[0].id, '2026-12-01').nextProgress;
  assert.equal(computeLearnedAverageFamiliarity(progress), 5.5);
});

test('buildListMarkdown generates exact filename and minimalist format', () => {
  const words: WordItem[] = [
    { id: '1', word: 'abandon', meaning: 'v. 放弃，抛弃；n. 放任' },
    { id: '2', word: 'ability', meaning: 'n. 能力，才能' },
  ];
  const md = buildListMarkdown('高频核心词书', 1, words);
  assert.equal(md.filename, '高频核心词书_List1.md');
  assert.equal(
    md.content,
    '# 高频核心词书 - List 1\n\nabandon - v. 放弃，抛弃；n. 放任\nability - n. 能力，才能\n',
  );
});

test('getFamiliarityColors switches to white text on darker green steps', () => {
  assert.equal(getFamiliarityColors(0).bg, '#ECEEEB');
  assert.notEqual(getFamiliarityColors(0).text, '#FFFFFF');
  assert.equal(getFamiliarityColors(20).text, '#FFFFFF');
  assert.equal(getFamiliarityColors(15).text, '#FFFFFF');
});

test('validateBackupData accepts valid store and rejects invalid objects', () => {
  const valid = createInitialStoreData();
  assert.ok(validateBackupData(valid));
  assert.equal(validateBackupData(null), null);
  assert.equal(validateBackupData({ version: 1, activeBookId: 'high', books: valid.books }), null);
  assert.equal(validateBackupData({ version: 2, activeBookId: 'unknown', books: {} }), null);
});

test('real Dictionary wordbooks load all 4 tiers with exact counts and 100% POS-tagged meanings', () => {
  assert.equal(WORDBOOK_WORDS.high.length, 1500);
  assert.equal(WORDBOOK_WORDS.mid.length, 1500);
  assert.equal(WORDBOOK_WORDS.low.length, 2530);
  assert.equal(WORDBOOK_WORDS.all.length, 5530);

  assert.equal(WORDBOOK_WORDS.high[0].word, 'issue');
  assert.equal(
    WORDBOOK_WORDS.high[0].meaning,
    'n. 问题，流出，期号，发行物；v. 发行，发布，发给，放出，排出',
  );
  assert.equal(WORDBOOK_WORDS.mid[0].word, 'fibre');
  assert.equal(WORDBOOK_WORDS.low[0].word, 'enter');
  assert.equal(WORDBOOK_WORDS.all[0].word, 'the');

  const marchCap = WORDBOOK_WORDS.all.find((w) => w.word === 'March');
  const mayCap = WORDBOOK_WORDS.all.find((w) => w.word === 'May');
  assert.equal(marchCap?.meaning, 'n. 三月');
  assert.equal(mayCap?.meaning, 'n. 五月');

  for (const bookId of ['high', 'mid', 'low', 'all'] as const) {
    const words = WORDBOOK_WORDS[bookId];
    assert.equal(WORDBOOK_WORD_MAPS[bookId].size, words.length);
    for (const w of words) {
      assert.ok(w.id.startsWith(`${bookId}-`));
      assert.ok(w.word.length > 0);
      assert.ok(w.meaning.length > 0);
      const segments = parseMeaningSegments(w.meaning);
      assert.ok(segments.length > 0, `Empty segments for ${w.word}`);
      for (const seg of segments) {
        assert.ok(seg.pos !== null, `Missing POS tag in ${bookId}:${w.word} -> ${w.meaning}`);
        assert.ok(seg.text.length > 0, `Empty meaning text in ${bookId}:${w.word} -> ${w.meaning}`);
      }
    }
  }
});

test('normalizeFamiliarityRange clamps bounds and swaps inverted ranges', () => {
  assert.deepEqual(normalizeFamiliarityRange(-5, 30), { min: 0, max: 20 });
  assert.deepEqual(normalizeFamiliarityRange(12, 4), { min: 4, max: 12 });
  assert.deepEqual(normalizeFamiliarityRange(0, 5), { min: 0, max: 5 });
});

test('filterAndSortAllBookWords filters by list scope, custom lists, familiarity range, and sorts across 3 axes', () => {
  const words = makeWords('high', ['zebra', 'apple', 'mango', 'banana', 'cherry', 'delta']);
  let progress = applyDailyTargetToBook(createEmptyBookProgress('high'), words, 2);
  // L1: zebra, apple | L2: mango, banana | L3: cherry, delta
  progress = completeStudyList(progress, progress.lists[0].id, '2026-12-01').nextProgress;
  progress = updateWordFamiliarity(progress, 'high-1', 20); // zebra (L1, learned, 20)
  progress = updateWordFamiliarity(progress, 'high-2', 3); // apple (L1, learned, 3)
  progress = updateWordFamiliarity(progress, 'high-3', 5); // mango (L2, unlearned, 5)
  progress = updateWordFamiliarity(progress, 'high-4', 12); // banana (L2, unlearned, 12)
  progress = updateWordFamiliarity(progress, 'high-5', 0); // cherry (L3, unlearned, 0)
  progress = updateWordFamiliarity(progress, 'high-6', 8); // delta (L3, unlearned, 8)

  const lookup = buildWordListLookup(progress.lists);
  assert.deepEqual(lookup.get('high-1'), { listNumber: 1, status: 'learned' });
  assert.deepEqual(lookup.get('high-5'), { listNumber: 3, status: 'unlearned' });

  // Learned only
  const learnedOnly = filterAndSortAllBookWords(words, progress, {
    ...DEFAULT_ALL_WORDS_FILTER,
    listScope: 'learned',
  });
  assert.deepEqual(
    learnedOnly.map((x) => x.word.word),
    ['zebra', 'apple'],
  );

  // Custom multi-select L1 & L3 + familiarity 0..5 (weak words)
  const customWeak = filterAndSortAllBookWords(words, progress, {
    ...DEFAULT_ALL_WORDS_FILTER,
    listScope: 'custom',
    selectedListNumbers: [1, 3],
    minFamiliarity: 0,
    maxFamiliarity: 5,
  });
  assert.deepEqual(
    customWeak.map((x) => x.word.word),
    ['apple', 'cherry'],
  );
  assert.equal(
    countActiveAllWordsFilters({
      ...DEFAULT_ALL_WORDS_FILTER,
      listScope: 'custom',
      selectedListNumbers: [1, 3],
      minFamiliarity: 0,
      maxFamiliarity: 5,
    }),
    2,
  );

  // Sort by familiarity asc (20 stays in exact sorted position, not sunk separately)
  const byFamDesc = filterAndSortAllBookWords(words, progress, {
    ...DEFAULT_ALL_WORDS_FILTER,
    sortBy: 'familiarity',
    sortOrder: 'desc',
  });
  assert.deepEqual(
    byFamDesc.map((x) => [x.word.word, x.familiarity]),
    [
      ['zebra', 20],
      ['banana', 12],
      ['delta', 8],
      ['mango', 5],
      ['apple', 3],
      ['cherry', 0],
    ],
  );

  // Sort alphabetically A -> Z
  const byAlphaAsc = filterAndSortAllBookWords(words, progress, {
    ...DEFAULT_ALL_WORDS_FILTER,
    sortBy: 'alphabetical',
    sortOrder: 'asc',
  });
  assert.deepEqual(
    byAlphaAsc.map((x) => x.word.word),
    ['apple', 'banana', 'cherry', 'delta', 'mango', 'zebra'],
  );

  // Sort by listNumber desc
  const byListDesc = filterAndSortAllBookWords(words, progress, {
    ...DEFAULT_ALL_WORDS_FILTER,
    sortBy: 'listNumber',
    sortOrder: 'desc',
  });
  assert.deepEqual(
    byListDesc.map((x) => x.listNumber),
    [3, 3, 2, 2, 1, 1],
  );

  // Unplanned book (no Lists) still supports browsing all words & familiarity filtering
  const unplanned = updateWordFamiliarity(createEmptyBookProgress('mid'), 'high-2', 4);
  const unplannedRes = filterAndSortAllBookWords(words, unplanned, {
    ...DEFAULT_ALL_WORDS_FILTER,
    minFamiliarity: 1,
    maxFamiliarity: 5,
  });
  assert.deepEqual(
    unplannedRes.map((x) => [x.word.word, x.listNumber]),
    [['apple', null]],
  );
});

test('searchWordsAcrossBooks ranks exact/prefix/meaning matches across books and respects scope', async () => {
  const { searchWordsAcrossBooks } = await import('./studyEngine');
  const store = createInitialStoreData();
  store.books.high = applyDailyTargetToBook(store.books.high, WORDBOOK_WORDS.high, 20);
  store.books.high = updateWordFamiliarity(store.books.high, WORDBOOK_WORDS.high[0].id, 7);

  const shortNames = { high: '高频', mid: '中频', low: '低频', all: '总词书' };
  const exactRes = searchWordsAcrossBooks(
    'issue',
    'all',
    'high',
    WORDBOOK_WORDS,
    store.books,
    shortNames,
    20,
  );
  assert.ok(exactRes.length >= 1);
  assert.equal(exactRes[0].word.word, 'issue');
  assert.equal(exactRes[0].bookId, 'high');
  assert.equal(exactRes[0].listNumber, 1);
  assert.equal(exactRes[0].familiarity, 7);

  // Chinese meaning search in active book only
  const zhRes = searchWordsAcrossBooks(
    '发行物',
    'active',
    'high',
    WORDBOOK_WORDS,
    store.books,
    shortNames,
    20,
  );
  assert.ok(zhRes.length >= 1);
  assert.ok(zhRes.every((r) => r.bookId === 'high'));
  assert.ok(zhRes.some((r) => r.word.word === 'issue'));

  // Grouped search deduplicates 'issue' across 'high' and 'all' into 1 word entry with 2 book entries
  const { groupSearchResultsByWord } = await import('./studyEngine');
  const grouped = groupSearchResultsByWord(exactRes, 'high');
  const issueGroups = grouped.filter((g) => g.word.toLowerCase() === 'issue');
  assert.equal(issueGroups.length, 1);
  assert.equal(issueGroups[0].entries[0].bookId, 'high');
  assert.ok(issueGroups[0].entries.length >= 2);
});

test('buildQuizQuestions generates 4 unique choice options and spelling checks case-insensitively', async () => {
  const { buildQuizQuestions, buildSpellingHint, checkSpellingAnswer } = await import(
    './studyEngine'
  );
  const targets = WORDBOOK_WORDS.high.slice(0, 12);
  const choiceQs = buildQuizQuestions(targets, WORDBOOK_WORDS.high, 'choice', 8, 42);
  assert.equal(choiceQs.length, 8);
  for (const q of choiceQs) {
    assert.equal(q.options.length, 4);
    assert.equal(q.options.filter((o) => o.isCorrect).length, 1);
    const uniqueMeanings = new Set(q.options.map((o) => o.meaning));
    assert.equal(uniqueMeanings.size, 4);
  }

  const spellingQs = buildQuizQuestions(targets, WORDBOOK_WORDS.high, 'spelling', 5, 9);
  assert.equal(spellingQs.length, 5);
  assert.equal(spellingQs[0].options.length, 0);

  assert.equal(checkSpellingAnswer('  AbAnDoN ', 'abandon'), true);
  assert.equal(checkSpellingAnswer('abandn', 'abandon'), false);
  assert.equal(checkSpellingAnswer('', 'abandon'), false);
  assert.equal(buildSpellingHint('abandon'), 'a_____n');
});

test('calendar month grid, day detail, and 7-day forecast track scheduled and overdue lists', async () => {
  const { buildCalendarMonthGrid, getCalendarDayDetail, getUpcomingReviewForecast } = await import(
    './studyEngine'
  );
  const words = makeWords('high', ['a', 'b', 'c', 'd', 'e', 'f']);
  let progress = applyDailyTargetToBook(createEmptyBookProgress('high'), words, 2);
  // Learn List 1 on 2026-12-01 -> nextReviewDate = 2026-12-02
  progress = completeStudyList(progress, progress.lists[0].id, '2026-12-01').nextProgress;
  // Learn List 2 on 2026-12-03 -> nextReviewDate = 2026-12-04
  progress = completeStudyList(progress, progress.lists[1].id, '2026-12-03').nextProgress;

  // On today = 2026-12-03, List 1 (due 12-02) is overdue -> attributed to 2026-12-03
  const grid = buildCalendarMonthGrid(2026, 11, progress, '2026-12-03');
  assert.equal(grid.length, 42);
  const cellDec03 = grid.find((c) => c.date === '2026-12-03');
  const cellDec04 = grid.find((c) => c.date === '2026-12-04');
  assert.ok(cellDec03 && cellDec04);
  assert.equal(cellDec03.scheduledCount, 1);
  assert.equal(cellDec03.overdueCount, 1);
  assert.equal(cellDec03.learnedCount, 2);
  assert.equal(cellDec04.scheduledCount, 1);

  const detailDec03 = getCalendarDayDetail('2026-12-03', progress, '2026-12-03');
  assert.equal(detailDec03.scheduledLists.length, 1);
  assert.equal(detailDec03.scheduledLists[0].isOverdue, true);
  assert.equal(detailDec03.scheduledLists[0].list.listNumber, 1);

  const forecast = getUpcomingReviewForecast(progress, 7, '2026-12-03');
  assert.equal(forecast.length, 7);
  assert.equal(forecast[0].listCount, 1);
  assert.equal(forecast[1].listCount, 1);
});

test('computeExamCountdown accurately projects finish date and recommended daily pace', async () => {
  const { computeExamCountdown } = await import('./studyEngine');
  const words = makeWords(
    'high',
    Array.from({ length: 100 }, (_, i) => `w${i + 1}`),
  );
  const progress = applyDailyTargetToBook(createEmptyBookProgress('high'), words, 10);

  // 15 days left, 100 words, 10/day -> 10 days to finish -> onTrack with 5 buffer days
  const onTrack = computeExamCountdown('2026-12-16', 100, progress, '2026-12-01');
  assert.ok(onTrack);
  assert.equal(onTrack.status, 'onTrack');
  assert.equal(onTrack.daysRemaining, 15);
  assert.equal(onTrack.estimatedFinishDate, '2026-12-11');
  assert.equal(onTrack.bufferDays, 5);
  assert.equal(onTrack.recommendedDailyTarget, 7);

  // 5 days left, 100 words, 10/day -> behind -> recommends 20/day
  const behind = computeExamCountdown('2026-12-06', 100, progress, '2026-12-01');
  assert.ok(behind);
  assert.equal(behind.status, 'behind');
  assert.equal(behind.recommendedDailyTarget, 20);
});

test('heatmap levels are fixed and count both new words and reviews', () => {
  const progress = createEmptyBookProgress('high');
  progress.dailyLogs = {
    '2026-12-02': { learned: 50, reviewed: 0 },
    '2026-12-03': { learned: 50, reviewed: 49 },
    '2026-12-04': { learned: 50, reviewed: 50 },
    '2026-12-05': { learned: 0, reviewed: 199 },
    '2026-12-06': { learned: 50, reviewed: 150 },
    '2026-12-07': { learned: 200, reviewed: 199 },
    '2026-12-08': { learned: 50, reviewed: 350 },
    '2026-12-09': { learned: 0, reviewed: 500 },
  };
  const days = getStudyHeatmapDays(progress, 9, '2026-12-09');
  assert.deepEqual(days.map(({ total, level }) => [total, level]), [
    [0, 0], [50, 1], [99, 1], [100, 2], [199, 2], [200, 3], [399, 3], [400, 4], [500, 4],
  ]);
  assert.deepEqual(getStudyHeatmapDays(progress, 1, '2026-12-02'), [days[1]]);
});

test('streak, familiarity distribution, heatmap, filtered export, A4 HTML, and single-book reset work cleanly', async () => {
  const {
    buildFilteredWordsMarkdown,
    buildPrintableA4Html,
    computeFamiliarityDistribution,
    computeStudyStreak,
    resetSingleBookProgress,
  } = await import('./studyEngine');

  const words = makeWords('high', ['a', 'b', 'c', 'd', 'e']);
  let store = createInitialStoreData();
  store.books.high = applyDailyTargetToBook(store.books.high, words, 2);
  store.books.mid = applyDailyTargetToBook(store.books.mid, makeWords('mid', ['x', 'y']), 2);
  store.books.high = updateWordFamiliarity(store.books.high, 'high-1', 2);
  store.books.high = updateWordFamiliarity(store.books.high, 'high-2', 8);
  store.books.high = updateWordFamiliarity(store.books.high, 'high-3', 15);
  store.books.high = updateWordFamiliarity(store.books.high, 'high-4', 20);
  store.books.high.dailyLogs = {
    '2026-11-30': { learned: 2, reviewed: 0 },
    '2026-12-01': { learned: 2, reviewed: 2 },
    '2026-12-02': { learned: 0, reviewed: 4 },
  };

  const streak = computeStudyStreak(store.books.high, '2026-12-02');
  assert.equal(streak.currentStreak, 3);
  assert.equal(streak.totalActiveDays, 3);

  const dist = computeFamiliarityDistribution(words, store.books.high.familiarity);
  assert.deepEqual(
    dist.map((b) => [b.id, b.count]),
    [
      ['weak', 2], // high-1 (2) and high-5 (0)
      ['learning', 1], // high-2 (8)
      ['familiar', 1], // high-3 (15)
      ['mastered', 1], // high-4 (20)
    ],
  );

  const heat = getStudyHeatmapDays(store.books.high, 91, '2026-12-02');
  assert.equal(heat.length, 91);
  assert.equal(heat[heat.length - 1].total, 4);
  assert.equal(heat[heat.length - 1].level, 1);

  const md = buildFilteredWordsMarkdown('高频核心词书', '薄弱 0–5', words.slice(0, 2), '2026-12-02');
  assert.ok(md.filename.endsWith('.md'));
  assert.ok(md.content.includes('a - v. meaning of a'));

  const html = buildPrintableA4Html('List 1', '高频核心词书', words.slice(0, 2), 'dictation', '2026-12-02');
  assert.ok(html.filename.endsWith('.html'));
  assert.ok(html.content.includes('class="blank"'));

  // Reset high book only; mid book stays intact
  store = resetSingleBookProgress(store, 'high');
  assert.equal(store.books.high.dailyTarget, null);
  assert.equal(store.books.high.lists.length, 0);
  assert.equal(store.books.mid.dailyTarget, 2);

  // Backup validation preserves valid preferences and defaults missing ones
  store.preferences = {
    accent: 'en-GB',
    speechRate: 1.08,
    theme: 'dark',
    fontSize: 'large',
    wordFont: 'sans',
    examDate: '2026-12-19',
  };
  const roundtrip = validateBackupData(JSON.parse(JSON.stringify(store)));
  assert.ok(roundtrip);
  assert.deepEqual(roundtrip.preferences, store.preferences);

  // Legacy backup missing wordFont safely defaults to 'serif'
  const legacyPayload = JSON.parse(JSON.stringify(store));
  delete legacyPayload.preferences.wordFont;
  const legacyRestored = validateBackupData(legacyPayload);
  assert.ok(legacyRestored);
  assert.equal(legacyRestored.preferences.wordFont, 'serif');
});

