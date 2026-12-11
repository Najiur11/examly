import { db, one, countOf } from "@/lib/db";
import { currentInstituteId } from "@/lib/institute";
import { displayHtml } from "@/lib/rich";
import { toReviewItems, type ExamMode, type AnswerKey, type QuestionData, type QuestionType, type RubricLine } from "@/lib/results";

export type ClassRow = {
  id: string;
  name: string;
  description: string | null;
  join_code: string;
  created_at: string;
  studentCount: number;
};

export type OptionRow = { id: string; body: string; position: number };

export type QuestionRow = {
  id: string;
  type: QuestionType;
  body: string;
  topic: string | null;
  difficulty: number | null;
  created_at: string;
  options: OptionRow[];
  correctOptionIds: string[];
  imagePath: string | null;
  data: QuestionData;
  answer: AnswerKey;
  explanation: string | null;
  rubric: RubricLine[] | null;
  setId: string | null;
  bodyHtml: string | null;
};

export type ExamRow = {
  id: string;
  title: string;
  class_id: string;
  className: string;
  starts_at: string;
  ends_at: string;
  duration_minutes: number;
  negative_mark: number;
  shuffle_questions: boolean;
  results_published: boolean;
  results_publish_at: string | null;
  mode: ExamMode;
  question_count: number | null;
  block_copy: boolean;
  lock_device: boolean;
  webcam: boolean;
  show_leaderboard: boolean;
  certificate_min_percent: number | null;
  questionCount: number;
  attemptCount: number;
};

/* eslint-disable @typescript-eslint/no-explicit-any */

export async function getClasses(teacherId: string): Promise<ClassRow[]> {
  const supabase = await db();
  const { data } = await supabase
    .from("classes")
    .select("id, name, description, join_code, created_at, enrollments(count)")
    .eq("teacher_id", teacherId)
    .eq("institute_id", (await currentInstituteId()) ?? "")
    .order("created_at", { ascending: false });
  return ((data ?? []) as any[]).map((c) => ({ ...c, studentCount: countOf(c.enrollments) }));
}

export async function getClass(id: string) {
  const supabase = await db();
  const { data: cls } = await supabase
    .from("classes")
    .select("id, name, description, join_code, created_at")
    .eq("id", id)
    .maybeSingle();
  if (!cls) return null;

  const { data: enrollments } = await supabase
    .from("enrollments")
    .select("joined_at, student_id, profiles(full_name)")
    .eq("class_id", id)
    .order("joined_at", { ascending: true });

  const students = ((enrollments ?? []) as any[]).map((e) => ({
    id: e.student_id as string,
    joinedAt: e.joined_at as string,
    name: (one(e.profiles) as any)?.full_name || "Unnamed student",
  }));

  return { ...(cls as any), students } as {
    id: string;
    name: string;
    description: string | null;
    join_code: string;
    created_at: string;
    students: { id: string; joinedAt: string; name: string }[];
  };
}

export async function getQuestions(teacherId: string): Promise<QuestionRow[]> {
  const supabase = await db();
  const { data } = await supabase
    .from("questions")
    .select("id, type, body, body_html, topic, difficulty, created_at, image_path, data, set_id, question_options(id, body, position), answer_keys(correct_option_id), question_secrets(answer, explanation, rubric)")
    .eq("teacher_id", teacherId)
    .eq("institute_id", (await currentInstituteId()) ?? "")
    .order("created_at", { ascending: false });
  return ((data ?? []) as any[]).map((q) => ({
    id: q.id,
    type: (q.type ?? "mcq_single") as QuestionType,
    body: q.body,
    topic: q.topic,
    difficulty: q.difficulty,
    created_at: q.created_at,
    options: ([...(q.question_options ?? [])] as OptionRow[]).sort((a, b) => a.position - b.position),
    correctOptionIds: ((q.answer_keys ?? []) as any[]).map((k) => k.correct_option_id as string),
    imagePath: q.image_path ?? null,
    data: (q.data ?? {}) as QuestionData,
    answer: ((one(q.question_secrets) as any)?.answer ?? {}) as AnswerKey,
    explanation: (one(q.question_secrets) as any)?.explanation ?? null,
    rubric: ((one(q.question_secrets) as any)?.rubric ?? null) as RubricLine[] | null,
    setId: (q.set_id as string | null) ?? null,
    bodyHtml: displayHtml(q.body_html as string | null),
  }));
}

