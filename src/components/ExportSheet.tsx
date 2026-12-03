import React from 'react';
import { Download, FileText, Printer, Share2, X } from 'lucide-react';
import type { PrintLayoutMode } from '../types/vocab';
import { SheetShell } from './SheetShell';

interface ExportSheetProps {
  filename: string;
  title: string;
  wordCount: number;
  canShare: boolean;
  onDownload: () => void;
  onShare: () => void;
  onOpenPrint: (mode: PrintLayoutMode) => void;
  onClose: () => void;
}

export const ExportSheet: React.FC<ExportSheetProps> = ({
  filename,
  title,
  wordCount,
  canShare,
  onDownload,
  onShare,
  onOpenPrint,
  onClose,
}) => {
  return (
    <SheetShell
      label="导出与 A4 打印选项"
      onClose={onClose}
      panelClassName="rounded-t-3xl px-5 pb-7"
    >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#14171A] dark:text-[#EEF1F0]">
              导出与 A4 打印 · {title}
            </h2>
            <p className="text-xs text-[#646E69] dark:text-[#8E989E] mt-0.5 truncate tabular-nums">
              共 {wordCount} 词 · {filename}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭导出弹窗"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center rounded-xl text-[#6E767E] dark:text-[#9AA4AC] hover:bg-black/[0.045] dark:hover:bg-white/[0.07]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => onOpenPrint('dictation')}
            className="w-full min-h-[50px] px-4 rounded-xl bg-gradient-to-b from-[#165441] to-[#0F3D2E] hover:from-[#124837] hover:to-[#0C3125] text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-[0_8px_20px_-6px_rgba(15,61,46,0.4)] transition-colors"
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span>A4 默写打印版（左英文右横线）</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenPrint('reference')}
            className="w-full min-h-[48px] px-4 rounded-xl bg-[#EAF3EE] dark:bg-[#182B22] hover:bg-[#DCECE4] dark:hover:bg-[#1F372C] text-[#124938] dark:text-[#6EC49F] text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <FileText className="w-4 h-4 shrink-0" />
            <span>A4 对照打印版（双栏含释义）</span>
          </button>

          <div className="pt-2 border-t border-black/[0.05] dark:border-white/[0.06] grid grid-cols-1 gap-2">
            {canShare && (
              <button
                type="button"
                onClick={onShare}
                className="w-full min-h-[46px] px-4 rounded-xl bg-black/[0.045] dark:bg-white/[0.07] hover:bg-black/[0.08] text-[#14171A] dark:text-[#EEF1F0] text-sm font-medium flex items-center justify-center gap-2 transition-colors"
              >
                <Share2 className="w-4 h-4 shrink-0" />
                <span>系统分享 Markdown（微信 / 笔记）</span>
              </button>
            )}
            <button
              type="button"
              onClick={onDownload}
              className="w-full min-h-[46px] px-4 rounded-xl bg-black/[0.045] dark:bg-white/[0.07] hover:bg-black/[0.08] text-[#14171A] dark:text-[#EEF1F0] text-sm font-medium flex items-center justify-center gap-2 transition-colors"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>下载 Markdown (.md)</span>
            </button>
          </div>
        </div>
    </SheetShell>
  );
};