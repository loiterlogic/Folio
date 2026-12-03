/**
 * Agent (考研英语短文训练教练) domain types.
 * Rules are adapted from /mnt/shared/20_Study/考研/英一/RULES.md:
 * Natural coverage, level-based length, no reference translation before
 * submission, weighted 5-point sentence scoring, error tags, level ladder.
 */

export type AgentErrorTag = 'V' | 'C' | 'S' | 'N' | 'O' | 'R' | 'T' | 'M' | 'E';

/** Training difficulty, not an exam score prediction. */
export type AgentLevelStep = 'L0' | 'L1' | 'L2' | 'L3' | 'L4' | 'L5';

export type AgentTrainingKind = 'practice' | 'challenge';

export interface AgentLadderState {
  level: AgentLevelStep;
  points: number;
}

export interface AgentRoundAssessment {
  kind: AgentTrainingKind;
  status: 'in-progress' | 'not-counted' | 'practice' | 'unlocked' | 'promoted' | 'not-passed';
  level: AgentLevelStep;
  reason?: string;
  percent?: number;
  pointChange?: -1 | 0 | 1;
}

export type AgentWordStatus = 'new' | 'drafted' | 'tested' | 'mastered' | 'weak';

export interface AgentWordEntry {
  id: string;
  word: string;
  pos: string;
  meaning: string;
  status: AgentWordStatus;
  firstPassageId: string | null;
  wrongCount: number;
}

export interface AgentParsedWord {
  word: string;
  pos: string;
  meaning: string;
}

export interface AgentParseResult {
  words: AgentParsedWord[];
  warnings: string[];
  /** Lines that could not be parsed into a word entry. */
  skipped: string[];
}

export interface AgentPassagePlan {
  passages: number;
  minWords: number;
  maxWords: number;
  wordsPerPassage: number;
  targetPerPassage: number;
  densityPct: number;
  /** True when the current level’s target cap drove the split. */
  capApplied: boolean;
  note: string | null;
}

export interface AgentCoverageRow {
  id: string;
  word: string;
  pos: string;
  meaning: string;
  /** 1-based sentence index inside the passage. */
  sentence: number;
  usage: string;
}

export interface AgentPassage {
  id: string;
  title: string;
  topic: string;
  level: AgentLevelStep;
  wordCount: number;
  /** Passage body with target words wrapped in **double asterisks**. */
  passage: string;
  targetWordIds: string[];
  coverage: AgentCoverageRow[];
  sentencePatterns: string[];
  selfCheck: string[];
  createdAt: string;
  /**
   * True once the body has been trimmed out of the archive to keep
   * localStorage bounded. Scores, tags and graded sentences survive; only the
   * English body and its coverage table are dropped.
   */
  archived?: boolean;
  /** Target ids the generator failed to cover, even after a repair pass. */
  missedWordIds?: string[];
  /** Stable fingerprint retained after the body is archived. */
  textKey?: string;
  training?: {
    planId: string;
    chunkIndex: number;
    difficultyIssues: string[];
  };
}

/**
 * What the next passage must look like, derived from the level ladder plus the
 * previous round's grading. This is what turns `tagCounts` and the level spec
 * into actual generation constraints instead of decoration.
 */
export interface AgentBrief {
  level: AgentLevelStep;
  /** Average sentence length window for the level, in words. */
  avgSentenceLength: [number, number];
  sentencesPer200: [number, number];
  /** Target-word density band, in percent. */
  density: [number, number];
  /** Optional examples of level-appropriate structures. */
  patternQuota: string[];
  /** Top error tags from the previous round, to deliberately exercise. */
  tagFocus: AgentErrorTag[];
  /** Words the learner got wrong last round. */
  focusWords: string[];
}

/**
 * One training round = one batch of words, split into as many passages as the
 * current difficulty requires. Persisted so leaving the page mid-round resumes it.
 */
export interface AgentRoundPlan {
  id: string;
  level: AgentLevelStep;
  /** Every word in the round, in global-ID order. */
  targetIds: string[];
  /** Target ids per passage; `chunkIds.length` is the passage count. */
  chunkIds: string[][];
  /** 0-based index of the passage being generated/graded next. */
  cursor: number;
  kind?: AgentTrainingKind;
  passageIds?: string[];
  brief: AgentBrief;
  createdAt: string;
}

export interface AgentGradeSentence {
  original: string;
  userTranslation: string;
  score: number;
  /** 2 for core sentences (>=2 target words or >=2 clauses), otherwise 1. */
  weight: number;
  tags: AgentErrorTag[];
  problem: string;
  reference: string;
}

export interface AgentTopIssue {
  tag: AgentErrorTag;
  advice: string;
}

export interface AgentFocusWord {
  word: string;
  note: string;
}

export interface AgentGrade {
  id: string;
  passageId: string;
  percent: number;
  verdict: AgentLevelStep;
  confidence: string;
  summary: string;
  sentences: AgentGradeSentence[];
  tagCounts: Record<AgentErrorTag, number>;
  topIssues: AgentTopIssue[];
  focusWords: AgentFocusWord[];
  nextSuggestion: string;
  /** True when grading can be verified against the submitted sentence rows. */
  aligned?: boolean;
  createdAt: string;
}

export interface AgentRound {
  id: string;
  passageId: string;
  gradeId: string;
  percent: number;
  level: AgentLevelStep;
  createdAt: string;
  assessment?: AgentRoundAssessment;
}

export interface AgentProfile {
  version: 1;
  /** Index into AGENT_LEVEL_STEPS. */
  levelIndex: number;
  ladder?: AgentLadderState;
  words: AgentWordEntry[];
  passages: AgentPassage[];
  grades: AgentGrade[];
  rounds: AgentRound[];
  /** Most recent topic, so the next passage avoids repeating it. */
  lastTopic: string | null;
  nextWordId: number;
  /** In-flight multi-passage round, null when the learner is between rounds. */
  roundPlan: AgentRoundPlan | null;
}

export interface AgentPassagePayload {
  title: string;
  topic: string;
  passage: string;
  coverage: Array<{
    word: string;
    pos: string;
    meaning: string;
    sentence: number;
    usage: string;
  }>;
  sentencePatterns: string[];
  selfCheck: string[];
}

export interface AgentGradePayload {
  summary: string;
  confidence: string;
  sentences: Array<{
    index?: number;
    original: string;
    userTranslation: string;
    score: number;
    weight: number;
    tags: AgentErrorTag[];
    problem: string;
    reference: string;
  }>;
  topIssues: Array<{ tag: AgentErrorTag; advice: string }>;
  focusWords: Array<{ word: string; note: string }>;
  nextSuggestion: string;
}
