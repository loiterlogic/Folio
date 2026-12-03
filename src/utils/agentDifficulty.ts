import type { AgentErrorTag, AgentLevelStep } from '../types/agent.ts';

export interface AgentDifficultySpec {
  avgSentenceLength: [number, number];
  sentencesPer200: [number, number];
  /** Target-word density for length planning, not a minimum measured hit rate. */
  density: [number, number];
  maxSentenceLength: number;
  maxTargets: number;
  /** The named structures available for practice at this level. */
  patterns: readonly string[];
  tags: readonly AgentErrorTag[];
  guidance: string;
}

const BASIC_TAGS = ['V', 'C', 'M', 'E'] as const;
const L1_TAGS = [...BASIC_TAGS, 'S'] as const;
const L2_TAGS = [...L1_TAGS, 'T', 'R'] as const;
const L3_TAGS = [...L2_TAGS, 'N'] as const;

const L1_PATTERNS = ['定语从句', '状语从句', '比较结构'] as const;
const L2_PATTERNS = [...L1_PATTERNS, '被动语态'] as const;
const L3_PATTERNS = [...L2_PATTERNS, '非谓语'] as const;
const L4_PATTERNS = [...L3_PATTERNS, '名词化与抽象主语', '插入语与破折号'] as const;

/** The same training policy applies to passage planning, generation, and repair. */
export const AGENT_DIFFICULTY: Record<AgentLevelStep, AgentDifficultySpec> = {
  L0: {
    avgSentenceLength: [10, 13],
    sentencesPer200: [16, 20],
    density: [5, 6],
    maxSentenceLength: 18,
    maxTargets: 12,
    patterns: [],
    tags: BASIC_TAGS,
    guidance: '用校园、家庭、购物、出行等熟悉场景写具体、直白的短文；若给定题材抽象，只写它在日常生活中的一个具体例子。只用主动语态的简单句，一句一个信息点，主语和动词紧邻；可用 and 或 but 连接词或短语。不要用从句、复杂非谓语、连续修饰、插入语或倒装。',
  },
  L1: {
    avgSentenceLength: [12, 15],
    sentencesPer200: [14, 17],
    density: [6, 7],
    maxSentenceLength: 21,
    maxTargets: 16,
    patterns: L1_PATTERNS,
    tags: L1_TAGS,
    guidance: '用身边可观察的学习、社区、工作或健康小事写清时序和因果；抽象题材从具体事件切入。仍以简单主动句为主，可用并列、直接比较、单层定语从句（先行词明确）或基本 because/when/if 状语从句；一句至多一个从句。不要嵌套从句，不用被动语态、复杂非谓语、插入语或倒装。',
  },
  L2: {
    avgSentenceLength: [14, 17],
    sentencesPer200: [12, 15],
    density: [7, 8],
    maxSentenceLength: 24,
    maxTargets: 20,
    patterns: L2_PATTERNS,
    tags: L2_TAGS,
    guidance: '用易理解的科普或社会现象写简短说明，先介绍场景，再说明一个原因或结果。可用不嵌套的定语或状语从句、常见被动语态和有明确先行词的指代；一句至多一个从句。不用复杂非谓语、名词化堆叠、插入语或倒装。',
  },
  L3: {
    avgSentenceLength: [16, 19],
    sentencesPer200: [11, 13],
    density: [8, 9],
    maxSentenceLength: 29,
    maxTargets: 26,
    patterns: L3_PATTERNS,
    tags: L3_TAGS,
    guidance: '可对教育、技术或公共生活话题做有事实支撑的说明或短论述，清楚区分观点、例子与结论。可用适量非谓语（逻辑主语明确）和最多两层主从关系，搭配被动或跨句指代时保持主干清楚。不用长插入、刻意抽象化、倒装或强调句。',
  },
  L4: {
    avgSentenceLength: [18, 22],
    sentencesPer200: [9, 11],
    density: [9, 10],
    maxSentenceLength: 34,
    maxTargets: 32,
    patterns: L4_PATTERNS,
    tags: L3_TAGS,
    guidance: '可讨论政策、研究、文化等抽象主题的取舍；用相对正式的分析性书面语，并用例证支撑。可用名词化与抽象主语、非谓语修饰、短插入语或破折号，以及有清晰层次的从句；不要在一句里叠加所有难点。不用倒装或强调句。',
  },
  L5: {
    avgSentenceLength: [22, 26],
    sentencesPer200: [8, 9],
    density: [10, 12],
    maxSentenceLength: 42,
    maxTargets: 38,
    patterns: [...L4_PATTERNS, '倒装或强调'],
    tags: [...L3_TAGS, 'O'],
    guidance: '可用成熟评论或学术说明的语域讨论复杂问题，清楚交代立场、证据、让步和限定条件。可自然采用多层修饰、嵌套从句以及偶尔的倒装或强调句；不能用生僻词、歧义指代或堆叠结构冒充难度。',
  },
};

export function isAgentLevelStep(value: unknown): value is AgentLevelStep {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(AGENT_DIFFICULTY, value);
}

export function getAgentDifficulty(level: unknown): AgentDifficultySpec | undefined {
  return isAgentLevelStep(level) ? AGENT_DIFFICULTY[level] : undefined;
}
