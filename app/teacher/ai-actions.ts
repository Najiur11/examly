"use server";

import { getT } from "@/lib/i18n-server";
import { isDemoEmail } from "@/lib/demo";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { AiError, askAiJson, type AiInput } from "@/lib/ai";
import { toSavePayload, CQ_LABELS, type QuestionDraft } from "@/lib/question-input";
import { toReviewItems } from "@/lib/results";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_PDF = 15 * 1024 * 1024;

export type AiDraft = QuestionDraft & { marks: number };
export type AiSection = { title: string; instructions: string | null; kind: "creative" | "mcq" | "short" | "mixed"; questions: AiDraft[] };
// The uploaded file; for PDFs the browser also sends the text and the pages as pictures (for non-Gemini services)
export type AiPdf = { name: string; mime: string; base64: string; text?: string; pages?: string[] };

async function teacher() {
  const supabase = await db();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: p } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (p?.role !== "teacher") throw new AiError("Teachers only.");
  if (isDemoEmail(user.email)) throw new AiError("AI is turned off in the demo. Create your own account and add a free key to try it.");
  return supabase;
}

function withFile(prompt: string, pdf: AiPdf | null | undefined): AiInput {
  if (!pdf) return { prompt };
  if (!["application/pdf", "image/png", "image/jpeg", "image/webp"].includes(pdf.mime)) throw new AiError("Upload a PDF or a photo (PNG, JPG, WebP).");
  if (pdf.base64.length * 0.75 > MAX_PDF) throw new AiError("The file must be 15 MB or smaller.");
  return {
    prompt,
    file: { mime: pdf.mime, base64: pdf.base64 },
    fileText: typeof pdf.text === "string" ? pdf.text.slice(0, 200_000) : undefined,
    pages: Array.isArray(pdf.pages) ? pdf.pages.slice(0, 15).filter((p) => typeof p === "string" && p.length < 3_000_000) : undefined,
  };
}

const FORMAT = `Answer with JSON only, in exactly this shape:
{"sections":[{"title":string,"instructions":string|null,"kind":"creative"|"mcq"|"short"|"mixed",
  "questions":[{"type":"mcq_single"|"mcq_multi"|"true_false"|"short_answer"|"fill_blank"|"creative"|"essay",
    "text":string,
    "options":[string],          // mcq_single, mcq_multi: 2–6 options, WITHOUT labels like ক) or a)
    "correct":[number],          // mcq and true_false: 1-based number(s) of the right option(s); [] if unknown
    "answers":[string],          // short_answer: accepted answers
    "parts":[{"label":string,"text":string,"marks":number}],  // creative: the parts ক খ গ ঘ
    "marks":number,
    "explanation":string|null}]}]}
Rules:
- "text" is the question (for creative questions: the stem / উদ্দীপক only).
- fill_blank: put each answer inside double brackets in "text", e.g. "ঢাকা [[বাংলাদেশের]] রাজধানী".
- true_false: "text" is the statement; "correct" is [1] for true or [2] for false.
- Keep maths as LaTeX between $ signs, e.g. $x^2$.
- Keep the original language and wording exactly; do not translate.`;

// Turn Gemini's JSON into sections of drafts the teacher can check
function toSections(raw: unknown, lang: "bn" | "en"): AiSection[] {
  const r = raw as { sections?: unknown[]; questions?: unknown[] };
  const secs = Array.isArray(r?.sections) ? r.sections : Array.isArray(r?.questions) ? [{ title: "", questions: r.questions }] : [];
  const tf = lang === "bn" ? ["সত্য", "মিথ্যা"] : ["True", "False"];
  return secs.slice(0, 12).map((s0) => {
    const s = s0 as Record<string, unknown>;
    const kind = ["creative", "mcq", "short", "mixed"].includes(String(s.kind)) ? (s.kind as AiSection["kind"]) : "mixed";
    const questions = (Array.isArray(s.questions) ? s.questions : []).slice(0, 150).map((q0): AiDraft => {
      const q = q0 as Record<string, unknown>;
      const type = String(q.type ?? "essay");
      const text = String(q.text ?? "").trim();
      const marks = Math.max(0.5, Math.min(100, Number(q.marks) || 1));
      const explanation = q.explanation ? String(q.explanation) : "";
      const correct = (Array.isArray(q.correct) ? q.correct : []).map(Number).filter((n) => Number.isInteger(n) && n > 0);
      if (type === "mcq_single" || type === "mcq_multi") {
        const options = (Array.isArray(q.options) ? q.options : []).map((o) => String(o).replace(/^\s*\(?([কখগঘঙচ]|[a-fA-F])[).।]\s*/, "").trim()).filter(Boolean).slice(0, 6);
        return { type: correct.length > 1 ? "mcq_multi" : "mcq_single", body: text, options, correct: correct.filter((n) => n <= options.length), explanation, marks };
      }
      if (type === "true_false") return { type: "true_false", body: text, options: tf, correct: correct[0] === 2 ? [2] : [1], explanation, marks };
      if (type === "short_answer") {
        const accepted = (Array.isArray(q.answers) ? q.answers : []).map((a) => String(a).trim()).filter(Boolean).slice(0, 10);
        return accepted.length ? { type: "short_answer", body: text, accepted, explanation, marks } : { type: "essay", body: text, explanation, marks };
      }
      if (type === "fill_blank" && /\[\[.+?\]\]/.test(text)) return { type: "fill_blank", body: text, explanation, marks };
      if (type === "creative") {
        const parts = (Array.isArray(q.parts) ? q.parts : []).slice(0, 6).map((p0, i) => {
          const p = p0 as Record<string, unknown>;
          return { label: CQ_LABELS[i], text: String(p.text ?? "").trim(), marks: Math.max(0.5, Number(p.marks) || i + 1) };
        });
        if (parts.length) return { type: "creative", body: text, parts, explanation, marks: parts.reduce((x, p) => x + p.marks, 0) };
      }
      return { type: "essay", body: text, explanation, marks };
    });
    return { title: String(s.title ?? "").trim().slice(0, 200), instructions: s.instructions ? String(s.instructions).slice(0, 1000) : null, kind, questions };
  }).filter((s) => s.questions.length > 0);
}

