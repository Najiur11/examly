"use server";

import { getT } from "@/lib/i18n-server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import type { ActionState } from "@/lib/action-types";
import { toSavePayload, type QuestionDraft } from "@/lib/question-input";
import { cleanHtml } from "@/lib/sanitize";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const LOCKED = "The paper is locked because students have already started this exam.";
const fail = (t: (s: string) => string, msg: string | undefined, fallback: string) => ({ error: msg?.includes("locked") ? t(LOCKED) : msg ? t(msg) : fallback });

async function client() {
  const supabase = await db();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return supabase;
}

/* ---------- Paper header ---------- */

export async function savePaperHeader(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const exam = str(fd, "exam_id");
  const title = str(fd, "title");
  const subject = str(fd, "subject");
  const instructions = str(fd, "instructions").slice(0, 2000);
  const instructionsHtml = cleanHtml(String(fd.get("instructions_html") ?? ""));
  if (!UUID.test(exam)) return { error: t("Unknown exam.") };
  if (!title || title.length > 200) return { error: t("The exam name must be 1–200 characters.") };
  if (subject.length > 120) return { error: t("That is too long.") };
  const supabase = await client();
  const { error } = await supabase
    .from("exams")
    .update({ title, subject: subject || null, instructions: instructions || null, instructions_html: instructionsHtml })
    .eq("id", exam);
  if (error) return fail(t, error.message, t("Couldn’t save."));
  refresh();
  return { ok: t("Saved."), at: Date.now() };
}

/* ---------- Sections ---------- */

