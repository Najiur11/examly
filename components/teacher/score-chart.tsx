import { getT } from "@/lib/i18n-server";
// Score distribution: how many students fall in each 10% band.
// One series in the brand color; each bar has a hover tooltip and a screen-reader label.
// The results table below the chart is the table view of the same data.
export async function ScoreChart({ percents }: { percents: number[] }) {
  const t = await getT();
  const bins = Array.from({ length: 10 }, (_, i) => ({
    label: i === 9 ? "90–100" : `${i * 10}–${i * 10 + 9}`,
    count: 0,
  }));
  for (const p of percents) bins[Math.min(9, Math.max(0, Math.floor(p / 10)))].count++;
  const max = Math.max(1, ...bins.map((b) => b.count));
  const sorted = [...percents].sort((a, b) => a - b);
  const median =
    sorted.length === 0
      ? null
      : sorted.length % 2
        ? sorted[(sorted.length - 1) / 2]
        : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;

  return (
    <figure className="flex flex-col gap-3">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-display font-bold">{t("Score distribution")}</span>
        <span className="text-xs text-muted">
          {t("Students per score band (%)")}{median !== null ? ` · median ${Math.round(median)}%` : ""}
        </span>
      </figcaption>
      <div className="flex h-40 items-end gap-[2px] border-b border-line" role="list" aria-label={t("Number of students in each score band")}>
        {bins.map((b) => {
          const tip = `${b.label}%: ${b.count} student${b.count === 1 ? "" : "s"}`;
          return (
            <div key={b.label} role="listitem" aria-label={tip} className="group relative flex h-full flex-1 flex-col items-center justify-end">
              {b.count > 0 ? (
                <span className="mb-1 text-[11px] font-semibold text-muted tabular-nums">{b.count}</span>
              ) : null}
              <div
                className="w-full max-w-10 rounded-t-[4px] bg-brand transition group-hover:bg-brand-dark"
                style={{ height: b.count ? `${(b.count / max) * 80}%` : 0 }}
              />
              <span
                role="tooltip"
                className="pointer-events-none absolute bottom-full z-10 mb-1 rounded-lg bg-night px-2 py-1 text-xs font-semibold whitespace-nowrap text-white opacity-0 shadow transition group-hover:opacity-100"
              >
                {tip}
              </span>
            </div>
          );
        })}
      </div>
      <div className="flex gap-[2px]" aria-hidden="true">
        {bins.map((b, i) => (
          <span key={b.label} className="flex-1 text-center text-[10px] text-muted tabular-nums sm:text-[11px]">
            {i % 2 === 0 || bins.length < 8 ? b.label.split("–")[0] : ""}
          </span>
        ))}
      </div>
    </figure>
  );
}
