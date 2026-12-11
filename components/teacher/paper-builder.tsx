"use client";
import { plural } from "@/lib/i18n";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FormMessage, SubmitButton } from "@/components/client-bits";
import { Icon } from "@/components/icons";
import { MathText } from "@/components/math-text";
import { btn, inputClass, smallInputClass } from "@/components/ui";
import { useT } from "@/components/i18n";
import { CreateQuestionForm } from "@/components/teacher/question-form";
import { RichEditor } from "@/components/rich-editor";
import { AiGenerate } from "@/components/teacher/ai-tools";
import { parsePastedQuestions } from "@/lib/paste-questions";
import { questionTypeLabel, type QuestionType } from "@/lib/results";
import type { BankFolder, PaperSectionRow } from "@/lib/paper-data";
import {
  addFromBank,
  addPastedQuestions,
  addSection,
  deleteSection,
  moveQuestion,
  moveSection,
  savePaperHeader,
  saveSection,
  setQuestionPlace,
} from "@/app/teacher/paper-actions";
import { removeExamQuestion } from "@/app/teacher/actions";
import type { ActionState } from "@/lib/action-types";

type Act = (p: ActionState, fd: FormData) => Promise<ActionState>;

// Small icon button that runs a server action with hidden fields
function MiniAction({ action, fields, label, icon, confirmText, danger }: { action: Act; fields: Record<string, string>; label: string; icon?: string; confirmText?: string; danger?: boolean }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (confirmText && !window.confirm(confirmText)) e.preventDefault();
      }}
      className="inline-flex flex-col items-end"
    >
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <button
        type="submit"
        disabled={pending}
        aria-label={label}
        title={label}
        className={`inline-flex h-9 min-w-9 items-center justify-center gap-1 rounded-lg px-2 text-sm font-semibold transition disabled:opacity-50 ${
          danger ? "text-wrong hover:bg-wrong/10" : "text-muted hover:bg-mist hover:text-ink"
        }`}
      >
        {icon === "up" ? "↑" : icon === "down" ? "↓" : icon === "trash" ? <Icon name="trash" size={16} /> : label}
      </button>
      {state?.error ? <span role="alert" className="max-w-56 text-end text-xs text-wrong">{state.error}</span> : null}
    </form>
  );
}

/* ---------- Paper header ---------- */

export function PaperHeaderEditor({
  examId,
  title,
  subject,
  instructionsHtml,
}: {
  examId: string;
  title: string;
  subject: string | null;
  instructionsHtml: string | null;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(async (p: ActionState, fd: FormData) => {
    const r = await savePaperHeader(p, fd);
    if (r?.ok) setOpen(false);
    return r;
  }, undefined);
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-sm font-semibold text-brand hover:underline print:hidden">
        {t("Edit name, subject and instructions")}
      </button>
    );
  return (
    <form action={formAction} className="mx-auto flex w-full max-w-xl flex-col gap-3 text-start print:hidden">
      <input type="hidden" name="exam_id" value={examId} />
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {t("Exam name")}
        <input name="title" required maxLength={200} defaultValue={title} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {t("Subject")}
        <input name="subject" maxLength={120} defaultValue={subject ?? ""} className={inputClass} />
      </label>
      <p className="text-sm font-semibold">{t("Instructions for students")}</p>
      <RichEditor name="instructions" initialHtml={instructionsHtml ?? ""} minHeight={70} compact placeholder={t("e.g. Answer all questions. Figures on the right show marks.")} />
      <FormMessage state={state} />
      <div className="flex gap-2">
        <SubmitButton pendingText="…" className={btn.primary}>
          {t("Save")}
        </SubmitButton>
        <button type="button" onClick={() => setOpen(false)} className={btn.secondary}>
          {t("Cancel")}
        </button>
      </div>
    </form>
  );
}

/* ---------- Section heading ---------- */

