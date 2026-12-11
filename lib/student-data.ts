import { currentInstituteId } from "@/lib/institute";
import { db, one } from "@/lib/db";
import { instituteLogoUrl } from "@/lib/storage";
import { displayHtml } from "@/lib/rich";
import { deviceAndIp } from "@/lib/device";
import { seededShuffle } from "@/lib/shuffle";
import {
  toReviewItems,
  type ExamMode,
  type FreeResponse,
  type QuestionData,
  type QuestionType,
  type ReviewItem,
} from "@/lib/results";

/* eslint-disable @typescript-eslint/no-explicit-any */

export type StudentExam = {
  id: string;
  title: string;
  classId: string;
  className: string;
  starts_at: string;
  ends_at: string;
  // Closing time for this student (later if the teacher gave late access)
  closesAt: string;
  duration_minutes: number;
  extraMinutes: number;
  mode: ExamMode;
  results_published: boolean;
  results_publish_at: string | null;
  attempt: { id: string; submittedAt: string | null; deadline: string } | null;
  score: number | null;
  maxScore: number | null;
  pending: number;
};

export async function getMyClasses(studentId: string) {
  const supabase = await db();
  const inst = await currentInstituteId();
  // Only the classes of the institute the student is looking at
  let q = supabase
    .from("enrollments")
    .select("joined_at, classes!inner(id, name, description, institute_id)")
    .eq("student_id", studentId);
  if (inst) q = q.eq("classes.institute_id", inst);
  const { data } = await q.order("joined_at", { ascending: false });
  return ((data ?? []) as any[])
    .map((e) => one(e.classes) as any)
    .filter(Boolean)
    .map((c) => ({ id: c.id as string, name: c.name as string, description: (c.description as string | null) ?? null }));
}

const later = (a: string, b: string | null | undefined) => (b && new Date(b) > new Date(a) ? b : a);

export async function getMyExams(studentId: string): Promise<StudentExam[]> {
  const supabase = await db();
  const [{ data: exams }, { data: attempts }, { data: overrides }] = await Promise.all([
    (async () => {
      const inst = await currentInstituteId();
      let q = supabase
        .from("exams")
        .select("id, class_id, title, starts_at, ends_at, duration_minutes, mode, results_published, results_publish_at, classes!inner(name, institute_id)");
      if (inst) q = q.eq("classes.institute_id", inst);
      return q.order("starts_at", { ascending: true });
    })(),
    supabase
      .from("attempts")
      .select("id, exam_id, submitted_at, deadline, results(score, max_score, pending_count)")
      .eq("student_id", studentId)
      .is("archived_at", null),
    supabase.from("exam_overrides").select("exam_id, extra_minutes, closes_at").eq("student_id", studentId),
  ]);

  const byExam = new Map(((attempts ?? []) as any[]).map((a) => [a.exam_id as string, a]));
  const ov = new Map(((overrides ?? []) as any[]).map((o) => [o.exam_id as string, o]));

  return ((exams ?? []) as any[]).map((e) => {
    const a = byExam.get(e.id);
    const r = a ? (one(a.results) as any) : null;
    const o = ov.get(e.id);
    return {
      id: e.id,
      title: e.title,
      classId: e.class_id,
      className: (one(e.classes) as any)?.name ?? "",
      starts_at: e.starts_at,
      ends_at: e.ends_at,
      closesAt: later(e.ends_at, o?.closes_at),
      duration_minutes: e.duration_minutes,
      extraMinutes: Number(o?.extra_minutes ?? 0),
      mode: (e.mode ?? "standard") as ExamMode,
      results_published: e.results_published,
      results_publish_at: e.results_publish_at ?? null,
      attempt: a ? { id: a.id, submittedAt: a.submitted_at ?? null, deadline: a.deadline } : null,
      score: r ? Number(r.score) : null,
      maxScore: r ? Number(r.max_score) : null,
      pending: r ? Number(r.pending_count ?? 0) : 0,
    };
  });
}

// Reopening an exam already started: checks the device (one-device exams) and notes a new network
export async function resumeAttempt(examId: string): Promise<{ blocked: boolean }> {
  const supabase = await db();
  const { device, ip } = await deviceAndIp();
  const { error } = await supabase.rpc("start_attempt", { p_exam: examId, p_device: device, p_ip: ip });
  return { blocked: !!error?.message.includes("another device") };
}

