"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { FormMessage, SubmitButton } from "@/components/client-bits";
import { Icon } from "@/components/icons";
import { MathText, hasMath } from "@/components/math-text";
import { ImageUpload } from "@/components/teacher/image-upload";
import { btn, inputClass, smallInputClass } from "@/components/ui";
import { createQuestion } from "@/app/teacher/actions";
import { CQ_LABELS, parseBlanks, type QuestionDraft } from "@/lib/question-input";
import { useT } from "@/components/i18n";
import { RichEditor } from "@/components/rich-editor";
import { questionTypeLabel, type QuestionType } from "@/lib/results";

const letters = "ABCDEF";

// The everyday types get big buttons; the rest sit under "More types"
const QUICK_TYPES: { type: QuestionType; label: string }[] = [
  { type: "mcq_single", label: "MCQ" },
  { type: "creative", label: "Creative (CQ)" },
  { type: "short_answer", label: "Short answer" },
  { type: "fill_blank", label: "Fill in the blanks" },
  { type: "true_false", label: "True / False" },
  { type: "essay", label: "Written answer" },
];
const MORE_TYPES: QuestionType[] = ["mcq_multi", "matching", "ordering", "file_upload", "coding"];

export type FolderOption = { id: string; name: string };
// Writing straight into an exam paper (section may be null)
export type PaperTarget = { examId: string; sectionId: string | null };

const TYPE_HINT: Record<QuestionType, string> = {
  mcq_single: "Students pick one option.",
  mcq_multi: "Students tick every correct option. Only the exact set gets the marks.",
  true_false: "Students choose True or False.",
  short_answer: "Students type a word or short phrase. It's checked against your accepted answers (capital letters and extra spaces don't matter).",
  essay: "Students write a longer answer. You mark it yourself, with an optional rubric.",
  fill_blank: "Write the sentence and put each answer in double brackets: Dhaka is the capital of [[Bangladesh]]. Several right answers: [[0|zero]]. Each right blank earns its share of the marks.",
  matching: "Students match each item on the left with one on the right. Each right match earns its share of the marks.",
  ordering: "Write the items in the right order. Students see them shuffled and put them back in order.",
  file_upload: "Students upload a file (photo of working, PDF, document, up to 10 MB). You mark it yourself.",
  creative:
    "Write the stem (উদ্দীপক) above, then the parts ক, খ, গ, ঘ with their marks. Students answer each part; you mark it yourself.",
  coding:
    "Students write a program that reads input and prints the answer. They can run it against the sample tests. When you mark, your browser runs every test (including hidden ones) and gives marks for each test passed.",
};

type Test = { input: string; output: string };

function TestRows({ rows, onChange, label }: { rows: Test[]; onChange: (r: Test[]) => void; label: string }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-2">
      {rows.map((row, i) => (
        <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-start gap-2">
          <textarea
            rows={2}
            value={row.input}
            onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, input: e.target.value } : x)))}
            placeholder={t("Input")}
            aria-label={`${label} ${i + 1}: ${t("Input")}`}
            className={`${inputClass} h-auto py-2 font-mono text-sm`}
          />
          <textarea
            rows={2}
            value={row.output}
            onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, output: e.target.value } : x)))}
            placeholder={t("Expected output")}
            aria-label={`${label} ${i + 1}: ${t("Expected output")}`}
            className={`${inputClass} h-auto py-2 font-mono text-sm`}
          />
          <button
            type="button"
            onClick={() => onChange(rows.filter((_, j) => j !== i))}
            className="flex h-11 w-11 items-center justify-center rounded-xl text-muted transition hover:bg-wrong/10 hover:text-wrong"
            aria-label={`${t("Remove")} ${label} ${i + 1}`}
          >
            <Icon name="trash" size={18} />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...rows, { input: "", output: "" }])}
        className="inline-flex h-10 items-center gap-2 self-start rounded-xl px-3 text-sm font-semibold text-brand transition hover:bg-brand/10"
      >
        <Icon name="plus" size={16} />
        {t("Add")}{" "}{label.toLowerCase()}
      </button>
    </div>
  );
}

