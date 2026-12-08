import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { nowMs } from "@/lib/time";
import { getExam, getQuestions } from "@/lib/teacher-data";
import { Badge, Card, EmptyState, Loading, StatusBadge, btn, examStatus } from "@/components/ui";
import { ActionButton, LocalTime } from "@/components/client-bits";
import { AddQuestionsForm } from "@/components/teacher/forms";
import { Icon } from "@/components/icons";
import { deleteExam, removeExamQuestion, setResultsPublished } from "@/app/teacher/actions";

export default function ExamDetailPage({ params }: PageProps<"/teacher/exams/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <ExamDetail params={params} />
    </Suspense>
  );
}

async function ExamDetail({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireRole("teacher");
  const { id } = await params;
  const [data, bank] = await Promise.all([getExam(id), getQuestions(user.id)]);
  if (!data) notFound();
  const { exam, questions, attempts } = data;

  const status = examStatus(exam.starts_at, exam.ends_at, nowMs());
  const inExam = new Set(questions.map((q) => q.id));
  const available = bank.filter((q) => !inExam.has(q.id)).map((q) => ({ id: q.id, body: q.body, topic: q.topic }));
  const totalMarks = questions.reduce((s, q) => s + q.marks, 0);

  const submitted = attempts.filter((a) => a.submittedAt && a.score !== null);
  const avg = submitted.length ? submitted.reduce((s, a) => s + (a.score ?? 0), 0) / submitted.length : null;
  const best = submitted.length ? Math.max(...submitted.map((a) => a.score ?? 0)) : null;

  return (
    <div className="flex flex-col gap-8">
      <div>
        <Link href="/teacher/exams" className="text-sm font-semibold text-muted hover:text-ink">
          ← All exams
        </Link>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">{exam.title}</h1>
              <StatusBadge status={status} />
            </div>
            <p className="mt-2 text-muted">
              <Link href={`/teacher/classes/${exam.class_id}`} className="font-semibold hover:text-brand">
                {exam.className}
              </Link>
            </p>
          </div>
          <ActionButton
            action={deleteExam}
            fields={{ exam_id: exam.id }}
            label="Delete exam"
            pendingLabel="Deleting…"
            confirmText="Delete this exam and all its submissions?"
            className={btn.danger}
            icon="trash"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[
          { label: "Opens", value: <LocalTime iso={exam.starts_at} /> },
          { label: "Closes", value: <LocalTime iso={exam.ends_at} /> },
          { label: "Time limit", value: `${exam.duration_minutes} min` },
          { label: "Negative marking", value: exam.negative_mark > 0 ? `−${exam.negative_mark} per wrong` : "None" },
        ].map((s) => (
          <div key={s.label} className="rounded-2xl border border-line bg-white p-4 sm:p-5">
            <p className="text-xs font-semibold tracking-wide text-muted uppercase">{s.label}</p>
            <p className="mt-1 font-semibold">{s.value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[1fr_440px]">
        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-xl font-bold">
              Questions <span className="text-muted">· {questions.length}</span>
            </h2>
            <Badge tone="blue">Total {totalMarks} marks</Badge>
          </div>
          {questions.length === 0 ? (
            <EmptyState icon="questions" title="No questions yet" text="Add questions from your bank. Students will see them when the exam opens." />
          ) : (
            <ol className="flex flex-col gap-2">
              {questions.map((q, i) => (
                <li key={q.id} className="flex items-start gap-3 rounded-2xl border border-line p-3 sm:p-4">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-mist text-sm font-bold text-brand">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium leading-relaxed">{q.body}</p>
                    <p className="mt-1 text-xs text-muted">
                      {q.marks} mark{q.marks === 1 ? "" : "s"}
                      {q.topic ? ` · ${q.topic}` : ""}
                    </p>
                  </div>
                  <ActionButton
                    action={removeExamQuestion}
                    fields={{ exam_id: exam.id, question_id: q.id }}
                    label=""
                    pendingLabel=""
                    className={`${btn.danger} w-10 px-0`}
                    icon="trash"
                  />
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card className="xl:sticky xl:top-10">
          <h2 className="mb-4 font-display text-xl font-bold">Add from your bank</h2>
          {bank.length === 0 ? (
            <div className="flex flex-col items-start gap-3">
              <p className="text-sm text-muted">Your question bank is empty.</p>
              <Link href="/teacher/questions" className={btn.primary}>
                Write questions
                <Icon name="arrow" size={18} />
              </Link>
            </div>
          ) : available.length === 0 ? (
            <p className="text-sm text-muted">Every question in your bank is already in this exam.</p>
          ) : (
            <AddQuestionsForm examId={exam.id} bank={available} />
          )}
        </Card>
      </div>

      <Card>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold">Results</h2>
            <p className="text-sm text-muted">
              {exam.results_published ? "Students can see their scores." : "Scores are hidden from students until you publish."}
            </p>
          </div>
          <ActionButton
            action={setResultsPublished}
            fields={{ exam_id: exam.id, publish: exam.results_published ? "false" : "true" }}
            label={exam.results_published ? "Hide results" : "Publish results"}
            pendingLabel="Saving…"
            className={exam.results_published ? btn.secondary : btn.primary}
            icon="check"
          />
        </div>

        <div className="mb-5 grid grid-cols-3 gap-3">
          {[
            { label: "Submitted", value: `${submitted.length}/${attempts.length}` },
            { label: "Average", value: avg === null ? "–" : `${avg.toFixed(1)} / ${totalMarks}` },
            { label: "Highest", value: best === null ? "–" : `${best} / ${totalMarks}` },
          ].map((s) => (
            <div key={s.label} className="rounded-2xl bg-paper p-3 sm:p-4">
              <p className="text-xs font-semibold text-muted">{s.label}</p>
              <p className="mt-1 font-display text-lg font-bold sm:text-2xl">{s.value}</p>
            </div>
          ))}
        </div>

        {attempts.length === 0 ? (
          <EmptyState icon="chart" title="No submissions yet" text="Scores appear here automatically as students submit." />
        ) : (
          <div className="-mx-5 overflow-x-auto sm:-mx-7">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-semibold tracking-wide text-muted uppercase">
                  <th className="px-5 py-3 sm:px-7">Student</th>
                  <th className="px-3 py-3">Started</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Left tab</th>
                  <th className="px-5 py-3 text-right sm:px-7">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {attempts.map((a) => (
                  <tr key={a.id}>
                    <td className="px-5 py-3 font-semibold sm:px-7">{a.studentName}</td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <LocalTime iso={a.startedAt} />
                    </td>
                    <td className="px-3 py-3">
                      {a.submittedAt ? <Badge tone="green">Submitted</Badge> : <Badge tone="amber">In progress</Badge>}
                    </td>
                    <td className="px-3 py-3">
                      {a.tabLeaves > 0 ? <Badge tone="red">{a.tabLeaves}×</Badge> : <span className="text-muted">–</span>}
                    </td>
                    <td className="px-5 py-3 text-right font-display font-bold sm:px-7">
                      {a.score === null ? "–" : `${a.score} / ${a.maxScore}`}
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
