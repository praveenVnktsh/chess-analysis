/** Small original "game review" mark: green circle with a white star. */
export function ReviewIcon({ size = 28 }: { size?: number }) {
  return (
    <svg className="gr-review-icon" width={size} height={size} viewBox="0 0 32 32" aria-hidden focusable="false">
      <circle cx="16" cy="16" r="15" fill="#81b64c" />
      <circle cx="16" cy="16" r="15" fill="none" stroke="#45753c" strokeOpacity="0.5" strokeWidth="1" />
      <path
        d="M16 6.8l2.75 5.6 6.17.9-4.46 4.35 1.05 6.14L16 20.9l-5.51 2.89 1.05-6.14L7.08 13.3l6.17-.9z"
        fill="#fff"
      />
    </svg>
  );
}
