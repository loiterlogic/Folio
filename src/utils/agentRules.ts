import type {
  AgentBrief,
  AgentCoverageRow,
  AgentErrorTag,
  AgentGrade,
  AgentGradePayload,
  AgentGradeSentence,
  AgentLadderState,
  AgentLevelStep,
  AgentParseResult,
  AgentParsedWord,
  AgentPassage,
  AgentPassagePayload,
  AgentPassagePlan,
  AgentProfile,
  AgentRound,
  AgentRoundAssessment,
  AgentRoundPlan,
  AgentTrainingKind,
  AgentWordEntry,
} from '../types/agent';
import { AGENT_DIFFICULTY } from './agentDifficulty';

/* -------------------------------------------------------------------------- */
/* Level ladder (§4.3, §6.3, §6.5)                                            */
/* -------------------------------------------------------------------------- */

export interface AgentLevelSpec {
  id: AgentLevelStep;
  label: string;
  avgSentenceLength: [number, number];
  sentencesPer200: [number, number];
  density: [number, number];
  /** 该档一句话说明：达到这档意味着什么。 */
  promise: string;
}

export const AGENT_LEVEL_STEPS: readonly AgentLevelStep[] = [
  'L0',
  'L1',
  'L2',
  'L3',
  'L4',
  'L5',
] as const;

const LEVEL_LABELS = ['起步', '基础', '入门', '稳妥', '进阶', '满级'];

export const AGENT_LEVEL_SPECS = Object.fromEntries(AGENT_LEVEL_STEPS.map((id, index) => {
  const { avgSentenceLength, sentencesPer200, density, guidance } = AGENT_DIFFICULTY[id];
  return [id, { id, label: `${id} ${LEVEL_LABELS[index]}`, avgSentenceLength, sentencesPer200, density, promise: guidance }];
})) as Record<AgentLevelStep, AgentLevelSpec>;

/** Cold start: everyone begins at L0 and earns the ladder upward. */
export const AGENT_DEFAULT_LEVEL_INDEX = 0;

/** Maximum words drawn from the vocabulary pool by a single selection. */
export const AGENT_MAX_TARGETS_PER_PASSAGE = AGENT_DIFFICULTY.L5.maxTargets;

/**
 * Minimum share of the target list that must actually appear in a passage.
 *
 * Requiring every single word made the English read like a word-list exercise:
 * the model would staple in an awkward clause just to place one lemma. Natural
 * prose is the point of the exercise, so 70% is the floor and the rest is
 * reported honestly instead of being "repaired" into unnatural sentences.
 */
export const AGENT_MIN_COVERAGE_RATIO = 0.7;

/**
 * A round is allowed to span several passages; past this many the round stops
 * being "one sitting" and the learner should simply pick a smaller List.
 */
export const AGENT_MAX_PASSAGES_PER_ROUND = 8;

