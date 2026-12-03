import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import type { BookId, BookProgress } from '../types/vocab';
import { WORDBOOK_META } from '../data/wordbooks';
import {
  buildCalendarMonthGrid,
  computeListAverageFamiliarity,
  getCalendarDayDetail,
  getUpcomingReviewForecast,
} from '../utils/studyEngine';
import { BookPickerSheet } from './BookPickerSheet';
import { EmptyState } from './EmptyState';

interface CalendarViewProps {
  activeBookId: BookId;
  books: Record<BookId, BookProgress>;
  today: string;
  onSelectBook: (bookId: BookId) => void;
  onOpenList: (bookId: BookId, listId: string) => void;
  onBack: () => void;
}

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

export const CalendarView: React.FC<CalendarViewProps> = ({
  activeBookId,
  books,
  today,
  onSelectBook,
  onOpenList,
  onBack,
}) => {
  const [todayYear, todayMonth] = today.split('-').map(Number);
  const [viewYear, setViewYear] = useState<number>(todayYear);
  const [viewMonthIndex, setViewMonthIndex] = useState<number>(todayMonth - 1);
  const [selectedDate, setSelectedDate] = useState<string>(today);
  const [showBookPicker, setShowBookPicker] = useState(false);

  const progress = books[activeBookId];
  const bookMeta = WORDBOOK_META[activeBookId];

  const cells = useMemo(
    () => buildCalendarMonthGrid(viewYear, viewMonthIndex, progress, today),
    [viewYear, viewMonthIndex, progress, today],
  );

  const selectedDetail = useMemo(
    () => getCalendarDayDetail(selectedDate, progress, today),
    [selectedDate, progress, today],
  );

  const forecast = useMemo(
    () => getUpcomingReviewForecast(progress, 7, today),
    [progress, today],
  );

  const maxForecastLists = Math.max(1, ...forecast.map((d) => d.listCount));

  const handlePrevMonth = () => {
    if (viewMonthIndex === 0) {
      setViewYear((y) => y - 1);
      setViewMonthIndex(11);
    } else {
      setViewMonthIndex((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonthIndex === 11) {
      setViewYear((y) => y + 1);
      setViewMonthIndex(0);
    } else {
      setViewMonthIndex((m) => m + 1);
    }
  };

  const handleJumpToday = () => {
    setViewYear(todayYear);
    setViewMonthIndex(todayMonth - 1);
    setSelectedDate(today);
  };

  const isViewingCurrentMonth =
    viewYear === todayYear && viewMonthIndex === todayMonth - 1;

  return (
    <div className="min-h-dvh flex flex-col bg-[#F5F5F2] dark:bg-[#111312] transition-colors animate-page-enter">
      {/* Frosted Sticky Top Bar */}
      <header className="sticky top-0 z-30 h-[52px] px-4 bg-[#F5F5F2]/90 dark:bg-[#111312]/90 backdrop-blur-xl border-b border-black/[0.055] dark:border-white/[0.065] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="返回首页"
            className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-xl text-[#4B5350] dark:text-[#BAC3BF] hover:bg-black/[0.045] dark:hover:bg-white/[0.07] transition-colors shrink-0"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <h1 className="folio-section-title text-[17px] text-[#161918] dark:text-[#EAECEB] whitespace-nowrap">
            复习日历
          </h1>
        </div>

        <button
          type="button"
          onClick={() => setShowBookPicker(true)}
          aria-label={`选择词书，当前 ${bookMeta.shortName}`}
          className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#191D1B] border border-black/[0.07] dark:border-white/[0.08] hover:bg-[#FAFAF8] dark:hover:bg-[#222825] text-xs font-semibold text-[#161918] dark:text-[#EAECEB] flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
        >
          <span>{bookMeta.shortName}</span>
          <ChevronDown className="w-3.5 h-3.5 text-[#5F6A65] dark:text-[#8E9894]" />
        </button>
      </header>

      <main className="flex-1 px-4 pt-4 pb-24 space-y-4">
        {/* Monthly Calendar Card */}
        <section
          aria-label="月度复习排期"
          className="folio-card rounded-2xl p-4 space-y-3"
        >
          {/* Month Controls — Unified clean sans typography (no Fraunces/CJK clash) */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label="上个月"
                className="min-h-[44px] min-w-[44px] -ml-1.5 flex items-center justify-center rounded-xl text-[#4B5350] dark:text-[#BAC3BF] hover:bg-black/[0.045] dark:hover:bg-white/[0.07] transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-[16px] font-bold tracking-[-0.015em] text-[#161918] dark:text-[#EAECEB] px-1 font-num">
                {viewYear} 年 {viewMonthIndex + 1} 月
              </span>
              <button
                type="button"
                onClick={handleNextMonth}
                aria-label="下个月"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#4B5350] dark:text-[#BAC3BF] hover:bg-black/[0.045] dark:hover:bg-white/[0.07] transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {!isViewingCurrentMonth || selectedDate !== today ? (
              <button
                type="button"
                onClick={handleJumpToday}
                className="min-h-[44px] px-2.5 rounded-xl bg-[#EAF4EF] dark:bg-[#1B3128] text-[#124938] dark:text-[#6EC49F] text-xs font-semibold whitespace-nowrap transition-colors"
              >
                回到今日
              </button>
            ) : (
              <span className="text-[11px] font-num text-[#68726D] dark:text-[#848E8A]">
                1·2·4·7·15·30 天
              </span>
            )}
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 text-center text-[11px] font-medium text-[#68726D] dark:text-[#7E8884]">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>

          {/* 42-Day Calendar Grid — Dual-State (Checked-in ✓ + Scheduled nL never overwrite each other) */}
          <div className="grid grid-cols-7 gap-1" data-testid="calendar-grid">
            {cells.map((cell) => {
              const isSelected = cell.date === selectedDate;
              const hasStudied = cell.learnedCount + cell.reviewedCount > 0;
              const hasScheduled = cell.scheduledCount > 0;

              return (
                <button
                  key={cell.date}
                  type="button"
                  onClick={() => setSelectedDate(cell.date)}
                  aria-label={`${cell.date}${cell.isToday ? ' 今日' : ''}${
                    hasScheduled ? ` 待复习 ${cell.scheduledCount} 个List` : ''
                  }${hasStudied ? ` 已打卡 ${cell.learnedCount + cell.reviewedCount} 词` : ''}`}
                  aria-pressed={isSelected}
                  className={`min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-0.5 relative transition-colors ${
                    isSelected
                      ? 'bg-[#124938] dark:bg-[#236B50] text-white font-semibold'
                      : cell.isToday
                        ? 'bg-[#E8F3EE] dark:bg-[#1B3128] ring-1 ring-inset ring-[#124938]/30 dark:ring-[#5FB892]/35 text-[#0F3D2E] dark:text-[#8ED4B5] font-semibold'
                        : hasScheduled
                          ? 'bg-[#F4F7F5] dark:bg-[#1A221F] text-[#161918] dark:text-[#EAECEB] hover:bg-[#EAF4EF] dark:hover:bg-[#1F2E28]'
                          : cell.inCurrentMonth
                            ? 'text-[#161918] dark:text-[#DEE4E1] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                            : 'text-[#B8BFBC] dark:text-[#4F5854] hover:bg-black/[0.025] dark:hover:bg-white/[0.03]'
                  }`}
                >
                  {/* Top-right Check Indicator when studied (visible even when scheduledCount > 0!) */}
                  {hasStudied && (
                    <span
                      aria-hidden="true"
                      className={`absolute top-1 right-1 flex items-center justify-center ${
                        isSelected
                          ? 'text-[#B7EAD3]'
                          : 'text-[#124938] dark:text-[#6EC49F]'
                      }`}
                    >
                      <Check className="w-2.5 h-2.5" strokeWidth={3} />
                    </span>
                  )}

                  <span className="text-[13px] font-num leading-none">
                    {cell.dayOfMonth}
                  </span>

                  <div className="h-3.5 flex items-center justify-center text-[10px] font-num leading-none">
                    {hasScheduled ? (
                      <span
                        className={
                          isSelected
                            ? 'text-[#B7EAD3] font-semibold'
                            : cell.overdueCount > 0
                              ? 'text-[#B46E1E] dark:text-[#E5B067] font-semibold'
                              : 'text-[#124938] dark:text-[#6EC49F] font-semibold'
                        }
                      >
                        {cell.scheduledCount}L
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Quiet Legend */}
          <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#68726D] dark:text-[#8E9A94] border-t border-black/[0.05] dark:border-white/[0.06]">
            <span className="inline-flex items-center gap-1">
              <Check className="w-3 h-3 text-[#124938] dark:text-[#6EC49F]" strokeWidth={2.6} />
              <span>右上角勾 = 当日已打卡</span>
            </span>
            <span>底部 L = 待复习 List 数</span>
          </div>
        </section>

        {/* Selected Day Details — Clean single-level card with hairline dividers */}
        <section
          aria-labelledby="calendar-day-detail-heading"
          className="folio-card rounded-2xl overflow-hidden"
        >
          <div className="px-4 py-3.5 flex items-baseline justify-between gap-2">
            <h2
              id="calendar-day-detail-heading"
              className="text-[14.5px] font-semibold text-[#161918] dark:text-[#EAECEB] font-num"
            >
              {selectedDetail.date}
              {selectedDetail.date === today ? '（今日）' : ''}
            </h2>
            <span className="text-xs text-[#6E7672] dark:text-[#8E9894] font-num">
              {selectedDetail.learned + selectedDetail.reviewed > 0
                ? `已学 ${selectedDetail.learned} · 复习 ${selectedDetail.reviewed} 词`
                : '暂无打卡记录'}
            </span>
          </div>

          {selectedDetail.scheduledLists.length === 0 ? (
            <EmptyState
              art="checkin"
              compact
              title="这天还没有打卡记录"
              description="该日没有排期的艾宾浩斯复习 List，去刷一组词就会点亮这一格。"
            />
          ) : (
            <div className="border-t border-black/[0.055] dark:border-white/[0.06] divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {selectedDetail.scheduledLists.map(({ list, round, isOverdue }) => {
                const avg = computeListAverageFamiliarity(
                  list.wordIds,
                  progress.familiarity,
                );
                return (
                  <button
                    key={list.id}
                    type="button"
                    onClick={() => onOpenList(activeBookId, list.id)}
                    className="w-full min-h-[58px] px-4 py-3 text-left flex items-center justify-between gap-2 hover:bg-[#F5FAF7] dark:hover:bg-[#192822] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2">
                        <span className="text-sm font-semibold text-[#161918] dark:text-[#EAECEB]">
                          List {list.listNumber}
                        </span>
                        <span
                          className={`text-xs font-medium ${
                            isOverdue
                              ? 'text-[#B46E1E] dark:text-[#E5B067]'
                              : 'text-[#124938] dark:text-[#6EC49F]'
                          }`}
                        >
                          第 {round} 轮复习{isOverdue ? '（已顺延）' : ''}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11.5px] text-[#68726D] dark:text-[#8E9A94] font-num">
                        {list.wordIds.length} 词 · 均熟 {avg.toFixed(1)}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#124938] dark:text-[#6EC49F] shrink-0" />
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Upcoming 7-Day Review Load Forecast — Clean spacious vertical bar chart (no cramped 9.5px cards) */}
        <section
          aria-labelledby="forecast-heading"
          className="folio-card rounded-2xl p-4 space-y-3"
        >
          <div className="flex items-baseline justify-between gap-2">
            <h2
              id="forecast-heading"
              className="text-[14px] font-semibold text-[#161918] dark:text-[#EAECEB]"
            >
              未来 7 天复习负载
            </h2>
            <span className="text-[11px] text-[#68726D] dark:text-[#8E9A94]">
              点按柱体查看当日
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1.5 items-end h-[112px] pt-2">
            {forecast.map((day) => {
              const active = day.date === selectedDate;
              const barPct =
                day.listCount > 0
                  ? Math.max(18, Math.round((day.listCount / maxForecastLists) * 100))
                  : 0;
              return (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => setSelectedDate(day.date)}
                  aria-label={`${day.date} 待复习 ${day.listCount} 组共 ${day.wordCount} 词`}
                  aria-pressed={active}
                  className="h-full rounded-xl py-1 px-0.5 flex flex-col items-center justify-end gap-1.5 hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors"
                >
                  <span
                    className={`text-[11px] font-num leading-none h-3 ${
                      day.listCount > 0
                        ? 'font-semibold text-[#124938] dark:text-[#6EC49F]'
                        : 'text-transparent'
                    }`}
                  >
                    {day.listCount > 0 ? `${day.listCount}L` : '0'}
                  </span>

                  <div className="w-4 flex-1 flex items-end justify-center">
                    {day.listCount > 0 ? (
                      <div
                        className={`w-full rounded-t-md rounded-b-[2px] transition-colors ${
                          active
                            ? 'bg-[#124938] dark:bg-[#6EC49F]'
                            : 'bg-[#73B096] dark:bg-[#3A7D62]'
                        }`}
                        style={{ height: `${barPct}%` }}
                      />
                    ) : (
                      <div className="w-full h-[3px] rounded-full bg-black/[0.07] dark:bg-white/[0.08]" />
                    )}
                  </div>

                  <span
                    className={`text-[10.5px] font-num leading-none px-1.5 py-0.5 rounded-md whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#124938] dark:bg-[#236B50] text-white font-semibold'
                        : 'text-[#646E69] dark:text-[#8E9A94]'
                    }`}
                  >
                    {day.label}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </main>

      {showBookPicker && (
        <BookPickerSheet
          selectedBookId={activeBookId}
          books={books}
          title="切换日历所属词书"
          onSelect={onSelectBook}
          onClose={() => setShowBookPicker(false)}
        />
      )}
    </div>
  );
};
