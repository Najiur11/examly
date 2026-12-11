import { getT } from "@/lib/i18n-server";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import { Card, Loading, PageHeader } from "@/components/ui";

export default function AdminPage() {
  return (
    <Suspense fallback={<Loading />}>
      <AdminHome />
    </Suspense>
  );
}

async function AdminHome() {
  const t = await getT();
  await requireRole("admin");
  const supabase = createClient(await cookies());
  const { data } = await supabase.rpc("admin_overview");
  const o = (data ?? {}) as Record<string, number | null>;
  const tiles: [string, string][] = [
    ["Institutes", String(o.institutes ?? 0)],
    ["Teachers", String(o.teachers ?? 0)],
    ["Students", String(o.students ?? 0)],
    ["Parents", String(o.parents ?? 0)],
    ["Classes", String(o.classes ?? 0)],
    ["Exams", String(o.exams ?? 0)],
    ["Questions", String(o.questions ?? 0)],
    [t("Exams submitted"), String(o.attempts ?? 0)],
    [t("Average score"), o.avg_percent === null || o.avg_percent === undefined ? "–" : `${o.avg_percent}%`],
  ];
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t("Super admin")} subtitle={t("Everything happening across Examly, in every institute.")} />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        {tiles.map(([k, v]) => (
          <div key={k} className="rounded-2xl border border-line bg-surface p-5">
            <p className="text-xs font-semibold tracking-wide text-muted uppercase">{k}</p>
            <p className="mt-1 font-display text-3xl font-bold">{v}</p>
          </div>
        ))}
      </div>
      <Card>
        <h2 className="font-display text-xl font-bold">{t("Making someone an admin")}</h2>
        <p className="mt-2 text-sm text-muted">
          {t("Change their account type on the Users page. The very first admin is set in Supabase’s SQL Editor:")}</p>
        <pre className="mt-3 overflow-x-auto rounded-xl bg-night p-4 font-mono text-xs text-white">update profiles set role = &apos;admin&apos; where email = &apos;you@example.com&apos;;</pre>
      </Card>
    </div>
  );
}
