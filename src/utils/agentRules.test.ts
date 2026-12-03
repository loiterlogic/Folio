import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AGENT_LEVEL_STEPS,
  AGENT_MAX_TARGETS_PER_PASSAGE,
  buildBrief,
  computeLevelProgress,
  computeWeightedScore,
  countPassageWords,
  createEmptyAgentProfile,
  currentRoundTargetIds,
  describeBrief,
  deriveWordOutcomes,
  describeConfidence,
  findCoverageGaps,
  getLevelSpec,
  isRoundComplete,
  judgeLevelFromPercent,
  markChunkGenerated,
  markPassageDrafted,
  mergeAgentWords,
  normalizeGradePayload,
  normalizePassagePayload,
  parseWordTable,
  planPassageChunk,
  planPassages,
  recordRound,
  sanitizeAgentProfile,
  selectPracticeWords,
  selectUntestedWords,
  splitPassageSentences,
  splitTranslationSentences,
  startRoundPlan,
  trimArchivedPassages,
  suggestNextTopic,
  tallyTags,
  topTags,
  validateAgentPassage,
} from './agentRules';
import type { AgentGradePayload, AgentGradeSentence, AgentPassage, AgentProfile, AgentTrainingKind, AgentWordEntry } from '../types/agent';

const words: AgentWordEntry[] = [
  { id: 'W0001', word: 'abandon', pos: 'v.', meaning: '放弃', status: 'new', firstPassageId: null, wrongCount: 0 },
  { id: 'W0002', word: 'radiate', pos: 'v.', meaning: '辐射', status: 'new', firstPassageId: null, wrongCount: 0 },
];

test('parseWordTable extracts 单词/词性/释义 and drops index + noise rows', () => {
  const result = parseWordTable(`List 1
序号 单词 词性 释义
1. abandon v. 放弃；抛弃
2、radiate vt. 辐射
3) obscure adj. 昏暗的
炭炭背单词`);
  assert.deepEqual(result.words, [
    { word: 'abandon', pos: 'v.', meaning: '放弃；抛弃' },
    { word: 'radiate', pos: 'vt.', meaning: '辐射' },
    { word: 'obscure', pos: 'adj.', meaning: '昏暗的' },
  ]);
  assert.equal(result.warnings.length, 0);
});

test('parseWordTable merges duplicates and reports unparseable lines', () => {
  const result = parseWordTable('1. sustain v. 维持\n2. sustain v. 维持\n这里是一句说明文字');
  assert.equal(result.words.length, 1);
  assert.ok(result.warnings.some((line) => line.includes('重复词条')));
  assert.equal(result.skipped.length, 1);
});

test('mergeAgentWords assigns global IDs and keeps existing entries', () => {
  const profile = createEmptyAgentProfile();
  const first = mergeAgentWords(profile, [{ word: 'abandon', pos: 'v.', meaning: '放弃' }]);
  assert.equal(first.added, 1);
  assert.equal(first.profile.words[0].id, 'W0001');

  const second = mergeAgentWords(first.profile, [
    { word: 'abandon', pos: 'v.', meaning: '放弃' },
    { word: 'radiate', pos: 'v.', meaning: '辐射' },
  ]);
  assert.equal(second.added, 1);
  assert.equal(second.existing, 1);
  assert.equal(second.profile.words[1].id, 'W0002');
});

test('planning uses per-tier caps and density without clipping normally sized lists', () => {
  const l0 = planPassages(40, 0);
  const l3 = planPassages(40, 3);
  assert.equal(l0.passages, 4);
  assert.equal(l3.passages, 2);
  assert.equal(l3.targetPerPassage, 20);
  assert.equal(l3.wordsPerPassage, 200);
  assert.ok(l3.minWords >= 180 && l3.maxWords <= 220);
  const l5 = planPassages(120, 5);
  assert.ok(l5.targetPerPassage <= AGENT_MAX_TARGETS_PER_PASSAGE);
  assert.equal(l5.passages, 4);
});

