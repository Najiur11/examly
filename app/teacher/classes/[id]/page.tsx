import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { nowMs } from "@/lib/time";
import { getClass, getExams } from "@/lib/teacher-data";
import { Card, EmptyState, Loading, StatusBadge, btn, examStatus } from "@/components/ui";
import { ActionButton, CopyButton, LocalTime } from "@/components/client-bits";
import { Icon } from "@/components/icons";
import { deleteClass, removeStudent } from "@/app/teacher/actions";

export default function ClassDetailPage({ params }: PageProps<"/teacher/classes/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <ClassDetail params={params} />
    </Suspense>
  );
}

async function ClassDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("teacher");
  const { id } = await params;
  const [cls, exams] = await Promise.all([getClass(id), getExams({ classId: id })]);
  if (!cls) notFound();
  const now = nowMs();

  return (
    <div className="flex flex-col gap-8">
      <div>
        <Link href="/teacher/classes" className="text-sm font-semibold text-muted hover:text-ink">
          ← All classes
        </Link>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">{cls.name}</h1>
            {cls.description ? <p className="mt-2 text-muted">{cls.description}</p> : null}
          </div>
          <ActionButton
            action={deleteClass}
            fields={{ class_id: cls.id }}
            label="Delete class"
            pendingLabel="Deleting…"
            confirmText="Delete this class? Its exams and results will be deleted too."
            className={btn.danger}
            icon="trash"
          />
        </div>
      </div>

      <div className="relative overflow-hidden rounded-3xl bg-ink p-6 text-white sm:p-8">
        <div aria-hidden="true" className="absolute -top-16 -right-16 h-56 w-56 animate-spin-slow rounded-[40%] border-[18px] border-brand/40" />
        <p className="relative text-sm font-semibold text-white/70">Students join with this code</p>
        <div className="relative mt-2 flex flex-wrap items-center gap-4">
          <p className="font-mono text-4xl font-bold tracking-[0.25em] text-marker sm:text-5xl">{cls.join_code}</p>
          <CopyButton value={cls.join_code} label="Copy code" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <h2 className="mb-4 font-display text-xl font-bold">
            Students <span className="text-muted">· {cls.students.length}</span>
          </h2>
          {cls.students.length === 0 ? (
            <EmptyState icon="users" title="No students yet" text="Share the join code above. Students appear here as soon as they join." />
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {cls.students.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-mist font-bold text-brand">
                      {s.name.charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{s.name}</p>
                      <p className="text-xs text-muted">
                        Joined <LocalTime iso={s.joinedAt} withTime={false} />
                      </p>
                    </div>
                  </div>
                  <ActionButton
                    action={removeStudent}
                    fields={{ class_id: cls.id, student_id: s.id }}
                    label="Remove"
                    pendingLabel="Removing…"
                    confirmText={`Remove ${s.name} from this class?`}
                    className={btn.danger}
                  />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="font-display text-xl font-bold">Exams</h2>
            <Link href="/teacher/exams" className="inline-flex items-center gap-1 text-sm font-semibold text-brand hover:underline">
              <Icon name="plus" size={16} />
              New exam
            </Link>
          </div>
          {exams.length === 0 ? (
            <EmptyState icon="exams" title="No exams in this class" text="Create an exam and choose this class." />
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {exams.map((e) => (
                <li key={e.id}>
                  <Link href={`/teacher/exams/${e.id}`} className="flex flex-wrap items-center justify-between gap-3 py-3 hover:opacity-80">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{e.title}</p>
                      <p className="text-sm text-muted">
                        <LocalTime iso={e.starts_at} />
                      </p>
                    </div>
                    <StatusBadge status={examStatus(e.starts_at, e.ends_at, now)} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
