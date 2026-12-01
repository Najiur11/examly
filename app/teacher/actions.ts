"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import type { ActionState } from "@/lib/action-types";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

async function teacherClient() {
  const supabase = await db();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, userId: user.id };
}

/* ---------------- Classes ---------------- */

export async function createClass(_p: ActionState, fd: FormData): Promise<ActionState> {
  const name = str(fd, "name");
  const description = str(fd, "description");
  if (!name) return { error: "Give the class a name." };
  if (name.length > 120) return { error: "Class name is too long (120 characters max)." };

  const { supabase, userId } = await teacherClient();
  const { error } = await supabase
    .from("classes")
    .insert({ teacher_id: userId, name, description: description || null });
  if (error) return { error: "Couldn’t create the class. Please try again." };

  refresh();
  return { ok: `“${name}” is ready. Share its join code with your students.` };
}

export async function deleteClass(_p: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await teacherClient();
  const { error } = await supabase.from("classes").delete().eq("id", str(fd, "class_id"));
  if (error) return { error: "Couldn’t delete this class." };
  redirect("/teacher/classes");
}

export async function removeStudent(_p: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await teacherClient();
  const { error } = await supabase
    .from("enrollments")
    .delete()
    .eq("class_id", str(fd, "class_id"))
    .eq("student_id", str(fd, "student_id"));
  if (error) return { error: "Couldn’t remove this student." };
  refresh();
  return { ok: "Removed." };
}

/* ---------------- Questions ---------------- */

export async function createQuestion(_p: ActionState, fd: FormData): Promise<ActionState> {
  const body = str(fd, "body");
  const topic = str(fd, "topic");
  const difficulty = Number(fd.get("difficulty") || 0) || null;
  const options = fd.getAll("option").map((o) => String(o).trim());
  const correct = Number(fd.get("correct"));

  if (!body) return { error: "Write the question first." };
  if (options.some((o) => !o)) return { error: "Fill in every option, or remove the empty ones." };
  if (options.length < 2) return { error: "Add at least two options." };
  if (!correct || correct > options.length) return { error: "Mark which option is correct." };

  const { supabase } = await teacherClient();
  const { error } = await supabase.rpc("create_question", {
    p_body: body,
    p_topic: topic,
    p_difficulty: difficulty,
    p_options: options,
    p_correct: correct,
  });
  if (error) return { error: error.message || "Couldn’t save the question." };

  refresh();
  return { ok: "Question saved to your bank.", at: Date.now() };
}

export async function deleteQuestion(_p: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await teacherClient();
  const { error } = await supabase.from("questions").delete().eq("id", str(fd, "question_id"));
  if (error) {
    return { error: "This question is used in an exam. Remove it from the exam first." };
  }
  refresh();
  return { ok: "Deleted." };
}

/* ---------------- Exams ---------------- */

export async function createExam(_p: ActionState, fd: FormData): Promise<ActionState> {
  const title = str(fd, "title");
  const classId = str(fd, "class_id");
  const duration = Number(fd.get("duration_minutes"));
  const startsAt = str(fd, "starts_at");
  const endsAt = str(fd, "ends_at");
  const negative = Number(fd.get("negative_mark") || 0);
  const shuffle = fd.get("shuffle_questions") === "on";

  if (!title) return { error: "Give the exam a title." };
  if (!classId) return { error: "Choose a class." };
  if (!Number.isFinite(duration) || duration < 1 || duration > 600) {
    return { error: "Duration must be between 1 and 600 minutes." };
  }
  if (!startsAt || !endsAt) return { error: "Set when the exam opens and closes." };
  if (new Date(endsAt) <= new Date(startsAt)) return { error: "The closing time must be after the opening time." };
  if (!Number.isFinite(negative) || negative < 0) return { error: "Negative marking can’t be below zero." };

  const { supabase } = await teacherClient();
  const { data, error } = await supabase
    .from("exams")
    .insert({
      title,
      class_id: classId,
      duration_minutes: duration,
      starts_at: startsAt,
      ends_at: endsAt,
      negative_mark: negative,
      shuffle_questions: shuffle,
    })
    .select("id")
    .single();
  if (error || !data) return { error: "Couldn’t create the exam. Please check the details." };

  redirect(`/teacher/exams/${data.id}`);
}

export async function addExamQuestions(_p: ActionState, fd: FormData): Promise<ActionState> {
  const examId = str(fd, "exam_id");
  const ids = fd.getAll("question_id").map(String);
  const marks = Number(fd.get("marks") || 1);
  if (ids.length === 0) return { error: "Tick at least one question to add." };
  if (!Number.isFinite(marks) || marks <= 0) return { error: "Marks must be more than zero." };

  const { supabase } = await teacherClient();
  const { data: last } = await supabase
    .from("exam_questions")
    .select("position")
    .eq("exam_id", examId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const start = (last?.position ?? 0) + 1;

  const { error } = await supabase
    .from("exam_questions")
    .insert(ids.map((id, i) => ({ exam_id: examId, question_id: id, position: start + i, marks })));
  if (error) return { error: "Couldn’t add those questions." };

  refresh();
  return { ok: `Added ${ids.length} question${ids.length > 1 ? "s" : ""}.` };
}

export async function removeExamQuestion(_p: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await teacherClient();
  const { error } = await supabase
    .from("exam_questions")
    .delete()
    .eq("exam_id", str(fd, "exam_id"))
    .eq("question_id", str(fd, "question_id"));
  if (error) return { error: "Couldn’t remove this question." };
  refresh();
  return { ok: "Removed." };
}

export async function setResultsPublished(_p: ActionState, fd: FormData): Promise<ActionState> {
  const publish = str(fd, "publish") === "true";
  const { supabase } = await teacherClient();
  const { error } = await supabase
    .from("exams")
    .update({ results_published: publish })
    .eq("id", str(fd, "exam_id"));
  if (error) return { error: "Couldn’t update the results setting." };
  refresh();
  return { ok: publish ? "Results are now visible to students." : "Results hidden from students." };
}

export async function deleteExam(_p: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await teacherClient();
  const { error } = await supabase.from("exams").delete().eq("id", str(fd, "exam_id"));
  if (error) return { error: "Couldn’t delete this exam." };
  redirect("/teacher/exams");
}