test('coverage requires the exact lemma: family derivatives never count', () => {
  const passage = 'They **abandon** the plan while radiation spreads everywhere.';
  const coverage = [
    { id: 'W0001', word: 'abandon', pos: 'v.', meaning: '放弃', sentence: 1, usage: '谓语' },
    { id: 'W0002', word: 'radiate', pos: 'v.', meaning: '辐射', sentence: 1, usage: '谓语' },
  ];
  const gaps = findCoverageGaps(passage, coverage, words);
  assert.deepEqual(gaps.map((word) => word.word), ['radiate']);
});

test('splitPassageSentences ignores the trailing coverage block', () => {
  const sentences = splitPassageSentences(
    'First sentence. Second sentence!\n\n覆盖表\nID | 词\n\n自检\n全部通过',
  );
  assert.deepEqual(sentences, ['First sentence.', 'Second sentence!']);
});

test('splitPassageSentences drops a legacy bolded coverage block', () => {
  // Passages written before the coverage block left the prompt use `**覆盖表**`,
  // which used to slip past the anchor and stick to the last graded sentence.
  const sentences = splitPassageSentences(
    'First sentence. Second sentence!\n\n**覆盖表**\nreform — 改革 — 第1句\n\n**自检**：覆盖 6/8 目标词。',
  );
  assert.deepEqual(sentences, ['First sentence.', 'Second sentence!']);
});

test('splitPassageSentences keeps English prose but cuts a Chinese tail block', () => {
  const sentences = splitPassageSentences(
    'First sentence. Second sentence!\n\n自检：覆盖 6/8。句式：定语从句。',
  );
  assert.deepEqual(sentences, ['First sentence.', 'Second sentence!']);
});

test('countPassageWords ignores the highlight asterisks', () => {
  assert.equal(countPassageWords('We **sustain** momentum and never **abandon** hope.'), 7);
});

test('normalizePassagePayload backfills coverage rows and drafts target words', () => {
  const passage = normalizePassagePayload(
    {
      title: 'T',
      topic: '教育公平与升学竞争',
      passage: 'They **abandon** the plan. Nothing else radiates.',
      coverage: [],
      sentencePatterns: ['被动语态'],
      selfCheck: [],
    },
    words,
    { id: 'P01', level: 'L3', topic: '教育公平与升学竞争', createdAt: '2026-12-03' },
  );
  assert.equal(passage.coverage.length, 2);
  assert.equal(passage.coverage[0].sentence, 1);
  assert.equal(passage.coverage[1].sentence, 0);

  const profile = markPassageDrafted(
    { ...createEmptyAgentProfile(), words },
    passage,
  );
  assert.equal(profile.words[0].status, 'drafted');
  assert.equal(profile.words[0].firstPassageId, 'P01');
  assert.equal(profile.lastTopic, '教育公平与升学竞争');
  assert.equal(selectUntestedWords(profile).length, 0);
});

test('splitTranslationSentences keeps one line per source sentence', () => {
  assert.deepEqual(splitTranslationSentences('第一句。\n第二句。\n第三句'), [
    '第一句。',
    '第二句。',
    '第三句',
  ]);
});

test('computeWeightedScore applies the core-sentence ×2 weight', () => {
  const sentences: AgentGradeSentence[] = [
    { original: 'a', userTranslation: 'a', score: 5, weight: 2, tags: [], problem: '', reference: '' },
    { original: 'b', userTranslation: 'b', score: 1, weight: 1, tags: ['S'], problem: '', reference: '' },
  ];
  // (5*2 + 1*1) / (5*2 + 5*1) = 11/15 = 73.33 → 73
  assert.equal(computeWeightedScore(sentences), 73);
});

