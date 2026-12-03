import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Copy,
  KeyRound,
  LoaderCircle,
  RotateCcw,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type {
  AgentBrief,
  AgentErrorTag,
  AgentGrade,
  AgentLevelStep,
  AgentPassage,
  AgentPassagePayload,
  AgentProfile,
  AgentWordEntry,
} from '../types/agent';
import type { AiSettings } from '../types/ai';
import type { BookId, BookProgress, UserPreferences } from '../types/vocab';
import { BOOK_IDS } from '../utils/studyEngine';
import { WORDBOOK_META, WORDBOOK_WORD_MAPS } from '../data/wordbooks';
import {
  AGENT_CHALLENGE_PASS,
  AGENT_ERROR_TAGS,
  AGENT_LEVEL_STEPS,
  AGENT_PRACTICE_LOW,
  AGENT_TAG_LABELS,
  computeLevelProgress,
  countUntestedWords,
  createEmptyAgentProfile,
  describeBrief,
  findCoverageGaps,
  getLevelSpec,
  getRoundAssessmentText,
  markChunkGenerated,
  markPassageDrafted,
  mergeAgentWords,
  nextAgentGradeId,
  nextAgentPassageId,
  normalizeGradePayload,
  normalizePassagePayload,
  parseWordTable,
  planPassageChunk,
  planPassages,
  recordRound,
  selectPracticeWords,
  splitPassageSentences,
  splitPassageSentencesMarked,
  stripPassageMarkers,
  startRoundPlan,
  suggestNextTopic,
  validateAgentPassage,
} from '../utils/agentRules';
import { generateAgentGrade, generateAgentPassage } from '../utils/aiClient';
import { AGENT_DIFFICULTY } from '../utils/agentDifficulty';
import {
  clearAgentDraft,
  clearAllAgentDrafts,
  loadAgentDraft,
  saveAgentDraft,
} from '../utils/agentDraft';
import { BACK_PRIORITY_PAGE_STEP, useBackHandler } from '../utils/backButton';
import {
  getAgentTaskSnapshot,
  isAgentTaskRunning,
  runAgentTask,
  subscribeAgentTask,
} from '../utils/agentTask';
import { hasDeepSeekApiKey, parsePassageTokens } from '../utils/aiStorage';
import { speakText } from '../utils/speech';
import { CoachBookplate, CoachDialog, CoachEmpty } from './CoachEditorial';
import './CoachEditorial.css';

type AgentStage = 'intake' | 'reading' | 'grading' | 'report';

interface AgentViewProps {
  profile: AgentProfile;
  aiSettings: AiSettings;
  preferences: UserPreferences;
  today: string;
  books: Record<BookId, BookProgress>;
  activeBookId: BookId;
  /** A List handed over from the study page; consumed once on mount. */
  seedList?: { bookId: BookId; listId: string } | null;
  onConsumeSeed?: () => void;
  onChangeProfile: (next: AgentProfile) => void;
  onOpenAiSettings: () => void;
  onNotify: (message: string) => void;
}

type WordSource = 'list' | 'paste';
type GenerationAction = 'practice' | 'challenge' | 'rewrite';

const PRACTICE_VALIDITY = '短文须符合计划档位，目标词覆盖率至少 70%，且不能重复已做过的短文。全轮原文至少 6 句，至少填写 80% 的译文。未作答计 0 分；不符合条件或批改无法与原句对应，只练习、不计等级。';

/** Explicit slots belong to the plan, not to whichever passage was opened in history. */
function getPendingPassage(profile: AgentProfile): AgentPassage | null {
  const plan = profile.roundPlan;
  const latest = profile.passages.at(-1);
  if (plan && plan.cursor < 1) return null;
  const currentId = plan?.passageIds?.[plan.cursor - 1];
  const pending = plan?.passageIds
    ? profile.passages.find((item) => item.id === currentId)
    : latest;
  if (!pending || pending.archived || profile.grades.some((item) => item.passageId === pending.id)) return null;
  if (pending.training && (!plan || pending.training.planId !== plan.id || pending.training.chunkIndex !== plan.cursor - 1)) return null;
  return pending;
}

const TAG_STYLES: Record<AgentErrorTag, string> = {
  V: 'bg-[#FDF0EE] dark:bg-[#351D1B] text-[#B42318] dark:text-[#F49C96]',
  C: 'bg-[#FBF2E6] dark:bg-[#2F2316] text-[#8A5A1A] dark:text-[#E5B067]',
  S: 'bg-[#EAF4EF] dark:bg-[#1B3128] text-[#124938] dark:text-[#6EC49F]',
  N: 'bg-[#EAF0F7] dark:bg-[#1A2530] text-[#28506F] dark:text-[#8FBBDD]',
  O: 'bg-[#F1EEF8] dark:bg-[#241F31] text-[#4B3A78] dark:text-[#B7A6E8]',
  R: 'bg-[#EEF5EC] dark:bg-[#1D2A1B] text-[#3C6B36] dark:text-[#A2CF9A]',
  T: 'bg-[#F6F0E9] dark:bg-[#2B241C] text-[#7A5327] dark:text-[#D9B489]',
  M: 'bg-[#F7EFEF] dark:bg-[#2E2020] text-[#8C3A3A] dark:text-[#E0A2A2]',
  E: 'bg-[#F0F0EC] dark:bg-[#232523] text-[#4A514E] dark:text-[#B6BDB9]',
};

const COACH_STEPS = [
  { stage: 'intake', number: '01', label: '词表' },
  { stage: 'reading', number: '02', label: '短文' },
  { stage: 'report', number: '03', label: '讲评' },
] as const;

const SAMPLE_TABLE = `1. abandon v. 放弃；抛弃
2. abstract adj. 抽象的
3. compensate v. 补偿；弥补
4. deliberate adj. 故意的；深思熟虑的
5. eliminate v. 消除；淘汰`;