/* ---------- 47: questions from a topic or a PDF ---------- */

export async function aiGenerateQuestions(input: {
  topic: string;
  types: string[];
  count: number;
  difficulty: string;
  lang: "bn" | "en";
  pdf?: AiPdf | null;
}): Promise<{ drafts?: AiDraft[]; error?: string }> {
  const t = await getT();
  try {
    await teacher();
    const topic = String(input.topic ?? "").trim().slice(0, 2000);
    if (!topic && !input.pdf) return { error: t("Write a topic or upload a PDF.") };
    const count = Math.max(1, Math.min(30, Math.round(Number(input.count) || 5)));
    const types = (input.types ?? []).filter((t) => ["mcq_single", "creative", "short_answer", "fill_blank", "true_false", "essay"].includes(t));
    const prompt = `You are an experienced teacher in Bangladesh writing exam questions.
Write ${count} new question(s) ${input.pdf ? t("based on the attached document") : ""}${topic ? ` about: ${topic}` : ""}.
Question types to use: ${(types.length ? types : ["mcq_single"]).join(", ")} (mix them if more than one).
Difficulty: ${input.difficulty || "medium"}.
Write in ${input.lang === "bn" ? t("Bangla (বাংলা)") : t("English")}.
Creative questions follow the Bangladesh board pattern: a stem (উদ্দীপক) and four parts ক (knowledge, 1 mark), খ (understanding, 2), গ (application, 3), ঘ (higher ability, 4).
Every MCQ has exactly one right answer unless the type is mcq_multi. Add a one-line explanation for each question.
Put all questions in one section.
${FORMAT}`;
    const raw = await askAiJson(withFile(prompt, input.pdf));
    const drafts = toSections(raw, input.lang).flatMap((s) => s.questions);
    if (drafts.length === 0) return { error: t("The AI didn’t return any questions. Try again or change the topic.") };
    return { drafts };
  } catch (e) {
    return { error: e instanceof AiError ? t(e.message) : t("Something went wrong with the AI. Please try again.") };
  }
}

/* ---------- Point 6: a whole question paper from a PDF ---------- */

export async function aiReadPaper(pdf: AiPdf): Promise<{ sections?: AiSection[]; error?: string }> {
  const t = await getT();
  try {
    await teacher();
    if (!pdf) return { error: t("Upload the question paper.") };
    const prompt = `The attached file is an exam question paper (it may be a scan or a photo).
Read it carefully and copy EVERY question exactly as written, in the same order, keeping the same sections
(e.g. "ক বিভাগ: সৃজনশীল প্রশ্ন", "খ বিভাগ: বহুনির্বাচনি প্রশ্ন", Section A/B …), their instructions and the marks shown.
If the paper has no sections, use one section titled after the question type.
If the right answer of an MCQ is not marked on the paper, leave "correct" empty.
Ignore the header (school name, exam name, time, total marks) except to understand the paper.
${FORMAT}`;
    const raw = await askAiJson(withFile(prompt, pdf), { timeoutMs: 240_000 });
    const bangla = /[ঀ-৿]/.test(JSON.stringify(raw).slice(0, 4000));
    const sections = toSections(raw, bangla ? "bn" : "en");
    if (sections.length === 0) return { error: t("No questions were found in this file. Is it a question paper?") };
    return { sections };
  } catch (e) {
    return { error: e instanceof AiError ? t(e.message) : t("Something went wrong with the AI. Please try again.") };
  }
}

