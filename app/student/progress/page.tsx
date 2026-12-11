import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { getProgress } from "@/lib/student-data";
import { Card, EmptyState, Loading, PageHeader } from "@/components/ui";
import { ProgressChart } from "@/components/student/progress-chart";
import { badgesFor } from "@/lib/badges";
import { getT } from "@/lib/i18n-server";
import { Icon } from "@/components/icons";

export default function ProgressPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Progress />
    </Suspense>
  );
}

async function Progress() {
  const user = await requireRole("student");
  const [{ points, topics }, t] = await Promise.all([getProgress(user.id), getT()]);
  const badges = badgesFor(points, topics);

  const avg = points.length ? Math.round(points.reduce((s, p) => s + p.percent, 0) / points.length) : null;
  const best = points.length ? Math.max(...points.map((p) => p.percent)) : null;
  const recent = points.slice(-3);
  const earlier = points.slice(-6, -3);
  const trend =
    recent.length && earlier.length
      ? Math.round(recent.reduce((s, p) => s + p.percent, 0) / recent.length - earlier.reduce((s, p) => s + p.percent, 0) / earlier.length)
      : null;
  const weak = topics.filter((t) => t.possible > 0 && t.earned / t.possible < 0.6 && t.answered >= 2).slice(0, 3);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t("My progress")} subtitle={t("Your results over time and the topics to work on. Only exams with published results are counted.")} />

      {points.length === 0 ? (
        <Card>
          <EmptyState icon="chart" title={t("Nothing to show yet")} text={t("Once your teacher publishes the results of an exam you took, your progress appears here.")} />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {[
              { label: t("Exams with results"), value: String(points.length) },
              { label: t("Average"), value: `${avg}%` },
              { label: t("Best"), value: `${best}%` },
              {
                label: t("Last 3 vs the 3 before"),
                value: trend === null ? "–" : `${trend > 0 ? "▲ +" : trend < 0 ? "▼ " : ""}${trend} pts`,
              },
            ].map((s) => (
              <div key={s.label} className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
                <p className="text-xs font-semibold tracking-wide text-muted uppercase">{s.label}</p>
                <p className="mt-1 font-display text-2xl font-bold">{s.value}</p>
              </div>
            ))}
          </div>

          <Card>
            <ProgressChart points={points} />
          </Card>

          <Card>
            <h2 className="mb-4 font-display text-xl font-bold">
              {t("Badges")} <span className="text-muted">· {badges.filter((b) => b.earned).length}/{badges.length}</span>
            </h2>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7">
              {badges.map((b) => (
                <li
                  key={b.id}
                  className={`flex flex-col items-center gap-1.5 rounded-2xl p-4 text-center ${b.earned ? "bg-marker/15" : "bg-paper opacity-50 grayscale"}`}
                >
                  <span className={`flex h-12 w-12 items-center justify-center rounded-full ${b.earned ? "bg-marker text-night" : "bg-mist text-muted"}`}>
                    <Icon name="award" size={24} />
                  </span>
                  <span className="text-sm font-bold">{t(b.title)}</span>
                  <span className="text-xs text-muted">{t(b.text)}</span>
                  <span className="sr-only">{b.earned ? t("Earned") : t("Not earned yet")}</span>
                </li>
              ))}
            </ul>
          </Card>

          <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[1fr_380px]">
            <Card>
              <h2 className="font-display text-xl font-bold">{t("By topic")}</h2>
              <p className="mt-1 mb-5 text-sm text-muted">{t("Share of the marks you earned on each topic, weakest first.")}</p>
              <ul className="flex flex-col gap-3">
                {topics.map((tp) => {
                  const pct = tp.possible > 0 ? Math.round((tp.earned / tp.possible) * 100) : 0;
                  return (
                    <li key={tp.topic} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 text-sm">
                      <span className="truncate font-semibold" title={t(tp.topic)}>
                        {t(tp.topic)}
                      </span>
                      <span className="h-2.5 overflow-hidden rounded-full bg-mist" aria-hidden="true">
                        <span className="block h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
                      </span>
                      <span className="w-24 text-end tabular-nums">
                        <b>{pct}%</b> <span className="text-xs text-muted">· {t("{n} q", { n: tp.answered })}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </Card>
            <div className="flex flex-col gap-6">
              <Card>
                <h2 className="font-display text-xl font-bold">{t("Work on next")}</h2>
                {weak.length === 0 ? (
                  <p className="mt-2 text-sm text-muted">{t("No weak topics right now. Keep it up!")}</p>
                ) : (
                  <ul className="mt-3 flex flex-col gap-2">
                    {weak.map((tp) => (
                      <li key={tp.topic} className="rounded-xl bg-wrong/5 px-4 py-3 text-sm">
                        <span className="font-semibold">{t(tp.topic)}</span>
                        <span className="block text-xs text-muted">
                          {Math.round((tp.earned / tp.possible) * 100)}{t("% of the marks across {n} questions", { n: tp.answered })}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              <Card>
                <h2 className="mb-3 font-display text-xl font-bold">{t("All results")}</h2>
                <ul className="flex flex-col divide-y divide-line">
                  {[...points].reverse().map((p) => (
                    <li key={p.attemptId} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{p.examTitle}</span>
                        <span className="block truncate text-xs text-muted">{p.className}</span>
                      </span>
                      <span className="font-display font-bold tabular-nums">{p.percent}%</span>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          </div>
          <p className="text-sm text-muted">
            <Link href="/student" className="font-semibold text-brand hover:underline">
              {t("← Back to the dashboard")}</Link>
          </p>
        </>
      )}
    </div>
  );
}
