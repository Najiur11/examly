"use server";

import { getT } from "@/lib/i18n-server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import type { ActionState } from "@/lib/action-types";
import { deviceAndIp } from "@/lib/device";
import type { FreeResponse } from "@/lib/results";
import { getRunnerQuestion, type PracticeFeedback, type RunnerQuestion } from "@/lib/student-data";

async function studentClient() {
  const supabase = await db();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return supabase;
}

export async function joinClass(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const code = String(fd.get("code") ?? "").trim().toUpperCase();
  if (code.length !== 6) return { error: t("Class codes are 6 characters long.") };

  const supabase = await studentClient();
  const { error } = await supabase.rpc("join_class", { p_code: code });
  if (error) {
    if (error.message.includes("Invalid")) return { error: t("No class found with that code. Check it with your teacher.") };
    return { error: t(error.message ?? "") };
  }
  refresh();
  return { ok: t("You’re in! The class and its exams now appear on your dashboard."), at: Date.now() };
}

export async function startExam(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const examId = String(fd.get("exam_id") ?? "");
  const supabase = await studentClient();
  const { device, ip } = await deviceAndIp();
  const { error } = await supabase.rpc("start_attempt", { p_exam: examId, p_device: device, p_ip: ip });
  if (error) {
    if (error.message.includes("another device")) {
      return { error: t("This exam was started on another device. Ask your teacher to unlock it if you need to switch.") };
    }
    if (error.message.includes("no questions")) {
      return { error: t("Your teacher hasn’t added questions to this exam yet. Please check back soon.") };
    }
    return { error: t(error.message ?? "") };
  }
  refresh();
  return { ok: t("Started") };
}

// Called whenever an answer changes. RLS rejects saves after the deadline or after submitting.
// kind "single"/"multi" saves picked options; "free" saves typed/matched/ordered/uploaded answers.
export async function saveAnswer(
  attemptId: string,
  questionId: string,
  value: { ids?: string[]; resp?: FreeResponse },
  kind: "single" | "multi" | "free"
): Promise<{ ok: boolean; locked?: boolean; otherDevice?: boolean }> {
  const supabase = await studentClient();
  const ids = [...new Set((value.ids ?? []).map(String))];
  const { device } = await deviceAndIp();
  const resp = kind === "free" && value.resp && typeof value.resp === "object" ? value.resp : null;
  const { error } = await supabase.from("answers").upsert(
    {
      attempt_id: attemptId,
      question_id: questionId,
      selected_option_id: kind === "single" ? (ids[0] ?? null) : null,
      selected_option_ids: kind === "multi" && ids.length ? ids : null,
      response: resp,
      device_id: device,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "attempt_id,question_id" }
  );
  return { ok: !error, locked: !!error?.message.includes("locked"), otherDevice: !!error?.message.includes("another device") };
}

// Practice mode: lock this answer and get the right answer + explanation
export async function checkPracticeAnswer(attemptId: string, questionId: string): Promise<PracticeFeedback | null> {
  const supabase = await studentClient();
  const { data, error } = await supabase.rpc("check_practice_answer", { p_attempt: attemptId, p_question: questionId });
  if (error || !data) return null;
  return data as PracticeFeedback;
}

// Adaptive mode: lock the current answer and get the next question (null = no more)
export async function nextAdaptiveQuestion(attemptId: string, examId: string): Promise<{ ok: boolean; question: RunnerQuestion | null }> {
  const supabase = await studentClient();
  const { data, error } = await supabase.rpc("adaptive_next", { p_attempt: attemptId });
  if (error) return { ok: false, question: null };
  if (!data) return { ok: true, question: null };
  return { ok: true, question: await getRunnerQuestion(examId, String(data)) };
}

// Ask the teacher to look at a mark again
export async function requestReview(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const message = String(fd.get("message") ?? "").trim();
  if (!message) return { error: t("Say what you’d like your teacher to check.") };
  if (message.length > 1000) return { error: t("Keep it under 1000 characters.") };
  const questionId = String(fd.get("question_id") ?? "") || null;
  const supabase = await studentClient();
  const { error } = await supabase
    .from("review_requests")
    .insert({ attempt_id: String(fd.get("attempt_id") ?? ""), question_id: questionId, message });
  if (error) return { error: t("Couldn’t send it. You can ask once results are published (up to 10 open requests).") };
  refresh();
  return { ok: t("Sent. Your teacher will reply here."), at: Date.now() };
}

const EVENT_KINDS = ["tab_hidden", "fullscreen_exit", "copy_blocked", "paste_blocked", "camera_off"] as const;
export async function logEvent(attemptId: string, kind: (typeof EVENT_KINDS)[number]): Promise<void> {
  if (!(EVENT_KINDS as readonly string[]).includes(kind)) return;
  const supabase = await studentClient();
  await supabase.from("attempt_events").insert({ attempt_id: attemptId, kind });
}

export async function submitExam(attemptId: string): Promise<{ ok: boolean; error?: string }> {
  const t = await getT();
  const supabase = await studentClient();
  const { error } = await supabase.rpc("submit_attempt", { p_attempt: attemptId });
  // Already submitted (e.g. by the automatic timer on the server) counts as done
  if (error && !error.message.includes("already submitted")) return { ok: false, error: t(error.message ?? "") };
  refresh();
  return { ok: true };
}