function Label({ htmlFor, children, hint }: { htmlFor?: string; children: React.ReactNode; hint?: string }) {
  return (
    <label htmlFor={htmlFor} className="flex flex-col gap-0.5 text-sm font-semibold">
      {children}
      {hint ? <span className="text-xs font-normal text-muted">{hint}</span> : null}
    </label>
  );
}

function RowList({
  rows,
  onChange,
  placeholder,
  min = 2,
  max = 12,
  numbered = false,
  addLabel,
}: {
  rows: string[];
  onChange: (rows: string[]) => void;
  placeholder: (i: number) => string;
  min?: number;
  max?: number;
  numbered?: boolean;
  addLabel: string;
}) {
  const t = useT();
  return (
    <div className="flex flex-col gap-2">
      {rows.map((v, i) => (
        <div key={i} className="flex items-center gap-2">
          {numbered ? (
            <span className="flex h-11 w-9 shrink-0 items-center justify-center rounded-xl bg-mist text-sm font-bold text-brand">{i + 1}</span>
          ) : null}
          <input
            value={v}
            onChange={(e) => onChange(rows.map((r, j) => (j === i ? e.target.value : r)))}
            placeholder={placeholder(i)}
            aria-label={placeholder(i)}
            className={inputClass}
          />
          {numbered ? (
            <div className="flex shrink-0 flex-col">
              <button
                type="button"
                disabled={i === 0}
                onClick={() => {
                  const next = [...rows];
                  [next[i - 1], next[i]] = [next[i], next[i - 1]];
                  onChange(next);
                }}
                className="h-5 px-2 text-xs text-muted hover:text-ink disabled:opacity-30"
                aria-label={t("Move item {n} up", { n: i + 1 })}
              >
                ▲
              </button>
              <button
                type="button"
                disabled={i === rows.length - 1}
                onClick={() => {
                  const next = [...rows];
                  [next[i + 1], next[i]] = [next[i], next[i + 1]];
                  onChange(next);
                }}
                className="h-5 px-2 text-xs text-muted hover:text-ink disabled:opacity-30"
                aria-label={t("Move item {n} down", { n: i + 1 })}
              >
                ▼
              </button>
            </div>
          ) : null}
          {rows.length > min ? (
            <button
              type="button"
              onClick={() => onChange(rows.filter((_, j) => j !== i))}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted transition hover:bg-wrong/10 hover:text-wrong"
              aria-label={`${t("Remove")} ${placeholder(i)}`}
            >
              <Icon name="trash" size={18} />
            </button>
          ) : null}
        </div>
      ))}
      {rows.length < max ? (
        <button
          type="button"
          onClick={() => onChange([...rows, ""])}
          className="inline-flex h-10 items-center gap-2 self-start rounded-xl px-3 text-sm font-semibold text-brand transition hover:bg-brand/10"
        >
          <Icon name="plus" size={16} />
          {addLabel}
        </button>
      ) : null}
    </div>
  );
}

export function CreateQuestionForm({
  folders = [],
  target,
  defaultType = "mcq_single",
  defaultFolder = "",
}: {
  folders?: FolderOption[];
  target?: PaperTarget;
  defaultType?: QuestionType;
  defaultFolder?: string;
}) {
  const [state, formAction] = useActionState(createQuestion, undefined);
  // Keep the chosen type and folder after saving; a new key clears the fields
  const [type, setType] = useState<QuestionType>(defaultType);
  const [folder, setFolder] = useState(defaultFolder);
  return (
    <QuestionFields
      key={state?.at ?? 0}
      type={type}
      setType={setType}
      folder={folder}
      setFolder={setFolder}
      folders={folders}
      target={target}
      state={state}
      formAction={formAction}
    />
  );
}

