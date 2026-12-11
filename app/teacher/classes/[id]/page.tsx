import { getT } from "@/lib/i18n-server";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { nowMs } from "@/lib/time";
import { getAnnouncements, getClass, getClassTopicReport, getExams } from "@/lib/teacher-data";
import { AnnouncementForm } from "@/components/teacher/forms";
import { deleteAnnouncement } from "@/app/teacher/actions";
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
  const t = await getT();
  await requireRole("teacher");
  const { id } = await params;
  const [cls, exams, news, report] = await Promise.all([getClass(id), getExams({ classId: id }), getAnnouncements(id), getClassTopicReport(id)]);
  if (!cls) notFound();
  const now = nowMs();

  return (
    <div className="flex flex-col gap-8">
      <div>
        <Link href="/teacher/classes" className="text-sm font-semibold text-muted hover:text-ink">
          {t("← All classes")}</Link>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">{cls.name}</h1>
            {cls.description ? <p className="mt-2 text-muted">{cls.description}</p> : null}
          </div>
          <ActionButton
            action={deleteClass}
            fields={{ class_id: cls.id }}
            label={t("Delete class")}
            pendingLabel={t("Deleting…")}
            confirmText={t("Delete this class? Its exams and results will be deleted too.")}
            className={btn.danger}
            icon="trash"
          />
        </div>
      </div>

      <div className="relative overflow-hidden rounded-3xl bg-night p-6 text-white sm:p-8">
        <div aria-hidden="true" className="absolute -top-16 -end-16 h-56 w-56 animate-spin-slow rounded-[40%] border-[18px] border-brand/40" />
        <p className="relative text-sm font-semibold text-white/70">{t("Students join with this code")}</p>
        <div className="relative mt-2 flex flex-wrap items-center gap-4">
          <p className="font-mono text-4xl font-bold tracking-[0.25em] text-marker sm:text-5xl">{cls.join_code}</p>
          <CopyButton value={cls.join_code} label={t("Copy code")} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <h2 className="mb-4 font-display text-xl font-bold">
            {t("Students")}{" "}<span className="text-muted">· {cls.students.length}</span>
          </h2>
          {cls.students.length === 0 ? (
            <EmptyState icon="users" title={t("No students yet")} text={t("Share the join code above. Students appear here as soon as they join.")} />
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
                        {t("Joined")}{" "}<LocalTime iso={s.joinedAt} withTime={false} />
                      </p>
                    </div>
                  </div>
                  <ActionButton
                    action={removeStudent}
                    fields={{ class_id: cls.id, student_id: s.id }}
                    label={t("Remove")}
                    pendingLabel={t("Removing…")}
                    confirmText={t("Remove {name} from this class?", { name: s.name })}
                    className={btn.danger}
                  />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="font-display text-xl font-bold">{t("Exams")}</h2>
            <Link href="/teacher/exams" className="inline-flex items-center gap-1 text-sm font-semibold text-brand hover:underline">
              <Icon name="plus" size={16} />
              {t("New exam")}</Link>
          </div>
          {exams.length === 0 ? (
            <EmptyState icon="exams" title={t("No exams in this class")} text={t("Create an exam and choose this class.")} />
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
                    <StatusBadge status={examStatus(e.starts_at, e.ends_at, now)} t={t} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
        <Card>
          <h2 className="mb-1 flex items-center gap-2 font-display text-xl font-bold">
            <Icon name="megaphone" size={20} className="text-brand" />
            {t("Announcements")}</h2>
          <p className="mb-4 text-sm text-muted">{t("Students see these on their dashboard and get a notification (and an email, if set up).")}</p>
          <AnnouncementForm classId={cls.id} />
          {news.length > 0 ? (
            <ul className="mt-5 flex flex-col gap-2">
              {news.map((a) => (
                <li key={a.id} className="flex items-start justify-between gap-3 rounded-2xl bg-paper p-4">
                  <span className="min-w-0">
                    <span className="block font-semibold">{a.title}</span>
                    <span className="block text-xs text-muted">
                      <LocalTime iso={a.createdAt} />
                    </span>
                    {a.body ? <span className="mt-1 block text-sm whitespace-pre-line">{a.body}</span> : null}
                  </span>
                  <ActionButton
                    action={deleteAnnouncement}
                    fields={{ announcement_id: a.id }}
                    label=""
                    pendingLabel=""
                    confirmText={t("Delete this announcement?")}
                    className={`${btn.danger} w-10 shrink-0 px-0`}
                    icon="trash"
                  />
                </li>
              ))}
            </ul>
          ) : null}
        </Card>

        <Card>
          <h2 className="mb-1 font-display text-xl font-bold">{t("Topics to revisit")}</h2>
          <p className="mb-4 text-sm text-muted">{t("From every marked answer in this class’s exams. Weakest topics first.")}</p>
          {report.topics.length === 0 ? (
            <p className="text-sm text-muted">{t("Nothing yet. This fills in as students finish exams (give questions a topic to see it).")}</p>
          ) : (
            <>
              <ul className="flex flex-col gap-2.5">
                {report.topics.map((t) => (
                  <li key={t.topic} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm">
                    <span className="truncate font-semibold" title={t.topic}>
                      {t.topic}
                    </span>
                    <span className="h-2.5 overflow-hidden rounded-full bg-mist" aria-hidden="true">
                      <span className={`block h-full rounded-full ${t.percent < 50 ? "bg-wrong" : t.percent < 70 ? "bg-marker" : "bg-correct"}`} style={{ width: `${t.percent}%` }} />
                    </span>
                    <span className="w-20 text-end tabular-nums">
                      <b>{t.percent}%</b> <span className="text-xs text-muted">· {t.answered}</span>
                    </span>
                  </li>
                ))}
              </ul>
              {report.students.length > 0 ? (
                <>
                  <p className="mt-6 mb-2 text-sm font-semibold">{t("Students who need help")}</p>
                  <ul className="flex flex-col gap-1.5">
                    {report.students.map((s) => (
                      <li key={s.id} className="flex items-center justify-between gap-3 rounded-xl bg-paper px-3 py-2 text-sm">
                        <span className="font-semibold">{s.name}</span>
                        <span className="text-muted">
                          {s.weakTopic} · {s.weakPercent}%
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
