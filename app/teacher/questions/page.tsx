import { Suspense } from "react";
import { requireRole } from "@/lib/auth";
import { getQuestions } from "@/lib/teacher-data";
import { Badge, Card, EmptyState, Loading, PageHeader, btn } from "@/components/ui";
import { ActionButton } from "@/components/client-bits";
import { CreateQuestionForm } from "@/components/teacher/forms";
import { Icon } from "@/components/icons";
import { deleteQuestion } from "@/app/teacher/actions";

const difficultyLabel = ["", "Very easy", "Easy", "Medium", "Hard", "Very hard"];

export default function QuestionsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Questions />
    </Suspense>
  );
}

async function Questions() {
  const user = await requireRole("teacher");
  const questions = await getQuestions(user.id);
  const letters = "ABCDEF";

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Question bank"
        subtitle="Write each question once, reuse it in any exam. Correct answers are never shown to students."
      />
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[1fr_460px]">
        <div className="order-2 flex flex-col gap-4 xl:order-1">
          <p className="text-sm font-semibold text-muted">
            {questions.length} question{questions.length === 1 ? "" : "s"}
          </p>
          {questions.length === 0 ? (
            <Card>
              <EmptyState icon="questions" title="Your bank is empty" text="Add your first multiple-choice question with the form." />
            </Card>
          ) : (
            questions.map((q, i) => (
              <article
                key={q.id}
                style={{ animationDelay: `${Math.min(i, 8) * 50}ms` }}
                className="animate-fade-up rounded-3xl border border-line bg-white p-5 sm:p-6"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 font-semibold leading-relaxed">{q.body}</p>
                  <ActionButton
                    action={deleteQuestion}
                    fields={{ question_id: q.id }}
                    label=""
                    pendingLabel=""
                    confirmText="Delete this question from your bank?"
                    className={`${btn.danger} w-10 px-0`}
                    icon="trash"
                  />
                </div>
                <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {q.options.map((o, j) => {
                    const correct = o.id === q.correctOptionId;
                    return (
                      <li
                        key={o.id}
                        className={`flex items-center gap-3 rounded-xl border-[1.5px] px-3 py-2.5 text-sm ${
                          correct ? "border-correct bg-correct/5 font-semibold" : "border-line"
                        }`}
                      >
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                            correct ? "bg-correct text-white" : "bg-mist text-muted"
                          }`}
                        >
                          {correct ? <Icon name="check" size={14} /> : letters[j]}
                        </span>
                        <span className="min-w-0 break-words">{o.body}</span>
                        {correct ? <span className="sr-only">(correct answer)</span> : null}
                      </li>
                    );
                  })}
                </ul>
                {q.topic || q.difficulty ? (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {q.topic ? <Badge tone="blue">{q.topic}</Badge> : null}
                    {q.difficulty ? <Badge tone="amber">{difficultyLabel[q.difficulty]}</Badge> : null}
                  </div>
                ) : null}
              </article>
            ))
          )}
        </div>
        <Card className="order-1 xl:sticky xl:top-10 xl:order-2">
          <h2 className="mb-4 font-display text-xl font-bold">New question</h2>
          <CreateQuestionForm />
        </Card>
      </div>
    </div>
  );
}
