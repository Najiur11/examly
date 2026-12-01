"use client";

import { useActionState, useState } from "react";
import { FormMessage, SubmitButton, useIsClient } from "@/components/client-bits";
import { Icon } from "@/components/icons";
import { btn, inputClass } from "@/components/ui";
import { addExamQuestions, createClass, createExam, createQuestion } from "@/app/teacher/actions";

function Label({ htmlFor, children, hint }: { htmlFor: string; children: React.ReactNode; hint?: string }) {
  return (
    <label htmlFor={htmlFor} className="flex flex-col gap-0.5 text-sm font-semibold">
      {children}
      {hint ? <span className="text-xs font-normal text-muted">{hint}</span> : null}
    </label>
  );
}

/* ---------- Create class ---------- */

export function CreateClassForm() {
  const [state, formAction] = useActionState(createClass, undefined);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="class-name">Class name</Label>
        <input id="class-name" name="name" required maxLength={120} placeholder="e.g. Physics · Grade 10" className={inputClass} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="class-desc" hint="Optional">Description</Label>
        <input id="class-desc" name="description" placeholder="Section, term or room" className={inputClass} />
      </div>
      <FormMessage state={state} />
      <SubmitButton pendingText="Creating…" className={btn.primary}>
        <Icon name="plus" size={18} />
        Create class
      </SubmitButton>
    </form>
  );
}

/* ---------- Create question ---------- */

export function CreateQuestionForm() {
  const [state, formAction] = useActionState(createQuestion, undefined);
  return (
    <form action={formAction} className="flex flex-col gap-5">
      {/* A new key after each save resets the option fields */}
      <QuestionFields key={state?.at ?? 0} />
      <FormMessage state={state} />
      <SubmitButton pendingText="Saving…" className={btn.primary}>
        <Icon name="plus" size={18} />
        Save question
      </SubmitButton>
    </form>
  );
}

function QuestionFields() {
  const [options, setOptions] = useState<string[]>(["", "", "", ""]);
  const [correct, setCorrect] = useState(1);
  const letters = "ABCDEF";

  return (
    <>
      <div className="flex flex-col gap-2">
        <Label htmlFor="q-body">Question</Label>
        <textarea
          id="q-body"
          name="body"
          required
          rows={3}
          placeholder="e.g. A ball is dropped from rest. How fast is it moving after 2 seconds? (g = 9.8 m/s²)"
          className={`${inputClass} h-auto py-3 leading-relaxed`}
        />
      </div>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-semibold">
          Options <span className="font-normal text-muted">· select the correct one</span>
        </legend>
        {options.map((value, i) => (
          <div key={i} className="flex items-center gap-2 sm:gap-3">
            <label
              className={`flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border-[1.5px] text-sm font-bold transition ${
                correct === i + 1 ? "border-correct bg-correct text-white" : "border-line bg-white text-muted hover:border-ink"
              }`}
            >
              <input
                type="radio"
                name="correct"
                value={i + 1}
                checked={correct === i + 1}
                onChange={() => setCorrect(i + 1)}
                className="sr-only"
              />
              <span className="sr-only">Mark option {letters[i]} as correct</span>
              {correct === i + 1 ? <Icon name="check" size={18} /> : letters[i]}
            </label>
            <input
              name="option"
              value={value}
              onChange={(e) => setOptions(options.map((o, j) => (j === i ? e.target.value : o)))}
              placeholder={`Option ${letters[i]}`}
              aria-label={`Option ${letters[i]}`}
              className={inputClass}
            />
            {options.length > 2 ? (
              <button
                type="button"
                onClick={() => {
                  setOptions(options.filter((_, j) => j !== i));
                  if (correct === i + 1) setCorrect(1);
                  else if (correct > i + 1) setCorrect(correct - 1);
                }}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted transition hover:bg-wrong/10 hover:text-wrong"
                aria-label={`Remove option ${letters[i]}`}
              >
                <Icon name="trash" size={18} />
              </button>
            ) : null}
          </div>
        ))}
        {options.length < 6 ? (
          <button
            type="button"
            onClick={() => setOptions([...options, ""])}
            className="inline-flex h-10 items-center gap-2 self-start rounded-xl px-3 text-sm font-semibold text-brand transition hover:bg-brand/10"
          >
            <Icon name="plus" size={16} />
            Add option
          </button>
        ) : null}
      </fieldset>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="q-topic" hint="Optional, helps you find it later">Topic</Label>
          <input id="q-topic" name="topic" placeholder="e.g. Motion" className={inputClass} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="q-diff" hint="Optional">Difficulty</Label>
          <select id="q-diff" name="difficulty" defaultValue="" className={inputClass}>
            <option value="">Not set</option>
            <option value="1">1 · Very easy</option>
            <option value="2">2 · Easy</option>
            <option value="3">3 · Medium</option>
            <option value="4">4 · Hard</option>
            <option value="5">5 · Very hard</option>
          </select>
        </div>
      </div>
    </>
  );
}

