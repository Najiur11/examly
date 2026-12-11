import { getT } from "@/lib/i18n-server";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import { Badge, Card, EmptyState, Loading, PageHeader, btn } from "@/components/ui";
import { ActionButton, LocalTime } from "@/components/client-bits";
import { setInstituteStatus } from "@/app/institute/actions";

export default function AdminInstitutesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Institutes />
    </Suspense>
  );
}

async function Institutes() {
  const t = await getT();
  await requireRole("admin");
  const supabase = createClient(await cookies());
  const { data } = await supabase.rpc("admin_institutes");
  const rows = (data ?? []) as { id: string; name: string; status: string; owner: string | null; teachers: number; students: number; classes: number; exams: number; created_at: string }[];
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t("Institutes")} subtitle={t("{n} institutes. Suspend one to stop new members and new classes there.", { n: rows.length })} />
      <Card>
        {rows.length === 0 ? (
          <EmptyState icon="building" title={t("No institutes yet")} text={t("Institutes appear here when someone creates one.")} />
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {rows.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2 font-semibold">
                    {i.name} {i.status === "suspended" ? <Badge tone="red">{t("Suspended")}</Badge> : <Badge tone="green">{t("Active")}</Badge>}
                  </span>
                  <span className="block text-xs text-muted">
                    {t("Created by")}{" "}{i.owner || "—"} · <LocalTime iso={i.created_at} withTime={false} />
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-3">
                  <span className="text-xs text-muted tabular-nums">
                    {t("{a} teachers · {b} students · {c} classes · {d} exams", { a: i.teachers, b: i.students, c: i.classes, d: i.exams })}
                  </span>
                  {i.status === "suspended" ? (
                    <ActionButton action={setInstituteStatus} fields={{ institute_id: i.id, status: "active" }} label={t("Reactivate")} pendingLabel="…" className={btn.secondary} />
                  ) : (
                    <ActionButton
                      action={setInstituteStatus}
                      fields={{ institute_id: i.id, status: "suspended" }}
                      label={t("Suspend")}
                      pendingLabel="…"
                      confirmText={t("Suspend {x}? Its people can still see past work, but nobody can join or create new classes.", { x: i.name })}
                      className={btn.danger}
                    />
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