/** Splits a target list into per-passage chunks, preserving global-ID order. */
export function chunkTargets<T>(items: T[], perPassage = AGENT_MAX_TARGETS_PER_PASSAGE): T[][] {
  const size = Math.max(1, Math.round(perPassage));
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

export const AGENT_TOPICS = [
  '教育公平与升学竞争',
  '科技创新与就业替代',
  '人口老龄化与社会保障',
  '环境治理与能源转型',
  '学术诚信与论文发表',
  '城乡差距与资源分配',
  '消费主义与文化认同',
  '公共卫生与健康观念',
  '人工智能的伦理边界',
  '劳动权益与工作方式',
  '青年心理压力与幸福感',
] as const;

export const AGENT_SENTENCE_PATTERNS = [
  '定语从句',
  '状语从句',
  '非谓语',
  '名词化与抽象主语',
  '比较结构',
  '插入语与破折号',
  '被动语态',
  '倒装或强调',
] as const;

export const AGENT_ERROR_TAGS: readonly AgentErrorTag[] = ['V', 'C', 'S', 'N', 'O', 'R', 'T', 'M', 'E'] as const;

export const AGENT_TAG_LABELS: Record<AgentErrorTag, string> = {
  V: '词义/义项错',
  C: '搭配/介词错',
  S: '从句归属错',
  N: '非谓语逻辑主语错',
  O: '语序/倒装未还原',
  R: '指代找错对象',
  T: '时态/语态/语气错',
  M: '漏译/增译/改写',
  E: '中文表达问题',
};

export function getLevelSpec(index: number): AgentLevelSpec {
  const safe = clampIndex(index);
  return AGENT_LEVEL_SPECS[AGENT_LEVEL_STEPS[safe]];
}

function clampIndex(index: number): number {
  if (!Number.isFinite(index)) return AGENT_DEFAULT_LEVEL_INDEX;
  return Math.min(AGENT_LEVEL_STEPS.length - 1, Math.max(0, Math.round(index)));
}

/* -------------------------------------------------------------------------- */
/* Word table parsing (§2.2, §2.3)                                            */
/* -------------------------------------------------------------------------- */

const POS_PATTERN =
  /^(?:n|v|vt|vi|adj|adv|prep|conj|pron|num|art|int|aux|abbr|phr)\.(?:\s*[/&]\s*(?:n|v|vt|vi|adj|adv|prep|conj|pron|num|art|int|aux|abbr)\.)*$/i;

const NOISE_PATTERN =
  /^(?:list\s*\d+|unit\s*\d+|word\s*list|第?\s*\d+\s*(?:list|单元|组)|序号|单词|词性|释义|页码|page\s*\d+|炭炭背单词)/i;

/** Splits "1. abandon v. 放弃；抛弃" style rows into word / pos / meaning. */
export function parseWordTable(raw: string): AgentParseResult {
  const warnings: string[] = [];
  const skipped: string[] = [];
  const words: AgentParsedWord[] = [];
  const seen = new Set<string>();

  const lines = (typeof raw === 'string' ? raw : '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    if (NOISE_PATTERN.test(line)) continue;

    // Drop a leading index such as "12." "12、" "(12)" "12 ".
    const withoutIndex = line
      .replace(/^[（(]?\d{1,4}[)）.、:：\s]+/, '')
      .replace(/\s*[|｜]\s*/g, ' ')
      .trim();

    if (!withoutIndex) {
      skipped.push(line);
      continue;
    }

    const tokens = withoutIndex.split(/\s+/);
    const head = tokens[0] ?? '';
    const word = head.replace(/[^A-Za-z'-]/g, '');

    if (!word || word.length < 2 || !/^[A-Za-z][A-Za-z'-]*$/.test(word)) {
      skipped.push(line);
      continue;
    }

    let pos = '';
    let restStart = 1;
    // 词性 may be glued to the word ("abandonv.") or a separate token.
    const glued = head.match(/([A-Za-z][A-Za-z'-]*)([a-z]{1,4}\.)$/);
    if (glued && POS_PATTERN.test(glued[2])) {
      pos = glued[2].toLowerCase();
    } else if (tokens[1] && POS_PATTERN.test(tokens[1])) {
      pos = tokens[1].toLowerCase();
      restStart = 2;
    }

    const meaning = tokens.slice(restStart).join(' ').trim();
    if (!meaning) {
      skipped.push(line);
      continue;
    }

    const key = word.toLowerCase();
    if (seen.has(key)) {
      warnings.push(`重复词条已合并：${word}`);
      continue;
    }
    seen.add(key);
    words.push({ word, pos, meaning });
  }

  if (words.length === 0) {
    warnings.push('没有解析出任何词条，请检查是否为「单词 词性 释义」格式。');
  }
  if (skipped.length > 0) {
    warnings.push(`有 ${skipped.length} 行未能识别，已跳过（不影响已识别的 ${words.length} 词）。`);
  }

  return { words, warnings, skipped };
}

export function createEmptyAgentProfile(): AgentProfile {
  return {
    version: 1,
    levelIndex: AGENT_DEFAULT_LEVEL_INDEX,
    words: [],
    passages: [],
    grades: [],
    rounds: [],
    lastTopic: null,
    nextWordId: 1,
    roundPlan: null,
  };
}

function formatAgentId(prefix: string, n: number, width = 4): string {
  return `${prefix}${String(n).padStart(width, '0')}`;
}

/**
 * Merges parsed words into the profile with global IDs (W0001…), keeping
 * existing entries (and their status/history) untouched (§2.4).
 */
export function mergeAgentWords(
  profile: AgentProfile,
  parsed: AgentParsedWord[],
): { profile: AgentProfile; added: number; existing: number } {
  const known = new Map(profile.words.map((entry) => [entry.word.toLowerCase(), entry]));
  const nextWords = [...profile.words];
  let nextId = Math.max(1, profile.nextWordId);
  let added = 0;
  let existing = 0;

  for (const item of parsed) {
    const key = item.word.toLowerCase();
    if (known.has(key)) {
      existing += 1;
      continue;
    }
    const entry: AgentWordEntry = {
      id: formatAgentId('W', nextId),
      word: item.word,
      pos: item.pos,
      meaning: item.meaning,
      status: 'new',
      firstPassageId: null,
      wrongCount: 0,
    };
    nextId += 1;
    known.set(key, entry);
    nextWords.push(entry);
    added += 1;
  }

  return {
    profile: { ...profile, words: nextWords, nextWordId: nextId },
    added,
    existing,
  };
}

/** Words that still need to appear in a passage, in global-ID order. */
export function selectUntestedWords(
  profile: AgentProfile,
  limit = AGENT_MAX_TARGETS_PER_PASSAGE,
): AgentWordEntry[] {
  return profile.words
    .filter((word) => word.status === 'new')
    .slice(0, Math.max(1, limit));
}

/**
 * Words for the next practice round: untested words first, then the weakest
 * tested words so a finished list can still be recycled (§4.1, §7).
 */
export function selectPracticeWords(
  profile: AgentProfile,
  limit = AGENT_MAX_TARGETS_PER_PASSAGE,
): AgentWordEntry[] {
  const untested = profile.words.filter((word) => word.status === 'new');
  if (untested.length > 0) return untested.slice(0, Math.max(1, limit));

  return [...profile.words]
    .filter((word) => word.status === 'weak' || word.wrongCount > 0)
    .sort((a, b) => b.wrongCount - a.wrongCount)
    .slice(0, Math.max(1, limit));
}

/** Words that have not been graded yet (still `new` or waiting in a passage). */
export function countUntestedWords(profile: AgentProfile): number {
  return profile.words.filter((word) => word.status === 'new' || word.status === 'drafted').length;
}

/* -------------------------------------------------------------------------- */
/* Passage planning (§4.1: length follows density, not gut feeling)            */
/* -------------------------------------------------------------------------- */

function getRoundChunks<T>(items: T[], maxTargets: number): T[][] {
  const accepted = items.slice(0, maxTargets * AGENT_MAX_PASSAGES_PER_ROUND);
  const count = Math.ceil(accepted.length / maxTargets);
  return Array.from({ length: count }, (_, i) => accepted.slice(
    Math.floor((i * accepted.length) / count),
    Math.floor(((i + 1) * accepted.length) / count),
  ));
}

export function planPassages(wordCount: number, levelIndex = AGENT_DEFAULT_LEVEL_INDEX): AgentPassagePlan {
  const level = getLevelSpec(levelIndex).id;
  const { maxTargets, density } = AGENT_DIFFICULTY[level];
  const total = Math.max(1, Math.round(wordCount));
  const ceiling = maxTargets * AGENT_MAX_PASSAGES_PER_ROUND;
  const accepted = Math.min(total, ceiling);
  const passages = Math.ceil(accepted / maxTargets);
  const targetPerPassage = Math.ceil(accepted / passages);
  const { minWords, maxWords } = planPassageChunk(targetPerPassage, levelIndex);
  return {
    passages, minWords, maxWords, targetPerPassage,
    wordsPerPassage: Math.round((minWords + maxWords) / 2),
    densityPct: (density[0] + density[1]) / 2,
    capApplied: total > maxTargets,
    note: total > ceiling
      ? `${level} 每篇最多 ${maxTargets} 个目标词；本轮先练 ${accepted} 个（${passages} 篇），其余未练词可留到后续。`
      : passages > 1 ? `按 ${level} 难度拆为 ${passages} 篇，每篇约 ${targetPerPassage} 个目标词。` : null,
  };
}

/** Size a chunk for its actual training tier; small word lists still get enough sentences. */
export function planPassageChunk(
  targetCount: number,
  levelIndex = AGENT_DEFAULT_LEVEL_INDEX,
): { minWords: number; maxWords: number } {
  const { avgSentenceLength, density } = AGENT_DIFFICULTY[getLevelSpec(levelIndex).id];
  const count = Math.max(1, Math.round(targetCount));
  const typical = Math.round((count * 0.85 * 200) / (density[0] + density[1]));
  const minWords = Math.max(6 * avgSentenceLength[0], Math.round(typical * 0.9));
  return { minWords, maxWords: Math.max(7 * avgSentenceLength[1], Math.round(typical * 1.1)) };
}

/** Match the subject to the actual passage level, including a next-level challenge. */
export function suggestNextTopic(profile: AgentProfile, level = getLevelSpec(profile.levelIndex).id): string {
  const early = ['学校里的图书交换', '社区的共享花园', '通勤与交通选择', '校园食物如何减少浪费', '日常运动与健康'];
  const intermediate = ['图书馆与公共服务', '远程办公的利弊', '研究习惯与学习效果', '城市绿地与社区生活'];
  const options = level === 'L0' || level === 'L1' ? early : level === 'L2' || level === 'L3' ? intermediate : AGENT_TOPICS;
  const candidates = options.filter((topic) => topic !== profile.lastTopic);
  return candidates[profile.passages.length % candidates.length];
}

/* -------------------------------------------------------------------------- */
/* Brief: what the next passage must look like (§4.3 + §6.6 feedback loop)     */
/* -------------------------------------------------------------------------- */

/** Use recent error counts only for structures that fit the actual passage tier. */
export function buildBrief(profile: AgentProfile, levelIndex = profile.levelIndex): AgentBrief {
  const spec = getLevelSpec(levelIndex);
  const policy = AGENT_DIFFICULTY[spec.id];
  const recent = new Set(profile.passages.slice(-2).flatMap((passage) => passage.sentencePatterns));
  const patternQuota = policy.patterns.filter((pattern) => !recent.has(pattern)).slice(0, 2);
  const recentTags = profile.grades.filter((grade) => grade.aligned !== false).slice(-3);
  const tagFocus = AGENT_ERROR_TAGS.map((tag) => ({
    tag, count: recentTags.reduce((sum, grade) => sum + (grade.tagCounts?.[tag] ?? 0), 0),
  })).filter(({ tag, count }) => count > 0 && policy.tags.includes(tag))
    .sort((a, b) => b.count - a.count).slice(0, 2).map(({ tag }) => tag);

  const weak = profile.words.filter((word) => word.status === 'weak')
    .sort((a, b) => b.wrongCount - a.wrongCount).slice(0, 8).map((word) => word.word);

  return {
    level: spec.id,
    avgSentenceLength: spec.avgSentenceLength,
    sentencesPer200: spec.sentencesPer200,
    density: spec.density,
    patternQuota,
    tagFocus,
    focusWords: weak,
  };
}

/** Deterministic, human-readable brief block appended to the passage prompt. */
export function describeBrief(brief: AgentBrief): string {
  const lines = [
    `档位 ${brief.level}：平均句长 ${brief.avgSentenceLength[0]}–${brief.avgSentenceLength[1]} 词；每 200 词 ${brief.sentencesPer200[0]}–${brief.sentencesPer200[1]} 句；目标词密度 ${brief.density[0]}–${brief.density[1]}%。`,
  ];
  if (brief.patternQuota.length > 0) {
    lines.push(`可选本档句式：${brief.patternQuota.join('、')}。`);
  }
  if (brief.tagFocus.length > 0) {
    lines.push(
      `近期错因（仅在本档范围内练习）：${brief.tagFocus
        .map((tag) => `${tag} ${AGENT_TAG_LABELS[tag]}`)
        .join('、')}。`,
    );
  }
  return lines.join('\n');
}

/* -------------------------------------------------------------------------- */
/* Round plan: one batch of words across several passages                      */
/* -------------------------------------------------------------------------- */

/** A round snapshots its tier; a challenge is explicitly requested and has one passage. */
export function startRoundPlan(
  profile: AgentProfile,
  targets: AgentWordEntry[],
  createdAt: string,
  kind: AgentTrainingKind = 'practice',
): AgentRoundPlan {
  const currentIndex = clampIndex(profile.levelIndex);
  if (kind === 'challenge' && (profile.roundPlan || currentIndex === AGENT_LEVEL_STEPS.length - 1 || getLadder(profile).points < AGENT_PROMOTION_POINTS)) {
    throw new Error('请先完成当前训练或解锁晋级挑战。');
  }
  const index = currentIndex + (kind === 'challenge' ? 1 : 0);
  const level = getLevelSpec(index).id;
  const { maxTargets } = AGENT_DIFFICULTY[level];
  const ids = [...new Set(targets.map((word) => word.id))];
  const chunkIds = kind === 'challenge' ? [ids.slice(0, maxTargets)] : getRoundChunks(ids, maxTargets);
  return {
    id: `RP${String(Math.max(profile.passages.length, profile.rounds.length) + 1).padStart(4, '0')}`,
    level, targetIds: chunkIds.flat(), chunkIds, cursor: 0, kind, passageIds: [],
    brief: buildBrief(profile, index), createdAt,
  };
}

/**
 * Target ids for the chunk that still needs a passage. `cursor` counts how many
 * chunks have already been generated, so this is empty once every passage of
 * the round exists (the learner is then just translating/grading them).
 */
export function currentRoundTargetIds(plan: AgentRoundPlan | null): string[] {
  if (!plan) return [];
  return plan.chunkIds[plan.cursor] ?? [];
}

/** True once every passage of the round has been generated. */
export function isRoundComplete(plan: AgentRoundPlan | null): boolean {
  if (!plan) return true;
  return plan.cursor >= plan.chunkIds.length;
}

/**
 * Marks the chunk at `cursor` as generated. The plan survives the last chunk so
 * the UI can still say "第 3/3 篇，待批改"; it is cleared once that last passage
 * is graded.
 */
export function markChunkGenerated(plan: AgentRoundPlan): AgentRoundPlan {
  return { ...plan, cursor: Math.min(plan.cursor + 1, plan.chunkIds.length) };
}

/* -------------------------------------------------------------------------- */
/* Passage validation + coverage (§3, §4.2)                                   */
/* -------------------------------------------------------------------------- */

const WORD_BOUNDARY = (word: string) => {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^A-Za-z])${escaped}(?=$|[^A-Za-z])`, 'i');
};

/** Plain-text word count of the passage body (asterisks stripped). */
export function countPassageWords(passage: string): number {
  const plain = (typeof passage === 'string' ? passage : '').replace(/\*\*/g, ' ');
  const matches = plain.match(/[A-Za-z][A-Za-z'’-]*/g);
  return matches ? matches.length : 0;
}

/**
 * Splits the passage into sentences. Sentence 1 is the first body sentence;
 * a trailing coverage block (starting with 覆盖表 / 自检) is dropped.
 */
export function splitPassageSentences(passage: string): string[] {
  return splitPassageSentencesMarked(passage).map(stripPassageMarkers);
}

/**
 * Sentence splitter that keeps the `**target**` markers.
 *
 * The reading screen shows one sentence per row with its own translation box, so
 * it needs the markers to highlight targets inside that row. Everything else
 * (grading, word counts, coverage lookup) wants plain text and keeps calling
 * `splitPassageSentences`.
 */
export function splitPassageSentencesMarked(passage: string): string[] {
  const blocks = (typeof passage === 'string' ? passage : '').split(/\n{2,}/);
  // Passages generated before the coverage block was dropped from the prompt
  // wrote `**覆盖表**`, which slipped past the old anchor and got glued onto the
  // last graded sentence. Strip markers before testing, and treat the first
  // Chinese-bearing block from the tail as the start of the trailing table.
  const cut = blocks.findIndex((block, index) => {
    const plain = block.replace(/\*\*/g, '').trim();
    if (/^(覆盖表|自检|Coverage|Sentence patterns)/i.test(plain)) return true;
    return index > 0 && /[\u4e00-\u9fff]/.test(plain);
  });
  const body = (cut === -1 ? blocks : blocks.slice(0, cut)).join(' ');

  return body
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+(?=(?:["“'(]|\*\*)?[A-Z0-9])/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

/** Strips the highlight markers from a single sentence. */
export function stripPassageMarkers(sentence: string): string {
  return (typeof sentence === 'string' ? sentence : '').replace(/\*\*/g, '');
}

function normalizeCoverageWord(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

/**
 * A word counts as covered only when its exact lemma appears in the passage.
 * Family derivatives (radiation for radiate) never count (§3).
 */
export function findCoverageGaps(
  passage: string,
  coverage: Array<{ word: string }>,
  targetWords: AgentWordEntry[],
): AgentWordEntry[] {
  const covered = new Set(coverage.map((row) => normalizeCoverageWord(row?.word)));
  const body = splitPassageSentences(passage).join(' ');
  return targetWords.filter(({ word }) => !covered.has(word.toLowerCase()) || !WORD_BOUNDARY(word).test(body));
}

/** Measurable checks; the grammar policy in the prompt is not a full syntax parser. */
export function validateAgentPassage(
  payload: AgentPassagePayload,
  targets: AgentWordEntry[],
  { level, minWords, maxWords }: { level: AgentLevelStep; minWords: number; maxWords: number },
): { gaps: AgentWordEntry[]; difficultyIssues: string[] } {
  const policy = AGENT_DIFFICULTY[level];
  const passage = typeof payload.passage === 'string' ? payload.passage : '';
  const sentences = splitPassageSentences(passage);
  const wordCounts = sentences.map(countPassageWords);
  const words = wordCounts.reduce((sum, count) => sum + count, 0);
  const average = sentences.length ? words / sentences.length : 0;
  const per200 = words ? (sentences.length / words) * 200 : 0;
  const gaps = findCoverageGaps(passage, Array.isArray(payload.coverage) ? payload.coverage : [], targets);
  const difficultyIssues: string[] = [];
  if (words < minWords * 0.9 || words > maxWords * 1.1) difficultyIssues.push(`正文 ${words} 词，偏离 ${minWords}–${maxWords} 词的目标篇幅`);
  if (average < policy.avgSentenceLength[0] * 0.9 || average > policy.avgSentenceLength[1] * 1.1 ||
      per200 < policy.sentencesPer200[0] * 0.9 || per200 > policy.sentencesPer200[1] * 1.1) {
    difficultyIssues.push(`平均句长 ${average.toFixed(1)} 词，不符合 ${level} 句长与句数范围`);
  }
  if (wordCounts.some((count) => count > policy.maxSentenceLength)) difficultyIssues.push(`单句超过 ${level} 上限 ${policy.maxSentenceLength} 词`);
  const targetPatterns = targets.map(({ word }) => WORD_BOUNDARY(word));
  if (sentences.some((sentence) => targetPatterns.filter((pattern) => pattern.test(sentence)).length > 2)) {
    difficultyIssues.push('有句子包含超过 2 个目标词');
  }
  if (Array.isArray(payload.sentencePatterns) && payload.sentencePatterns.some((pattern) =>
    typeof pattern === 'string' && AGENT_SENTENCE_PATTERNS.some((known) => pattern.includes(known) && !policy.patterns.includes(known)),
  )) difficultyIssues.push(`自检报告了不适合 ${level} 的句式`);
  if (/\p{Script=Han}/u.test(passage)) difficultyIssues.push('英文正文混入中文');
  if (sentences.length < 6) difficultyIssues.push('原文不足 6 句');
  if (targets.length - gaps.length < Math.ceil(targets.length * AGENT_MIN_COVERAGE_RATIO)) difficultyIssues.push('正文目标词命中不足 70%');
  return { gaps, difficultyIssues };
}

export function normalizePassagePayload(
  payload: AgentPassagePayload,
  targetWords: AgentWordEntry[],
  meta: {
    id: string;
    level: AgentLevelStep;
    topic: string;
    createdAt: string;
  },
): AgentPassage {
  const passage = typeof payload.passage === 'string' ? payload.passage : '';
  const bodySentences = splitPassageSentences(passage);
  const byWord = new Map(targetWords.map((word) => [word.word.toLowerCase(), word]));

  const coverage: AgentCoverageRow[] = (Array.isArray(payload.coverage) ? payload.coverage : [])
    .map((row) => {
      const entry = byWord.get(normalizeCoverageWord(row?.word));
      if (!entry) return null;
      const sentence = bodySentences.findIndex((line) => WORD_BOUNDARY(entry.word).test(line)) + 1;
      return {
        id: entry.id,
        word: entry.word,
        pos: entry.pos,
        meaning: entry.meaning,
        sentence,
        usage: typeof row.usage === 'string' ? row.usage.slice(0, 120) : '',
      };
    })
    .filter((row): row is AgentCoverageRow => row !== null);

  // Fill gaps deterministically so the table always reflects the real target set.
  for (const word of targetWords) {
    if (coverage.some((row) => row.id === word.id)) continue;
    const sentenceIndex = bodySentences.findIndex((sentence) =>
      WORD_BOUNDARY(word.word).test(sentence),
    );
    coverage.push({
      id: word.id,
      word: word.word,
      pos: word.pos,
      meaning: word.meaning,
      sentence: sentenceIndex + 1,
      usage: sentenceIndex >= 0 ? '文中出现' : '待核对',
    });
  }

  const plainTitle =
    typeof payload.title === 'string' && payload.title.trim()
      ? payload.title.trim().slice(0, 120)
      : 'AI 短文';

  return {
    id: meta.id,
    title: plainTitle,
    topic: meta.topic,
    level: meta.level,
    wordCount: countPassageWords(passage),
    textKey: passageTextKey(passage),
    passage,
    targetWordIds: targetWords.map((word) => word.id),
    coverage,
    sentencePatterns: (Array.isArray(payload.sentencePatterns) ? payload.sentencePatterns : [])
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .slice(0, 8),
    selfCheck: (Array.isArray(payload.selfCheck) ? payload.selfCheck : [])
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .slice(0, 10),
    createdAt: meta.createdAt,
  };
}

/** Marks covered targets as drafted; missed targets stay available for another article. */
export function markPassageDrafted(
  profile: AgentProfile,
  passage: AgentPassage,
): AgentProfile {
  const ids = new Set(passage.targetWordIds);
  return {
    ...profile,
    lastTopic: passage.topic,
    words: profile.words.map((word) =>
      ids.has(word.id) && !passage.missedWordIds?.includes(word.id) && word.status === 'new'
        ? { ...word, status: 'drafted', firstPassageId: passage.id }
        : word,
    ),
  };
}

/* -------------------------------------------------------------------------- */
/* Sentence segmentation of a submission (§6.1)                               */
/* -------------------------------------------------------------------------- */

/** Splits the learner's translation into sentence units, keeping order. */
export function splitTranslationSentences(input: string): string[] {
  const text = (typeof input === 'string' ? input : '').replace(/\r\n?/g, '\n').trim();
  if (!text) return [];
  return text
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[。！？；!?;])\s*/))
    .map((part) => part.trim())
    .filter(Boolean);
}

/* -------------------------------------------------------------------------- */
/* Grading (§6.1–§6.6)                                                        */
/* -------------------------------------------------------------------------- */

export function computeWeightedScore(sentences: AgentGradeSentence[]): number {
  if (sentences.length === 0) return 0;
  let earned = 0;
  let total = 0;
  for (const sentence of sentences) {
    const weight = sentence.weight >= 2 ? 2 : 1;
    const score = Math.max(0, Math.min(5, Number.isFinite(sentence.score) ? sentence.score : 0));
    earned += score * weight;
    total += 5 * weight;
  }
  if (total === 0) return 0;
  return Math.round((earned / total) * 100);
}

/** §6.3 判档: score band, with the error-structure caveat applied by the caller. */
export function judgeLevelFromPercent(percent: number): AgentLevelStep {
  if (percent >= 90) return 'L5';
  if (percent >= 80) return 'L4';
  if (percent >= 70) return 'L3';
  if (percent >= 60) return 'L2';
  if (percent >= 50) return 'L1';
  return 'L0';
}

/** §6.4 置信度: fewer than 3 effective sentences cannot drive a level change. */
export function describeConfidence(sentenceCount: number): string {
  if (sentenceCount < 3) return '低（有效句子不足 3 句，仅供参考）';
  if (sentenceCount < 6) return '中';
  return '较高';
}

export function tallyTags(sentences: AgentGradeSentence[]): Record<AgentErrorTag, number> {
  const counts = Object.fromEntries(AGENT_ERROR_TAGS.map((tag) => [tag, 0])) as Record<
    AgentErrorTag,
    number
  >;
  for (const sentence of sentences) {
    for (const tag of sentence.tags) {
      if (tag in counts) counts[tag] += 1;
    }
  }
  return counts;
}

export function topTags(
  counts: Record<AgentErrorTag, number>,
  limit = 3,
): Array<{ tag: AgentErrorTag; count: number }> {
  return AGENT_ERROR_TAGS.map((tag) => ({ tag, count: counts[tag] ?? 0 }))
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count || AGENT_ERROR_TAGS.indexOf(a.tag) - AGENT_ERROR_TAGS.indexOf(b.tag))
    .slice(0, limit);
}

const DEFAULT_TAG_ADVICE: Record<AgentErrorTag, string> = {
  V: '把词表义项抄在句子里再读一遍，只记词表给的那个义项。',
  C: '把动词和它的介词当作一个整体背，如 account for / rely on。',
  S: '先找主句谓语，再把 that/which 前的名词圈出来，判断从句挂在哪。',
  N: '分词的逻辑主语必须等于主句主语，先写主语再补分词。',
  O: '遇到 not until / only 开头的句子，先把语序还原成陈述句再译。',
  R: '把 it / they / this 圈出来，往前找最近且数一致的先行词。',
  T: '先定时态锚点（主句时间），从句时态跟着锚点走。',
  M: '逐句核对信息点，宁可译得笨也不要漏掉否定和数量。',
  E: '先直译出主干，再按中文习惯调整语序，别边译边润色。',
};

export function normalizeGradePayload(
  payload: AgentGradePayload,
  meta: { id: string; passageId: string; createdAt: string },
  expected?: Array<{ original: string; userTranslation: string }>,
): AgentGrade {
  const rawSentences = Array.isArray(payload.sentences) ? payload.sentences : [];
  const matches = new Map<number, AgentGradeSentence>();
  let aligned = expected ? rawSentences.length === expected.length : undefined;
  const normalized: AgentGradeSentence[] = rawSentences
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const score = Number(item.score);
      const weight = Number(item.weight) >= 2 ? 2 : 1;
      const tags = (Array.isArray(item.tags) ? item.tags : []).filter(
        (tag): tag is AgentErrorTag => AGENT_ERROR_TAGS.includes(tag as AgentErrorTag),
      );
      const original = typeof item.original === 'string' ? item.original.trim() : '';
      if (!original) return null;
      const row = {
        original: original.slice(0, 800),
        userTranslation:
          typeof item.userTranslation === 'string' ? item.userTranslation.trim().slice(0, 800) : '',
        score: Math.max(0, Math.min(5, Number.isFinite(score) ? Math.round(score) : 0)),
        weight,
        tags: [...new Set(tags)],
        problem: typeof item.problem === 'string' ? item.problem.trim().slice(0, 400) : '',
        reference: typeof item.reference === 'string' ? item.reference.trim().slice(0, 600) : '',
      } satisfies AgentGradeSentence;
      if (expected) {
        const index = typeof item.index === 'number' && Number.isInteger(item.index) ? item.index - 1 : -1;
        const source = expected[index];
        if (!source || matches.has(index) || item.original !== source.original ||
            typeof item.score !== 'number' || !Number.isInteger(item.score) || item.score < 0 || item.score > 5 ||
            (item.weight !== 1 && item.weight !== 2)) {
          aligned = false;
        } else {
          matches.set(index, row);
        }
      }
      return row;
    })
    .filter((item): item is AgentGradeSentence => item !== null);

  const sentences = expected ? expected.map(({ original, userTranslation }, index) => {
    const row = matches.get(index);
    const submitted = userTranslation.trim();
    return {
      original, userTranslation: submitted,
      score: submitted ? (row?.score ?? 0) : 0,
      weight: row?.weight ?? 1,
      tags: submitted ? (row?.tags ?? []) : ['M' as const],
      problem: submitted ? (row?.problem ?? '本句未收到可核对的评分。') : '未提交译文，按漏译计 0 分。',
      reference: row?.reference ?? '',
    };
  }) : normalized;
  if (expected && matches.size !== expected.length) aligned = false;
  const percent = computeWeightedScore(sentences);
  const tagCounts = tallyTags(sentences);
  const ranked = topTags(tagCounts, 3);

  const topIssues = ranked.map((item) => {
    const provided = (Array.isArray(payload.topIssues) ? payload.topIssues : []).find(
      (issue) => issue && issue.tag === item.tag && typeof issue.advice === 'string',
    );
    return {
      tag: item.tag,
      advice: provided?.advice?.trim().slice(0, 200) || DEFAULT_TAG_ADVICE[item.tag],
    };
  });

  const focusWords = (Array.isArray(payload.focusWords) ? payload.focusWords : [])
    .filter((item) => item && typeof item.word === 'string' && item.word.trim())
    .map((item) => ({ word: item.word.trim().slice(0, 48), note: typeof item.note === 'string' ? item.note.slice(0, 240) : '' }))
    .slice(0, 3);

  return {
    id: meta.id,
    passageId: meta.passageId,
    percent,
    verdict: judgeLevelFromPercent(percent),
    confidence: aligned === false ? '低（批改结果未与原文完整对应）'
      : describeConfidence(expected ? sentences.filter((sentence) => sentence.userTranslation).length : sentences.length),
    aligned,
    summary: typeof payload.summary === 'string' ? payload.summary.trim().slice(0, 300) : '',
    sentences,
    tagCounts,
    topIssues,
    focusWords,
    nextSuggestion:
      typeof payload.nextSuggestion === 'string' ? payload.nextSuggestion.trim().slice(0, 300) : '',
    createdAt: meta.createdAt,
  };
}

export const AGENT_PRACTICE_PASS = 80;
export const AGENT_CHALLENGE_PASS = 60;
export const AGENT_PRACTICE_LOW = 60;
export const AGENT_PROMOTION_POINTS = 10;

function emptyLadder(level: AgentLevelStep): AgentLadderState {
  return { level, points: 0 };
}

function getLadder(profile: AgentProfile): AgentLadderState {
  const level = getLevelSpec(profile.levelIndex).id;
  return profile.ladder?.level === level ? profile.ladder : emptyLadder(level);
}

/** Only a complete, qualified batch reaches this function. */
function assessOutcome(profile: AgentProfile, assessment: AgentRoundAssessment, percent: number) {
  const index = clampIndex(profile.levelIndex);
  const nextTier = AGENT_LEVEL_STEPS[index + 1];
  let ladder = getLadder(profile);
  let levelIndex = index;
  let status: AgentRoundAssessment['status'] = 'practice';
  if (assessment.kind === 'challenge') {
    if (ladder.points < AGENT_PROMOTION_POINTS || assessment.level !== nextTier) {
      return { ladder, levelIndex, assessment: { ...assessment, percent, status: 'not-counted' as const, reason: '该短文不属于已解锁的下一档挑战' } };
    }
    status = 'not-passed';
    if (percent >= AGENT_CHALLENGE_PASS && nextTier) {
      levelIndex += 1;
      ladder = emptyLadder(nextTier);
      status = 'promoted';
    }
  } else if (assessment.level !== ladder.level) {
    return { ladder, levelIndex, assessment: { ...assessment, percent, status: 'not-counted' as const, reason: '短文档位与当前训练等级不同' } };
  } else {
    const points = nextTier ? Math.min(AGENT_PROMOTION_POINTS, Math.max(0,
      ladder.points + (percent >= AGENT_PRACTICE_PASS ? 1 : percent < AGENT_PRACTICE_LOW ? -1 : 0),
    )) : 0;
    if (nextTier && points === AGENT_PROMOTION_POINTS && ladder.points < points) status = 'unlocked';
    assessment = { ...assessment, pointChange: points > ladder.points ? 1 : points < ladder.points ? -1 : 0 };
    ladder = { ...ladder, points };
  }
  return { ladder, levelIndex, assessment: { ...assessment, percent, status } };
}

export function getRoundAssessmentText(assessment?: AgentRoundAssessment): string | undefined {
  if (!assessment) return undefined;
  const score = assessment.percent !== undefined ? ` · 整轮 ${assessment.percent} 分` : '';
  switch (assessment.status) {
    case 'in-progress': return '本篇已批改，完成本轮全部短文后再结算等级。';
    case 'not-counted': return `本轮不计入等级：${assessment.reason ?? '未达到有效训练门槛'}`;
    case 'unlocked': return `本档已累积 10 点，解锁下一档挑战${score}。`;
    case 'promoted': return `挑战通过，已晋级 ${assessment.level}${score}。`;
    case 'not-passed': return `本次挑战未达到 ${AGENT_CHALLENGE_PASS} 分，等级不变，可继续练习或挑战新篇${score}。`;
    case 'practice': return `本轮已计入 ${assessment.level} 训练${score}${assessment.pointChange === 1 ? '，晋级进度 +1' : assessment.pointChange === -1 ? '，晋级进度 −1' : '，晋级进度不变'}。`;
  }
}

/**
 * Word-level outcome derived from *where* the word appeared and how that
 * sentence was graded.
 *
 * Previously `recordRound` treated `grade.focusWords` — the model's "words worth
 * remembering" — as "words you got wrong", so `wrongCount` counted something
 * else entirely. The passage already records which sentence each target word
 * sits in, and the grade already scores every sentence, so the real signal is
 * free: a word is weak when its own sentence was tagged with a word-level error
 * (V 词义, C 搭配, M 漏译).
 */
export function deriveWordOutcomes(
  passage: AgentPassage,
  grade: AgentGrade,
  words: AgentWordEntry[] = [],
): Map<string, { weak: boolean; reason: AgentErrorTag | null }> {
  const WORD_LEVEL_TAGS: AgentErrorTag[] = ['V', 'C', 'M'];
  const outcomes = new Map<string, { weak: boolean; reason: AgentErrorTag | null }>();

  // Sentence index is normally in the coverage table; when a row is missing or
  // unanchored (sentence 0), locate the word in the body the same way
  // normalizePassagePayload backfills it.
  const bodySentences = passage.passage ? splitPassageSentences(passage.passage) : [];
  const lemmaById = new Map(words.map((word) => [word.id, word.word]));

  for (const id of passage.targetWordIds) {
    const row = passage.coverage.find((item) => item.id === id);
    const lemma = row?.word ?? lemmaById.get(id) ?? '';
    let sentenceIndex = row && row.sentence > 0 ? row.sentence - 1 : -1;
    if (sentenceIndex < 0 && lemma && bodySentences.length > 0) {
      sentenceIndex = bodySentences.findIndex((sentence) => WORD_BOUNDARY(lemma).test(sentence));
    }

    const sentence = sentenceIndex >= 0 ? grade.sentences[sentenceIndex] : undefined;
    const hit = sentence?.tags.find((tag) => WORD_LEVEL_TAGS.includes(tag)) ?? null;
    if (sentence) outcomes.set(id, { weak: hit !== null, reason: hit });
  }

  return outcomes;
}

function passageTextKey(text: unknown): string | undefined {
  const normalized = stripPassageMarkers(typeof text === 'string' ? text : '').toLowerCase().match(/[a-z0-9]+/g)?.join(' ');
  if (!normalized) return undefined;
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i += 1) hash = Math.imul(hash ^ normalized.charCodeAt(i), 16777619);
  return `${normalized.length}:${hash >>> 0}`;
}

/** Keep per-passage feedback, but apply the ladder at most once per complete plan. */
export function recordRound(
  profile: AgentProfile,
  passage: AgentPassage,
  grade: AgentGrade,
  createdAt: string,
): AgentProfile {
  if (grade.passageId !== passage.id || profile.grades.some((entry) => entry.passageId === passage.id || entry.id === grade.id)) {
    return profile;
  }

  const plan = profile.roundPlan;
  const kind = plan?.kind ?? 'practice';
  const active = plan?.passageIds !== undefined && plan.id === passage.training?.planId &&
    plan.passageIds[passage.training.chunkIndex] === passage.id && passage.level === plan.level;
  const grades = [...profile.grades, grade];
  let levelIndex = profile.levelIndex;
  let ladder = getLadder(profile);
  let assessment: AgentRoundAssessment = { kind, status: 'not-counted', level: passage.level, reason: '旧版短文或不属于当前训练轮' };
  let nextPlan = plan;
  if (active && plan?.passageIds) {
    assessment = { kind, status: 'in-progress', level: plan.level };
    const batch = plan.chunkIds.map((_, index) => {
      const id = plan.passageIds?.[index];
      return { passage: id === passage.id ? passage : profile.passages.find((item) => item.id === id),
        grade: grades.find((item) => item.passageId === id) };
    });
    if (batch.every((entry) => entry.passage && entry.grade)) {
      nextPlan = null;
      const rows = batch.flatMap((entry) => entry.grade?.sentences ?? []);
      const priorPassages = new Map(profile.passages.map((article) => [article.id, article]));
      const priorKeys = new Set(profile.grades.map((report) => {
        if (batch.some((entry) => entry.grade?.id === report.id)) return undefined;
        const article = priorPassages.get(report.passageId);
        return article?.textKey ?? passageTextKey(article?.passage) ??
          passageTextKey(report.sentences?.map((sentence) => sentence.original).join(' '));
      }));
      const issues = batch.flatMap((entry, index) => {
        const article = entry.passage!;
        const report = entry.grade!;
        const training = article.training;
        if (!training || training.planId !== plan.id || training.chunkIndex !== index || article.level !== plan.level) return ['短文未通过本档检查'];
        if (training.difficultyIssues.length > 0) return training.difficultyIssues;
        if (report.aligned !== true) return ['批改结果未与原文逐句对应'];
        const key = article.textKey ?? passageTextKey(article.passage);
        if (key && priorKeys.has(key)) return ['已做过同一篇短文'];
        if (key) priorKeys.add(key);
        return [];
      });
      const answered = rows.filter((row) => row.userTranslation.trim()).length;
      const reason = issues[0] ?? (rows.length < 6 ? '有效原文不足 6 句'
        : answered * 5 < rows.length * 4 ? `译文填写不足 80%（${answered}/${rows.length} 句）` : undefined);
      if (reason) assessment = { ...assessment, status: 'not-counted', reason };
      else ({ levelIndex, ladder, assessment } = assessOutcome(profile, assessment, computeWeightedScore(rows)));
    }
  } else if (plan && !plan.passageIds && isRoundComplete(plan)) {
    // Pre-upgrade plans can be finished for feedback but never affect the new ladder.
    nextPlan = null;
  }

  const round: AgentRound = {
    id: `R${String(profile.rounds.length + 1).padStart(4, '0')}`,
    passageId: passage.id, gradeId: grade.id, percent: grade.percent, level: passage.level, createdAt, assessment,
  };
  const outcomes = grade.aligned === false ? new Map() : deriveWordOutcomes(passage, grade, profile.words);
  return {
    ...profile, roundPlan: nextPlan, levelIndex, ladder, grades, rounds: [...profile.rounds, round],
    words: profile.words.map((word) => {
      const outcome = outcomes.get(word.id);
      if (!outcome) return word.status === 'drafted' && passage.missedWordIds?.includes(word.id)
        ? { ...word, status: 'new' } : word;
      return { ...word, status: outcome.weak ? 'weak' : grade.percent >= 85 ? 'mastered' : 'tested',
        wrongCount: word.wrongCount + (outcome.weak ? 1 : 0) };
    }),
  };
}

export function nextAgentPassageId(profile: AgentProfile): string {
  return formatAgentId('P', profile.passages.length + 1, 2);
}

export function nextAgentGradeId(profile: AgentProfile): string {
  return formatAgentId('G', profile.grades.length + 1, 2);
}

/* -------------------------------------------------------------------------- */
/* Persistence helpers                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Old profiles used the 7-step ladder (L1…L3+…L4+…L5). Map those labels onto the
 * 6-step L0–L5 ladder so saved history keeps a sane level instead of clamping.
 */
const LEGACY_LEVEL_MAP: Record<string, AgentLevelStep> = {
  'L0': 'L0',
  'L1': 'L1',
  'L2': 'L2',
  'L3': 'L3',
  'L3+': 'L3',
  'L4': 'L4',
  'L4+': 'L4',
  'L5': 'L5',
};

function migrateLevel(value: unknown): AgentLevelStep | null {
  return typeof value === 'string' && Object.hasOwn(LEGACY_LEVEL_MAP, value) ? LEGACY_LEVEL_MAP[value] : null;
}

/** Index on the current ladder for a stored level, or null when unreadable. */
function levelIndexFrom(value: unknown): number | null {
  const level = migrateLevel(value);
  return level ? AGENT_LEVEL_STEPS.indexOf(level) : null;
}

export function sanitizeAgentProfile(input: unknown): AgentProfile {
  const empty = createEmptyAgentProfile();
  if (!input || typeof input !== 'object') return empty;
  const raw = input as Partial<AgentProfile>;

  const words = Array.isArray(raw.words)
    ? raw.words
        .map((item, index) => {
          if (!item || typeof item !== 'object') return null;
          const record = item as Partial<AgentWordEntry>;
          const word = typeof record.word === 'string' ? record.word.trim().slice(0, 64) : '';
          if (!word) return null;
          return {
            id: typeof record.id === 'string' ? record.id : formatAgentId('W', index + 1),
            word,
            pos: typeof record.pos === 'string' ? record.pos.slice(0, 16) : '',
            meaning: typeof record.meaning === 'string' ? record.meaning.slice(0, 240) : '',
            status: (['new', 'drafted', 'tested', 'mastered', 'weak'] as const).includes(
              record.status as AgentWordEntry['status'],
            )
              ? (record.status as AgentWordEntry['status'])
              : 'new',
            firstPassageId:
              typeof record.firstPassageId === 'string' ? record.firstPassageId : null,
            wrongCount: Number.isFinite(record.wrongCount) ? Math.max(0, Number(record.wrongCount)) : 0,
          } satisfies AgentWordEntry;
        })
        .filter((item): item is AgentWordEntry => item !== null)
    : [];

  const passages = Array.isArray(raw.passages)
    ? raw.passages
        .map((item) => {
          if (!item || typeof item !== 'object') return null;
          const record = item as Partial<AgentPassage>;
          const archived = record.archived === true;
          // Archived entries keep their identity so old rounds still resolve a
          // title; only the English body and coverage table were trimmed.
          if (!archived && (typeof record.passage !== 'string' || !record.passage.trim())) {
            return null;
          }
          const entry: AgentPassage = {
            id: typeof record.id === 'string' ? record.id : formatAgentId('P', 1, 2),
            title: typeof record.title === 'string' ? record.title.slice(0, 120) : 'AI 短文',
            topic: typeof record.topic === 'string' ? record.topic.slice(0, 60) : '',
            level: migrateLevel(record.level) ?? 'L3',
            wordCount: Number.isFinite(record.wordCount) ? Number(record.wordCount) : 0,
            textKey: typeof record.textKey === 'string' && /^\d+:\d+$/.test(record.textKey)
              ? record.textKey : passageTextKey(record.passage ?? ''),
            missedWordIds: Array.isArray(record.missedWordIds) ? record.missedWordIds.filter((id) => typeof id === 'string') : undefined,
            training: typeof record.training?.planId === 'string' && Number.isInteger(record.training.chunkIndex) &&
              record.training.chunkIndex >= 0 && Array.isArray(record.training.difficultyIssues)
              ? { planId: record.training.planId, chunkIndex: record.training.chunkIndex,
                difficultyIssues: record.training.difficultyIssues.filter((issue) => typeof issue === 'string').slice(0, 10) }
              : undefined,
            passage: typeof record.passage === 'string' ? record.passage : '',
            targetWordIds: Array.isArray(record.targetWordIds)
              ? record.targetWordIds.filter((id): id is string => typeof id === 'string')
              : [],
            coverage: Array.isArray(record.coverage) ? record.coverage : [],
            sentencePatterns: Array.isArray(record.sentencePatterns)
              ? record.sentencePatterns.filter((p): p is string => typeof p === 'string')
              : [],
            selfCheck: Array.isArray(record.selfCheck)
              ? record.selfCheck.filter((p): p is string => typeof p === 'string')
              : [],
            createdAt: typeof record.createdAt === 'string' ? record.createdAt : '',
          };
          return archived ? { ...entry, archived: true } : entry;
        })
        .filter((item): item is AgentPassage => item !== null)
    : [];

  const grades = Array.isArray(raw.grades)
    ? (raw.grades as AgentGrade[]).filter((grade) => grade && typeof grade.id === 'string')
    : [];

  const rounds = Array.isArray(raw.rounds)
    ? (raw.rounds as AgentRound[]).filter((round) => round && typeof round.id === 'string')
    : [];

  const levelIndex = levelIndexFrom((raw as { level?: unknown }).level) ?? clampIndex(Number(raw.levelIndex));
  const level = AGENT_LEVEL_STEPS[levelIndex];
  const points = raw.ladder?.level === level && Number.isFinite(raw.ladder.points)
    ? Math.max(0, Math.min(AGENT_PROMOTION_POINTS, Math.trunc(raw.ladder.points))) : 0;
  return {
    version: 1,
    levelIndex,
    ...(points > 0 ? { ladder: { level, points } } : {}),
    words,
    passages: trimArchivedPassages(passages),
    grades,
    rounds,
    lastTopic: typeof raw.lastTopic === 'string' ? raw.lastTopic : null,
    nextWordId:
      Number.isFinite(raw.nextWordId) && Number(raw.nextWordId) > 0
        ? Math.round(Number(raw.nextWordId))
        : words.length + 1,
    roundPlan: sanitizeRoundPlan(raw.roundPlan, passages, rounds.length),
  };
}

/**
 * How many full passages keep their body. Everything older stays in the archive
 * as a summary row: the round list, the score and the title are what the UI
 * shows for history, and shipping every 500-word body to localStorage is how
 * this quota blows up.
 */
export const AGENT_KEPT_PASSAGE_BODIES = 5;

/** Drops bodies (not rows) from all but the newest few passages. */
export function trimArchivedPassages(
  passages: AgentPassage[],
  keep = AGENT_KEPT_PASSAGE_BODIES,
): AgentPassage[] {
  const cutoff = passages.length - Math.max(1, keep);
  if (cutoff <= 0) return passages;
  return passages.map((passage, index) => {
    if (index >= cutoff || passage.archived) return passage;
    return {
      ...passage,
      archived: true,
      passage: '',
      coverage: [],
    };
  });
}

/** Restores a persisted round plan, dropping ids that no longer exist. */
function sanitizeRoundPlan(
  input: unknown,
  passages: AgentPassage[],
  roundCount: number,
): AgentRoundPlan | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Partial<AgentRoundPlan>;
  if (!Array.isArray(raw.chunkIds)) return null;

  let chunkIds = (raw.chunkIds as unknown[])
    .filter((chunk): chunk is unknown[] => Array.isArray(chunk))
    .map((chunk) => chunk.filter((id): id is string => typeof id === 'string'))
    .filter((chunk) => chunk.length > 0);
  if (chunkIds.length === 0) return null;

  const cursor = Number(raw.cursor);
  if (!Number.isInteger(cursor) || cursor < 0 || cursor > chunkIds.length) return null;

  const brief = raw.brief;
  const level = migrateLevel(raw.level) ?? 'L0';
  const spec = AGENT_LEVEL_SPECS[level];
  const policy = AGENT_DIFFICULTY[level];
  const planId = typeof raw.id === 'string' ? raw.id : `RP${String(roundCount + 1).padStart(4, '0')}`;
  const passageIds = Array.isArray(raw.passageIds) ? raw.passageIds.slice(0, cursor).map((id, index) =>
    passages.some((item) => item.id === id && item.training?.planId === planId && item.training.chunkIndex === index) ? id : '',
  ) : undefined;
  if (!passageIds) {
    // Keep completed or currently open legacy chunks; only split the still ungenerated ones.
    chunkIds = [...chunkIds.slice(0, cursor), ...chunkTargets(chunkIds.slice(cursor).flat(), policy.maxTargets)];
  }

  return {
    id: planId,
    level,
    targetIds: chunkIds.flat(),
    chunkIds,
    cursor,
    kind: raw.kind === 'challenge' ? 'challenge' : 'practice',
    passageIds,
    brief: {
      level,
      avgSentenceLength: spec.avgSentenceLength,
      sentencesPer200: spec.sentencesPer200,
      density: spec.density,
      patternQuota: Array.isArray(brief?.patternQuota)
        ? brief.patternQuota.filter((item) => policy.patterns.includes(item)).slice(0, 2)
        : [],
      tagFocus: Array.isArray(brief?.tagFocus)
        ? brief.tagFocus.filter((tag): tag is AgentErrorTag =>
            policy.tags.includes(tag as AgentErrorTag),
          ).slice(0, 2)
        : [],
      focusWords: Array.isArray(brief?.focusWords)
        ? brief.focusWords.filter((item): item is string => typeof item === 'string').slice(0, 8)
        : [],
    },
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
  };
}

/* -------------------------------------------------------------------------- */
/* Level progress: "how close am I to the next Ln?"                            */
/* -------------------------------------------------------------------------- */

export function computeLevelProgress(profile: AgentProfile) {
  const current = getLevelSpec(profile.levelIndex);
  const index = AGENT_LEVEL_STEPS.indexOf(current.id);
  const nextTier = AGENT_LEVEL_STEPS[index + 1];
  const next = nextTier ? AGENT_LEVEL_SPECS[nextTier] : null;
  const points = getLadder(profile).points;
  const required = AGENT_PROMOTION_POINTS;
  const challengeUnlocked = Boolean(next) && points >= required;
  const hint = !next ? '已是满级 L5，可以继续练习。' : challengeUnlocked
    ? `晋级进度已满，已解锁 ${next.id} 晋级挑战；挑战达到 ${AGENT_CHALLENGE_PASS} 分即可晋级。`
    : `本档进度 ${points}/${required}：80 分及以上 +1，60–79 分不变，60 分以下 −1，最低为 0。`;
  return {
    current, next, rounds: profile.rounds.filter((round) => round.assessment?.status !== 'in-progress').length,
    points, required, targetPercent: AGENT_PRACTICE_PASS,
    challengeUnlocked, hint,
  };
}
