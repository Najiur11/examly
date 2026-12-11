"use server";

import { getT } from "@/lib/i18n-server";
import { templateById } from "@/lib/paper-templates";
import { cleanHtml } from "@/lib/sanitize";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import type { ActionState } from "@/lib/action-types";
import { toSavePayload, type QuestionDraft } from "@/lib/question-input";
import { after } from "next/server";
import { sendEmails } from "@/lib/email";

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
  const t = await getT();
  const name = str(fd, "name");
  const description = str(fd, "description");
  if (!name) return { error: t("Give the class a name.") };
  if (name.length > 120) return { error: t("Class name is too long (120 characters max).") };

  const { supabase, userId } = await teacherClient();
  const { error } = await supabase
    .from("classes")
    .insert({ teacher_id: userId, name, description: description || null });
  if (error) return { error: /institute|approve|suspended/i.test(error.message) ? error.message : t("Couldn’t create the class. Please try again.") };

  refresh();
  return { ok: t("“{x}” is ready. Share its join code with your students.", { x: name }) };
}

export async function deleteClass(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const { supabase } = await teacherClient();
  const { error } = await supabase.from("classes").delete().eq("id", str(fd, "class_id"));
  if (error) return { error: t("Couldn’t delete this class.") };
  redirect("/teacher/classes");
}

export async function removeStudent(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const { supabase } = await teacherClient();
  const { error } = await supabase
    .from("enrollments")
    .delete()
    .eq("class_id", str(fd, "class_id"))
    .eq("student_id", str(fd, "student_id"));
  if (error) return { error: t("Couldn’t remove this student.") };
  refresh();
  return { ok: t("Removed.") };
}

/* ---------------- Questions ---------------- */

// The form sends the whole question as JSON ("draft"); it's checked again here.
function readDraft(raw: unknown): QuestionDraft | null {
  try {
    const d = JSON.parse(String(raw ?? "")) as QuestionDraft;
    return d && typeof d === "object" && typeof d.type === "string" ? d : null;
  } catch {
    return null;
  }
}

export async function createQuestion(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const draft = readDraft(fd.get("draft"));
  if (!draft) return { error: t("Something went wrong reading the form. Please try again.") };
  const built = toSavePayload(draft);
  if ("error" in built) return { error: t(built.error) };
  // Formatted text from the editor (cleaned; plain text stays in body)
  if (draft.type !== "fill_blank") {
    const html = cleanHtml(String(fd.get("rich_body_html") ?? ""));
    if (html) built.payload.body_html = html;
  }

  const { supabase } = await teacherClient();
  // Written inside an exam paper: saved to the bank and added to the section
  const examId = str(fd, "exam_id");
  if (examId) {
    const sectionId = str(fd, "section_id");
    const marks = Number(str(fd, "marks"));
    const { error } = await supabase.rpc("add_paper_question", {
      p_exam: examId,
      p_section: sectionId || null,
      p: built.payload,
      p_marks: built.payload.type === "creative" ? null : Number.isFinite(marks) && marks > 0 ? marks : 1,
    });
    if (error) return { error: t(error.message ?? "") || t("Couldn’t add the question.") };
    refresh();
    return { ok: t("Added to the paper and saved to your question bank."), at: Date.now() };
  }
  const { error } = await supabase.rpc("save_question", { p: built.payload });
  if (error) return { error: t(error.message ?? "") || t("Couldn’t save the question.") };

  refresh();
  return { ok: t("Question saved to your bank."), at: Date.now() };
}

// Bulk import: every row is checked; good rows are saved, bad rows are reported.
export async function importQuestions(drafts: QuestionDraft[]): Promise<{ saved: number; errors: { row: number; error: string }[] }> {
  const t = await getT();
  const { supabase } = await teacherClient();
  const errors: { row: number; error: string }[] = [];
  let saved = 0;
  for (const [i, d] of (Array.isArray(drafts) ? drafts : []).slice(0, 500).entries()) {
    const built = toSavePayload(d);
    if ("error" in built) {
      errors.push({ row: i + 1, error: t(built.error) });
      continue;
    }
    const { error } = await supabase.rpc("save_question", { p: built.payload });
    if (error) errors.push({ row: i + 1, error: t(error.message ?? "") });
    else saved++;
  }
  if (saved > 0) refresh();
  return { saved, errors };
}

