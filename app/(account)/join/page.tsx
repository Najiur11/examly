import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { homeFor } from "@/lib/auth-types";
import { getInstituteContext } from "@/lib/institute";
import { getT } from "@/lib/i18n-server";
import { Badge, Card, Loading, PageHeader, btn } from "@/components/ui";
import { ActionButton } from "@/components/client-bits";
import { CreateInstituteForm, InstituteLogo, JoinInstituteForm } from "@/components/institute";
import { leaveInstitute, switchInstitute } from "@/app/institute/actions";

export default function JoinPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Join />
    </Suspense>
  );
}

// Teachers and students: the institutes they belong to, joining one, and (teachers) creating one
async function Join() {
  const user = await getCurrentUser();
  if (user.role !== "teacher" && user.role !== "student") redirect(homeFor(user.role));
  const teacher = user.role === "teacher";
  const t = await getT();
  const { memberships } = await getInstituteContext();
  const roleName = { admin: "Admin", teacher: "Teacher", student: "Student" } as const;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={t("My institutes")}
        subtitle={
          teacher
            ? t("Your school, college or coaching centre. Join one with its teacher code, or create your own.")
            : t("Ask your school, college or coaching centre for its institute code.")
        }
      />

      {teacher && memberships.every((m) => m.status !== "approved") ? (
        <div role="status" className="rounded-2xl border-[1.5px] border-marker/60 bg-marker/10 p-4 text-sm font-medium">
          {memberships.length === 0
            ? t("To create classes and exams you first need an institute. Join your school with its teacher code, or create a new institute below.")
            : t("Your request is waiting for the institute admin’s approval. You’ll get a notification once you’re in.")}
        </div>
      ) : null}

      <Card>
        <h2 className="mb-4 font-display text-xl font-bold">{t("My institutes")}</h2>
        {memberships.length === 0 ? (
          <p className="text-sm text-muted">{t("You haven’t joined an institute yet.")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {memberships.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span className="flex min-w-0 items-center gap-3">
                  <InstituteLogo name={m.name} url={m.logoUrl} size={44} />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{m.name}</span>
                    <span className="mt-1 flex flex-wrap gap-1.5">
                      <Badge tone={m.role === "admin" ? "blue" : "gray"}>{t(roleName[m.role])}</Badge>
                      {m.status === "pending" ? <Badge tone="amber">{t("Waiting for approval")}</Badge> : null}
                      {m.suspended ? <Badge tone="red">{t("Suspended")}</Badge> : null}
                      {m.isCurrent ? <Badge tone="green">{t("Working here")}</Badge> : null}
                    </span>
                  </span>
                </span>
                <span className="flex flex-wrap items-start gap-2">
                  {m.status === "approved" && !m.suspended && !m.isCurrent ? (
                    <ActionButton action={switchInstitute} fields={{ institute_id: m.id }} label={t("Switch to this")} pendingLabel="…" className={btn.secondary} />
                  ) : null}
                  {m.role !== "admin" ? (
                    <ActionButton
                      action={leaveInstitute}
                      fields={{ institute_id: m.id }}
                      label={t("Leave")}
                      pendingLabel="…"
                      confirmText={t("Leave {x}?", { x: m.name })}
                      className={btn.danger}
                    />
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="font-display text-xl font-bold">{t("Join an institute")}</h2>
          <p className="mt-1 mb-4 text-sm text-muted">
            {teacher
              ? t("Enter the teacher code from your institute’s admin. They approve you before you can start.")
              : t("You can also join by entering a class code from your teacher.")}
          </p>
          <JoinInstituteForm teacher={teacher} />
        </Card>
        {teacher ? (
          <Card>
            <h2 className="font-display text-xl font-bold">{t("Create an institute")}</h2>
            <p className="mt-1 mb-4 text-sm text-muted">
              {t("For your own school or coaching centre. You become its admin, get codes for teachers and students, and can add your logo.")}</p>
            <CreateInstituteForm />
          </Card>
        ) : null}
      </div>
    </div>
  );
}
