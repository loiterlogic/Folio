import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  ChevronRight,
  HeartHandshake,
  Minus,
  Moon,
  Plus,
  RotateCcw,
  Sun,
  Type,
  Volume2,
} from 'lucide-react';
import type { AiSettings } from '../types/ai';
import type {
  AppFontSize,
  AppTheme,
  AppWordFont,
  BookId,
  BookProgress,
  SpeechAccent,
  UserPreferences,
} from '../types/vocab';
import { WORDBOOK_META, WORDBOOK_WORDS } from '../data/wordbooks';
import { BOOK_IDS, diffDays } from '../utils/studyEngine';
import { speakWord } from '../utils/speech';
import { AiEngineSettingsSection } from './AiEngineSettingsSection';
import { AboutSheet } from './AboutSheet';

interface SettingsViewProps {
  preferences: UserPreferences;
  aiSettings: AiSettings;
  books: Record<BookId, BookProgress>;
  today: string;
  focusSection?: 'ai';
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onUpdateAiSettings: (next: AiSettings) => void;
  onResetBook: (bookId: BookId) => void;
  onNotify: (message: string) => void;
  onBack: () => void;
}

const RATE_OPTIONS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 0.78, label: '0.8x 慢速' },
  { value: 0.94, label: '标准' },
  { value: 1.08, label: '1.1x 偏快' },
  { value: 1.22, label: '1.2x 快速' },
];

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseDateParts(dateStr: string | null, fallbackDate: string): [number, number, number] {
  const source = dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? dateStr : fallbackDate;
  const [y, m, d] = source.split('-').map(Number);
  return [y || 2026, m || 12, d || 19];
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  preferences,
  aiSettings,
  books,
  today,
  focusSection,
  onUpdatePreferences,
  onUpdateAiSettings,
  onResetBook,
  onNotify,
  onBack,
}) => {
  const [confirmResetBookId, setConfirmResetBookId] = useState<BookId | null>(null);
  const [showAbout, setShowAbout] = useState(false);
  const aiSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (focusSection !== 'ai') return;
    const timer = window.setTimeout(() => {
      aiSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [focusSection]);

  const todayYear = Number(today.slice(0, 4));
  const examPresets = [
    { label: `${todayYear} 考研初试`, date: `${todayYear}-12-19` },
    { label: `${todayYear + 1} 考研初试`, date: `${todayYear + 1}-12-18` },
  ];

  const daysToExam =
    preferences.examDate !== null ? diffDays(today, preferences.examDate) : null;

  const [pickerYear, pickerMonth, pickerDay] = parseDateParts(
    preferences.examDate,
    `${todayYear}-12-19`,
  );

  const commitExamDate = (year: number, month: number, day: number) => {
    const safeYear = Math.max(todayYear - 1, Math.min(todayYear + 6, year));
    const safeMonth = Math.max(1, Math.min(12, month));
    const maxDay = getDaysInMonth(safeYear, safeMonth);
    const safeDay = Math.max(1, Math.min(maxDay, day));
    onUpdatePreferences({
      examDate: `${safeYear}-${pad2(safeMonth)}-${pad2(safeDay)}`,
    });
  };

  const handleTestSpeech = () => {
    speakWord('accomplish', {
      accent: preferences.accent,
      rate: preferences.speechRate,
    });
  };

  return (
    <div className="min-h-dvh flex flex-col bg-[#F5F5F2] dark:bg-[#111312] transition-colors animate-page-enter">
      {/* Frosted Sticky Top Bar */}
      <header className="sticky top-0 z-30 h-[52px] px-2.5 bg-[#F5F5F2]/88 dark:bg-[#111312]/88 backdrop-blur-xl border-b border-black/[0.05] dark:border-white/[0.06] flex items-center gap-1">
        <button
          type="button"
          onClick={onBack}
          aria-label="返回"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#2F363C] dark:text-[#CFD7D3] hover:bg-black/[0.045] dark:hover:bg-white/[0.07] transition-colors shrink-0"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-[16px] font-semibold tracking-[-0.015em] text-[#14171A] dark:text-[#ECEFEA] truncate">
          偏好设置
        </h1>
      </header>

      <main className="flex-1 px-4 pt-4 pb-14 space-y-4">
        {/* Section 1: 视觉与阅读 */}
        <section
          aria-labelledby="settings-display-heading"
          className="folio-card rounded-2xl p-4 space-y-4"
        >
          <h2
            id="settings-display-heading"
            className="folio-section-title text-[15px] text-[#14171A] dark:text-[#ECEFEA]"
          >
            视觉与阅读
          </h2>

          {/* Theme Switch */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#5C646C] dark:text-[#98A29E]">
                外观主题
              </span>
              <span className="text-xs text-[#828A92] dark:text-[#848E8A]">
                {preferences.theme === 'dark' ? '暖炭深色' : '纸感浅色'}
              </span>
            </div>
            <div
              role="group"
              aria-label="切换外观主题"
              className="grid grid-cols-2 gap-1 p-1 rounded-2xl folio-segment-track"
            >
              {(
                [
                  { id: 'light' as AppTheme, label: '纸感浅色', icon: Sun },
                  { id: 'dark' as AppTheme, label: '护眼深色', icon: Moon },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const active = preferences.theme === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onUpdatePreferences({ theme: id })}
                    className={`min-h-[44px] px-3 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                      active
                        ? 'folio-segment-active text-[#14171A] dark:text-[#F2F5F3] font-semibold'
                        : 'text-[#646B72] dark:text-[#8E9893] hover:text-[#14171A] dark:hover:text-[#ECEFEA]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Font Size Switch */}
          <div className="space-y-2 pt-3 border-t border-black/[0.05] dark:border-white/[0.06]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#5C646C] dark:text-[#98A29E]">
                刷词字号
              </span>
              <span className="text-xs text-[#828A92] dark:text-[#848E8A]">
                {preferences.fontSize === 'large' ? '大字上下双层' : '标准紧凑单行'}
              </span>
            </div>
            <div
              role="group"
              aria-label="切换刷词字号"
              className="grid grid-cols-2 gap-1 p-1 rounded-2xl folio-segment-track"
            >
              {(
                [
                  { id: 'normal' as AppFontSize, label: '标准字号' },
                  { id: 'large' as AppFontSize, label: '大字号' },
                ] as const
              ).map((opt) => {
                const active = preferences.fontSize === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onUpdatePreferences({ fontSize: opt.id })}
                    className={`min-h-[44px] px-3 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                      active
                        ? 'folio-segment-active text-[#14171A] dark:text-[#F2F5F3] font-semibold'
                        : 'text-[#646B72] dark:text-[#8E9893] hover:text-[#14171A] dark:hover:text-[#ECEFEA]'
                    }`}
                  >
                    <Type className="w-3.5 h-3.5 shrink-0" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Word Headword Font Switch (Serif vs Sans) */}
          <div className="space-y-2 pt-3 border-t border-black/[0.05] dark:border-white/[0.06]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#5C646C] dark:text-[#98A29E]">
                英文词头字体
              </span>
              <span className="text-xs text-[#828A92] dark:text-[#848E8A]">
                {preferences.wordFont === 'serif' ? '书卷衬线 · 词典韵味' : '现代无衬线 · 利落清晰'}
              </span>
            </div>
            <div
              role="group"
              aria-label="切换英文词头字体"
              className="grid grid-cols-2 gap-1 p-1 rounded-2xl folio-segment-track"
            >
              {(
                [
                  { id: 'serif' as AppWordFont, label: '书卷衬线', sampleClass: 'font-display' },
                  { id: 'sans' as AppWordFont, label: '现代无衬线', sampleClass: 'font-sans' },
                ] as const
              ).map((opt) => {
                const active = preferences.wordFont === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onUpdatePreferences({ wordFont: opt.id })}
                    className={`min-h-[44px] px-3 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                      active
                        ? 'folio-segment-active text-[#14171A] dark:text-[#F2F5F3] font-semibold'
                        : 'text-[#646B72] dark:text-[#8E9893] hover:text-[#14171A] dark:hover:text-[#ECEFEA]'
                    }`}
                  >
                    <span className={`${opt.sampleClass} text-[13px] font-semibold leading-none`}>
                      Aa
                    </span>
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Section 2: 发音偏好 */}
        <section
          aria-labelledby="settings-speech-heading"
          className="folio-card rounded-2xl p-4 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2
              id="settings-speech-heading"
              className="folio-section-title text-[15px] text-[#14171A] dark:text-[#ECEFEA]"
            >
              朗读发音
            </h2>
            <button
              type="button"
              onClick={handleTestSpeech}
              className="min-h-[44px] px-3 rounded-xl bg-[#EAF3EE] dark:bg-[#182B22] hover:bg-[#DCECE4] dark:hover:bg-[#1F372C] text-xs font-semibold text-[#124938] dark:text-[#6EC49F] flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Volume2 className="w-3.5 h-3.5 shrink-0" />
              <span>试听</span>
            </button>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#5C646C] dark:text-[#98A29E]">
              口音偏好
            </span>
            <div
              role="group"
              aria-label="选择英语口音"
              className="grid grid-cols-2 gap-1 p-1 rounded-2xl folio-segment-track"
            >
              {(
                [
                  { id: 'en-US' as SpeechAccent, label: '美式发音 (US)' },
                  { id: 'en-GB' as SpeechAccent, label: '英式发音 (UK)' },
                ] as const
              ).map((opt) => {
                const active = preferences.accent === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onUpdatePreferences({ accent: opt.id })}
                    className={`min-h-[44px] px-2.5 rounded-xl text-xs whitespace-nowrap transition-colors ${
                      active
                        ? 'folio-segment-active text-[#14171A] dark:text-[#F2F5F3] font-semibold'
                        : 'text-[#646B72] dark:text-[#8E9893] hover:text-[#14171A] dark:hover:text-[#ECEFEA] font-medium'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-black/[0.05] dark:border-white/[0.06]">
            <span className="block text-xs font-medium text-[#5C646C] dark:text-[#98A29E]">
              朗读语速
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {RATE_OPTIONS.map((opt) => {
                const active = Math.abs(preferences.speechRate - opt.value) < 0.03;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onUpdatePreferences({ speechRate: opt.value })}
                    className={`min-h-[44px] px-1.5 rounded-xl text-xs whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#124938] dark:bg-[#1D6E52] text-white font-semibold'
                        : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#3A424A] dark:text-[#C5CDC9] hover:bg-black/[0.07]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Section 3: AI 引擎（DeepSeek） */}
        <div ref={aiSectionRef} className="scroll-mt-20">
          <AiEngineSettingsSection
            aiSettings={aiSettings}
            onUpdateAiSettings={onUpdateAiSettings}
            highlighted={focusSection === 'ai'}
          />
        </div>

        {/* Section 4: 考研倒计时目标日 (Custom Theme-Aware Date Stepper) */}
        <section
          aria-labelledby="settings-exam-heading"
          className="folio-card rounded-2xl p-4 space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2
              id="settings-exam-heading"
              className="folio-section-title text-[15px] text-[#14171A] dark:text-[#ECEFEA] flex items-center gap-1.5"
            >
              <Calendar className="w-4 h-4 text-[#B46E1E] dark:text-[#E5B870]" />
              <span>考研倒计时</span>
            </h2>
            {preferences.examDate && (
              <button
                type="button"
                onClick={() => onUpdatePreferences({ examDate: null })}
                className="text-xs text-[#7A828A] dark:text-[#8E9893] hover:text-[#C53030] dark:hover:text-[#E57373] transition-colors"
              >
                清除日期
              </button>
            )}
          </div>

          <p className="text-xs leading-relaxed text-[#646E69] dark:text-[#8E9893]">
            设定目标初试日期后，首页与计划设置将自动计算预计刷完日期，并反推建议每日词量。
          </p>

          {/* Preset Quick Buttons */}
          <div className="flex flex-wrap gap-2">
            {examPresets.map((preset) => {
              const active = preferences.examDate === preset.date;
              return (
                <button
                  key={preset.date}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onUpdatePreferences({ examDate: preset.date })}
                  className={`min-h-[44px] px-3 rounded-xl text-xs font-num whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#124938] dark:bg-[#1D6E52] text-white font-semibold'
                      : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#363D44] dark:text-[#C5CDC9] hover:bg-black/[0.07]'
                  }`}
                >
                  {preset.label}（{preset.date}）
                </button>
              );
            })}
          </div>

          {/* Custom Theme-Aware Date Stepper (YYYY-MM-DD) */}
          <div className="pt-2 border-t border-black/[0.05] dark:border-white/[0.06] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#646E69] dark:text-[#8E9893]">自定义初试日期</span>
              <span
                data-testid="settings-exam-date-value"
                className="text-xs font-num font-semibold text-[#14171A] dark:text-[#ECEFEA]"
              >
                {preferences.examDate ?? '未设定'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {/* Year */}
              <div className="rounded-xl bg-black/[0.035] dark:bg-white/[0.05] p-1.5 flex items-center justify-between">
                <button
                  type="button"
                  aria-label="减少年份"
                  onClick={() => commitExamDate(pickerYear - 1, pickerMonth, pickerDay)}
                  className="w-7 h-7 rounded-lg hover:bg-black/[0.06] dark:hover:bg-white/[0.08] flex items-center justify-center text-[#555D65] dark:text-[#98A29E]"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <div className="text-center">
                  <div className="text-xs font-num font-semibold text-[#14171A] dark:text-[#ECEFEA]">
                    {pickerYear}
                  </div>
                  <div className="text-[9.5px] text-[#868E96] dark:text-[#7E8884]">年</div>
                </div>
                <button
                  type="button"
                  aria-label="增加年份"
                  onClick={() => commitExamDate(pickerYear + 1, pickerMonth, pickerDay)}
                  className="w-7 h-7 rounded-lg hover:bg-black/[0.06] dark:hover:bg-white/[0.08] flex items-center justify-center text-[#555D65] dark:text-[#98A29E]"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Month */}
              <div className="rounded-xl bg-black/[0.035] dark:bg-white/[0.05] p-1.5 flex items-center justify-between">
                <button
                  type="button"
                  aria-label="减少月份"
                  onClick={() =>
                    commitExamDate(
                      pickerMonth === 1 ? pickerYear - 1 : pickerYear,
                      pickerMonth === 1 ? 12 : pickerMonth - 1,
                      pickerDay,
                    )
                  }
                  className="w-7 h-7 rounded-lg hover:bg-black/[0.06] dark:hover:bg-white/[0.08] flex items-center justify-center text-[#555D65] dark:text-[#98A29E]"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <div className="text-center">
                  <div className="text-xs font-num font-semibold text-[#14171A] dark:text-[#ECEFEA]">
                    {pad2(pickerMonth)}
                  </div>
                  <div className="text-[9.5px] text-[#868E96] dark:text-[#7E8884]">月</div>
                </div>
                <button
                  type="button"
                  aria-label="增加月份"
                  onClick={() =>
                    commitExamDate(
                      pickerMonth === 12 ? pickerYear + 1 : pickerYear,
                      pickerMonth === 12 ? 1 : pickerMonth + 1,
                      pickerDay,
                    )
                  }
                  className="w-7 h-7 rounded-lg hover:bg-black/[0.06] dark:hover:bg-white/[0.08] flex items-center justify-center text-[#555D65] dark:text-[#98A29E]"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Day */}
              <div className="rounded-xl bg-black/[0.035] dark:bg-white/[0.05] p-1.5 flex items-center justify-between">
                <button
                  type="button"
                  aria-label="减少日期"
                  onClick={() => {
                    const maxPrev = getDaysInMonth(pickerYear, pickerMonth);
                    commitExamDate(
                      pickerYear,
                      pickerMonth,
                      pickerDay <= 1 ? maxPrev : pickerDay - 1,
                    );
                  }}
                  className="w-7 h-7 rounded-lg hover:bg-black/[0.06] dark:hover:bg-white/[0.08] flex items-center justify-center text-[#555D65] dark:text-[#98A29E]"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <div className="text-center">
                  <div className="text-xs font-num font-semibold text-[#14171A] dark:text-[#ECEFEA]">
                    {pad2(pickerDay)}
                  </div>
                  <div className="text-[9.5px] text-[#868E96] dark:text-[#7E8884]">日</div>
                </div>
                <button
                  type="button"
                  aria-label="增加日期"
                  onClick={() => {
                    const maxCur = getDaysInMonth(pickerYear, pickerMonth);
                    commitExamDate(
                      pickerYear,
                      pickerMonth,
                      pickerDay >= maxCur ? 1 : pickerDay + 1,
                    );
                  }}
                  className="w-7 h-7 rounded-lg hover:bg-black/[0.06] dark:hover:bg-white/[0.08] flex items-center justify-center text-[#555D65] dark:text-[#98A29E]"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {preferences.examDate && daysToExam !== null && (
            <div className="text-xs text-[#124938] dark:text-[#6EC49F] font-medium font-num">
              {daysToExam > 0
                ? `距离 ${preferences.examDate} 还有 ${daysToExam} 天`
                : daysToExam === 0
                  ? '今天就是目标考研日，祝一切顺利！'
                  : `该日期已过去 ${Math.abs(daysToExam)} 天，建议更新目标日期`}
            </div>
          )}
        </section>

        {/* Section 5: 重置单本词书进度 (Flat Hairline Dividers, No Nested Card) */}
        <section
          aria-labelledby="settings-reset-heading"
          className="folio-card rounded-2xl overflow-hidden"
        >
          <div className="p-4 pb-3">
            <h2
              id="settings-reset-heading"
              className="folio-section-title text-[15px] text-[#14171A] dark:text-[#ECEFEA]"
            >
              单本词书进度重置
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#646E69] dark:text-[#8E9893]">
              仅清空指定词书的每日计划、List 状态、熟记度与打卡记录，不影响其他词书。建议先在「我的」中导出 JSON 备份。
            </p>
          </div>

          <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06] border-t border-black/[0.05] dark:border-white/[0.06]">
            {BOOK_IDS.map((id) => {
              const b = books[id];
              const learnedCount = b.lists.filter((l) => l.status === 'learned').length;
              const famCount = Object.keys(b.familiarity).length;
              const hasData = b.dailyTarget !== null || famCount > 0;
              return (
                <div
                  key={id}
                  className="px-4 py-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold text-[#14171A] dark:text-[#ECEFEA] truncate">
                      {WORDBOOK_META[id].name}
                    </div>
                    <div className="text-[11.5px] text-[#7E868E] dark:text-[#8E9A94] font-num">
                      共 {WORDBOOK_WORDS[id].length} 词 · 已学 {learnedCount}/{b.lists.length} List
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!hasData}
                    onClick={() => setConfirmResetBookId(id)}
                    className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                      hasData
                        ? 'bg-[#FDF0EE] dark:bg-[#321B1A] text-[#C53030] dark:text-[#F8B4B4] hover:bg-[#FCE2DF] dark:hover:bg-[#3F2120]'
                        : 'bg-black/[0.03] dark:bg-white/[0.04] text-[#A4ACB4] dark:text-[#555F5B] cursor-not-allowed'
                    }`}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>重置</span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Section 6: 关于与反馈 */}
        <section
          aria-labelledby="settings-about-heading"
          className="folio-card rounded-2xl overflow-hidden"
        >
          <div className="p-4 pb-3">
            <h2
              id="settings-about-heading"
              className="folio-section-title text-[15px] text-[#14171A] dark:text-[#ECEFEA]"
            >
              关于与反馈
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#646E69] dark:text-[#8E9893]">
              Folio 是一个独立开发的小工具，离线优先、无广告、不上传学习数据。
            </p>
          </div>
          <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06] border-t border-black/[0.05] dark:border-white/[0.06]">
            <button
              type="button"
              onClick={() => setShowAbout(true)}
              className="w-full min-h-[52px] px-4 py-3 text-left flex items-center justify-between gap-2 hover:bg-[#FAFBF9] dark:hover:bg-[#1C211F] transition-colors"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <HeartHandshake className="w-4 h-4 shrink-0 text-[#B46E1E] dark:text-[#E5B067]" />
                <span className="text-[13.5px] font-medium text-[#14171A] dark:text-[#ECEFEA]">
                  意见反馈与赞赏
                </span>
              </span>
              <ChevronRight className="w-4 h-4 shrink-0 text-[#9AA29E] dark:text-[#6B7672]" />
            </button>
          </div>
        </section>
      </main>

      {showAbout && (
        <AboutSheet onClose={() => setShowAbout(false)} onNotify={onNotify} />
      )}

      {/* Two-step Reset Confirmation Modal */}
      {confirmResetBookId && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmResetBookId(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="确认重置词书进度"
            className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#171A19] border-t sm:border border-black/[0.06] dark:border-white/[0.08] px-5 pt-5 pb-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl bg-[#FDF0EE] dark:bg-[#321B1A] text-[#C53030] dark:text-[#F8B4B4] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-[#14171A] dark:text-[#ECEFEA]">
                  确认重置「{WORDBOOK_META[confirmResetBookId].name}」？
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#6E767E] dark:text-[#98A29E]">
                  该词书的每日计划、已学 List、单词熟记度及打卡记录将被清空且无法撤销（其余三本词书不受影响）。
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setConfirmResetBookId(null)}
                className="flex-1 min-h-[46px] rounded-xl bg-black/[0.045] dark:bg-white/[0.07] text-sm font-medium text-[#2A3137] dark:text-[#D4DBD7] hover:bg-black/[0.08] transition-colors"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetBook(confirmResetBookId);
                  setConfirmResetBookId(null);
                }}
                className="flex-1 min-h-[46px] rounded-xl bg-[#C53030] hover:bg-[#A62424] text-white text-sm font-semibold transition-colors"
              >
                确认清空
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