export async function deleteQuestion(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const { supabase } = await teacherClient();
  const { error } = await supabase.from("questions").delete().eq("id", str(fd, "question_id"));
  if (error) {
    return { error: t("This question is used in an exam. Remove it from the exam first.") };
  }
  refresh();
  return { ok: t("Deleted.") };
}

/* ---------------- Exams ---------------- */

const LOCKED = "Questions are locked because students have already started this exam.";


export async function createExam(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const title = str(fd, "title");
  const subject = str(fd, "subject");
  const template = templateById(str(fd, "template"));
  const classId = str(fd, "class_id");
  const duration = Number(fd.get("duration_minutes"));
  const startsAt = str(fd, "starts_at");
  const endsAt = str(fd, "ends_at");
  const negative = Number(fd.get("negative_mark") || 0);
  const shuffle = fd.get("shuffle_questions") === "on";
  const autoPublish = fd.get("auto_publish") === "on";
  const modeIn = str(fd, "mode");
  const mode = modeIn === "practice" || modeIn === "adaptive" ? modeIn : "standard";
  const certIn = str(fd, "certificate_min_percent");
  const certificate = fd.get("certificate") === "on" ? Math.min(100, Math.max(0, Math.round(Number(certIn || 50)))) : null;
  const countIn = str(fd, "question_count");
  const questionCount = countIn ? Math.round(Number(countIn)) : null;

  if (!title) return { error: t("Give the exam a title.") };
  if (subject.length > 120) return { error: t("The subject name is too long.") };
  if (!classId) return { error: t("Choose a class.") };
  if (!Number.isFinite(duration) || duration < 1 || duration > 600) {
    return { error: t("Duration must be between 1 and 600 minutes.") };
  }
  if (!startsAt || !endsAt) return { error: t("Set when the exam opens and closes.") };
  if (new Date(endsAt) <= new Date(startsAt)) return { error: t("The closing time must be after the opening time.") };
  if (!Number.isFinite(negative) || negative < 0) return { error: t("Negative marking can’t be below zero.") };
  if (questionCount !== null && (!Number.isFinite(questionCount) || questionCount < 1)) {
    return { error: t("The number of questions per student must be 1 or more, or left empty.") };
  }

  const { supabase } = await teacherClient();
  const { data, error } = await supabase
    .from("exams")
    .insert({
      title,
      subject: subject || null,
      class_id: classId,
      duration_minutes: duration,
      starts_at: startsAt,
      ends_at: endsAt,
      negative_mark: negative,
      shuffle_questions: shuffle,
      // Show results to students as soon as the exam closes
      results_publish_at: autoPublish && mode !== "practice" ? endsAt : null,
      mode,
      question_count: questionCount,
      block_copy: fd.get("block_copy") === "on",
      lock_device: fd.get("lock_device") === "on",
      webcam: fd.get("webcam") === "on",
      show_leaderboard: fd.get("show_leaderboard") === "on",
      certificate_min_percent: certificate,
    })
    .select("id")
    .single();
  if (error || !data) return { error: t("Couldn’t create the exam. Please check the details.") };
  // Its folder in the question bank and the template's sections
  await supabase.rpc("setup_paper", { p_exam: data.id, p_sections: template?.sections ?? [] });

  // Email the class about the new exam (in the background)
  const { data: emails } = await supabase.rpc("class_student_emails", { p_class: classId });
  const examId = data.id;
  after(() =>
    sendEmails(
      (emails ?? []) as { email: string; full_name: string }[],
      `New exam: ${title}`,
      [`A new exam, ${title}, has been scheduled for your class.`, `It opens ${new Date(startsAt).toUTCString()}.`],
      { href: `/exam/${examId}`, label: t("Open the exam") }
    )
  );
  redirect(`/teacher/exams/${data.id}/paper`);
}

export async function addExamQuestions(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const examId = str(fd, "exam_id");
  const ids = fd.getAll("question_id").map(String);
  const marks = Number(fd.get("marks") || 1);
  if (ids.length === 0) return { error: t("Tick at least one question to add.") };
  if (!Number.isFinite(marks) || marks <= 0) return { error: t("Marks must be more than zero.") };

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
  if (error) return { error: error.message.includes("locked") ? t(LOCKED) : t("Couldn’t add those questions.") };

  refresh();
  return { ok: t("Added {n} questions.", { n: ids.length }) };
}

