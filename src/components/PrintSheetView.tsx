import React, { useMemo, useState } from 'react';
import { ArrowLeft, Download, Printer, Shuffle } from 'lucide-react';
import type { PrintLayoutMode, WordItem } from '../types/vocab';
import {
  buildPrintableA4Html,
  parseMeaningSegments,
  shuffleWordsWithSeed,
} from '../utils/studyEngine';
import { downloadTextFile } from '../utils/storage';

interface PrintSheetViewProps {
  title: string;
  subtitle: string;
  words: WordItem[];
  initialMode: PrintLayoutMode;
  today: string;
  onNotify: (msg: string) => void;
  onBack: () => void;
}

export const PrintSheetView: React.FC<PrintSheetViewProps> = ({
  title,
  subtitle,
  words,
  initialMode,
  today,
  onNotify,
  onBack,
}) => {
  const [mode, setMode] = useState<PrintLayoutMode>(initialMode);
  const [shuffleSeed, setShuffleSeed] = useState<number>(0);

  const displayWords = useMemo(() => {
    if (shuffleSeed === 0) return words;
    return shuffleWordsWithSeed(words, shuffleSeed);
  }, [words, shuffleSeed]);

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadHtml = () => {
    const { filename, content } = buildPrintableA4Html(
      title,
      subtitle,
      displayWords,
      mode,
      today,
    );
    downloadTextFile(filename, content, 'text/html;charset=utf-8');
    onNotify(`已导出可打印文件 ${filename}`);
  };

  return (
    <div className="min-h-dvh flex flex-col bg-[#F5F5F2] dark:bg-[#111312] print-shell">
      {/* Screen-only Frosted Sticky Controls */}
      <header className="no-print sticky top-0 z-30 bg-[#F5F5F2]/88 dark:bg-[#111312]/88 backdrop-blur-xl border-b border-black/[0.05] dark:border-white/[0.06]">
        <div className="h-[52px] px-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="返回"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#2F363C] dark:text-[#CFD7D3] hover:bg-black/[0.045] dark:hover:bg-white/[0.07] transition-colors shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-[15.5px] font-semibold tracking-[-0.015em] text-[#14171A] dark:text-[#ECEFEA] truncate">
              A4 打印预览
            </h1>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShuffleSeed((s) => s + 1)}
              aria-label="随机打乱词序"
              className="min-h-[44px] px-2.5 rounded-xl bg-white dark:bg-[#1A1F1D] border border-black/[0.06] dark:border-white/[0.08] text-xs font-medium text-[#2A3137] dark:text-[#D1D8D4] flex items-center gap-1 whitespace-nowrap"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>乱序</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[44px] px-3 rounded-xl bg-[#124938] dark:bg-[#1D6E52] hover:bg-[#0D392C] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>打印 / PDF</span>
            </button>
          </div>
        </div>

        {/* Mode Switch + Mobile HTML Fallback */}
        <div className="px-3.5 pb-2.5 flex items-center justify-between gap-2">
          <div
            role="group"
            aria-label="A4 排版模式"
            className="grid grid-cols-2 gap-1 p-1 rounded-xl folio-segment-track flex-1"
          >
            <button
              type="button"
              aria-pressed={mode === 'dictation'}
              onClick={() => setMode('dictation')}
              className={`min-h-[44px] px-2 rounded-lg text-xs whitespace-nowrap transition-colors ${
                mode === 'dictation'
                  ? 'folio-segment-active text-[#14171A] dark:text-[#ECEFEA] font-semibold'
                  : 'text-[#646B72] dark:text-[#8E9893]'
              }`}
            >
              默写版
            </button>
            <button
              type="button"
              aria-pressed={mode === 'reference'}
              onClick={() => setMode('reference')}
              className={`min-h-[44px] px-2 rounded-lg text-xs whitespace-nowrap transition-colors ${
                mode === 'reference'
                  ? 'folio-segment-active text-[#14171A] dark:text-[#ECEFEA] font-semibold'
                  : 'text-[#646B72] dark:text-[#8E9893]'
              }`}
            >
              对照版
            </button>
          </div>

          <button
            type="button"
            onClick={handleDownloadHtml}
            aria-label="下载可打印 HTML 文件"
            className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#1A1F1D] border border-black/[0.06] dark:border-white/[0.08] text-xs font-medium text-[#2A3137] dark:text-[#D1D8D4] flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>存网页打印</span>
          </button>
        </div>
      </header>

      {/* A4 Sheet Preview Surface (always crisp paper-white for true print fidelity) */}
      <main className="flex-1 p-3 sm:p-4 print:p-0">
        <article
          data-testid="print-a4-sheet"
          data-print-mode={mode}
          className="bg-white text-[#14171A] rounded-2xl border border-black/[0.06] p-4 sm:p-5 shadow-[0_8px_24px_-8px_rgba(15,28,22,0.08)] print:border-none print:shadow-none print:rounded-none print:p-0"
        >
          <div className="pb-2.5 mb-3 border-b-2 border-[#14171A] flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
            <h2 className="text-[16.5px] font-bold tracking-tight text-[#14171A] leading-snug">
              {title} · {mode === 'dictation' ? '默写卷' : '词义对照表'}
            </h2>
            <span className="text-[11px] text-[#5D656D] font-num">
              {subtitle} · {displayWords.length} 词 · {today}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 print-a4-grid">
            {displayWords.map((w, idx) => (
              <div
                key={w.id}
                className="print-a4-row py-2 border-b border-[#E8EAE6] flex items-baseline gap-2 text-[12px]"
              >
                <span className="font-num text-[10.5px] text-[#838A92] w-6 shrink-0">
                  {idx + 1}.
                </span>
                <span className="font-semibold text-[#14171A] min-w-[92px] max-w-[44%] break-words shrink-0">
                  {w.word}
                </span>
                {mode === 'dictation' ? (
                  <span
                    aria-label="默写横线"
                    className="flex-1 border-b border-dashed border-[#A6AEB6] h-3.5"
                  />
                ) : (
                  <span className="flex-1 text-[#323940] leading-[1.45] break-words">
                    {parseMeaningSegments(w.meaning).map((seg, sIdx) => (
                      <span key={sIdx}>
                        {sIdx > 0 && <span className="text-[#9FA6AE]">；</span>}
                        {seg.pos && (
                          <span className="font-semibold text-[#124938] mr-0.5">
                            {seg.pos}
                          </span>
                        )}
                        <span>{seg.text}</span>
                      </span>
                    ))}
                  </span>
                )}
              </div>
            ))}
          </div>
        </article>
      </main>
    </div>
  );
};