test('judgeLevelFromPercent follows the L0–L5 translation-score bands', () => {
  assert.equal(judgeLevelFromPercent(95), 'L5');
  assert.equal(judgeLevelFromPercent(90), 'L5');
  assert.equal(judgeLevelFromPercent(89), 'L4');
  assert.equal(judgeLevelFromPercent(80), 'L4');
  assert.equal(judgeLevelFromPercent(70), 'L3');
  assert.equal(judgeLevelFromPercent(60), 'L2');
  assert.equal(judgeLevelFromPercent(50), 'L1');
  assert.equal(judgeLevelFromPercent(40), 'L0');
  assert.equal(judgeLevelFromPercent(0), 'L0');
});

test('describeConfidence flags under-3-sentence rounds as low confidence', () => {
  assert.ok(describeConfidence(2).includes('低'));
  assert.equal(describeConfidence(4), '中');
  assert.equal(describeConfidence(9), '较高');
});

test('normalizeGradePayload recomputes the score and keeps deterministic tag advice', () => {
  const grade = normalizeGradePayload(
    {
      summary: '问题主要在从句归属',
      confidence: '中',
      sentences: [
        {
          original: 'The assumption that growth is free has failed.',
          userTranslation: '增长免费的假设失败了。',
          score: 3,
          weight: 2,
          tags: ['S', 'E'],
          problem: '从句挂错',
          reference: '认为增长无需代价的假设已经破产。',
        },
      ],
      topIssues: [{ tag: 'S', advice: '先找主句谓语' }],
      focusWords: [{ word: 'assumption', note: 'n. 假设' }],
      nextSuggestion: '下轮 2 篇',
    },
    { id: 'G01', passageId: 'P01', createdAt: '2026-12-03' },
  );
  assert.equal(grade.percent, 60);
  assert.equal(grade.verdict, 'L2');
  assert.deepEqual(grade.tagCounts.S, 1);
  assert.equal(grade.topIssues[0].tag, 'S');
  assert.equal(grade.topIssues[0].advice, '先找主句谓语');
});

test('tallyTags / topTags rank the most frequent error tags', () => {
  const counts = tallyTags([
    { original: 'a', userTranslation: '', score: 2, weight: 1, tags: ['V', 'S'], problem: '', reference: '' },
    { original: 'b', userTranslation: '', score: 2, weight: 1, tags: ['S'], problem: '', reference: '' },
  ]);
  assert.equal(counts.S, 2);
  assert.equal(topTags(counts)[0].tag, 'S');
});

test('recordRound preserves feedback and marks words weak without counting legacy passages', () => {
  const passage: AgentPassage = {
    id: 'P01',
    title: 'T',
    topic: '科技创新与就业替代',
    level: 'L3',
    wordCount: 200,
    passage: 'They **abandon** the plan.',
    targetWordIds: ['W0001'],
    coverage: [],
    sentencePatterns: [],
    selfCheck: [],
    createdAt: '2026-12-03',
  };
  const grade = normalizeGradePayload(
    {
      summary: '',
      confidence: '中',
      sentences: [
        { original: 'a', userTranslation: '', score: 2, weight: 1, tags: ['V'], problem: '', reference: '' },
      ],
      topIssues: [],
      focusWords: [{ word: 'abandon', note: 'n. 放弃' }],
      nextSuggestion: '',
    },
    { id: 'G01', passageId: 'P01', createdAt: '2026-12-03' },
  );

  const profile = recordRound({ ...createEmptyAgentProfile(), words }, passage, grade, '2026-12-03');
  assert.equal(profile.rounds.length, 1);
  assert.equal(profile.rounds[0].percent, grade.percent);
  assert.equal(profile.words[0].status, 'weak');
  assert.equal(profile.words[0].wrongCount, 1);
  assert.equal(profile.words[1].status, 'new');
});

const DATE = '2026-12-03';
const seedProfile = (index = 2): AgentProfile => ({ ...createEmptyAgentProfile(), levelIndex: index, words });

