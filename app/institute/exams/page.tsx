import { getT } from "@/lib/i18n-server";
import { Suspense } from "react";
import { loadInstituteAdmin } from "@/lib/institute-admin";
import { Badge, Card, EmptyState, Loading, btn } from "@/components/ui";
import { ActionButton, LocalTime } from "@/components/client-bits";
import { InstituteHeader } from "@/components/institute-header";
import { nowMs } from "@/lib/time";
import { adminDeleteExam } from "../actions";

export default function InstituteExamsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Exams />
    </Suspense>
  );
}

type Row = {
  id: string;
  title: string;
  class_name: string;
  teacher: string;
  starts_at: string;
  ends_at: string;
  mode: string;
  questions: number;
  submitted: number;
  avg_percent: number | null;
  results_published: boolean;
};

async function Exams() {
  const t = await getT();
  const { institute, overview, supabase } = await loadInstituteAdmin();
  const { data } = await supabase.rpc("institute_exams", { p_inst: institute.id });
  const rows = (data ?? []) as Row[];
  const now = nowMs();
  const state = (r: Row) =>
    now < new Date(r.starts_at).getTime() ? (
      <Badge tone="blue">{t("Upcoming")}</Badge>
    ) : now < new Date(r.ends_at).getTime() ? (
      <Badge tone="green">{t("Live")}</Badge>
    ) : (
      <Badge tone="gray">{t("Ended")}</Badge>
    );
  return (
    <div className="flex flex-col gap-8">
      <InstituteHeader name={institute.name} logoUrl={institute.logoUrl} pending={Number(overview.pending ?? 0)} subtitle={t("Every exam at your institute, with how students did.")} />
      <Card>
        {rows.length === 0 ? (
          <EmptyState icon="exams" title={t("No exams yet")} text={t("Exams your teachers create appear here.")} />
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2 font-semibold">
                    {r.title} {state(r)} {r.mode !== "standard" ? <Badge tone="amber">{r.mode}</Badge> : null}
                    {r.results_published ? <Badge tone="green">{t("Results out")}</Badge> : null}
                  </span>
                  <span className="block text-xs text-muted">
                    {r.class_name} · {r.teacher || "—"} · <LocalTime iso={r.starts_at} />
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-3">
                  <span className="text-xs text-muted tabular-nums">
                    {r.questions} {t("questions ·")}{" "}{r.submitted} {t("submitted · avg")}{" "}{r.avg_percent === null ? "–" : `${r.avg_percent}%`}
                  </span>
                  <ActionButton
                    action={adminDeleteExam}
                    fields={{ exam_id: r.id }}
                    label={t("Delete")}
                    pendingLabel="…"
                    icon="trash"
                    confirmText={t("Delete “{x}” and all its answers and results? This can’t be undone.", { x: r.title })}
                    className={btn.danger}
                  />
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
