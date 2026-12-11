/** Small original UI glyphs used by the review panel. All inherit `currentColor`. */
interface P {
  size?: number;
}

const base = (size: number) => ({ width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true, focusable: false as const });

export const IconFirst = ({ size = 20 }: P) => (
  <svg {...base(size)}><path d="M6 5h2.4v14H6zM19 5.6v12.8L9.4 12z" fill="currentColor" /></svg>
);
export const IconPrev = ({ size = 20 }: P) => (
  <svg {...base(size)}><path d="M16.5 4.5v15L6 12z" fill="currentColor" /></svg>
);
export const IconNext = ({ size = 20 }: P) => (
  <svg {...base(size)}><path d="M7.5 4.5v15L18 12z" fill="currentColor" /></svg>
);
export const IconLast = ({ size = 20 }: P) => (
  <svg {...base(size)}><path d="M15.6 5H18v14h-2.4zM5 5.6v12.8L14.6 12z" fill="currentColor" /></svg>
);
export const IconFlip = ({ size = 20 }: P) => (
  <svg {...base(size)}>
    <path d="M7 3l-4 4.2h3V17h2V7.2h3zM17 21l4-4.2h-3V7h-2v9.8h-3z" fill="currentColor" />
  </svg>
);
export const IconStar = ({ size = 18 }: P) => (
  <svg {...base(size)}><path d="M12 2.8l2.85 5.8 6.4.93-4.63 4.5 1.1 6.37L12 17.4l-5.72 3 1.1-6.37-4.63-4.5 6.4-.93z" fill="currentColor" /></svg>
);
export const IconRetry = ({ size = 18 }: P) => (
  <svg {...base(size)}>
    <path d="M12 5V2L7.5 6.2 12 10.5V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z" fill="currentColor" />
  </svg>
);
export const IconBack = ({ size = 18 }: P) => (
  <svg {...base(size)}><path d="M10 6L4 12l6 6v-4.2c5 0 8.2 1.4 10 5.2-.6-5.6-3.6-10-10-10.8z" fill="currentColor" /></svg>
);
export const IconPlus = ({ size = 18 }: P) => (
  <svg {...base(size)}><path d="M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z" fill="currentColor" /></svg>
);
export const IconChevronRight = ({ size = 18 }: P) => (
  <svg {...base(size)}><path d="M9 5l7 7-7 7-1.6-1.6L12.8 12 7.4 6.6z" fill="currentColor" /></svg>
);
export const IconUser = ({ size = 40 }: P) => (
  <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden focusable="false">
    <rect width="40" height="40" fill="#5c5a57" />
    <circle cx="20" cy="15" r="7.5" fill="#8b8987" />
    <path d="M5 40c1.5-9 7.5-13.5 15-13.5S33.5 31 35 40z" fill="#8b8987" />
  </svg>
);
