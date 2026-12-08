"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import type { ActionState } from "@/lib/action-types";

async function studentClient() {
  const supabase = await db();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return supabase;
}

export async function joinClass(_p: ActionState, fd: FormData): Promise<ActionState> {
  const code = String(fd.get("code") ?? "").trim().toUpperCase();
  if (code.length !== 6) return { error: "Class codes are 6 characters long." };

  const supabase = await studentClient();
  const { error } = await supabase.rpc("join_class", { p_code: code });
  if (error) {
    if (error.message.includes("Invalid")) return { error: "No class found with that code. Check it with your teacher." };
    return { error: error.message };
  }
  refresh();
  return { ok: "You’re in! The class and its exams now appear on your dashboard.", at: Date.now() };
}

export async function startExam(_p: ActionState, fd: FormData): Promise<ActionState> {
  const examId = String(fd.get("exam_id") ?? "");
  const supabase = await studentClient();
  const { error } = await supabase.rpc("start_attempt", { p_exam: examId });
  if (error) return { error: error.message };
  refresh();
  return { ok: "Started" };
}

// Called on every click in the exam. RLS rejects saves after the deadline or after submitting.
export async function saveAnswer(attemptId: string, questionId: string, optionId: string): Promise<{ ok: boolean }> {
  const supabase = await studentClient();
  const { error } = await supabase
    .from("answers")
    .upsert(
      { attempt_id: attemptId, question_id: questionId, selected_option_id: optionId, updated_at: new Date().toISOString() },
      { onConflict: "attempt_id,question_id" }
    );
  return { ok: !error };
}

export async function logTabHidden(attemptId: string): Promise<void> {
  const supabase = await studentClient();
  await supabase.from("attempt_events").insert({ attempt_id: attemptId, kind: "tab_hidden" });
}

export async function submitExam(attemptId: string): Promise<{ ok: boolean; error?: string }> {
  const supabase = await studentClient();
  const { error } = await supabase.rpc("submit_attempt", { p_attempt: attemptId });
  // Already submitted (e.g. by the automatic timer on the server) counts as done
  if (error && !error.message.includes("already submitted")) return { ok: false, error: error.message };
  refresh();
  return { ok: true };
}