function QuestionFields({
  type,
  setType,
  folder,
  setFolder,
  folders,
  target,
  state,
  formAction,
}: {
  type: QuestionType;
  setType: (t: QuestionType) => void;
  folder: string;
  setFolder: (f: string) => void;
  folders: FolderOption[];
  target?: PaperTarget;
  state: Awaited<ReturnType<typeof createQuestion>>;
  formAction: (fd: FormData) => void;
}) {
  const t = useT();
  const [body, setBody] = useState("");
  const [parts, setParts] = useState<{ text: string; marks: string }[]>([
    { text: "", marks: "1" },
    { text: "", marks: "2" },
    { text: "", marks: "3" },
    { text: "", marks: "4" },
  ]);
  const [marks, setMarks] = useState("1");
  const [options, setOptions] = useState<string[]>(["", "", "", ""]);
  const [correct, setCorrect] = useState<number[]>([1]);
  const [accepted, setAccepted] = useState<string[]>([""]);
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [pairs, setPairs] = useState<{ left: string; right: string }[]>([
    { left: "", right: "" },
    { left: "", right: "" },
    { left: "", right: "" },
  ]);
  const [items, setItems] = useState<string[]>(["", "", ""]);
  const [rubric, setRubric] = useState<{ criterion: string; points: string }[]>([]);
  const [imagePath, setImagePath] = useState<string | null>(null);
  const [explanation, setExplanation] = useState("");
  const [language, setLanguage] = useState<"javascript" | "python">("python");
  const [starter, setStarter] = useState("");
  const [samples, setSamples] = useState<Test[]>([{ input: "", output: "" }]);
  const [tests, setTests] = useState<Test[]>([{ input: "", output: "" }]);
  const [topic, setTopic] = useState("");
  const [difficulty, setDifficulty] = useState("");

  const multi = type === "mcq_multi";
  const choice = type === "mcq_single" || type === "mcq_multi" || type === "true_false";
  const shownOptions = type === "true_false" ? [t("True"), t("False")] : options;
  const cqTotal = parts.reduce((x, p) => x + (Number(p.marks) || 0), 0);

  const changeType = (t: QuestionType) => {
    setType(t);
    setCorrect((c) => (t === "mcq_multi" ? c : [Math.min(c[0] ?? 1, t === "true_false" ? 2 : options.length)]));
  };
  const toggle = (n: number) => {
    if (!multi) return setCorrect([n]);
    setCorrect((c) => (c.includes(n) ? c.filter((x) => x !== n) : [...c, n].sort((x, y) => x - y)));
  };
  const removeOption = (i: number) => {
    setOptions(options.filter((_, j) => j !== i));
    setCorrect((c) => {
      const next = c.filter((x) => x !== i + 1).map((x) => (x > i + 1 ? x - 1 : x));
      return next.length > 0 || multi ? next : [1];
    });
  };

  const draft: QuestionDraft = {
    type,
    body,
    topic,
    difficulty: difficulty ? Number(difficulty) : null,
    imagePath,
    explanation,
    options: shownOptions,
    correct,
    accepted,
    caseSensitive,
    pairs,
    items,
    rubric: rubric.map((r) => ({ criterion: r.criterion, points: Number(r.points) })),
    language,
    starter,
    samples,
    tests,
    parts: parts.map((p, i) => ({ label: CQ_LABELS[i] ?? String(i + 1), text: p.text, marks: Number(p.marks) })),
    setId: target ? null : folder || null,
  };
  const blanks = type === "fill_blank" ? parseBlanks(body) : null;
  const rubricTotal = rubric.reduce((s, r) => s + (Number(r.points) || 0), 0);

  return (
    <form action={formAction} className="flex flex-col gap-5">
      <input type="hidden" name="draft" value={JSON.stringify(draft)} />

      {target ? (
        <>
          <input type="hidden" name="exam_id" value={target.examId} />
          <input type="hidden" name="section_id" value={target.sectionId ?? ""} />
        </>
      ) : null}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-semibold">{t("Question type")}</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {QUICK_TYPES.map((q) => (
            <button
              key={q.type}
              type="button"
              aria-pressed={type === q.type}
              onClick={() => changeType(q.type)}
              className={`h-11 rounded-xl border-[1.5px] px-2 text-sm font-semibold transition ${
                type === q.type ? "border-brand bg-brand text-white" : "border-line bg-surface hover:border-ink"
              }`}
            >
              {t(q.label)}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm text-muted">
          {t("More types")}:
          <select
            value={MORE_TYPES.includes(type) ? type : ""}
            onChange={(e) => e.target.value && changeType(e.target.value as QuestionType)}
            className="h-9 rounded-lg border border-line bg-surface px-2 text-sm text-ink"
          >
            <option value="">—</option>
            {MORE_TYPES.map((x) => (
              <option key={x} value={x}>
                {t(questionTypeLabel[x])}
              </option>
            ))}
          </select>
        </label>
        <p className="text-xs leading-relaxed text-muted">{t(TYPE_HINT[type])}</p>
      </fieldset>

      <div className="flex flex-col gap-2">
        <Label htmlFor={type === "fill_blank" ? "q-body" : undefined} hint={t("Maths: write LaTeX between $ signs, e.g. $x^2 + \\frac{1}{2}$")}>
          {t(type === "true_false" ? "Statement" : type === "fill_blank" ? "Sentence with blanks" : type === "creative" ? "Stem (উদ্দীপক)" : "Question")}
        </Label>
        {type === "fill_blank" ? (
        <textarea
          id="q-body"
          required
          rows={3}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={
            type === "fill_blank"
              ? t("e.g. Water boils at [[100]] °C and freezes at [[0|zero]] °C.")
              : type === "true_false"
                ? t("e.g. Sound travels faster in water than in air.")
                : type === "creative"
                  ? t("e.g. A car starts from rest and reaches 20 m/s in 5 seconds…")
                : t("e.g. A ball is dropped from rest. How fast is it moving after 2 seconds? (g = 9.8 m/s²)")
          }
          className={`${inputClass} h-auto py-3 leading-relaxed`}
        />
        ) : (
          <RichEditor
            key={type === "creative" ? "cq" : "q"}
            name="rich_body"
            minHeight={type === "creative" ? 140 : 90}
            compact={type !== "creative"}
            onTextChange={setBody}
            placeholder={
              type === "true_false"
                ? t("e.g. Sound travels faster in water than in air.")
                : type === "creative"
                  ? t("e.g. A car starts from rest and reaches 20 m/s in 5 seconds…")
                  : t("Write the question. Use the toolbar for bold, colours, pictures or a table.")
            }
          />
        )}
        {hasMath(body) || (blanks && blanks.blanks.length > 0) ? (
          <div className="rounded-xl bg-paper px-4 py-3 text-sm">
            <p className="mb-1 text-xs font-semibold text-muted">{t("Preview")}</p>
            <MathText text={blanks ? blanks.display : body} />
            {blanks && blanks.blanks.length > 0 ? (
              <p className="mt-2 text-xs text-muted">
                {t("{n} blanks", { n: blanks.blanks.length })}:{" "}
                {blanks.blanks.map((b, i) => `${i + 1}) ${b.join(` ${t("or")} `) || "—"}`).join("  ·  ")}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-semibold">
          {t("Picture")} <span className="font-normal text-muted">· {t("optional")}</span>
        </span>
        <ImageUpload value={imagePath} onChange={setImagePath} />
      </div>

      {choice ? (
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 text-sm font-semibold">
            {t(type === "true_false" ? "Answer" : "Options")}{" "}
            <span className="font-normal text-muted">· {t(multi ? "tick every correct option" : "tap the letter of the right one")}</span>
          </legend>
          {shownOptions.map((value, i) => {
            const isCorrect = correct.includes(i + 1);
            return (
              <div key={i} className="flex items-center gap-2 sm:gap-3">
                <label
                  className={`flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center border-[1.5px] text-sm font-bold transition has-focus-visible:ring-4 has-focus-visible:ring-brand/30 ${
                    multi ? "rounded-lg" : "rounded-xl"
                  } ${isCorrect ? "border-correct bg-correct text-white" : "border-line bg-surface text-muted hover:border-ink"}`}
                >
                  <input type={multi ? "checkbox" : "radio"} name="correct-ui" checked={isCorrect} onChange={() => toggle(i + 1)} className="sr-only" />
                  <span className="sr-only">{t("Mark option")}{" "}{letters[i]} {t("as correct")}</span>
                  {isCorrect ? <Icon name="check" size={18} /> : letters[i]}
                </label>
                {type === "true_false" ? (
                  <span className="flex h-11 flex-1 items-center rounded-xl bg-paper px-4 font-semibold">{value}</span>
                ) : (
                  <input
                    value={value}
                    onChange={(e) => setOptions(options.map((o, j) => (j === i ? e.target.value : o)))}
                    placeholder={`${t("Option")} ${letters[i]}`}
                    aria-label={`${t("Option")} ${letters[i]}`}
                    className={inputClass}
                  />
                )}
                {type !== "true_false" && options.length > 2 ? (
                  <button
                    type="button"
                    onClick={() => removeOption(i)}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted transition hover:bg-wrong/10 hover:text-wrong"
                    aria-label={t("Remove option {l}", { l: letters[i] })}
                  >
                    <Icon name="trash" size={18} />
                  </button>
                ) : null}
              </div>
            );
          })}
          {type !== "true_false" && options.length < 6 ? (
            <button
              type="button"
              onClick={() => setOptions([...options, ""])}
              className="inline-flex h-10 items-center gap-2 self-start rounded-xl px-3 text-sm font-semibold text-brand transition hover:bg-brand/10"
            >
              <Icon name="plus" size={16} />
              {t("Add option")}
            </button>
          ) : null}
        </fieldset>
      ) : null}

      {type === "creative" ? (
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 text-sm font-semibold">
            {t("Parts")} <span className="font-normal text-muted">· {t("total {n} marks", { n: cqTotal })}</span>
          </legend>
          {parts.map((p, i) => (
            <div key={i} className="flex items-start gap-2">
              <span className="flex h-11 w-9 shrink-0 items-center justify-center font-display text-lg font-bold">{CQ_LABELS[i]})</span>
              <textarea
                rows={2}
                value={p.text}
                onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
                placeholder={[t("e.g. What is velocity?"), t("e.g. Explain acceleration."), t("e.g. Find the distance."), t("e.g. Analyse the result.")][i] ?? ""}
                aria-label={`${t("Part")} ${CQ_LABELS[i]}`}
                className={`${inputClass} h-auto min-w-0 flex-1 py-2.5 leading-relaxed`}
              />
              <input
                type="number"
                min={0.5}
                step={0.5}
                value={p.marks}
                onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, marks: e.target.value } : x)))}
                aria-label={`${t("Marks for part")} ${CQ_LABELS[i]}`}
                className={`${smallInputClass} w-20`}
              />
              {parts.length > 1 ? (
                <button
                  type="button"
                  onClick={() => setParts(parts.filter((_, j) => j !== i))}
                  className="flex h-11 w-9 shrink-0 items-center justify-center rounded-xl text-muted transition hover:bg-wrong/10 hover:text-wrong"
                  aria-label={`${t("Remove part")} ${CQ_LABELS[i]}`}
                >
                  <Icon name="trash" size={16} />
                </button>
              ) : null}
            </div>
          ))}
          {parts.length < 6 ? (
            <button
              type="button"
              onClick={() => setParts([...parts, { text: "", marks: "1" }])}
              className="inline-flex h-10 items-center gap-2 self-start rounded-xl px-3 text-sm font-semibold text-brand transition hover:bg-brand/10"
            >
              <Icon name="plus" size={16} />
              {t("Add part")}
            </button>
          ) : null}
        </fieldset>
      ) : null}

      {type === "short_answer" ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold">
            {t("Accepted answers")} <span className="font-normal text-muted">· {t("any of these counts as right")}</span>
          </legend>
          <RowList rows={accepted} onChange={setAccepted} placeholder={(i) => `${t("Accepted answer")} ${i + 1}`} min={1} max={10} addLabel={t("Add another accepted answer")} />
          <label className="mt-1 flex cursor-pointer items-center gap-3 text-sm">
            <input type="checkbox" checked={caseSensitive} onChange={(e) => setCaseSensitive(e.target.checked)} className="h-5 w-5 accent-brand" />
            {t("Capital letters must match exactly")}</label>
        </fieldset>
      ) : null}

      {type === "matching" ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold">
            {t("Pairs")}{" "}<span className="font-normal text-muted">{t("· students see the right side shuffled")}</span>
          </legend>
          {pairs.map((p, i) => (
            <div key={i} className="grid grid-cols-[1fr_auto_1fr_auto] items-center gap-2">
              <input
                value={p.left}
                onChange={(e) => setPairs(pairs.map((x, j) => (j === i ? { ...x, left: e.target.value } : x)))}
                placeholder={t("Item {n}", { n: i + 1 })}
                aria-label={t("Left item {n}", { n: i + 1 })}
                className={inputClass}
              />
              <span className="text-muted" aria-hidden="true">
                →
              </span>
              <input
                value={p.right}
                onChange={(e) => setPairs(pairs.map((x, j) => (j === i ? { ...x, right: e.target.value } : x)))}
                placeholder={t("Its match")}
                aria-label={t("Match for item {n}", { n: i + 1 })}
                className={inputClass}
              />
              {pairs.length > 2 ? (
                <button
                  type="button"
                  onClick={() => setPairs(pairs.filter((_, j) => j !== i))}
                  className="flex h-11 w-11 items-center justify-center rounded-xl text-muted transition hover:bg-wrong/10 hover:text-wrong"
                  aria-label={t("Remove pair {n}", { n: i + 1 })}
                >
                  <Icon name="trash" size={18} />
                </button>
              ) : (
                <span className="w-11" />
              )}
            </div>
          ))}
          {pairs.length < 10 ? (
            <button
              type="button"
              onClick={() => setPairs([...pairs, { left: "", right: "" }])}
              className="inline-flex h-10 items-center gap-2 self-start rounded-xl px-3 text-sm font-semibold text-brand transition hover:bg-brand/10"
            >
              <Icon name="plus" size={16} />
              {t("Add pair")}</button>
          ) : null}
        </fieldset>
      ) : null}

      {type === "ordering" ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold">
            {t("Items in the right order")}{" "}<span className="font-normal text-muted">{t("· students see them shuffled")}</span>
          </legend>
          <RowList rows={items} onChange={setItems} placeholder={(i) => t("Item {n}", { n: i + 1 })} numbered addLabel={t("Add item")} />
        </fieldset>
      ) : null}

      {type === "coding" ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[180px_1fr]">
            <div className="flex flex-col gap-2">
              <Label htmlFor="q-lang">{t("Language")}</Label>
              <select id="q-lang" value={language} onChange={(e) => setLanguage(e.target.value as "javascript" | "python")} className={inputClass}>
                <option value="python">{t("Python")}</option>
                <option value="javascript">{t("JavaScript")}</option>
              </select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="q-starter" hint={t("Optional code students start with")}>
                {t("Starter code")}</Label>
              <textarea
                id="q-starter"
                rows={4}
                value={starter}
                onChange={(e) => setStarter(e.target.value)}
                placeholder={language === "python" ? "a, b = map(int, input().split())\nprint(a + b)" : "const [a, b] = readline().split(' ').map(Number);\nconsole.log(a + b);"}
                className={`${inputClass} h-auto py-3 font-mono text-sm`}
                spellCheck={false}
              />
            </div>
          </div>
          <p className="-mt-2 text-xs text-muted">
            {language === "python"
              ? t("Python: read input with input(), print the answer with print().")
              : t("JavaScript: read a line with readline(), print with console.log().")}{" "}
            {t("Output is compared line by line; spaces at line ends don’t matter.")}</p>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-semibold">
              {t("Sample tests")}{" "}<span className="font-normal text-muted">{t("· students see and can run these")}</span>
            </legend>
            <TestRows rows={samples} onChange={setSamples} label={t("Sample test")} />
          </fieldset>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-semibold">
              {t("Hidden tests")}{" "}<span className="font-normal text-muted">{t("· used only when marking")}</span>
            </legend>
            <TestRows rows={tests} onChange={setTests} label={t("Hidden test")} />
          </fieldset>
        </>
      ) : null}

      {type === "essay" || type === "file_upload" ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold">
            {t("Rubric")}{" "}<span className="font-normal text-muted">{t("· optional, helps you mark fairly")}</span>
          </legend>
          {rubric.map((r, i) => (
            <div key={i} className="flex items-center gap-2">
              <input
                value={r.criterion}
                onChange={(e) => setRubric(rubric.map((x, j) => (j === i ? { ...x, criterion: e.target.value } : x)))}
                placeholder={t("e.g. Clear ideas")}
                aria-label={t("Rubric line {n}", { n: i + 1 })}
                className={inputClass}
              />
              <input
                type="number"
                min={0.5}
                step={0.5}
                value={r.points}
                onChange={(e) => setRubric(rubric.map((x, j) => (j === i ? { ...x, points: e.target.value } : x)))}
                placeholder={t("Points")}
                aria-label={t("Points for rubric line {n}", { n: i + 1 })}
                className={`${smallInputClass} w-24`}
              />
              <button
                type="button"
                onClick={() => setRubric(rubric.filter((_, j) => j !== i))}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted transition hover:bg-wrong/10 hover:text-wrong"
                aria-label={t("Remove rubric line {n}", { n: i + 1 })}
              >
                <Icon name="trash" size={18} />
              </button>
            </div>
          ))}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setRubric([...rubric, { criterion: "", points: "1" }])}
              className="inline-flex h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-brand transition hover:bg-brand/10"
            >
              <Icon name="plus" size={16} />
              {t("Add rubric line")}</button>
            {rubric.length > 0 ? (
              <span className="text-xs text-muted">
                {t("Rubric total")}{" "}{rubricTotal} {t("points · scaled to the marks you give the question in each exam")}</span>
            ) : null}
          </div>
        </fieldset>
      ) : null}

      {target && type !== "creative" ? (
        <div className="flex items-center gap-3">
          <Label htmlFor="q-marks">{t("Marks")}</Label>
          <input id="q-marks" name="marks" type="number" min={0.5} step={0.5} value={marks} onChange={(e) => setMarks(e.target.value)} className={`${smallInputClass} w-24`} />
        </div>
      ) : null}

      {!target && folders.length > 0 ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor="q-folder" hint={t("Keeps your bank tidy, e.g. Half Yearly — Physics")}>
            {t("Folder")}
          </Label>
          <select id="q-folder" value={folder} onChange={(e) => setFolder(e.target.value)} className={inputClass}>
            <option value="">{t("No folder")}</option>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <details className="group rounded-2xl border border-line px-4 py-3">
        <summary className="cursor-pointer text-sm font-semibold text-muted select-none group-open:mb-4">{t("More options (explanation, topic, difficulty)")}</summary>
        <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Label htmlFor="q-expl" hint={t("Optional. Students see it in the review once results are out.")}>
          {t("Explanation")}
        </Label>
        <textarea
          id="q-expl"
          rows={2}
          value={explanation}
          onChange={(e) => setExplanation(e.target.value)}
          placeholder={t("Why the right answer is right")}
          className={`${inputClass} h-auto py-3 leading-relaxed`}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="q-topic" hint={t("Optional, helps you find it later")}>
            {t("Topic / chapter")}
          </Label>
          <input id="q-topic" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={t("e.g. Motion")} className={inputClass} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="q-diff" hint={t("Used by adaptive exams")}>
            {t("Difficulty")}
          </Label>
          <select id="q-diff" value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className={inputClass}>
            <option value="">{t("Not set")}</option>
            <option value="1">1 · {t("Very easy")}</option>
            <option value="2">2 · {t("Easy")}</option>
            <option value="3">3 · {t("Medium")}</option>
            <option value="4">4 · {t("Hard")}</option>
            <option value="5">5 · {t("Very hard")}</option>
          </select>
        </div>
      </div>

        </div>
      </details>

      <FormMessage state={state} />
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingText={t("Saving…")} className={btn.primary}>
          <Icon name="plus" size={18} />
          {target ? t("Add to paper") : t("Save question")}
        </SubmitButton>
        {target ? null : (
          <Link href="/teacher/questions/import" className="text-sm font-semibold text-brand hover:underline">
            {t("Import many from a file")}
          </Link>
        )}
      </div>
    </form>
  );
}
