import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type {
  AllWordsFilterState,
  AllWordsListScope,
  BookProgress,
  WordItem,
} from '../types/vocab';
import {
  DEFAULT_ALL_WORDS_FILTER,
  filterAndSortAllBookWords,
  MAX_FAMILIARITY,
  MIN_FAMILIARITY,
  normalizeFamiliarityRange,
} from '../utils/studyEngine';
import { SheetShell } from './SheetShell';

interface AllWordsFilterSheetProps {
  words: WordItem[];
  progress: BookProgress;
  currentFilter: AllWordsFilterState;
  onApply: (nextFilter: AllWordsFilterState) => void;
  onClose: () => void;
}

const LIST_CHUNK_SIZE = 50;

const LIST_SCOPE_OPTIONS: ReadonlyArray<{ id: AllWordsListScope; label: string }> = [
  { id: 'all', label: '全部单词' },
  { id: 'learned', label: '仅已学' },
  { id: 'unlearned', label: '仅未学' },
  { id: 'custom', label: '指定 List' },
];

const FAMILIARITY_PRESETS: ReadonlyArray<{
  label: string;
  min: number;
  max: number;
}> = [
  { label: '不限 0–20', min: 0, max: 20 },
  { label: '薄弱 0–5', min: 0, max: 5 },
  { label: '未背 0', min: 0, max: 0 },
  { label: '巩固 1–19', min: 1, max: 19 },
  { label: '已掌握 20', min: 20, max: 20 },
];

