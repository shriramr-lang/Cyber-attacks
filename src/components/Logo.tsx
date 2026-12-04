/** Small geometric mark: a loose cluster of nodes, one highlighted. */
export function LogoMark({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} aria-hidden="true" focusable="false">
      <circle cx="5.5" cy="6" r="3.5" fill="currentColor" />
      <circle cx="13.75" cy="4.5" r="2.25" fill="currentColor" />
      <circle cx="4.25" cy="15" r="2" fill="currentColor" />
      <circle cx="13" cy="13.25" r="5" fill="#F15A24" />
    </svg>
  );
}
