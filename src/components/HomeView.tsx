import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  AppStoreData,
  BookId,
  BookProgress,
  StudyList,
  WordItem,
} from '../types/vocab';
import { WORDBOOK_META, WORDBOOK_WORDS } from '../data/wordbooks';
import {
  BOOK_IDS,
  computeExamCountdown,
  computeListAverageFamiliarity,
  computeStudyStreak,
  diffDays,
  getDueReviewLists,
  getNextNewList,
  getRecentDailyStats,
  REVIEW_INTERVALS,
} from '../utils/studyEngine';
import { PlanSetupPanel } from './PlanSetupModal';
import { FolioLogo } from './FolioLogo';
import heroArt2x from '../assets/brand/hero-card@2x.jpg';
import heroArt1x from '../assets/brand/hero-card@1x.jpg';

interface HomeViewProps {
  store: AppStoreData;
  activeBookId: BookId;
  progress: BookProgress;
  today: string;
  onSelectBook: (bookId: BookId) => void;
  onSetDailyTarget: (dailyTarget: number) => void;
  onOpenEditPlan: () => void;
  onOpenSearch: () => void;
  onOpenList: (listId: string, targetBookId?: BookId) => void;
  onExportList: (list: StudyList) => void;
  onOpenSettings: () => void;
  onOpenCalendar: () => void;
}

function formatShortDate(dateStr: string): string {
  const [, mm, dd] = dateStr.split('-');
  return `${Number(mm)}/${Number(dd)}`;
}

function getListStatusLabel(list: StudyList, today: string): {
  text: string;
  highlight: boolean;
  overdue: boolean;
} {
  if (list.status === 'unlearned') {
    return { text: '未学习', highlight: false, overdue: false };
  }
  if (list.reviewStage >= REVIEW_INTERVALS.length || list.nextReviewDate === null) {
    return { text: '已完成全部 6 轮复习', highlight: false, overdue: false };
  }
  const round = list.reviewStage + 1;
  if (list.nextReviewDate <= today) {
    const overdue = diffDays(list.nextReviewDate, today);
    return {
      text: overdue > 0 ? `第 ${round} 轮待复习（顺延 ${overdue} 天）` : `第 ${round} 轮今日待复习`,
      highlight: true,
      overdue: overdue > 0,
    };
  }
  return {
    text: `第 ${round} 轮 · ${formatShortDate(list.nextReviewDate)} 复习`,
    highlight: false,
    overdue: false,
  };
}

