import React from 'react';

const size = 18;
const stroke = 2;
const defaultProps = {
  width: size,
  height: size,
  strokeWidth: stroke,
  fill: 'none' as const,
  stroke: 'currentColor',
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

export const IconUndo: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M3 10h10a5 5 0 0 1 5 5v0a5 5 0 0 1-5 5H3" />
    <path d="M3 10l4-4M3 10l4 4" />
  </svg>
);

export const IconRedo: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M21 10H11a5 5 0 0 0-5 5v0a5 5 0 0 0 5 5h10" />
    <path d="M21 10l-4-4M21 10l-4 4" />
  </svg>
);

export const IconLayers: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M12 2L2 7l10 5 10-5-10-5z" />
    <path d="M2 17l10 5 10-5" />
  </svg>
);

/** 2×2 grid — layout / panel modifiers trigger */
export const IconLayoutGrid: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <rect x="3" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="3" width="7" height="7" rx="1.5" />
    <rect x="3" y="14" width="7" height="7" rx="1.5" />
    <rect x="14" y="14" width="7" height="7" rx="1.5" />
  </svg>
);

/** Sparkle — AI agent panel */
export const IconSparkles: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
    <path d="M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M5.6 18.4l2.1-2.1" />
    <circle cx="12" cy="12" r="2.5" fill="none" />
  </svg>
);

export const IconFolder: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
  </svg>
);

/** Document with lines — transcript / properties */
export const IconFileText: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <path d="M14 2v6h6" />
    <line x1="8" y1="13" x2="16" y2="13" />
    <line x1="8" y1="17" x2="16" y2="17" />
    <line x1="8" y1="9" x2="12" y2="9" />
  </svg>
);

export const IconRotateCcw: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
    <path d="M3 3v5h5" />
  </svg>
);

export const IconHeart: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" fill="currentColor" stroke="none" />
  </svg>
);

export const IconHome: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    <path d="M9 22V12h6v10" />
  </svg>
);

export const IconSettings: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
);

export const IconSun: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </svg>
);

export const IconMoon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z" />
  </svg>
);

export const IconPlay: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <polygon points="5 3 19 12 5 21 5 3" />
  </svg>
);

export const IconPause: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <rect x="6" y="4" width="4" height="16" />
    <rect x="14" y="4" width="4" height="16" />
  </svg>
);

export const IconStepBack: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <line x1="19" y1="12" x2="5" y2="12" />
    <polyline points="12 19 5 12 12 5" />
  </svg>
);

export const IconStepForward: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <line x1="5" y1="12" x2="19" y2="12" />
    <polyline points="12 5 19 12 12 19" />
  </svg>
);

export const IconScissors: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <circle cx="6" cy="6" r="3" />
    <circle cx="6" cy="18" r="3" />
    <line x1="20" y1="4" x2="8.12" y2="15.88" />
    <line x1="14.47" y1="14.48" x2="20" y2="20" />
  </svg>
);

export const IconCopy: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
);

export const IconZoomIn: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <circle cx="11" cy="11" r="8" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
    <line x1="11" y1="8" x2="11" y2="14" />
    <line x1="8" y1="11" x2="14" y2="11" />
  </svg>
);

export const IconZoomOut: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <circle cx="11" cy="11" r="8" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
    <line x1="8" y1="11" x2="14" y2="11" />
  </svg>
);

export const IconMaximize2: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <polyline points="15 3 21 3 21 9" />
    <polyline points="9 21 3 21 3 15" />
    <line x1="21" y1="3" x2="14" y2="10" />
    <line x1="3" y1="21" x2="10" y2="14" />
  </svg>
);

export const IconSearch: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <circle cx="11" cy="11" r="8" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </svg>
);

/** Compact plus — add files / add row */
export const IconPlus: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <line x1="12" y1="5" x2="12" y2="19" />
    <line x1="5" y1="12" x2="19" y2="12" />
  </svg>
);

export const IconExport: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1="12" y1="15" x2="12" y2="3" />
  </svg>
);

/** Classic save / floppy-disk (outline). */
export const IconSave: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
    <polyline points="17 21 17 13 7 13 7 21" />
    <polyline points="7 3 7 8 15 8" />
  </svg>
);

export const IconClose: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
);

export const IconChevronDown: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

export const IconChevronRight: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <polyline points="9 18 15 12 9 6" />
  </svg>
);

export const IconCheck: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

export const IconFilm: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18" />
    <line x1="7" y1="2" x2="7" y2="22" />
    <line x1="17" y1="2" x2="17" y2="22" />
    <line x1="2" y1="12" x2="22" y2="12" />
    <line x1="2" y1="7" x2="7" y2="7" />
    <line x1="2" y1="17" x2="7" y2="17" />
    <line x1="17" y1="17" x2="22" y2="17" />
    <line x1="17" y1="7" x2="22" y2="7" />
  </svg>
);

