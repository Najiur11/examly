import { getT } from "@/lib/i18n-server";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import { Badge, Card, Loading, PageHeader, btn } from "@/components/ui";
import { ActionButton, LocalTime } from "@/components/client-bits";
import { ApiKeyForm } from "@/components/teacher/api-key-form";
import { revokeApiKey } from "./actions";

export default function ApiPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Api />
    </Suspense>
  );
}

const endpoints: [string, string, string][] = [
  ["GET", "/api/v1/classes", "Your classes, with join codes and student counts"],
  ["GET", "/api/v1/classes/{classId}/students", "Students in one class"],
  ["GET", "/api/v1/exams", "All your exams"],
  ["GET", "/api/v1/exams/{examId}/results", "Each student’s score for one exam"],
  ["GET", "/api/v1/questions", "Your question bank"],
  ["POST", "/api/v1/questions", "Add a question (same fields as the question form)"],
];

async function Api() {
  const t = await getT();
  await requireRole("teacher");
  const supabase = createClient(await cookies());
  const { data } = await supabase.from("api_keys").select("id, name, prefix, created_at, last_used_at, revoked_at").order("created_at", { ascending: false });
  const keys = (data ?? []) as { id: string; name: string; prefix: string; created_at: string; last_used_at: string | null; revoked_at: string | null }[];
  const site = process.env.NEXT_PUBLIC_SITE_URL || "https://your-site";
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t("API keys")} subtitle={t("Connect Examly to your school website, spreadsheet scripts or other tools.")} />
      <Card>
        <h2 className="font-display text-xl font-bold">{t("New key")}</h2>
        <p className="mt-1 mb-4 text-sm text-muted">{t("A key can read your classes, exams and results, and add questions. Keep it secret, like a password.")}</p>
        <ApiKeyForm />
      </Card>
      <Card>
        <h2 className="font-display text-xl font-bold">{t("Your keys")}</h2>
        {keys.length === 0 ? (
          <p className="mt-2 text-sm text-muted">{t("No keys yet.")}</p>
        ) : (
          <ul className="mt-3 flex flex-col divide-y divide-line">
            {keys.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <span>
                  <span className="flex items-center gap-2 font-semibold">
                    {k.name} {k.revoked_at ? <Badge tone="gray">{t("Revoked")}</Badge> : <Badge tone="green">{t("Active")}</Badge>}
                  </span>
                  <span className="block text-xs text-muted">
                    <code className="font-mono">{k.prefix}…</code> {t("· created")}{" "}<LocalTime iso={k.created_at} /> ·{" "}
                    {k.last_used_at ? (
                      <>
                        {t("last used")}{" "}<LocalTime iso={k.last_used_at} />
                      </>
                    ) : (
                      t("never used")
                    )}
                  </span>
                </span>
                {k.revoked_at ? null : (
                  <ActionButton
                    action={revokeApiKey}
                    fields={{ id: k.id }}
                    label={t("Revoke")}
                    pendingLabel={t("Revoking…")}
                    confirmText={t("Revoke “{x}”? Anything using it stops working right away.", { x: k.name })}
                    className={btn.danger}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card>
        <h2 className="font-display text-xl font-bold">{t("How to use it")}</h2>
        <p className="mt-2 text-sm text-muted">{t("Send the key in the Authorization header. Every answer is JSON:")}{" "}<code>{"{ \"data\": … }"}</code> {t("or")} <code>{"{ \"error\": \"…\" }"}</code>.</p>
        <pre className="mt-3 overflow-x-auto rounded-xl bg-night p-4 font-mono text-xs leading-relaxed text-white">
          {`curl ${site}/api/v1/classes \\
  -H "Authorization: Bearer exk_…"

curl -X POST ${site}/api/v1/questions \\
  -H "Authorization: Bearer exk_…" \\
  -H "Content-Type: application/json" \\
  -d '{"type":"mcq_single","body":"2 + 2 = ?","topic":"Maths",
       "options":["3","4","5"],"correct":[2]}'`}
        </pre>
        <p className="mt-3 text-sm text-muted">
          <code className="font-mono">correct</code> {t("counts options from 1. Types: mcq_single, mcq_multi, true_false, short_answer (")}<code className="font-mono">{'"answer":{"accepted":["…"]}'}</code>{t("), essay.")}</p>
        <div className="-mx-5 mt-4 overflow-x-auto sm:-mx-7">
          <table className="w-full min-w-[560px] text-start text-sm">
            <tbody className="divide-y divide-line">
              {endpoints.map(([m, p, d]) => (
                <tr key={m + p}>
                  <td className="px-5 py-2.5 font-mono text-xs font-bold sm:px-7">{m}</td>
                  <td className="px-3 py-2.5 font-mono text-xs">{p}</td>
                  <td className="px-5 py-2.5 text-muted sm:px-7">{t(d)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
