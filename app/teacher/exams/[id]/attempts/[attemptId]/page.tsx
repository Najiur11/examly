import { getT } from "@/lib/i18n-server";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { nowMs } from "@/lib/time";
import { finalizeExpired, getAttemptDetail, getExam } from "@/lib/teacher-data";
import { aiAvailable } from "@/lib/ai";
import { fairPlay } from "@/lib/results";
import { Badge, Card, EmptyState, Loading } from "@/components/ui";
import { LocalTime } from "@/components/client-bits";
import { ExtendForm, FeedbackForm, GradeForm, NewAttemptForm, ReviewReplyForm } from "@/components/teacher/forms";
import { ReviewList, outcomeCounts } from "@/components/exam/review-list";
import { Icon } from "@/components/icons";
import { ActionButton } from "@/components/client-bits";
import { CodeMarkPanel } from "@/components/teacher/code-mark";
import { unlockDevice } from "@/app/teacher/actions";
import { btn } from "@/components/ui";

export default function AttemptPage({ params }: PageProps<"/teacher/exams/[id]/attempts/[attemptId]">) {
  return (
    <Suspense fallback={<Loading />}>
      <AttemptDetail params={params} />
    </Suspense>
  );
}

const eventLabel: Record<string, string> = {
  tab_hidden: "Left the exam tab",
  fullscreen_exit: "Left full screen",
  copy_blocked: "Tried to copy",
  paste_blocked: "Tried to paste",
  camera_off: "Camera off or blocked",
  ip_change: "Network (IP) changed",
  other_device: "Tried to open on another device",
};