// The teacher's folders in the current institute
export async function getFolders(): Promise<{ id: string; name: string }[]> {
  const supabase = await db();
  const { data } = await supabase
    .from("question_sets")
    .select("id, name")
    .eq("institute_id", (await currentInstituteId()) ?? "")
    .order("created_at", { ascending: false });
  return (data ?? []) as { id: string; name: string }[];
}

function toExam(e: any): ExamRow {
  return {
    id: e.id,
    title: e.title,
    class_id: e.class_id,
    className: (one(e.classes) as any)?.name ?? "",
    starts_at: e.starts_at,
    ends_at: e.ends_at,
    duration_minutes: e.duration_minutes,
    negative_mark: Number(e.negative_mark ?? 0),
    shuffle_questions: e.shuffle_questions,
    results_published: e.results_published,
    results_publish_at: e.results_publish_at ?? null,
    mode: (e.mode ?? "standard") as ExamMode,
    question_count: e.question_count ?? null,
    block_copy: !!e.block_copy,
    lock_device: !!e.lock_device,
    webcam: !!e.webcam,
    show_leaderboard: !!e.show_leaderboard,
    certificate_min_percent: e.certificate_min_percent ?? null,
    questionCount: countOf(e.exam_questions),
    attemptCount: countOf(e.attempts),
  };
}

const examSelect =
  "id, title, class_id, starts_at, ends_at, duration_minutes, negative_mark, shuffle_questions, results_published, results_publish_at, mode, question_count, block_copy, lock_device, webcam, show_leaderboard, certificate_min_percent, classes(name), exam_questions(count), attempts(count)";

export async function getExams(opts: { classId?: string; upcomingOnly?: boolean; limit?: number } = {}): Promise<ExamRow[]> {
  const supabase = await db();
  // Only exams in the institute the teacher is working in
  let q = supabase.from("exams").select(examSelect.replace("classes(name)", "classes!inner(name, institute_id)")).eq("classes.institute_id", (await currentInstituteId()) ?? "");
  if (opts.classId) q = q.eq("class_id", opts.classId);
  if (opts.upcomingOnly) q = q.gte("ends_at", new Date().toISOString());
  q = q.order("starts_at", { ascending: !!opts.upcomingOnly });
  if (opts.limit) q = q.limit(opts.limit);
  const { data } = await q;
  return ((data ?? []) as any[]).map(toExam);
}

// Submits and grades attempts whose time ran out (works without pg_cron)
export async function finalizeExpired(examId?: string) {
  const supabase = await db();
  await supabase.rpc("finalize_expired_attempts", examId ? { p_exam: examId } : {});
}

