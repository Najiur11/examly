import { getT } from "@/lib/i18n-server";
import { Suspense } from "react";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { nowMs } from "@/lib/time";
import { createClient } from "@/utils/supabase/server";
import { Badge, Card, EmptyState, Loading, PageHeader } from "@/components/ui";
import { LocalTime } from "@/components/client-bits";
import { UnlinkButton } from "@/components/account-forms";

export default function ChildPage({ params }: PageProps<"/parent/[studentId]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Child params={params} />
    </Suspense>
  );
}

type Report = {
  name: string;
  classes: { name: string; teacher: string }[];
  exams: { id: string; title: string; class: string; starts_at: string; ends_at: string; attempted: boolean; submitted_at: string | null; score: number | null; max_score: number | null; pending: number | null }[];
  topics: { topic: string; earned: number; possible: number; answered: number }[];
};

async function Child({ params }: { params: Promise<{ studentId: string }> }) {
  const t = await getT();
  await requireRole("parent");
  const { studentId } = await params;
  const supabase = createClient(await cookies());
  const { data, error } = await supabase.rpc("parent_child_report", { p_student: studentId });
  if (error || !data) notFound();
  const r = data as Report;
  const now = nowMs();
  const upcoming = r.exams.filter((e) => new Date(e.ends_at).getTime() > now && !e.submitted_at).reverse();
  const done = r.exams.filter((e) => e.submitted_at || new Date(e.ends_at).getTime() <= now);
  const scored = done.filter((e) => e.score !== null && e.max_score);
  const avg = scored.length ? Math.round(scored.reduce((s, e) => s + (Math.max(0, e.score ?? 0) / (e.max_score ?? 1)) * 100, 0) / scored.length) : null;
  const weak = r.topics.filter((t) => t.possible > 0 && t.answered >= 2).sort((a, b) => a.earned / a.possible - b.earned / b.possible).slice(0, 3);

  return (
    <div className="flex flex-col gap-8">
      <div>
        <Link href="/parent" className="text-sm font-semibold text-muted hover:text-ink">
          {t("← Children")}</Link>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
          <PageHeader title={r.name || t("Student")} subtitle={r.classes.map((c) => `${c.name} (${c.teacher})`).join(" · ") || t("Not in a class yet")} />
          <UnlinkButton otherId={studentId} label={t("Remove this child")} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {[
          [t("Exams taken"), String(done.filter((e) => e.submitted_at).length)],
          [t("Average (published)"), avg === null ? "–" : `${avg}%`],
          [t("Coming up"), String(upcoming.length)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-2xl border border-line bg-surface p-4">
            <p className="text-xs font-semibold tracking-wide text-muted uppercase">{k}</p>
            <p className="mt-1 font-display text-2xl font-bold">{v}</p>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[1fr_380px]">
        <Card>
          <h2 className="mb-4 font-display text-xl font-bold">{t("Results")}</h2>
          {done.length === 0 ? (
            <EmptyState icon="chart" title={t("No exams yet")} text={t("Finished exams appear here. Scores show once the teacher publishes them.")} />
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {done.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{e.title}</span>
                    <span className="block text-xs text-muted">
                      {e.class} · <LocalTime iso={e.submitted_at ?? e.ends_at} />
                    </span>
                  </span>
                  {!e.attempted ? (
                    <Badge tone="red">{t("Missed")}</Badge>
                  ) : e.score !== null ? (
                    <span className="font-display text-lg font-bold tabular-nums">
                      {e.score}
                      <span className="text-muted"> / {e.max_score}</span>
                    </span>
                  ) : (
                    <Badge tone="amber">{t("Awaiting results")}</Badge>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
        <div className="flex flex-col gap-6">
          <Card>
            <h2 className="mb-3 font-display text-xl font-bold">{t("Coming up")}</h2>
            {upcoming.length === 0 ? (
              <p className="text-sm text-muted">{t("Nothing scheduled.")}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {upcoming.map((e) => (
                  <li key={e.id} className="rounded-xl bg-paper px-4 py-3 text-sm">
                    <span className="block font-semibold">{e.title}</span>
                    <span className="text-xs text-muted">
                      {e.class} {t("· opens")}{" "}<LocalTime iso={e.starts_at} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <h2 className="mb-3 font-display text-xl font-bold">{t("Topics to practise")}</h2>
            {weak.length === 0 ? (
              <p className="text-sm text-muted">{t("Nothing to flag yet.")}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {weak.map((t) => (
                  <li key={t.topic} className="flex justify-between gap-3 rounded-xl bg-paper px-4 py-2.5 text-sm">
                    <span className="font-semibold">{t.topic}</span>
                    <span className="tabular-nums">{Math.round((t.earned / t.possible) * 100)}%</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
