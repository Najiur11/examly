import { getT } from "@/lib/i18n-server";
import { Suspense } from "react";
import Link from "next/link";
import { loadInstituteAdmin } from "@/lib/institute-admin";
import { Card, Loading, btn } from "@/components/ui";
import { ActionButton, CopyButton } from "@/components/client-bits";
import { InstituteHeader } from "@/components/institute-header";
import { newInstituteCode } from "./actions";

export default function InstitutePage() {
  return (
    <Suspense fallback={<Loading />}>
      <Overview />
    </Suspense>
  );
}

async function Overview() {
  const t = await getT();
  const { institute, details, overview: o } = await loadInstituteAdmin();
  const pending = Number(o.pending ?? 0);
  const tiles: [string, string][] = [
    ["Teachers", String(o.teachers ?? 0)],
    ["Students", String(o.students ?? 0)],
    ["Classes", String(o.classes ?? 0)],
    ["Exams", String(o.exams ?? 0)],
    ["Questions", String(o.questions ?? 0)],
    [t("Exams submitted"), String(o.attempts ?? 0)],
    [t("Average score"), o.avg_percent === null || o.avg_percent === undefined ? "–" : `${o.avg_percent}%`],
  ];
  const codes: [string, string, "student" | "teacher", string][] = [
    [t("Student code"), details.student_code, "student", t("Students enter this on their dashboard to join. They can also join with any class code.")],
    [t("Teacher code"), details.teacher_code, "teacher", t("Teachers enter this under My institutes. You approve each one before they can start.")],
  ];

  return (
    <div className="flex flex-col gap-8">
      <InstituteHeader name={institute.name} logoUrl={institute.logoUrl} pending={pending} subtitle={t("Your teachers, students, classes and exams in one place.")} />

      {details.status === "suspended" ? (
        <div role="alert" className="rounded-2xl bg-wrong/10 p-4 text-sm font-medium text-wrong">
          {t("This institute is suspended by the Examly admin. Nobody can join or create new classes until it is active again.")}</div>
      ) : null}

      {pending > 0 ? (
        <Link href="/institute/people" className="flex items-center justify-between gap-3 rounded-2xl border-[1.5px] border-marker/60 bg-marker/10 p-4 text-sm font-semibold transition hover:bg-marker/20">
          {pending === 1 ? t("1 teacher is waiting for your approval.") : t("{n} teachers are waiting for your approval.", { n: pending })}
          <span className="text-brand">{t("Review →")}</span>
        </Link>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {tiles.map(([k, v]) => (
          <div key={k} className="rounded-2xl border border-line bg-surface p-5">
            <p className="text-xs font-semibold tracking-wide text-muted uppercase">{k}</p>
            <p className="mt-1 font-display text-3xl font-bold">{v}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {codes.map(([label, code, which, hint]) => (
          <Card key={which}>
            <h2 className="font-display text-xl font-bold">{label}</h2>
            <p className="mt-1 text-sm text-muted">{hint}</p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <code className="rounded-xl bg-paper px-4 py-2 font-mono text-2xl font-bold tracking-[0.2em]">{code}</code>
              <CopyButton value={code} />
            </div>
            <div className="mt-4 flex">
              <ActionButton
                action={newInstituteCode}
                fields={{ institute_id: institute.id, which }}
                label={t("Make a new code")}
                pendingLabel="…"
                confirmText={t("Make a new code? The current one stops working (people already in stay in).")}
                className={`${btn.danger} px-0`}
              />
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
