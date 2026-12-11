import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons";

export const btn = {
  primary:
    "inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-60",
  secondary:
    "inline-flex h-11 items-center justify-center gap-2 rounded-xl border-[1.5px] border-line bg-surface px-4 text-sm font-semibold text-ink transition hover:border-ink disabled:opacity-60",
  danger:
    "inline-flex h-10 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold text-wrong transition hover:bg-wrong/10 disabled:opacity-60",
};

// Narrow number box (marks, minutes): same look as inputClass, fixed width set by the caller
export const smallInputClass =
  "h-11 shrink-0 rounded-xl border-[1.5px] border-line bg-surface px-3 text-base outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15";

export const inputClass =
  "h-11 w-full rounded-xl border-[1.5px] border-line bg-surface px-4 text-base outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15";

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
        {subtitle ? <p className="mt-2 text-muted">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-3xl border border-line bg-surface p-5 sm:p-7 ${className}`}>{children}</section>;
}

export function EmptyState({ icon, title, text }: { icon: IconName; title: string; text: string }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border-[1.5px] border-dashed border-line px-6 py-12 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-mist text-brand">
        <Icon name={icon} size={22} />
      </span>
      <p className="font-display text-lg font-bold">{title}</p>
      <p className="max-w-sm text-sm text-muted">{text}</p>
    </div>
  );
}

const badgeStyles = {
  blue: "bg-brand/10 text-brand",
  amber: "bg-marker/25 text-[#7a4a00]",
  green: "bg-correct/10 text-correct",
  gray: "bg-mist text-muted",
  red: "bg-wrong/10 text-wrong",
};

export function Badge({ tone = "gray", children }: { tone?: keyof typeof badgeStyles; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${badgeStyles[tone]}`}>
      {children}
    </span>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <p className="sr-only">{label}</p>
      <div className="h-10 w-64 animate-pulse rounded-xl bg-mist" />
      <div className="h-40 animate-pulse rounded-3xl bg-mist/70" />
      <div className="h-40 animate-pulse rounded-3xl bg-mist/50" />
    </div>
  );
}

export type ExamStatus = "Scheduled" | "Live" | "Ended";

export function examStatus(startsAt: string, endsAt: string, now: number): ExamStatus {
  if (now < new Date(startsAt).getTime()) return "Scheduled";
  if (now < new Date(endsAt).getTime()) return "Live";
  return "Ended";
}

export function StatusBadge({ status, t = (s: string) => s }: { status: ExamStatus; t?: (s: string) => string }) {
  const tone = status === "Live" ? "green" : status === "Scheduled" ? "blue" : "gray";
  return (
    <Badge tone={tone}>
      {status === "Live" ? <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-correct" /> : null}
      {t(status)}
    </Badge>
  );
}
