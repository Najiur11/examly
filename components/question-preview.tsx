import { Icon } from "@/components/icons";
import { MathText } from "@/components/math-text";
import { questionImageUrl } from "@/lib/storage";
import { makeT, type T } from "@/lib/i18n";
import type { AnswerKey, QuestionData, QuestionType, RubricLine } from "@/lib/results";

const letters = "ABCDEF";

export function QuestionImage({ path, className = "", alt = "Picture for this question" }: { path: string | null; className?: string; alt?: string }) {
  const url = questionImageUrl(path);
  if (!url) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={alt} loading="lazy" className={`max-h-72 w-auto rounded-2xl border border-line object-contain ${className}`} />
  );
}

// Teacher's view of a question with its answer, for the question bank
export function QuestionPreview({
  type,
  options,
  correctIds,
  data,
  answer,
  rubric,
  t = makeT("en"),
}: {
  t?: T;
  type: QuestionType;
  options: { id: string; body: string }[];
  correctIds: string[];
  data: QuestionData;
  answer: AnswerKey;
  rubric: RubricLine[] | null;
}) {
  if (type === "mcq_single" || type === "mcq_multi" || type === "true_false") {
    return (
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {options.map((o, j) => {
          const correct = correctIds.includes(o.id);
          return (
            <li
              key={o.id}
              className={`flex items-center gap-3 rounded-xl border-[1.5px] px-3 py-2.5 text-sm ${correct ? "border-correct bg-correct/5 font-semibold" : "border-line"}`}
            >
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center text-xs font-bold ${type === "mcq_multi" ? "rounded-md" : "rounded-full"} ${
                  correct ? "bg-correct text-white" : "bg-mist text-muted"
                }`}
              >
                {correct ? <Icon name="check" size={14} /> : letters[j]}
              </span>
              <MathText text={o.body} className="min-w-0 break-words" />
              {correct ? <span className="sr-only">{t("(correct answer)")}</span> : null}
            </li>
          );
        })}
      </ul>
    );
  }
  if (type === "short_answer") {
    return (
      <p className="text-sm">
        <span className="font-semibold text-correct">{t("Accepted:")} </span>
        {(answer.accepted ?? []).join(" · ")}
        {answer.case_sensitive ? <span className="text-muted"> {t("(capitals must match)")}</span> : null}
      </p>
    );
  }
  if (type === "fill_blank") {
    return (
      <ol className="flex flex-wrap gap-2 text-sm">
        {(answer.blanks ?? []).map((b, i) => (
          <li key={i} className="rounded-lg bg-correct/10 px-2.5 py-1 font-semibold text-correct">
            {i + 1}. {b.join(" / ")}
          </li>
        ))}
      </ol>
    );
  }
  if (type === "matching") {
    const right = new Map((data.right ?? []).map((r) => [r.id, r.text]));
    return (
      <ul className="flex flex-col gap-1.5 text-sm">
        {(data.left ?? []).map((l) => (
          <li key={l.id} className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg bg-mist px-2.5 py-1 font-medium">{l.text}</span>
            <span className="text-muted">→</span>
            <span className="rounded-lg bg-correct/10 px-2.5 py-1 font-semibold text-correct">{right.get(answer.pairs?.[l.id] ?? "") ?? "?"}</span>
          </li>
        ))}
      </ul>
    );
  }
  if (type === "ordering") {
    const items = new Map((data.items ?? []).map((r) => [r.id, r.text]));
    return (
      <ol className="flex flex-col gap-1.5 text-sm">
        {(answer.order ?? []).map((id, i) => (
          <li key={id} className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-correct text-xs font-bold text-white">{i + 1}</span>
            {items.get(id)}
          </li>
        ))}
      </ol>
    );
  }
  if (type === "coding") {
    return (
      <p className="text-sm text-muted">
        {data.language === "python" ? "Python" : "JavaScript"} · {t("{n} sample tests", { n: data.samples?.length ?? 0 })} ·{" "}
        {t("{n} tests in all", { n: answer.tests?.length ?? 0 })}
      </p>
    );
  }
  if (type === "creative") {
    return (
      <ol className="flex flex-col gap-1 text-sm">
        {(data.parts ?? []).map((p) => (
          <li key={p.label} className="flex justify-between gap-3 rounded-lg bg-paper px-3 py-1.5">
            <span>
              <span className="font-bold">{p.label})</span> <MathText text={p.text} />
            </span>
            <span className="shrink-0 font-semibold">{p.marks}</span>
          </li>
        ))}
      </ol>
    );
  }
  // essay, file upload
  return rubric && rubric.length > 0 ? (
    <ul className="flex flex-col gap-1 text-sm">
      {rubric.map((r, i) => (
        <li key={i} className="flex justify-between gap-3 rounded-lg bg-paper px-3 py-1.5">
          <span>{r.criterion}</span>
          <span className="font-semibold">{t("{n} pt", { n: r.points })}</span>
        </li>
      ))}
    </ul>
  ) : (
    <p className="text-sm text-muted">{type === "essay" ? t("Students write an answer. You mark it.") : t("Students upload a file. You mark it.")}</p>
  );
}
