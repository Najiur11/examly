import { getT } from "@/lib/i18n-server";
import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { nowMs } from "@/lib/time";
import { getExams, getOverviewCounts } from "@/lib/teacher-data";
import { Card, EmptyState, Loading, PageHeader, StatusBadge, btn, examStatus } from "@/components/ui";
import { Icon, type IconName } from "@/components/icons";
import { LocalTime } from "@/components/client-bits";

export default function TeacherOverviewPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Overview />
    </Suspense>
  );
}

async function Overview() {
  const t = await getT();
  const user = await requireRole("teacher");
  const [counts, upcoming] = await Promise.all([
    getOverviewCounts(user.id),
    getExams({ upcomingOnly: true, limit: 5 }),
  ]);
  const now = nowMs();

  const stats: { label: string; value: number; icon: IconName; href: string }[] = [
    { label: t("Classes"), value: counts.classes, icon: "classes", href: "/teacher/classes" },
    { label: t("Students"), value: counts.students, icon: "users", href: "/teacher/classes" },
    { label: t("Questions"), value: counts.questions, icon: "questions", href: "/teacher/questions" },
    { label: t("Exams"), value: counts.exams, icon: "exams", href: "/teacher/exams" },
  ];

  const steps = [
    { done: counts.classes > 0, title: t("Create a class"), text: t("Get a join code to share with students."), href: "/teacher/classes" },
    { done: counts.questions > 0, title: t("Add questions"), text: t("Build your reusable question bank."), href: "/teacher/questions" },
    { done: counts.exams > 0, title: t("Schedule an exam"), text: t("Pick questions, set the time window."), href: "/teacher/exams" },
  ];
  const allDone = steps.every((s) => s.done);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={user.fullName ? t("Welcome, {name}", { name: user.fullName }) : t("Welcome")}
        subtitle={t("Here’s what’s happening across your classes.")}
        action={
          <Link href="/teacher/exams" className={btn.primary}>
            <Icon name="plus" size={18} />
            {t("New exam")}</Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {stats.map((s, i) => (
          <Link
            key={s.label}
            href={s.href}
            style={{ animationDelay: `${i * 70}ms` }}
            className="group animate-fade-up rounded-3xl border border-line bg-surface p-5 transition hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-[0_16px_40px_rgba(16,20,54,0.08)] sm:p-6"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-mist text-brand transition group-hover:bg-brand group-hover:text-white">
              <Icon name={s.icon} size={20} />
            </span>
            <p className="mt-4 font-display text-3xl font-bold sm:text-4xl">{s.value}</p>
            <p className="text-sm font-medium text-muted">{s.label}</p>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Card>
          <div className="mb-5 flex items-center justify-between gap-3">
            <h2 className="font-display text-xl font-bold">{t("Upcoming & live exams")}</h2>
            <Link href="/teacher/exams" className="text-sm font-semibold text-brand hover:underline">
              {t("View all")}</Link>
          </div>
          {upcoming.length === 0 ? (
            <EmptyState icon="exams" title={t("Nothing scheduled")} text={t("Exams you schedule will show up here with their status.")} />
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {upcoming.map((e) => (
                <li key={e.id}>
                  <Link href={`/teacher/exams/${e.id}`} className="flex flex-wrap items-center justify-between gap-3 py-4 transition hover:opacity-80">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{e.title}</p>
                      <p className="text-sm text-muted">
                        {e.className} · <LocalTime iso={e.starts_at} />
                      </p>
                    </div>
                    <StatusBadge status={examStatus(e.starts_at, e.ends_at, now)} t={t} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className={allDone ? "border-ink bg-night! text-white" : ""}>
          <h2 className="font-display text-xl font-bold">{allDone ? t("You’re all set") : t("Get started")}</h2>
          <p className={`mt-1 text-sm ${allDone ? "text-white/70" : "text-muted"}`}>
            {allDone ? t("Your first exam is in place. Students can join with your class code.") : t("Three steps to your first exam.")}
          </p>
          <ol className="mt-5 flex flex-col gap-3">
            {steps.map((s, i) => (
              <li key={s.title}>
                <Link
                  href={s.href}
                  className={`flex items-center gap-3 rounded-2xl p-3 transition ${allDone ? "hover:bg-white/10" : "hover:bg-mist"}`}
                >
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                      s.done ? "bg-correct text-white" : allDone ? "bg-white/15" : "bg-mist text-brand"
                    }`}
                  >
                    {s.done ? <Icon name="check" size={16} /> : i + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-semibold">{s.title}</span>
                    <span className={`block text-sm ${allDone ? "text-white/70" : "text-muted"}`}>{s.text}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </div>
  );
}
