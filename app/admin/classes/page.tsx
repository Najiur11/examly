import { getT } from "@/lib/i18n-server";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import { Card, EmptyState, Loading, PageHeader } from "@/components/ui";
import { LocalTime } from "@/components/client-bits";

export default function AdminClassesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Classes />
    </Suspense>
  );
}

async function Classes() {
  const t = await getT();
  await requireRole("admin");
  const supabase = createClient(await cookies());
  const { data } = await supabase.rpc("admin_classes");
  const rows = (data ?? []) as { id: string; name: string; teacher: string; students: number; exams: number; created_at: string }[];
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t("Classes")} subtitle={`${rows.length} classes`} />
      <Card>
        {rows.length === 0 ? (
          <EmptyState icon="classes" title={t("No classes yet")} text={t("Classes teachers create appear here.")} />
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {rows.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <span>
                  <span className="block font-semibold">{c.name}</span>
                  <span className="block text-xs text-muted">
                    {c.teacher || t("Unnamed teacher")} · <LocalTime iso={c.created_at} />
                  </span>
                </span>
                <span className="text-muted tabular-nums">
                  {t("{a} students · {b} exams", { a: c.students, b: c.exams })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