export async function removeExamQuestion(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const { supabase } = await teacherClient();
  const { error } = await supabase
    .from("exam_questions")
    .delete()
    .eq("exam_id", str(fd, "exam_id"))
    .eq("question_id", str(fd, "question_id"));
  if (error) return { error: error.message.includes("locked") ? t(LOCKED) : t("Couldn’t remove this question.") };
  refresh();
  return { ok: t("Removed.") };
}

export async function setResultsPublished(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const publish = str(fd, "publish") === "true";
  const { supabase } = await teacherClient();
  const { error } = await supabase
    .from("exams")
    .update(publish ? { results_published: true } : { results_published: false, results_publish_at: null })
    .eq("id", str(fd, "exam_id"));
  if (error) {
    if (error.message.includes("after the exam closes")) {
      return { error: t("You can publish results after the exam closes. Set an automatic time instead.") };
    }
    return { error: t("Couldn’t update the results setting.") };
  }
  if (publish) {
    const examId = str(fd, "exam_id");
    const [{ data: emails }, { data: ex }] = await Promise.all([
      supabase.rpc("exam_result_emails", { p_exam: examId }),
      supabase.from("exams").select("title").eq("id", examId).single(),
    ]);
    const title = (ex as { title?: string } | null)?.title ?? t("your exam");
    after(() => sendEmails((emails ?? []) as { email: string; full_name: string }[], `Results are out: ${title}`, [`Your results for ${title} are now available.`], { href: `/exam/${examId}`, label: t("See my result") }));
  }
  refresh();
  return { ok: publish ? t("Results are now visible to students.") : t("Results hidden from students.") };
}

// Publish automatically at a set time (on or after the closing time). Empty clears it.
export async function setResultsSchedule(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const at = str(fd, "publish_at");
  const endsAt = str(fd, "ends_at");
  if (at && endsAt && new Date(at) < new Date(endsAt)) {
    return { error: t("Pick a time on or after the exam closes.") };
  }
  const { supabase } = await teacherClient();
  const { error } = await supabase
    .from("exams")
    .update({ results_publish_at: at || null })
    .eq("id", str(fd, "exam_id"));
  if (error) return { error: t("Couldn’t save the publish time.") };
  refresh();
  return { ok: at ? t("Results will publish automatically.") : t("Automatic publishing turned off."), at: Date.now() };
}

export async function duplicateExam(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const title = str(fd, "title");
  const classId = str(fd, "class_id");
  const startsAt = str(fd, "starts_at");
  const endsAt = str(fd, "ends_at");
  if (!title) return { error: t("Give the copy a title.") };
  if (!classId) return { error: t("Choose a class.") };
  if (!startsAt || !endsAt) return { error: t("Set when the copy opens and closes.") };
  if (new Date(endsAt) <= new Date(startsAt)) return { error: t("The closing time must be after the opening time.") };

  const { supabase } = await teacherClient();
  const { data, error } = await supabase.rpc("duplicate_exam", {
    p_exam: str(fd, "exam_id"),
    p_class: classId,
    p_title: title,
    p_starts: startsAt,
    p_ends: endsAt,
  });
  if (error || !data) return { error: t(error?.message ?? "") || t("Couldn’t copy this exam.") };
  redirect(`/teacher/exams/${data}`);
}

/* ---------------- Feedback ---------------- */

export async function saveFeedback(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const attemptId = str(fd, "attempt_id");
  const comment = str(fd, "comment");
  if (comment.length > 2000) return { error: t("Keep the comment under 2000 characters.") };

  const { supabase } = await teacherClient();
  const { error } = comment
    ? await supabase
        .from("attempt_feedback")
        .upsert({ attempt_id: attemptId, comment, updated_at: new Date().toISOString() }, { onConflict: "attempt_id" })
    : await supabase.from("attempt_feedback").delete().eq("attempt_id", attemptId);
  if (error) return { error: t("Couldn’t save the comment.") };
  refresh();
  return { ok: comment ? t("Comment saved. The student sees it with their result.") : t("Comment removed."), at: Date.now() };
}

/* ---------------- Announcements ---------------- */

