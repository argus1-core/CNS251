interface BrandMarkProps {
  size?: number;
  className?: string;
}

/** Intertwined CN monogram mark. */
export function BrandMark({ size = 32, className = "" }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect width="36" height="36" rx="9" fill="#0F172A" />
      <rect x="0.75" y="0.75" width="34.5" height="34.5" rx="8.25" stroke="#334155" strokeWidth="1.5" />
      {/* Interlocking C */}
      <path
        d="M19.5 11.2C17.9 9.8 15.8 9.2 13.6 9.6C9.6 10.3 7 13.8 7 18C7 22.2 9.6 25.7 13.6 26.4C15.8 26.8 17.9 26.2 19.5 24.8"
        stroke="#F8FAFC"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      {/* Interlocking N woven through C */}
      <path
        d="M16.5 25.8V10.2L26.5 25.8V10.2"
        stroke="#3B82F6"
        strokeWidth="3.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="29.5" cy="7.5" r="2.2" fill="#EF4444" />
    </svg>
  );
}

interface BrandProps {
  name?: string;
  sub?: string;
}

export default function Brand({ name = "CNS251", sub }: BrandProps) {
  return (
    <div className="flex items-center gap-3">
      <BrandMark size={32} />
      <div className="leading-tight">
        <p className="text-[15px] font-semibold tracking-tight text-ink">{name}</p>
        {sub && <p className="text-xs text-ink-3">{sub}</p>}
      </div>
    </div>
  );
}
