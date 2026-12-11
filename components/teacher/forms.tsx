"use client";

import { useT } from "@/components/i18n";
import { PAPER_TEMPLATES } from "@/lib/paper-templates";
import { AiMarkButton } from "@/components/teacher/ai-tools";
import { useActionState, useState } from "react";
import { FormMessage, SubmitButton, useIsClient } from "@/components/client-bits";
import { Icon } from "@/components/icons";
import { btn, inputClass } from "@/components/ui";
import {
  addExamQuestions,
  createClass,
  createExam,
  allowNewAttempt,
  postAnnouncement,
  answerReviewRequest,
  duplicateExam,
  extendAttempt,
  saveFeedback,
  saveGrade,
  saveOverride,
  setResultsSchedule,
} from "@/app/teacher/actions";
import { examModeLabel, questionTypeLabel, type ExamMode, type QuestionType, type RubricLine } from "@/lib/results";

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
  const t = useT();
  const [state, formAction] = useActionState(createClass, undefined);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="class-name">{t("Class name")}</Label>
        <input id="class-name" name="name" required maxLength={120} placeholder={t("e.g. Physics · Grade 10")} className={inputClass} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="class-desc" hint={t("Optional")}>{t("Description")}</Label>
        <input id="class-desc" name="description" placeholder={t("Section, term or room")} className={inputClass} />
      </div>
      <FormMessage state={state} />
      <SubmitButton pendingText={t("Creating…")} className={btn.primary}>
        <Icon name="plus" size={18} />
        {t("Create class")}</SubmitButton>
    </form>
  );
}

/* ---------- Create exam ---------- */

