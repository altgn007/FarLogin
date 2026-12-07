interface Props {
  className?: string;
  /** Extra classes for the word mark, e.g. to hide it on narrow screens. */
  textClassName?: string;
}

export function Logo({ className = '', textClassName = '' }: Props) {
  return (
    <span className={`inline-flex items-center gap-2 font-semibold tracking-tight ${className}`}>
      <svg viewBox="0 0 32 32" className="size-7" aria-hidden="true">
        <rect
          x="1"
          y="1"
          width="30"
          height="30"
          rx="7"
          className="fill-zinc-900 stroke-emerald-400"
          strokeWidth="2"
        />
        <path
          d="M8 11l5 5-5 5"
          fill="none"
          className="stroke-emerald-400"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M16 22h8" className="stroke-emerald-400" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      <span className={textClassName}>FarLogin</span>
    </span>
  );
}
