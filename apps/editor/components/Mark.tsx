/** The convergence mark: two strokes meeting at a point, the second in amber. */
export default function Mark({ dark = false }: { dark?: boolean }) {
  return (
    <span className="mark">
      <svg className="mark-glyph" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3 4 L13 12 L3 20" fill="none" stroke={dark ? '#0B1F3A' : '#fff'} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M11 4 L21 12 L11 20" fill="none" stroke="#F2A33A" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      convergence
    </span>
  );
}