// Latest announcements from the student's classes
export async function getMyAnnouncements(limit = 20, classId?: string) {
  const supabase = await db();
  let q = supabase.from("announcements").select("id, class_id, title, body, created_at, classes(name)").order("created_at", { ascending: false }).limit(limit);
  if (classId) q = q.eq("class_id", classId);
  const { data } = await q;
  return ((data ?? []) as any[]).map((a) => ({
    id: a.id as string,
    classId: a.class_id as string,
    className: (one(a.classes) as any)?.name ?? "",
    title: a.title as string,
    body: (a.body as string) ?? "",
    createdAt: a.created_at as string,
  }));
}

// Leaderboard (top 10 + me) when the teacher turned it on and results are out
// Every student in the class has submitted (results may then be published early)
export async function examAllDone(examId: string) {
  const supabase = await db();
  const { data } = await supabase.rpc("exam_all_done", { p_exam: examId });
  return data === true;
}

export async function getLeaderboard(examId: string) {
  const supabase = await db();
  const { data } = await supabase.rpc("exam_leaderboard", { p_exam: examId });
  return ((data ?? []) as any[]).map((r) => ({
    rank: Number(r.rank),
    name: (r.name as string) || "Student",
    score: Number(r.score),
    max: Number(r.max_score),
    isMe: !!r.is_me,
  }));
}

// Submits and grades this student's attempts whose time ran out (works without pg_cron)
export async function finalizeMine() {
  const supabase = await db();
  await supabase.rpc("finalize_expired_attempts", {});
}

export type RunnerQuestion = {
  id: string;
  type: QuestionType;
  body: string;
  marks: number;
  bodyHtml?: string | null;
  sectionId?: string | null;
  imagePath: string | null;
  data: QuestionData;
  options: { id: string; body: string }[];
};

// What the student has answered so far, for any question type
export type SavedAnswer = { ids?: string[]; resp?: FreeResponse; locked?: boolean };

export type PracticeFeedback = {
  outcome: string;
  points: number;
  correct_option_ids: string[];
  answer: { accepted?: string[]; blanks?: string[][]; pairs?: Record<string, string>; order?: string[] };
  explanation: string | null;
};

export async function getExamForStudent(examId: string, studentId: string) {
  const supabase = await db();
  const [{ data: exam }, { data: attempt }, { data: override }] = await Promise.all([
    supabase
      .from("exams")
      .select(
        "id, title, starts_at, ends_at, duration_minutes, negative_mark, shuffle_questions, mode, question_count, results_published, results_publish_at, block_copy, lock_device, webcam, show_leaderboard, certificate_min_percent, subject, instructions, instructions_html, classes(name, institutes(name, logo_path))"
      )
      .eq("id", examId)
      .maybeSingle(),
    supabase
      .from("attempts")
      .select("id, started_at, deadline, submitted_at, question_ids, results(score, max_score, pending_count), attempt_feedback(comment)")
      .eq("exam_id", examId)
      .eq("student_id", studentId)
      .is("archived_at", null)
      .maybeSingle(),
    supabase.from("exam_overrides").select("extra_minutes, closes_at").eq("exam_id", examId).eq("student_id", studentId).maybeSingle(),
  ]);
  if (!exam) return null;

  const e = exam as any;
  const a = attempt as any;
  const r = a ? (one(a.results) as any) : null;
  const o = override as any;

  return {
    exam: {
      id: e.id as string,
      title: e.title as string,
      className: (one(e.classes) as any)?.name ?? "",
      instituteName: ((one((one(e.classes) as any)?.institutes) as any)?.name as string | undefined) ?? null,
      instituteLogo: instituteLogoUrl((one((one(e.classes) as any)?.institutes) as any)?.logo_path),
      subject: (e.subject as string | null) ?? null,
      instructions: (e.instructions as string | null) ?? null,
      instructionsHtml: displayHtml(e.instructions_html as string | null),
      starts_at: e.starts_at as string,
      ends_at: e.ends_at as string,
      closesAt: later(e.ends_at, o?.closes_at),
      duration_minutes: e.duration_minutes as number,
      extraMinutes: Number(o?.extra_minutes ?? 0),
      negative_mark: Number(e.negative_mark ?? 0),
      shuffle: Boolean(e.shuffle_questions),
      mode: (e.mode ?? "standard") as ExamMode,
      question_count: (e.question_count as number | null) ?? null,
      results_published: Boolean(e.results_published),
      results_publish_at: (e.results_publish_at as string | null) ?? null,
      block_copy: !!e.block_copy,
      lock_device: !!e.lock_device,
      webcam: !!e.webcam,
      show_leaderboard: !!e.show_leaderboard,
      certificate_min_percent: (e.certificate_min_percent as number | null) ?? null,
    },
    attempt: a
      ? {
          id: a.id as string,
          deadline: a.deadline as string,
          submittedAt: (a.submitted_at as string | null) ?? null,
          questionIds: (a.question_ids as string[] | null) ?? null,
          score: r ? Number(r.score) : null,
          maxScore: r ? Number(r.max_score) : null,
          pending: r ? Number(r.pending_count ?? 0) : 0,
          // Only readable once results are out (database rule)
          comment: ((one(a.attempt_feedback) as any)?.comment as string | undefined) ?? null,
        }
      : null,
  };
}

