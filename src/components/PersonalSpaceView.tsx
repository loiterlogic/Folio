import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  Flame,
  Settings,
  Upload,
} from 'lucide-react';
import type { AppStoreData, BookId, HeatmapDay } from '../types/vocab';
import { WORDBOOK_META, WORDBOOK_WORDS } from '../data/wordbooks';
import {
  BOOK_IDS,
  computeExamCountdown,
  computeFamiliarityDistribution,
  computeLearnedAverageFamiliarity,
  computeStudyStreak,
  getStudyHeatmapDays,
  HEATMAP_MAX_LEVEL_MIN_WORDS,
  MAX_FAMILIARITY,
  validateBackupData,
} from '../utils/studyEngine';
import { downloadTextFile } from '../utils/storage';
import { BookPickerSheet } from './BookPickerSheet';
import { MilestoneBadges } from './MilestoneBadges';
import coverArt2x from '../assets/brand/hero-card@2x.jpg';
import coverArt1x from '../assets/brand/hero-card@1x.jpg';

/* A single long strip instead of a range switcher: half a year at a fixed cell
   size, always scrolling horizontally with the newest week pinned right. No
   mode to choose, no scale jump between modes. */
const HEATMAP_DAYS = 180;
const HEATMAP_CELL_SIZE = 15;
const HEATMAP_GAP = 4;

interface PersonalSpaceViewProps {
  store: AppStoreData;
  today: string;
  onOpenSettings: () => void;
  onImportBackup: (data: AppStoreData) => void;
  onNotify: (message: string) => void;
}

const BUCKET_COLORS: Record<string, string> = {
  weak: 'bg-[#DCDFD9] dark:bg-[#2F3734]',
  learning: 'bg-[#94C5AE] dark:bg-[#2A5E4B]',
  familiar: 'bg-[#368567] dark:bg-[#3A8466]',
  mastered: 'bg-[#124938] dark:bg-[#5FB892]',
};

const HEATMAP_CELL_CLASSES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-[#E6E6DF] dark:bg-[#242B28]',
  1: 'bg-[#C4E1D2] dark:bg-[#1B392E]',
  2: 'bg-[#7EC0A2] dark:bg-[#255946]',
  3: 'bg-[#348264] dark:bg-[#387F63]',
  4: 'bg-[#114434] dark:bg-[#5FB892]',
};

interface StatRingProps {
  percent: number;
  value: number;
  decimals?: number;
  unitText: string;
  testId: string;
}

/* cubic-bezier(0.16, 1, 0.3, 1) evaluated on x, so the numeric counter and the
   arc sweep share one curve and finish on the same frame. */
function easeOutBezier(t: number): number {
  const x1 = 0.16;
  const y1 = 1;
  const x2 = 0.3;
  const y2 = 1;
  const curve = (u: number, p1: number, p2: number) =>
    3 * (1 - u) * (1 - u) * u * p1 + 3 * (1 - u) * u * u * p2 + u * u * u;
  let lo = 0;
  let hi = 1;
  let u = t;
  for (let i = 0; i < 12; i += 1) {
    u = (lo + hi) / 2;
    if (curve(u, x1, x2) < t) lo = u;
    else hi = u;
  }
  return curve(u, y1, y2);
}