export async function getExam(id: string) {
  const supabase = await db();
  const { data: exam } = await supabase.from("exams").select(examSelect).eq("id", id).maybeSingle();
  if (!exam) return null;

  const [{ data: eqs }, { data: attempts }, { data: enrolled }, { data: overrides }, { data: requests }, { data: log }] = await Promise.all([
    supabase
      .from("exam_questions")
      .select("question_id, position, marks, questions(body, topic, type, question_options(id, body, position), answer_keys(correct_option_id))")
      .eq("exam_id", id)
      .order("position", { ascending: true }),
    supabase
      .from("attempts")
      .select(
        "id, started_at, submitted_at, deadline, archived_at, student_id, device_id, profiles(full_name), results(score, max_score, pending_count), attempt_events(kind), question_results(question_id, points, max_points, outcome), answers(question_id, selected_option_id, selected_option_ids)"
      )
      .eq("exam_id", id)
      .order("started_at", { ascending: true }),
    supabase.from("enrollments").select("student_id, profiles(full_name)").eq("class_id", (exam as any).class_id),
    supabase.from("exam_overrides").select("student_id, extra_minutes, closes_at").eq("exam_id", id),
    supabase
      .from("review_requests")
      .select("id, attempt_id, question_id, message, status, reply, created_at, attempts!inner(exam_id, profiles(full_name))")
      .eq("attempts.exam_id", id)
      .order("created_at", { ascending: false }),
    supabase.from("audit_log").select("id, at, actor_id, attempt_id, action, details").eq("exam_id", id).order("at", { ascending: false }).limit(60),
  ]);

  const names = new Map<string, string>(
    ((enrolled ?? []) as any[]).map((e) => [e.student_id as string, (one(e.profiles) as any)?.full_name || "Unnamed student"])
  );

  const allAttempts = ((attempts ?? []) as any[]).map((a) => {
    const result = one(a.results) as any;
    const events = (a.attempt_events ?? []) as { kind: string }[];
    return {
      id: a.id as string,
      studentId: a.student_id as string,
      studentName: (one(a.profiles) as any)?.full_name || names.get(a.student_id) || "Unnamed student",
      startedAt: a.started_at as string,
      submittedAt: (a.submitted_at as string | null) ?? null,
      deadline: a.deadline as string,
      archivedAt: (a.archived_at as string | null) ?? null,
      score: result ? Number(result.score) : null,
      maxScore: result ? Number(result.max_score) : null,
      pending: result ? Number(result.pending_count ?? 0) : 0,
      tabLeaves: events.filter((e) => e.kind === "tab_hidden").length,
      fullscreenExits: events.filter((e) => e.kind === "fullscreen_exit").length,
      otherFlags: events.filter((e) => ["copy_blocked", "paste_blocked", "camera_off", "ip_change", "other_device"].includes(e.kind)).length,
      questionResults: ((a.question_results ?? []) as any[]).map((r) => ({
        questionId: r.question_id as string,
        points: Number(r.points),
        max: Number(r.max_points),
        outcome: r.outcome as string,
      })),
      choices: ((a.answers ?? []) as any[]).map((r) => ({
        questionId: r.question_id as string,
        ids: (r.selected_option_ids?.length ? r.selected_option_ids : r.selected_option_id ? [r.selected_option_id] : []) as string[],
      })),
    };
  });
  const attemptRows = allAttempts.filter((a) => !a.archivedAt);
  const allAttemptNames = new Map(allAttempts.map((a) => [a.id, a.studentName]));
  const history = allAttempts.filter((a) => a.archivedAt);

  // Students in the class who never started this exam
  const started = new Set(attemptRows.map((a) => a.studentId));
  const notStarted = [...names.entries()]
    .filter(([sid]) => !started.has(sid))
    .map(([sid, name]) => ({ id: sid, name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    exam: toExam(exam),
    questions: ((eqs ?? []) as any[]).map((r) => {
      const q = one(r.questions) as any;
      return {
        id: r.question_id as string,
        position: r.position as number,
        marks: Number(r.marks),
        body: q?.body ?? "",
        topic: q?.topic ?? null,
        type: (q?.type ?? "mcq_single") as QuestionType,
        options: ([...(q?.question_options ?? [])] as any[])
          .sort((x, y) => x.position - y.position)
          .map((o) => ({ id: o.id as string, body: o.body as string })),
        correctIds: ((q?.answer_keys ?? []) as any[]).map((k) => k.correct_option_id as string),
      };
    }),
    attempts: attemptRows,
    history,
    notStarted,
    students: [...names.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
    overrides: ((overrides ?? []) as any[]).map((o) => ({
      studentId: o.student_id as string,
      studentName: names.get(o.student_id) ?? "Unnamed student",
      extraMinutes: Number(o.extra_minutes ?? 0),
      closesAt: (o.closes_at as string | null) ?? null,
    })),
    log: ((log ?? []) as any[]).map((l) => ({
      id: Number(l.id),
      at: l.at as string,
      actorId: (l.actor_id as string | null) ?? null,
      attemptId: (l.attempt_id as string | null) ?? null,
      action: l.action as string,
      details: (l.details ?? null) as Record<string, unknown> | null,
      studentName: l.attempt_id ? (allAttemptNames.get(l.attempt_id) ?? null) : null,
    })),
    requests: ((requests ?? []) as any[]).map((r) => ({
      id: r.id as string,
      attemptId: r.attempt_id as string,
      questionId: (r.question_id as string | null) ?? null,
      message: r.message as string,
      status: r.status as "open" | "accepted" | "rejected",
      reply: (r.reply as string | null) ?? null,
      createdAt: r.created_at as string,
      studentName: (one((one(r.attempts) as any)?.profiles) as any)?.full_name || "Unnamed student",
    })),
  };
}

// One student's attempt, for the teacher: answers, fair-play log, comments, requests
export async function getAttemptDetail(examId: string, attemptId: string) {
  const supabase = await db();
  const { data: attempt } = await supabase
    .from("attempts")
    .select(
      "id, exam_id, student_id, started_at, deadline, submitted_at, archived_at, device_id, ip, profiles(full_name), results(score, max_score, pending_count), attempt_events(kind, detail, created_at), attempt_feedback(comment, updated_at)"
    )
    .eq("id", attemptId)
    .eq("exam_id", examId)
    .maybeSingle();
  if (!attempt) return null;

  const a = attempt as any;
  const [{ data: review }, { data: requests }, { data: others }] = await Promise.all([
    supabase.rpc("get_attempt_review", { p_attempt: attemptId }),
    supabase
      .from("review_requests")
      .select("id, question_id, message, status, reply, created_at")
      .eq("attempt_id", attemptId)
      .order("created_at", { ascending: true }),
    supabase
      .from("attempts")
      .select("id, started_at, archived_at, results(score, max_score)")
      .eq("exam_id", examId)
      .eq("student_id", a.student_id)
      .order("started_at", { ascending: true }),
  ]);
  const result = one(a.results) as any;
  const feedback = one(a.attempt_feedback) as any;
  const items = toReviewItems(review).map((i) => ({ ...i, bodyHtml: displayHtml(i.bodyHtml) }));

  // Short-lived links to files the student handed in
  const fileLinks: Record<string, string> = {};
  for (const it of items) {
    if (it.type === "file_upload" && it.response?.path) {
      const { data } = await supabase.storage.from("answer-files").createSignedUrl(it.response.path, 60 * 60);
      if (data?.signedUrl) fileLinks[it.questionId] = data.signedUrl;
    }
  }

  // Webcam snapshots (if the exam used the webcam)
  const { data: shots } = await supabase.storage.from("proctor-snapshots").list(attemptId, { limit: 100, sortBy: { column: "name", order: "asc" } });
  const shotPaths = ((shots ?? []) as any[]).filter((f) => f.name && !f.name.startsWith(".")).map((f) => `${attemptId}/${f.name}`);
  const { data: signed } = shotPaths.length
    ? await supabase.storage.from("proctor-snapshots").createSignedUrls(shotPaths, 60 * 60)
    : { data: [] as { signedUrl: string; path: string | null }[] };
  const snapshots = ((signed ?? []) as any[])
    .filter((s) => s.signedUrl)
    .map((s) => ({ url: s.signedUrl as string, at: new Date(Number(String(s.path ?? "").split("/").pop()?.split(".")[0])).toISOString() }));

  return {
    id: a.id as string,
    deviceLocked: !!a.device_id,
    ip: (a.ip as string | null) ?? null,
    snapshots,
    studentId: a.student_id as string,
    studentName: (one(a.profiles) as any)?.full_name || "Unnamed student",
    startedAt: a.started_at as string,
    deadline: a.deadline as string,
    submittedAt: (a.submitted_at as string | null) ?? null,
    archivedAt: (a.archived_at as string | null) ?? null,
    score: result ? Number(result.score) : null,
    maxScore: result ? Number(result.max_score) : null,
    pending: result ? Number(result.pending_count ?? 0) : 0,
    events: ((a.attempt_events ?? []) as any[])
      .map((e) => ({ kind: e.kind as string, at: e.created_at as string, detail: (e.detail as string | null) ?? null }))
      .sort((x, y) => x.at.localeCompare(y.at)),
    comment: (feedback?.comment as string | undefined) ?? "",
    review: items,
    fileLinks,
    requests: ((requests ?? []) as any[]).map((r) => ({
      id: r.id as string,
      questionId: (r.question_id as string | null) ?? null,
      message: r.message as string,
      status: r.status as "open" | "accepted" | "rejected",
      reply: (r.reply as string | null) ?? null,
      createdAt: r.created_at as string,
    })),
    attemptsOfStudent: ((others ?? []) as any[]).map((o) => {
      const r = one(o.results) as any;
      return {
        id: o.id as string,
        startedAt: o.started_at as string,
        archived: !!o.archived_at,
        score: r ? Number(r.score) : null,
        maxScore: r ? Number(r.max_score) : null,
      };
    }),
  };
}
export async function getOverviewCounts(teacherId: string) {
  const supabase = await db();
  const inst = (await currentInstituteId()) ?? "";
  const [classes, students, questions, exams] = await Promise.all([
    supabase.from("classes").select("id", { count: "exact", head: true }).eq("teacher_id", teacherId).eq("institute_id", inst),
    supabase.from("enrollments").select("student_id, classes!inner(institute_id)", { count: "exact", head: true }).eq("classes.institute_id", inst),
    supabase.from("questions").select("id", { count: "exact", head: true }).eq("teacher_id", teacherId).eq("institute_id", inst),
    supabase.from("exams").select("id, classes!inner(institute_id)", { count: "exact", head: true }).eq("classes.institute_id", inst),
  ]);
  return {
    classes: classes.count ?? 0,
    students: students.count ?? 0,
    questions: questions.count ?? 0,
    exams: exams.count ?? 0,
  };
}

export async function getAnnouncements(classId: string) {
  const supabase = await db();
  const { data } = await supabase.from("announcements").select("id, title, body, created_at").eq("class_id", classId).order("created_at", { ascending: false }).limit(50);
  return ((data ?? []) as any[]).map((a) => ({ id: a.id as string, title: a.title as string, body: (a.body as string) ?? "", createdAt: a.created_at as string }));
}

// Topic report for a class: how the class does on each topic, and each student's weakest topic
export async function getClassTopicReport(classId: string) {
  const supabase = await db();
  const { data } = await supabase
    .from("question_results")
    .select("points, max_points, outcome, questions(topic), attempts!inner(student_id, archived_at, profiles(full_name), exams!inner(class_id))")
    .eq("attempts.exams.class_id", classId)
    .is("attempts.archived_at", null)
    .neq("outcome", "pending");
  type Acc = { earned: number; possible: number; answered: number };
  const topics = new Map<string, Acc>();
  const students = new Map<string, { name: string; topics: Map<string, Acc> }>();
  for (const r of (data ?? []) as any[]) {
    const topic = ((one(r.questions) as any)?.topic as string | null) || "No topic";
    const a = one(r.attempts) as any;
    const add = (m: Map<string, Acc>) => {
      const t = m.get(topic) ?? { earned: 0, possible: 0, answered: 0 };
      t.earned += Math.max(0, Number(r.points));
      t.possible += Number(r.max_points);
      t.answered += 1;
      m.set(topic, t);
    };
    add(topics);
    const sid = a?.student_id as string;
    if (!students.has(sid)) students.set(sid, { name: (one(a?.profiles) as any)?.full_name || "Unnamed student", topics: new Map() });
    add(students.get(sid)!.topics);
  }
  const pct = (t: Acc) => (t.possible > 0 ? t.earned / t.possible : 0);
  return {
    topics: [...topics.entries()].map(([topic, t]) => ({ topic, percent: Math.round(pct(t) * 100), answered: t.answered })).sort((a, b) => a.percent - b.percent),
    students: [...students.entries()]
      .map(([id, s]) => {
        const weak = [...s.topics.entries()].filter(([, t]) => t.answered >= 2).sort((a, b) => pct(a[1]) - pct(b[1]))[0];
        return { id, name: s.name, weakTopic: weak ? weak[0] : null, weakPercent: weak ? Math.round(pct(weak[1]) * 100) : null };
      })
      .filter((s) => s.weakTopic && (s.weakPercent ?? 100) < 60)
      .sort((a, b) => (a.weakPercent ?? 0) - (b.weakPercent ?? 0)),
  };
}