function toRunnerQuestion(q: any, marks: number, shuffleOptions: string | null): RunnerQuestion {
  const options = ([...(q.question_options ?? [])] as any[])
    .sort((x, y) => x.position - y.position)
    .map((o) => ({ id: o.id as string, body: o.body as string }));
  return {
    id: q.id as string,
    type: (q.type ?? "mcq_single") as QuestionType,
    body: q.body as string,
    bodyHtml: displayHtml(q.body_html as string | null),
    marks,
    imagePath: (q.image_path as string | null) ?? null,
    data: (q.data ?? {}) as QuestionData,
    // True/false keeps its order; other choices shuffle when the exam shuffles
    options: shuffleOptions && q.type !== "true_false" ? seededShuffle(options, shuffleOptions) : options,
  };
}

const QUESTION_FIELDS = "id, type, body, body_html, image_path, data, question_options(id, body, position)";

// Questions and saved answers for an open attempt (only readable once the exam has opened)
export async function getRunnerData(
  examId: string,
  attempt: { id: string; questionIds: string[] | null },
  opts: { shuffle: boolean; mode: ExamMode }
) {
  const supabase = await db();
  const [{ data: rows }, { data: answers }, { data: secRows }] = await Promise.all([
    supabase
      .from("exam_questions")
      .select(`position, marks, section_id, questions(${QUESTION_FIELDS})`)
      .eq("exam_id", examId)
      .order("position", { ascending: true }),
    supabase.from("answers").select("question_id, selected_option_id, selected_option_ids, response, locked").eq("attempt_id", attempt.id),
    supabase.from("exam_sections").select("id, title, instructions, instructions_html, position").eq("exam_id", examId).order("position", { ascending: true }),
  ]);
  const sections: PaperSection[] = ((secRows ?? []) as any[]).map((x) => ({ id: x.id, title: x.title, instructions: x.instructions ?? null, html: displayHtml(x.instructions_html) }));

  const shuffleSeed = opts.shuffle ? attempt.id : null;
  let questions: RunnerQuestion[] = ((rows ?? []) as any[])
    .map((r) => {
      const q = one(r.questions) as any;
      return q ? ({ ...toRunnerQuestion(q, Number(r.marks), shuffleSeed ? shuffleSeed + q.id : null), sectionId: (r.section_id as string | null) ?? null } as RunnerQuestion) : null;
    })
    .filter((q): q is RunnerQuestion => q !== null);

  if (attempt.questionIds) {
    // This student's own set (random pick or adaptive), in the order it was given
    const byId = new Map(questions.map((q) => [q.id, q]));
    questions = attempt.questionIds.map((id) => byId.get(id)).filter((q): q is RunnerQuestion => !!q);
    if (opts.shuffle && opts.mode !== "adaptive") questions = seededShuffle(questions, attempt.id);
  } else if (opts.shuffle) {
    questions = seededShuffle(questions, attempt.id);
  }
  // A paper with sections: keep each section together, in the section order
  if (sections.length > 0 && opts.mode === "standard") {
    const rank = new Map(sections.map((x, i) => [x.id, i]));
    questions = questions
      .map((q, i) => ({ q, i }))
      .sort((a, b) => (rank.get(a.q.sectionId ?? "") ?? sections.length) - (rank.get(b.q.sectionId ?? "") ?? sections.length) || a.i - b.i)
      .map((x) => x.q);
  }

  const saved: Record<string, SavedAnswer> = {};
  for (const ans of (answers ?? []) as any[]) {
    const ids: string[] = ans.selected_option_ids?.length ? ans.selected_option_ids : ans.selected_option_id ? [ans.selected_option_id] : [];
    saved[ans.question_id] = {
      ids: ids.length ? ids : undefined,
      resp: (ans.response as FreeResponse | null) ?? undefined,
      locked: !!ans.locked,
    };
  }

  // Practice: show the feedback again for answers already checked
  const feedback: Record<string, PracticeFeedback> = {};
  if (opts.mode === "practice") {
    const locked = Object.entries(saved).filter(([, v]) => v.locked);
    const results = await Promise.all(
      locked.map(([qid]) => supabase.rpc("check_practice_answer", { p_attempt: attempt.id, p_question: qid }))
    );
    locked.forEach(([qid], i) => {
      if (results[i].data) feedback[qid] = results[i].data as PracticeFeedback;
    });
  }
  return { questions, saved, feedback, sections };
}

