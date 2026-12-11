"use client";
import { plural } from "@/lib/i18n";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icons";
import { MathText } from "@/components/math-text";
import { btn, inputClass, smallInputClass } from "@/components/ui";
import { questionTypeLabel } from "@/lib/results";
import {
  addAiQuestionsToSection,
  addAiSections,
  aiGenerateQuestions,
  aiReadPaper,
  aiSuggestMark,
  type AiDraft,
  type AiPdf,
  type AiSection,
} from "@/app/teacher/ai-actions";
import { readPdf } from "@/lib/pdf-pages";

const MAX_BYTES = 15 * 1024 * 1024;

// A draft without its "keep" tick
function strip(d: AiDraft & { keep: boolean }): AiDraft {
  const out: Partial<AiDraft & { keep: boolean }> = { ...d };
  delete out.keep;
  return out as AiDraft;
}

async function readFile(file: File): Promise<AiPdf> {
  const base64 = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(new Error("Could not read the file."));
    r.readAsDataURL(file);
  });
  const mime = file.type || "application/pdf";
  // For services other than Gemini: the PDF's text, and its pages as pictures if it is a scan
  if (mime === "application/pdf") {
    const { text, pages } = await readPdf(await file.arrayBuffer());
    return { name: file.name, mime, base64, text, pages };
  }
  return { name: file.name, mime, base64 };
}

function NoAi() {
  const t = useT();
  return (
    <p className="rounded-xl bg-marker/15 p-3 text-sm">
      {t("AI is not set up yet. The Super admin adds a key on the AI settings page.")}
    </p>
  );
}

function Busy({ text }: { text: string }) {
  return (
    <div role="status" className="flex items-center gap-3 rounded-xl bg-brand/5 p-4 text-sm font-semibold text-brand">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand border-t-transparent" aria-hidden />
      {text}
    </div>
  );
}

/* ---------- Check and edit AI drafts before adding ---------- */

