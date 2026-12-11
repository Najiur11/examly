import { plural } from "@/lib/i18n";
import { Suspense } from "react";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { getFolders, getQuestions } from "@/lib/teacher-data";
import { getT } from "@/lib/i18n-server";
import { FolderBar, FolderTools, MoveToFolder } from "@/components/teacher/folders";
import { Badge, Card, EmptyState, Loading, PageHeader, btn } from "@/components/ui";
import { ActionButton } from "@/components/client-bits";
import { CreateQuestionForm } from "@/components/teacher/question-form";
import { Icon } from "@/components/icons";
import { deleteQuestion } from "@/app/teacher/actions";
import { questionTypeLabel } from "@/lib/results";
import { MathText } from "@/components/math-text";
import { RichText } from "@/components/rich-text";
import { QuestionImage, QuestionPreview } from "@/components/question-preview";

const difficultyLabel = ["", "Very easy", "Easy", "Medium", "Hard", "Very hard"];

export default function QuestionsPage({ searchParams }: PageProps<"/teacher/questions">) {
  return (
    <Suspense fallback={<Loading />}>
      <Questions searchParams={searchParams} />
    </Suspense>
  );
}

async function Questions({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireRole("teacher");
  const [all, folders, t, sp] = await Promise.all([getQuestions(user.id), getFolders(), getT(), searchParams]);
  const active = String(sp.folder ?? "");
  const activeFolder = folders.find((f) => f.id === active) ?? null;
  const questions = active === "none" ? all.filter((q) => !q.setId) : activeFolder ? all.filter((q) => q.setId === activeFolder.id) : all;
  const counts = new Map<string, number>();
  for (const q of all) if (q.setId) counts.set(q.setId, (counts.get(q.setId) ?? 0) + 1);
  const folderName = new Map(folders.map((f) => [f.id, f.name]));

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={t("Question bank")}
        subtitle={t("Your questions, kept in folders. Questions you write inside an exam paper are saved here too.")}
        action={
          <Link href="/teacher/questions/import" className={btn.secondary}>
            <Icon name="plus" size={18} />
            {t("Import from file")}
          </Link>
        }
      />
      <FolderBar
        folders={folders.map((f) => ({ id: f.id, name: f.name, count: counts.get(f.id) ?? 0 }))}
        active={activeFolder ? activeFolder.id : active === "none" ? "none" : ""}
        all={all.length}
        loose={all.filter((q) => !q.setId).length}
      />
      {activeFolder ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-paper px-4 py-3">
          <p className="font-display text-lg font-bold">📁 {activeFolder.name}</p>
          <FolderTools id={activeFolder.id} name={activeFolder.name} />
        </div>
      ) : null}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[1fr_460px]">
        <div className="order-2 flex flex-col gap-4 xl:order-1">
          <p className="text-sm font-semibold text-muted">
            {plural(t, questions.length, "{n} question", "{n} questions")}
          </p>
          {questions.length === 0 ? (
            <Card>
              <EmptyState
                icon="questions"
                title={activeFolder ? t("This folder is empty") : t("Your bank is empty")}
                text={t("Write a question with the form, or create an exam and write questions straight into its paper.")}
              />
            </Card>
          ) : (
            questions.map((q, i) => (
              <article
                key={q.id}
                style={{ animationDelay: `${Math.min(i, 8) * 50}ms` }}
                className="animate-fade-up rounded-3xl border border-line bg-surface p-5 sm:p-6"
              >
                <div className="flex items-start justify-between gap-3">
                  <RichText html={q.bodyHtml} text={q.body} className="min-w-0 flex-1 font-semibold leading-relaxed" />
                  <ActionButton
                    action={deleteQuestion}
                    fields={{ question_id: q.id }}
                    label=""
                    pendingLabel=""
                    confirmText={t("Delete this question from your bank?")}
                    className={`${btn.danger} w-10 px-0`}
                    icon="trash"
                  />
                </div>
                <QuestionImage path={q.imagePath} className="mt-4" alt={t("Picture for this question")} />
                <div className="mt-4">
                  <QuestionPreview
                    type={q.type}
                    options={q.options}
                    correctIds={q.correctOptionIds}
                    data={q.data}
                    answer={q.answer}
                    rubric={q.rubric}
                    t={t}
                  />
                </div>
                {q.explanation ? (
                  <p className="mt-3 rounded-xl bg-paper px-3 py-2 text-sm text-muted">
                    <span className="font-semibold text-ink">{t("Explanation:")}{" "}</span>
                    <MathText text={q.explanation} />
                  </p>
                ) : null}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-2">
                    <Badge tone="gray">{t(questionTypeLabel[q.type])}</Badge>
                    {q.topic ? <Badge tone="blue">{q.topic}</Badge> : null}
                    {q.difficulty ? <Badge tone="amber">{t(difficultyLabel[q.difficulty])}</Badge> : null}
                    {!activeFolder && q.setId && folderName.get(q.setId) ? <Badge tone="gray">📁 {folderName.get(q.setId)}</Badge> : null}
                  </div>
                  <MoveToFolder questionId={q.id} current={q.setId} folders={folders} />
                </div>
              </article>
            ))
          )}
        </div>
        <Card className="order-1 xl:sticky xl:top-10 xl:order-2">
          <h2 className="mb-4 font-display text-xl font-bold">{t("New question")}</h2>
          <CreateQuestionForm key={activeFolder?.id ?? "all"} folders={folders} defaultFolder={activeFolder?.id ?? ""} />
        </Card>
      </div>
    </div>
  );
}
