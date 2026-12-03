import React from 'react';
import passageArt from '../assets/brand/empty-passage.svg';
import gradingArt from '../assets/brand/empty-grading.svg';
import checkinArt from '../assets/brand/empty-checkin.svg';
import wordsArt from '../assets/brand/empty-words.svg';

export type EmptyArtName = 'passage' | 'grading' | 'checkin' | 'words';

const ART: Record<EmptyArtName, { src: string; alt: string }> = {
  passage: { src: passageArt, alt: '一页稿纸与一支笔' },
  grading: { src: gradingArt, alt: '一叠打过勾的批改纸与印章' },
  checkin: { src: checkinArt, alt: '一页空白的打卡日历' },
  words: { src: wordsArt, alt: '放大镜下的空白词页' },
};

interface EmptyStateProps {
  art: EmptyArtName;
  title?: string;
  description?: string;
  action?: React.ReactNode;
  /** Tighter vertical rhythm for use inside a sheet or a short card. */
  compact?: boolean;
}

/**
 * Shared empty state.
 *
 * Replaces the previous "lucide icon in a rounded tile" placeholder: a real
 * illustration carries far more of the app's editorial voice than a 20px glyph,
 * and having one component keeps all four screens on the same rhythm.
 *
 * The artwork is decorative — the heading and copy underneath already say what
 * the screen is for — so the image is hidden from assistive tech and the text
 * stays as real, selectable DOM.
 */
export const EmptyState: React.FC<EmptyStateProps> = ({
  art,
  title,
  description,
  action,
  compact = false,
}) => {
  const { src, alt } = ART[art];
  return (
    <div
      className={`flex flex-col items-center text-center ${
        compact ? 'px-4 py-6 gap-2.5' : 'px-4 py-7 gap-3'
      }`}
    >
      <img
        src={src}
        alt=""
        aria-hidden="true"
        width={480}
        height={320}
        loading="lazy"
        decoding="async"
        className={`select-none pointer-events-none ${
          compact ? 'w-[168px]' : 'w-[216px]'
        } max-w-full h-auto`}
      />
      {title && (
        <h2 className="folio-section-title text-[15px] text-[#161918] dark:text-[#EAECEB]">
          {title}
        </h2>
      )}
      {description && (
        <p className="max-w-[34ch] text-[11.5px] leading-relaxed text-[#646E69] dark:text-[#8A9490]">
          {description}
        </p>
      )}
      {action && <div className="pt-0.5">{action}</div>}
    </div>
  );
};
