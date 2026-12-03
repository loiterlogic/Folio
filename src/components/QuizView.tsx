import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpenCheck,
  Eye,
  PenTool,
  RotateCcw,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import type {
  BookId,
  BookProgress,
  QuizMode,
  UserPreferences,
  WordItem,
} from '../types/vocab';
import { WORDBOOK_META, WORDBOOK_WORDS } from '../data/wordbooks';
import {
  buildQuizQuestions,
  buildSpellingHint,
  checkSpellingAnswer,
  MAX_FAMILIARITY,
  MIN_FAMILIARITY,
  parseMeaningSegments,
} from '../utils/studyEngine';
import { speakWord } from '../utils/speech';

interface QuizViewProps {
  bookId: BookId;
  sourceTitle: string;
  targetWords: WordItem[];
  progress: BookProgress;
  preferences: UserPreferences;
  onUpdateFamiliarity: (wordId: string, nextScore: number) => void;
  onBack: () => void;
}

const COUNT_OPTIONS = [10, 20, 40] as const;

export const QuizView: React.FC<QuizViewProps> = ({
  bookId,
  sourceTitle,
  targetWords,
  progress,
  preferences,
  onUpdateFamiliarity,
  onBack,
}) => {
  const bookMeta = WORDBOOK_META[bookId];
  const distractorPool = WORDBOOK_WORDS[bookId];

  const [phase, setPhase] = useState<'setup' | 'active' | 'summary'>('setup');
  const [mode, setMode] = useState<QuizMode>('choice');
  const [autoAdvance, setAutoAdvance] = useState<boolean>(true);
  const [questionLimit, setQuestionLimit] = useState<number>(
    Math.min(20, Math.max(1, targetWords.length)),
  );
  const [seed, setSeed] = useState<number>(1);
  const [poolWords, setPoolWords] = useState<WordItem[]>(targetWords);

  // Active quiz state
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [spellingInput, setSpellingInput] = useState<string>('');
  const [showSpellingHint, setShowSpellingHint] = useState<boolean>(false);
  const [answeredResult, setAnsweredResult] = useState<'correct' | 'wrong' | null>(null);
  const [correctCount, setCorrectCount] = useState<number>(0);
  const [wrongWords, setWrongWords] = useState<WordItem[]>([]);

  const questions = useMemo(
    () => buildQuizQuestions(poolWords, distractorPool, mode, questionLimit, seed),
    [poolWords, distractorPool, mode, questionLimit, seed],
  );

  const currentQuestion = questions[currentIndex] ?? null;

  const handlePronounce = (word: string) => {
    speakWord(word, {
      accent: preferences.accent,
      rate: preferences.speechRate,
    });
  };

  const startSession = (wordsToTest: WordItem[], limit: number) => {
    setPoolWords(wordsToTest);
    setQuestionLimit(Math.min(limit, Math.max(1, wordsToTest.length)));
    setSeed((s) => s + 17);
    setCurrentIndex(0);
    setSelectedOptionId(null);
    setSpellingInput('');
    setShowSpellingHint(false);
    setAnsweredResult(null);
    setCorrectCount(0);
    setWrongWords([]);
    setPhase('active');
  };

  const recordOutcome = (word: WordItem, isCorrect: boolean) => {
    setAnsweredResult(isCorrect ? 'correct' : 'wrong');
    const currentScore = progress.familiarity[word.id] ?? 0;
    if (isCorrect) {
      setCorrectCount((c) => c + 1);
      if (currentScore < MAX_FAMILIARITY) {
        onUpdateFamiliarity(word.id, currentScore + 1);
      }
    } else {
      setWrongWords((prev) =>
        prev.some((w) => w.id === word.id) ? prev : [...prev, word],
      );
      if (currentScore > MIN_FAMILIARITY) {
        onUpdateFamiliarity(word.id, currentScore - 1);
      }
    }
  };

  const handleSelectChoice = (optionId: string, isCorrect: boolean) => {
    if (!currentQuestion || answeredResult !== null) return;
    setSelectedOptionId(optionId);
    recordOutcome(currentQuestion.word, isCorrect);
  };

  const handleSubmitSpelling = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentQuestion || answeredResult !== null) return;
    const isCorrect = checkSpellingAnswer(spellingInput, currentQuestion.word.word);
    recordOutcome(currentQuestion.word, isCorrect);
  };

  const handleGiveUpSpelling = () => {
    if (!currentQuestion || answeredResult !== null) return;
    recordOutcome(currentQuestion.word, false);
  };

  const handleNext = () => {
    if (currentIndex + 1 >= questions.length) {
      setPhase('summary');
      return;
    }
    setCurrentIndex((i) => i + 1);
    setSelectedOptionId(null);
    setSpellingInput('');
    setShowSpellingHint(false);
    setAnsweredResult(null);
  };

  // Auto-advance 450ms after a correct choice answer when enabled
  useEffect(() => {
    if (
      phase !== 'active' ||
      mode !== 'choice' ||
      !autoAdvance ||
      answeredResult !== 'correct'
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      if (currentIndex + 1 >= questions.length) {
        setPhase('summary');
      } else {
        setCurrentIndex((i) => i + 1);
        setSelectedOptionId(null);
        setSpellingInput('');
        setShowSpellingHint(false);
        setAnsweredResult(null);
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [phase, mode, autoAdvance, answeredResult, currentIndex, questions.length]);

  const totalAnswered = questions.length;
  const accuracy =
    totalAnswered > 0 ? Math.round((correctCount / totalAnswered) * 100) : 0;

  const ringRadius = 46;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference - (accuracy / 100) * ringCircumference;

  return (
    <div className="min-h-dvh flex flex-col bg-[#F5F5F2] dark:bg-[#111312] transition-colors animate-page-enter">
      {/* Frosted Sticky Top Bar */}
      <header className="sticky top-0 z-30 h-[52px] px-2.5 bg-[#F5F5F2]/88 dark:bg-[#111312]/88 backdrop-blur-xl border-b border-black/[0.05] dark:border-white/[0.06] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="退出自测"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#2F363C] dark:text-[#CFD7DC] hover:bg-black/[0.045] dark:hover:bg-white/[0.07] transition-colors shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-[15.5px] font-semibold tracking-[-0.015em] text-[#14171A] dark:text-[#ECEFEA] truncate">
            快速自测 · {sourceTitle}
          </h1>
        </div>

        {phase === 'active' && (
          <div className="flex items-center gap-2 pr-1.5 shrink-0">
            {mode === 'choice' && (
              <button
                type="button"
                aria-pressed={autoAdvance}
                onClick={() => setAutoAdvance((v) => !v)}
                className={`min-h-[44px] px-2 rounded-lg text-[11px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap ${
                  autoAdvance
                    ? 'bg-[#EAF3EE] dark:bg-[#182B22] text-[#124938] dark:text-[#6EC49F]'
                    : 'bg-black/[0.045] dark:bg-white/[0.06] text-[#6E767E] dark:text-[#8A9490]'
                }`}
              >
                <Zap className="w-3 h-3 shrink-0" />
                <span>{autoAdvance ? '答对自切' : '手动切题'}</span>
              </button>
            )}
            <span className="text-xs font-num font-semibold text-[#5C646C] dark:text-[#98A29E]">
              {currentIndex + 1} / {questions.length}
            </span>
          </div>
        )}
      </header>

      <main className="flex-1 px-4 pt-4 pb-12 flex flex-col">
        {targetWords.length === 0 ? (
          <div className="folio-card rounded-2xl p-6 text-center space-y-3">
            <p className="text-sm font-medium text-[#14171A] dark:text-[#ECEFEA]">
              当前范围暂无可测单词
            </p>
            <button
              type="button"
              onClick={onBack}
              className="min-h-[44px] px-5 rounded-xl bg-[#124938] dark:bg-[#1D6E52] text-white text-sm font-semibold"
            >
              返回
            </button>
          </div>
        ) : phase === 'setup' ? (
          <div className="space-y-4">
            <section className="folio-card rounded-[22px] p-5 space-y-5">
              <div>
                <h2 className="text-[19px] font-bold tracking-[-0.02em] text-[#14171A] dark:text-[#ECEFEA]">
                  考研词汇笔试自测
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-[#6E767E] dark:text-[#8E9893]">
                  聚焦考研阅读与写作需求：答对熟记度 +1，答错自动 -1 并归入错词汇总。
                </p>
                <div className="mt-2.5 text-xs text-[#555D65] dark:text-[#9CA6A2] font-num">
                  {bookMeta.shortName} · {sourceTitle} · 共 {targetWords.length} 词
                </div>
              </div>

              {/* Mode Selector */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-[#363D44] dark:text-[#CFD7D3]">
                  测试方式
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    aria-pressed={mode === 'choice'}
                    onClick={() => setMode('choice')}
                    className={`min-h-[88px] p-3.5 rounded-2xl text-left flex flex-col justify-between transition-colors ${
                      mode === 'choice'
                        ? 'bg-[#EAF3EE] dark:bg-[#182B22] ring-1.5 ring-[#124938] dark:ring-[#5FB892]'
                        : 'bg-black/[0.03] dark:bg-white/[0.04] hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <BookOpenCheck
                      className={`w-5 h-5 ${
                        mode === 'choice'
                          ? 'text-[#124938] dark:text-[#6EC49F]'
                          : 'text-[#646E69] dark:text-[#8A9490]'
                      }`}
                    />
                    <div>
                      <div
                        className={`text-sm font-semibold ${
                          mode === 'choice'
                            ? 'text-[#0F3D2E] dark:text-[#A3DFC3]'
                            : 'text-[#14171A] dark:text-[#ECEFEA]'
                        }`}
                      >
                        看英选义
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#646E69] dark:text-[#8E9893]">
                        阅读速认四选一
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    aria-pressed={mode === 'spelling'}
                    onClick={() => setMode('spelling')}
                    className={`min-h-[88px] p-3.5 rounded-2xl text-left flex flex-col justify-between transition-colors ${
                      mode === 'spelling'
                        ? 'bg-[#EAF3EE] dark:bg-[#182B22] ring-1.5 ring-[#124938] dark:ring-[#5FB892]'
                        : 'bg-black/[0.03] dark:bg-white/[0.04] hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <PenTool
                      className={`w-5 h-5 ${
                        mode === 'spelling'
                          ? 'text-[#124938] dark:text-[#6EC49F]'
                          : 'text-[#646E69] dark:text-[#8A9490]'
                      }`}
                    />
                    <div>
                      <div
                        className={`text-sm font-semibold ${
                          mode === 'spelling'
                            ? 'text-[#0F3D2E] dark:text-[#A3DFC3]'
                            : 'text-[#14171A] dark:text-[#ECEFEA]'
                        }`}
                      >
                        看中拼英
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#646E69] dark:text-[#8E9893]">
                        写作精准拼写
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Count Selector */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-[#363D44] dark:text-[#CFD7D3]">
                  本轮题量
                </span>
                <div className="grid grid-cols-4 gap-2">
                  {COUNT_OPTIONS.filter((n) => n < targetWords.length).map((num) => {
                    const active = questionLimit === num;
                    return (
                      <button
                        key={num}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setQuestionLimit(num)}
                        className={`min-h-[44px] rounded-xl text-xs font-num transition-colors ${
                          active
                            ? 'bg-[#124938] dark:bg-[#1D6E52] text-white font-semibold'
                            : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#363D44] dark:text-[#CFD7D3] hover:bg-black/[0.07]'
                        }`}
                      >
                        {num} 题
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    aria-pressed={questionLimit >= targetWords.length}
                    onClick={() => setQuestionLimit(targetWords.length)}
                    className={`min-h-[44px] rounded-xl text-xs font-num whitespace-nowrap transition-colors ${
                      questionLimit >= targetWords.length
                        ? 'bg-[#124938] dark:bg-[#1D6E52] text-white font-semibold'
                        : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#363D44] dark:text-[#CFD7D3] hover:bg-black/[0.07]'
                    }`}
                  >
                    全部({targetWords.length})
                  </button>
                </div>
              </div>

              {/* Choice mode auto-advance option */}
              {mode === 'choice' && (
                <div className="flex items-center justify-between pt-3 border-t border-black/[0.05] dark:border-white/[0.06]">
                  <div>
                    <div className="text-xs font-semibold text-[#2A3137] dark:text-[#D4DBD7]">
                      答对自动切下一题
                    </div>
                    <div className="text-[11px] text-[#7A828A] dark:text-[#8E9A94] mt-0.5">
                      答错时仍保持停顿以便核对释义
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoAdvance}
                    aria-label="答对自动切下一题"
                    onClick={() => setAutoAdvance((v) => !v)}
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                      autoAdvance
                        ? 'bg-[#124938] dark:bg-[#3B8B6C]'
                        : 'bg-black/[0.15] dark:bg-white/[0.16]'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                        autoAdvance ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => startSession(targetWords, questionLimit)}
                className="w-full min-h-[50px] rounded-xl bg-[#124938] dark:bg-[#1D6E52] hover:bg-[#0D392C] dark:hover:bg-[#175B43] active:scale-[0.99] text-white text-[15px] font-semibold transition-[color,background-color,border-color,transform,opacity] shadow-[0_8px_22px_-8px_rgba(18,73,56,0.45)]"
              >
                开始自测
              </button>
            </section>
          </div>
        ) : phase === 'active' && currentQuestion ? (
          <div className="flex-1 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              {/* Progress Bar */}
              <div className="h-1.5 w-full rounded-full bg-black/[0.06] dark:bg-white/[0.07] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#124938] dark:bg-[#5FB892] transition-colors duration-300"
                  style={{
                    width: `${Math.round(((currentIndex + 1) / questions.length) * 100)}%`,
                  }}
                />
              </div>

              {/* Word Prompt Card */}
              <div
                key={currentQuestion.word.id}
                className="folio-card rounded-[22px] p-5 space-y-3 animate-page-enter"
              >
                <div className="flex items-center justify-between text-xs text-[#828A92] dark:text-[#8E9A94]">
                  <span>{mode === 'choice' ? '请选择对应的中文释义' : '请根据释义拼写英文单词'}</span>
                  <span className="font-num">
                    熟记 {progress.familiarity[currentQuestion.word.id] ?? 0}
                  </span>
                </div>

                {mode === 'choice' ? (
                  <div className="py-6 flex flex-col items-center justify-center gap-2.5 text-center">
                    <div
                      data-testid="quiz-prompt-word"
                      className="font-display text-[34px] font-semibold tracking-[-0.025em] text-[#14171A] dark:text-[#F2F5F3] break-words leading-tight"
                    >
                      {currentQuestion.word.word}
                    </div>
                    <button
                      type="button"
                      onClick={() => handlePronounce(currentQuestion.word.word)}
                      aria-label={`朗读 ${currentQuestion.word.word}`}
                      className="min-h-[44px] px-3 rounded-lg bg-black/[0.04] dark:bg-white/[0.06] hover:bg-[#EAF3EE] dark:hover:bg-[#182B22] text-xs font-medium text-[#555D65] dark:text-[#98A29E] hover:text-[#124938] dark:hover:text-[#6EC49F] flex items-center gap-1.5 transition-colors"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>朗读发音</span>
                    </button>
                  </div>
                ) : (
                  <div className="py-2.5 space-y-3.5">
                    <div className="text-[16px] leading-relaxed text-[#14171A] dark:text-[#ECEFEA]">
                      {parseMeaningSegments(currentQuestion.word.meaning).map((seg, idx) => (
                        <span key={idx}>
                          {idx > 0 && <span className="text-[#A4ACB4] dark:text-[#5F6965]">；</span>}
                          {seg.pos && (
                            <span className="font-semibold text-[#155743] dark:text-[#6EC49F] mr-1">
                              {seg.pos}
                            </span>
                          )}
                          <span>{seg.text}</span>
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-xs text-[#7E868E] dark:text-[#8E9A94] font-num">
                        {currentQuestion.word.word.length} 个字母
                        {showSpellingHint
                          ? ` · 提示：${buildSpellingHint(currentQuestion.word.word)}`
                          : ''}
                      </span>
                      {!showSpellingHint && answeredResult === null && (
                        <button
                          type="button"
                          onClick={() => setShowSpellingHint(true)}
                          className="min-h-[44px] px-2.5 rounded-lg bg-[#EAF3EE] dark:bg-[#182B22] text-xs font-semibold text-[#124938] dark:text-[#6EC49F] flex items-center gap-1 transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>首尾提示</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Answer Controls */}
              {mode === 'choice' ? (
                <div className="space-y-2.5" data-testid="quiz-choice-options">
                  {currentQuestion.options.map((opt, idx) => {
                    const isSelected = selectedOptionId === opt.id;
                    const showTruth = answeredResult !== null;

                    let cardStyle =
                      'folio-card hover:bg-[#FAFBF9] dark:hover:bg-[#1D2220] text-[#14171A] dark:text-[#E5EAE7]';
                    let badgeStyle =
                      'bg-black/[0.045] dark:bg-white/[0.07] text-[#5C646C] dark:text-[#98A29E]';
                    let posColor = 'text-[#155743] dark:text-[#6EC49F]';

                    if (showTruth) {
                      if (opt.isCorrect) {
                        cardStyle =
                          'bg-[#EAF4EE] dark:bg-[#172C23] ring-1.5 ring-[#124938] dark:ring-[#5FB892] text-[#0E3A2C] dark:text-[#A3DFC3] font-medium';
                        badgeStyle =
                          'bg-[#124938] dark:bg-[#5FB892] text-white dark:text-[#0D2119]';
                        posColor = 'text-[#0E3A2C] dark:text-[#87D6B2]';
                      } else if (isSelected && !opt.isCorrect) {
                        cardStyle =
                          'bg-[#FDF0EE] dark:bg-[#321B1A] ring-1.5 ring-[#C53030] dark:ring-[#E57373] text-[#8E1C1C] dark:text-[#F8B4B4]';
                        badgeStyle =
                          'bg-[#C53030] dark:bg-[#E57373] text-white dark:text-[#2D0E0E]';
                        posColor = 'text-[#8E1C1C] dark:text-[#F8B4B4]';
                      } else {
                        cardStyle =
                          'bg-white/60 dark:bg-[#171A19]/50 border border-black/[0.04] dark:border-white/[0.04] text-[#8E969E] dark:text-[#5F6965]';
                        posColor = 'text-[#8E969E] dark:text-[#5F6965]';
                      }
                    }

                    const isWrongPick = showTruth && isSelected && !opt.isCorrect;
                    const segments = parseMeaningSegments(opt.meaning);

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={answeredResult !== null}
                        onClick={() => handleSelectChoice(opt.id, opt.isCorrect)}
                        className={`w-full min-h-[56px] px-3.5 py-3 rounded-2xl text-left flex items-start gap-3 active:scale-[0.985] transition-[color,background-color,border-color,transform,opacity] ${cardStyle} ${
                          isWrongPick ? 'animate-shake' : ''
                        }`}
                      >
                        <span
                          className={`w-6 h-6 rounded-lg font-num text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5 transition-colors ${badgeStyle}`}
                        >
                          {String.fromCharCode(65 + idx)}
                        </span>
                        <span className="text-[13.5px] leading-relaxed flex-1">
                          {segments.map((seg, sIdx) => (
                            <span key={sIdx}>
                              {sIdx > 0 && <span className="opacity-50">；</span>}
                              {seg.pos && (
                                <span className={`font-semibold mr-1 ${posColor}`}>
                                  {seg.pos}
                                </span>
                              )}
                              <span>{seg.text}</span>
                            </span>
                          ))}
                        </span>
                        {showTruth && opt.isCorrect && (
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            aria-hidden="true"
                            className="w-4 h-4 shrink-0 mt-1 text-[#124938] dark:text-[#6EC49F]"
                          >
                            <path
                              d="M5 12.5L9.8 17.2L19 7.8"
                              stroke="currentColor"
                              strokeWidth="2.4"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              className="animate-check-draw"
                            />
                          </svg>
                        )}
                        {isWrongPick && (
                          <X className="w-4 h-4 text-[#C53030] dark:text-[#E57373] shrink-0 mt-1" />
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <form onSubmit={handleSubmitSpelling} className="space-y-3">
                  <label htmlFor="spelling-answer-input" className="sr-only">
                    输入英文拼写
                  </label>
                  <input
                    id="spelling-answer-input"
                    type="text"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    autoFocus
                    disabled={answeredResult !== null}
                    value={spellingInput}
                    onChange={(e) => setSpellingInput(e.target.value)}
                    placeholder="输入英文单词拼写…"
                    className="w-full min-h-[54px] px-4 rounded-2xl folio-card text-[18px] font-semibold tracking-wide text-[#14171A] dark:text-[#F2F5F3] placeholder:font-normal placeholder:text-[#98A0A8] dark:placeholder:text-[#69736F] focus:outline-none focus:ring-2 focus:ring-[#124938]/35 dark:focus:ring-[#5FB892]/40"
                  />

                  {answeredResult === null ? (
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleGiveUpSpelling}
                        className="min-h-[48px] px-4 rounded-xl bg-black/[0.045] dark:bg-white/[0.07] hover:bg-black/[0.08] text-xs font-medium text-[#4F575F] dark:text-[#B4BEB9] whitespace-nowrap transition-colors"
                      >
                        不会，看答案
                      </button>
                      <button
                        type="submit"
                        disabled={spellingInput.trim().length === 0}
                        className="flex-1 min-h-[48px] rounded-xl bg-[#124938] dark:bg-[#1D6E52] hover:bg-[#0D392C] dark:hover:bg-[#175B43] disabled:opacity-45 text-white text-sm font-semibold transition-colors"
                      >
                        提交检查
                      </button>
                    </div>
                  ) : (
                    <div
                      className={`rounded-2xl px-4 py-3.5 text-sm ring-1 flex items-center justify-between gap-2 ${
                        answeredResult === 'correct'
                          ? 'ring-[#124938]/30 dark:ring-[#5FB892]/35 bg-[#EAF4EE] dark:bg-[#172C23] text-[#0E3A2C] dark:text-[#A3DFC3]'
                          : 'ring-[#C53030]/30 dark:ring-[#E57373]/35 bg-[#FDF0EE] dark:bg-[#321B1A] text-[#8E1C1C] dark:text-[#F8B4B4]'
                      }`}
                    >
                      <div className="min-w-0">
                        {answeredResult === 'correct' ? (
                          <span className="font-semibold">
                            拼写正确！{currentQuestion.word.word}（熟记度 +1）
                          </span>
                        ) : (
                          <div>
                            <span className="font-semibold">正确拼写：</span>
                            <span className="font-display font-semibold text-lg ml-1">
                              {currentQuestion.word.word}
                            </span>
                            <span className="text-xs ml-2 opacity-80">（熟记度 -1）</span>
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handlePronounce(currentQuestion.word.word)}
                        aria-label={`朗读 ${currentQuestion.word.word}`}
                        className="min-h-[44px] min-w-[44px] rounded-lg bg-black/[0.06] dark:bg-white/[0.08] flex items-center justify-center shrink-0"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </form>
              )}
            </div>

            {/* Bottom Next Action once answered (hidden while auto-advancing on correct choice) */}
            {answeredResult !== null && !(mode === 'choice' && autoAdvance && answeredResult === 'correct') && (
              <button
                type="button"
                onClick={handleNext}
                className="w-full min-h-[50px] rounded-xl bg-[#124938] dark:bg-[#1D6E52] hover:bg-[#0D392C] dark:hover:bg-[#175B43] text-white text-[15px] font-semibold shadow-[0_8px_22px_-8px_rgba(18,73,56,0.45)] transition-colors"
              >
                {currentIndex + 1 >= questions.length ? '查看自测结果' : '下一题'}
              </button>
            )}
          </div>
        ) : (
          /* Summary Phase with Radial Accuracy Ring */
          <div className="space-y-4">
            <section className="folio-card rounded-[22px] p-6 text-center space-y-3">
              <div className="text-xs font-medium text-[#646E69] dark:text-[#8E9893]">
                本轮自测正确率
              </div>

              <div className="relative w-[112px] h-[112px] mx-auto flex items-center justify-center">
                <svg viewBox="0 0 116 116" className="w-full h-full -rotate-90" aria-hidden="true">
                  <circle
                    cx="58"
                    cy="58"
                    r={ringRadius}
                    fill="none"
                    strokeWidth="8"
                    className="stroke-[#EAECE8] dark:stroke-[#232926]"
                  />
                  {accuracy > 0 && (
                    <circle
                      cx="58"
                      cy="58"
                      r={ringRadius}
                      fill="none"
                      strokeWidth="8"
                      strokeLinecap={accuracy < 5 ? 'butt' : 'round'}
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                      className="stroke-[#124938] dark:stroke-[#5FB892] transition-colors duration-500"
                    />
                  )}
                </svg>
                <div
                  data-testid="quiz-summary-accuracy"
                  className="absolute inset-0 flex items-center justify-center font-display text-[30px] font-semibold text-[#124938] dark:text-[#6EC49F] tabular-nums leading-none"
                >
                  {accuracy}%
                </div>
              </div>

              <div className="text-xs text-[#5C646C] dark:text-[#98A29E] font-num">
                答对 {correctCount} 词 · 答错 {wrongWords.length} 词 · 共 {totalAnswered} 题
              </div>
            </section>

            {wrongWords.length > 0 && (
              <section className="folio-card rounded-2xl p-4 space-y-2.5">
                <div className="flex items-baseline justify-between">
                  <h2 className="text-[14px] font-semibold text-[#14171A] dark:text-[#ECEFEA]">
                    本轮错词（已自动熟记度 -1）
                  </h2>
                  <span className="text-xs font-semibold text-[#C53030] dark:text-[#E57373] font-num">
                    {wrongWords.length} 词
                  </span>
                </div>
                <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {wrongWords.map((w) => (
                    <div key={w.id} className="py-2.5 flex items-baseline gap-2.5">
                      <button
                        type="button"
                        onClick={() => handlePronounce(w.word)}
                        className="text-left text-[14.5px] font-semibold text-[#14171A] dark:text-[#ECEFEA] w-[36%] shrink-0 break-words flex items-center gap-1 hover:text-[#124938] dark:hover:text-[#6EC49F] transition-colors"
                      >
                        <span className="truncate">{w.word}</span>
                        <Volume2 className="w-3 h-3 shrink-0 opacity-45" />
                      </button>
                      <span className="text-xs text-[#555D65] dark:text-[#9EA8A4] leading-relaxed flex-1">
                        {parseMeaningSegments(w.meaning).map((seg, sIdx) => (
                          <span key={sIdx}>
                            {sIdx > 0 && <span className="text-[#A4ACB4] dark:text-[#5F6965]">；</span>}
                            {seg.pos && (
                              <span className="font-semibold text-[#155743] dark:text-[#6EC49F] mr-0.5">
                                {seg.pos}
                              </span>
                            )}
                            <span>{seg.text}</span>
                          </span>
                        ))}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <div className="space-y-2.5">
              {wrongWords.length > 0 && (
                <button
                  type="button"
                  onClick={() => startSession(wrongWords, wrongWords.length)}
                  className="w-full min-h-[48px] rounded-xl bg-[#124938] dark:bg-[#1D6E52] hover:bg-[#0D392C] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>仅重测这 {wrongWords.length} 个错词</span>
                </button>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPhase('setup')}
                  className="min-h-[46px] rounded-xl folio-card hover:bg-[#FAFAF8] dark:hover:bg-[#1D2220] text-sm font-medium text-[#14171A] dark:text-[#ECEFEA] transition-colors"
                >
                  重新配置自测
                </button>
                <button
                  type="button"
                  onClick={onBack}
                  className={`min-h-[46px] rounded-xl text-sm font-semibold transition-colors ${
                    wrongWords.length === 0
                      ? 'bg-[#124938] dark:bg-[#1D6E52] text-white'
                      : 'folio-card text-[#14171A] dark:text-[#ECEFEA]'
                  }`}
                >
                  返回词表
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