async function AttemptDetail({ params }: { params: Promise<{ id: string; attemptId: string }> }) {
  const t = await getT();
  await requireRole("teacher");
  const { id, attemptId } = await params;
  await finalizeExpired(id);
  const [exam, attempt, ai] = await Promise.all([getExam(id), getAttemptDetail(id, attemptId), aiAvailable()]);
  if (!exam || !attempt) notFound();

  const now = nowMs();
  const counts = outcomeCounts(attempt.review);
  const fair = fairPlay({
    tabLeaves: attempt.events.filter((e) => e.kind === "tab_hidden").length,
    fullscreenExits: attempt.events.filter((e) => e.kind === "fullscreen_exit").length,
    startedAt: attempt.startedAt,
    submittedAt: attempt.submittedAt,
    durationMinutes: exam.exam.duration_minutes,
    score: attempt.score,
    maxScore: attempt.maxScore,
  });
  const usedMin = attempt.submittedAt
    ? Math.max(1, Math.round((new Date(attempt.submittedAt).getTime() - new Date(attempt.startedAt).getTime()) / 60_000))
    : null;
  const override = exam.overrides.find((o) => o.studentId === attempt.studentId);
  const closesForStudent = Math.max(new Date(exam.exam.ends_at).getTime(), override?.closesAt ? new Date(override.closesAt).getTime() : 0);
  const writing = !attempt.submittedAt && !attempt.archivedAt;
  const openRequests = attempt.requests.filter((r) => r.status === "open");

  return (
    <div className="flex flex-col gap-8">
      <div>
        <Link href={`/teacher/exams/${id}`} className="text-sm font-semibold text-muted hover:text-ink">
          ← {exam.exam.title}
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">{attempt.studentName}</h1>
          {attempt.archivedAt ? (
            <Badge tone="gray">{t("Earlier attempt")}</Badge>
          ) : attempt.submittedAt ? (
            <Badge tone="green">{t("Submitted")}</Badge>
          ) : (
            <Badge tone="amber">{t("Writing now")}</Badge>
          )}
          {attempt.pending > 0 ? <Badge tone="blue">{attempt.pending} {t("to mark")}</Badge> : null}
          {openRequests.length > 0 ? <Badge tone="red">{openRequests.length} {t("review request")}{openRequests.length > 1 ? "s" : ""}</Badge> : null}
          {fair.flagged ? <Badge tone="red">{t("Worth a closer look")}</Badge> : null}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[
          { label: t("Score"), value: attempt.score === null ? "–" : `${attempt.score} / ${attempt.maxScore}${attempt.pending ? t(" so far") : ""}` },
          {
            label: t("Right · part · wrong · skipped"),
            value: `${counts.correct} · ${counts.partial} · ${counts.wrong} · ${counts.skipped}`,
          },
          { label: t("Started"), value: <LocalTime iso={attempt.startedAt} /> },
          {
            label: writing ? t("Time left until") : t("Time used"),
            value: writing ? <LocalTime iso={attempt.deadline} /> : usedMin === null ? "–" : `${usedMin} of ${exam.exam.duration_minutes} min`,
          },
        ].map((s) => (
          <div key={s.label} className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
            <p className="text-xs font-semibold tracking-wide text-muted uppercase">{s.label}</p>
            <p className="mt-1 font-semibold">{s.value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[1fr_400px]">
        <section className="order-2 flex flex-col gap-4 xl:order-1" aria-labelledby="answers-heading">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="answers-heading" className="font-display text-2xl font-bold">
              {t("Answers")}</h2>
            {attempt.submittedAt ? (
              <p className="text-sm text-muted">{t("You can change any mark. Written and file answers need your mark.")}</p>
            ) : null}
          </div>
          {attempt.review.length === 0 ? (
            <Card>
              <EmptyState icon="questions" title={t("No questions")} text={t("This attempt has no questions.")} />
            </Card>
          ) : (
            <ReviewList
              review={attempt.review}
              who="student"
              fileLinks={attempt.fileLinks}
              extra={(item) => {
                const reqs = attempt.requests.filter((r) => r.questionId === item.questionId);
                return (
                  <>
                    {reqs.map((r) => (
                      <div key={r.id} className="rounded-xl border-[1.5px] border-wrong/30 bg-wrong/5 p-3 text-sm">
                        <p className="font-semibold text-wrong">
                          {t("Review request ·")}{" "}
                          {r.status === "open" ? t("waiting for you") : r.status === "accepted" ? "accepted" : "declined"}
                        </p>
                        <p className="mt-1">“{r.message}”</p>
                        {r.reply ? <p className="mt-1 text-muted">{t("Your reply:")}{" "}{r.reply}</p> : null}
                        {r.status === "open" ? (
                          <div className="mt-2">
                            <ReviewReplyForm requestId={r.id} />
                          </div>
                        ) : null}
                      </div>
                    ))}
                    {attempt.submittedAt && item.type === "coding" && item.response?.code ? (
                      <CodeMarkPanel
                        attemptId={attempt.id}
                        questionId={item.questionId}
                        language={item.data.language ?? "javascript"}
                        code={item.response.code}
                        tests={item.answer?.tests ?? []}
                        marks={item.marks}
                      />
                    ) : null}
                    {attempt.submittedAt ? (
                      <GradeForm
                        key={`${item.questionId}-${item.points}-${item.gradeComment}`}
                        attemptId={attempt.id}
                        questionId={item.questionId}
                        marks={item.marks}
                        rubric={item.rubric}
                        points={item.points}
                        comment={item.gradeComment}
                        rubricScores={item.rubricScores}
                        manual={item.graded}
                        aiEnabled={ai && ["essay", "creative", "short_answer"].includes(item.type)}
                      />
                    ) : null}
                  </>
                );
              }}
            />
          )}
        </section>

        <div className="order-1 flex flex-col gap-6 xl:sticky xl:top-10 xl:order-2">
          {attempt.requests.some((r) => r.questionId === null) ? (
            <Card>
              <h2 className="mb-3 font-display text-xl font-bold">{t("Review requests")}</h2>
              <ul className="flex flex-col gap-3">
                {attempt.requests
                  .filter((r) => r.questionId === null)
                  .map((r) => (
                    <li key={r.id} className="rounded-xl bg-paper p-3 text-sm">
                      <p>“{r.message}”</p>
                      <p className="mt-1 text-xs text-muted">{r.status === "open" ? t("Waiting for you") : r.status === "accepted" ? t("Accepted") : t("Declined")}</p>
                      {r.status === "open" ? (
                        <div className="mt-2">
                          <ReviewReplyForm requestId={r.id} />
                        </div>
                      ) : null}
                    </li>
                  ))}
              </ul>
            </Card>
          ) : null}

          {exam.exam.lock_device && writing && attempt.deviceLocked ? (
            <Card>
              <h2 className="mb-1 font-display text-xl font-bold">{t("Device lock")}</h2>
              <p className="mb-4 text-sm text-muted">
                {t("This exam can only be answered on the device it was started on")}{attempt.ip ? ` (${t("last network {x}", { x: attempt.ip })})` : ""}{t(". Unlock it if the student needs to switch devices.")}</p>
              <ActionButton
                action={unlockDevice}
                fields={{ attempt_id: attempt.id }}
                label={t("Unlock device")}
                pendingLabel={t("Unlocking…")}
                confirmText={t("Let this student continue on a different device?")}
                className={btn.secondary}
              />
            </Card>
          ) : null}

          {attempt.snapshots.length > 0 ? (
            <Card>
              <h2 className="mb-1 font-display text-xl font-bold">{t("Webcam snapshots ·")}{" "}{attempt.snapshots.length}</h2>
              <p className="mb-4 text-sm text-muted">{t("Taken about once a minute while the student was writing.")}</p>
              <ul className="grid grid-cols-3 gap-2">
                {attempt.snapshots.map((s) => (
                  <li key={s.url}>
                    <a href={s.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-line">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={s.url} alt={t("Snapshot at {x}", { x: new Date(s.at).toLocaleTimeString() })} loading="lazy" className="aspect-[4/3] w-full object-cover" />
                    </a>
                    <span className="mt-0.5 block text-center text-[10px] text-muted">
                      <LocalTime iso={s.at} />
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          {writing ? (
            <Card>
              <h2 className="mb-1 flex items-center gap-2 font-display text-xl font-bold">
                <Icon name="clock" size={20} className="text-brand" />
                {t("Extra time")}</h2>
              <p className="mb-4 text-sm text-muted">{t("Give this student more minutes right now.")}</p>
              <ExtendForm attemptId={attempt.id} />
            </Card>
          ) : null}

          {attempt.submittedAt && !attempt.archivedAt ? (
            <Card>
              <h2 className="mb-1 font-display text-xl font-bold">{t("Another attempt")}</h2>
              <p className="mb-4 text-sm text-muted">
                {t("Let this student take the exam again. This attempt is kept in their history and the new one counts.")}</p>
              <NewAttemptForm attemptId={attempt.id} needsTime={now >= closesForStudent} />
            </Card>
          ) : null}

          <Card>
            <h2 className="mb-1 font-display text-xl font-bold">{t("Comment")}</h2>
            <p className="mb-4 text-sm text-muted">{t("A note on the whole attempt. Visible to the student once results are published.")}</p>
            <FeedbackForm attemptId={attempt.id} comment={attempt.comment} />
          </Card>

          <Card>
            <h2 className="mb-1 flex items-center gap-2 font-display text-xl font-bold">
              <Icon name="shield" size={20} className="text-brand" />
              {t("Fair-play log")}</h2>
            {fair.reasons.length > 0 ? (
              <p className="mb-4 text-sm text-muted">{fair.reasons.join(" · ")}</p>
            ) : (
              <p className="mb-4 text-sm text-muted">{t("Nothing unusual recorded.")}</p>
            )}
            {attempt.events.length > 0 ? (
              <ol className="flex flex-col gap-2">
                {attempt.events.map((e, i) => (
                  <li key={`${e.at}-${i}`} className="flex items-center justify-between gap-3 rounded-xl bg-paper px-3 py-2 text-sm">
                    <span className="font-medium">
                      {eventLabel[e.kind] ?? e.kind}
                      {e.detail ? <span className="block text-xs font-normal text-muted">{e.detail}</span> : null}
                    </span>
                    <span className="text-xs text-muted">
                      <LocalTime iso={e.at} />
                    </span>
                  </li>
                ))}
              </ol>
            ) : null}
          </Card>

          {attempt.attemptsOfStudent.length > 1 ? (
            <Card>
              <h2 className="mb-3 font-display text-xl font-bold">{t("All attempts")}</h2>
              <ol className="flex flex-col gap-2">
                {attempt.attemptsOfStudent.map((o, i) => (
                  <li key={o.id}>
                    <Link
                      href={`/teacher/exams/${id}/attempts/${o.id}`}
                      aria-current={o.id === attempt.id ? "page" : undefined}
                      className={`flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm transition ${
                        o.id === attempt.id ? "bg-brand/10 font-semibold" : "bg-paper hover:bg-mist"
                      }`}
                    >
                      <span>
                        {t("Attempt")}{" "}{i + 1} {o.archived ? "" : t("· current")}
                      </span>
                      <span className="tabular-nums">{o.score === null ? "–" : `${o.score} / ${o.maxScore}`}</span>
                    </Link>
                  </li>
                ))}
              </ol>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
