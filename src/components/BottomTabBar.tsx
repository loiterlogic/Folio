import React from 'react';
import { BookOpen, GraduationCap, Layers, User } from 'lucide-react';

export type PrimaryTab = 'home' | 'allWords' | 'agent' | 'profile';

interface BottomTabBarProps {
  activeTab: PrimaryTab;
  agentRoundCount?: number;
  onSelectTab: (tab: PrimaryTab) => void;
}

const TABS: ReadonlyArray<{
  id: PrimaryTab;
  label: string;
  icon: typeof Layers;
}> = [
  { id: 'home', label: '刷词', icon: Layers },
  { id: 'allWords', label: '词表', icon: BookOpen },
  { id: 'agent', label: '教练', icon: GraduationCap },
  { id: 'profile', label: '我的', icon: User },
];

export const BottomTabBar: React.FC<BottomTabBarProps> = ({
  activeTab,
  agentRoundCount = 0,
  onSelectTab,
}) => {
  const activeIndex = Math.max(
    0,
    TABS.findIndex((tab) => tab.id === activeTab),
  );

  return (
    <nav
      aria-label="主导航"
      data-testid="bottom-tab-bar"
      className="no-print fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md z-30 bg-[#F7F6F2]/92 dark:bg-[#111312]/92 backdrop-blur-xl border-t border-black/[0.06] dark:border-white/[0.07] pb-safe transition-colors"
    >
      <div className="relative grid grid-cols-4 h-[58px]">
        {/* One travelling indicator instead of four swapping colours: the bar
            slides between slots, and each icon scales/weights on its own beat. */}
        <span
          aria-hidden="true"
          data-testid="bottom-tab-indicator"
          className="pointer-events-none absolute bottom-0 left-0 h-[2px] w-1/4 px-5 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
          style={{ transform: `translateX(${activeIndex * 100}%)` }}
        >
          <span className="block h-full w-full rounded-full bg-[#124938] dark:bg-[#6EC49F]" />
        </span>

        {TABS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#124938] dark:focus-visible:ring-[#5FB892] ${
                active
                  ? 'text-[#124938] dark:text-[#6EC49F]'
                  : 'text-[#5F6A65] dark:text-[#8A9490] hover:text-[#2D3331] dark:hover:text-[#CFD6D3]'
              }`}
            >
              <span className="relative flex items-center justify-center w-[21px] h-[21px]">
                {/* Scaling a fixed 21px box keeps the glyph crisp; animating
                    width/height resampled the icon and visibly jumped the
                    stroke weight mid-transition. */}
                <Icon
                  className={`w-[21px] h-[21px] transition-transform duration-200 ease-out motion-reduce:transition-none ${
                    active ? 'scale-100' : 'scale-[0.952]'
                  }`}
                  strokeWidth={active ? 2.2 : 1.75}
                />
                {id === 'agent' && agentRoundCount > 0 && (
                  <span
                    aria-label={`已完成 ${agentRoundCount} 轮短文训练`}
                    className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#B46E1E] dark:bg-[#D99B4E] text-white dark:text-[#16120B] text-[10px] font-semibold font-num leading-none flex items-center justify-center"
                  >
                    {agentRoundCount > 9 ? '9+' : agentRoundCount}
                  </span>
                )}
              </span>
              <span
                className={`text-[11px] leading-none tracking-[0.01em] transition-colors ${
                  active ? 'font-semibold' : 'font-medium'
                }`}
              >
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
