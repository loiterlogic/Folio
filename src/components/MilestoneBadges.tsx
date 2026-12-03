import React from 'react';
import badge7 from '../assets/brand/badge-7.svg';
import badge30 from '../assets/brand/badge-30.svg';
import badge100 from '../assets/brand/badge-100.svg';
import badgeMastery from '../assets/brand/badge-mastery.svg';

interface MilestoneBadgesProps {
  /** Consecutive active days. */
  currentStreak: number;
  /** Words at maximum familiarity in the book being viewed. */
  masteredCount: number;
}

interface Milestone {
  id: string;
  art: string;
  label: string;
  /** Progress line shown under the name. */
  detail: string;
  achieved: boolean;
  /** 0–1, drives the progress bar on a locked badge. */
  ratio: number;
}

/**
 * Four earned-in-place milestones.
 *
 * Locked badges stay visible but desaturated: hiding them would remove the only
 * sense of a ladder, and a grey badge reads as "not yet" without a lock icon
 * explaining itself. Each one shows its own progress so the next step is obvious.
 */
export const MilestoneBadges: React.FC<MilestoneBadgesProps> = ({
  currentStreak,
  masteredCount,
}) => {
  const milestones: Milestone[] = [
    {
      id: 'streak-7',
      art: badge7,
      label: '一周不断',
      detail: `连续 ${Math.min(currentStreak, 7)} / 7 天`,
      achieved: currentStreak >= 7,
      ratio: Math.min(1, currentStreak / 7),
    },
    {
      id: 'streak-30',
      art: badge30,
      label: '满月恒心',
      detail: `连续 ${Math.min(currentStreak, 30)} / 30 天`,
      achieved: currentStreak >= 30,
      ratio: Math.min(1, currentStreak / 30),
    },
    {
      id: 'streak-100',
      art: badge100,
      label: '百日成章',
      detail: `连续 ${Math.min(currentStreak, 100)} / 100 天`,
      achieved: currentStreak >= 100,
      ratio: Math.min(1, currentStreak / 100),
    },
    {
      id: 'mastery',
      art: badgeMastery,
      label: '熟记满格',
      detail: `${masteredCount} 词已达 20 / 20`,
      achieved: masteredCount > 0,
      ratio: masteredCount > 0 ? 1 : 0,
    },
  ];

  return (
    <section aria-labelledby="milestones-heading" className="folio-card rounded-2xl p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2
          id="milestones-heading"
          className="folio-section-title text-[15px] text-[#161918] dark:text-[#EAECEB]"
        >
          里程碑
        </h2>
        <span className="text-[11px] text-[#828A86] dark:text-[#8E9A94] font-num">
          {milestones.filter((m) => m.achieved).length} / {milestones.length} 已达成
        </span>
      </div>

      <ul className="mt-3 grid grid-cols-4 gap-1.5">
        {milestones.map((m) => (
          <li key={m.id} className="flex flex-col items-center text-center gap-1.5">
            <img
              src={m.art}
              alt=""
              aria-hidden="true"
              width={512}
              height={512}
              loading="lazy"
              decoding="async"
              className={`w-full max-w-[64px] h-auto aspect-square select-none transition-[filter,opacity] duration-300 ${
                m.achieved
                  ? ''
                  : 'grayscale opacity-45 dark:opacity-30'
              }`}
            />
            <span
              className={`text-[10.5px] leading-tight ${
                m.achieved
                  ? 'font-semibold text-[#161918] dark:text-[#EAECEB]'
                  : 'font-medium text-[#88908C] dark:text-[#7D8783]'
              }`}
            >
              {m.label}
            </span>
            <span className="text-[9.5px] leading-tight text-[#98A09B] dark:text-[#6F7975] font-num">
              {m.detail}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
};
