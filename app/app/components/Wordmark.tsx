import Link from "next/link";

/** The Party Split logotype — "PARTY" in lime, "SPLIT" in magenta. */
export function Wordmark({
  className = "",
  href,
}: {
  className?: string;
  href?: string;
}) {
  const mark = (
    <span
      className={`font-display inline-flex items-baseline gap-2 font-black leading-none tracking-tight ${className}`}
    >
      <span className="text-glow" style={{ color: "var(--color-lime)" }}>
        PARTY
      </span>
      <span className="text-glow" style={{ color: "var(--color-magenta)" }}>
        SPLIT
      </span>
    </span>
  );

  if (href) {
    return (
      <Link href={href} className="inline-block transition hover:opacity-90">
        {mark}
      </Link>
    );
  }
  return mark;
}