// datetime-local gives local time without a zone; convert to ISO in the browser
function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function DateTimeField({
  id,
  name,
  label,
  value,
  onChange,
  required = true,
}: {
  id: string;
  name: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
}) {
  const iso = value ? new Date(value).toISOString() : "";
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <input id={id} type="datetime-local" required={required} value={value} onChange={(e) => onChange(e.target.value)} className={inputClass} />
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
  const t = useT();
  const [state, formAction] = useActionState(createExam, undefined);
  const [template, setTemplate] = useState("board");
  const tpl = PAPER_TEMPLATES.find((x) => x.id === template);
  const isClient = useIsClient();
  const [startsInput, setStarts] = useState<string | null>(null);
  const [endsInput, setEnds] = useState<string | null>(null);
  const defaults = isClient && (startsInput === null || endsInput === null) ? defaultSchedule() : null;
  const starts = startsInput ?? defaults?.starts ?? "";
  const ends = endsInput ?? defaults?.ends ?? "";

  return (
    <form action={formAction} className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-semibold">{t("1. Pick a question paper layout")}</legend>
        <input type="hidden" name="template" value={template} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {PAPER_TEMPLATES.map((x) => (
            <button
              key={x.id}
              type="button"
              aria-pressed={template === x.id}
              onClick={() => setTemplate(x.id)}
              className={`flex flex-col items-start gap-1 rounded-2xl border-2 p-4 text-start transition ${
                template === x.id ? "border-brand bg-brand/5" : "border-line bg-surface hover:border-ink/40"
              }`}
            >
              <span className="font-semibold">{t(x.name)}</span>
              <span className="text-xs text-muted">{t(x.description)}</span>
              {x.sections.length > 0 ? (
                <span className="mt-2 flex flex-col gap-0.5 text-xs">
                  {x.sections.map((sec) => (
                    <span key={sec.title} className="truncate">
                      • {sec.title}
                    </span>
                  ))}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </fieldset>
      <p className="text-sm font-semibold">{t("2. Exam details")}</p>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="e-title">{t("Exam name")}</Label>
          <input id="e-title" name="title" required maxLength={200} placeholder={t("e.g. Half Yearly Examination 2026")} className={inputClass} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="e-subject">{t("Subject")}</Label>
          <input id="e-subject" name="subject" maxLength={120} placeholder={t("e.g. Physics")} className={inputClass} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="e-class">{t("Class")}</Label>
          <select id="e-class" name="class_id" required defaultValue={classes[0]?.id ?? ""} className={inputClass}>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <DateTimeField id="e-start" name="starts_at" label={t("Opens at")} value={starts} onChange={setStarts} />
        <DateTimeField id="e-end" name="ends_at" label={t("Closes at")} value={ends} onChange={setEnds} />
        <div className="flex flex-col gap-2">
          <Label htmlFor="e-duration" hint={t("Each student’s timer once they start")}>{t("Time (minutes)")}</Label>
          <input key={template} id="e-duration" name="duration_minutes" type="number" min={1} max={600} defaultValue={tpl?.minutes ?? 30} required className={inputClass} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="e-neg" hint={t("Marks taken off for each wrong answer (0 = none)")}>{t("Negative marking")}</Label>
          <input id="e-neg" name="negative_mark" type="number" min={0} step={0.25} defaultValue={0} className={inputClass} />
        </div>
      </div>
      <details className="group rounded-2xl border border-line px-4 py-3">
        <summary className="cursor-pointer text-sm font-semibold text-muted select-none group-open:mb-4">
          {t("More settings (exam type, shuffling, anti-cheating, certificate)")}
        </summary>
        <div className="flex flex-col gap-5">
          <ExamModeFields />
          <ExamOptionFields />
          <label className="flex cursor-pointer items-center gap-3 text-sm font-semibold">
            <input key={template} type="checkbox" name="shuffle_questions" defaultChecked={tpl?.shuffle ?? false} className="h-5 w-5 accent-brand" />
            {t("Shuffle question order for each student")}</label>
          <label className="flex cursor-pointer items-center gap-3 text-sm font-semibold">
            <input type="checkbox" name="auto_publish" className="h-5 w-5 accent-brand" />
            {t("Publish results automatically when the exam closes")}</label>
        </div>
      </details>
      <FormMessage state={state} />
      <SubmitButton pendingText="…" className={`${btn.primary} self-start`}>
        {t("Create exam and write questions")}
        <Icon name="arrow" size={18} />
      </SubmitButton>
    </form>
  );
}

/* ---------- Exam mode and question count ---------- */

const MODE_HINT: Record<ExamMode, string> = {
  standard: "A normal exam. Results show when you publish them.",
  practice: "Students check each answer and see the right answer and explanation straight away. Results show as soon as they submit.",
  adaptive: "One question at a time with no going back. After a right answer the next question is harder; after a wrong one, easier. Set difficulty on your questions.",
};

function ExamModeFields() {
  const t = useT();
  const [mode, setMode] = useState<ExamMode>("standard");
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div className="flex flex-col gap-2">
        <Label htmlFor="e-mode">{t("Exam type")}</Label>
        <select id="e-mode" name="mode" value={mode} onChange={(e) => setMode(e.target.value as ExamMode)} className={inputClass}>
          {(Object.keys(examModeLabel) as ExamMode[]).map((m) => (
            <option key={m} value={m}>
              {examModeLabel[m]}
            </option>
          ))}
        </select>
        <span className="text-xs text-muted">{MODE_HINT[mode]}</span>
      </div>
      <div className="flex flex-col gap-2">
        <Label
          htmlFor="e-count"
          hint={
            mode === "adaptive"
              ? t("How many questions each student answers. Empty = all.")
              : t("Each student gets this many questions picked at random from the exam’s list. Empty = all.")
          }
        >
          {t("Questions per student")}</Label>
        <input id="e-count" name="question_count" type="number" min={1} placeholder={t("All")} className={inputClass} />
      </div>
    </div>
  );
}

/* ---------- Fair play, leaderboard, certificate ---------- */

function ExamOptionFields() {
  const t = useT();
  const [cert, setCert] = useState(false);
  const opt = (name: string, label: string, hint: string) => (
    <label className="flex cursor-pointer items-start gap-3 text-sm">
      <input type="checkbox" name={name} className="mt-0.5 h-5 w-5 shrink-0 accent-brand" />
      <span>
        <span className="font-semibold">{label}</span>
        <span className="block text-xs text-muted">{hint}</span>
      </span>
    </label>
  );
  return (
    <fieldset className="flex flex-col gap-3 rounded-2xl bg-paper p-4">
      <legend className="sr-only">{t("Exam options")}</legend>
      {opt("block_copy", "Block copy and paste", "Students can’t copy questions or paste answers; tries are recorded.")}
      {opt("lock_device", "One device only", "The exam can only be answered on the device it was started on. You can unlock it for a student.")}
      {opt("webcam", "Webcam snapshots", "With the student’s permission, a small photo is taken about once a minute. Only you can see them.")}
      {opt("show_leaderboard", "Show a leaderboard", "When results are out, students see the top 10 (names and scores).")}
      <label className="flex cursor-pointer items-start gap-3 text-sm">
        <input type="checkbox" name="certificate" checked={cert} onChange={(e) => setCert(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-brand" />
        <span className="flex flex-1 flex-wrap items-center gap-2">
          <span>
            <span className="font-semibold">{t("Certificate with QR code")}</span>
            <span className="block text-xs text-muted">{t("Students who reach the pass mark can download a certificate anyone can verify.")}</span>
          </span>
          {cert ? (
            <span className="flex items-center gap-2">
              <span className="text-xs font-semibold">{t("Pass mark")}</span>
              <input name="certificate_min_percent" type="number" min={0} max={100} defaultValue={50} className="h-9 w-20 rounded-lg border-[1.5px] border-line bg-surface px-2" aria-label={t("Pass mark percent")} />
              <span className="text-xs">%</span>
            </span>
          ) : null}
        </span>
      </label>
    </fieldset>
  );
}

/* ---------- Add questions to an exam ---------- */

export function AddQuestionsForm({
  examId,
  bank,
}: {
  examId: string;
  bank: { id: string; body: string; topic: string | null; type: QuestionType }[];
}) {
  const t = useT();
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
        placeholder={t("Search your questions…")}
        aria-label={t("Search your questions")}
        className={inputClass}
      />
      <div className="flex max-h-80 flex-col gap-2 overflow-y-auto pe-1">
        {shown.map((q) => (
          <label
            key={q.id}
            className="flex cursor-pointer items-start gap-3 rounded-xl border-[1.5px] border-line p-3 transition has-checked:border-brand has-checked:bg-brand/5"
          >
            <input type="checkbox" name="question_id" value={q.id} className="mt-0.5 h-5 w-5 shrink-0 accent-brand" />
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 text-sm font-medium">{q.body}</span>
              <span className="mt-1 block text-xs text-muted">
                {t(questionTypeLabel[q.type])}
                {q.topic ? ` · ${q.topic}` : ""}
              </span>
            </span>
          </label>
        ))}
        {shown.length === 0 ? <p className="py-6 text-center text-sm text-muted">{t("No matching questions.")}</p> : null}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex w-32 flex-col gap-2">
          <Label htmlFor="add-marks">{t("Marks each")}</Label>
          <input id="add-marks" name="marks" type="number" min={0.25} step={0.25} defaultValue={1} className={inputClass} />
        </div>
        <SubmitButton pendingText={t("Adding…")} className={btn.primary}>
          <Icon name="plus" size={18} />
          {t("Add selected")}</SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

/* ---------- Results: automatic publish time ---------- */

export function ResultsScheduleForm({ examId, endsAt, publishAt }: { examId: string; endsAt: string; publishAt: string | null }) {
  const t = useT();
  const [state, formAction] = useActionState(setResultsSchedule, undefined);
  const isClient = useIsClient();
  const [input, setInput] = useState<string | null>(null);
  const value = input ?? (isClient ? toLocalInput(new Date(publishAt ?? endsAt)) : "");

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="exam_id" value={examId} />
      <input type="hidden" name="ends_at" value={endsAt} />
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1">
          <DateTimeField id={`pub-${examId}`} name="publish_at" label={t("Publish automatically at")} value={value} onChange={setInput} />
        </div>
        <SubmitButton pendingText={t("Saving…")} className={btn.secondary}>
          {publishAt ? t("Update time") : t("Schedule")}
        </SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

/* ---------- Duplicate an exam ---------- */

export function DuplicateExamForm({
  examId,
  title,
  classId,
  classes,
  durationMinutes,
}: {
  examId: string;
  title: string;
  classId: string;
  classes: { id: string; name: string }[];
  durationMinutes: number;
}) {
  const t = useT();
  const [state, formAction] = useActionState(duplicateExam, undefined);
  const isClient = useIsClient();
  const [startsInput, setStarts] = useState<string | null>(null);
  const [endsInput, setEnds] = useState<string | null>(null);
  const defaults = isClient && (startsInput === null || endsInput === null) ? defaultSchedule() : null;
  const starts = startsInput ?? defaults?.starts ?? "";
  const ends = endsInput ?? defaults?.ends ?? "";

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="exam_id" value={examId} />
      <p className="text-sm text-muted">
        {t("Copies the settings (")}{durationMinutes} {t("min, negative marking, shuffle) and every question. Submissions are not copied.")}</p>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`dup-title-${examId}`}>{t("Title of the copy")}</Label>
          <input id={`dup-title-${examId}`} name="title" required maxLength={200} defaultValue={`${title} (copy)`} className={inputClass} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`dup-class-${examId}`}>{t("Class")}</Label>
          <select id={`dup-class-${examId}`} name="class_id" defaultValue={classId} className={inputClass}>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <DateTimeField id={`dup-start-${examId}`} name="starts_at" label={t("Opens at")} value={starts} onChange={setStarts} />
        <DateTimeField id={`dup-end-${examId}`} name="ends_at" label={t("Closes at")} value={ends} onChange={setEnds} />
      </div>
      <FormMessage state={state} />
      <SubmitButton pendingText={t("Copying…")} className={`${btn.primary} self-start`}>
        <Icon name="copy" size={18} />
        {t("Create copy")}</SubmitButton>
    </form>
  );
}

/* ---------- Teacher comment on an attempt ---------- */

export function FeedbackForm({ attemptId, comment }: { attemptId: string; comment: string }) {
  const t = useT();
  const [state, formAction] = useActionState(saveFeedback, undefined);
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="attempt_id" value={attemptId} />
      <label htmlFor={`fb-${attemptId}`} className="sr-only">
        {t("Comment for the student")}</label>
      <textarea
        id={`fb-${attemptId}`}
        name="comment"
        rows={4}
        maxLength={2000}
        defaultValue={comment}
        placeholder={t("e.g. Good work on motion. Revise the questions on acceleration.")}
        className={`${inputClass} h-auto py-3 leading-relaxed`}
      />
      <p className="text-xs text-muted">{t("The student sees this with their result. Leave it empty and save to remove it.")}</p>
      <FormMessage state={state} />
      <SubmitButton pendingText={t("Saving…")} className={`${btn.primary} self-start`}>
        {t("Save comment")}</SubmitButton>
    </form>
  );
}

/* ---------- Marking one answer ---------- */

export function GradeForm({
  attemptId,
  questionId,
  marks,
  rubric,
  points,
  comment,
  rubricScores,
  manual,
  aiEnabled = false,
}: {
  attemptId: string;
  questionId: string;
  marks: number;
  rubric: RubricLine[] | null;
  points: number | null;
  comment: string | null;
  rubricScores: number[] | null;
  manual: boolean; // true when the teacher already set the mark
  aiEnabled?: boolean; // show "Suggest a mark with AI"
}) {
  const t = useT();
  const [note, setNote] = useState(comment ?? "");
  const [state, formAction] = useActionState(saveGrade, undefined);
  const lines = rubric ?? [];
  const rubricMax = lines.reduce((s, r) => s + r.points, 0);
  const [scores, setScores] = useState<number[]>(() => lines.map((_, i) => rubricScores?.[i] ?? 0));
  const fromRubric = rubricMax > 0 ? Math.round((marks * scores.reduce((s, x) => s + x, 0) * 100) / rubricMax) / 100 : null;
  const [typed, setTyped] = useState<string | null>(null);
  const value = typed ?? (fromRubric !== null && lines.length > 0 ? String(fromRubric) : manual && points !== null ? String(points) : "");

  return (
    <form action={formAction} className="flex flex-col gap-3 rounded-2xl bg-paper p-4">
      <input type="hidden" name="attempt_id" value={attemptId} />
      <input type="hidden" name="question_id" value={questionId} />
      <input type="hidden" name="rubric_scores" value={lines.length ? JSON.stringify(scores) : ""} />
      {lines.length > 0 ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-xs font-semibold tracking-wide text-muted uppercase">{t("Rubric")}</legend>
          {lines.map((r, i) => (
            <label key={i} className="flex items-center justify-between gap-3 text-sm">
              <span>{r.criterion}</span>
              <span className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  max={r.points}
                  step={0.5}
                  value={scores[i]}
                  onChange={(e) => {
                    setTyped(null);
                    setScores(scores.map((x, j) => (j === i ? Math.min(r.points, Math.max(0, Number(e.target.value) || 0)) : x)));
                  }}
                  className="h-9 w-20 rounded-lg border-[1.5px] border-line bg-surface px-2 text-end"
                  aria-label={t("{x}, out of {n}", { x: r.criterion, n: r.points })}
                />
                <span className="w-10 text-xs text-muted">/ {r.points}</span>
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
          {t("Marks (out of")}{" "}{marks})
          <input
            name="points"
            type="number"
            min={0}
            max={marks}
            step={0.25}
            value={value}
            onChange={(e) => setTyped(e.target.value)}
            placeholder={points !== null ? `Auto: ${points}` : "–"}
            className="h-10 w-28 rounded-xl border-[1.5px] border-line bg-surface px-3 text-base text-ink"
          />
        </label>
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs font-semibold text-muted">
          {t("Comment for the student")}<input name="comment" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder={t("Optional")} className="h-10 rounded-xl border-[1.5px] border-line bg-surface px-3 text-sm text-ink" />
        </label>
        <SubmitButton pendingText={t("Saving…")} className={`${btn.primary} h-10`}>
          {t("Save mark")}</SubmitButton>
      </div>
      {aiEnabled ? (
        <AiMarkButton
          attemptId={attemptId}
          questionId={questionId}
          onUse={(p, fb) => {
            setTyped(String(p));
            if (!note.trim()) setNote(fb.slice(0, 2000));
          }}
        />
      ) : null}
      {manual ? <p className="text-xs text-muted">{t("Clear the marks box and save to go back to the automatic mark.")}</p> : null}
      <FormMessage state={state} />
    </form>
  );
}

/* ---------- Extra time for a student who is writing now ---------- */

export function ExtendForm({ attemptId }: { attemptId: string }) {
  const t = useT();
  const [state, formAction] = useActionState(extendAttempt, undefined);
  return (
    <form action={formAction} className="flex flex-col gap-2">
      <input type="hidden" name="attempt_id" value={attemptId} />
      <div className="flex items-end gap-2">
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
          {t("Extra minutes")}<input name="minutes" type="number" min={1} max={600} defaultValue={10} className="h-10 w-24 rounded-xl border-[1.5px] border-line bg-surface px-3 text-base text-ink" />
        </label>
        <SubmitButton pendingText={t("Adding…")} className={`${btn.secondary} h-10`}>
          {t("Add time")}</SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

/* ---------- Let a student take the exam again ---------- */

export function NewAttemptForm({ attemptId, needsTime }: { attemptId: string; needsTime: boolean }) {
  const t = useT();
  const [state, formAction] = useActionState(allowNewAttempt, undefined);
  const [closes, setCloses] = useState("");
  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (!window.confirm("Let this student take the exam again? This attempt is kept in their history.")) e.preventDefault();
      }}
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="attempt_id" value={attemptId} />
      {needsTime ? (
        <DateTimeField id={`retake-${attemptId}`} name="closes_at" label={t("Open for this student until")} value={closes} onChange={setCloses} />
      ) : (
        <input type="hidden" name="closes_at" value="" />
      )}
      <SubmitButton pendingText={t("Saving…")} className={`${btn.secondary} self-start`}>
        {t("Allow a new attempt")}</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

/* ---------- Extra time / late access for one student ---------- */

export function OverrideForm({ examId, students }: { examId: string; students: { id: string; name: string }[] }) {
  const t = useT();
  const [state, formAction] = useActionState(saveOverride, undefined);
  const [closes, setCloses] = useState("");
  return (
    <form action={formAction} className="flex flex-col gap-3" key={state?.at ?? 0}>
      <input type="hidden" name="exam_id" value={examId} />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_140px]">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`ov-student-${examId}`}>{t("Student")}</Label>
          <select id={`ov-student-${examId}`} name="student_id" required defaultValue="" className={inputClass}>
            <option value="" disabled>
              {t("Choose…")}</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`ov-extra-${examId}`}>{t("Extra minutes")}</Label>
          <input id={`ov-extra-${examId}`} name="extra_minutes" type="number" min={0} max={600} defaultValue={0} className={inputClass} />
        </div>
      </div>
      <DateTimeField id={`ov-close-${examId}`} name="closes_at" label={t("Can still start until (optional)")} value={closes} onChange={setCloses} required={false} />
      <FormMessage state={state} />
      <SubmitButton pendingText={t("Saving…")} className={`${btn.secondary} self-start`}>
        {t("Save for this student")}</SubmitButton>
    </form>
  );
}

/* ---------- Reply to a review request ---------- */

export function ReviewReplyForm({ requestId }: { requestId: string }) {
  const t = useT();
  const [state, formAction] = useActionState(answerReviewRequest, undefined);
  return (
    <form action={formAction} className="flex flex-col gap-2">
      <input type="hidden" name="request_id" value={requestId} />
      <input name="reply" maxLength={1000} placeholder={t("Reply to the student (optional)")} aria-label={t("Reply to the student")} className={`${inputClass} h-10 text-sm`} />
      <div className="flex flex-wrap gap-2">
        <button type="submit" name="status" value="accepted" className={`${btn.primary} h-9`}>
          {t("Accept")}</button>
        <button type="submit" name="status" value="rejected" className={`${btn.secondary} h-9`}>
          {t("Decline")}</button>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

/* ---------- Class announcement ---------- */

export function AnnouncementForm({ classId }: { classId: string }) {
  const t = useT();
  const [state, formAction] = useActionState(postAnnouncement, undefined);
  return (
    <form action={formAction} className="flex flex-col gap-3" key={state?.at ?? 0}>
      <input type="hidden" name="class_id" value={classId} />
      <label htmlFor={`ann-title-${classId}`} className="sr-only">
        {t("Title")}</label>
      <input id={`ann-title-${classId}`} name="title" required maxLength={200} placeholder={t("Title, e.g. Test moved to Monday")} className={inputClass} />
      <label htmlFor={`ann-body-${classId}`} className="sr-only">
        {t("Message")}</label>
      <textarea id={`ann-body-${classId}`} name="body" rows={3} maxLength={5000} placeholder={t("Message (optional)")} className={`${inputClass} h-auto py-3`} />
      <FormMessage state={state} />
      <SubmitButton pendingText={t("Posting…")} className={`${btn.primary} self-start`}>
        {t("Post to the class")}</SubmitButton>
    </form>
  );
}
