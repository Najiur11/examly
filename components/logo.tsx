import Link from "next/link";

export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <rect width="40" height="40" rx="11" fill="#3346E0" />
      <path
        d="M28.5 10.6H13.6V29.4H28.5"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="4.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M13.6 20.4L18.4 24.8L28.6 15.6"
        fill="none"
        stroke="#FFB224"
        strokeWidth="4.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} aria-label="Examly home" className="flex items-center gap-2.5">
      <LogoMark />
      <span className="font-display text-2xl font-bold tracking-tight text-ink">
        examly
      </span>
    </Link>
  );
}
