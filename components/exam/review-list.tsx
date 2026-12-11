import { getT } from "@/lib/i18n-server";
import type { ReactNode } from "react";
import { Icon } from "@/components/icons";
import { RichText } from "@/components/rich-text";
import { MathText } from "@/components/math-text";
import { QuestionImage } from "@/components/question-preview";
import { answerOutcome, questionTypeLabel, type Outcome, type ReviewItem } from "@/lib/results";

const letters = "ABCDEF";

function outcomeOf(r: ReviewItem): Outcome {
  if (r.outcome) return r.outcome;
  return answerOutcome(r.selected, r.correct);
}

export function outcomeCounts(review: ReviewItem[]) {
  let correct = 0;
  let wrong = 0;
  let partial = 0;
  let pending = 0;
  for (const r of review) {
    const o = outcomeOf(r);
    if (o === "correct") correct++;
    else if (o === "wrong") wrong++;
    else if (o === "partial") partial++;
    else if (o === "pending") pending++;
  }
  return { correct, wrong, partial, pending, skipped: review.length - correct - wrong - partial - pending };
}

const badge: Record<Outcome, { text: string; cls: string }> = {
  correct: { text: "Correct", cls: "bg-correct/10 text-correct" },
  partial: { text: "Partly right", cls: "bg-marker/25 text-[#7a4a00]" },
  wrong: { text: "Wrong", cls: "bg-wrong/10 text-wrong" },
  skipped: { text: "Skipped", cls: "bg-mist text-muted" },
  pending: { text: "Waiting for marking", cls: "bg-brand/10 text-brand" },
};