function makeGradedChunk(profile: AgentProfile, scores: number[], options: {
  filled?: number; issues?: string[]; body?: string; kind?: AgentTrainingKind; misalign?: boolean;
} = {}) {
  const plan = profile.roundPlan ?? startRoundPlan(profile, words, DATE, options.kind);
  const chunk = plan.cursor;
  const id = `P${profile.passages.length + 1}`;
  const originals = scores.map((_, i) => `Line ${i + 1} about item ${id}.`);
  const passage: AgentPassage = {
    id, title: id, topic: 'topic', level: plan.level, wordCount: 120,
    passage: options.body ?? originals.join(' '), targetWordIds: [], coverage: [], sentencePatterns: [], selfCheck: [], createdAt: DATE,
    training: { planId: plan.id, chunkIndex: chunk, difficultyIssues: options.issues ?? [] },
  };
  const expected = originals.map((original, i) => ({ original, userTranslation: i < (options.filled ?? scores.length) ? '如实翻译。' : '' }));
  const payload: AgentGradePayload = {
    summary: '', confidence: '高', topIssues: [], focusWords: [], nextSuggestion: '',
    sentences: expected.map((row, i) => ({ ...row, index: i + 1, score: scores[i], weight: 1, problem: '', reference: '', tags: [] })),
  };
  if (options.misalign) payload.sentences[0].index = 2;
  const grade = normalizeGradePayload(payload, { id: `G${id}`, passageId: id, createdAt: DATE }, expected);
  const nextPlan = { ...markChunkGenerated(plan), passageIds: [...(plan.passageIds ?? []), id] };
  const ready = { ...profile, passages: [...profile.passages, passage], roundPlan: nextPlan };
  return { profile: recordRound(ready, passage, grade, DATE), grade, passage, ready };
}

const round = (profile: AgentProfile, score: number, kind?: AgentTrainingKind) =>
  makeGradedChunk(profile, Array(10).fill(score / 20), { kind }).profile;
const gradeWithPercent = (profile: AgentProfile, percent: number, kind?: AgentTrainingKind) => {
  // Twenty equally weighted 0–5 sentences, exactly one percentage point per point earned.
  return makeGradedChunk(profile, Array.from({ length: 20 }, (_, i) => Math.max(0, Math.min(5, percent - i * 5))), { kind }).profile;
};

test('ten points unlock a next-level challenge; only a qualifying challenge changes level', () => {
  let profile = seedProfile();
  assert.throws(() => startRoundPlan(profile, words, DATE, 'challenge'));
  profile = gradeWithPercent(profile, 59); // floor at zero
  assert.equal(computeLevelProgress(profile).points, 0);
  for (let i = 0; i < 3; i++) profile = round(profile, 80);
  profile = gradeWithPercent(gradeWithPercent(profile, 60), 79);
  assert.equal(computeLevelProgress(profile).points, 3);
  profile = gradeWithPercent(profile, 59);
  assert.equal(computeLevelProgress(profile).points, 2);
  for (let i = 0; i < 8; i++) profile = round(profile, 80);
  assert.equal(computeLevelProgress(profile).points, 10);
  assert.equal(computeLevelProgress(profile).challengeUnlocked, true);
  assert.equal(profile.levelIndex, 2);
  profile = sanitizeAgentProfile(JSON.parse(JSON.stringify(profile)));
  assert.equal(startRoundPlan(profile, words, DATE, 'challenge').level, 'L3');
  const relocked = gradeWithPercent(profile, 59);
  assert.equal(computeLevelProgress(relocked).points, 9);
  assert.equal(computeLevelProgress(relocked).challengeUnlocked, false);
  profile = gradeWithPercent(profile, 59, 'challenge');
  assert.equal(profile.rounds.at(-1)?.assessment?.status, 'not-passed');
  assert.equal(computeLevelProgress(profile).points, 10);
  profile = gradeWithPercent(profile, 60, 'challenge');
  assert.equal(profile.levelIndex, 3);
  assert.equal(computeLevelProgress(profile).points, 0);
  assert.equal(profile.rounds.at(-1)?.assessment?.status, 'promoted');
});