export function SectionHeading({
  examId,
  section,
  marks,
  count,
  first,
  last,
  locked,
}: {
  examId: string;
  section: PaperSectionRow;
  marks: number;
  count: number;
  first: boolean;
  last: boolean;
  locked: boolean;
}) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [state, formAction] = useActionState(async (p: ActionState, fd: FormData) => {
    const r = await saveSection(p, fd);
    if (r?.ok) setEditing(false);
    return r;
  }, undefined);

  if (editing)
    return (
      <form action={formAction} className="flex flex-col gap-2 rounded-2xl bg-paper p-4">
        <input type="hidden" name="section_id" value={section.id} />
        <input name="title" required maxLength={200} defaultValue={section.title} aria-label={t("Section name")} className={inputClass} />
        <input name="instructions" maxLength={1000} defaultValue={section.instructions ?? ""} placeholder={t("Instructions, e.g. Answer any 7")} aria-label={t("Instructions")} className={inputClass} />
        <p className="text-xs font-semibold text-muted">{t("Text for this section (passage, table, picture) · optional")}</p>
        <RichEditor name="details" initialHtml={section.rawHtml ?? ""} minHeight={80} placeholder={t("e.g. Read the passage and answer the questions below.")} />
        <FormMessage state={state} />
        <div className="flex gap-2">
          <SubmitButton pendingText="…" className={btn.primary}>
            {t("Save")}
          </SubmitButton>
          <button type="button" onClick={() => setEditing(false)} className={btn.secondary}>
            {t("Cancel")}
          </button>
        </div>
      </form>
    );

  return (
    <div className="flex flex-wrap items-end justify-between gap-2 border-b-2 border-ink/80 pb-2">
      <div className="min-w-0">
        <h2 className="font-display text-xl font-bold">{section.title}</h2>
        <p className="text-sm text-muted">
          {section.instructions ? `${section.instructions} · ` : ""}
          {plural(t, count, "{n} question", "{n} questions")} · {plural(t, marks, "{n} mark", "{n} marks")}
        </p>
        {section.html ? <div className="rich mt-2" dangerouslySetInnerHTML={{ __html: section.html }} /> : null}
      </div>
      {locked ? null : (
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => setEditing(true)} className="h-9 rounded-lg px-2 text-sm font-semibold text-muted hover:bg-mist hover:text-ink">
            {t("Rename")}
          </button>
          {first ? null : <MiniAction action={moveSection} fields={{ exam_id: examId, section_id: section.id, dir: "up" }} label={t("Move section up")} icon="up" />}
          {last ? null : <MiniAction action={moveSection} fields={{ exam_id: examId, section_id: section.id, dir: "down" }} label={t("Move section down")} icon="down" />}
          <MiniAction action={deleteSection} fields={{ section_id: section.id }} label={t("Delete section")} icon="trash" danger confirmText={t("Delete this section?")} />
        </div>
      )}
    </div>
  );
}

/* ---------- One question in the paper ---------- */

export function QuestionTools({
  examId,
  questionId,
  marks,
  sectionId,
  sections,
  creative,
  first,
  last,
}: {
  examId: string;
  questionId: string;
  marks: number;
  sectionId: string | null;
  sections: PaperSectionRow[];
  creative: boolean;
  first: boolean;
  last: boolean;
}) {
  const t = useT();
  const [state, formAction] = useActionState(setQuestionPlace, undefined);
  const f = { exam_id: examId, question_id: questionId };
  return (
    <div className="flex flex-wrap items-center justify-end gap-1 print:hidden">
      <form action={formAction} className="flex items-center gap-1" onChange={(e) => e.currentTarget.requestSubmit()}>
        <input type="hidden" name="exam_id" value={examId} />
        <input type="hidden" name="question_id" value={questionId} />
        {sections.length > 1 ? (
          <select name="section_id" defaultValue={sectionId ?? ""} aria-label={t("Section")} className="h-9 max-w-36 rounded-lg border border-line bg-surface px-1 text-xs">
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
        ) : (
          <input type="hidden" name="section_id" value={sectionId ?? ""} />
        )}
        <label className="flex items-center gap-1 text-xs text-muted">
          {t("Marks")}
          <input
            name="marks"
            type="number"
            min={0.5}
            step={0.5}
            defaultValue={marks}
            readOnly={creative}
            title={creative ? t("Set by the marks of its parts") : undefined}
            className="h-9 w-16 rounded-lg border border-line bg-surface px-2 text-sm"
          />
        </label>
      </form>
      {state?.error ? <span className="text-xs text-wrong">{state.error}</span> : null}
      {first ? null : <MiniAction action={moveQuestion} fields={{ ...f, dir: "up" }} label={t("Move up")} icon="up" />}
      {last ? null : <MiniAction action={moveQuestion} fields={{ ...f, dir: "down" }} label={t("Move down")} icon="down" />}
      <MiniAction action={removeExamQuestion} fields={f} label={t("Remove from paper")} icon="trash" danger confirmText={t("Remove this question from the paper? It stays in your question bank.")} />
    </div>
  );
}

/* ---------- Add questions to a section ---------- */

const KIND_TYPE: Record<string, QuestionType> = { creative: "creative", mcq: "mcq_single", short: "short_answer", mixed: "mcq_single" };