/* ---------- Create exam ---------- */

// datetime-local gives local time without a zone; convert to ISO in the browser
function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function DateTimeField({ id, name, label, value, onChange }: { id: string; name: string; label: string; value: string; onChange: (v: string) => void }) {
  const iso = value ? new Date(value).toISOString() : "";
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <input id={id} type="datetime-local" required value={value} onChange={(e) => onChange(e.target.value)} className={inputClass} />
      <input type="hidden" name={name} value={iso} />
    </div>
  );
}

// Sensible defaults: opens at the next full hour, closes a day later
function defaultSchedule() {
  const s = new Date();
  s.setMinutes(0, 0, 0);
  s.setHours(s.getHours() + 1);
  const e = new Date(s.getTime() + 24 * 60 * 60 * 1000);
  return { starts: toLocalInput(s), ends: toLocalInput(e) };
}

export function CreateExamForm({ classes }: { classes: { id: string; name: string }[] }) {
  const [state, formAction] = useActionState(createExam, undefined);
  const isClient = useIsClient();
  const [startsInput, setStarts] = useState<string | null>(null);
  const [endsInput, setEnds] = useState<string | null>(null);
  const defaults = isClient && (startsInput === null || endsInput === null) ? defaultSchedule() : null;
  const starts = startsInput ?? defaults?.starts ?? "";
  const ends = endsInput ?? defaults?.ends ?? "";

  return (
    <form action={formAction} className="flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="e-title">Exam title</Label>
          <input id="e-title" name="title" required maxLength={200} placeholder="e.g. Chapter 3 · Motion quiz" className={inputClass} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="e-class">Class</Label>
          <select id="e-class" name="class_id" required defaultValue={classes[0]?.id ?? ""} className={inputClass}>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <DateTimeField id="e-start" name="starts_at" label="Opens at" value={starts} onChange={setStarts} />
        <DateTimeField id="e-end" name="ends_at" label="Closes at" value={ends} onChange={setEnds} />
        <div className="flex flex-col gap-2">
          <Label htmlFor="e-duration" hint="Each student’s timer once they start">Time limit (minutes)</Label>
          <input id="e-duration" name="duration_minutes" type="number" min={1} max={600} defaultValue={30} required className={inputClass} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="e-neg" hint="Marks taken off for each wrong answer (0 = none)">Negative marking</Label>
          <input id="e-neg" name="negative_mark" type="number" min={0} step={0.25} defaultValue={0} className={inputClass} />
        </div>
      </div>
      <label className="flex cursor-pointer items-center gap-3 text-sm font-semibold">
        <input type="checkbox" name="shuffle_questions" defaultChecked className="h-5 w-5 accent-brand" />
        Shuffle question order for each student
      </label>
      <FormMessage state={state} />
      <SubmitButton pendingText="Creating…" className={btn.primary}>
        Create exam and add questions
        <Icon name="arrow" size={18} />
      </SubmitButton>
    </form>
  );
}

/* ---------- Add questions to an exam ---------- */

export function AddQuestionsForm({
  examId,
  bank,
}: {
  examId: string;
  bank: { id: string; body: string; topic: string | null }[];
}) {
  const [state, formAction] = useActionState(addExamQuestions, undefined);
  const [filter, setFilter] = useState("");
  const shown = bank.filter((q) => (q.body + " " + (q.topic ?? "")).toLowerCase().includes(filter.toLowerCase()));

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="exam_id" value={examId} />
      <input
        type="search"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="Search your questions…"
        aria-label="Search your questions"
        className={inputClass}
      />
      <div className="flex max-h-80 flex-col gap-2 overflow-y-auto pr-1">
        {shown.map((q) => (
          <label
            key={q.id}
            className="flex cursor-pointer items-start gap-3 rounded-xl border-[1.5px] border-line p-3 transition has-checked:border-brand has-checked:bg-brand/5"
          >
            <input type="checkbox" name="question_id" value={q.id} className="mt-0.5 h-5 w-5 shrink-0 accent-brand" />
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 text-sm font-medium">{q.body}</span>
              {q.topic ? <span className="mt-1 block text-xs text-muted">{q.topic}</span> : null}
            </span>
          </label>
        ))}
        {shown.length === 0 ? <p className="py-6 text-center text-sm text-muted">No matching questions.</p> : null}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex w-32 flex-col gap-2">
          <Label htmlFor="add-marks">Marks each</Label>
          <input id="add-marks" name="marks" type="number" min={0.25} step={0.25} defaultValue={1} className={inputClass} />
        </div>
        <SubmitButton pendingText="Adding…" className={btn.primary}>
          <Icon name="plus" size={18} />
          Add selected
        </SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}
