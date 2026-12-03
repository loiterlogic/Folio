import React from 'react';

interface FolioLogoProps {
  className?: string;
}

/**
 * Folio 品牌标识：深墨绿绒面底板上的层叠折页（书页 / folio 本义）。
 * 纯 SVG，无外部依赖，可随字号缩放；渐变 id 加前缀避免与页面其它 SVG 冲突。
 */
export const FolioLogo: React.FC<FolioLogoProps> = ({ className = 'w-7 h-7' }) => {
  return (
    <svg
      viewBox="0 0 256 256"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <radialGradient id="folioLogoBg" cx="32%" cy="20%" r="88%">
          <stop offset="0%" stopColor="#253F33" />
          <stop offset="55%" stopColor="#182A22" />
          <stop offset="100%" stopColor="#0F1C16" />
        </radialGradient>
        <linearGradient id="folioLogoSpine" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#B9B2A3" />
          <stop offset="52%" stopColor="#D7D0C2" />
          <stop offset="100%" stopColor="#C3BCAD" />
        </linearGradient>
        <linearGradient id="folioLogoTop" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#E5DFD3" />
          <stop offset="44%" stopColor="#FDFBF7" />
          <stop offset="100%" stopColor="#EFE9DD" />
        </linearGradient>
        <linearGradient id="folioLogoMid" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#D6CFC0" />
          <stop offset="46%" stopColor="#EFEAE0" />
          <stop offset="100%" stopColor="#DFD8C9" />
        </linearGradient>
        <linearGradient id="folioLogoShade" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#0E1B15" stopOpacity="0.46" />
          <stop offset="100%" stopColor="#0E1B15" stopOpacity="0" />
        </linearGradient>
        <filter id="folioLogoDrop" x="-20%" y="-20%" width="140%" height="145%">
          <feOffset dx="0" dy="8" in="SourceAlpha" result="off" />
          <feGaussianBlur stdDeviation="8" in="off" result="blur" />
          <feColorMatrix
            type="matrix"
            values="0 0 0 0 0.03  0 0 0 0 0.08  0 0 0 0 0.06  0 0 0 0.52 0"
            in="blur"
            result="shadow"
          />
          <feMerge>
            <feMergeNode in="shadow" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <rect width="256" height="256" rx="56" fill="url(#folioLogoBg)" />
      <rect
        x="1"
        y="1"
        width="254"
        height="254"
        rx="55"
        fill="none"
        stroke="#FFFFFF"
        strokeOpacity="0.07"
        strokeWidth="2"
      />

      <g filter="url(#folioLogoDrop)">
        {/* 书脊底页 */}
        <path
          d="M 80 65 L 112 58 L 112 199 C 112 202.5, 110 204.5, 106.5 205 L 84.5 208.5 C 81.5 209, 80 207.2, 80 204.5 Z"
          fill="url(#folioLogoSpine)"
        />
        {/* 折页落在书脊上的弧形阴影 */}
        <path d="M 80 96 C 91 91.5, 102 88, 112 85.8 L 112 104 C 102 106.5, 91 110, 80 114.5 Z" fill="url(#folioLogoShade)" />
        <path d="M 80 153 C 91 148.5, 102 145, 112 143 L 112 161 C 102 163.5, 91 167, 80 171.5 Z" fill="url(#folioLogoShade)" />

        {/* 中层折页 */}
        <path
          d="M 80 124 C 106 113, 136 109, 159 110 Q 163 110.2, 163 114 L 163 136 Q 163 140.3, 159 140.2 C 136 139.2, 106 143.2, 80 153 Z"
          fill="url(#folioLogoMid)"
        />
        <path
          d="M 81 124.2 C 106 113.5, 136 109.5, 160.5 110.5"
          fill="none"
          stroke="#FFFFFF"
          strokeOpacity="0.45"
          strokeWidth="1.2"
        />

        {/* 顶层折页 */}
        <path
          d="M 80 65 C 110 53, 148 48, 182 49 Q 186 49.2, 186 53 L 186 77 Q 186 81.3, 182 81.2 C 148 80.2, 110 85.2, 80 96 Z"
          fill="url(#folioLogoTop)"
        />
        <path
          d="M 81 65.2 C 110 53.5, 148 48.5, 183.5 49.5"
          fill="none"
          stroke="#FFFFFF"
          strokeOpacity="0.72"
          strokeWidth="1.3"
        />
      </g>
    </svg>
  );
};