function Chip({ ok, children }: { ok: boolean | null; children: ReactNode }) {
  const cls = ok === null ? "bg-mist text-ink" : ok ? "bg-correct/10 text-correct" : "bg-wrong/10 text-wrong";
  return <span className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-semibold ${cls}`}>{children}</span>;
}

const norm = (t: string | undefined) => (t ?? "").trim().replace(/\s+/g, " ").toLowerCase();

async function AnswerView({ r, who, fileLink }: { r: ReviewItem; who: "you" | "student"; fileLink?: string }) {
  const t = await getT();
  const yours = who === "you" ? t("Your answer") : t("Student’s answer");

  if (r.type === "mcq_single" || r.type === "mcq_multi" || r.type === "true_false") {
    const picked = new Set(r.selected ?? []);
    const right = new Set(r.correct ?? []);
    return (
      <ul className="flex flex-col gap-2">
        {r.options.map((o, j) => {
          const isCorrect = right.has(o.id);
          const isPicked = picked.has(o.id);
          return (
            <li
              key={o.id}
              className={`flex items-center gap-3 rounded-xl border-[1.5px] px-3 py-2.5 text-sm ${
                isCorrect ? "border-correct bg-correct/5 font-semibold" : isPicked ? "border-wrong bg-wrong/5" : "border-line"
              }`}
            >
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center text-xs font-bold ${r.type === "mcq_multi" ? "rounded-md" : "rounded-full"} ${
                  isCorrect ? "bg-correct text-white" : isPicked ? "bg-wrong text-white" : "bg-mist text-muted"
                }`}
              >
                {isCorrect ? <Icon name="check" size={14} /> : letters[j]}
              </span>
              <MathText text={o.body} className="min-w-0 flex-1 break-words" />
              {isCorrect ? <span className="sr-only">{t("(correct answer)")}</span> : null}
              {isPicked ? <span className="text-xs font-semibold text-muted">{yours}</span> : null}
            </li>
          );
        })}
      </ul>
    );
  }

  if (r.type === "short_answer") {
    const given = r.response?.text?.trim();
    return (
      <div className="flex flex-col gap-2 text-sm">
        <p>
          <span className="font-semibold text-muted">{yours}: </span>
          {given ? <Chip ok={r.outcome === "correct"}>{given}</Chip> : <span className="text-muted">{t("No answer")}</span>}
        </p>
        {r.answer?.accepted?.length ? (
          <p>
            <span className="font-semibold text-muted">{t("Accepted:")}{" "}</span>
            {r.answer.accepted.join(" · ")}
          </p>
        ) : null}
      </div>
    );
  }

  if (r.type === "creative") {
    const parts = r.data.parts ?? [];
    return (
      <ol className="flex flex-col gap-3">
        {parts.map((p) => {
          const text = r.response?.parts?.[p.label]?.trim();
          return (
            <li key={p.label} className="flex flex-col gap-1.5">
              <p className="text-sm leading-relaxed">
                <span className="font-bold">{p.label})</span> <MathText text={p.text} /> <span className="text-xs text-muted">({p.marks})</span>
              </p>
              {text ? (
                <div className="rounded-xl bg-paper p-4 text-sm leading-relaxed whitespace-pre-wrap">{text}</div>
              ) : (
                <p className="text-sm text-muted">{t("No answer written.")}</p>
              )}
            </li>
          );
        })}
      </ol>
    );
  }

  if (r.type === "essay") {
    const text = r.response?.text?.trim();
    return text ? (
      <div className="rounded-xl bg-paper p-4 text-sm leading-relaxed whitespace-pre-wrap">{text}</div>
    ) : (
      <p className="text-sm text-muted">{t("No answer written.")}</p>
    );
  }

  if (r.type === "file_upload") {
    const name = r.response?.name;
    if (!r.response?.path) return <p className="text-sm text-muted">{t("No file uploaded.")}</p>;
    return (
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold text-muted">{yours}:</span>
        {fileLink ? (
          <a href={fileLink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-brand hover:underline">
            <Icon name="save" size={14} />
            {name ?? t("Open file")}
          </a>
        ) : (
          <span className="font-semibold">{name ?? t("File")}</span>
        )}
        {r.response.size ? <span className="text-xs text-muted">({Math.max(1, Math.round(r.response.size / 1024))} {t("KB)")}</span> : null}
      </p>
    );
  }

  if (r.type === "coding") {
    const code = r.response?.code?.trim();
    return code ? (
      <div className="flex flex-col gap-1">
        <p className="text-xs font-semibold text-muted">{r.data.language === "python" ? t("Python") : t("JavaScript")}</p>
        <pre className="max-h-96 overflow-auto rounded-xl bg-night p-4 font-mono text-xs leading-relaxed text-white">{code}</pre>
      </div>
    ) : (
      <p className="text-sm text-muted">{t("No code written.")}</p>
    );
  }

  if (r.type === "fill_blank") {
    const segs = r.data.segments ?? [];
    const keys = r.answer?.blanks ?? [];
    const given = r.response?.blanks ?? [];
    return (
      <div className="flex flex-col gap-2 text-sm">
        <p className="leading-loose">
          {segs.map((seg, i) => (
            <span key={i}>
              <MathText text={seg} />
              {i < segs.length - 1 ? (
                <Chip ok={given[i]?.trim() ? keys[i]?.some((k) => norm(k) === norm(given[i])) ?? false : false}>{given[i]?.trim() || "—"}</Chip>
              ) : null}
            </span>
          ))}
        </p>
        <p className="text-xs text-muted">{t("Right answers:")}{" "}{keys.map((k, i) => `${i + 1}) ${k.join(" / ")}`).join("   ")}</p>
      </div>
    );
  }

  if (r.type === "matching") {
    const right = new Map((r.data.right ?? []).map((x) => [x.id, x.text]));
    const given = r.response?.pairs ?? {};
    const key = r.answer?.pairs ?? {};
    return (
      <ul className="flex flex-col gap-1.5 text-sm">
        {(r.data.left ?? []).map((l) => {
          const g = given[l.id];
          const ok = !!g && g === key[l.id];
          return (
            <li key={l.id} className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-mist px-2.5 py-0.5 font-medium">{l.text}</span>
              <span className="text-muted">→</span>
              <Chip ok={g ? ok : false}>{g ? right.get(g) : "—"}</Chip>
              {!ok && key[l.id] ? <span className="text-xs text-muted">{t("right:")} {right.get(key[l.id])}</span> : null}
            </li>
          );
        })}
      </ul>
    );
  }

  if (r.type === "ordering") {
    const items = new Map((r.data.items ?? []).map((x) => [x.id, x.text]));
    const given = r.response?.order ?? [];
    const key = r.answer?.order ?? [];
    return (
      <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
        <div>
          <p className="mb-1 text-xs font-semibold text-muted">{yours}</p>
          {given.length ? (
            <ol className="flex flex-col gap-1">
              {given.map((id, i) => (
                <li key={id} className="flex items-center gap-2">
                  <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold text-white ${key[i] === id ? "bg-correct" : "bg-wrong"}`}>{i + 1}</span>
                  {items.get(id)}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-muted">{t("No answer")}</p>
          )}
        </div>
        <div>
          <p className="mb-1 text-xs font-semibold text-muted">{t("Right order")}</p>
          <ol className="flex flex-col gap-1">
            {key.map((id, i) => (
              <li key={id} className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-mist text-xs font-bold">{i + 1}</span>
                {items.get(id)}
              </li>
            ))}
          </ol>
        </div>
      </div>
    );
  }
  return null;
}

// Question-by-question review: what was answered, what was right, marks and comments.
// `extra` lets a page add something under a question (the teacher's marking form,
// the student's "ask for a review" form).
export async function ReviewList({
  review,
  who = "you",
  fileLinks = {},
  extra,
}: {
  review: ReviewItem[];
  who?: "you" | "student";
  fileLinks?: Record<string, string>;
  extra?: (item: ReviewItem) => ReactNode;
}) {
  const t = await getT();
  return (
    <ol className="flex flex-col gap-4">
      {review.map((r, i) => {
        const outcome = outcomeOf(r);
        return (
          <li key={r.questionId} id={`q-${r.questionId}`}>
            <article className="flex flex-col gap-4 rounded-3xl border border-line bg-surface p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex gap-2 font-medium leading-relaxed">
                    <span className="font-bold text-muted">{i + 1}.</span>
                    <RichText html={r.bodyHtml} text={r.body} className="min-w-0 flex-1" />
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {t(questionTypeLabel[r.type])}
                    {r.topic ? ` · ${r.topic}` : ""}
                    {r.type === "mcq_multi" ? t(" · all correct options needed") : ""}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${badge[outcome].cls}`}>{t(badge[outcome].text)}</span>
                  <span className="text-xs font-semibold text-muted tabular-nums">
                    {outcome === "pending" || r.points === null ? "–" : r.points} / {r.marks}
                  </span>
                </div>
              </div>
              <QuestionImage path={r.imagePath} alt={t("Picture for this question")} />
              <AnswerView r={r} who={who} fileLink={fileLinks[r.questionId]} />
              {r.gradeComment || (r.rubric?.length && r.rubricScores?.length) ? (
                <div className="rounded-xl border-[1.5px] border-brand/25 bg-brand/5 p-3 text-sm">
                  {r.rubric?.length && r.rubricScores?.length ? (
                    <ul className="mb-2 flex flex-col gap-1">
                      {r.rubric.map((line, j) => (
                        <li key={j} className="flex justify-between gap-3">
                          <span>{line.criterion}</span>
                          <span className="font-semibold tabular-nums">
                            {r.rubricScores?.[j] ?? 0} / {line.points}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {r.gradeComment ? (
                    <p>
                      <span className="font-semibold text-brand">{t("Teacher:")}{" "}</span>
                      {r.gradeComment}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {r.explanation ? (
                <p className="rounded-xl bg-paper px-3 py-2 text-sm">
                  <span className="font-semibold">{t("Explanation:")}{" "}</span>
                  <MathText text={r.explanation} />
                </p>
              ) : null}
              {extra ? extra(r) : null}
            </article>
          </li>
        );
      })}
    </ol>
  );
}