export async function addSection(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const exam = str(fd, "exam_id");
  const title = str(fd, "title");
  const kind = str(fd, "kind");
  if (!UUID.test(exam)) return { error: t("Unknown exam.") };
  if (!title || title.length > 200) return { error: t("Give the section a name.") };
  const supabase = await client();
  const { data: last } = await supabase.from("exam_sections").select("position").eq("exam_id", exam).order("position", { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase.from("exam_sections").insert({
    exam_id: exam,
    title,
    kind: ["creative", "mcq", "short", "mixed"].includes(kind) ? kind : "mixed",
    position: (last?.position ?? 0) + 1,
  });
  if (error) return fail(t, error.message, t("Couldn’t add the section."));
  refresh();
  return { ok: t("Section added."), at: Date.now() };
}

export async function saveSection(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const id = str(fd, "section_id");
  const title = str(fd, "title");
  const instructions = str(fd, "instructions");
  if (!UUID.test(id)) return { error: t("Unknown section.") };
  if (!title || title.length > 200) return { error: t("Give the section a name.") };
  if (instructions.length > 1000) return { error: t("The instructions are too long.") };
  const supabase = await client();
  const html = cleanHtml(String(fd.get("details_html") ?? ""));
  const { error } = await supabase.from("exam_sections").update({ title, instructions: instructions || null, instructions_html: html }).eq("id", id);
  if (error) return fail(t, error.message, t("Couldn’t save."));
  refresh();
  return { ok: t("Saved."), at: Date.now() };
}

export async function deleteSection(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const id = str(fd, "section_id");
  if (!UUID.test(id)) return { error: t("Unknown section.") };
  const supabase = await client();
  const { count } = await supabase.from("exam_questions").select("question_id", { count: "exact", head: true }).eq("section_id", id);
  if ((count ?? 0) > 0) return { error: t("Move or remove this section’s questions first.") };
  const { error } = await supabase.from("exam_sections").delete().eq("id", id);
  if (error) return fail(t, error.message, t("Couldn’t delete the section."));
  refresh();
  return { ok: t("Section deleted."), at: Date.now() };
}

export async function moveSection(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const id = str(fd, "section_id");
  const exam = str(fd, "exam_id");
  const dir = str(fd, "dir") === "up" ? -1 : 1;
  const supabase = await client();
  const { data } = await supabase.from("exam_sections").select("id, position").eq("exam_id", exam).order("position");
  const list = (data ?? []) as { id: string; position: number }[];
  const i = list.findIndex((x) => x.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return { ok: "", at: Date.now() };
  [list[i], list[j]] = [list[j], list[i]];
  for (const [k, x] of list.entries()) {
    const { error } = await supabase.from("exam_sections").update({ position: k + 1 }).eq("id", x.id);
    if (error) return fail(t, error.message, t("Couldn’t move the section."));
  }
  refresh();
  return { ok: "", at: Date.now() };
}

/* ---------- Questions in the paper ---------- */

// Order inside the paper: by section order, then by position
async function paperOrder(supabase: Awaited<ReturnType<typeof client>>, exam: string) {
  const [{ data: secs }, { data: qs }] = await Promise.all([
    supabase.from("exam_sections").select("id, position").eq("exam_id", exam).order("position"),
    supabase.from("exam_questions").select("question_id, section_id, position").eq("exam_id", exam).order("position"),
  ]);
  const rank = new Map(((secs ?? []) as { id: string }[]).map((s, i) => [s.id, i]));
  return ((qs ?? []) as { question_id: string; section_id: string | null; position: number }[]).sort(
    (a, b) => (rank.get(a.section_id ?? "") ?? 999) - (rank.get(b.section_id ?? "") ?? 999) || a.position - b.position
  );
}

export async function moveQuestion(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const exam = str(fd, "exam_id");
  const qid = str(fd, "question_id");
  const dir = str(fd, "dir") === "up" ? -1 : 1;
  const supabase = await client();
  const list = await paperOrder(supabase, exam);
  const i = list.findIndex((x) => x.question_id === qid);
  const j = i + dir;
  // Only within its own section
  if (i < 0 || j < 0 || j >= list.length || list[j].section_id !== list[i].section_id) return { ok: "", at: Date.now() };
  [list[i], list[j]] = [list[j], list[i]];
  for (const [k, x] of list.entries()) {
    if (x.position === k + 1) continue;
    const { error } = await supabase.from("exam_questions").update({ position: k + 1 }).eq("exam_id", exam).eq("question_id", x.question_id);
    if (error) return fail(t, error.message, t("Couldn’t move the question."));
  }
  refresh();
  return { ok: "", at: Date.now() };
}

export async function setQuestionPlace(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const exam = str(fd, "exam_id");
  const qid = str(fd, "question_id");
  const marks = Number(str(fd, "marks"));
  const section = str(fd, "section_id");
  if (!Number.isFinite(marks) || marks <= 0 || marks > 1000) return { error: t("Marks must be more than zero.") };
  const supabase = await client();
  const { error } = await supabase
    .from("exam_questions")
    .update({ marks, section_id: section || null })
    .eq("exam_id", exam)
    .eq("question_id", qid);
  if (error) return fail(t, error.message, t("Couldn’t save."));
  refresh();
  return { ok: t("Saved."), at: Date.now() };
}

export async function addFromBank(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const exam = str(fd, "exam_id");
  const section = str(fd, "section_id");
  const ids = fd.getAll("question_id").map(String).filter((x) => UUID.test(x));
  const marks = Number(str(fd, "marks") || 1);
  if (ids.length === 0) return { error: t("Tick at least one question.") };
  if (!Number.isFinite(marks) || marks <= 0) return { error: t("Marks must be more than zero.") };
  const supabase = await client();
  const [{ data: last }, { data: qs }] = await Promise.all([
    supabase.from("exam_questions").select("position").eq("exam_id", exam).order("position", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("questions").select("id, type, data").in("id", ids),
  ]);
  // Creative questions keep the marks of their parts
  const cq = new Map(
    ((qs ?? []) as { id: string; type: string; data: { parts?: { marks: number }[] } | null }[])
      .filter((q) => q.type === "creative")
      .map((q) => [q.id, (q.data?.parts ?? []).reduce((x, p) => x + Number(p.marks || 0), 0)])
  );
  const start = (last?.position ?? 0) + 1;
  const { error } = await supabase
    .from("exam_questions")
    .insert(ids.map((id, i) => ({ exam_id: exam, question_id: id, position: start + i, marks: cq.get(id) || marks, section_id: section || null })));
  if (error) return fail(t, error.message, t("Couldn’t add those questions."));
  refresh();
  return { ok: t("Added {n}.", { n: ids.length }), at: Date.now() };
}

// Many questions pasted at once (already parsed in the browser)
export async function addPastedQuestions(exam: string, section: string | null, drafts: QuestionDraft[], marks: number): Promise<{ added: number; error?: string }> {
  const t = await getT();
  if (!UUID.test(exam) || (section && !UUID.test(section))) return { added: 0, error: t("Unknown exam.") };
  if (!Array.isArray(drafts) || drafts.length === 0) return { added: 0, error: t("Nothing to add.") };
  if (drafts.length > 200) return { added: 0, error: t("Paste at most 200 questions at a time.") };
  const supabase = await client();
  let added = 0;
  for (const [i, d] of drafts.entries()) {
    const built = toSavePayload(d);
    if ("error" in built) return { added, error: `${t("Question {n}", { n: i + 1 })}: ${t(built.error)}` };
    const { error } = await supabase.rpc("add_paper_question", {
      p_exam: exam,
      p_section: section,
      p: built.payload,
      p_marks: Number.isFinite(marks) && marks > 0 ? marks : 1,
    });
    if (error) return { added, error: `${t("Question {n}", { n: i + 1 })}: ${error.message.includes("locked") ? t(LOCKED) : t(error.message)}` };
    added++;
  }
  refresh();
  return { added };
}

/* ---------- Folders in the question bank ---------- */

export async function createFolder(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const name = str(fd, "name");
  if (!name || name.length > 120) return { error: t("Give the folder a name (up to 120 characters).") };
  const supabase = await client();
  const { data, error } = await supabase.from("question_sets").insert({ name }).select("id").single();
  if (error) return { error: error.message.includes("duplicate") || error.message.includes("unique") ? t("You already have a folder with that name.") : error.message };
  redirect(`/teacher/questions?folder=${data.id}`);
}

export async function renameFolder(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const id = str(fd, "folder_id");
  const name = str(fd, "name");
  if (!UUID.test(id) || !name || name.length > 120) return { error: t("Give the folder a name.") };
  const supabase = await client();
  const { error } = await supabase.from("question_sets").update({ name }).eq("id", id);
  if (error) return { error: error.message.includes("unique") ? t("You already have a folder with that name.") : error.message };
  refresh();
  return { ok: t("Renamed."), at: Date.now() };
}

export async function deleteFolder(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const id = str(fd, "folder_id");
  if (!UUID.test(id)) return { error: t("Unknown folder.") };
  const supabase = await client();
  const { error } = await supabase.from("question_sets").delete().eq("id", id);
  if (error) return { error: t(error.message ?? "") };
  redirect("/teacher/questions");
}

export async function moveToFolder(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const qid = str(fd, "question_id");
  const folder = str(fd, "folder_id");
  if (!UUID.test(qid) || (folder && !UUID.test(folder))) return { error: t("Unknown folder.") };
  const supabase = await client();
  const { error } = await supabase.from("questions").update({ set_id: folder || null }).eq("id", qid);
  if (error) return { error: t(error.message ?? "") };
  refresh();
  return { ok: t("Moved."), at: Date.now() };
}

// Drag and drop: the questions of one section in their new order
export async function reorderQuestions(exam: string, ids: string[]): Promise<{ error?: string }> {
  const t = await getT();
  if (!UUID.test(exam) || !Array.isArray(ids) || ids.some((x) => !UUID.test(x)) || ids.length > 500) return { error: t("Unknown questions.") };
  const supabase = await client();
  const { data } = await supabase.from("exam_questions").select("question_id, position").eq("exam_id", exam).in("question_id", ids);
  const slots = ((data ?? []) as { position: number }[]).map((r) => r.position).sort((a, b) => a - b);
  if (slots.length !== ids.length) return { error: t("The paper changed. Reload the page.") };
  for (const [i, id] of ids.entries()) {
    const { error } = await supabase.from("exam_questions").update({ position: slots[i] }).eq("exam_id", exam).eq("question_id", id);
    if (error) return { error: error.message.includes("locked") ? t(LOCKED) : error.message };
  }
  refresh();
  return {};
}
