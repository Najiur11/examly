import { getT } from "@/lib/i18n-server";
import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { getClasses } from "@/lib/teacher-data";
import { Card, EmptyState, Loading, PageHeader } from "@/components/ui";
import { CopyButton } from "@/components/client-bits";
import { CreateClassForm } from "@/components/teacher/forms";
import { Icon } from "@/components/icons";

export default function ClassesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Classes />
    </Suspense>
  );
}

async function Classes() {
  const t = await getT();
  const user = await requireRole("teacher");
  const classes = await getClasses(user.id);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t("Classes")} subtitle={t("Create a class, then share its code so students can join.")} />
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[1fr_380px]">
        <div className="order-2 xl:order-1">
          {classes.length === 0 ? (
            <Card>
              <EmptyState icon="classes" title={t("No classes yet")} text={t("Create your first class with the form. You’ll get a 6-character join code.")} />
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {classes.map((c, i) => (
                <article
                  key={c.id}
                  style={{ animationDelay: `${i * 60}ms` }}
                  className="animate-fade-up flex flex-col gap-5 rounded-3xl border border-line bg-surface p-6 transition hover:border-brand/40 hover:shadow-[0_16px_40px_rgba(16,20,54,0.08)]"
                >
                  <div className="min-w-0">
                    <Link href={`/teacher/classes/${c.id}`} className="font-display text-xl font-bold hover:text-brand">
                      {c.name}
                    </Link>
                    {c.description ? <p className="mt-1 truncate text-sm text-muted">{c.description}</p> : null}
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-2xl bg-paper p-3">
                    <div>
                      <p className="text-xs font-semibold text-muted">{t("Join code")}</p>
                      <p className="font-mono text-xl font-bold tracking-[0.2em]">{c.join_code}</p>
                    </div>
                    <CopyButton value={c.join_code} />
                  </div>
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="inline-flex items-center gap-1.5 font-medium text-muted">
                      <Icon name="users" size={16} />
                      {t("{n} students", { n: c.studentCount })}
                    </span>
                    <Link href={`/teacher/classes/${c.id}`} className="inline-flex items-center gap-1 font-semibold text-brand hover:underline">
                      {t("Open")}<Icon name="arrow" size={16} />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
        <Card className="order-1 xl:sticky xl:top-10 xl:order-2">
          <h2 className="mb-4 font-display text-xl font-bold">{t("New class")}</h2>
          <CreateClassForm />
        </Card>
      </div>
    </div>
  );
}