const StatRing: React.FC<StatRingProps> = ({
  percent,
  value,
  decimals = 0,
  unitText,
  testId,
}) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  // Avoid awkward lone dot artifact at 0% or tiny 1-2% progress
  const effectivePct = clamped === 0 ? 0 : Math.max(clamped, 3);
  const targetOffset = circumference - (effectivePct / 100) * circumference;

  // Starts fully un-drawn, then sweeps to the target: the arc and the number are
  // driven by the same 700ms clock so they land together.
  const [dashOffset, setDashOffset] = useState(circumference);
  const [displayValue, setDisplayValue] = useState(0);
  const fromRef = useRef({ offset: circumference, value: 0 });

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      fromRef.current = { offset: targetOffset, value };
      setDashOffset(targetOffset);
      setDisplayValue(value);
      return;
    }
    const from = fromRef.current;
    const duration = 700;
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = easeOutBezier(t);
      setDashOffset(from.offset + (targetOffset - from.offset) * eased);
      setDisplayValue(from.value + (value - from.value) * eased);
      if (t < 1) {
        frame = window.requestAnimationFrame(step);
      } else {
        fromRef.current = { offset: targetOffset, value };
      }
    };
    frame = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frame);
  }, [targetOffset, value]);

  return (
    <div className="relative w-[84px] h-[84px] mx-auto flex items-center justify-center">
      <svg
        viewBox="0 0 84 84"
        className="w-full h-full -rotate-90"
        aria-hidden="true"
      >
        <circle
          cx="42"
          cy="42"
          r={radius}
          fill="none"
          strokeWidth="6"
          className="stroke-[#EAECE8] dark:stroke-[#232927]"
        />
        {clamped > 0 && (
          <circle
            cx="42"
            cy="42"
            r={radius}
            fill="none"
            strokeWidth="6"
            strokeLinecap={clamped < 5 ? 'butt' : 'round'}
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="stroke-[#124938] dark:stroke-[#5FB892] transition-colors duration-500"
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span
          data-testid={testId}
          className="font-display text-[20px] font-semibold text-[#161918] dark:text-[#EAECEB] tabular-nums"
        >
          {displayValue.toFixed(decimals)}
        </span>
        <span className="mt-0.5 text-[10.5px] font-num text-[#68726D] dark:text-[#848E8A]">
          {unitText}
        </span>
      </div>
    </div>
  );
};

export const PersonalSpaceView: React.FC<PersonalSpaceViewProps> = ({
  store,
  today,
  onOpenSettings,
  onImportBackup,
  onNotify,
}) => {
  const [selectedBookId, setSelectedBookId] = useState<BookId>(store.activeBookId);
  const [showBookPicker, setShowBookPicker] = useState(false);
  const [selectedHeatmapDay, setSelectedHeatmapDay] = useState<HeatmapDay | null>(null);
  const [pressedHeatmapDay, setPressedHeatmapDay] = useState<HeatmapDay | null>(null);
  const heatmapScrollRef = useRef<HTMLDivElement | null>(null);
  const [importStatus, setImportStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const progress = store.books[selectedBookId];
  const bookMeta = WORDBOOK_META[selectedBookId];
  const bookWords = WORDBOOK_WORDS[selectedBookId];
  const totalWords = bookWords.length;

  const todayLog = progress.dailyLogs[today] ?? { learned: 0, reviewed: 0 };
  const learnedLists = progress.lists.filter((l) => l.status === 'learned');
  const totalLists = progress.lists.length;
  const listRatio = totalLists > 0 ? Math.round((learnedLists.length / totalLists) * 100) : 0;

  const avgFamiliarity = computeLearnedAverageFamiliarity(progress);
  const avgPercent = Math.round((avgFamiliarity / MAX_FAMILIARITY) * 100);


  const streak = useMemo(
    () => computeStudyStreak(progress, today),
    [progress, today],
  );

  const distribution = useMemo(
    () => computeFamiliarityDistribution(bookWords, progress.familiarity),
    [bookWords, progress.familiarity],
  );

  const masteredTotal = useMemo(
    () => distribution.find((bucket) => bucket.id === 'mastered')?.count ?? 0,
    [distribution],
  );

  const heatmapDays = useMemo(
    () => getStudyHeatmapDays(progress, HEATMAP_DAYS, today),
    [progress, today],
  );

  // Pads the first week so every column is a real Mon–Sun week (GitHub style).
  // Keep the newest column in view after switching range or book.
  useEffect(() => {
    const node = heatmapScrollRef.current;
    if (node) node.scrollLeft = node.scrollWidth;
  }, [selectedBookId, heatmapDays.length]);

  const heatmapWeeks = useMemo(() => {
    const cols: Array<Array<HeatmapDay | null>> = [];
    const firstDay = heatmapDays[0];
    const leadingBlanks = firstDay
      ? (new Date(`${firstDay.date}T00:00:00`).getDay() + 6) % 7
      : 0;
    const cells: Array<HeatmapDay | null> = [
      ...Array.from({ length: leadingBlanks }, () => null),
      ...heatmapDays,
    ];
    for (let i = 0; i < cells.length; i += 7) {
      const col = cells.slice(i, i + 7);
      while (col.length < 7) col.push(null);
      cols.push(col);
    }
    return cols;
  }, [heatmapDays]);

  const examCountdown = useMemo(
    () =>
      computeExamCountdown(
        store.preferences.examDate,
        totalWords,
        progress,
        today,
      ),
    [store.preferences.examDate, totalWords, progress, today],
  );

  const bookComparison = useMemo(
    () =>
      BOOK_IDS.map((id) => {
        const bp = store.books[id];
        const words = WORDBOOK_WORDS[id];
        const learnedL = bp.lists.filter((l) => l.status === 'learned').length;
        const totalL = bp.lists.length;
        const masteredCount = words.filter(
          (w) => (bp.familiarity[w.id] ?? 0) >= MAX_FAMILIARITY,
        ).length;
        const avg = computeLearnedAverageFamiliarity(bp);
        const pct = totalL > 0 ? Math.round((learnedL / totalL) * 100) : 0;
        return {
          id,
          shortName: WORDBOOK_META[id].shortName,
          totalWords: words.length,
          learnedLists: learnedL,
          totalLists: totalL,
          masteredCount,
          avg,
          pct,
        };
      }),
    [store.books],
  );

  const handleExportJson = () => {
    const filename = `kaoyan-vocab-backup-${today}.json`;
    const serialized = JSON.stringify(store, null, 2);
    downloadTextFile(filename, serialized, 'application/json;charset=utf-8');
    onNotify(`已导出备份 ${filename}`);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      const validated = validateBackupData(parsed);
      if (!validated) {
        setImportStatus({
          type: 'error',
          text: '备份文件格式无效，请选择由本应用导出的 .json 进度文件。',
        });
        return;
      }
      onImportBackup(validated);
      setSelectedBookId(validated.activeBookId);
      setImportStatus({
        type: 'success',
        text: '学习进度已成功恢复，四本词书记录已同步更新。',
      });
    } catch {
      setImportStatus({
        type: 'error',
        text: '无法解析该文件，请确认文件为合法的 JSON 备份。',
      });
    }
  };

  return (
    <div className="min-h-dvh flex flex-col bg-[#F5F5F2] dark:bg-[#111312] transition-colors animate-page-enter">
      {/* Frosted Sticky Top Bar */}
      <header className="sticky top-0 z-30 h-[52px] px-4 bg-[#F5F5F2]/90 dark:bg-[#111312]/90 backdrop-blur-xl border-b border-black/[0.055] dark:border-white/[0.065] flex items-center justify-between gap-2">
        <h1 className="folio-section-title text-[17px] text-[#161918] dark:text-[#EAECEB]">
          个人空间
        </h1>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="进入偏好设置"
          className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#191D1B] border border-black/[0.07] dark:border-white/[0.08] hover:bg-[#FAFAF8] dark:hover:bg-[#222825] text-xs font-semibold text-[#2A312E] dark:text-[#D1D8D5] flex items-center gap-1.5 whitespace-nowrap transition-colors"
        >
          <Settings className="w-3.5 h-3.5 shrink-0" />
          <span>偏好设置</span>
        </button>
      </header>

      <main className="flex-1 px-4 pt-4 pb-24 space-y-4">
        {/* Custom Wordbook Selector Trigger */}
        <section className="space-y-1.5">
          <span className="block text-[11.5px] font-medium text-[#646E69] dark:text-[#8E9A94] px-0.5">
            统计词书（四本独立记录）
          </span>
          <button
            type="button"
            onClick={() => setShowBookPicker(true)}
            aria-label={`选择统计词书，当前 ${bookMeta.name}`}
            className="w-full min-h-[48px] px-4 rounded-2xl folio-card hover:bg-[#FAFAF8] dark:hover:bg-[#1C211F] flex items-center justify-between gap-3 text-left transition-colors"
          >
            <span className="text-[14.5px] font-semibold text-[#161918] dark:text-[#EAECEB] truncate font-num">
              {bookMeta.name}（{totalWords} 词）
            </span>
            <ChevronDown className="w-4 h-4 text-[#646E69] dark:text-[#8E9A94] shrink-0" />
          </button>
        </section>

        {/* Hero Summary Card: Today's Volume + Streak */}
        <section aria-label="核心学习数据" className="space-y-3.5">
          <div className="relative overflow-hidden rounded-[22px] folio-book-cover folio-book-cover--art text-white p-5 border border-black/[0.06] dark:border-white/[0.08]">
            {/* Same bookcloth artwork as the home hero, so the two dark cards on
                different screens read as the same object rather than two greens. */}
            <img
              src={coverArt1x}
              srcSet={`${coverArt1x} 1200w, ${coverArt2x} 2400w`}
              sizes="92vw"
              alt=""
              aria-hidden="true"
              decoding="async"
              className="folio-book-cover__art"
            />
            <div className="relative z-10 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="folio-kicker text-white/70">今日学习概览</span>
              <span
                data-testid="profile-streak-summary"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#EFC378] font-num"
              >
                <Flame className="w-3.5 h-3.5 shrink-0" />
                <span>连续 {streak.currentStreak} 天 · 累计 {streak.totalActiveDays} 天</span>
              </span>
            </div>

            <div className="grid grid-cols-2 divide-x divide-white/12 py-1">
              <div className="pr-4 text-center">
                <div className="font-display text-[36px] font-semibold leading-none text-white tabular-nums">
                  {todayLog.learned}
                </div>
                <div className="mt-1.5 text-xs text-white/70">今日新学词数</div>
              </div>
              <div className="pl-4 text-center">
                <div className="font-display text-[36px] font-semibold leading-none text-[#A8E6C9] tabular-nums">
                  {todayLog.reviewed}
                </div>
                <div className="mt-1.5 text-xs text-white/70">今日复习词数</div>
              </div>
            </div>

            {examCountdown ? (
              <div className="pt-3 border-t border-white/12 flex items-center justify-between gap-2 text-xs text-white/80 font-num">
                <span>
                  距考研 {examCountdown.examDate} 剩{' '}
                  <strong className="text-[#EFC378]">
                    {Math.max(0, examCountdown.daysRemaining)}
                  </strong>{' '}
                  天
                </span>
                <span className="text-[#A8E6C9] font-medium">
                  {examCountdown.estimatedFinishDate
                    ? `预计 ${examCountdown.estimatedFinishDate.slice(5)} 刷完`
                    : `建议 ${examCountdown.recommendedDailyTarget} 词/天`}
                </span>
              </div>
            ) : (
              <div className="pt-3 border-t border-white/12 flex items-center justify-between gap-2 text-xs text-white/70">
                <span>尚未设定考研倒计时日期</span>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="min-h-[44px] inline-flex items-center px-1 -mx-1 text-[#A8E6C9] font-medium hover:underline"
                >
                  去设置 →
                </button>
              </div>
            )}
            </div>
          </div>

          {/* Twin Circular Progress Ring Cards */}
          <div className="grid grid-cols-2 gap-3">
            <div className="folio-card rounded-2xl p-4 text-center space-y-2.5">
              <StatRing
                percent={avgPercent}
                value={avgFamiliarity}
                decimals={1}
                unitText="/ 20"
                testId="avg-familiarity-value"
              />
              <div>
                <div className="text-[13px] font-semibold text-[#161918] dark:text-[#EAECEB]">
                  平均熟记值
                </div>
                <div className="mt-0.5 text-[11px] text-[#68726D] dark:text-[#8E9A94]">
                  仅统计已学 List
                </div>
              </div>
            </div>

            <div className="folio-card rounded-2xl p-4 text-center space-y-2.5">
              <StatRing
                percent={listRatio}
                value={learnedLists.length}
                unitText={`/ ${totalLists > 0 ? totalLists : '未设'}`}
                testId="list-progress-value"
              />
              <div>
                <div className="text-[13px] font-semibold text-[#161918] dark:text-[#EAECEB]">
                  List 进度
                </div>
                <div className="mt-0.5 text-[11px] text-[#68726D] dark:text-[#8E9A94] font-num truncate">
                  {progress.dailyTarget
                    ? `${progress.dailyTarget} 词/天 · ${totalWords} 词`
                    : `${bookMeta.shortName}未设计划`}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Familiarity Distribution Histogram (4 Buckets) */}
        <section
          aria-labelledby="distribution-heading"
          data-testid="familiarity-distribution-section"
          className="folio-card rounded-2xl p-4 space-y-3.5"
        >
          <div className="flex items-baseline justify-between gap-2">
            <h2
              id="distribution-heading"
              className="folio-section-title text-[15px] text-[#161918] dark:text-[#EAECEB]"
            >
              熟记度分布
            </h2>
            <span className="text-[11.5px] text-[#68726D] dark:text-[#8E9A94] font-num">
              全书 {totalWords} 词
            </span>
          </div>

          <div className="h-2.5 w-full rounded-full overflow-hidden flex gap-[2px] bg-[#ECECE6] dark:bg-[#222825]">
            {distribution.map((b) =>
              b.count > 0 ? (
                <div
                  key={b.id}
                  style={{ width: `${(b.count / Math.max(1, totalWords)) * 100}%` }}
                  className={`${BUCKET_COLORS[b.id]} h-full first:rounded-l-full last:rounded-r-full transition-colors`}
                  title={`${b.label} (${b.rangeLabel}): ${b.count} 词 (${b.percent}%)`}
                />
              ) : null,
            )}
          </div>

          <div className="grid grid-cols-4 gap-2 pt-0.5">
            {distribution.map((b) => (
              <div key={b.id} className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-[11px] text-[#5C6461] dark:text-[#A2ADA8]">
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${BUCKET_COLORS[b.id]}`} />
                  <span>{b.label}</span>
                </div>
                <div className="font-num text-[14.5px] font-bold text-[#161918] dark:text-[#EAECEB]">
                  {b.count}
                </div>
                <div className="font-num text-[11px] text-[#646E69] dark:text-[#8E9A94]">
                  {b.rangeLabel} · {b.percent}%
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Study Heatmap */}
        <section
          aria-labelledby="heatmap-heading"
          data-testid="study-heatmap-section"
          className="folio-card rounded-2xl p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2
              id="heatmap-heading"
              className="folio-section-title text-[15px] text-[#161918] dark:text-[#EAECEB]"
            >
              学习热力图
            </h2>
            <div
              role="group"
              aria-label={`当日新学加复习：0 词至 ${HEATMAP_MAX_LEVEL_MIN_WORDS} 词及以上`}
              className="flex items-center gap-1 text-[11px] text-[#646E69] dark:text-[#8E9A94] font-num"
            >
              <span aria-hidden="true">0</span>
              {([0, 1, 2, 3, 4] as const).map((lvl) => (
                <span
                  key={lvl}
                  aria-hidden="true"
                  className={`w-2.5 h-2.5 rounded-[3px] ${HEATMAP_CELL_CLASSES[lvl]}`}
                />
              ))}
              <span aria-hidden="true">{HEATMAP_MAX_LEVEL_MIN_WORDS}+ 词</span>
            </div>
          </div>

          <div
            ref={heatmapScrollRef}
            className="overflow-x-auto overscroll-x-contain -mx-1 px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <div
              className="grid w-max"
              style={{
                gap: `${HEATMAP_GAP}px`,
                gridTemplateColumns: `repeat(${heatmapWeeks.length}, ${HEATMAP_CELL_SIZE}px)`,
              }}
            >
              {heatmapWeeks.map((week, wIdx) => (
                <div key={wIdx} className="grid grid-rows-7" style={{ gap: `${HEATMAP_GAP}px` }}>
                  {week.map((day, dIdx) =>
                    day ? (
                      <button
                        key={day.date}
                        type="button"
                        onClick={() => setSelectedHeatmapDay(day)}
                        onPointerDown={() => setPressedHeatmapDay(day)}
                        onPointerUp={() => setPressedHeatmapDay(null)}
                        onPointerLeave={() => setPressedHeatmapDay(null)}
                        onPointerCancel={() => setPressedHeatmapDay(null)}
                        onFocus={() => setPressedHeatmapDay(day)}
                        onBlur={() => setPressedHeatmapDay(null)}
                        aria-label={`${day.date} 共学习 ${day.total} 词`}
                        title={`${day.date}：新学 ${day.learned} 词 · 复习 ${day.reviewed} 词`}
                        style={{ width: HEATMAP_CELL_SIZE, height: HEATMAP_CELL_SIZE }}
                        className={`relative rounded-[3.5px] transition-transform duration-150 hover:scale-110 active:scale-90 motion-reduce:transition-none after:absolute after:-inset-[6px] after:content-[""] ${
                          HEATMAP_CELL_CLASSES[day.level]
                        } ${
                          selectedHeatmapDay?.date === day.date
                            ? 'ring-2 ring-[#161918] dark:ring-[#EAECEB]'
                            : ''
                        }`}
                      />
                    ) : (
                      <span key={`blank-${wIdx}-${dIdx}`} aria-hidden="true" />
                    ),
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="text-[11.5px] text-[#646E69] dark:text-[#94A09A] font-num min-h-[18px]">
            {pressedHeatmapDay
              ? `${pressedHeatmapDay.date}：${pressedHeatmapDay.total} 词`
              : selectedHeatmapDay
                ? `${selectedHeatmapDay.date}：新学 ${selectedHeatmapDay.learned} 词 · 复习 ${selectedHeatmapDay.reviewed} 词（共 ${selectedHeatmapDay.total} 词）`
                : '颜色按当日新学＋复习总数计算，点按色块查看明细'}
          </div>
        </section>

        {/* Milestone badges — sits right under the heatmap, where the streak that
            feeds them is already on screen. */}
        <MilestoneBadges currentStreak={streak.currentStreak} masteredCount={masteredTotal} />

        {/* Four Wordbooks Overview Comparison — Single-level card with hairline rows (no card-in-card) */}
        <section
          aria-labelledby="books-compare-heading"
          data-testid="books-comparison-section"
          className="folio-card rounded-2xl overflow-hidden"
        >
          <div className="px-4 py-3.5 flex items-baseline justify-between gap-2">
            <h2
              id="books-compare-heading"
              className="folio-section-title text-[15px] text-[#161918] dark:text-[#EAECEB]"
            >
              四本词书进度总览
            </h2>
            <span className="text-[11px] text-[#68726D] dark:text-[#8E9A94]">
              点按切换统计
            </span>
          </div>

          <div className="border-t border-black/[0.055] dark:border-white/[0.06] divide-y divide-black/[0.05] dark:divide-white/[0.06]">
            {bookComparison.map((row) => {
              const active = row.id === selectedBookId;
              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => {
                    setSelectedBookId(row.id);
                    setSelectedHeatmapDay(null);
                  }}
                  className={`w-full px-4 py-3 text-left space-y-2 transition-colors ${
                    active
                      ? 'bg-[#EDF5F1] dark:bg-[#1A2923]'
                      : 'hover:bg-black/[0.02] dark:hover:bg-white/[0.025]'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span
                      className={`text-[13.5px] font-semibold ${
                        active
                          ? 'text-[#124938] dark:text-[#6EC49F]'
                          : 'text-[#161918] dark:text-[#EAECEB]'
                      }`}
                    >
                      {row.shortName}
                      <span className="ml-1.5 font-normal text-[#68726D] dark:text-[#8E9A94] font-num text-[11.5px]">
                        {row.totalWords}词
                      </span>
                    </span>
                    <span className="text-[11px] text-[#5C6461] dark:text-[#9CA6A1] font-num">
                      {row.totalLists > 0
                        ? `${row.learnedLists}/${row.totalLists}组 · 掌握 ${row.masteredCount} · 均熟 ${row.avg.toFixed(1)}`
                        : `未设计划 · 掌握 ${row.masteredCount}`}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#124938] dark:bg-[#5FB892] transition-colors duration-300"
                      style={{ width: `${row.pct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Local Data Backup & Restore */}
        <section
          aria-labelledby="backup-heading"
          className="folio-card rounded-2xl p-4 space-y-3"
        >
          <div>
            <h2
              id="backup-heading"
              className="folio-section-title text-[15px] text-[#161918] dark:text-[#EAECEB]"
            >
              本地数据备份与恢复
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#646E69] dark:text-[#8E9894]">
              所有进度与偏好设置均离线保存在本地数据库（IndexedDB）。定期导出 JSON 备份可防换机丢数据；单本重置请前往右上角「偏好设置」。
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleExportJson}
              className="min-h-[46px] px-3 rounded-xl bg-[#124938] hover:bg-[#0D392C] dark:bg-[#236B50] dark:hover:bg-[#2A7C5D] text-white text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>导出进度 (.json)</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[46px] px-3 rounded-xl bg-black/[0.045] dark:bg-white/[0.07] hover:bg-black/[0.08] dark:hover:bg-white/[0.11] text-[#161918] dark:text-[#EAECEB] text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Upload className="w-4 h-4 shrink-0" />
              <span>导入恢复进度</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              aria-label="选择 JSON 备份文件"
              className="hidden"
            />
          </div>

          {importStatus && (
            <p
              role="status"
              className={`text-xs font-medium pt-1 ${
                importStatus.type === 'success'
                  ? 'text-[#124938] dark:text-[#6EC49F]'
                  : 'text-[#B42318] dark:text-[#F49C96]'
              }`}
            >
              {importStatus.text}
            </p>
          )}
        </section>
      </main>

      {showBookPicker && (
        <BookPickerSheet
          selectedBookId={selectedBookId}
          books={store.books}
          title="选择要查看的统计词书"
          onSelect={(id) => {
            setSelectedBookId(id);
            setSelectedHeatmapDay(null);
          }}
          onClose={() => setShowBookPicker(false)}
        />
      )}
    </div>
  );
};
