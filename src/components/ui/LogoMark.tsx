/** Aemora mark. The gold wedge is fixed; the dark letterform follows --brand-ink so it stays legible in dark mode. */
export function LogoMark({ className = 'size-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 134 128" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true" focusable="false">
      <path d="M108.854 128H125.473C132.084 128 136.172 120.808 132.782 115.143L63.8528 0L49.4706 34.9309C48.4727 37.3545 48.6508 40.1021 49.9533 42.3772L94.0701 119.436C97.1017 124.732 102.744 128 108.854 128Z" fill="var(--brand-ink)" />
      <path d="M0 128H42.3073C55.3039 128 63.5094 114.053 57.1779 102.724L36.2775 65.3278L0 128Z" fill="#D4A615" />
    </svg>
  )
}
