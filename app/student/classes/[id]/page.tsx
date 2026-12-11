import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { nowMs } from "@/lib/time";
import { getMyAnnouncements, getMyClasses, getMyExams } from "@/lib/student-data";
import { getT } from "@/lib/i18n-server";
import { Card, EmptyState, Loading, PageHeader, StatusBadge, examStatus } from "@/components/ui";
import { LocalTime } from "@/components/client-bits";
import { Icon } from "@/components/icons";

export default function StudentClassPage({ params }: PageProps<"/student/classes/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <StudentClass params={params} />
    </Suspense>
  );
}

async function StudentClass({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireRole("student");
  const { id } = await params;
  const [classes, exams, news, t] = await Promise.all([getMyClasses(user.id), getMyExams(user.id), getMyAnnouncements(50, id), getT()]);
  const cls = classes.find((c) => c.id === id);
  if (!cls) notFound();
  const now = nowMs();
  const mine = exams.filter((e) => e.classId === cls.id);

  return (
    <div className="flex flex-col gap-8">
      <div>
        <Link href="/student" className="text-sm font-semibold text-muted hover:text-ink">
          ← {t("Dashboard")}
        </Link>
        <div className="mt-3">
          <PageHeader title={cls.name} subtitle={cls.description ?? undefined} />
        </div>
      </div>
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[1fr_420px]">
        <Card>
          <h2 className="mb-4 flex items-center gap-2 font-display text-xl font-bold">
            <Icon name="megaphone" size={20} className="text-brand" />
            {t("Announcements")}
          </h2>
          {news.length === 0 ? (
            <EmptyState icon="megaphone" title={t("No announcements")} text={t("Your teacher’s announcements for this class appear here.")} />
          ) : (
            <ul className="flex flex-col gap-3">
              {news.map((a) => (
                <li key={a.id} className="rounded-2xl bg-paper p-4">
                  <p className="font-semibold">{a.title}</p>
                  <p className="text-xs text-muted">
                    <LocalTime iso={a.createdAt} />
                  </p>
                  {a.body ? <p className="mt-2 text-sm leading-relaxed whitespace-pre-line">{a.body}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <h2 className="mb-4 font-display text-xl font-bold">{t("Exams")}</h2>
          {mine.length === 0 ? (
            <p className="text-sm text-muted">{t("No exams yet.")}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {mine.map((e) => (
                <li key={e.id}>
                  <Link href={`/exam/${e.id}`} className="flex items-center justify-between gap-3 rounded-2xl bg-paper px-4 py-3 text-sm transition hover:bg-mist">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{e.title}</span>
                      <span className="block text-xs text-muted">
                        <LocalTime iso={e.starts_at} />
                      </span>
                    </span>
                    <StatusBadge status={examStatus(e.starts_at, e.closesAt, now)} t={t} />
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
