import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { nowMs } from "@/lib/time";
import { getClasses, getExams } from "@/lib/teacher-data";
import { Card, EmptyState, Loading, PageHeader, StatusBadge, btn, examStatus } from "@/components/ui";
import { LocalTime } from "@/components/client-bits";
import { CreateExamForm } from "@/components/teacher/forms";
import { Icon } from "@/components/icons";

export default function ExamsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Exams />
    </Suspense>
  );
}

async function Exams() {
  const user = await requireRole("teacher");
  const [classes, exams] = await Promise.all([getClasses(user.id), getExams()]);
  const now = nowMs();

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Exams" subtitle="Schedule an exam for a class, then add questions from your bank." />

      <Card>
        <h2 className="mb-5 font-display text-xl font-bold">New exam</h2>
        {classes.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-paper p-5">
            <p className="text-muted">You need a class before you can schedule an exam.</p>
            <Link href="/teacher/classes" className={btn.primary}>
              Create a class
              <Icon name="arrow" size={18} />
            </Link>
          </div>
        ) : (
          <CreateExamForm classes={classes.map((c) => ({ id: c.id, name: c.name }))} />
        )}
      </Card>

      <Card>
        <h2 className="mb-5 font-display text-xl font-bold">All exams</h2>
        {exams.length === 0 ? (
          <EmptyState icon="exams" title="No exams yet" text="Your exams will be listed here with their status and submissions." />
        ) : (
          <div className="-mx-5 overflow-x-auto sm:-mx-7">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-semibold tracking-wide text-muted uppercase">
                  <th className="px-5 py-3 sm:px-7">Exam</th>
                  <th className="px-3 py-3">Opens</th>
                  <th className="px-3 py-3">Questions</th>
                  <th className="px-3 py-3">Submissions</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-5 py-3 sm:px-7">
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {exams.map((e) => (
                  <tr key={e.id} className="transition hover:bg-paper">
                    <td className="px-5 py-4 sm:px-7">
                      <Link href={`/teacher/exams/${e.id}`} className="font-semibold hover:text-brand">
                        {e.title}
                      </Link>
                      <p className="text-muted">{e.className}</p>
                    </td>
                    <td className="px-3 py-4 whitespace-nowrap">
                      <LocalTime iso={e.starts_at} />
                    </td>
                    <td className="px-3 py-4">{e.questionCount}</td>
                    <td className="px-3 py-4">{e.attemptCount}</td>
                    <td className="px-3 py-4">
                      <StatusBadge status={examStatus(e.starts_at, e.ends_at, now)} />
                    </td>
                    <td className="px-5 py-4 text-right sm:px-7">
                      <Link href={`/teacher/exams/${e.id}`} aria-label={`Open ${e.title}`} className="inline-flex text-brand">
                        <Icon name="arrow" size={18} />
                      </Link>
                    </td>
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