// Add a question paper read from a PDF: each section becomes a new section of the paper
export async function addAiSections(exam: string, sections: AiSection[]): Promise<{ added: number; error?: string }> {
  const t = await getT();
  if (!UUID.test(exam)) return { added: 0, error: t("Unknown exam.") };
  const supabase = await db();
  const { data: last } = await supabase.from("exam_sections").select("position").eq("exam_id", exam).order("position", { ascending: false }).limit(1).maybeSingle();
  let pos = (last?.position ?? 0) + 1;
  let added = 0;
  for (const s of sections.slice(0, 12)) {
    if (s.questions.length === 0) continue;
    const { data, error } = await supabase
      .from("exam_sections")
      .insert({
        exam_id: exam,
        position: pos++,
        title: (s.title || "Section").slice(0, 200),
        instructions: s.instructions?.slice(0, 1000) || null,
        kind: ["creative", "mcq", "short", "mixed"].includes(s.kind) ? s.kind : "mixed",
      })
      .select("id")
      .single();
    if (error) return { added, error: t(error.message ?? "") };
    const r = await addAiQuestionsToSection(exam, data.id, s.questions);
    added += r.added;
    if (r.error) return { added, error: r.error };
  }
  refresh();
  return { added };
}

export async function addAiQuestionsToSection(exam: string, sectionId: string | null, questions: AiDraft[]) {
  const t = await getT();
  if (!UUID.test(exam) || (sectionId && !UUID.test(sectionId))) return { added: 0, error: t("Unknown exam.") };
  const supabase = await db();
  let added = 0;
  for (const d of questions.slice(0, 300)) {
    const built = toSavePayload(d);
    if ("error" in built) return { added, error: `Question ${added + 1}: ${built.error}` };
    const { error } = await supabase.rpc("add_paper_question", {
      p_exam: exam,
      p_section: sectionId,
      p: built.payload,
      p_marks: d.type === "creative" ? null : Math.max(0.5, Number(d.marks) || 1),
    });
    if (error) return { added, error: `Question ${added + 1}: ${error.message}` };
    added++;
  }
  refresh();
  return { added };
}

/* ---------- 48: suggested marks for a written answer ---------- */

export async function aiSuggestMark(attemptId: string, questionId: string): Promise<{ points?: number; feedback?: string; error?: string }> {
  const t = await getT();
  try {
    if (!UUID.test(attemptId) || !UUID.test(questionId)) return { error: t("Unknown answer.") };
    const supabase = await teacher();
    const { data, error } = await supabase.rpc("get_attempt_review", { p_attempt: attemptId });
    if (error) return { error: t("You can only mark your own students’ answers.") };
    const item = toReviewItems(data).find((i) => i.questionId === questionId);
    if (!item) return { error: t("Answer not found.") };
    const r = item.response ?? {};
    const answer =
      item.type === "creative"
        ? (item.data.parts ?? []).map((p) => `${p.label}) ${r.parts?.[p.label]?.trim() || "(no answer)"}`).join("\n\n")
        : (r.text ?? (Array.isArray(r.blanks) ? r.blanks.join(", ") : "")).trim();
    if (!answer.replace(/\(no answer\)/g, "").trim()) return { points: 0, feedback: "No answer was written." };
    const prompt = `You are an experienced, fair examiner in Bangladesh. Suggest a mark for a student's answer.
The teacher will check your suggestion and decide the final mark.

Question (${item.marks} marks): ${item.body}
${item.type === "creative" ? `Parts:\n${(item.data.parts ?? []).map((p) => `${p.label}) ${p.text} [${p.marks} marks]`).join("\n")}` : ""}
${item.rubric?.length ? `Marking rubric:\n${item.rubric.map((x) => `- ${x.criterion} (${x.points})`).join("\n")}` : ""}
${item.explanation ? `Model answer / teacher's notes: ${item.explanation}` : ""}
${item.answer?.accepted?.length ? `Accepted answers: ${item.answer.accepted.join(" | ")}` : ""}

Student's answer:
${answer.slice(0, 12000)}

Mark strictly but fairly, following the Bangladesh board marking style for creative questions
(knowledge, understanding, application and higher ability) when it is a creative question.
Reply in the same language as the student's answer, with JSON only:
{"points": number (0 to ${item.marks}, steps of 0.5), "feedback": "2–3 short sentences for the student: what was right, what was missing"}`;
    const raw = (await askAiJson({ prompt }, { timeoutMs: 90_000 })) as { points?: unknown; feedback?: unknown };
    const pts = Math.round(Math.max(0, Math.min(item.marks, Number(raw?.points) || 0)) * 2) / 2;
    return { points: pts, feedback: String(raw?.feedback ?? "").slice(0, 1500) };
  } catch (e) {
    return { error: e instanceof AiError ? t(e.message) : t("Something went wrong with the AI. Please try again.") };
  }
}