export function AddQuestions({ examId, section, bankFolders, aiEnabled }: { examId: string; section: PaperSectionRow | null; bankFolders: BankFolder[]; aiEnabled: boolean }) {
  const t = useT();
  const [tab, setTab] = useState<null | "write" | "paste" | "bank" | "ai">(null);
  const tabs: [typeof tab, string][] = [
    ["write", t("Write a question")],
    ["paste", t("Paste many at once")],
    ["bank", t("From question bank")],
    ["ai", `✨ ${t("Write with AI")}`],
  ];
  return (
    <div className="rounded-2xl border-[1.5px] border-dashed border-line p-3 print:hidden">
      <div className="flex flex-wrap gap-2">
        {tabs.map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={tab === k}
            onClick={() => setTab(tab === k ? null : k)}
            className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold transition ${tab === k ? "bg-brand text-white" : "text-brand hover:bg-brand/10"}`}
          >
            {k === "ai" ? null : <Icon name="plus" size={16} />}
            {label}
          </button>
        ))}
      </div>
      {tab === "write" ? (
        <div className="mt-4 border-t border-line pt-4">
          <CreateQuestionForm target={{ examId, sectionId: section?.id ?? null }} defaultType={KIND_TYPE[section?.kind ?? "mixed"]} />
        </div>
      ) : tab === "paste" ? (
        <div className="mt-4 border-t border-line pt-4">
          <PasteQuestions examId={examId} sectionId={section?.id ?? null} />
        </div>
      ) : tab === "ai" ? (
        <div className="mt-4 border-t border-line pt-4">
          <AiGenerate examId={examId} sectionId={section?.id ?? null} defaultType={KIND_TYPE[section?.kind ?? "mixed"]} enabled={aiEnabled} />
        </div>
      ) : tab === "bank" ? (
        <div className="mt-4 border-t border-line pt-4">
          <BankPicker examId={examId} sectionId={section?.id ?? null} folders={bankFolders} />
        </div>
      ) : null}
    </div>
  );
}

const PASTE_EXAMPLE = `১। বাংলাদেশের রাজধানী কোনটি?
ক) চট্টগ্রাম  খ) ঢাকা*  গ) খুলনা  ঘ) সিলেট

২। পানির রাসায়নিক সংকেত কী?
ক) H2O  খ) CO2  গ) O2  ঘ) NaCl
উত্তর: ক

