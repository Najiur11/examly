import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { nowMs } from "@/lib/time";
import { finalizeMine, getMyAnnouncements, getMyClasses, getMyExams, type StudentExam } from "@/lib/student-data";
import { getT } from "@/lib/i18n-server";
import { Badge, Card, EmptyState, Loading, PageHeader } from "@/components/ui";
import { LocalTime } from "@/components/client-bits";
import { JoinClassForm } from "@/components/student/join-form";
import { JoinInstituteForm } from "@/components/institute";
import { getInstituteContext } from "@/lib/institute";
import { Icon } from "@/components/icons";

export default function StudentPage() {
  return (
    <Suspense fallback={<Loading />}>
      <StudentHome />
    </Suspense>
  );
}

type Group = "live" | "upcoming" | "done" | "missed";

function groupOf(e: StudentExam, now: number): Group {
  if (e.attempt?.submittedAt) return "done";
  const opens = new Date(e.starts_at).getTime();
  const closes = new Date(e.closesAt).getTime();
  if (now < opens) return "upcoming";
  if (now < closes) return "live";
  if (e.attempt) return "live"; // started but not yet submitted: let them finish/submit
  return "missed";
}

async function StudentHome() {
  const user = await requireRole("student");
  // Submit any attempt whose time ran out while the page was closed
  await finalizeMine();
  const [classes, exams, news, t, ctx] = await Promise.all([getMyClasses(user.id), getMyExams(user.id), getMyAnnouncements(3), getT(), getInstituteContext()]);
  const now = nowMs();

  const groups: Record<Group, StudentExam[]> = { live: [], upcoming: [], done: [], missed: [] };
  for (const e of exams) groups[groupOf(e, now)].push(e);
  groups.done.reverse();

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t("Hi, {name}", { name: user.fullName || "there" })} subtitle={t("Your exams, classes and results in one place.")} />
      {!ctx.current ? (
        <Card>
          <h2 className="font-display text-xl font-bold">{t("Join an institute")}</h2>
          <p className="mt-1 mb-4 text-sm text-muted">
            {t("Ask your school, college or coaching centre for its institute code.")} {t("You can also join by entering a class code from your teacher.")}
          </p>
          <JoinInstituteForm teacher={false} />
        </Card>
      ) : null}
      {news.length > 0 ? (
        <section aria-labelledby="news-heading" className="rounded-3xl border border-line bg-surface p-5 sm:p-6">
          <h2 id="news-heading" className="mb-3 flex items-center gap-2 font-display text-lg font-bold">
            <Icon name="megaphone" size={20} className="text-brand" />
            {t("Announcements")}
          </h2>
          <ul className="flex flex-col gap-2">
            {news.map((a) => (
              <li key={a.id}>
                <Link href={`/student/classes/${a.classId}`} className="block rounded-2xl bg-paper px-4 py-3 transition hover:bg-mist">
                  <span className="text-xs font-semibold text-brand">{a.className}</span>
                  <span className="block font-semibold">{a.title}</span>
                  {a.body ? <span className="line-clamp-2 block text-sm text-muted">{a.body}</span> : null}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {groups.live.length > 0 ? (
        <section className="flex flex-col gap-4">
          <h2 className="flex items-center gap-2 font-display text-xl font-bold">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-correct" />
            {t("Open now")}</h2>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {groups.live.map((e, i) => (
              <Link
                key={e.id}
                href={`/exam/${e.id}`}
                style={{ animationDelay: `${i * 70}ms` }}
                className="group relative animate-fade-up overflow-hidden rounded-3xl bg-night p-6 text-white transition hover:-translate-y-0.5 hover:shadow-[0_24px_50px_rgba(16,20,54,0.25)] sm:p-7"
              >
                <div aria-hidden="true" className="absolute -top-12 -end-12 h-40 w-40 animate-spin-slow rounded-[38%] border-[14px] border-brand/50" />
                <p className="relative text-sm font-semibold text-white/60">{e.className}</p>
                <p className="relative mt-1 font-display text-2xl font-bold">{e.title}</p>
                <p className="relative mt-3 text-sm text-white/70">
                  {e.duration_minutes + e.extraMinutes} {t("min · closes")}{" "}<LocalTime iso={e.closesAt} />
                  {e.mode !== "standard" ? ` · ${e.mode === "practice" ? t("Practice") : t("Adaptive")}` : ""}
                </p>
                <span className="relative mt-5 inline-flex items-center gap-2 rounded-xl bg-marker px-4 py-2.5 text-sm font-bold text-night transition group-hover:gap-3">
                  {e.attempt ? t("Resume exam") : t("Start exam")}
                  <Icon name="arrow" size={16} />
                </span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[1fr_420px]">
        <div className="order-2 flex flex-col gap-6 xl:order-1">
          <Card>
            <h2 className="mb-4 font-display text-xl font-bold">{t("Upcoming")}</h2>
            {groups.upcoming.length === 0 ? (
              <EmptyState icon="clock" title={t("Nothing scheduled")} text={t("When your teacher schedules an exam, it shows up here with its opening time.")} />
            ) : (
              <ul className="flex flex-col divide-y divide-line">
                {groups.upcoming.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{e.title}</p>
                      <p className="text-sm text-muted">
                        {e.className} · {e.duration_minutes} min
                      </p>
                    </div>
                    <Badge tone="blue">
                      {t("Opens")}{" "}<LocalTime iso={e.starts_at} />
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <h2 className="mb-4 font-display text-xl font-bold">{t("Completed")}</h2>
            {groups.done.length === 0 && groups.missed.length === 0 ? (
              <EmptyState icon="chart" title={t("No results yet")} text={t("Exams you finish appear here. Scores show once your teacher publishes them.")} />
            ) : (
              <ul className="flex flex-col divide-y divide-line">
                {groups.done.map((e) => (
                  <li key={e.id}>
                    <Link href={`/exam/${e.id}`} className="flex flex-wrap items-center justify-between gap-3 py-4 transition hover:opacity-80">
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{e.title}</p>
                        <p className="text-sm text-muted">{e.className}</p>
                      </div>
                      {/* the database returns a score only once results are visible */ e.score !== null ? (
                        <span className="text-end font-display text-lg font-bold">
                          {e.score}
                          <span className="text-muted"> / {e.maxScore}</span>
                          {e.pending > 0 ? <span className="block font-sans text-xs font-semibold text-brand">{e.pending} {t("still being marked")}</span> : null}
                        </span>
                      ) : e.results_publish_at ? (
                        <Badge tone="amber">
                          {t("Results")}{" "}<LocalTime iso={e.results_publish_at} />
                        </Badge>
                      ) : (
                        <Badge tone="amber">{t("Awaiting results")}</Badge>
                      )}
                    </Link>
                  </li>
                ))}
                {groups.missed.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{e.title}</p>
                      <p className="text-sm text-muted">{e.className}</p>
                    </div>
                    <Badge tone="red">{t("Missed")}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="order-1 flex flex-col gap-6 xl:sticky xl:top-10 xl:order-2">
          <Card>
            <h2 className="mb-1 font-display text-xl font-bold">{t("Join a class")}</h2>
            <p className="mb-4 text-sm text-muted">{t("Enter the 6-character code your teacher shared.")}</p>
            <JoinClassForm />
          </Card>
          <Card>
            <h2 className="mb-4 font-display text-xl font-bold">
              {t("My classes")} <span className="text-muted">· {classes.length}</span>
            </h2>
            {classes.length === 0 ? (
              <p className="text-sm text-muted">{t("You haven’t joined a class yet.")}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {classes.map((c) => (
                  <li key={c.id}>
                    <Link href={`/student/classes/${c.id}`} className="flex items-center gap-3 rounded-2xl bg-paper p-3 transition hover:bg-mist">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand font-bold text-white">
                      {c.name.charAt(0).toUpperCase()}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{c.name}</span>
                      {c.description ? <span className="block truncate text-xs text-muted">{c.description}</span> : null}
                    </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