export type PaperSection = { id: string; title: string; instructions: string | null; html?: string | null };

// One question for the adaptive runner
export async function getRunnerQuestion(examId: string, questionId: string): Promise<RunnerQuestion | null> {
  const supabase = await db();
  const { data } = await supabase
    .from("exam_questions")
    .select(`marks, questions(${QUESTION_FIELDS})`)
    .eq("exam_id", examId)
    .eq("question_id", questionId)
    .maybeSingle();
  const q = data ? (one((data as any).questions) as any) : null;
  return q ? toRunnerQuestion(q, Number((data as any).marks), null) : null;
}

export async function getReview(attemptId: string): Promise<{ items: ReviewItem[]; fileLinks: Record<string, string> }> {
  const supabase = await db();
  const { data, error } = await supabase.rpc("get_attempt_review", { p_attempt: attemptId });
  if (error || !data) return { items: [], fileLinks: {} };
  const items = toReviewItems(data).map((i) => ({ ...i, bodyHtml: displayHtml(i.bodyHtml) }));
  const fileLinks: Record<string, string> = {};
  for (const it of items) {
    if (it.type === "file_upload" && it.response?.path) {
      const { data: link } = await supabase.storage.from("answer-files").createSignedUrl(it.response.path, 60 * 60);
      if (link?.signedUrl) fileLinks[it.questionId] = link.signedUrl;
    }
  }
  return { items, fileLinks };
}

export async function getMyRequests(attemptId: string) {
  const supabase = await db();
  const { data } = await supabase
    .from("review_requests")
    .select("id, question_id, message, status, reply, created_at")
    .eq("attempt_id", attemptId)
    .order("created_at", { ascending: true });
  return ((data ?? []) as any[]).map((r) => ({
    id: r.id as string,
    questionId: (r.question_id as string | null) ?? null,
    message: r.message as string,
    status: r.status as "open" | "accepted" | "rejected",
    reply: (r.reply as string | null) ?? null,
  }));
}

/* ---------- Progress over time ---------- */

export type ProgressPoint = { attemptId: string; examTitle: string; className: string; at: string; percent: number; score: number; max: number };
export type TopicStat = { topic: string; earned: number; possible: number; answered: number };

export async function getProgress(studentId: string) {
  const supabase = await db();
  // Both tables only return rows whose results are visible to the student
  const [{ data: results }, { data: qrs }] = await Promise.all([
    supabase
      .from("results")
      .select("score, max_score, pending_count, attempts!inner(id, student_id, submitted_at, exams(title, classes(name)))")
      .eq("attempts.student_id", studentId),
    supabase
      .from("question_results")
      .select("points, max_points, outcome, questions(topic), attempts!inner(student_id)")
      .eq("attempts.student_id", studentId),
  ]);

  const points: ProgressPoint[] = ((results ?? []) as any[])
    .map((r) => {
      const a = one(r.attempts) as any;
      const ex = one(a?.exams) as any;
      const max = Number(r.max_score);
      const score = Number(r.score);
      return {
        attemptId: a?.id as string,
        examTitle: ex?.title ?? "Exam",
        className: (one(ex?.classes) as any)?.name ?? "",
        at: (a?.submitted_at as string) ?? "",
        percent: max > 0 ? Math.max(0, Math.round((score / max) * 100)) : 0,
        score,
        max,
      };
    })
    .filter((p) => p.at)
    .sort((x, y) => x.at.localeCompare(y.at));

  const topics = new Map<string, TopicStat>();
  for (const q of (qrs ?? []) as any[]) {
    if (q.outcome === "pending") continue;
    const topic = ((one(q.questions) as any)?.topic as string | null) || "No topic";
    const t = topics.get(topic) ?? { topic, earned: 0, possible: 0, answered: 0 };
    t.earned += Math.max(0, Number(q.points));
    t.possible += Number(q.max_points);
    t.answered += 1;
    topics.set(topic, t);
  }
  return { points, topics: [...topics.values()].sort((a, b) => a.earned / (a.possible || 1) - b.earned / (b.possible || 1)) };
}
