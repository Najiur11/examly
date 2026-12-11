import { getT } from "@/lib/i18n-server";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import { Card, EmptyState, Loading, PageHeader } from "@/components/ui";
import { LocalTime } from "@/components/client-bits";

export default function AdminActivityPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Activity />
    </Suspense>
  );
}

// The audit log across every exam: marks, settings, extra time, account changes
async function Activity() {
  const t = await getT();
  await requireRole("admin");
  const supabase = createClient(await cookies());
  const { data } = await supabase.from("audit_log").select("id, at, action, details, exams(title)").order("at", { ascending: false }).limit(200);
  const rows = (data ?? []) as { id: number; at: string; action: string; details: Record<string, unknown> | null; exams: { title: string } | { title: string }[] | null }[];
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t("Activity")} subtitle={t("The latest 200 changes to marks, exam settings and accounts.")} />
      <Card>
        {rows.length === 0 ? (
          <EmptyState icon="clock" title={t("Nothing yet")} text={t("Changes appear here as teachers mark and change exams.")} />
        ) : (
          <ol className="flex flex-col divide-y divide-line text-sm">
            {rows.map((r) => {
              const ex = Array.isArray(r.exams) ? r.exams[0] : r.exams;
              return (
                <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5">
                  <span>
                    <span className="font-semibold">{r.action.replace(/_/g, " ")}</span>
                    {ex?.title ? <span className="text-muted"> · {ex.title}</span> : null}
                    {r.details ? <span className="block font-mono text-xs text-muted">{JSON.stringify(r.details)}</span> : null}
                  </span>
                  <span className="text-xs text-muted">
                    <LocalTime iso={r.at} />
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </Card>
    </div>
  );
}