export const HomeView: React.FC<HomeViewProps> = ({
  store,
  activeBookId,
  progress,
  today,
  onSelectBook,
  onSetDailyTarget,
  onOpenEditPlan,
  onOpenSearch,
  onOpenList,
  onExportList,
  onOpenSettings,
  onOpenCalendar,
}) => {
  const bookMeta = WORDBOOK_META[activeBookId];
  const allBookWords: WordItem[] = WORDBOOK_WORDS[activeBookId];
  const { preferences } = store;

  const LIST_PAGE_SIZE = 40;
  const [isAllListsExpanded, setIsAllListsExpanded] = useState(false);
  const [visibleListCount, setVisibleListCount] = useState(LIST_PAGE_SIZE);
  // Callback ref, not a plain ref: the hero only mounts once a daily target
  // exists, so a mount-time effect would run against a null node.
  const [heroArt, setHeroArt] = useState<HTMLImageElement | null>(null);

  // Hero parallax: the artwork drifts ±8px against the card as it crosses the
  // viewport. Pure transform on a single image, rAF-throttled, and skipped
  // entirely under prefers-reduced-motion.
  useEffect(() => {
    if (!heroArt) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const node = heroArt;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      const travel = vh / 2 + rect.height / 2;
      const ratio = Math.max(-1, Math.min(1, (rect.top + rect.height / 2 - vh / 2) / travel));
      const offset = -ratio * 8;
      node.style.transform = `translate3d(0, ${offset.toFixed(2)}px, 0) scale(1.08)`;
    };
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      heroArt.style.transform = '';
    };
  }, [heroArt]);

  useEffect(() => {
    setVisibleListCount(LIST_PAGE_SIZE);
    setIsAllListsExpanded(false);
  }, [activeBookId, progress.dailyTarget]);

  const learnedLists = progress.lists.filter((l) => l.status === 'learned');
  const dueReviewLists = getDueReviewLists(progress, today);
  const nextNewList = getNextNewList(progress);
  const todayLog = progress.dailyLogs[today] ?? { learned: 0, reviewed: 0 };

  const learnedWordCount = learnedLists.reduce((acc, l) => acc + l.wordIds.length, 0);
  const remainingWords = Math.max(0, allBookWords.length - learnedWordCount);
  const bookProgressPct =
    progress.lists.length > 0
      ? Math.round((learnedLists.length / progress.lists.length) * 100)
      : 0;
  const visibleLists = progress.lists.slice(0, visibleListCount);
  const hiddenListCount = Math.max(0, progress.lists.length - visibleLists.length);

  const examCountdown = useMemo(
    () =>
      computeExamCountdown(
        preferences.examDate,
        allBookWords.length,
        progress,
        today,
      ),
    [preferences.examDate, allBookWords.length, progress, today],
  );

  const recent7Days = useMemo(
    () => getRecentDailyStats(progress, 7, today),
    [progress, today],
  );
  const studyStreak = useMemo(
    () => computeStudyStreak(progress, today),
    [progress, today],
  );

  const heroRingRadius = 21;  const heroRingCircumference = 2 * Math.PI * heroRingRadius;
  const heroRingOffset =
    heroRingCircumference -
    ((learnedLists.length > 0 ? Math.max(bookProgressPct, 2) : 0) / 100) *
      heroRingCircumference;

  return (
    <div className="min-h-dvh flex flex-col bg-[#F5F5F2] dark:bg-[#111312] relative transition-colors animate-page-enter">
      {/* Crisp Minimal Top Bar: Brand + Search Trigger */}
      <header className="sticky top-0 z-30 h-[52px] px-4 bg-[#F5F5F2]/88 dark:bg-[#111312]/88 backdrop-blur-xl border-b border-black/[0.05] dark:border-white/[0.06] flex items-center justify-between gap-3">
        <h1 className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <FolioLogo className="w-[26px] h-[26px] shrink-0 rounded-[6px]" />
          <span className="font-display text-[21px] font-semibold tracking-[-0.03em] text-[#161918] dark:text-[#EAECEB] leading-none">
            Folio
          </span>
        </h1>

        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="搜索单词或释义"
          className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#124938] dark:focus-visible:ring-[#5FB892]"
        >
          <span className="w-9 h-9 rounded-full bg-white dark:bg-[#191D1B] border border-black/[0.07] dark:border-white/[0.08] hover:bg-[#FAFAF8] dark:hover:bg-[#222825] text-[#353C39] dark:text-[#C5CDD0] flex items-center justify-center transition-colors">
            <Search className="w-[16px] h-[16px]" strokeWidth={1.9} />
          </span>
        </button>
      </header>

      <main className="flex-1 pb-24">
        {/* 4 Independent Wordbooks Segmented Switcher */}
        <nav aria-label="切换词书" className="px-4 pt-3.5">
          <div className="relative grid grid-cols-4 gap-1 folio-segment-track">
            {/* The thumb is one element that slides; the four labels never move,
                so switching books reads as a physical slider rather than a
                white block teleporting between slots. */}
            <span
              aria-hidden="true"
              data-testid="book-switch-thumb"
              className="pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] w-[calc((100%-18px)/4)] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
              style={{
                transform: `translateX(calc(${Math.max(
                  0,
                  BOOK_IDS.indexOf(activeBookId),
                )} * (100% + 4px)))`,
              }}
            >
              <span className="block h-full w-full folio-segment-active" />
            </span>
            {BOOK_IDS.map((id) => {
              const active = id === activeBookId;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectBook(id)}
                  aria-pressed={active}
                  className={`relative z-10 min-h-[44px] px-1.5 text-[12.5px] whitespace-nowrap transition-colors duration-150 ${
                    active
                      ? 'text-[#161918] dark:text-[#F0F3F1] font-semibold'
                      : 'text-[#646B68] dark:text-[#8E9894] hover:text-[#161918] dark:hover:text-[#EAECEB] font-medium'
                  }`}
                >
                  {WORDBOOK_META[id].shortName}
                </button>
              );
            })}
          </div>
        </nav>

        {progress.dailyTarget === null ? (
          <div className="pt-1">
            <PlanSetupPanel
              book={bookMeta}
              totalWords={allBookWords.length}
              learnedListCount={0}
              remainingWords={allBookWords.length}
              currentDailyTarget={null}
              mode="initial"
              onConfirm={onSetDailyTarget}
            />
          </div>
        ) : (
          <div className="px-4 pt-3.5 space-y-4">
            {/* DOMINANT FOCAL ANCHOR: Hardcover Folio Book-Cover Hero Card */}
            <section aria-labelledby="section-new-study">
              <div className="relative rounded-[24px] overflow-hidden folio-book-cover folio-book-cover--art text-white border border-white/[0.08]">
                {/* Bookcloth artwork (rendered from tools/hardcover-studio.html).
                    Decorative only — every word on the card is real DOM text. */}
                <img
                  ref={setHeroArt}
                  src={heroArt1x}
                  srcSet={`${heroArt1x} 1200w, ${heroArt2x} 2400w`}
                  sizes="(max-width: 480px) 92vw, 400px"
                  alt=""
                  aria-hidden="true"
                  decoding="async"
                  fetchPriority="high"
                  className="folio-book-cover__art will-change-transform"
                />

                {/* Subtle Book-Spine Crease Hairline */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 inset-y-4 w-px z-[1] bg-gradient-to-b from-white/[0.02] via-white/[0.11] to-white/[0.02]"
                />

                {/* Minimalist Woven Bookmark Ribbon Accent at Top-Right */}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 34"
                  fill="none"
                  className="pointer-events-none select-none absolute right-6 top-0 w-5 h-7 z-[1] text-[#E5B870]/85"
                >
                  <path d="M2 0H22V31L12 24.5L2 31V0Z" fill="currentColor" />
                </svg>

                <div className="relative z-10 pl-6 pr-5 pt-6 pb-6 space-y-6">                  {/* Top Book Context Row — kicker over a quiet meta line, the
                      same editorial hierarchy the cover artwork was drawn for. */}
                  <div className="flex items-start justify-between gap-3 pr-7">
                    <div className="min-w-0">
                      <div className="font-display text-[14px] font-semibold text-white/95 tracking-[0.01em] truncate">
                        {bookMeta.name}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[11px] tracking-[0.04em] text-white/55 font-num">
                        <span>共 {allBookWords.length} 词</span>
                        <span aria-hidden="true">·</span>
                        <span>每日 {progress.dailyTarget} 词</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          已学 {learnedLists.length}/{progress.lists.length} 组
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Centerpiece Next Study List + Circular Progress Ring */}
                  {nextNewList ? (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <h2
                            id="section-new-study"
                            className="text-[10.5px] font-medium uppercase tracking-[0.16em] text-[#A4DFC5] font-num"
                          >
                            今日新学 · 剩余 {remainingWords} 词
                          </h2>
                          <div className="mt-2 flex items-baseline gap-2.5">
                            <span className="font-display text-[42px] font-semibold tracking-[-0.02em] leading-none text-white">
                              List {nextNewList.listNumber}
                            </span>
                            <span className="text-[12.5px] tracking-[0.03em] text-white/60 font-num">
                              {nextNewList.wordIds.length} 词
                            </span>
                          </div>
                        </div>

                        {/* Elegant Radial Book Progress Ring */}
                        <div
                          className="relative w-[54px] h-[54px] shrink-0 flex items-center justify-center"
                          aria-label={`词书总进度 ${bookProgressPct}%`}
                        >
                          <svg
                            viewBox="0 0 54 54"
                            className="w-full h-full -rotate-90"
                            aria-hidden="true"
                          >
                            <circle
                              cx="27"
                              cy="27"
                              r={heroRingRadius}
                              fill="none"
                              strokeWidth="3.2"
                              className="stroke-white/15"
                            />
                            {learnedLists.length > 0 && (
                              <circle
                                cx="27"
                                cy="27"
                                r={heroRingRadius}
                                fill="none"
                                strokeWidth="3.2"
                                strokeLinecap="round"
                                strokeDasharray={heroRingCircumference}
                                strokeDashoffset={heroRingOffset}
                                className="stroke-[#9CE0C2] transition-[stroke-dashoffset] duration-500 ease-out"
                              />
                            )}
                          </svg>
                          <span className="absolute font-num text-[11.5px] font-semibold text-white/92">
                            {bookProgressPct}%
                          </span>
                        </div>
                      </div>

                      {/* Balanced Primary CTA + Subtle Plan Adjuster */}
                      <div className="flex items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => onOpenList(nextNewList.id)}
                          className="flex-1 min-h-[46px] px-5 rounded-full bg-white hover:bg-[#F3F8F5] active:scale-[0.985] text-[#0E3A2C] text-[14px] font-semibold tracking-[0.02em] flex items-center justify-center gap-2 shadow-[0_8px_20px_-10px_rgba(0,0,0,0.45)] transition-[color,background-color,border-color,transform,opacity] whitespace-nowrap"
                        >
                          <span>开始刷词</span>
                          <ArrowRight className="w-4 h-4 shrink-0" />
                        </button>

                        <button
                          type="button"
                          onClick={onOpenEditPlan}
                          aria-label="调整每日学习计划"
                          className="min-h-[46px] px-4 rounded-full bg-white/[0.10] hover:bg-white/[0.16] active:scale-[0.98] border border-white/[0.14] text-[12px] font-medium tracking-[0.02em] text-white/90 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-[color,background-color,border-color,transform,opacity]"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                          <span>计划</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3 py-1">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <h2
                            id="section-new-study"
                            className="text-[20px] font-semibold text-white leading-snug"
                          >
                            首轮新学已全部完成
                          </h2>
                          <p className="mt-1 text-xs text-white/75 leading-relaxed">
                            本词书全部 {progress.lists.length} 组 List 均已学完，跟随下方艾宾浩斯节奏巩固即可。
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={onOpenEditPlan}
                          className="min-h-[44px] px-3 rounded-xl bg-white/[0.12] hover:bg-white/[0.18] text-xs font-medium text-white/92 flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                        >
                          <SlidersHorizontal className="w-3 h-3 shrink-0" />
                          <span>计划</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Kaoyan Exam Countdown Strip (when examDate is set) */}
            {examCountdown && (
              <section
                aria-label="考研倒计时与进度预估"
                data-testid="exam-countdown-card"
                className="folio-card rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="shrink-0 min-w-[64px]">
                    {examCountdown.daysRemaining > 0 ? (
                      <>
                        <div className="flex items-baseline gap-0.5 leading-none">
                          <span className="font-display text-[26px] font-semibold text-[#B46E1E] dark:text-[#E5B067] tabular-nums">
                            {examCountdown.daysRemaining}
                          </span>
                          <span className="text-[11px] font-medium text-[#B46E1E] dark:text-[#E5B067]">
                            天
                          </span>
                        </div>
                        <div className="mt-1 text-[10.5px] font-medium text-[#808884] dark:text-[#8E9A94]">
                          距考研初试
                        </div>
                      </>
                    ) : (
                      <div className="text-xs font-semibold text-[#B46E1E] dark:text-[#E5B067]">
                        {examCountdown.daysRemaining === 0 ? '今日初试' : '已过日期'}
                      </div>
                    )}
                  </div>

                  <div
                    className="w-px h-8 bg-black/[0.06] dark:bg-white/[0.08] shrink-0"
                    aria-hidden="true"
                  />

                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="font-semibold text-[#161918] dark:text-[#EAECEB]">
                        考研目标日
                      </span>
                      <span className="font-num text-[11.5px] text-[#808884] dark:text-[#8E9A94]">
                        {examCountdown.examDate}
                      </span>
                    </div>
                    <div className="text-[11.5px] text-[#5F6763] dark:text-[#9AA4A0] leading-snug font-num">
                      {examCountdown.status === 'completed'
                        ? '本词书首轮新学已完成，稳步巩固复习'
                        : examCountdown.status === 'onTrack' && examCountdown.estimatedFinishDate
                          ? `预计 ${formatShortDate(examCountdown.estimatedFinishDate)} 刷完 · 富余 ${examCountdown.bufferDays} 天`
                          : examCountdown.status === 'behind' && examCountdown.estimatedFinishDate
                            ? `预计 ${formatShortDate(examCountdown.estimatedFinishDate)} 刷完 · 建议 ${examCountdown.recommendedDailyTarget} 词/天`
                            : `剩余 ${examCountdown.remainingWords} 词，可在设置中更新日期`}
                    </div>
                  </div>
                </div>

                {examCountdown.status === 'behind' ? (
                  <button
                    type="button"
                    onClick={onOpenEditPlan}
                    className="min-h-[44px] px-3 rounded-xl bg-[#FDF0EE] dark:bg-[#351D1B] text-[#B42318] dark:text-[#F49C96] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                  >
                    提速
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    aria-label="修改考研日期"
                    className="min-h-[44px] px-2.5 rounded-xl text-xs font-medium text-[#767D7A] dark:text-[#8E9894] hover:text-[#124938] dark:hover:text-[#6EC49F] hover:bg-black/[0.03] dark:hover:bg-white/[0.05] whitespace-nowrap shrink-0 transition-colors"
                  >
                    修改
                  </button>
                )}
              </section>
            )}

            {/* 7-Day Study Rhythm & Today's Momentum Card (gives calm warmth & eliminates empty bottom void) */}
            <section aria-label="近七日学习节奏">
              <button
                type="button"
                onClick={onOpenCalendar}
                data-testid="home-rhythm-card"
                className="w-full folio-card rounded-2xl px-4 py-3.5 text-left hover:bg-[#FAFBF9] dark:hover:bg-[#1B201E] transition-colors space-y-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#124938]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-baseline gap-2 min-w-0">
                    <span className="folio-section-title text-[15px] text-[#161918] dark:text-[#EAECEB] whitespace-nowrap">
                      本周节奏
                    </span>
                    <span className="text-xs text-[#646B68] dark:text-[#8E9894] font-num truncate">
                      {todayLog.learned > 0 || todayLog.reviewed > 0
                        ? `今日新学 ${todayLog.learned} · 复习 ${todayLog.reviewed} 词`
                        : studyStreak.currentStreak > 0
                          ? `已连续打卡 ${studyStreak.currentStreak} 天`
                          : '今日尚未打卡，开启第一组吧'}
                    </span>
                  </div>
                  <span className="text-[11.5px] font-medium text-[#124938] dark:text-[#72C8A4] flex items-center gap-0.5 whitespace-nowrap shrink-0">
                    <span>日历</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </div>

                <div className="grid grid-cols-7 gap-1.5">
                  {recent7Days.map((day, idx) => {
                    const isTodayCell = idx === recent7Days.length - 1;
                    const isDone = day.total > 0;
                    return (
                      <div
                        key={day.date}
                        className="flex flex-col items-center gap-1.5"
                      >
                        <span
                          className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
                            isDone
                              ? 'bg-[#124938] dark:bg-[#2A775A] text-white'
                              : isTodayCell
                                ? 'bg-[#EAF4EF] dark:bg-[#1A2F26] ring-1.5 ring-[#124938]/40 dark:ring-[#72C8A4]/50 text-[#124938] dark:text-[#72C8A4]'
                                : 'bg-[#F0EFEA] dark:bg-[#1E2321] text-transparent'
                          }`}
                        >
                          {isDone ? (
                            <Check className="w-3.5 h-3.5" strokeWidth={2.6} />
                          ) : isTodayCell ? (
                            <span className="w-1.5 h-1.5 rounded-full bg-[#124938] dark:bg-[#72C8A4]" />
                          ) : null}
                        </span>
                        <span
                          className={`text-[10.5px] font-num leading-none ${
                            isTodayCell
                              ? 'font-semibold text-[#124938] dark:text-[#72C8A4]'
                              : 'text-[#68726D] dark:text-[#78827E]'
                          }`}
                        >
                          {day.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </button>
            </section>

            {/* Section 1: 今日待复习 List (Compact Quiet Empty State) */}
            <section aria-labelledby="section-due-review" className="space-y-2.5 pt-0.5">
              <div className="flex items-baseline justify-between gap-2 px-0.5">
                <div className="flex items-baseline gap-2 min-w-0">
                  <h2
                    id="section-due-review"
                    className="folio-section-title text-[15px] text-[#2A312E] dark:text-[#DDE3E0] whitespace-nowrap"
                  >
                    今日待复习
                  </h2>
                  <span className="text-[11.5px] tracking-[0.06em] text-[#828A86] dark:text-[#8E9A94] font-num whitespace-nowrap">
                    {dueReviewLists.length} 组
                  </span>
                </div>

                {dueReviewLists.length > 0 ? (
                  <button
                    type="button"
                    onClick={onOpenCalendar}
                    className="text-xs font-medium text-[#124938] dark:text-[#6EC49F] hover:underline whitespace-nowrap shrink-0"
                  >
                    查看全部排期
                  </button>
                ) : (
                  <span className="text-xs text-[#88908C] dark:text-[#78827E] truncate">
                    暂无到期任务，专注新学
                  </span>
                )}
              </div>

              {dueReviewLists.length > 0 && (
                <div className="folio-card rounded-2xl divide-y divide-black/[0.055] dark:divide-white/[0.06] overflow-hidden">
                  {dueReviewLists.map((list) => {
                    const avg = computeListAverageFamiliarity(
                      list.wordIds,
                      progress.familiarity,
                    );
                    const statusInfo = getListStatusLabel(list, today);
                    return (
                      <button
                        key={list.id}
                        type="button"
                        onClick={() => onOpenList(list.id)}
                        className="w-full min-h-[62px] px-4 py-3 text-left flex items-center justify-between gap-3 hover:bg-[#FAFBF9] dark:hover:bg-[#1C2320] active:bg-[#F2F7F4] transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-9 h-9 rounded-xl font-num text-xs font-semibold flex items-center justify-center shrink-0 ${
                              statusInfo.overdue
                                ? 'bg-[#FBF2E6] dark:bg-[#2F2316] text-[#B46E1E] dark:text-[#E5B067]'
                                : 'bg-[#EAF4EF] dark:bg-[#1B3128] text-[#124938] dark:text-[#6EC49F]'
                            }`}
                          >
                            L{list.listNumber}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-baseline gap-2">
                              <span className="text-[15px] font-semibold text-[#161918] dark:text-[#EAECEB]">
                                List {list.listNumber}
                              </span>
                              <span
                                className={`text-xs font-medium truncate ${
                                  statusInfo.overdue
                                    ? 'text-[#B46E1E] dark:text-[#E5B067]'
                                    : 'text-[#124938] dark:text-[#6EC49F]'
                                }`}
                              >
                                {statusInfo.text}
                              </span>
                            </div>
                            <div className="mt-0.5 text-xs text-[#646E69] dark:text-[#8E9A94] font-num">
                              {list.wordIds.length} 词 · 均熟 {avg.toFixed(1)}
                            </div>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[#9AA29E] dark:text-[#6B7672] shrink-0" />
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Section 2: 全部 List 目录 */}
            <section aria-labelledby="section-all-lists" className="pt-0.5">
              <div className="folio-card rounded-2xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setIsAllListsExpanded((prev) => !prev)}
                  aria-expanded={isAllListsExpanded}
                  aria-controls="all-lists-directory-panel"
                  className="w-full min-h-[54px] px-4 py-3.5 hover:bg-[#FAFAF8] dark:hover:bg-[#1C211F] flex items-center justify-between gap-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#124938]"
                >
                  <div className="flex items-baseline gap-2 min-w-0">
                    <h2
                      id="section-all-lists"
                      className="folio-section-title text-[15px] text-[#161918] dark:text-[#EAECEB] whitespace-nowrap"
                    >
                      全部 List 目录
                    </h2>
                    <span className="text-xs text-[#68726D] dark:text-[#8E9A94] font-num truncate">
                      共 {progress.lists.length} 组
                    </span>
                  </div>
                  <span className="flex items-center gap-1 text-xs font-medium text-[#646B68] dark:text-[#9AA4A0] shrink-0 whitespace-nowrap">
                    <span>{isAllListsExpanded ? '收起' : '展开'}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#68726D] dark:text-[#8E9A94] transition-transform duration-200 ${
                        isAllListsExpanded ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </span>
                </button>

                {/* Kept mounted and collapsed through grid-template-rows 0fr→1fr
                    so opening/closing is a real 240ms reflow instead of an
                    instant DOM insertion. `inert` keeps the hidden rows out of
                    the tab order and the a11y tree. */}
                <div
                  className={`grid transition-[grid-template-rows] duration-[240ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                    isAllListsExpanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                  }`}
                >
                  <div
                    id="all-lists-directory-panel"
                    aria-hidden={!isAllListsExpanded}
                    {...(isAllListsExpanded ? {} : { inert: true })}
                    className={`min-h-0 overflow-hidden ${
                      isAllListsExpanded
                        ? 'border-t border-black/[0.055] dark:border-white/[0.06] divide-y divide-black/[0.045] dark:divide-white/[0.055]'
                        : 'border-t-0'
                    }`}
                  >
                    {visibleLists.map((list) => {
                      const statusInfo = getListStatusLabel(list, today);
                      const avg = computeListAverageFamiliarity(
                        list.wordIds,
                        progress.familiarity,
                      );
                      return (
                        <div
                          key={list.id}
                          className="flex items-center justify-between min-h-[60px]"
                        >
                          <button
                            type="button"
                            onClick={() => onOpenList(list.id)}
                            className="flex-1 min-w-0 px-4 py-3 text-left hover:bg-[#FAF9F6] dark:hover:bg-[#1C211F] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#124938]"
                          >
                            <div className="flex items-baseline gap-2">
                              <span className="text-[14.5px] font-semibold text-[#161918] dark:text-[#EAECEB]">
                                List {list.listNumber}
                              </span>
                              <span
                                className={`text-xs truncate ${
                                  statusInfo.overdue
                                    ? 'text-[#B46E1E] dark:text-[#E5B067] font-medium'
                                    : statusInfo.highlight
                                      ? 'text-[#124938] dark:text-[#6EC49F] font-medium'
                                      : 'text-[#828A86] dark:text-[#8E9A94]'
                                }`}
                              >
                                {statusInfo.text}
                              </span>
                            </div>
                            <div className="mt-0.5 text-xs text-[#68726D] dark:text-[#7D8783] font-num">
                              {list.wordIds.length} 词
                              {list.status === 'learned' && (
                                <>
                                  <span className="mx-1.5" aria-hidden="true">·</span>
                                  <span>均熟 {avg.toFixed(1)} / 20</span>
                                </>
                              )}
                            </div>
                          </button>

                          <div className="flex items-center pr-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => onExportList(list)}
                              aria-label={`导出或打印 List ${list.listNumber}`}
                              title={`导出 / 打印 List ${list.listNumber}`}
                              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#646E69] dark:text-[#8E9894] hover:text-[#124938] dark:hover:text-[#6EC49F] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
                            >
                              <Download className="w-[17px] h-[17px]" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenList(list.id)}
                              aria-label={`打开 List ${list.listNumber}`}
                              className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#A4ACA8] dark:text-[#66706C] hover:text-[#161918] dark:hover:text-[#EAECEB]"
                            >
                              <ChevronRight className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    {hiddenListCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setVisibleListCount((c) => c + LIST_PAGE_SIZE)}
                        className="w-full min-h-[48px] px-4 py-3 text-center text-xs font-semibold text-[#124938] dark:text-[#6EC49F] hover:bg-[#F5FAF7] dark:hover:bg-[#192822] transition-colors font-num"
                      >
                        展开更多 List（已显示 {visibleLists.length} / {progress.lists.length}）
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* Quiet Exam Countdown Setup Prompt (only if not yet configured) */}
            {!preferences.examDate && (
              <div className="pt-1 flex justify-center">
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="min-h-[44px] px-3 text-xs text-[#68726D] dark:text-[#848E8A] hover:text-[#124938] dark:hover:text-[#6EC49F] transition-colors"
                >
                  设定考研倒计时，自动反推每日背词量 →
                </button>
              </div>
            )}
          </div>
        )}
      </main>

    </div>
  );
};
