import { plural } from "@/lib/i18n";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { getPaper, type PaperQuestion, type PaperSectionRow } from "@/lib/paper-data";
import { getT } from "@/lib/i18n-server";
import { Loading, btn } from "@/components/ui";
import { Icon } from "@/components/icons";
import { LocalTime } from "@/components/client-bits";
import { MathText } from "@/components/math-text";
import { RichText } from "@/components/rich-text";
import { SortableQuestions } from "@/components/teacher/sortable";
import { PdfToPaper } from "@/components/teacher/ai-tools";
import { aiAvailable } from "@/lib/ai";
import { QuestionImage } from "@/components/question-preview";
import { InstituteLogo } from "@/components/institute";
import { AddQuestions, AddSectionForm, PaperHeaderEditor, QuestionTools, SectionHeading } from "@/components/teacher/paper-builder";
import { questionTypeLabel } from "@/lib/results";
import type { T } from "@/lib/i18n";

export default function PaperPage({ params }: PageProps<"/teacher/exams/[id]/paper">) {
  return (
    <Suspense fallback={<Loading />}>
      <Paper params={params} />
    </Suspense>
  );
}

// The question paper as students will see it, with tools to write and arrange questions
async function Paper({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("teacher");
  const { id } = await params;
  const [paper, t, ai] = await Promise.all([getPaper(id), getT(), aiAvailable()]);
  if (!paper) notFound();
  const { exam, sections, questions, locked, bankFolders } = paper;
  const total = questions.reduce((x, q) => x + q.marks, 0);
  const loose = questions.filter((q) => !q.sectionId || !sections.some((s) => s.id === q.sectionId));
  let n = 0;
  const numbered = new Map(questions.map((q) => [q.id, ++n]));

  const list = (items: PaperQuestion[]) => (
    <SortableQuestions
      examId={exam.id}
      locked={locked}
      items={items.map((q, i) => ({
        id: q.id,
        node: (
        <div className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex gap-2 leading-relaxed">
                <span className="font-bold">{t("{n}.", { n: numbered.get(q.id) ?? 0 })}</span>
                <RichText html={q.bodyHtml} text={q.body} className="min-w-0 flex-1" />
              </div>
              <p className="mt-1 text-xs text-muted">{t(questionTypeLabel[q.type])}</p>
            </div>
            <span className="shrink-0 rounded-full bg-mist px-2.5 py-1 text-xs font-bold">{plural(t, q.marks, "{n} mark", "{n} marks")}</span>
          </div>
          <div className="mt-2">
            <QuestionImage path={q.imagePath} alt={t("Picture for this question")} />
          </div>
          <QuestionBodyExtra q={q} t={t} />
          {locked ? null : (
            <div className="mt-3 border-t border-line pt-2">
              <QuestionTools
                examId={exam.id}
                questionId={q.id}
                marks={q.marks}
                sectionId={q.sectionId}
                sections={sections}
                creative={q.type === "creative"}
                first={i === 0}
                last={i === items.length - 1}
              />
            </div>
          )}
        </div>
        ),
      }))}
    />
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={`/teacher/exams/${exam.id}`} className="text-sm font-semibold text-muted hover:text-ink">
          ← {t("Exam page (results, settings)")}
        </Link>
        <div className="flex flex-wrap gap-2">
          <Link href={`/teacher/exams/${exam.id}`} className={btn.primary}>
            {t("Done")}
            <Icon name="check" size={18} />
          </Link>
        </div>
      </div>

      {locked ? (
        <div role="status" className="rounded-2xl bg-marker/15 p-4 text-sm font-medium">
          {t("Students have started this exam, so the paper can no longer be changed.")}
        </div>
      ) : (
        <div className="rounded-2xl bg-brand/5 p-4 text-sm">
          {t("Write questions straight into the paper. Every question is also saved to your question bank, in the folder “{f}”.", {
            f: exam.title,
          })}{" "}
          <strong>{t("Each question is saved when you press its Add button; “Done” only takes you back.")}</strong>
        </div>
      )}

      {locked ? null : (
        <div className="mx-auto w-full max-w-4xl">
          <PdfToPaper examId={exam.id} enabled={ai} />
        </div>
      )}

      <div className="mx-auto flex w-full max-w-4xl flex-col gap-8">
        {/* Header, as on a printed paper */}
        <div className="rounded-3xl border border-line bg-surface p-6 text-center sm:p-8">
          {exam.institute ? (
            <div className="flex flex-col items-center gap-2">
              <InstituteLogo name={exam.institute} url={exam.logo} size={64} />
              <p className="font-display text-2xl font-bold">{exam.institute}</p>
            </div>
          ) : null}
          <h1 className="mt-2 font-display text-3xl font-bold">{exam.title}</h1>
          <p className="mt-1 text-muted">{[exam.subject, exam.className].filter(Boolean).join(" · ")}</p>
          <div className="mt-4 flex flex-wrap justify-center gap-x-6 gap-y-1 border-t border-line pt-4 text-sm font-semibold">
            <span>{t("Time: {n} minutes", { n: exam.minutes })}</span>
            <span>{t("Total marks: {n}", { n: total })}</span>
            <span>
              <LocalTime iso={exam.startsAt} />
            </span>
          </div>
          {exam.instructionsHtml ? (
            <div className="rich mt-3 text-start text-sm" dangerouslySetInnerHTML={{ __html: exam.instructionsHtml }} />
          ) : exam.instructions ? (
            <p className="mt-3 text-sm whitespace-pre-wrap text-muted">{exam.instructions}</p>
          ) : null}
          <div className="mt-3">{locked ? null : <PaperHeaderEditor examId={exam.id} title={exam.title} subject={exam.subject} instructionsHtml={exam.instructionsRaw ?? (exam.instructions ? `<p>${exam.instructions.replace(/[<>&]/g, "")}</p>` : null)} />}</div>
        </div>

        {sections.map((s: PaperSectionRow, i) => {
          const items = questions.filter((q) => q.sectionId === s.id);
          return (
            <section key={s.id} className="flex flex-col gap-4">
              <SectionHeading
                examId={exam.id}
                section={s}
                marks={items.reduce((x, q) => x + q.marks, 0)}
                count={items.length}
                first={i === 0}
                last={i === sections.length - 1}
                locked={locked}
              />
              {items.length > 0 ? list(items) : <p className="text-sm text-muted">{t("No questions in this section yet.")}</p>}
              {locked ? null : <AddQuestions examId={exam.id} section={s} bankFolders={bankFolders} aiEnabled={ai} />}
            </section>
          );
        })}

        {loose.length > 0 || sections.length === 0 ? (
          <section className="flex flex-col gap-4">
            {sections.length > 0 ? (
              <div className="border-b-2 border-ink/80 pb-2">
                <h2 className="font-display text-xl font-bold">{t("Not in a section")}</h2>
                <p className="text-sm text-muted">{t("Use the section box on each question to move it.")}</p>
              </div>
            ) : null}
            {loose.length > 0 ? list(loose) : null}
            {locked || sections.length > 0 ? null : <AddQuestions examId={exam.id} section={null} bankFolders={bankFolders} aiEnabled={ai} />}
          </section>
        ) : null}

        {locked ? null : <AddSectionForm examId={exam.id} count={sections.length} />}
      </div>
    </div>
  );
}

// Options with the right one ticked, accepted answers, or creative parts
function QuestionBodyExtra({ q, t }: { q: PaperQuestion; t: T }) {
  if (q.options.length > 0)
    return (
      <ol className="mt-3 grid grid-cols-1 gap-1.5 text-sm sm:grid-cols-2">
        {q.options.map((o, i) => (
          <li key={i} className={`rounded-lg px-3 py-1.5 ${o.correct ? "bg-correct/10 font-semibold text-correct" : "bg-paper"}`}>
            {(q.type === "true_false" ? "" : `${"কখগঘঙচ"[i]}) `)}
            <MathText text={o.body} />
            {o.correct ? " ✓" : ""}
          </li>
        ))}
      </ol>
    );
  if (q.type === "creative")
    return (
      <ol className="mt-3 flex flex-col gap-1.5 text-sm">
        {(q.data.parts ?? []).map((p) => (
          <li key={p.label} className="flex justify-between gap-3 rounded-lg bg-paper px-3 py-1.5">
            <span>
              <span className="font-bold">{p.label})</span> <MathText text={p.text} />
            </span>
            <span className="shrink-0 font-semibold">{p.marks}</span>
          </li>
        ))}
      </ol>
    );
  if (q.accepted.length > 0)
    return (
      <p className="mt-2 text-sm">
        <span className="text-muted">{t("Answer")}:</span> <span className="font-semibold text-correct">{q.accepted.join(" / ")}</span>
      </p>
    );
  return null;
}