export async function postAnnouncement(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const classId = str(fd, "class_id");
  const title = str(fd, "title");
  const body = str(fd, "body");
  if (!title) return { error: t("Give the announcement a title.") };
  if (title.length > 200 || body.length > 5000) return { error: t("That’s too long.") };
  const { supabase } = await teacherClient();
  const { error } = await supabase.from("announcements").insert({ class_id: classId, title, body });
  if (error) return { error: t("Couldn’t post it.") };
  const { data: emails } = await supabase.rpc("class_student_emails", { p_class: classId });
  after(() => sendEmails((emails ?? []) as { email: string; full_name: string }[], `Announcement: ${title}`, [title, body].filter(Boolean), { href: `/student/classes/${classId}`, label: t("Open the class") }));
  refresh();
  return { ok: t("Posted. Students see it on their dashboard."), at: Date.now() };
}

export async function deleteAnnouncement(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const { supabase } = await teacherClient();
  const { error } = await supabase.from("announcements").delete().eq("id", str(fd, "announcement_id"));
  if (error) return { error: t("Couldn’t delete it.") };
  refresh();
  return { ok: t("Deleted.") };
}

/* ---------------- End exam / device ---------------- */

export async function endExamNow(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const { supabase } = await teacherClient();
  const { data, error } = await supabase.rpc("end_exam_now", { p_exam: str(fd, "exam_id") });
  if (error) return { error: t(error.message ?? "") };
  refresh();
  const n = Number(data ?? 0);
  return { ok: n ? t("Exam ended. {n} students were submitted with what they had saved.", { n }) : t("Exam ended.") };
}

export async function unlockDevice(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const { supabase } = await teacherClient();
  const { error } = await supabase.rpc("unlock_attempt_device", { p_attempt: str(fd, "attempt_id") });
  if (error) return { error: t("Couldn’t unlock.") };
  refresh();
  return { ok: t("Unlocked. The student can continue on another device.") };
}

// Everything needed to run the tests of every coding answer in an exam (teacher's browser)
export async function getCodingWork(examId: string) {
  const t = await getT();
  const { supabase } = await teacherClient();
  const { data: attempts } = await supabase
    .from("attempts")
    .select("id, profiles(full_name)")
    .eq("exam_id", examId)
    .is("archived_at", null)
    .not("submitted_at", "is", null);
  const work: { attemptId: string; student: string; questionId: string; language: string; code: string; tests: { input: string; output: string }[]; marks: number }[] = [];
  for (const a of (attempts ?? []) as { id: string; profiles: unknown }[]) {
    const { data } = await supabase.rpc("get_attempt_review", { p_attempt: a.id });
    for (const r of (data ?? []) as { q_type: string; question_id: string; data: { language?: string }; response: { code?: string } | null; answer: { tests?: { input: string; output: string }[] } | null; marks: number; graded: boolean }[]) {
      if (r.q_type !== "coding" || r.graded || !r.response?.code?.trim()) continue;
      const p = Array.isArray(a.profiles) ? a.profiles[0] : a.profiles;
      work.push({
        attemptId: a.id,
        student: (p as { full_name?: string } | null)?.full_name || t("Student"),
        questionId: r.question_id,
        language: r.data?.language ?? "javascript",
        code: r.response.code,
        tests: r.answer?.tests ?? [],
        marks: Number(r.marks),
      });
    }
  }
  return work;
}

// Save the result of running a coding answer's tests
export async function saveCodingMark(attemptId: string, questionId: string, passed: number, total: number, marks: number) {
  const { supabase } = await teacherClient();
  const points = total > 0 ? Math.round(((marks * passed) / total) * 100) / 100 : 0;
  const { error } = await supabase.from("answer_grades").upsert(
    { attempt_id: attemptId, question_id: questionId, points, comment: `Passed ${passed} of ${total} tests` },
    { onConflict: "attempt_id,question_id" }
  );
  if (!error) refresh();
  return { ok: !error };
}

/* ---------------- Marking ---------------- */

