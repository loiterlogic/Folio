import React, { useEffect } from 'react';
import { Check, X } from 'lucide-react';
import type { BookId, BookProgress } from '../types/vocab';
import { WORDBOOK_META, WORDBOOK_WORDS } from '../data/wordbooks';
import { BOOK_IDS } from '../utils/studyEngine';
import { SheetShell } from './SheetShell';
import spineCore from '../assets/brand/spine-core.svg';
import spineMid from '../assets/brand/spine-mid.svg';
import spineLow from '../assets/brand/spine-low.svg';
import spineFull from '../assets/brand/spine-full.svg';

/** One emblem per wordbook, drawn by the same brand system as the app icon. */
const SPINE_ART: Record<BookId, string> = {
  high: spineCore,
  mid: spineMid,
  low: spineLow,
  all: spineFull,
};

interface BookPickerSheetProps {
  selectedBookId: BookId;
  books: Record<BookId, BookProgress>;
  title?: string;
  onSelect: (bookId: BookId) => void;
  onClose: () => void;
}

export const BookPickerSheet: React.FC<BookPickerSheetProps> = ({
  selectedBookId,
  books,
  title = '选择词书',
  onSelect,
  onClose,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <SheetShell
      label={title}
      onClose={onClose}
      panelClassName="max-h-[86dvh] flex flex-col rounded-t-3xl sm:rounded-2xl overflow-hidden pb-safe"
      handleClassName="sm:hidden"
    >
        <div className="px-5 pb-3 border-b border-black/[0.055] dark:border-white/[0.065]">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[15.5px] font-semibold text-[#161918] dark:text-[#EAECEB]">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭词书选择"
              className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#6F7673] dark:text-[#949E99] hover:bg-black/[0.045] dark:hover:bg-white/[0.07] transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-black/[0.055] dark:divide-white/[0.065]">
          {BOOK_IDS.map((id) => {
            const meta = WORDBOOK_META[id];
            const totalWords = WORDBOOK_WORDS[id].length;
            const progress = books[id];
            const learnedLists = progress.lists.filter((l) => l.status === 'learned').length;
            const totalLists = progress.lists.length;
            const active = id === selectedBookId;

            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  onSelect(id);
                  onClose();
                }}
                aria-pressed={active}
                className={`w-full min-h-[64px] px-5 py-3 text-left flex items-center justify-between gap-3 transition-colors ${
                  active
                    ? 'bg-[#EDF5F1] dark:bg-[#1B2B24]'
                    : 'hover:bg-black/[0.025] dark:hover:bg-white/[0.03]'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                <img
                  src={SPINE_ART[id]}
                  alt=""
                  aria-hidden="true"
                  width={36}
                  height={36}
                  className="w-9 h-9 shrink-0 rounded-[9px] select-none"
                />
                <span className="min-w-0 block">
                  <div
                    className={`text-[14.5px] font-semibold truncate ${
                      active
                        ? 'text-[#124938] dark:text-[#6EC49F]'
                        : 'text-[#161918] dark:text-[#EAECEB]'
                    }`}
                  >
                    {meta.name}
                  </div>
                  <div className="mt-0.5 text-xs text-[#767D7A] dark:text-[#8A9490] font-num">
                    {totalWords} 词
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    {totalLists > 0
                      ? `已学 ${learnedLists}/${totalLists} 组`
                      : '尚未设定计划'}
                  </div>
                </span>
                </span>
                {active && (
                  <Check
                    className="w-4 h-4 text-[#124938] dark:text-[#6EC49F] shrink-0"
                    strokeWidth={2.4}
                  />
                )}
              </button>
            );
          })}
        </div>
    </SheetShell>
  );
};