test('invalid, repeated, and incomplete attempts never earn or deduct points', () => {
  const base = round(seedProfile(), 80);
  const short = makeGradedChunk(base, [5, 5, 5, 5, 5]).profile;
  assert.match(short.rounds.at(-1)?.assessment?.reason ?? '', /不足 6 句/);
  const partial = makeGradedChunk(short, Array(10).fill(5), { filled: 7 });
  assert.match(partial.profile.rounds.at(-1)?.assessment?.reason ?? '', /不足 80%/);
  assert.equal(partial.grade.sentences[7].score, 0);
  const invalid = makeGradedChunk(partial.profile, Array(10).fill(5), { misalign: true });
  assert.equal(invalid.grade.aligned, false);
  assert.match(invalid.profile.rounds.at(-1)?.assessment?.reason ?? '', /逐句对应/);
  const mismatch = makeGradedChunk(invalid.profile, Array(10).fill(5), { issues: ['正文过长'] });
  assert.match(mismatch.profile.rounds.at(-1)?.assessment?.reason ?? '', /正文过长/);
  const attempted = makeGradedChunk(mismatch.profile, Array(10).fill(5), { filled: 8 });
  assert.equal(attempted.grade.percent, 80);
  assert.equal(computeLevelProgress(attempted.profile).points, 2);
  assert.equal(recordRound(attempted.profile, attempted.passage, attempted.grade, DATE), attempted.profile);
  const replay = makeGradedChunk(attempted.profile, Array(10).fill(5), { body: attempted.passage.passage });
  assert.match(replay.profile.rounds.at(-1)?.assessment?.reason ?? '', /同一篇/);
  assert.equal(computeLevelProgress(replay.profile).points, 2);
});

test('split plans settle once across articles and resume after the final draft is generated', () => {
  const base = seedProfile(0);
  const targets = Array.from({ length: 15 }, (_, i) => ({ ...words[0], id: `W${i}` }));
  const plan = startRoundPlan(base, targets, DATE);
  const first = makeGradedChunk({ ...base, roundPlan: plan }, Array(8).fill(5));
  assert.equal(first.profile.rounds.at(-1)?.assessment?.status, 'in-progress');
  assert.equal(computeLevelProgress(first.profile).points, 0);
  const second = makeGradedChunk(first.profile, Array(8).fill(3));
  const restored = sanitizeAgentProfile(JSON.parse(JSON.stringify(second.ready)));
  assert.equal(restored.roundPlan?.cursor, 2);
  assert.equal(restored.roundPlan?.passageIds?.[1], second.passage.id);
  const settled = recordRound(restored, restored.passages.at(-1)!, second.grade, DATE);
  assert.equal(settled.roundPlan, null);
  assert.equal(settled.rounds.at(-1)?.assessment?.percent, 80);
  assert.equal(computeLevelProgress(settled).points, 1);
});

test('selectPracticeWords prefers untested words, then recycles the weakest', () => {
  const fresh = {
    ...createEmptyAgentProfile(),
    words: [
      { id: 'W0001', word: 'abandon', pos: 'v.', meaning: '放弃', status: 'tested' as const, firstPassageId: 'P01', wrongCount: 0 },
      { id: 'W0002', word: 'radiate', pos: 'v.', meaning: '辐射', status: 'new' as const, firstPassageId: null, wrongCount: 0 },
    ],
  };
  assert.deepEqual(selectPracticeWords(fresh).map((w) => w.id), ['W0002']);

  const exhausted = {
    ...createEmptyAgentProfile(),
    words: [
      { id: 'W0001', word: 'abandon', pos: 'v.', meaning: '放弃', status: 'tested' as const, firstPassageId: 'P01', wrongCount: 0 },
      { id: 'W0002', word: 'radiate', pos: 'v.', meaning: '辐射', status: 'weak' as const, firstPassageId: 'P01', wrongCount: 3 },
    ],
  };
  assert.deepEqual(selectPracticeWords(exhausted).map((w) => w.id), ['W0002']);
});

test('suggestNextTopic never repeats the previous topic', () => {
  const profile = { ...createEmptyAgentProfile(), lastTopic: '教育公平与升学竞争' };
  const next = suggestNextTopic(profile);
  assert.notEqual(next, '教育公平与升学竞争');
});

