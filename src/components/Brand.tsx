interface BrandMarkProps {
  size?: number;
  className?: string;
}

/** Geometric mark: a rounded square with a broadcast notch. */
export function BrandMark({ size = 32, className = "" }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect width="32" height="32" rx="8" fill="#EDEDEE" />
      <path d="M11 10.5v11l9.5-5.5L11 10.5Z" fill="#0A0A0B" />
      <circle cx="23" cy="9" r="2.5" fill="#F04438" />
    </svg>
  );
}

interface BrandProps {
  name?: string;
  sub?: string;
}

export default function Brand({ name = "Fasalka Live", sub }: BrandProps) {
  return (
    <div className="flex items-center gap-3">
      <BrandMark size={30} />
      <div className="leading-tight">
        <p className="text-[15px] font-semibold tracking-tight text-ink">{name}</p>
        {sub && <p className="text-xs text-ink-3">{sub}</p>}
      </div>
    </div>
  );
}
