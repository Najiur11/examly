import { db, one } from "@/lib/db";
import { instituteLogoUrl } from "@/lib/storage";
import { displayHtml } from "@/lib/rich";
import { cleanHtml } from "@/lib/sanitize";
import type { QuestionData, QuestionType } from "@/lib/results";

export type PaperQuestion = {
  id: string;
  type: QuestionType;
  body: string;
  bodyHtml: string | null;
  marks: number;
  sectionId: string | null;
  imagePath: string | null;
  data: QuestionData;
  options: { body: string; correct: boolean }[];
  accepted: string[];
};
export type PaperSectionRow = { id: string; title: string; instructions: string | null; kind: "creative" | "mcq" | "short" | "mixed"; html: string | null; rawHtml: string | null };
export type BankFolder = { id: string | null; name: string; questions: { id: string; type: QuestionType; body: string }[] };

/* eslint-disable @typescript-eslint/no-explicit-any */

// Everything the paper builder needs for one exam (the teacher's own)
export async function getPaper(examId: string) {
  const supabase = await db();
  const { data: e } = await supabase
    .from("exams")
    .select("id, title, subject, instructions, instructions_html, duration_minutes, starts_at, mode, set_id, class_id, classes(name, institute_id, institutes(name, logo_path))")
    .eq("id", examId)
    .maybeSingle();
  if (!e) return null;
  const exam = e as any;
  const cls = one(exam.classes) as any;
  const inst = one(cls?.institutes) as any;

  const [{ data: secs }, { data: rows }, { count: attempts }, { data: bank }, { data: folders }] = await Promise.all([
    supabase.from("exam_sections").select("id, title, instructions, instructions_html, kind, position").eq("exam_id", examId).order("position"),
    supabase
      .from("exam_questions")
      .select("question_id, position, marks, section_id, questions(id, type, body, body_html, image_path, data, question_options(id, body, position), answer_keys(correct_option_id), question_secrets(answer))")
      .eq("exam_id", examId)
      .order("position"),
    supabase.from("attempts").select("id", { count: "exact", head: true }).eq("exam_id", examId),
    supabase.from("questions").select("id, type, body, set_id").eq("institute_id", cls?.institute_id ?? "").order("created_at", { ascending: false }).limit(1000),
    supabase.from("question_sets").select("id, name").eq("institute_id", cls?.institute_id ?? "").order("created_at", { ascending: false }),
  ]);

  const sections: PaperSectionRow[] = ((secs ?? []) as any[]).map((s) => ({
    id: s.id,
    title: s.title,
    instructions: s.instructions ?? null,
    kind: s.kind,
    html: displayHtml(s.instructions_html),
    rawHtml: cleanHtml(s.instructions_html),
  }));
  const rank = new Map(sections.map((s, i) => [s.id, i]));
  const questions: PaperQuestion[] = ((rows ?? []) as any[])
    .map((r) => {
      const q = one(r.questions) as any;
      if (!q) return null;
      const correct = new Set(((q.answer_keys ?? []) as any[]).map((k) => k.correct_option_id));
      return {
        id: q.id,
        type: q.type,
        body: q.body,
        bodyHtml: displayHtml(q.body_html),
        marks: Number(r.marks),
        sectionId: r.section_id ?? null,
        imagePath: q.image_path ?? null,
        data: (q.data ?? {}) as QuestionData,
        options: ([...(q.question_options ?? [])] as any[]).sort((a, b) => a.position - b.position).map((o) => ({ body: o.body, correct: correct.has(o.id) })),
        accepted: ((one(q.question_secrets) as any)?.answer?.accepted ?? []) as string[],
        _pos: r.position as number,
      };
    })
    .filter(Boolean)
    .sort((a: any, b: any) => (rank.get(a.sectionId ?? "") ?? 999) - (rank.get(b.sectionId ?? "") ?? 999) || a._pos - b._pos) as PaperQuestion[];

  // The bank, by folder, without the questions already in this paper
  const used = new Set(questions.map((q) => q.id));
  const byFolder = new Map<string | null, BankFolder>();
  for (const f of (folders ?? []) as any[]) byFolder.set(f.id, { id: f.id, name: f.name, questions: [] });
  const loose: BankFolder = { id: null, name: "No folder", questions: [] };
  for (const q of (bank ?? []) as any[]) {
    if (used.has(q.id)) continue;
    (byFolder.get(q.set_id) ?? loose).questions.push({ id: q.id, type: q.type, body: q.body });
  }
  const bankFolders = [...byFolder.values(), loose].filter((f) => f.questions.length > 0);

  return {
    exam: {
      id: exam.id as string,
      title: exam.title as string,
      subject: (exam.subject as string | null) ?? null,
      instructions: (exam.instructions as string | null) ?? null,
      instructionsHtml: displayHtml(exam.instructions_html),
      instructionsRaw: cleanHtml(exam.instructions_html),
      minutes: exam.duration_minutes as number,
      startsAt: exam.starts_at as string,
      mode: exam.mode as string,
      className: (cls?.name as string) ?? "",
      institute: (inst?.name as string | undefined) ?? null,
      logo: instituteLogoUrl(inst?.logo_path),
      folderId: (exam.set_id as string | null) ?? null,
    },
    sections,
    questions,
    locked: (attempts ?? 0) > 0,
    bankFolders,
  };
}
