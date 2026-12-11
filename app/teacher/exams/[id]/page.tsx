import { plural } from "@/lib/i18n";
import { getT } from "@/lib/i18n-server";
import type { T } from "@/lib/i18n";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { nowMs } from "@/lib/time";
import { finalizeExpired, getClasses, getExam, getQuestions } from "@/lib/teacher-data";
import { examModeLabel, fairPlay, questionTypeLabel, resultsVisible } from "@/lib/results";
import { itemAnalysis } from "@/lib/analysis";
import { MathText } from "@/components/math-text";
import { Badge, Card, EmptyState, Loading, StatusBadge, btn, examStatus } from "@/components/ui";
import { ActionButton, LocalTime } from "@/components/client-bits";
import { AddQuestionsForm, DuplicateExamForm, OverrideForm, ResultsScheduleForm } from "@/components/teacher/forms";
import { ScoreChart } from "@/components/teacher/score-chart";
import { Icon } from "@/components/icons";
import { deleteExam, deleteOverride, endExamNow, removeExamQuestion, setResultsPublished, setResultsSchedule } from "@/app/teacher/actions";
import { BulkCodeMark } from "@/components/teacher/code-mark";
import { ExportResults } from "@/components/teacher/export-results";

// Plain-language line for one audit log entry
function auditText(t: T, action: string, d: Record<string, unknown> | null) {
  const n = (v: unknown) => (v === null || v === undefined ? "–" : String(v));
  switch (action) {
    case "mark_set":
      return t("Mark set to {n}", { n: n(d?.new_points) });
    case "mark_changed":
      return t("Mark changed {a} → {b}", { a: n(d?.old_points), b: n(d?.new_points) });
    case "mark_removed":
      return t("Teacher’s mark removed (was {n})", { n: n(d?.old_points) });
    case "extra_time":
      return t("Extra time: +{n} min", { n: n(d?.minutes) });
    case "new_attempt_allowed":
      return t("New attempt allowed");
    case "device_unlocked":
      return t("Device unlocked");
    case "override_set":
      return t("Extra time / late access set") + (d?.extra_minutes ? ` (+${n(d.extra_minutes)} ${t("min")})` : "");
    case "override_removed":
      return t("Extra time / late access removed");
    case "exam_ended":
      return t("Exam ended early") + (d?.submitted_for ? ", " + t("{n} submitted automatically", { n: n(d.submitted_for) }) : "");
    case "exam_changed":
      if (d && "results_published" in d) return d.results_published ? t("Results published") : t("Results hidden");
      if (d && "results_publish_at" in d) return d.results_publish_at ? t("Automatic publish time set") : t("Automatic publish time removed");
      if (d && "ends_at" in d) return t("Closing time changed");
      return t("Exam settings changed");
    default:
      return action.replace(/_/g, " ");
  }
}

export default function ExamDetailPage({ params }: PageProps<"/teacher/exams/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <ExamDetail params={params} />
    </Suspense>
  );
}