৩। সূর্য কোন দিকে ওঠে?
উত্তর: পূর্ব`;

function PasteQuestions({ examId, sectionId }: { examId: string; sectionId: string | null }) {
  const t = useT();
  const router = useRouter();
  const [text, setText] = useState("");
  const [marks, setMarks] = useState("1");
  const [msg, setMsg] = useState<ActionState>(undefined);
  const [pending, start] = useTransition();
  const parsed = text.trim() ? parsePastedQuestions(text) : null;
  const counts = parsed
    ? parsed.drafts.reduce<Record<string, number>>((m, d) => ({ ...m, [d.type]: (m[d.type] ?? 0) + 1 }), {})
    : {};

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">
        {t("Copy questions from Word or your notes and paste them here. Number each question, write options as ক) খ) গ) ঘ) and put * after the right one (or a line “উত্তর: খ”). A question with only “উত্তর: …” becomes a short question; one with no answer becomes a written question.")}
      </p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={10}
        placeholder={PASTE_EXAMPLE}
        aria-label={t("Pasted questions")}
        className={`${inputClass} h-auto py-3 font-mono text-sm leading-relaxed`}
      />
      {parsed ? (
        <div className="rounded-xl bg-paper p-3 text-sm">
          <p className="font-semibold">
            {t("Found {n} questions", { n: parsed.drafts.length })}
            {Object.keys(counts).length > 0
              ? `: ${Object.entries(counts)
                  .map(([k, v]) => `${v} ${t(questionTypeLabel[k as QuestionType])}`)
                  .join(", ")}`
              : ""}
          </p>
          {parsed.problems.length > 0 ? (
            <ul className="mt-2 list-disc ps-5 text-wrong">
              {parsed.problems.slice(0, 8).map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          ) : null}
          <ol className="mt-2 flex max-h-60 flex-col gap-1 overflow-auto text-muted">
            {parsed.drafts.slice(0, 50).map((d, i) => (
              <li key={i} className="truncate">
                {i + 1}. {d.body}
                {d.options ? ` — ${d.options.map((o, j) => (d.correct?.includes(j + 1) ? `✓${o}` : o)).join(" / ")}` : ""}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm font-semibold">
          {t("Marks for each")}
          <input type="number" min={0.5} step={0.5} value={marks} onChange={(e) => setMarks(e.target.value)} className={`${smallInputClass} w-20`} />
        </label>
        <button
          type="button"
          disabled={pending || !parsed || parsed.drafts.length === 0 || parsed.problems.length > 0}
          onClick={() =>
            start(async () => {
              setMsg(undefined);
              const r = await addPastedQuestions(examId, sectionId, parsed!.drafts, Number(marks));
              if (r.error) setMsg({ error: r.added ? `${t("Added {n}", { n: r.added })}. ${r.error}` : r.error });
              else {
                setMsg({ ok: t("Added {n} questions to the paper and your question bank.", { n: r.added }) });
                setText("");
                router.refresh();
              }
            })
          }
          className={btn.primary}
        >
          {pending ? "…" : t("Add {n} questions", { n: parsed?.drafts.length ?? 0 })}
        </button>
      </div>
      <FormMessage state={msg} />
    </div>
  );
}

function BankPicker({ examId, sectionId, folders }: { examId: string; sectionId: string | null; folders: BankFolder[] }) {
  const t = useT();
  const [state, formAction] = useActionState(addFromBank, undefined);
  const [open, setOpen] = useState<string | null>(folders[0] ? String(folders[0].id) : null);
  if (folders.length === 0) return <p className="text-sm text-muted">{t("Your question bank has no other questions yet.")}</p>;
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="exam_id" value={examId} />
      <input type="hidden" name="section_id" value={sectionId ?? ""} />
      <ul className="flex flex-col gap-2">
        {folders.map((f) => {
          const key = String(f.id);
          const isOpen = open === key;
          return (
            <li key={key} className="rounded-xl border border-line">
              <div className="flex items-center justify-between gap-2 px-3 py-2">
                <button type="button" onClick={() => setOpen(isOpen ? null : key)} aria-expanded={isOpen} className="flex min-w-0 items-center gap-2 text-start font-semibold">
                  <span aria-hidden>📁</span>
                  <span className="truncate">{f.id ? f.name : t("No folder")}</span>
                  <span className="text-xs font-normal text-muted">({f.questions.length})</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    const box = e.currentTarget.closest("li");
                    box?.querySelectorAll<HTMLInputElement>("input[type=checkbox]").forEach((c) => (c.checked = true));
                    setOpen(key);
                  }}
                  className="shrink-0 text-xs font-semibold text-brand hover:underline"
                >
                  {t("Select all")}
                </button>
              </div>
              <ul className={`max-h-72 flex-col divide-y divide-line overflow-auto border-t border-line ${isOpen ? "flex" : "hidden"}`}>
                {f.questions.map((q) => (
                  <li key={q.id}>
                    <label className="flex cursor-pointer items-start gap-3 px-3 py-2 text-sm hover:bg-paper">
                      <input type="checkbox" name="question_id" value={q.id} className="mt-1 h-4 w-4 accent-brand" />
                      <span className="min-w-0">
                        <span className="line-clamp-2">
                          <MathText text={q.body} />
                        </span>
                        <span className="text-xs text-muted">{t(questionTypeLabel[q.type])}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm font-semibold">
          {t("Marks for each")}
          <input name="marks" type="number" min={0.5} step={0.5} defaultValue={1} className={`${smallInputClass} w-20`} />
        </label>
        <SubmitButton pendingText="…" className={btn.primary}>
          {t("Add selected")}
        </SubmitButton>
      </div>
      <p className="text-xs text-muted">{t("Creative questions keep the marks of their parts.")}</p>
      <FormMessage state={state} />
    </form>
  );
}

/* ---------- New section ---------- */

export function AddSectionForm({ examId, count }: { examId: string; count: number }) {
  const t = useT();
  const [state, formAction] = useActionState(addSection, undefined);
  const names = ["ক", "খ", "গ", "ঘ", "ঙ", "চ"];
  return (
    <form key={state?.at ?? 0} action={formAction} className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 print:hidden">
      <input type="hidden" name="exam_id" value={examId} />
      <p className="font-semibold">{t("New section")}</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input name="title" required maxLength={200} defaultValue={`${names[count] ?? count + 1} বিভাগ: `} aria-label={t("Section name")} className={inputClass} />
        <select name="kind" defaultValue="mixed" aria-label={t("Main question type")} className={`${inputClass} sm:w-56`}>
          <option value="creative">{t("Creative (CQ)")}</option>
          <option value="mcq">MCQ</option>
          <option value="short">{t("Short answer")}</option>
          <option value="mixed">{t("Mixed")}</option>
        </select>
        <SubmitButton pendingText="…" className={btn.primary}>
          {t("Add section")}
        </SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}