test('getLevelSpec clamps out-of-range indices', () => {
  assert.equal(getLevelSpec(-5).id, 'L0');
  assert.equal(getLevelSpec(99).id, 'L5');
});

test('sanitizeAgentProfile round-trips and rejects junk', () => {
  const clean = sanitizeAgentProfile(null);
  assert.deepEqual(clean, createEmptyAgentProfile());

  const restored = sanitizeAgentProfile({
    levelIndex: 3,
    nextWordId: 5,
    words: [{ id: 'W0001', word: 'abandon', pos: 'v.', meaning: '放弃', status: 'weak', wrongCount: 2 }],
    passages: [{ id: 'P01', passage: 'Hello **abandon** world.', title: 'T' }],
  });
  assert.equal(restored.levelIndex, 3);
  assert.equal(restored.words[0].status, 'weak');
  assert.equal(restored.passages.length, 1);
  assert.equal(restored.nextWordId, 5);
});

test('historic grades are preserved but never grant points; L5 never unlocks a challenge', () => {
  const legacy = sanitizeAgentProfile({ ...seedProfile(4), rounds: [
    { id: 'R1', passageId: 'P1', gradeId: 'G1', percent: 100, level: 'L5', createdAt: DATE },
  ] });
  assert.equal(legacy.levelIndex, 4);
  assert.equal(legacy.rounds.length, 1);
  assert.equal(computeLevelProgress(legacy).points, 0);
  const top = { ...seedProfile(5), ladder: { level: 'L5' as const, points: 10 } };
  assert.equal(computeLevelProgress(top).next, null);
  assert.equal(computeLevelProgress(top).challengeUnlocked, false);
});

test('legacy L3+/L4+ labels migrate onto the six-step ladder', () => {
  const migrated = sanitizeAgentProfile({
    version: 1,
    level: 'L4+',
    words: [],
    passages: [{ id: 'P01', title: 't', topic: 'x', level: 'L3+', passage: 'A **b** c.', targetWordIds: [], coverage: [], sentencePatterns: [], selfCheck: [], createdAt: '' }],
    grades: [],
    rounds: [],
    lastTopic: null,
    nextWordId: 1,
  });
  assert.equal(AGENT_LEVEL_STEPS[migrated.levelIndex], 'L4');
  assert.equal(migrated.passages[0].level, 'L3');
});

/* -------------------------------------------------------------------------- */
/* Round plan: a List longer than the cap really splits                        */
/* -------------------------------------------------------------------------- */

test('planPassageChunk sizes each passage from its own target count', () => {
  // 50 targets at L3 (8.5% density) → ~588 words; 17 targets → ~200 words.
  const big = planPassageChunk(50, 3);
  const small = planPassageChunk(17, 3);
  assert.ok(big.minWords > small.minWords);
  assert.ok(small.maxWords < big.minWords);
});

test('startRoundPlan chunks targets by the per-passage cap and records the brief', () => {
  const profile = createEmptyAgentProfile();
  const many: AgentWordEntry[] = Array.from({ length: 62 }, (_, i) => ({
    id: `W${String(i + 1).padStart(4, '0')}`,
    word: `word${i}`,
    pos: 'n.',
    meaning: '释义',
    status: 'new' as const,
    firstPassageId: null,
    wrongCount: 0,
  }));

  const plan = startRoundPlan(profile, many, '2026-12-03');
  assert.equal(plan.chunkIds.length, 6);
  assert.equal(plan.chunkIds.flat().length, 62);
  assert.ok(plan.chunkIds.every((chunk) => chunk.length <= 12));
  assert.equal(plan.cursor, 0);
  assert.equal(currentRoundTargetIds(plan).length, 10);
  assert.equal(plan.brief.level, 'L0');
});

