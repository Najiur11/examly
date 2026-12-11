"use client";

import { useLocale, useT } from "@/components/i18n";
import { useState } from "react";
import type { ProgressPoint } from "@/lib/student-data";

// Score (%) for each exam over time. One series: the brand line with 8px markers,
// a hover/focus tooltip per point, and a list below as the table view.
export function ProgressChart({ points }: { points: ProgressPoint[] }) {
  const t = useT();
  const locale = useLocale();
  const [active, setActive] = useState<number | null>(null);
  const W = 720;
  const H = 260;
  const pad = { l: 40, r: 16, t: 16, b: 32 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const x = (i: number) => pad.l + (points.length === 1 ? iw / 2 : (i * iw) / (points.length - 1));
  const y = (p: number) => pad.t + ih - (p / 100) * ih;
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.percent).toFixed(1)}`).join(" ");
  const fmt = (iso: string) => new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "short" });
  const a = active !== null ? points[active] : null;

  return (
    <figure className="flex flex-col gap-3">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-display text-xl font-bold">{t("Score over time")}</span>
        <span className="text-xs text-muted">{t("% of the marks in each exam")}</span>
      </figcaption>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={t("Line chart of your exam scores over time")}>
          {[0, 25, 50, 75, 100].map((g) => (
            <g key={g}>
              <line x1={pad.l} x2={W - pad.r} y1={y(g)} y2={y(g)} stroke="var(--color-line)" strokeWidth={1} />
              <text x={pad.l - 8} y={y(g) + 4} textAnchor="end" fontSize="11" fill="var(--color-muted)">
                {g}
              </text>
            </g>
          ))}
          {active !== null ? (
            <line x1={x(active)} x2={x(active)} y1={pad.t} y2={pad.t + ih} stroke="var(--color-muted)" strokeDasharray="3 3" strokeWidth={1} />
          ) : null}
          <path d={path} fill="none" stroke="var(--color-brand)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {points.map((p, i) => (
            <g key={p.attemptId}>
              <circle cx={x(i)} cy={y(p.percent)} r={active === i ? 6 : 4.5} fill="var(--color-brand)" stroke="var(--color-surface)" strokeWidth={2} />
              {/* bigger invisible target for hover and keyboard */}
              <circle
                cx={x(i)}
                cy={y(p.percent)}
                r={16}
                fill="transparent"
                tabIndex={0}
                role="button"
                aria-label={`${p.examTitle}: ${p.percent}% on ${fmt(p.at)}`}
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
              />
            </g>
          ))}
          {points.length <= 12
            ? points.map((p, i) => (
                <text key={p.attemptId} x={x(i)} y={H - 10} textAnchor="middle" fontSize="11" fill="var(--color-muted)">
                  {fmt(p.at)}
                </text>
              ))
            : null}
        </svg>
        {a && active !== null ? (
          <div
            className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg bg-night px-3 py-2 text-xs text-white shadow"
            style={{ left: `${(x(active) / W) * 100}%`, top: `${(y(a.percent) / H) * 100}%`, marginTop: -10 }}
          >
            <p className="font-semibold">{a.examTitle}</p>
            <p className="text-white/80">
              {a.percent}% · {a.score} / {a.max} · {fmt(a.at)}
            </p>
          </div>
        ) : null}
      </div>
    </figure>
  );
}
