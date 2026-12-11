import { getT } from "@/lib/i18n-server";
import { Suspense } from "react";
import { loadInstituteAdmin } from "@/lib/institute-admin";
import { Card, EmptyState, Loading } from "@/components/ui";
import { CopyButton } from "@/components/client-bits";
import { InstituteHeader } from "@/components/institute-header";

export default function InstituteClassesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Classes />
    </Suspense>
  );
}

async function Classes() {
  const t = await getT();
  const { institute, overview, supabase } = await loadInstituteAdmin();
  const { data } = await supabase.rpc("institute_classes", { p_inst: institute.id });
  const rows = (data ?? []) as { id: string; name: string; teacher: string; join_code: string; students: number; exams: number }[];
  return (
    <div className="flex flex-col gap-8">
      <InstituteHeader name={institute.name} logoUrl={institute.logoUrl} pending={Number(overview.pending ?? 0)} subtitle={t("Every class at your institute, from all teachers.")} />
      <Card>
        {rows.length === 0 ? (
          <EmptyState icon="classes" title={t("No classes yet")} text={t("Classes your teachers create appear here.")} />
        ) : (
          <div className="-mx-5 overflow-x-auto sm:-mx-7">
            <table className="w-full min-w-[620px] text-start text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-semibold tracking-wide text-muted uppercase">
                  <th scope="col" className="px-5 py-3 sm:px-7">{t("Class")}</th>
                  <th scope="col" className="px-3 py-3">{t("Teacher")}</th>
                  <th scope="col" className="px-3 py-3">{t("Join code")}</th>
                  <th scope="col" className="px-3 py-3 text-end">{t("Students")}</th>
                  <th scope="col" className="px-5 py-3 text-end sm:px-7">{t("Exams")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((c) => (
                  <tr key={c.id}>
                    <td className="px-5 py-3 font-semibold sm:px-7">{c.name}</td>
                    <td className="px-3 py-3">{c.teacher || "—"}</td>
                    <td className="px-3 py-3">
                      <span className="flex items-center gap-2">
                        <code className="font-mono">{c.join_code}</code>
                        <CopyButton value={c.join_code} />
                      </span>
                    </td>
                    <td className="px-3 py-3 text-end tabular-nums">{c.students}</td>
                    <td className="px-5 py-3 text-end tabular-nums sm:px-7">{c.exams}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
