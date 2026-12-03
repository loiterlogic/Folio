import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { WordBookMeta } from '../types/vocab';
import { useBackHandler } from '../utils/backButton';

interface PlanSetupPanelProps {
  book: WordBookMeta;
  totalWords: number;
  learnedListCount: number;
  remainingWords: number;
  currentDailyTarget: number | null;
  mode: 'initial' | 'edit';
  onConfirm: (dailyTarget: number) => void;
  onCancel?: () => void;
}

const PRESETS = [20, 50, 100];

export const PlanSetupPanel: React.FC<PlanSetupPanelProps> = ({
  book,
  totalWords,
  learnedListCount,
  remainingWords,
  currentDailyTarget,
  mode,
  onConfirm,
  onCancel,
}) => {
  // Android back dismisses the plan sheet when it can be cancelled.
  useBackHandler(Boolean(onCancel), () => {
    onCancel?.();
    return true;
  });

  const defaultVal = currentDailyTarget ?? 20;
  const [selectedPreset, setSelectedPreset] = useState<number | 'custom'>(
    PRESETS.includes(defaultVal) ? defaultVal : 'custom',
  );
  const [customInput, setCustomInput] = useState<string>(
    PRESETS.includes(defaultVal) ? '' : String(defaultVal),
  );
  const [error, setError] = useState<string>('');

  const effectiveTarget =
    selectedPreset === 'custom' ? Number.parseInt(customInput, 10) : selectedPreset;

  const isValidNumber =
    Number.isInteger(effectiveTarget) && effectiveTarget >= 1 && effectiveTarget <= totalWords;

  const targetWordsToSlice = mode === 'edit' ? remainingWords : totalWords;
  const predictedNewLists = isValidNumber
    ? Math.ceil(targetWordsToSlice / effectiveTarget)
    : 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isInteger(effectiveTarget) || effectiveTarget < 1) {
      setError('请输入大于 0 的整数');
      return;
    }
    if (effectiveTarget > totalWords) {
      setError(`每日背词量不能超过本词书总词数（${totalWords} 词）`);
      return;
    }
    setError('');
    onConfirm(effectiveTarget);
  };

  const formBody = (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[18px] font-bold tracking-[-0.02em] text-[#14171A] dark:text-[#ECEFEA]">
            {mode === 'initial' ? `设定「${book.name}」计划` : `调整「${book.name}」每日词量`}
          </h2>
          {mode === 'edit' && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              aria-label="关闭计划设置"
              className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#6E767E] dark:text-[#9AA4AC] hover:bg-black/[0.045] dark:hover:bg-white/[0.07] transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
        <p className="text-[13px] leading-relaxed text-[#6E767E] dark:text-[#9AA4AC]">
          {mode === 'initial'
            ? `本词书共 ${totalWords} 词。系统将按你设定的数量顺序切分为多个 List，独立记录熟记度与艾宾浩斯复习节奏。`
            : learnedListCount > 0
              ? `已完成的 ${learnedListCount} 个 List 与历史记录将原样保留，仅对剩余 ${remainingWords} 个未学单词重新切分。`
              : `本词书共 ${totalWords} 词，修改后将按新数量重新切分全部 List。`}
        </p>
      </div>

      <div className="space-y-2.5">
        <span className="block text-[13px] font-semibold text-[#2A3137] dark:text-[#CFD7DC]">
          选择每日背词量
        </span>
        <div className="grid grid-cols-3 gap-2.5">
          {PRESETS.map((num) => {
            const disabled = num > totalWords;
            const active = selectedPreset === num;
            return (
              <button
                key={num}
                type="button"
                disabled={disabled}
                onClick={() => {
                  setSelectedPreset(num);
                  setError('');
                }}
                className={`min-h-[50px] rounded-2xl text-center transition-colors ${
                  active
                    ? 'bg-[#124938] dark:bg-[#1D6E52] text-white font-semibold shadow-[0_6px_16px_-6px_rgba(18,73,56,0.4)]'
                    : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#14171A] dark:text-[#ECEFEA] hover:bg-black/[0.07]'
                } ${disabled ? 'opacity-40 cursor-not-allowed' : ''}`}
              >
                <span className="font-display text-lg font-semibold">{num}</span>
                <span className={`text-xs ml-1 ${active ? 'text-white/80' : 'text-[#646E69] dark:text-[#8E989E]'}`}>
                  词/天
                </span>
              </button>
            );
          })}
        </div>

        <div className="pt-1">
          <label
            htmlFor={`custom-target-${mode}`}
            className="block text-xs text-[#646E69] dark:text-[#8E989E] mb-1.5"
          >
            或自定义数量（1 ~ {totalWords}）
          </label>
          <input
            id={`custom-target-${mode}`}
            type="number"
            inputMode="numeric"
            min={1}
            max={totalWords}
            placeholder="输入自定义词数，例如 30"
            value={selectedPreset === 'custom' ? customInput : ''}
            onFocus={() => setSelectedPreset('custom')}
            onChange={(e) => {
              setSelectedPreset('custom');
              setCustomInput(e.target.value);
              setError('');
            }}
            className={`w-full min-h-[46px] px-3.5 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] border text-[15px] font-num text-[#14171A] dark:text-[#ECEFEA] placeholder:font-sans placeholder:text-[#98A0A8] dark:placeholder:text-[#6E7874] focus:outline-none transition-colors ${
              selectedPreset === 'custom'
                ? 'border-[#124938]/50 dark:border-[#5FB892]/50 bg-white dark:bg-[#171A19] ring-4 ring-[#124938]/10'
                : 'border-transparent'
            }`}
          />
        </div>
      </div>

      {error && (
        <p role="alert" className="text-xs font-medium text-[#C53030] dark:text-[#FCA5A5]">
          {error}
        </p>
      )}

      <div className="rounded-xl bg-black/[0.03] dark:bg-white/[0.04] px-3.5 py-3 text-[13px] text-[#555D65] dark:text-[#9AA4AC] flex items-center justify-between">
        <span>预计切分结果</span>
        <span className="font-semibold text-[#14171A] dark:text-[#EEF1F0]">
          {isValidNumber ? (
            mode === 'edit' && learnedListCount > 0 ? (
              <>
                保留 <span className="font-num">{learnedListCount}</span> + 新切{' '}
                <span className="font-num">{predictedNewLists}</span> 个 List
              </>
            ) : (
              <>
                共 <span className="font-num">{predictedNewLists}</span> 个 List
              </>
            )
          ) : (
            '请输入有效词数'
          )}
        </span>
      </div>

      <div className="flex items-center gap-2.5 pt-1">
        {mode === 'edit' && onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 min-h-[48px] rounded-xl bg-black/[0.045] dark:bg-white/[0.07] text-sm font-medium text-[#2A3137] dark:text-[#D1D8DD] hover:bg-black/[0.08] transition-colors"
          >
            取消
          </button>
        )}
        <button
          type="submit"
          className="flex-[1.5] min-h-[48px] rounded-xl bg-gradient-to-b from-[#165441] to-[#0F3D2E] hover:from-[#124837] hover:to-[#0C3125] active:scale-[0.99] text-white text-sm font-semibold shadow-[0_8px_22px_-6px_rgba(15,61,46,0.4)] transition-[color,background-color,border-color,transform,opacity]"
        >
          {mode === 'initial' ? '开始这份词书' : '保存新计划'}
        </button>
      </div>
    </form>
  );

  if (mode === 'initial') {
    return (
      <section className="mx-4 my-5 folio-card rounded-[24px] p-5">
        {formBody}
      </section>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && onCancel) {
          onCancel();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="调整每日背词量"
        className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#171A19] border-t sm:border border-black/[0.06] dark:border-white/[0.08] px-5 pt-3 pb-6 shadow-2xl"
      >
        <div className="w-10 h-1 rounded-full bg-black/15 dark:bg-white/15 mx-auto mb-4 sm:hidden" />
        {formBody}
      </div>
    </div>
  );
};
