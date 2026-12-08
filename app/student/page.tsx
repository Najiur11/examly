import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { nowMs } from "@/lib/time";
import { getMyClasses, getMyExams, type StudentExam } from "@/lib/student-data";
import { Badge, Card, EmptyState, Loading, PageHeader } from "@/components/ui";
import { LocalTime } from "@/components/client-bits";
import { JoinClassForm } from "@/components/student/join-form";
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
  const closes = new Date(e.ends_at).getTime();
  if (now < opens) return "upcoming";
  if (now < closes) return "live";
  if (e.attempt) return "live"; // started but not yet submitted: let them finish/submit
  return "missed";
}

async function StudentHome() {
  const user = await requireRole("student");
  const [classes, exams] = await Promise.all([getMyClasses(user.id), getMyExams(user.id)]);
  const now = nowMs();

  const groups: Record<Group, StudentExam[]> = { live: [], upcoming: [], done: [], missed: [] };
  for (const e of exams) groups[groupOf(e, now)].push(e);
  groups.done.reverse();

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={`Hi, ${user.fullName || "there"}`} subtitle="Your exams, classes and results in one place." />

      {groups.live.length > 0 ? (
        <section className="flex flex-col gap-4">
          <h2 className="flex items-center gap-2 font-display text-xl font-bold">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-correct" />
            Open now
          </h2>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {groups.live.map((e, i) => (
              <Link
                key={e.id}
                href={`/exam/${e.id}`}
                style={{ animationDelay: `${i * 70}ms` }}
                className="group relative animate-fade-up overflow-hidden rounded-3xl bg-ink p-6 text-white transition hover:-translate-y-0.5 hover:shadow-[0_24px_50px_rgba(16,20,54,0.25)] sm:p-7"
              >
                <div aria-hidden="true" className="absolute -top-12 -right-12 h-40 w-40 animate-spin-slow rounded-[38%] border-[14px] border-brand/50" />
                <p className="relative text-sm font-semibold text-white/60">{e.className}</p>
                <p className="relative mt-1 font-display text-2xl font-bold">{e.title}</p>
                <p className="relative mt-3 text-sm text-white/70">
                  {e.duration_minutes} min · closes <LocalTime iso={e.ends_at} />
                </p>
                <span className="relative mt-5 inline-flex items-center gap-2 rounded-xl bg-marker px-4 py-2.5 text-sm font-bold text-ink transition group-hover:gap-3">
                  {e.attempt ? "Resume exam" : "Start exam"}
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
            <h2 className="mb-4 font-display text-xl font-bold">Upcoming</h2>
            {groups.upcoming.length === 0 ? (
              <EmptyState icon="clock" title="Nothing scheduled" text="When your teacher schedules an exam, it shows up here with its opening time." />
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
                      Opens <LocalTime iso={e.starts_at} />
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <h2 className="mb-4 font-display text-xl font-bold">Completed</h2>
            {groups.done.length === 0 && groups.missed.length === 0 ? (
              <EmptyState icon="chart" title="No results yet" text="Exams you finish appear here. Scores show once your teacher publishes them." />
            ) : (
              <ul className="flex flex-col divide-y divide-line">
                {groups.done.map((e) => (
                  <li key={e.id}>
                    <Link href={`/exam/${e.id}`} className="flex flex-wrap items-center justify-between gap-3 py-4 transition hover:opacity-80">
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{e.title}</p>
                        <p className="text-sm text-muted">{e.className}</p>
                      </div>
                      {e.results_published && e.score !== null ? (
                        <span className="font-display text-lg font-bold">
                          {e.score}
                          <span className="text-muted"> / {e.maxScore}</span>
                        </span>
                      ) : (
                        <Badge tone="amber">Awaiting results</Badge>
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
                    <Badge tone="red">Missed</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="order-1 flex flex-col gap-6 xl:sticky xl:top-10 xl:order-2">
          <Card>
            <h2 className="mb-1 font-display text-xl font-bold">Join a class</h2>
            <p className="mb-4 text-sm text-muted">Enter the 6-character code your teacher shared.</p>
            <JoinClassForm />
          </Card>
          <Card>
            <h2 className="mb-4 font-display text-xl font-bold">
              My classes <span className="text-muted">· {classes.length}</span>
            </h2>
            {classes.length === 0 ? (
              <p className="text-sm text-muted">You haven’t joined a class yet.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {classes.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 rounded-2xl bg-paper p-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand font-bold text-white">
                      {c.name.charAt(0).toUpperCase()}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{c.name}</span>
                      {c.description ? <span className="block truncate text-xs text-muted">{c.description}</span> : null}
                    </span>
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
