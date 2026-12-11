/** Original, neutral coach bust (no third-party art): a friendly silhouette in a cardigan. */
export function CoachAvatar({ size = 104 }: { size?: number }) {
  return (
    <svg className="gr-coach-avatar" width={size * 0.86} height={size} viewBox="0 0 86 100" aria-hidden focusable="false">
      <defs>
        <linearGradient id="gr-coach-skin" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e8b48f" />
          <stop offset="1" stopColor="#d79c76" />
        </linearGradient>
        <linearGradient id="gr-coach-top" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5b7f9f" />
          <stop offset="1" stopColor="#3f5f7d" />
        </linearGradient>
      </defs>
      {/* shoulders / jumper */}
      <path d="M6 100 C6 78 20 68 43 68 C66 68 80 78 80 100 Z" fill="url(#gr-coach-top)" />
      {/* collar */}
      <path d="M31 69 L43 84 L55 69 C51 67 47 66.5 43 66.5 C39 66.5 35 67 31 69 Z" fill="#f2efe9" />
      <path d="M43 84 L39 100 L47 100 Z" fill="#81b64c" />
      {/* neck */}
      <path d="M36 56 L36 69 C39 72 47 72 50 69 L50 56 Z" fill="#c98e6a" />
      {/* head */}
      <ellipse cx="43" cy="38" rx="18" ry="21" fill="url(#gr-coach-skin)" />
      {/* ears */}
      <ellipse cx="25" cy="40" rx="3.4" ry="5" fill="#d79c76" />
      <ellipse cx="61" cy="40" rx="3.4" ry="5" fill="#d79c76" />
      {/* hair */}
      <path d="M24.5 36 C23 20 33 12.5 44 12.5 C56 12.5 64 20 61.5 36 C59 28 55 25 49 24 C42 27 33 27 28 26 C26 29 25 32 24.5 36 Z" fill="#4a3a2f" />
      {/* eyes */}
      <ellipse cx="36" cy="40" rx="2" ry="2.4" fill="#2b2421" />
      <ellipse cx="50" cy="40" rx="2" ry="2.4" fill="#2b2421" />
      <path d="M32.5 34.5 Q36 32.5 39.5 34.5" stroke="#4a3a2f" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <path d="M46.5 34.5 Q50 32.5 53.5 34.5" stroke="#4a3a2f" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      {/* smile */}
      <path d="M37 49 Q43 54 49 49" stroke="#9c5a45" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}
