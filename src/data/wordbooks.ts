import type { BookId, WordBookMeta, WordItem } from '../types/vocab';
import dictionaryData from './dictionaryData.json';

type RawTuple = [string, string];

interface RawDictionaryBundle {
  high: RawTuple[];
  mid: RawTuple[];
  low: RawTuple[];
  all: RawTuple[];
}

const rawBundle = dictionaryData as unknown as RawDictionaryBundle;

function mapBookTuples(bookId: BookId, tuples: RawTuple[]): WordItem[] {
  return tuples.map(([word, meaning], index) => ({
    id: `${bookId}-${index + 1}`,
    word,
    meaning,
  }));
}

export const WORDBOOK_META: Record<BookId, WordBookMeta> = {
  high: {
    id: 'high',
    name: '高频核心词书',
    shortName: '高频核心',
    description: '按 2005–2023 年考研真题词表频次排序，收录前 1500 个高频核心词',
  },
  mid: {
    id: 'mid',
    name: '中频词书',
    shortName: '中频词书',
    description: '按考研真题词频排序，收录第 1501–3000 个中频进阶词汇',
  },
  low: {
    id: 'low',
    name: '低频超纲词书',
    shortName: '低频超纲',
    description: '收录第 3001–5530 个低频与大纲进阶词汇，助力冲刺高分扫盲',
  },
  all: {
    id: 'all',
    name: '总词书',
    shortName: '总词书',
    description: '合并高频、中频与低频/超纲共 5530 个考研大纲词汇，按语料词频排序',
  },
};

export const HIGH_FREQ_WORDS: WordItem[] = mapBookTuples('high', rawBundle.high);
export const MID_FREQ_WORDS: WordItem[] = mapBookTuples('mid', rawBundle.mid);
export const LOW_FREQ_WORDS: WordItem[] = mapBookTuples('low', rawBundle.low);
export const ALL_MERGED_WORDS: WordItem[] = mapBookTuples('all', rawBundle.all);

export const WORDBOOK_WORDS: Record<BookId, WordItem[]> = {
  high: HIGH_FREQ_WORDS,
  mid: MID_FREQ_WORDS,
  low: LOW_FREQ_WORDS,
  all: ALL_MERGED_WORDS,
};

export const WORDBOOK_WORD_MAPS: Record<BookId, Map<string, WordItem>> = {
  high: new Map(HIGH_FREQ_WORDS.map((w) => [w.id, w])),
  mid: new Map(MID_FREQ_WORDS.map((w) => [w.id, w])),
  low: new Map(LOW_FREQ_WORDS.map((w) => [w.id, w])),
  all: new Map(ALL_MERGED_WORDS.map((w) => [w.id, w])),
};