test('markChunkGenerated advances until the round is complete', () => {
  const profile = createEmptyAgentProfile();
  const words62: AgentWordEntry[] = Array.from({ length: 62 }, (_, i) => ({
    id: `W${String(i + 1).padStart(4, '0')}`,
    word: `word${i}`,
    pos: 'n.',
    meaning: '释义',
    status: 'new' as const,
    firstPassageId: null,
    wrongCount: 0,
  }));
  const plan = startRoundPlan({ ...profile, levelIndex: 5 }, words62, '2026-12-03');

  const afterFirst = markChunkGenerated(plan);
  assert.equal(afterFirst.cursor, 1);
  assert.equal(isRoundComplete(afterFirst), false);
  assert.equal(currentRoundTargetIds(afterFirst).length, 31);

  const afterSecond = markChunkGenerated(afterFirst);
  assert.equal(isRoundComplete(afterSecond), true);
  assert.deepEqual(currentRoundTargetIds(afterSecond), []);
  // The plan survives so the UI can still say "第 2/2 篇，待批改".
  assert.equal(afterSecond.chunkIds.length, 2);
});

test('buildBrief turns the level spec and last round tags into constraints', () => {
  const base = { ...createEmptyAgentProfile(), levelIndex: 3 };
  const grade = normalizeGradePayload(
    {
      summary: '',
      confidence: '中',
      sentences: [
        { original: 'a', userTranslation: '', score: 2, weight: 1, tags: ['S', 'S'], problem: '', reference: '' },
        { original: 'b', userTranslation: '', score: 2, weight: 1, tags: ['T'], problem: '', reference: '' },
      ],
      topIssues: [],
      focusWords: [],
      nextSuggestion: '',
    },
    { id: 'G01', passageId: 'P01', createdAt: '' },
  );

  const brief = buildBrief({ ...base, grades: [grade] });
  assert.deepEqual(brief.avgSentenceLength, getLevelSpec(3).avgSentenceLength);
  assert.deepEqual(brief.density, getLevelSpec(3).density);
  assert.deepEqual(brief.tagFocus, ['S', 'T']);
  assert.ok(brief.patternQuota.length > 0);
  assert.deepEqual(buildBrief({ ...base, grades: [grade] }, 0).tagFocus, []);
  assert.deepEqual(buildBrief(base, 0).patternQuota, []);
  assert.ok(describeBrief(brief).includes('平均句长'));
});

test('word status comes from the word\'s own sentence, not from focusWords', () => {
  // Sentence 1 is tagged V (词义错) and sentence 2 is clean. The model's
  // focusWords names the *second* word, which is not what went wrong.
  const passage: AgentPassage = {
    id: 'P03',
    title: 'T3',
    topic: '环境治理与能源转型',
    level: 'L3',
    wordCount: 120,
    passage: 'They **abandon** the plan. The scheme will **radiate** heat.',
    targetWordIds: ['W0001', 'W0002'],
    coverage: [
      { id: 'W0001', word: 'abandon', pos: 'v.', meaning: '放弃', sentence: 1, usage: '谓语' },
      { id: 'W0002', word: 'radiate', pos: 'v.', meaning: '辐射', sentence: 2, usage: '谓语' },
    ],
    sentencePatterns: [],
    selfCheck: [],
    createdAt: '2026-12-03',
  };
  const grade = normalizeGradePayload(
    {
      summary: '',
      confidence: '中',
      sentences: [
        { original: 'They abandon the plan.', userTranslation: '', score: 2, weight: 1, tags: ['V'], problem: '', reference: '' },
        { original: 'The scheme will radiate heat.', userTranslation: '', score: 5, weight: 1, tags: [], problem: '', reference: '' },
      ],
      topIssues: [],
      focusWords: [{ word: 'radiate', note: '注意及物用法' }],
      nextSuggestion: '',
    },
    { id: 'G03', passageId: 'P03', createdAt: '2026-12-03' },
  );

  const outcomes = deriveWordOutcomes(passage, grade, words);
  assert.equal(outcomes.get('W0001')?.weak, true);
  assert.equal(outcomes.get('W0001')?.reason, 'V');
  assert.equal(outcomes.get('W0002')?.weak, false);

  const profile = recordRound({ ...createEmptyAgentProfile(), words }, passage, grade, '2026-12-03');
  // abandon was the word actually mistranslated; radiate was merely "worth noting".
  assert.equal(profile.words[0].status, 'weak');
  assert.equal(profile.words[0].wrongCount, 1);
  assert.equal(profile.words[1].status, 'tested');
  assert.equal(profile.words[1].wrongCount, 0);
});