export const AllWordsFilterSheet: React.FC<AllWordsFilterSheetProps> = ({
  words,
  progress,
  currentFilter,
  onApply,
  onClose,
}) => {
  const [draft, setDraft] = useState<AllWordsFilterState>(currentFilter);
  const [minInput, setMinInput] = useState<string>(String(currentFilter.minFamiliarity));
  const [maxInput, setMaxInput] = useState<string>(String(currentFilter.maxFamiliarity));
  const [chunkIndex, setChunkIndex] = useState<number>(0);

  const hasLists = progress.lists.length > 0;
  const totalChunks = Math.max(1, Math.ceil(progress.lists.length / LIST_CHUNK_SIZE));
  const learnedListNumbers = useMemo(
    () =>
      progress.lists
        .filter((l) => l.status === 'learned')
        .map((l) => l.listNumber),
    [progress.lists],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const effectiveDraft = useMemo<AllWordsFilterState>(() => {
    const parsedMin = minInput.trim() === '' ? MIN_FAMILIARITY : Number.parseInt(minInput, 10);
    const parsedMax = maxInput.trim() === '' ? MAX_FAMILIARITY : Number.parseInt(maxInput, 10);
    const { min, max } = normalizeFamiliarityRange(
      Number.isNaN(parsedMin) ? MIN_FAMILIARITY : parsedMin,
      Number.isNaN(parsedMax) ? MAX_FAMILIARITY : parsedMax,
    );
    return {
      ...draft,
      minFamiliarity: min,
      maxFamiliarity: max,
    };
  }, [draft, minInput, maxInput]);

  const previewCount = useMemo(
    () => filterAndSortAllBookWords(words, progress, effectiveDraft).length,
    [words, progress, effectiveDraft],
  );

  const selectedSet = useMemo(
    () => new Set(draft.selectedListNumbers),
    [draft.selectedListNumbers],
  );

  const visibleChunkLists = useMemo(() => {
    const start = chunkIndex * LIST_CHUNK_SIZE;
    return progress.lists.slice(start, start + LIST_CHUNK_SIZE);
  }, [progress.lists, chunkIndex]);

  const handleToggleListNumber = (listNumber: number) => {
    setDraft((prev) => {
      const exists = prev.selectedListNumbers.includes(listNumber);
      const nextSelected = exists
        ? prev.selectedListNumbers.filter((n) => n !== listNumber)
        : [...prev.selectedListNumbers, listNumber].sort((a, b) => a - b);
      return {
        ...prev,
        listScope: 'custom',
        selectedListNumbers: nextSelected,
      };
    });
  };

  const handleSelectFamiliarityPreset = (min: number, max: number) => {
    setMinInput(String(min));
    setMaxInput(String(max));
    setDraft((prev) => ({
      ...prev,
      minFamiliarity: min,
      maxFamiliarity: max,
    }));
  };

  const handleReset = () => {
    const resetState: AllWordsFilterState = {
      ...DEFAULT_ALL_WORDS_FILTER,
      sortBy: currentFilter.sortBy,
      sortOrder: currentFilter.sortOrder,
    };
    setDraft(resetState);
    setMinInput(String(MIN_FAMILIARITY));
    setMaxInput(String(MAX_FAMILIARITY));
    setChunkIndex(0);
  };

  const handleConfirm = () => {
    onApply(effectiveDraft);
    onClose();
  };

  return (
    <SheetShell
      label="筛选全部词表"
      onClose={onClose}
      panelClassName="max-h-[86dvh] flex flex-col rounded-t-3xl sm:rounded-2xl overflow-hidden"
      handleClassName="sm:hidden"
    >
        <div className="px-5 pb-3 border-b border-black/[0.05] dark:border-white/[0.06] shrink-0">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[16px] font-semibold text-[#14171A] dark:text-[#EEF1F0]">筛选条件</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭筛选面板"
              className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#6E767E] dark:text-[#9AA4AC] hover:bg-black/[0.045] dark:hover:bg-white/[0.07] transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Filter Sections */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
          {/* Section 1: List Scope & Multi-select */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-[13px] font-semibold text-[#2A3137] dark:text-[#CFD7DC]">1. List 范围</h3>
              {hasLists && (
                <span className="text-xs text-[#7E868E] dark:text-[#8E989E] tabular-nums">
                  共 {progress.lists.length} 组（已学 {learnedListNumbers.length}）
                </span>
              )}
            </div>

            {!hasLists ? (
              <div className="rounded-xl bg-black/[0.03] dark:bg-white/[0.04] px-3.5 py-3 text-xs leading-relaxed text-[#646B72] dark:text-[#8E989E]">
                当前词书尚未设定每日背词计划，暂未划分 List。你仍可直接按下方熟记度区间筛选全部 {words.length} 个单词。
              </div>
            ) : (
              <>
                <div
                  role="group"
                  aria-label="List 快捷范围"
                  className="grid grid-cols-4 gap-1 p-1 rounded-2xl folio-segment-track"
                >
                  {LIST_SCOPE_OPTIONS.map((opt) => {
                    const active = draft.listScope === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            listScope: opt.id,
                          }))
                        }
                        className={`min-h-[44px] px-1.5 rounded-xl text-xs whitespace-nowrap transition-colors ${
                          active
                            ? 'folio-segment-active text-[#14171A] dark:text-[#EEF1F0] font-semibold'
                            : 'text-[#646B72] dark:text-[#8E989E] hover:text-[#14171A] dark:hover:text-[#EEF1F0] font-medium'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {draft.listScope === 'custom' && (
                  <div className="space-y-2.5 pt-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-[#6E767E] dark:text-[#8E989E] tabular-nums">
                        已选 <strong className="font-num text-[#14171A] dark:text-[#EEF1F0]">{draft.selectedListNumbers.length}</strong> 个 List
                      </span>
                      <div className="flex items-center gap-3">
                        {learnedListNumbers.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                selectedListNumbers: [...learnedListNumbers],
                              }))
                            }
                            className="min-h-[44px] text-[#124938] dark:text-[#4CD49A] hover:underline font-semibold whitespace-nowrap"
                          >
                            全选已学
                          </button>
                        )}
                        {draft.selectedListNumbers.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                selectedListNumbers: [],
                              }))
                            }
                            className="min-h-[44px] text-[#646E69] dark:text-[#8E989E] hover:text-[#14171A] dark:hover:text-[#EEF1F0] whitespace-nowrap"
                          >
                            清空
                          </button>
                        )}
                      </div>
                    </div>

                    {totalChunks > 1 && (
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                        {Array.from({ length: totalChunks }, (_, idx) => {
                          const startNum = idx * LIST_CHUNK_SIZE + 1;
                          const endNum = Math.min(
                            (idx + 1) * LIST_CHUNK_SIZE,
                            progress.lists.length,
                          );
                          const active = idx === chunkIndex;
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => setChunkIndex(idx)}
                              className={`min-h-[44px] px-2.5 rounded-xl text-xs font-num whitespace-nowrap shrink-0 transition-colors ${
                                active
                                  ? 'bg-[#EAF4EF] dark:bg-[#173026] text-[#124938] dark:text-[#4CD49A] font-semibold'
                                  : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#646B72] dark:text-[#8E989E]'
                              }`}
                            >
                              L{startNum}–{endNum}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="grid grid-cols-5 gap-1.5">
                      {visibleChunkLists.map((list) => {
                        const selected = selectedSet.has(list.listNumber);
                        const isLearned = list.status === 'learned';
                        return (
                          <button
                            key={list.id}
                            type="button"
                            aria-pressed={selected}
                            aria-label={`选择 List ${list.listNumber}${isLearned ? '（已学）' : ''}`}
                            onClick={() => handleToggleListNumber(list.listNumber)}
                            className={`min-h-[44px] rounded-xl text-xs font-num transition-colors flex flex-col items-center justify-center leading-tight ${
                              selected
                                ? 'bg-[#124938] dark:bg-[#1D6E52] text-white font-semibold'
                                : isLearned
                                  ? 'bg-[#EAF3EE] dark:bg-[#182B22] text-[#124938] dark:text-[#6EC49F] font-medium'
                                  : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#363D44] dark:text-[#CFD7D3]'
                            }`}
                          >
                            <span>L{list.listNumber}</span>
                          </button>
                        );
                      })}
                    </div>

                    {draft.selectedListNumbers.length === 0 && (
                      <p className="text-xs text-[#868E96] dark:text-[#7E8890]">
                        请至少点选一个 List，或切换上方快捷范围。
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </section>

          {/* Section 2: Familiarity Range (0..20) */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-[13px] font-semibold text-[#2A3137] dark:text-[#CFD7DC]">2. 熟记度区间</h3>
              <span className="text-xs text-[#7E868E] dark:text-[#8E989E] font-num">
                {effectiveDraft.minFamiliarity} ~ {effectiveDraft.maxFamiliarity} / 20
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {FAMILIARITY_PRESETS.map((preset) => {
                const active =
                  effectiveDraft.minFamiliarity === preset.min &&
                  effectiveDraft.maxFamiliarity === preset.max;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectFamiliarityPreset(preset.min, preset.max)}
                    className={`min-h-[44px] px-3 rounded-xl text-xs whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#124938] dark:bg-[#1D6E52] text-white font-semibold'
                        : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#363D44] dark:text-[#CFD7D3]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2.5 pt-1">
              <div>
                <label
                  htmlFor="fam-min-input"
                  className="block text-[11.5px] text-[#646E69] dark:text-[#8E989E] mb-1"
                >
                  最低熟记值（0–20）
                </label>
                <input
                  id="fam-min-input"
                  type="number"
                  inputMode="numeric"
                  min={MIN_FAMILIARITY}
                  max={MAX_FAMILIARITY}
                  value={minInput}
                  onChange={(e) => setMinInput(e.target.value)}
                  onBlur={() => setMinInput(String(effectiveDraft.minFamiliarity))}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] border border-transparent focus:border-[#124938]/40 dark:focus:border-[#34D399]/45 focus:bg-white dark:focus:bg-[#16191B] font-num text-sm text-[#14171A] dark:text-[#EEF1F0] focus:outline-none focus:ring-4 focus:ring-[#124938]/10 transition-colors"
                />
              </div>

              <span className="pt-5 text-xs text-[#868E96] dark:text-[#7E8890]" aria-hidden="true">
                至
              </span>

              <div>
                <label
                  htmlFor="fam-max-input"
                  className="block text-[11.5px] text-[#646E69] dark:text-[#8E989E] mb-1"
                >
                  最高熟记值（0–20）
                </label>
                <input
                  id="fam-max-input"
                  type="number"
                  inputMode="numeric"
                  min={MIN_FAMILIARITY}
                  max={MAX_FAMILIARITY}
                  value={maxInput}
                  onChange={(e) => setMaxInput(e.target.value)}
                  onBlur={() => setMaxInput(String(effectiveDraft.maxFamiliarity))}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] border border-transparent focus:border-[#124938]/40 dark:focus:border-[#34D399]/45 focus:bg-white dark:focus:bg-[#16191B] font-num text-sm text-[#14171A] dark:text-[#EEF1F0] focus:outline-none focus:ring-4 focus:ring-[#124938]/10 transition-colors"
                />
              </div>
            </div>
          </section>
        </div>

        {/* Sticky Bottom Action Bar */}
        <div className="px-5 py-3.5 border-t border-black/[0.05] dark:border-white/[0.06] bg-white dark:bg-[#171A19] flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleReset}
            className="min-h-[48px] px-4 rounded-xl bg-black/[0.045] dark:bg-white/[0.07] hover:bg-black/[0.08] text-sm font-medium text-[#2A3137] dark:text-[#D1D8DD] whitespace-nowrap transition-colors"
          >
            重置筛选
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className="flex-1 min-h-[48px] px-4 rounded-xl bg-gradient-to-b from-[#165441] to-[#0F3D2E] hover:from-[#124837] hover:to-[#0C3125] active:scale-[0.99] text-white text-sm font-semibold whitespace-nowrap shadow-[0_8px_20px_-6px_rgba(15,61,46,0.4)] transition-[color,background-color,border-color,transform,opacity] tabular-nums"
          >
            查看 {previewCount} 个单词
          </button>
        </div>
    </SheetShell>
  );
};