async function ExamDetail({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  const user = await requireRole("teacher");
  const { id } = await params;
  // Submit and grade anyone whose time ran out, so the numbers below are complete
  await finalizeExpired(id);
  const [data, bank, classes] = await Promise.all([getExam(id), getQuestions(user.id), getClasses(user.id)]);
  if (!data) notFound();
  const { exam, questions, attempts, history, notStarted, students, overrides, requests } = data;

  const now = nowMs();
  const status = examStatus(exam.starts_at, exam.ends_at, now);
  // Still open for someone? (extra time, late access)
  const effectiveEnd = Math.max(
    new Date(exam.ends_at).getTime(),
    ...overrides.map((o) => (o.closesAt ? new Date(o.closesAt).getTime() : 0)),
    ...attempts.filter((a) => !a.submittedAt).map((a) => new Date(a.deadline).getTime())
  );
  // Everyone in the class has submitted: results can be published before the closing time
  const allDone = students.length > 0 && notStarted.length === 0 && attempts.every((a) => a.submittedAt);
  const closed = now >= effectiveEnd;
  const live = status === "Live" || (status === "Ended" && !closed);
  const hasCoding = questions.some((q) => q.type === "coding");
  const visible = resultsVisible(exam, now, effectiveEnd, allDone);
  const locked = attempts.length > 0;
  const inExam = new Set(questions.map((q) => q.id));
  const available = bank
    .filter((q) => !inExam.has(q.id))
    .map((q) => ({ id: q.id, body: q.body, topic: q.topic, type: q.type }));
  const totalMarks = questions.reduce((s, q) => s + q.marks, 0);

  const rows = attempts.map((a) => ({
    ...a,
    fair: fairPlay({ ...a, durationMinutes: exam.duration_minutes }),
  }));
  const graded = rows.filter((a) => a.submittedAt && a.score !== null);
  const scores = graded.map((a) => a.score ?? 0);
  const avg = scores.length ? scores.reduce((s, x) => s + x, 0) / scores.length : null;
  const best = scores.length ? Math.max(...scores) : null;
  const worst = scores.length ? Math.min(...scores) : null;
  const percents = graded.map((a) => (a.maxScore ? Math.max(0, ((a.score ?? 0) / a.maxScore) * 100) : 0));
  const flagged = rows.filter((a) => a.fair.flagged);
  const toMark = rows.filter((a) => a.submittedAt && a.pending > 0);
  const openRequests = requests.filter((r) => r.status === "open");
  const items = itemAnalysis(questions, attempts);
  const practice = exam.mode === "practice";

  const resultsNote = practice
    ? t("Practice exam: each student sees their result as soon as they submit.")
    : visible
    ? t("Students can see their scores, answers and your comments.")
    : !closed
      ? exam.results_publish_at
        ? t("Scheduled. Results publish automatically at the time below, once every student has finished.")
        : allDone
          ? t("Everyone has submitted, so you can publish now.")
          : status === "Ended"
          ? t("Some students still have extra time or late access. Results can be published once they finish.")
          : t("Results can be published once the exam closes. You can schedule it now.")
      : exam.results_publish_at
        ? t("Scheduled. Results publish automatically at the time below.")
        : t("Scores are hidden from students until you publish.");

  return (
    <div className="flex flex-col gap-8">
      <div>
        <Link href="/teacher/exams" className="text-sm font-semibold text-muted hover:text-ink">
          {t("← All exams")}</Link>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">{exam.title}</h1>
              <StatusBadge status={status} t={t} />
            </div>
            <p className="mt-2 text-muted">
              <Link href={`/teacher/classes/${exam.class_id}`} className="font-semibold hover:text-brand">
                {exam.className}
              </Link>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
          <Link href={`/teacher/exams/${exam.id}/paper`} className={btn.primary}>
            <Icon name="exams" size={18} />
            {locked ? t("View question paper") : t("Write / arrange question paper")}
          </Link>
          {live ? (
            <ActionButton
              action={endExamNow}
              fields={{ exam_id: exam.id }}
              label={t("End exam now")}
              pendingLabel={t("Ending…")}
              confirmText={t("End the exam for everyone now? Students still writing are submitted with what they have saved.")}
              className={btn.secondary}
              icon="check"
            />
          ) : null}
          <ActionButton
            action={deleteExam}
            fields={{ exam_id: exam.id }}
            label={t("Delete exam")}
            pendingLabel={t("Deleting…")}
            confirmText={t("Delete this exam and all its submissions?")}
            className={btn.danger}
            icon="trash"
          />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[
          { label: t("Opens"), value: <LocalTime iso={exam.starts_at} /> },
          { label: t("Closes"), value: <LocalTime iso={exam.ends_at} /> },
          { label: t("Time limit"), value: t("{n} min", { n: exam.duration_minutes }) },
          { label: t("Negative marking"), value: exam.negative_mark > 0 ? t("−{n} per wrong", { n: exam.negative_mark }) : t("None") },
          { label: t("Exam type"), value: t(examModeLabel[exam.mode]) },
          {
            label: t("Options"),
            value:
              [
                exam.block_copy && t("No copy/paste"),
                exam.lock_device && t("One device"),
                exam.webcam && t("Webcam"),
                exam.show_leaderboard && t("Leaderboard"),
                exam.certificate_min_percent !== null && t("Certificate ≥{n}%", { n: exam.certificate_min_percent }),
              ]
                .filter(Boolean)
                .join(" · ") || t("None"),
          },
          {
            label: t("Questions per student"),
            value: exam.question_count ? `${t("{a} of {b}", { a: Math.min(exam.question_count, questions.length), b: questions.length })}${exam.mode === "adaptive" ? "" : t(", random")}` : t("All {n}", { n: questions.length }),
          },
        ].map((s) => (
          <div key={s.label} className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
            <p className="text-xs font-semibold tracking-wide text-muted uppercase">{s.label}</p>
            <p className="mt-1 font-semibold">{s.value}</p>
          </div>
        ))}
      </div>

      <details className="group rounded-3xl border border-line bg-surface">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-5 font-semibold sm:px-7 [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-2">
            <Icon name="copy" size={18} className="text-brand" />
            {t("Duplicate this exam")}</span>
          <span className="text-sm text-muted transition group-open:rotate-90" aria-hidden="true">
            ›
          </span>
        </summary>
        <div className="border-t border-line p-5 sm:p-7">
          <DuplicateExamForm
            examId={exam.id}
            title={exam.title}
            classId={exam.class_id}
            classes={classes.map((c) => ({ id: c.id, name: c.name }))}
            durationMinutes={exam.duration_minutes}
          />
        </div>
      </details>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[1fr_440px]">
        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-xl font-bold">
              {t("Questions")}{" "}<span className="text-muted">· {questions.length}</span>
            </h2>
            <Badge tone="blue">{t("Total")}{" "}{totalMarks} marks</Badge>
          </div>
          {questions.length === 0 ? (
            <p role="status" className="mb-4 flex items-start gap-2 rounded-xl bg-wrong/10 px-4 py-3 text-sm font-medium text-wrong">
              <Icon name="shield" size={18} className="mt-0.5 shrink-0" />
              {t("Students can’t start this exam until it has questions. Open “Write / arrange question paper” above to write them, paste them, use AI, or pick them from your bank.")}</p>
          ) : null}
          {locked ? (
            <p className="mb-4 flex items-start gap-2 rounded-xl bg-paper px-4 py-3 text-sm text-muted">
              <Icon name="shield" size={18} className="mt-0.5 shrink-0 text-brand" />
              {t("Questions are locked because students have started, so everyone is marked on the same paper. To change them, duplicate the exam.")}</p>
          ) : null}
          {questions.length === 0 ? (
            <EmptyState icon="questions" title={t("No questions yet")} text={t("Use “Write / arrange question paper” above. Students will see the questions when the exam opens.")} />
          ) : (
            <ol className="flex flex-col gap-2">
              {questions.map((q, i) => (
                <li key={q.id} className="flex items-start gap-3 rounded-2xl border border-line p-3 sm:p-4">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-mist text-sm font-bold text-brand">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium leading-relaxed">
                      <MathText text={q.body} />
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      {t(questionTypeLabel[q.type])} · {plural(t, q.marks, "{n} mark", "{n} marks")}
                      {q.topic ? ` · ${q.topic}` : ""}
                    </p>
                  </div>
                  {locked ? null : (
                    <ActionButton
                      action={removeExamQuestion}
                      fields={{ exam_id: exam.id, question_id: q.id }}
                      label=""
                      pendingLabel=""
                      className={`${btn.danger} w-10 px-0`}
                      icon="trash"
                    />
                  )}
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card className="xl:sticky xl:top-10">
          <h2 className="mb-4 font-display text-xl font-bold">{t("Add from your bank")}</h2>
          {locked ? (
            <p className="text-sm text-muted">{t("Locked. Students have already started this exam.")}</p>
          ) : bank.length === 0 ? (
            <div className="flex flex-col items-start gap-3">
              <p className="text-sm text-muted">{t("Your question bank is empty.")}</p>
              <Link href="/teacher/questions" className={btn.primary}>
                {t("Write questions")}<Icon name="arrow" size={18} />
              </Link>
            </div>
          ) : available.length === 0 ? (
            <p className="text-sm text-muted">{t("Every question in your bank is already in this exam.")}</p>
          ) : (
            <AddQuestionsForm examId={exam.id} bank={available} />
          )}
        </Card>
      </div>

      <Card>
        <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-xl font-bold">{t("Results")}</h2>
              {visible ? (
                <Badge tone="green">{t("Published")}</Badge>
              ) : exam.results_publish_at ? (
                <Badge tone="blue">
                  {t("Publishes")}{" "}<LocalTime iso={exam.results_publish_at} />
                </Badge>
              ) : (
                <Badge tone="gray">{t("Hidden")}</Badge>
              )}
            </div>
            <p className="mt-1 text-sm text-muted">{resultsNote}</p>
          </div>
          <div className="flex flex-wrap items-start gap-2">
            {!practice && (exam.results_published || exam.results_publish_at) ? (
              <ActionButton
                action={setResultsPublished}
                fields={{ exam_id: exam.id, publish: "false" }}
                label={t("Hide results")}
                pendingLabel={t("Saving…")}
                className={btn.secondary}
              />
            ) : null}
            {!practice && (closed || allDone) && !visible ? (
              <ActionButton
                action={setResultsPublished}
                fields={{ exam_id: exam.id, publish: "true" }}
                label={t("Publish now")}
                pendingLabel={t("Saving…")}
                className={btn.primary}
                icon="check"
              />
            ) : null}
          </div>
        </div>

        {!visible && !practice ? (
          <div className="mb-6 rounded-2xl bg-paper p-4 sm:p-5">
            <ResultsScheduleForm examId={exam.id} endsAt={exam.ends_at} publishAt={exam.results_publish_at} />
            {exam.results_publish_at ? (
              <div className="mt-2">
                <ActionButton
                  action={setResultsSchedule}
                  fields={{ exam_id: exam.id, publish_at: "" }}
                  label={t("Turn off automatic publishing")}
                  pendingLabel={t("Saving…")}
                  className={`${btn.danger} h-9 px-0`}
                />
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            { label: t("Submitted"), value: `${graded.length}/${attempts.length + notStarted.length}` },
            { label: t("Average"), value: avg === null ? "–" : `${avg.toFixed(1)} / ${totalMarks}` },
            { label: t("Highest"), value: best === null ? "–" : `${best} / ${totalMarks}` },
            { label: t("Lowest"), value: worst === null ? "–" : `${worst} / ${totalMarks}` },
            { label: t("Answers to mark"), value: String(toMark.reduce((n, a) => n + a.pending, 0)) },
          ].map((s) => (
            <div key={s.label} className="rounded-2xl bg-paper p-3 sm:p-4">
              <p className="text-xs font-semibold text-muted">{s.label}</p>
              <p className="mt-1 font-display text-lg font-bold sm:text-2xl">{s.value}</p>
            </div>
          ))}
        </div>

        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          {hasCoding && attempts.some((a) => a.submittedAt) ? <BulkCodeMark examId={exam.id} /> : <span />}
          {attempts.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <ExportResults
                title={exam.title}
                rows={rows.map((a) => ({
                  student: a.studentName,
                  started: a.startedAt,
                  submitted: a.submittedAt,
                  score: a.score,
                  max: a.maxScore,
                  pending: a.pending,
                  tab: a.tabLeaves,
                  fullscreen: a.fullscreenExits,
                }))}
              />
              <Link href={`/teacher/exams/${exam.id}/report`} className={`${btn.secondary} h-10`}>
                {t("Report / PDF")}</Link>
            </div>
          ) : null}
        </div>

        {graded.length > 0 ? (
          <div className="mb-6 rounded-2xl border border-line p-4 sm:p-5">
            <ScoreChart percents={percents} />
          </div>
        ) : null}

        {toMark.length > 0 || openRequests.length > 0 ? (
          <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
            {toMark.length > 0 ? (
              <div className="rounded-2xl border border-brand/30 bg-brand/5 p-4 sm:p-5">
                <p className="font-display font-bold text-brand">{t("To mark ·")}{" "}{toMark.length}</p>
                <p className="mt-1 text-xs text-muted">{t("Written and file answers wait for your mark. Scores update as you mark.")}</p>
                <ul className="mt-3 flex flex-col gap-2">
                  {toMark.map((a) => (
                    <li key={a.id}>
                      <Link
                        href={`/teacher/exams/${exam.id}/attempts/${a.id}`}
                        className="flex items-center justify-between gap-2 rounded-xl bg-surface px-4 py-3 text-sm transition hover:ring-2 hover:ring-brand/30"
                      >
                        <span className="font-semibold">{a.studentName}</span>
                        <span className="text-muted">
                          {t("{n} answers", { n: a.pending })} →
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {openRequests.length > 0 ? (
              <div className="rounded-2xl border border-wrong/30 bg-wrong/5 p-4 sm:p-5">
                <p className="font-display font-bold text-wrong">{t("Review requests ·")}{" "}{openRequests.length}</p>
                <p className="mt-1 text-xs text-muted">{t("Students asked you to look at a mark again.")}</p>
                <ul className="mt-3 flex flex-col gap-2">
                  {openRequests.map((r) => (
                    <li key={r.id}>
                      <Link
                        href={`/teacher/exams/${exam.id}/attempts/${r.attemptId}${r.questionId ? `#q-${r.questionId}` : ""}`}
                        className="flex flex-col gap-0.5 rounded-xl bg-surface px-4 py-3 text-sm transition hover:ring-2 hover:ring-wrong/30"
                      >
                        <span className="font-semibold">{r.studentName}</span>
                        <span className="line-clamp-1 text-muted">“{r.message}”</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}

        {flagged.length > 0 ? (
          <div className="mb-6 rounded-2xl border border-wrong/30 bg-wrong/5 p-4 sm:p-5">
            <p className="flex items-center gap-2 font-display font-bold text-wrong">
              <Icon name="shield" size={18} />
              {t("Worth a closer look ·")}{" "}{flagged.length}
            </p>
            <p className="mt-1 text-xs text-muted">
              {t("Flagged when a student left the tab or full screen 3 or more times, or scored 80%+ in under a fifth of the time. These are signs, not proof.")}</p>
            <ul className="mt-3 flex flex-col gap-2">
              {flagged.map((a) => (
                <li key={a.id}>
                  <Link
                    href={`/teacher/exams/${exam.id}/attempts/${a.id}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface px-4 py-3 text-sm transition hover:ring-2 hover:ring-wrong/30"
                  >
                    <span className="font-semibold">{a.studentName}</span>
                    <span className="text-muted">{a.fair.reasons.join(" · ")}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {attempts.length === 0 ? (
          <EmptyState icon="chart" title={t("No submissions yet")} text={t("Scores appear here automatically as students submit.")} />
        ) : (
          <div className="-mx-5 overflow-x-auto sm:-mx-7">
            <table className="w-full min-w-[640px] text-start text-sm">
              <caption className="sr-only">{t("Each student’s attempt, fair-play log and score")}</caption>
              <thead>
                <tr className="border-b border-line text-xs font-semibold tracking-wide text-muted uppercase">
                  <th scope="col" className="px-5 py-3 sm:px-7">{t("Student")}</th>
                  <th scope="col" className="px-3 py-3">{t("Started")}</th>
                  <th scope="col" className="px-3 py-3">{t("Status")}</th>
                  <th scope="col" className="px-3 py-3">{t("Fair play")}</th>
                  <th scope="col" className="px-3 py-3 text-end">{t("Score")}</th>
                  <th scope="col" className="px-5 py-3 sm:px-7"><span className="sr-only">{t("Details")}</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((a) => (
                  <tr key={a.id}>
                    <td className="px-5 py-3 font-semibold sm:px-7">{a.studentName}</td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <LocalTime iso={a.startedAt} />
                    </td>
                    <td className="px-3 py-3">
                      {a.submittedAt ? (
                        a.pending > 0 ? (
                          <Badge tone="blue">{a.pending} {t("to mark")}</Badge>
                        ) : (
                          <Badge tone="green">{t("Submitted")}</Badge>
                        )
                      ) : (
                        <Badge tone="amber">{t("In progress")}</Badge>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {a.fair.tabLeaves + a.fair.fullscreenExits === 0 && !a.fair.fast ? (
                        <span className="text-muted">–</span>
                      ) : (
                        <span className="flex flex-wrap gap-1">
                          {a.fair.tabLeaves > 0 ? <Badge tone={a.fair.flagged ? "red" : "amber"}>{t("Tab")}{" "}{a.fair.tabLeaves}×</Badge> : null}
                          {a.fair.fullscreenExits > 0 ? (
                            <Badge tone={a.fair.flagged ? "red" : "amber"}>{t("Full screen")}{" "}{a.fair.fullscreenExits}×</Badge>
                          ) : null}
                          {a.fair.fast ? <Badge tone="red">{t("Very fast")}</Badge> : null}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-end font-display font-bold">
                      {a.score === null ? "–" : `${a.score} / ${a.maxScore}`}
                    </td>
                    <td className="px-5 py-3 text-end sm:px-7">
                      <Link
                        href={`/teacher/exams/${exam.id}/attempts/${a.id}`}
                        className="inline-flex items-center gap-1 font-semibold text-brand hover:underline"
                        aria-label={t("View {name}’s answers", { name: a.studentName })}
                      >
                        {t("View")}<Icon name="arrow" size={14} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {notStarted.length > 0 ? (
          <div className="mt-6">
            <p className="text-sm font-semibold">
              {closed ? t("Did not take the exam") : t("Not started yet")} <span className="text-muted">· {notStarted.length}</span>
            </p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {notStarted.map((s) => (
                <li key={s.id}>
                  <Badge tone={closed ? "red" : "gray"}>{s.name}</Badge>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {history.length > 0 ? (
          <p className="mt-4 text-xs text-muted">
            {history.length} {t("earlier attempt")}{history.length > 1 ? "s" : ""} {t("kept in students’ history (open a student to see them).")}</p>
        ) : null}
      </Card>

      {graded.length > 0 ? (
        <Card>
          <h2 className="font-display text-xl font-bold">{t("Question analysis")}</h2>
          <p className="mt-1 mb-5 text-sm text-muted">
            {t("How each question worked.")}{" "}<b className="text-ink">{t("Got right")}</b>{t(": share of marks students earned.")}{" "}
            <b className="text-ink">{t("Separates")}</b>{t(": how much better the top students did than the bottom ones (needs 5+ students; higher is better).")}</p>
          <div className="-mx-5 overflow-x-auto sm:-mx-7">
            <table className="w-full min-w-[720px] text-start text-sm">
              <caption className="sr-only">{t("Per-question statistics")}</caption>
              <thead>
                <tr className="border-b border-line text-xs font-semibold tracking-wide text-muted uppercase">
                  <th scope="col" className="px-5 py-3 sm:px-7">{t("Question")}</th>
                  <th scope="col" className="px-3 py-3 text-end">{t("Got right")}</th>
                  <th scope="col" className="px-3 py-3 text-end">{t("Skipped")}</th>
                  <th scope="col" className="px-3 py-3 text-end">{t("Separates")}</th>
                  <th scope="col" className="px-3 py-3">{t("Most-picked wrong option")}</th>
                  <th scope="col" className="px-5 py-3 sm:px-7">{t("Note")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map((it, i) => (
                  <tr key={it.id} className="align-top">
                    <td className="max-w-xs px-5 py-3 sm:px-7">
                      <span className="me-1.5 font-bold text-muted">{i + 1}.</span>
                      <span className="line-clamp-2">
                        <MathText text={it.body} />
                      </span>
                      <span className="mt-0.5 block text-xs text-muted">
                        {t(questionTypeLabel[it.type])} · {t("{n} answered", { n: it.seen })}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-end font-display font-bold tabular-nums">
                      {it.facility === null ? "–" : `${Math.round(it.facility * 100)}%`}
                      {it.facility !== null ? (
                        <span className="mt-1 ms-auto block h-1.5 w-16 overflow-hidden rounded-full bg-mist">
                          <span className="block h-full rounded-full bg-brand" style={{ width: `${Math.round(it.facility * 100)}%` }} />
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-3 text-end tabular-nums">{it.skipRate === null ? "–" : `${Math.round(it.skipRate * 100)}%`}</td>
                    <td className="px-3 py-3 text-end tabular-nums">{it.discrimination === null ? "–" : it.discrimination.toFixed(2)}</td>
                    <td className="px-3 py-3">
                      {it.distractor ? (
                        <span>
                          <MathText text={it.distractor.body} /> <span className="text-xs text-muted">({it.distractor.count})</span>
                        </span>
                      ) : (
                        <span className="text-muted">–</span>
                      )}
                    </td>
                    <td className="px-5 py-3 sm:px-7">
                      <span className="flex flex-wrap gap-1">
                        {it.flags.map((f) => (
                          <Badge key={f.text} tone={f.tone}>
                            {t(f.text)}
                          </Badge>
                        ))}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {data.log.length > 0 ? (
        <Card>
          <h2 className="font-display text-xl font-bold">{t("Activity log")}</h2>
          <p className="mt-1 mb-4 text-sm text-muted">{t("Every change to marks and exam settings, newest first.")}</p>
          <ol className="flex flex-col divide-y divide-line text-sm">
            {data.log.map((l) => (
              <li key={l.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2.5">
                <span>
                  <span className="font-semibold">{auditText(t, l.action, l.details)}</span>
                  {l.studentName ? <span className="text-muted"> · {l.studentName}</span> : null}
                </span>
                <span className="text-xs text-muted">
                  <LocalTime iso={l.at} />
                </span>
              </li>
            ))}
          </ol>
        </Card>
      ) : null}

      <Card>
        <h2 className="flex items-center gap-2 font-display text-xl font-bold">
          <Icon name="clock" size={20} className="text-brand" />
          {t("Extra time and late access")}</h2>
        <p className="mt-1 mb-5 text-sm text-muted">
          {t("For one student: more minutes when they start, and/or a later time they can still start. To add minutes for someone writing now, or to allow a new attempt, open the student from the results table.")}</p>
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
          {students.length > 0 ? (
            <OverrideForm examId={exam.id} students={students} />
          ) : (
            <p className="text-sm text-muted">{t("No students in this class yet.")}</p>
          )}
          <div>
            {overrides.length === 0 ? (
              <p className="text-sm text-muted">{t("No exceptions yet.")}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {overrides.map((o) => (
                  <li key={o.studentId} className="flex items-center justify-between gap-3 rounded-xl bg-paper px-4 py-3 text-sm">
                    <span>
                      <span className="font-semibold">{o.studentName}</span>
                      <span className="block text-xs text-muted">
                        {o.extraMinutes > 0 ? `+${o.extraMinutes} min` : ""}
                        {o.extraMinutes > 0 && o.closesAt ? " · " : ""}
                        {o.closesAt ? (
                          <>
                            {t("can start until")}{" "}<LocalTime iso={o.closesAt} />
                          </>
                        ) : null}
                      </span>
                    </span>
                    <ActionButton
                      action={deleteOverride}
                      fields={{ exam_id: exam.id, student_id: o.studentId }}
                      label=""
                      pendingLabel=""
                      className={`${btn.danger} w-10 px-0`}
                      icon="trash"
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