test('archived passages keep their summary but drop the body', () => {
  const many: AgentPassage[] = Array.from({ length: 7 }, (_, i) => ({
    id: `P0${i + 1}`,
    title: `Passage ${i + 1}`,
    topic: 'topic',
    level: 'L3' as const,
    wordCount: 300,
    passage: `Body ${i + 1} with **abandon** inside.`,
    targetWordIds: [],
    coverage: [],
    sentencePatterns: [],
    selfCheck: [],
    createdAt: '2026-12-03',
  }));

  const trimmed = trimArchivedPassages(many, 5);
  assert.equal(trimmed.length, 7, 'every row survives so history stays resolvable');
  assert.equal(trimmed[0].archived, true);
  assert.equal(trimmed[0].passage, '');
  assert.equal(trimmed[0].title, 'Passage 1');
  assert.equal(trimmed[1].archived, true);
  assert.equal(trimmed[2].archived, undefined);
  assert.ok(trimmed[6].passage.length > 0, 'newest bodies stay intact');
});

test('a persisted round plan resumes mid-round', () => {
  const profile = {
    ...createEmptyAgentProfile(),
    roundPlan: {
      id: 'RP0001',
      level: 'L3' as const,
      targetIds: ['W0001', 'W0002'],
      chunkIds: [['W0001'], ['W0002']],
      cursor: 1,
      brief: {
        level: 'L3' as const,
        avgSentenceLength: [16, 19] as [number, number],
        sentencesPer200: [11, 13] as [number, number],
        density: [8, 9] as [number, number],
        patternQuota: ['非谓语'],
        tagFocus: ['S' as const],
        focusWords: ['abandon'],
      },
      createdAt: '2026-12-03',
    },
  };

  const restored = sanitizeAgentProfile(profile);
  assert.equal(restored.roundPlan?.cursor, 1);
  assert.deepEqual(currentRoundTargetIds(restored.roundPlan), ['W0002']);
  assert.equal(isRoundComplete(restored.roundPlan), false);
});


test('passage validation checks real coverage and sentence length, not the AI self-check claim', () => {
  const body = [
    'They **abandon** the plan and take a bus home after school.',
    'The friends carry a bag with books for the old library.',
    'Each student puts a blue book carefully on the wooden table.',
    'The teacher walks into the room with a stack of cards.',
    'The class reads each card aloud and sorts them by color.',
    'The students bring their books back to the shelf before dinner.',
  ].join(' ');
  const targets = [words[0]];
  const payload = { title: 'The Library', topic: '', passage: body, sentencePatterns: [], selfCheck: [], coverage: [
    { word: 'abandon', pos: 'v.', meaning: '放弃', sentence: 1, usage: '' },
  ] };
  const constraints = { level: 'L0' as const, minWords: 60, maxWords: 91 };
  assert.deepEqual(validateAgentPassage(payload, targets, constraints).difficultyIssues, []);
  const bad = validateAgentPassage({ ...payload, passage: body.replace('**abandon**', 'abandonment'), sentencePatterns: ['倒装或强调'] }, targets, constraints);
  assert.ok(bad.difficultyIssues.some((issue) => issue.includes('70%')));
  assert.ok(bad.difficultyIssues.some((issue) => issue.includes('句式')));
  assert.ok(validateAgentPassage({ ...payload, passage: body.replace('.', ' and continue walking after a very long meeting in the park.') }, targets, constraints)
    .difficultyIssues.some((issue) => issue.includes('单句超过')));
});