export const AgentView: React.FC<AgentViewProps> = ({
  profile,
  aiSettings,
  preferences,
  today,
  books,
  activeBookId,
  seedList,
  onConsumeSeed,
  onChangeProfile,
  onOpenAiSettings,
  onNotify,
}) => {
  const configured = hasDeepSeekApiKey(aiSettings);
  const levelProgress = useMemo(() => computeLevelProgress(profile), [profile]);
  const pendingWords = useMemo(() => selectPracticeWords(profile), [profile]);
  const untestedCount = countUntestedWords(profile);
  const latestGrade = profile.grades.at(-1) ?? null;
  const latestGradedPassage = latestGrade ? profile.passages.find((item) => item.id === latestGrade.passageId) : null;
  const roundPlan = profile.roundPlan;
  const pendingPassage = getPendingPassage(profile);

  const [stage, setStage] = useState<AgentStage>(pendingPassage ? 'reading' : latestGrade ? 'report' : 'intake');
  const [source, setSource] = useState<WordSource>('list');
  const [pickerBookId, setPickerBookId] = useState<BookId>(activeBookId);
  const [pickedListId, setPickedListId] = useState<string | null>(
    seedList?.listId ?? null,
  );
  const [showListPicker, setShowListPicker] = useState(false);
  const [showLevelSheet, setShowLevelSheet] = useState(false);
  const [rawTable, setRawTable] = useState('');
  const [parseInfo, setParseInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [passage, setPassage] = useState<AgentPassage | null>(pendingPassage ?? latestGradedPassage ?? null);
  const [grade, setGrade] = useState<AgentGrade | null>(pendingPassage ? null : latestGrade);
  /** One entry per passage sentence; index matches `sentences`. */
  const [translations, setTranslations] = useState<string[]>(
    () => loadAgentDraft(passage?.id),
  );
  const [showCoverage, setShowCoverage] = useState(false);
  const [showReference, setShowReference] = useState(false);
  const [copied, setCopied] = useState(false);
  const [repairNote, setRepairNote] = useState<string | null>(null);
  const fieldId = useId();
  const sectionRef = useRef<HTMLElement>(null);
  const syncedResult = useRef({ pending: pendingPassage, grade: latestGrade });

  const goToStage = (next: AgentStage, focusContent = false) => {
    setStage(next);
    window.scrollTo({ top: 0 });
    if (focusContent) {
      window.requestAnimationFrame(() => sectionRef.current?.focus({ preventScroll: true }));
    }
  };

  // The request itself lives in the module-level task registry, so switching
  // tabs no longer cancels it: this component just mirrors the shared state.
  const [task, setTask] = useState(getAgentTaskSnapshot);
  useEffect(() => subscribeAgentTask(() => setTask(getAgentTaskSnapshot())), []);
  const busy = task.busy;

  useEffect(() => {
    if (task.error) setError(task.error);
  }, [task.error]);

  useEffect(() => {
    // When a background task finishes after a remount, adopt the new profile
    // result without switching away from history on unrelated renders.
    const previous = syncedResult.current;
    syncedResult.current = { pending: pendingPassage, grade: latestGrade };
    if (pendingPassage && pendingPassage !== previous.pending) {
      setPassage(pendingPassage);
      setGrade(null);
      setTranslations(loadAgentDraft(pendingPassage.id));
      setShowCoverage(false);
      setShowReference(false);
      setStage('reading');
    } else if (latestGrade && latestGrade !== previous.grade) {
      setPassage(latestGradedPassage ?? null);
      setGrade(latestGrade);
      setShowReference(true);
      setStage('report');
    }
  }, [latestGrade, latestGradedPassage, pendingPassage]);

  // A List handed over from the study page preselects itself and starts the round.
  useEffect(() => {
    if (!seedList) return;
    setSource('list');
    setPickerBookId(seedList.bookId);
    setPickedListId(seedList.listId);
    setStage('intake');
    onConsumeSeed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedList?.bookId, seedList?.listId]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const pickerProgress = books[pickerBookId] ?? books[activeBookId];
  const defaultList = useMemo(() => {
    const lists = pickerProgress?.lists ?? [];
    return (
      lists.find((list) => list.status === 'unlearned' && list.wordIds.length > 0) ??
      lists.find((list) => list.wordIds.length > 0) ??
      null
    );
  }, [pickerProgress]);

  const pickedList = useMemo(() => {
    if (!pickedListId) return defaultList;
    return pickerProgress?.lists.find((list) => list.id === pickedListId) ?? defaultList;
  }, [pickerProgress, pickedListId, defaultList]);

  const pickedListWords = useMemo(() => {
    if (!pickedList) return [];
    const map = WORDBOOK_WORD_MAPS[pickerBookId];
    return pickedList.wordIds
      .map((id) => map.get(id))
      .filter((word): word is NonNullable<typeof word> => Boolean(word));
  }, [pickedList, pickerBookId]);

  /** Preview the same pool the ordinary plan will use, including overflow. */
  const statusByWord = new Map(profile.words.map((word) => [word.word.toLowerCase(), word.status]));
  const listWords = [...new Set(pickedListWords.map((word) => word.word.trim().toLowerCase()))];
  const newListWordCount = listWords.filter((word) => !statusByWord.has(word) || statusByWord.get(word) === 'new').length;
  const sourceWordCount = source === 'list'
    ? newListWordCount || listWords.length
    : profile.words.filter((word) => word.status === 'new').length || pendingWords.length;
  const previewPlan = planPassages(sourceWordCount, profile.levelIndex);
  const planKind = roundPlan?.kind ?? 'practice';
  const planLevel = roundPlan?.level ?? levelProgress.current.id;
  const planLevelIndex = AGENT_LEVEL_STEPS.indexOf(planLevel);
  const roundIndex = roundPlan
    ? Math.min(pendingPassage ? roundPlan.cursor : roundPlan.cursor + 1, roundPlan.chunkIds.length)
    : 0;
  const activeChunkSize = roundPlan?.chunkIds[roundIndex - 1]?.length ?? 0;
  const displayedSize = roundPlan ? planPassageChunk(activeChunkSize, planLevelIndex) : previewPlan;
  const plannedPassageCount = roundPlan?.chunkIds.length ?? previewPlan.passages;
  const challengeHasTargets = sourceWordCount > 0 || profile.words.length > 0;
  const canOfferChallenge = !roundPlan && Boolean(levelProgress.next && levelProgress.challengeUnlocked);
  const passageGrade = passage ? profile.grades.find((item) => item.passageId === passage.id) : undefined;
  const reportedPassage = grade ? profile.passages.find((item) => item.id === grade.passageId) : null;
  const reportedRound = grade ? profile.rounds.find((item) => item.gradeId === grade.id) : undefined;
  const recordedAssessment = reportedRound?.assessment;
  const reportedPlanId = reportedPassage?.training?.planId;
  const settledAssessment = recordedAssessment?.status === 'in-progress' && reportedPlanId
    ? [...profile.rounds].reverse().find((item) => item.assessment && item.assessment.status !== 'in-progress'
      && profile.passages.some((article) => article.id === item.passageId && article.training?.planId === reportedPlanId))?.assessment
    : undefined;
  const assessment = settledAssessment ?? recordedAssessment;
  const passageKind = passage?.training?.planId === roundPlan?.id && passage?.training
    ? planKind
    : profile.rounds.find((item) => item.passageId === passage?.id)?.assessment?.kind ?? 'practice';
  const difficultyIssues = passage?.training?.difficultyIssues ?? [];
  const isPendingOnScreen = Boolean(passage && pendingPassage?.id === passage.id);
  const canRewrite = isPendingOnScreen && Boolean(roundPlan && activeChunkSize <= AGENT_DIFFICULTY[planLevel].maxTargets);

  /** Marked sentences for the reading rows (highlights survive per row). */
  const markedSentences = useMemo(
    () => (passage ? splitPassageSentencesMarked(passage.passage) : []),
    [passage],
  );

  /** Plain sentences for grading and word counts. */
  const sentences = useMemo(
    () => (passage ? splitPassageSentences(passage.passage) : []),
    [passage],
  );

  const coverageGaps = useMemo(() => {
    if (!passage) return [];
    const targets = profile.words.filter((word) => passage.targetWordIds.includes(word.id));
    if (passage.missedWordIds) return targets.filter((word) => passage.missedWordIds?.includes(word.id));
    return findCoverageGaps(passage.passage, passage.coverage, targets);
  }, [passage, profile.words]);
  const missedIds = new Set(passage?.missedWordIds ?? coverageGaps.map((word) => word.id));
  const verifiedCoverage = passage?.coverage.filter((row, index, rows) =>
    !missedIds.has(row.id) && rows.findIndex((item) => item.id === row.id) === index) ?? [];

  const handleImport = () => {
    const result = parseWordTable(rawTable);
    if (result.words.length === 0) {
      setError(result.warnings[0] ?? '没有识别出词条');
      setParseInfo(null);
      return;
    }
    const merged = mergeAgentWords(profile, result.words);
    onChangeProfile(merged.profile);
    setError(null);
    setParseInfo(
      [
        `识别 ${result.words.length} 词：新增 ${merged.added}，已存在 ${merged.existing}。`,
        ...result.warnings,
      ].join(' '),
    );
    setRawTable('');
    onNotify(`已录入 ${merged.added} 个新词`);
  };

  /**
   * Resolves the target words for a passage and returns the profile that must
   * carry them. A List picked from the wordbook is merged into the coach's own
   * registry first so it gets global IDs and history like any pasted word.
   */
  const resolveTargets = (): { targets: AgentWordEntry[]; baseProfile: AgentProfile } => {
    if (source === 'list') {
      // The round plan handles the selected tier's per-passage target cap.
      const picked = pickedListWords;
      if (picked.length > 0) {
        const merged = mergeAgentWords(
          profile,
          picked.map((word) => ({ word: word.word, pos: '', meaning: word.meaning })),
        );
        const ids = new Set(listWords);
        const matched = merged.profile.words.filter((word) => ids.has(word.word.toLowerCase()));
        const unpracticed = matched.filter((word) => word.status === 'new');
        return { targets: unpracticed.length > 0 ? unpracticed : matched, baseProfile: merged.profile };
      }
      return { targets: [], baseProfile: profile };
    }

    // Let the round plan split the full new-word pool; otherwise revisit weak words.
    const pool = profile.words.filter((word) => word.status === 'new');
    if (pool.length > 0) return { targets: pool, baseProfile: profile };
    return { targets: selectPracticeWords(profile), baseProfile: profile };
  };

  /** Only a failed difficulty or minimum coverage check triggers a whole-passage rewrite. */
  const requestPassageWithRepair = async (
    targets: AgentWordEntry[],
    options: {
      topic: string;
      level: AgentLevelStep;
      brief: AgentBrief;
      passageIndex: number;
      passageCount: number;
      avoidTopics: string[];
      minWords: number;
      maxWords: number;
      signal: AbortSignal;
    },
  ): Promise<{ payload: AgentPassagePayload; gaps: AgentWordEntry[]; difficultyIssues: string[] } | null> => {
    const call = (mode: 'generate' | 'repair', missed: string[] = [], difficultyIssues?: string[]) =>
      generateAgentPassage(
        {
          settings: aiSettings,
          level: options.level,
          topic: options.topic,
          passageIndex: options.passageIndex,
          passageCount: options.passageCount,
          minWords: options.minWords,
          maxWords: options.maxWords,
          avoidTopics: options.avoidTopics,
          brief: options.brief,
          mode,
          missed,
          difficultyIssues,
          words: targets.map((word) => ({
            id: word.id,
            word: word.word,
            pos: word.pos,
            meaning: word.meaning,
          })),
        },
        { signal: options.signal },
      );
    const evaluate = (value: AgentPassagePayload) => {
      const payload = value && typeof value === 'object' ? value : {
        title: '', topic: '', passage: '', coverage: [], sentencePatterns: [], selfCheck: [],
      };
      return { payload, ...validateAgentPassage(payload, targets, options) };
    };
    const hasBody = (payload: AgentPassagePayload) => splitPassageSentences(payload.passage).length > 0;
    const original = evaluate(await call('generate'));
    if (options.signal.aborted) return null;
    if (original.difficultyIssues.length === 0) return original;

    setRepairNote('首版没有通过难度或覆盖检查，正在自动重写…');
    try {
      const repaired = evaluate(await call('repair', original.gaps.map((word) => word.word), original.difficultyIssues));
      if (options.signal.aborted) return null;
      if (hasBody(repaired.payload) && (!hasBody(original.payload)
        || repaired.difficultyIssues.length < original.difficultyIssues.length
        || (repaired.difficultyIssues.length === original.difficultyIssues.length && repaired.gaps.length < original.gaps.length))) {
        return repaired;
      }
    } catch {
      // A failed rewrite should not discard an otherwise readable first draft.
      if (options.signal.aborted) return null;
    } finally {
      setRepairNote(null);
    }
    if (!hasBody(original.payload)) throw new Error('没有生成可阅读的正文，请重试。');
    return original;
  };

  const openPendingPassage = (pending: AgentPassage) => {
    if (passage?.id !== pending.id) {
      setTranslations(loadAgentDraft(pending.id));
      setShowCoverage(false);
    }
    setPassage(pending);
    setGrade(null);
    setShowReference(false);
    goToStage('reading', true);
  };

  const handleGenerate = async (action: GenerationAction = 'practice') => {
    if (isAgentTaskRunning()) return;
    if (action === 'practice' && pendingPassage) {
      setError(null);
      openPendingPassage(pendingPassage);
      return;
    }
    if (action === 'challenge' && !canOfferChallenge) return;
    if (action === 'rewrite' && (!canRewrite || !roundPlan || !pendingPassage)) return;
    if (!configured) {
      onOpenAiSettings();
      return;
    }
    if (action === 'rewrite' && translatedCount > 0 && !window.confirm('换一篇会清除本篇已填写的译文。继续吗？')) return;

    setError(null);
    const replacing = action === 'rewrite' ? pendingPassage : null;
    let activePlan = roundPlan;
    let baseProfile = profile;
    if (!activePlan) {
      const resolved = resolveTargets();
      const pool = resolved.targets.length > 0 || action !== 'challenge' ? resolved.targets
        : pendingWords.length > 0 ? pendingWords : profile.words;
      if (pool.length === 0) {
        setError(source === 'list' ? '先选一组有词的 List，或改用手动导入。' : '暂无可练的词，请先录入词表。');
        goToStage('intake', true);
        return;
      }
      baseProfile = resolved.baseProfile;
      try {
        activePlan = startRoundPlan(baseProfile, pool, today, action === 'challenge' ? 'challenge' : 'practice');
      } catch (err) {
        setError(err instanceof Error ? err.message : '暂时无法开始本轮训练。');
        return;
      }
    }

    const chunkIndex = replacing ? activePlan.cursor - 1 : activePlan.cursor;
    const targetIds = activePlan.chunkIds[chunkIndex];
    const byId = new Map(baseProfile.words.map((word) => [word.id, word]));
    const targets = (targetIds ?? []).flatMap((id) => {
      const word = byId.get(id);
      return word ? [word] : [];
    });
    if (!targetIds || targets.length === 0 || targets.length !== targetIds.length) {
      setError('当前训练计划缺少可生成的短文或词条，请回到词表查看训练计划。');
      return;
    }

    const level = activePlan.level;
    const brief = activePlan.brief;
    const topic = suggestNextTopic(profile, level);
    const sized = planPassageChunk(targets.length, AGENT_LEVEL_STEPS.indexOf(level));
    const result = await runAgentTask('passage', (signal) =>
      requestPassageWithRepair(targets, {
        topic,
        level,
        brief,
        passageIndex: chunkIndex + 1,
        passageCount: activePlan.chunkIds.length,
        avoidTopics: profile.passages.slice(-3).map((item) => item.topic),
        ...sized,
        signal,
      }),
    );
    if (!result.ok || !result.value) return;

    const { payload, gaps, difficultyIssues } = result.value;
    const created = normalizePassagePayload(payload, targets, {
      id: replacing?.id ?? nextAgentPassageId(baseProfile),
      level,
      topic: typeof payload.topic === 'string' && payload.topic.trim() ? payload.topic : topic,
      createdAt: today,
    });
    created.missedWordIds = gaps.map((word) => word.id);
    created.training = { planId: activePlan.id, chunkIndex, difficultyIssues };

    const savedPlan = replacing ? activePlan : markChunkGenerated(activePlan);
    const passageIds = savedPlan.passageIds?.slice();
    if (passageIds) passageIds[chunkIndex] = created.id;
    const nextProfile = markPassageDrafted({
      ...baseProfile,
      passages: replacing
        ? baseProfile.passages.map((item) => item.id === replacing.id ? created : item)
        : [...baseProfile.passages, created],
      roundPlan: passageIds ? { ...savedPlan, passageIds } : savedPlan,
    }, created);

    onChangeProfile(nextProfile);
    setPassage(created);
    setGrade(null);
    setTranslations(loadAgentDraft(created.id));
    setShowCoverage(false);
    setShowReference(false);
    goToStage('reading', true);
  };

  const handleSubmit = async () => {
    if (!passage || passageGrade || pendingPassage?.id !== passage.id || isAgentTaskRunning()) return;
    const expected = sentences.map((original, index) => ({
      original,
      userTranslation: translations[index]?.trim() ?? '',
    }));
    if (!expected.some((row) => row.userTranslation)) {
      setError('请至少填写一句译文再提交。');
      return;
    }

    setError(null);
    setStage('grading');
    const result = await runAgentTask('grade', (signal) =>
      generateAgentGrade(
        {
          settings: aiSettings,
          level: passage.level,
          passage: stripPassageMarkers(passage.passage),
          coverage: passage.coverage.map((row) => ({ word: row.word, meaning: row.meaning })),
          sentences: expected,
        },
        { signal },
      ).then((payload) => {
        if (signal.aborted) return null;
        return normalizeGradePayload(payload ?? {
          sentences: [], summary: '', confidence: '', topIssues: [], focusWords: [], nextSuggestion: '',
        }, {
          id: nextAgentGradeId(profile),
          passageId: passage.id,
          createdAt: today,
        }, expected);
      }),
    );
    if (!result.ok || !result.value) {
      setStage('reading');
      return;
    }

    const created = result.value;
    onChangeProfile(recordRound(profile, passage, created, today));
    // The grade now owns these translations; the editable draft is stale.
    clearAgentDraft(passage.id);
    setGrade(created);
    setShowReference(true);
    goToStage('report', true);
  };

  const handleAbandonChallenge = () => {
    if (roundPlan?.kind !== 'challenge' || isAgentTaskRunning()) return;
    if (!window.confirm('退出本次挑战？未提交的译文会清除，不扣进度，也不改变等级。')) return;
    onChangeProfile({
      ...profile,
      roundPlan: null,
      words: profile.words.map((word) => word.status === 'drafted' && pendingPassage && word.firstPassageId === pendingPassage.id
        ? { ...word, status: 'new', firstPassageId: null }
        : word),
    });
    clearAgentDraft(passage?.id);
    setPassage(latestGradedPassage ?? null);
    setGrade(latestGrade);
    setTranslations([]);
    setError(null);
    goToStage('intake', true);
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const handleReset = () => {
    if (!window.confirm('清空教练档案（词库、短文、批改记录）？学习进度不受影响。')) return;
    onChangeProfile(createEmptyAgentProfile());
    clearAllAgentDrafts();
    setPassage(null);
    setGrade(null);
    setTranslations([]);
    setStage('intake');
    setParseInfo(null);
  };

  const visibleStage = stage === 'grading' ? 'reading' : stage;

  /**
   * Android back inside the coach walks the stages backwards: report → reading
   * → intake, then releases the press so the tab bar / app exit can take it.
   * Translations survive the step because they are persisted per passage.
   */
  useBackHandler(visibleStage !== 'intake', () => {
    if (visibleStage === 'report') {
      goToStage(passage && !passage.archived ? 'reading' : 'intake', true);
      return true;
    }
    goToStage('intake', true);
    return true;
  }, BACK_PRIORITY_PAGE_STEP);
  const translatedCount = passageGrade
    ? passageGrade.sentences.filter((row) => row.userTranslation.trim()).length
    : translations.filter((line) => line?.trim()).length;
  const generationStatus = repairNote ?? '正在生成短文…';
  const busyStatus = task.kind === 'grade' ? '正在批改译文…' : generationStatus;
  const pointsProgress = `${levelProgress.points}/${levelProgress.required}`;
  const challengeName = levelProgress.next?.id;
  const challengeButton = canOfferChallenge && (
    <button
      type="button"
      onClick={() => void handleGenerate('challenge')}
      disabled={busy || !configured || !challengeHasTargets}
      className="coach-button coach-button--quiet"
    >
      <ArrowRight size={16} aria-hidden="true" />开始 {challengeName} 晋级挑战
    </button>
  );
  const abandonChallengeButton = planKind === 'challenge' && (
    <button type="button" onClick={handleAbandonChallenge} disabled={busy} className="coach-button coach-button--quiet">
      退出挑战
    </button>
  );
  const generateLabel = pendingPassage ? `继续第 ${roundIndex} / ${plannedPassageCount} 篇`
    : roundPlan ? `生成第 ${roundIndex} / ${plannedPassageCount} 篇` : '生成本档训练短文';

  return (
    <div className="coach-page">
      <header className="coach-bar">
        <div className="coach-masthead">
          <BookOpen size={17} strokeWidth={1.7} aria-hidden="true" />
          <h1>短文教练</h1>
        </div>
        <button
          type="button"
          onClick={() => setShowLevelSheet(true)}
          aria-label={`查看等级详情，当前 ${levelProgress.current.id}`}
          aria-haspopup="dialog"
          className="coach-level"
        >
          <span className="coach-level-label">当前等级</span>
          <strong>{levelProgress.current.id}</strong>
          <ChevronRight size={14} aria-hidden="true" />
        </button>
      </header>

      <main className="coach-main">
        <nav aria-label="训练阶段" className="coach-rail">
          {COACH_STEPS.map(({ stage: step, label, number }) => (
            <button
              key={step}
              type="button"
              aria-current={visibleStage === step ? 'step' : undefined}
              onClick={() => goToStage(step)}
            >
              <span className="coach-rail-number" aria-hidden="true">{number}</span>
              {label}
            </button>
          ))}
        </nav>

        <div role="status" className="sr-only">{busy ? busyStatus : ''}</div>
        <section key={visibleStage} ref={sectionRef} tabIndex={-1} className="coach-stage" aria-label={COACH_STEPS.find((step) => step.stage === visibleStage)?.label}>
          {stage === 'intake' && (
            <section className="coach-cover">
              <div className="coach-cover-inner">
                <p className="coach-kicker" lang="en">Folio / Reading Lab</p>
                <h2>在短文里<br />读懂生词</h2>
                <p>用正在背的词读一篇英文，再逐句写下自己的译文。</p>
              </div>
              <CoachBookplate />
            </section>
          )}

          {!configured && (
            <section className="coach-setup">
              <span className="coach-setup-icon"><KeyRound size={19} aria-hidden="true" /></span>
              <div className="coach-setup-copy">
                <h2>先连接 AI 引擎</h2>
                <p>连接 DeepSeek 后就能生成短文、批改译文。也可以先挑好本轮要练的词。</p>
              </div>
              <button type="button" className="coach-button coach-button--setup" onClick={onOpenAiSettings}>
                去配置<ArrowRight size={15} aria-hidden="true" />
              </button>
            </section>
          )}

          {stage === 'intake' && (
            <>
              <section className="coach-panel">
                <div className="coach-heading">
                  <div>
                    <p className="coach-kicker">01 / 本轮准备</p>
                    <h2 className="coach-section-title">选一组词</h2>
                  </div>
                  <span className="coach-caption">词库 {profile.words.length} 词</span>
                </div>
                <div className="coach-source" role="group" aria-label="词表来源">
                  <button type="button" aria-pressed={source === 'list'} onClick={() => setSource('list')}>
                    <BookOpen size={16} aria-hidden="true" />从词书选
                  </button>
                  <button type="button" aria-pressed={source === 'paste'} onClick={() => setSource('paste')}>
                    <ClipboardList size={16} aria-hidden="true" />手动导入
                  </button>
                </div>

                {source === 'list' ? (
                  <>
                    <div className="coach-books" role="group" aria-label="选择词书">
                      {BOOK_IDS.map((bookId) => (
                        <button
                          key={bookId}
                          type="button"
                          aria-pressed={pickerBookId === bookId}
                          onClick={() => {
                            setPickerBookId(bookId);
                            setPickedListId(null);
                          }}
                        >
                          {WORDBOOK_META[bookId].shortName}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowListPicker(true)}
                      aria-label={pickedList ? `选择要练的 List，当前 List ${pickedList.listNumber}` : '选择要练的 List'}
                      aria-haspopup="dialog"
                      className="coach-list-pick"
                    >
                      <span>
                        <strong>{pickedList ? `List ${pickedList.listNumber}` : '选择 List'}</strong>
                        <span>
                          {pickedList
                            ? `${pickedListWords.length} 词 · ${pickedList.status === 'learned' ? '已学' : '未学'}`
                            : '尚未选定词组'}
                        </span>
                      </span>
                      <ChevronRight size={19} aria-hidden="true" />
                    </button>
                    {!pickedList && (
                      <p className="coach-body-muted">
                        这本词书还没有可练的 List。可先换一本词书、手动导入，或在首页设置每日计划。
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <div className="coach-field">
                      <label htmlFor={`${fieldId}-words`}>粘贴词表</label>
                      <textarea
                        id={`${fieldId}-words`}
                        value={rawTable}
                        onChange={(event) => setRawTable(event.target.value)}
                        rows={5}
                        spellCheck={false}
                        aria-describedby={`${fieldId}-words-help`}
                        placeholder={SAMPLE_TABLE}
                      />
                      <p id={`${fieldId}-words-help`} className="coach-caption">每行一词，可附词性和释义。</p>
                    </div>
                    <div className="coach-actions">
                      <button type="button" className="coach-button coach-button--primary" onClick={handleImport} disabled={busy || !rawTable.trim()}>
                        录入词表
                      </button>
                      <button type="button" className="coach-button coach-button--quiet" onClick={() => setRawTable(SAMPLE_TABLE)}>
                        填入示例
                      </button>
                    </div>
                  </>
                )}
                {parseInfo && <p role="status" className="coach-note coach-note--positive">{parseInfo}</p>}
                {error && <p role="alert" className="coach-note coach-note--error">{error}</p>}
              </section>

              <section className="coach-panel">
                <div className="coach-heading">
                  <div>
                    <h2 className="coach-section-title">本轮训练计划</h2>
                    <p className="coach-body-muted">当前等级 {levelProgress.current.id} · {planKind === 'challenge' ? '挑战档位' : '训练档位'} {planLevel}</p>
                  </div>
                  <span className="coach-caption">
                    {roundPlan ? `本轮共 ${roundPlan.targetIds.length} 词`
                      : source === 'list' ? `本组 ${sourceWordCount} 词` : `待练 ${untestedCount} / ${profile.words.length}`}
                  </span>
                </div>
                {(roundPlan || sourceWordCount > 0) && (
                  <dl className="coach-stats">
                    {[
                      { label: '本轮篇数', value: `${plannedPassageCount} 篇` },
                      { label: roundPlan ? '本篇英文词数' : '预计单篇词数', value: `${displayedSize.minWords}–${displayedSize.maxWords}` },
                      { label: roundPlan ? '本篇目标词' : '目标密度', value: roundPlan ? `${activeChunkSize} 词` : `${previewPlan.densityPct}%` },
                    ].map(({ label, value }) => (
                      <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
                    ))}
                  </dl>
                )}
                {!roundPlan && sourceWordCount > 0 && previewPlan.note && <p className="coach-note">{previewPlan.note}</p>}
                {roundPlan && (
                  <>
                    <p className="coach-note coach-note--positive">
                      <strong>进行中：第 {roundIndex} / {plannedPassageCount} 篇{pendingPassage ? '待批改' : '待生成'}</strong>
                      {plannedPassageCount > 1 && <><br />完成全部短文后，本轮才结算一次等级进度。</>}
                    </p>
                    <ul className="coach-chip-list">
                      {describeBrief(roundPlan.brief).split('\n').map((line) => <li key={line}>{line}</li>)}
                    </ul>
                  </>
                )}
                {challengeName && (
                  <div className="coach-level-progress">
                    <p className="coach-body-muted">
                      晋级进度 <strong>{pointsProgress}</strong> · {levelProgress.challengeUnlocked
                        ? `${challengeName} 挑战已解锁${roundPlan && planKind !== 'challenge' ? '，完成当前训练后可开始' : ''}`
                        : `积满 ${levelProgress.required} 点解锁 ${challengeName} 挑战`}
                    </p>
                    <progress className="coach-progress" max={levelProgress.required} value={levelProgress.points} aria-label="晋级挑战解锁进度" />
                  </div>
                )}
                {canOfferChallenge && <p className="coach-body-muted">{challengeHasTargets
                  ? `挑战使用 ${challengeName} 新短文，仅 1 篇，有效得分达到 ${AGENT_CHALLENGE_PASS} 分即可晋级。`
                  : '先选择 List 或录入词表，再开始挑战。'}</p>}
                <p className="coach-footnote">{PRACTICE_VALIDITY}</p>
                <div className="coach-actions coach-report-actions">
                  <button
                    type="button"
                    onClick={() => void handleGenerate()}
                    disabled={busy || (!pendingPassage && !configured) || (!roundPlan && !pendingPassage && sourceWordCount === 0)}
                    className="coach-button coach-button--primary"
                  >
                    {busy ? <LoaderCircle size={16} className="coach-spinner" aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />}
                    {busy ? busyStatus : generateLabel}
                  </button>
                  {challengeButton}
                  {abandonChallengeButton}
                </div>
              </section>

              {source === 'paste' && profile.words.length > 0 && (
                <section className="coach-panel">
                  <div className="coach-heading">
                    <h2 className="coach-section-title">词库</h2>
                    <span className="coach-caption">按录入顺序</span>
                  </div>
                  <ul className="coach-row-list coach-scroll">
                    {profile.words.slice(-80).reverse().map((word) => (
                      <li className="coach-data-row" key={word.id}>
                        <span className="coach-caption">{word.id}</span>
                        <div className="coach-row-copy">
                          <strong lang="en">{word.word}</strong>
                          <p className="coach-caption">{word.meaning}</p>
                        </div>
                        <span className="coach-tag">{word.status === 'new' ? '待练' : word.status === 'weak' ? '薄弱' : '已练'}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}

          {visibleStage === 'reading' && (
            !passage ? (
              <CoachEmpty
                chapter="02"
                title="还没有短文"
                description={busy && task.kind === 'passage' ? generationStatus : '选好一组词，生成第一篇练习。正文会高亮目标词，每句话下方都留了译文栏。'}
                actionLabel="返回选词"
                onAction={() => goToStage('intake', true)}
              />
            ) : passage.archived ? (
              <CoachEmpty
                chapter="02"
                title="这篇正文已归档"
                detail={<p className="coach-caption">{passage.title} · {passage.topic} · {passage.level}</p>}
                description="仅保留最近 5 篇正文，更早的批改和得分仍可在「讲评」中回看。"
                actionLabel="去生成新短文"
                onAction={() => goToStage('intake', true)}
              />
            ) : (
              <>
                <article className="coach-panel coach-manuscript" aria-labelledby={`${fieldId}-passage-title`}>
                  <header className="coach-manuscript-head">
                    <div className="coach-heading">
                      <p className="coach-kicker">02 / 英文短文</p>
                      <button
                        type="button"
                        onClick={() => speakText(passage.passage.replace(/\*\*/g, ''), {
                          accent: preferences.accent,
                          rate: preferences.speechRate,
                        })}
                        className="coach-button coach-button--icon"
                        aria-label="朗读短文"
                      >
                        <Volume2 size={20} aria-hidden="true" />
                      </button>
                    </div>
                    <h2 id={`${fieldId}-passage-title`} lang="en">{passage.title}</h2>
                    <p className="coach-passage-meta">
                      {passage.topic && <span>{passage.topic}</span>}
                      <span>{passageKind === 'challenge' ? '挑战档位' : '训练档位'} {passage.level}</span>
                      <span>{passage.wordCount} 词</span>
                      {isPendingOnScreen && roundPlan && plannedPassageCount > 1 && <span>第 {roundIndex} / {plannedPassageCount} 篇</span>}
                    </p>
                  </header>
                  <div className="coach-reading-intro">
                    <h3>逐句翻译</h3>
                    <p className="coach-body-muted">{passageGrade ? '本篇已提交。你可以回看原文和自己的译文。' : '高亮是本篇目标词。先写自己的理解，提交后再对照参考译文。'}</p>
                    {difficultyIssues.length > 0 && (
                      <div className="coach-note coach-reading-note">
                        <strong>仅练习，不计等级</strong>
                        <p>{difficultyIssues.join('；')}。</p>
                      </div>
                    )}
                  </div>
                  <ol className="coach-sentence-list" aria-label="逐句翻译">
                    {markedSentences.map((marked, index) => {
                      const plain = stripPassageMarkers(marked);
                      const value = passageGrade?.sentences[index]?.userTranslation ?? translations[index] ?? '';
                      const originalId = `${fieldId}-sentence-${index}`;
                      const translationId = `${fieldId}-translation-${index}`;
                      return (
                        <li key={`${index}-${plain.slice(0, 24)}`} className="coach-sentence">
                          <span className="coach-margin-number" aria-hidden="true">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <div className="coach-sentence-content">
                            <p id={originalId} lang="en" className="coach-original">
                              {parsePassageTokens(marked).map((token, tokenIndex) =>
                                token.highlighted
                                  ? <mark key={tokenIndex}>{token.text}</mark>
                                  : <React.Fragment key={tokenIndex}>{token.text}</React.Fragment>,
                              )}
                            </p>
                            <div className="coach-field">
                              <label htmlFor={translationId}>第 {index + 1} 句译文</label>
                              <textarea
                                id={translationId}
                                aria-describedby={originalId}
                                value={value}
                                onChange={(event) => {
                                  const next = [...translations];
                                  next[index] = event.target.value;
                                  setTranslations(next);
                                  // Persist on every keystroke: the WebView is
                                  // killed without warning when the user swipes
                                  // the app away, so in-memory state is lost.
                                  saveAgentDraft(passage?.id, next);
                                }}
                                readOnly={Boolean(passageGrade) || !isPendingOnScreen || busy}
                                rows={2}
                                placeholder="写下你的译文…"
                              />
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </article>

                <section className="coach-panel">
                  <div className="coach-heading">
                    <h2 className="coach-section-title">{passageGrade ? '本篇记录' : '交卷前'}</h2>
                    <span className="coach-caption">已写 {translatedCount} / {sentences.length} 句</span>
                  </div>
                  {sentences.length > 0 && (
                    <progress className="coach-progress" max={sentences.length} value={translatedCount} aria-label="译文填写进度" />
                  )}
                  <div className="coach-actions">
                    <button
                      type="button"
                      onClick={() => setShowCoverage((value) => !value)}
                      aria-expanded={showCoverage}
                      aria-controls={`${fieldId}-coverage`}
                      className="coach-button coach-button--quiet"
                    >
                      覆盖 {verifiedCoverage.length} / {passage.targetWordIds.length}
                      <ChevronDown className={`coach-disclosure-icon${showCoverage ? ' is-open' : ''}`} size={15} aria-hidden="true" />
                    </button>
                    {canRewrite && (
                      <button type="button" onClick={() => void handleGenerate('rewrite')} disabled={busy || !configured} className="coach-button coach-button--quiet">
                        <RotateCcw size={15} aria-hidden="true" />换一篇
                      </button>
                    )}
                    {isPendingOnScreen && abandonChallengeButton}
                    <button
                      type="button"
                      onClick={() => void handleCopy(`${passage.title}\n\n${passage.passage.replace(/\*\*/g, '')}`)}
                      aria-label="复制短文"
                      className="coach-button coach-button--quiet"
                    >
                      {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                      {copied ? '已复制' : '复制'}
                    </button>
                    <span role="status" className="sr-only">{copied ? '短文已复制' : ''}</span>
                  </div>
                  <div id={`${fieldId}-coverage`} className="coach-disclosure" hidden={!showCoverage}>
                    {showCoverage && (verifiedCoverage.length ? (
                      <ul className="coach-row-list coach-scroll">
                        {verifiedCoverage.map((row) => (
                          <li key={`${row.id}-${row.word}`} className="coach-data-row">
                            <span className="coach-caption">{row.id}</span>
                            <div className="coach-row-copy">
                              <p><strong lang="en">{row.word}</strong> <span className="coach-caption">{row.pos}</span></p>
                              <p className="coach-caption">{row.meaning}{row.usage ? ` · ${row.usage}` : ''}</p>
                            </div>
                            <span className="coach-caption">第 {row.sentence} 句</span>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="coach-body-muted">本篇没有可显示的覆盖词条。</p>)}
                  </div>
                  {coverageGaps.length > 0 && (
                    <p className="coach-note">
                      还有 {coverageGaps.length} 个目标词没自然用上（{coverageGaps.slice(0, 6).map((word) => word.word).join('、')}
                      {coverageGaps.length > 6 ? ' 等' : ''}）。这些词会留到下一轮，不硬塞进正文。
                    </p>
                  )}
                  {error && <p role="alert" className="coach-note coach-note--error">{error}</p>}
                  {passageGrade ? (
                    <button type="button" onClick={() => { setGrade(passageGrade); goToStage('report', true); }} className="coach-button coach-button--primary coach-button--full">
                      返回本篇讲评
                    </button>
                  ) : isPendingOnScreen && (
                    <>
                      {translatedCount < sentences.length && <p className="coach-footnote">未填写的句子计 0 分。整轮译文填写不足 80% 时，只做练习，不计等级。</p>}
                      <button
                        type="button"
                        onClick={() => void handleSubmit()}
                        disabled={busy || !configured || translatedCount === 0}
                        className="coach-button coach-button--primary coach-button--full"
                      >
                        {busy ? <LoaderCircle size={17} className="coach-spinner" aria-hidden="true" /> : <ClipboardList size={17} aria-hidden="true" />}
                        {busy ? busyStatus : '提交批改'}
                      </button>
                    </>
                  )}
                </section>
              </>
            )
          )}

          {stage === 'report' && (grade ? (
            <>
              <section className="coach-cover coach-scorecard">
                <p className="coach-kicker">03 / 本篇讲评</p>
                {reportedPassage?.title && <h2 className="coach-score-title" lang="en">{reportedPassage.title}</h2>}
                <div className="coach-score-row">
                  <div>
                    <p>本篇得分</p>
                    <p className="coach-score">{grade.aligned === false ? '—' : <>{grade.percent}<span>/ 100</span></>}</p>
                  </div>
                  {(reportedPassage || assessment) && (
                    <div className="coach-verdict">
                      <p>{assessment?.kind === 'challenge' ? '挑战档位' : '训练档位'}</p>
                      <strong>{reportedPassage?.level ?? assessment?.level}</strong>
                    </div>
                  )}
                </div>
                {grade.aligned !== false && grade.summary && <p className="coach-score-summary">{grade.summary}</p>}
                <p className="coach-score-meta">当前等级 {levelProgress.current.id}{challengeName ? ` · 晋级进度 ${pointsProgress}` : ''}</p>
              </section>

              <section className="coach-panel" aria-label="整轮评估">
                <h2 className="coach-section-title">整轮评估</h2>
                <p className={`coach-note${assessment?.status === 'not-counted' || !assessment ? '' : ' coach-note--positive'}`}>
                  {getRoundAssessmentText(assessment) ?? '这是旧版记录，保留本篇讲评，不计入当前晋级进度。'}
                </p>
                {assessment?.status === 'in-progress' && (
                  <p className="coach-body-muted">各篇得分单独显示，整个训练计划只结算一次；请继续完成剩下的短文。</p>
                )}
                {assessment?.status === 'not-counted' && <p className="coach-footnote">{PRACTICE_VALIDITY}</p>}
              </section>

              <section className="coach-panel">
                <h2 className="coach-section-title">错因分布</h2>
                <div className="coach-tags">
                  {AGENT_ERROR_TAGS.filter((tag) => (grade.tagCounts[tag] ?? 0) > 0).map((tag) => (
                    <span key={tag} className={`coach-tag ${TAG_STYLES[tag]}`}>
                      {tag} · {AGENT_TAG_LABELS[tag]} ×{grade.tagCounts[tag]}
                    </span>
                  ))}
                  {AGENT_ERROR_TAGS.every((tag) => (grade.tagCounts[tag] ?? 0) === 0) && (
                    <p className="coach-body-muted">本轮没有命中错因标签。</p>
                  )}
                </div>
                {grade.topIssues.length > 0 && (
                  <ul className="coach-issues">
                    {grade.topIssues.map((issue) => (
                      <li key={issue.tag}>
                        <span className={`coach-tag ${TAG_STYLES[issue.tag]}`}>{issue.tag}</span>
                        <span>{issue.advice}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="coach-panel coach-manuscript">
                <div className="coach-report-heading coach-heading">
                  <h2 className="coach-section-title">逐句批改</h2>
                  <button type="button" onClick={() => setShowReference((value) => !value)} className="coach-button coach-button--quiet">
                    {showReference ? '隐藏参考译文' : '显示参考译文'}
                  </button>
                </div>
                <ol className="coach-sentence-list">
                  {grade.sentences.map((sentence, index) => (
                    <li key={`${sentence.original}-${index}`} className="coach-sentence">
                      <span className="coach-margin-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                      <div className="coach-sentence-content">
                        <div className="coach-tags">
                          <strong className={sentence.score >= 4 ? 'coach-mark-good' : sentence.score >= 3 ? 'coach-mark-mid' : 'coach-mark-low'}>{sentence.score}/5</strong>
                          {sentence.weight === 2 && <span className="coach-tag">核心句 ×2</span>}
                          {sentence.tags.map((tag) => (
                            <span key={tag} title={AGENT_TAG_LABELS[tag]} className={`coach-tag ${TAG_STYLES[tag]}`}>
                              <span aria-hidden="true">{tag}</span><span className="sr-only">{AGENT_TAG_LABELS[tag]}</span>
                            </span>
                          ))}
                        </div>
                        <p className="coach-original" lang="en">{sentence.original}</p>
                        {(sentence.userTranslation || sentence.problem || (showReference && sentence.reference)) && (
                          <dl className="coach-feedback">
                            {sentence.userTranslation && (
                              <div><dt>你的译文</dt><dd>{sentence.userTranslation}</dd></div>
                            )}
                            {sentence.problem && (
                              <div className="coach-mark-mid"><dt>批改建议</dt><dd>{sentence.problem}</dd></div>
                            )}
                            {showReference && sentence.reference && (
                              <div className="coach-feedback-reference"><dt>参考译文</dt><dd>{sentence.reference}</dd></div>
                            )}
                          </dl>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              </section>

              {grade.focusWords.length > 0 && (
                <section className="coach-panel">
                  <h2 className="coach-section-title">本轮重点词</h2>
                  <ol className="coach-row-list">
                    {grade.focusWords.map((item, index) => (
                      <li key={item.word} className="coach-data-row">
                        <span className="coach-caption">{String(index + 1).padStart(2, '0')}</span>
                        <div className="coach-row-copy"><strong lang="en">{item.word}</strong><p className="coach-caption">{item.note}</p></div>
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              {grade.aligned !== false && grade.nextSuggestion && (
                <section className="coach-panel coach-next">
                  <h2 className="coach-section-title">下一轮建议</h2>
                  <p className="coach-body-muted">{grade.nextSuggestion}</p>
                </section>
              )}

              {error && <p role="alert" className="coach-note coach-note--error">{error}</p>}
              <div className="coach-actions coach-report-actions">
                {reportedPassage && (
                  <button type="button" onClick={() => { setPassage(reportedPassage); goToStage('reading', true); }} className="coach-button coach-button--quiet">回看本篇</button>
                )}
                <button
                  type="button"
                  onClick={() => void handleGenerate()}
                  disabled={busy}
                  className="coach-button coach-button--primary"
                >
                  {busy ? <LoaderCircle size={16} className="coach-spinner" aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />}
                  {busy ? busyStatus : generateLabel}
                </button>
                {challengeButton}
              </div>
            </>
          ) : (
            <CoachEmpty
              chapter="03"
              title="还没有批改记录"
              description="提交译文后，这里会留下每句的得分、批改建议和参考译文。"
              actionLabel={passage && !passage.archived ? '去翻译' : '返回选词'}
              onAction={() => goToStage(passage && !passage.archived ? 'reading' : 'intake', true)}
            />
          ))}

          {profile.rounds.length > 0 && stage !== 'reading' && (
            <section className="coach-panel">
              <div className="coach-heading">
                <h2 className="coach-section-title">训练档案</h2>
                <button type="button" onClick={handleReset} disabled={busy} className="coach-button coach-button--danger">清空档案</button>
              </div>
              <ul className="coach-row-list coach-scroll">
                {[...profile.rounds].reverse().map((round) => {
                  const roundGrade = profile.grades.find((item) => item.id === round.gradeId);
                  const roundPassage = profile.passages.find((item) => item.id === round.passageId);
                  return (
                    <li key={round.id}>
                      <button
                        type="button"
                        onClick={() => {
                          if (!roundGrade) return;
                          setPassage(roundPassage ?? null);
                          setGrade(roundGrade);
                          setShowReference(false);
                          goToStage('report', true);
                        }}
                        disabled={!roundGrade}
                        className="coach-record coach-data-row"
                      >
                        <span className="coach-caption">{round.id}</span>
                        <span className="coach-row-copy">
                          <span lang="en">{roundPassage?.title ?? round.passageId}</span>
                          {roundPassage && <span className="coach-caption"> · {roundPassage.level}{round.assessment?.kind === 'challenge' ? ' 挑战' : ' 训练'}</span>}
                        </span>
                        <span className="coach-mark-good">{roundGrade?.aligned === false ? '仅练习' : `${round.percent} 分`}</span>
                        <ChevronRight size={15} aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {profile.grades.length > 0 && (
            <p className="coach-footnote">
              本篇得分按逐句 5 分制加权；晋级进度只在整轮结束后结算。参考译文仅在提交后显示。
            </p>
          )}
        </section>
      </main>

      {showLevelSheet && (
        <CoachDialog
          label="等级详情"
          title="训练等级"
          description="等级代表短文训练难度，L0 起步，L5 为最高档；不预测考试成绩。"
          onClose={() => setShowLevelSheet(false)}
        >
          <section className="coach-panel coach-level-card">
            <div className="coach-heading">
              <div>
                <p className="coach-kicker">当前等级</p>
                <h3 className="coach-section-title">{levelProgress.current.label}</h3>
              </div>
              <span className="coach-caption">已完成 {levelProgress.rounds} 轮</span>
            </div>
            <p className="coach-body-muted">{levelProgress.current.promise}</p>
            {challengeName && (
              <div className="coach-level-progress">
                <p className="coach-body-muted">晋级进度 <strong>{pointsProgress}</strong> · {challengeName} 挑战{levelProgress.challengeUnlocked ? '已解锁' : '未解锁'}</p>
                <progress className="coach-progress" max={levelProgress.required} value={levelProgress.points} aria-label="晋级挑战解锁进度" />
              </div>
            )}
            <p className="coach-body-muted">{levelProgress.hint}</p>
          </section>
          <section className="coach-level-ladder">
            <h3 className="coach-section-title">等级对照表</h3>
            <ul className="coach-row-list">
              {AGENT_LEVEL_STEPS.map((step, index) => {
                const spec = getLevelSpec(index);
                const isCurrent = step === levelProgress.current.id;
                const isNext = step === levelProgress.next?.id;
                return (
                  <li key={step} className="coach-data-row">
                    <strong className={isCurrent ? 'coach-mark-good' : undefined}>{spec.id}</strong>
                    <div className="coach-row-copy">
                      <p>平均句长 {spec.avgSentenceLength[0]}–{spec.avgSentenceLength[1]} 词</p>
                      <p className="coach-caption">{spec.promise}</p>
                    </div>
                    {(isCurrent || isNext) && <span className="coach-tag">{isCurrent ? '当前' : '下一级'}</span>}
                  </li>
                );
              })}
            </ul>
          </section>
          <p className="coach-body-muted">
            本档有效训练：{levelProgress.targetPercent} 分及以上加 1 点，{AGENT_PRACTICE_LOW}–{levelProgress.targetPercent - 1} 分不变，低于 {AGENT_PRACTICE_LOW} 分减 1 点（最低 0 点），等级不会下降。
            满 {levelProgress.required} 点才可主动挑战下一档；挑战达到 {AGENT_CHALLENGE_PASS} 分即晋一级并重新累计。挑战未通过不扣点，也不降级。
          </p>
          <p className="coach-footnote">{PRACTICE_VALIDITY}</p>
        </CoachDialog>
      )}

      {showListPicker && pickerProgress && (
        <CoachDialog
          label="选择要练的 List"
          title="选择 List"
          description={WORDBOOK_META[pickerBookId].name}
          onClose={() => setShowListPicker(false)}
        >
          {pickerProgress.lists.length === 0 ? (
            <p className="coach-body-muted">这本词书还没有切分出 List，先回首页设定每日计划。</p>
          ) : (
            <ul className="coach-row-list">
              {pickerProgress.lists.map((list) => {
                const active = pickedList?.id === list.id;
                return (
                  <li key={list.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setPickedListId(list.id);
                        setShowListPicker(false);
                      }}
                      aria-pressed={active}
                      className="coach-record coach-data-row"
                    >
                      <div className="coach-row-copy">
                        <strong>List {list.listNumber}</strong>
                        <p className="coach-caption">{list.wordIds.length} 词 · {list.status === 'learned' ? '已学' : '未学'}</p>
                      </div>
                      {active && <Check size={17} aria-hidden="true" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </CoachDialog>
      )}
    </div>
  );
};

export default AgentView;