function DraftList({ drafts, onChange }: { drafts: (AiDraft & { keep: boolean })[]; onChange: (d: (AiDraft & { keep: boolean })[]) => void }) {
  const t = useT();
  const set = (i: number, patch: Partial<AiDraft & { keep: boolean }>) => onChange(drafts.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  return (
    <ol className="flex flex-col gap-3">
      {drafts.map((d, i) => (
        <li key={i} className={`rounded-2xl border p-4 ${d.keep ? "border-line bg-surface" : "border-dashed border-line opacity-50"}`}>
          <div className="flex items-start gap-3">
            <input type="checkbox" checked={d.keep} onChange={(e) => set(i, { keep: e.target.checked })} aria-label={t("Keep this question")} className="mt-3 h-5 w-5 accent-brand" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-muted">
                  {i + 1}. {t(questionTypeLabel[d.type])}
                </span>
                {d.type === "creative" ? (
                  <span className="font-semibold">{plural(t, (d.parts ?? []).reduce((x, p) => x + p.marks, 0), "{n} mark", "{n} marks")}</span>
                ) : (
                  <label className="flex items-center gap-1 font-semibold text-muted">
                    {t("Marks")}
                    <input type="number" min={0.5} step={0.5} value={d.marks} onChange={(e) => set(i, { marks: Number(e.target.value) })} className={`${smallInputClass} h-8 w-16 text-sm`} />
                  </label>
                )}
              </div>
              <textarea value={d.body} onChange={(e) => set(i, { body: e.target.value })} rows={Math.min(6, Math.max(2, Math.ceil(d.body.length / 80)))} aria-label={t("Question")} className={`${inputClass} h-auto py-2 text-sm leading-relaxed`} />
              {d.options && (d.type === "mcq_single" || d.type === "mcq_multi") ? (
                <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {d.options.map((o, k) => {
                    const right = d.correct?.includes(k + 1);
                    return (
                      <li key={k} className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => set(i, { correct: d.type === "mcq_multi" ? (right ? d.correct!.filter((x) => x !== k + 1) : [...(d.correct ?? []), k + 1]) : [k + 1] })}
                          aria-pressed={right}
                          title={t("Right answer")}
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[1.5px] text-sm font-bold ${right ? "border-correct bg-correct text-white" : "border-line"}`}
                        >
                          {"কখগঘঙচ"[k]}
                        </button>
                        <input
                          value={o}
                          onChange={(e) => set(i, { options: d.options!.map((x, j) => (j === k ? e.target.value : x)) })}
                          aria-label={`${t("Option")} ${"কখগঘঙচ"[k]}`}
                          className={`${inputClass} h-9 text-sm`}
                        />
                      </li>
                    );
                  })}
                </ul>
              ) : null}
              {(d.type === "mcq_single" || d.type === "mcq_multi") && !(d.correct ?? []).length ? (
                <p className="text-xs font-semibold text-wrong">{t("Tap the letter of the right answer.")}</p>
              ) : null}
              {d.type === "true_false" ? (
                <div className="flex gap-2 text-sm">
                  {(d.options ?? []).map((o, k) => (
                    <button key={k} type="button" onClick={() => set(i, { correct: [k + 1] })} className={`h-8 rounded-lg border-[1.5px] px-3 font-semibold ${d.correct?.[0] === k + 1 ? "border-correct bg-correct text-white" : "border-line"}`}>
                      {o}
                    </button>
                  ))}
                </div>
              ) : null}
              {d.type === "short_answer" ? (
                <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                  {t("Accepted answers (separate with |)")}
                  <input value={(d.accepted ?? []).join(" | ")} onChange={(e) => set(i, { accepted: e.target.value.split("|").map((x) => x.trim()).filter(Boolean) })} className={`${inputClass} h-9 text-sm`} />
                </label>
              ) : null}
              {d.type === "creative" ? (
                <ol className="flex flex-col gap-1.5">
                  {(d.parts ?? []).map((p, k) => (
                    <li key={k} className="flex items-center gap-2">
                      <span className="w-6 shrink-0 font-bold">{p.label})</span>
                      <input value={p.text} onChange={(e) => set(i, { parts: d.parts!.map((x, j) => (j === k ? { ...x, text: e.target.value } : x)) })} aria-label={`${t("Part")} ${p.label}`} className={`${inputClass} h-9 text-sm`} />
                      <input type="number" min={0.5} step={0.5} value={p.marks} onChange={(e) => set(i, { parts: d.parts!.map((x, j) => (j === k ? { ...x, marks: Number(e.target.value) } : x)) })} aria-label={`${t("Marks for part")} ${p.label}`} className={`${smallInputClass} h-9 w-16 text-sm`} />
                    </li>
                  ))}
                </ol>
              ) : null}
              {d.type === "fill_blank" ? (
                <p className="text-xs text-muted">
                  <MathText text={d.body.replace(/\[\[(.+?)\]\]/g, "____ ($1)")} />
                </p>
              ) : null}
              {d.explanation ? <p className="text-xs text-muted">💡 {d.explanation}</p> : null}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

/* ---------- 47: AI writes questions for a section ---------- */

const GEN_TYPES: [string, string][] = [
  ["mcq_single", "MCQ"],
  ["creative", "Creative (CQ)"],
  ["short_answer", "Short answer"],
  ["fill_blank", "Fill in the blanks"],
  ["true_false", "True / False"],
  ["essay", "Written answer"],
];

export function AiGenerate({ examId, sectionId, defaultType, enabled }: { examId: string; sectionId: string | null; defaultType: string; enabled: boolean }) {
  const t = useT();
  const router = useRouter();
  const [topic, setTopic] = useState("");
  const [types, setTypes] = useState<string[]>([defaultType === "short_answer" ? "short_answer" : defaultType === "creative" ? "creative" : "mcq_single"]);
  const [count, setCount] = useState(5);
  const [difficulty, setDifficulty] = useState("medium");
  const [lang, setLang] = useState<"bn" | "en">("bn");
  const [file, setFile] = useState<File | null>(null);
  const [drafts, setDrafts] = useState<(AiDraft & { keep: boolean })[]>([]);
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});
  const [pending, start] = useTransition();
  if (!enabled) return <NoAi />;

  const generate = () =>
    start(async () => {
      setMsg({});
      if (file && file.size > MAX_BYTES) return setMsg({ error: t("The file must be 15 MB or smaller.") });
      const r = await aiGenerateQuestions({ topic, types, count, difficulty, lang, pdf: file ? await readFile(file) : null });
      if (r.error) setMsg({ error: r.error });
      else setDrafts((r.drafts ?? []).map((d) => ({ ...d, keep: true })));
    });
  const add = () =>
    start(async () => {
      const keep = drafts.filter((d) => d.keep).map(strip);
      const r = await addAiQuestionsToSection(examId, sectionId, keep);
      if (r.error) setMsg({ error: r.added ? `${t("Added {n}", { n: r.added })}. ${r.error}` : r.error });
      else {
        setMsg({ ok: t("Added {n} questions to the paper and your question bank.", { n: r.added }) });
        setDrafts([]);
        router.refresh();
      }
    });

  return (
    <div className="flex flex-col gap-4">
      {drafts.length === 0 ? (
        <>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            {t("Topic or chapter")}
            <textarea value={topic} onChange={(e) => setTopic(e.target.value)} rows={2} maxLength={2000} placeholder={t("e.g. Class 9 Physics, Chapter 2: Motion — velocity and acceleration")} className={`${inputClass} h-auto py-2`} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            {t("Or base the questions on a PDF / photo of a chapter")} <span className="font-normal text-muted">· {t("optional")}</span>
            <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm" />
          </label>
          <fieldset className="flex flex-wrap gap-2">
            <legend className="mb-1.5 text-sm font-semibold">{t("Question types")}</legend>
            {GEN_TYPES.map(([k, label]) => (
              <label key={k} className={`flex h-9 cursor-pointer items-center gap-2 rounded-lg border-[1.5px] px-3 text-sm font-semibold ${types.includes(k) ? "border-brand bg-brand/5" : "border-line"}`}>
                <input type="checkbox" className="accent-brand" checked={types.includes(k)} onChange={(e) => setTypes(e.target.checked ? [...types, k] : types.filter((x) => x !== k))} />
                {t(label)}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap items-end gap-4 text-sm font-semibold">
            <label className="flex flex-col gap-1">
              {t("How many")}
              <input type="number" min={1} max={30} value={count} onChange={(e) => setCount(Number(e.target.value))} className={`${smallInputClass} w-20`} />
            </label>
            <label className="flex flex-col gap-1">
              {t("Difficulty")}
              <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className={`${inputClass} w-36`}>
                <option value="easy">{t("Easy")}</option>
                <option value="medium">{t("Medium")}</option>
                <option value="hard">{t("Hard")}</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              {t("Language")}
              <select value={lang} onChange={(e) => setLang(e.target.value as "bn" | "en")} className={`${inputClass} w-32`}>
                <option value="bn">বাংলা</option>
                <option value="en">{t("English")}</option>
              </select>
            </label>
          </div>
          {pending ? <Busy text={t("The AI is writing the questions… (up to a minute)")} /> : null}
          <button type="button" disabled={pending || (!topic.trim() && !file) || types.length === 0} onClick={generate} className={`${btn.primary} self-start`}>
            ✨ {t("Write questions with AI")}
          </button>
        </>
      ) : (
        <>
          <p className="text-sm">{t("Check the questions. Fix anything that is wrong, untick the ones you don’t want, then add them.")}</p>
          <DraftList drafts={drafts} onChange={setDrafts} />
          {pending ? <Busy text={t("Adding…")} /> : null}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pending || !drafts.some((d) => d.keep)} onClick={add} className={btn.primary}>
              <Icon name="plus" size={18} />
              {t("Add {n} questions", { n: drafts.filter((d) => d.keep).length })}
            </button>
            <button type="button" disabled={pending} onClick={() => setDrafts([])} className={btn.secondary}>
              {t("Start again")}
            </button>
          </div>
        </>
      )}
      {msg.error ? (
        <p role="alert" className="text-sm font-medium text-wrong">
          {msg.error}
        </p>
      ) : msg.ok ? (
        <p role="status" className="text-sm font-medium text-correct">
          {msg.ok}
        </p>
      ) : null}
    </div>
  );
}

/* ---------- Point 6: a whole paper from a PDF ---------- */

export function PdfToPaper({ examId, enabled }: { examId: string; enabled: boolean }) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [sections, setSections] = useState<(Omit<AiSection, "questions"> & { questions: (AiDraft & { keep: boolean })[] })[]>([]);
  const [msg, setMsg] = useState<{ error?: string; ok?: string }>({});
  const [pending, start] = useTransition();

  const read = () =>
    start(async () => {
      setMsg({});
      if (!file) return;
      if (file.size > MAX_BYTES) return setMsg({ error: t("The file must be 15 MB or smaller.") });
      const r = await aiReadPaper(await readFile(file));
      if (r.error) setMsg({ error: r.error });
      else setSections((r.sections ?? []).map((s) => ({ ...s, questions: s.questions.map((q) => ({ ...q, keep: true })) })));
    });
  const add = () =>
    start(async () => {
      const payload = sections.map((s) => ({ ...s, questions: s.questions.filter((q) => q.keep).map(strip) }));
      const r = await addAiSections(examId, payload);
      if (r.error) setMsg({ error: r.added ? `${t("Added {n}", { n: r.added })}. ${r.error}` : r.error });
      else {
        setMsg({ ok: t("Added {n} questions to the paper and your question bank.", { n: r.added }) });
        setSections([]);
        setFile(null);
        setOpen(false);
        router.refresh();
      }
    });
  const total = sections.reduce((x, s) => x + s.questions.filter((q) => q.keep).length, 0);

  if (!open)
    return (
      <div className="flex flex-col gap-2">
        <button type="button" onClick={() => setOpen(true)} className={`${btn.secondary} self-start`}>
          📄 {t("Make this paper from a PDF")}
        </button>
        {msg.ok ? <p className="text-sm font-medium text-correct">{msg.ok}</p> : null}
      </div>
    );

  return (
    <div className="flex flex-col gap-4 rounded-3xl border-[1.5px] border-brand/40 bg-surface p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold">📄 {t("Question paper from a PDF")}</h2>
          <p className="mt-1 text-sm text-muted">
            {t("Upload a question paper (typed PDF, scan or photo). The AI reads every question in order, keeps the sections and marks, and you check it before adding.")}
          </p>
        </div>
        <button type="button" onClick={() => setOpen(false)} aria-label={t("Close")} className="h-9 w-9 shrink-0 rounded-lg text-muted hover:bg-mist">
          ✕
        </button>
      </div>
      {!enabled ? (
        <NoAi />
      ) : sections.length === 0 ? (
        <>
          <input type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm" aria-label={t("Question paper file")} />
          {pending ? <Busy text={t("The AI is reading the paper… (this can take 1–3 minutes)")} /> : null}
          <button type="button" disabled={pending || !file} onClick={read} className={`${btn.primary} self-start`}>
            ✨ {t("Read the paper")}
          </button>
        </>
      ) : (
        <>
          <p className="text-sm">{t("Check each section. Fix anything that is wrong, untick what you don’t want, then add everything to the paper.")}</p>
          {sections.map((s, i) => (
            <section key={i} className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5 border-b-2 border-ink/80 pb-2">
                <input value={s.title} onChange={(e) => setSections(sections.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} aria-label={t("Section name")} className={`${inputClass} h-10 font-display font-bold`} />
                <input value={s.instructions ?? ""} onChange={(e) => setSections(sections.map((x, j) => (j === i ? { ...x, instructions: e.target.value } : x)))} placeholder={t("Instructions")} aria-label={t("Instructions")} className={`${inputClass} h-9 text-sm`} />
              </div>
              <DraftList drafts={s.questions} onChange={(qs) => setSections(sections.map((x, j) => (j === i ? { ...x, questions: qs } : x)))} />
            </section>
          ))}
          {pending ? <Busy text={t("Adding…")} /> : null}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pending || total === 0} onClick={add} className={btn.primary}>
              <Icon name="plus" size={18} />
              {t("Add {n} questions", { n: total })}
            </button>
            <button type="button" disabled={pending} onClick={() => setSections([])} className={btn.secondary}>
              {t("Start again")}
            </button>
          </div>
        </>
      )}
      {msg.error ? (
        <p role="alert" className="text-sm font-medium text-wrong">
          {msg.error}
        </p>
      ) : null}
    </div>
  );
}

/* ---------- 48: AI suggests a mark; the teacher decides ---------- */

export function AiMarkButton({ attemptId, questionId, onUse }: { attemptId: string; questionId: string; onUse: (points: number, feedback: string) => void }) {
  const t = useT();
  const [pending, start] = useTransition();
  const [res, setRes] = useState<{ points?: number; feedback?: string; error?: string } | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() => start(async () => setRes(await aiSuggestMark(attemptId, questionId)))}
        className="inline-flex h-9 items-center gap-1.5 self-start rounded-lg px-3 text-sm font-semibold text-brand transition hover:bg-brand/10 disabled:opacity-60"
      >
        ✨ {pending ? t("AI is reading the answer…") : t("Suggest a mark with AI")}
      </button>
      {res?.error ? <p className="text-sm text-wrong">{res.error}</p> : null}
      {res && res.points !== undefined ? (
        <div className="flex flex-col gap-2 rounded-xl border border-brand/30 bg-brand/5 p-3 text-sm">
          <p>
            <span className="font-semibold">{t("AI suggests: {n}", { n: res.points })}</span>
            {res.feedback ? <span className="block text-muted">{res.feedback}</span> : null}
          </p>
          <button type="button" onClick={() => onUse(res.points!, res.feedback ?? "")} className="self-start text-sm font-semibold text-brand hover:underline">
            {t("Use this mark (you can still change it)")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