export const IconArrowLeft: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <line x1="19" y1="12" x2="5" y2="12" />
    <polyline points="12 19 5 12 12 5" />
  </svg>
);

export const IconLoader: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <line x1="12" y1="2" x2="12" y2="6" />
    <line x1="12" y1="18" x2="12" y2="22" />
    <line x1="4.93" y1="4.93" x2="7.76" y2="7.76" />
    <line x1="16.24" y1="16.24" x2="19.07" y2="19.07" />
    <line x1="2" y1="12" x2="6" y2="12" />
    <line x1="18" y1="12" x2="22" y2="12" />
    <line x1="4.93" y1="19.07" x2="7.76" y2="16.24" />
    <line x1="16.24" y1="7.76" x2="19.07" y2="4.93" />
  </svg>
);

export const IconPlayCircle: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <circle cx="12" cy="12" r="10" />
    <polygon points="10 8 16 12 10 16 10 8" />
  </svg>
);

export const IconCode: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <polyline points="16 18 22 12 16 6" />
    <polyline points="8 6 2 12 8 18" />
  </svg>
);

export const IconEye: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

export const IconEyeOff: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
    <line x1="1" y1="1" x2="23" y2="23" />
  </svg>
);

export const IconLock: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </svg>
);

/** Vertical ellipsis — compact asset card overflow menu */
export const IconMoreVertical: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <circle cx="12" cy="5" r="1.5" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
    <circle cx="12" cy="19" r="1.5" fill="currentColor" stroke="none" />
  </svg>
);

/** Music note — audio asset placeholder */
export const IconMusic: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path
      d="M9 18V5l12-2v13"
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="6" cy="18" r="3" fill="currentColor" stroke="none" />
    <circle cx="18" cy="16" r="3" fill="currentColor" stroke="none" />
  </svg>
);

/** Delete track / remove — trash bin */
export const IconTrash: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M3 6h18" />
    <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    <line x1="10" y1="11" x2="10" y2="17" />
    <line x1="14" y1="11" x2="14" y2="17" />
  </svg>
);

/** Speaker / volume — for audio track controls */
export const IconVolume2: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M11 5L6 9H2v6h4l5 4V5z" />
    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
    <path d="M17.66 6.34a8 8 0 0 1 0 11.32" />
  </svg>
);

/** Muted speaker — audio track off */
export const IconVolumeX: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M11 5L6 9H2v6h4l5 4V5z" />
    <line x1="23" y1="9" x2="17" y2="15" />
    <line x1="17" y1="9" x2="23" y2="15" />
  </svg>
);

export const IconMagnet: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M5 4h4v8a3 3 0 0 0 6 0V4h4v8a7 7 0 0 1-14 0z" />
    <path d="M5 8h4M15 8h4" />
  </svg>
);

export const IconRipple: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M4 5v14M20 5v14" />
    <path d="M16 12H8M11 9l-3 3 3 3" />
  </svg>
);

export const IconTrimStart: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M10 4v16M10 4h3M10 20h3" />
    <path d="M14 8h6v8h-6" />
    <path d="M3 8h3M3 16h3" strokeDasharray="2 2" />
  </svg>
);

export const IconTrimEnd: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M14 4v16M14 4h-3M14 20h-3" />
    <path d="M10 8H4v8h6" />
    <path d="M18 8h3M18 16h3" strokeDasharray="2 2" />
  </svg>
);

export const IconKeyboard: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <rect x="2" y="6" width="20" height="12" rx="2" />
    <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8" />
  </svg>
);

export const IconArrowUp: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M12 19V5M6 11l6-6 6 6" />
  </svg>
);

export const IconStop: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor" />
  </svg>
);

export const IconHistory: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <path d="M3 3v5h5M12 7v5l3 2" />
  </svg>
);

export const IconPaperclip: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M20 11.5l-8.2 8.2a5 5 0 0 1-7-7L13 4.5a3.3 3.3 0 0 1 4.7 4.7l-8.2 8.2a1.7 1.7 0 0 1-2.4-2.4L14.5 7.6" />
  </svg>
);

export const IconComment: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M20 4H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h4v4l5-4h7a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1z" />
  </svg>
);

export const IconSidebar: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <rect x="3" y="4" width="18" height="16" rx="3" />
    <path d="M9 4v16" />
  </svg>
);

export const IconPen: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <svg {...defaultProps} {...props} viewBox="0 0 24 24">
    <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z" />
  </svg>
);