// Teacher's mark (and comment) for one answer. Empty points removes the teacher's mark.
export async function saveGrade(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const attemptId = str(fd, "attempt_id");
  const questionId = str(fd, "question_id");
  const pointsIn = str(fd, "points");
  const comment = str(fd, "comment");
  const rubricRaw = str(fd, "rubric_scores");
  const { supabase } = await teacherClient();

  if (pointsIn === "") {
    const { error } = await supabase.from("answer_grades").delete().eq("attempt_id", attemptId).eq("question_id", questionId);
    if (error) return { error: t("Couldn’t remove the mark.") };
    refresh();
    return { ok: t("Back to the automatic mark."), at: Date.now() };
  }
  const points = Number(pointsIn);
  if (!Number.isFinite(points) || points < 0) return { error: t("Marks can’t be below zero.") };
  let rubricScores: number[] | null = null;
  try {
    const parsed = rubricRaw ? JSON.parse(rubricRaw) : null;
    rubricScores = Array.isArray(parsed) ? parsed.map(Number) : null;
  } catch {
    rubricScores = null;
  }
  const { error } = await supabase.from("answer_grades").upsert(
    {
      attempt_id: attemptId,
      question_id: questionId,
      points: Math.round(points * 100) / 100,
      comment: comment || null,
      rubric_scores: rubricScores,
    },
    { onConflict: "attempt_id,question_id" }
  );
  if (error) return { error: error.message.startsWith("Give at most") ? error.message + "." : t("Couldn’t save the mark.") };
  refresh();
  return { ok: t("Mark saved."), at: Date.now() };
}

/* ---------------- Extra time, late access, new attempt ---------------- */

export async function extendAttempt(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const minutes = Math.round(Number(fd.get("minutes")));
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > 600) return { error: t("Choose between 1 and 600 minutes.") };
  const { supabase } = await teacherClient();
  const { error } = await supabase.rpc("extend_attempt", { p_attempt: str(fd, "attempt_id"), p_minutes: minutes });
  if (error) return { error: t(error.message ?? "") };
  refresh();
  return { ok: t("Added {n} minutes. The student’s timer updates when their page refreshes.", { n: minutes }), at: Date.now() };
}

export async function allowNewAttempt(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const closesAt = str(fd, "closes_at");
  const { supabase } = await teacherClient();
  const { error } = await supabase.rpc("allow_new_attempt", { p_attempt: str(fd, "attempt_id"), p_closes_at: closesAt || null });
  if (error) return { error: t(error.message ?? "") };
  refresh();
  return { ok: t("Done. The student can start the exam again; this attempt stays in their history."), at: Date.now() };
}

export async function saveOverride(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const studentId = str(fd, "student_id");
  const extra = Math.round(Number(fd.get("extra_minutes") || 0));
  const closesAt = str(fd, "closes_at");
  if (!studentId) return { error: t("Choose a student.") };
  if (!Number.isFinite(extra) || extra < 0 || extra > 600) return { error: t("Extra time must be between 0 and 600 minutes.") };
  if (extra === 0 && !closesAt) return { error: t("Give extra minutes, a later closing time, or both.") };
  const { supabase } = await teacherClient();
  const { error } = await supabase.from("exam_overrides").upsert(
    { exam_id: str(fd, "exam_id"), student_id: studentId, extra_minutes: extra, closes_at: closesAt || null },
    { onConflict: "exam_id,student_id" }
  );
  if (error) return { error: t("Couldn’t save. Check the student is in this class.") };
  refresh();
  return { ok: t("Saved. It applies when the student starts the exam."), at: Date.now() };
}

export async function deleteOverride(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const { supabase } = await teacherClient();
  const { error } = await supabase.from("exam_overrides").delete().eq("exam_id", str(fd, "exam_id")).eq("student_id", str(fd, "student_id"));
  if (error) return { error: t("Couldn’t remove it.") };
  refresh();
  return { ok: t("Removed.") };
}

/* ---------------- Review requests ---------------- */

export async function answerReviewRequest(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const status = str(fd, "status");
  if (status !== "accepted" && status !== "rejected") return { error: t("Choose accept or decline.") };
  const reply = str(fd, "reply");
  if (reply.length > 1000) return { error: t("Keep the reply under 1000 characters.") };
  const { supabase } = await teacherClient();
  const { error } = await supabase
    .from("review_requests")
    .update({ status, reply: reply || null, resolved_at: new Date().toISOString() })
    .eq("id", str(fd, "request_id"));
  if (error) return { error: t("Couldn’t save the reply.") };
  refresh();
  return {
    ok: status === "accepted" ? t("Accepted. Change the mark on the question if needed.") : t("Declined. The student sees your reply."),
    at: Date.now(),
  };
}

export async function deleteExam(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const { supabase } = await teacherClient();
  const { error } = await supabase.from("exams").delete().eq("id", str(fd, "exam_id"));
  if (error) return { error: t("Couldn’t delete this exam.") };
  redirect("/teacher/exams");
}
