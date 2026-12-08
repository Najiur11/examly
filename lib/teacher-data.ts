import { db, one, countOf } from "@/lib/db";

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
  body: string;
  topic: string | null;
  difficulty: number | null;
  created_at: string;
  options: OptionRow[];
  correctOptionId: string | null;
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
    .select("id, body, topic, difficulty, created_at, question_options(id, body, position), answer_keys(correct_option_id)")
    .eq("teacher_id", teacherId)
    .order("created_at", { ascending: false });
  return ((data ?? []) as any[]).map((q) => ({
    id: q.id,
    body: q.body,
    topic: q.topic,
    difficulty: q.difficulty,
    created_at: q.created_at,
    options: ([...(q.question_options ?? [])] as OptionRow[]).sort((a, b) => a.position - b.position),
    correctOptionId: (one(q.answer_keys) as any)?.correct_option_id ?? null,
  }));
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
    questionCount: countOf(e.exam_questions),
    attemptCount: countOf(e.attempts),
  };
}

const examSelect =
  "id, title, class_id, starts_at, ends_at, duration_minutes, negative_mark, shuffle_questions, results_published, classes(name), exam_questions(count), attempts(count)";

export async function getExams(opts: { classId?: string; upcomingOnly?: boolean; limit?: number } = {}): Promise<ExamRow[]> {
  const supabase = await db();
  let q = supabase.from("exams").select(examSelect);
  if (opts.classId) q = q.eq("class_id", opts.classId);
  if (opts.upcomingOnly) q = q.gte("ends_at", new Date().toISOString());
  q = q.order("starts_at", { ascending: !!opts.upcomingOnly });
  if (opts.limit) q = q.limit(opts.limit);
  const { data } = await q;
  return ((data ?? []) as any[]).map(toExam);
}

export async function getExam(id: string) {
  const supabase = await db();
  const { data: exam } = await supabase.from("exams").select(examSelect).eq("id", id).maybeSingle();
  if (!exam) return null;

  const { data: eqs } = await supabase
    .from("exam_questions")
    .select("question_id, position, marks, questions(body, topic)")
    .eq("exam_id", id)
    .order("position", { ascending: true });

  const { data: attempts } = await supabase
    .from("attempts")
    .select("id, started_at, submitted_at, student_id, profiles(full_name), results(score, max_score), attempt_events(count)")
    .eq("exam_id", id)
    .order("started_at", { ascending: true });

  return {
    exam: toExam(exam),
    questions: ((eqs ?? []) as any[]).map((r) => ({
      id: r.question_id as string,
      position: r.position as number,
      marks: Number(r.marks),
      body: (one(r.questions) as any)?.body ?? "",
      topic: (one(r.questions) as any)?.topic ?? null,
    })),
    attempts: ((attempts ?? []) as any[]).map((a) => {
      const result = one(a.results) as any;
      return {
        id: a.id as string,
        studentName: (one(a.profiles) as any)?.full_name || "Unnamed student",
        startedAt: a.started_at as string,
        submittedAt: (a.submitted_at as string | null) ?? null,
        score: result ? Number(result.score) : null,
        maxScore: result ? Number(result.max_score) : null,
        tabLeaves: countOf(a.attempt_events),
      };
    }),
  };
}

export async function getOverviewCounts(teacherId: string) {
  const supabase = await db();
  const [classes, students, questions, exams] = await Promise.all([
    supabase.from("classes").select("id", { count: "exact", head: true }).eq("teacher_id", teacherId),
    supabase.from("enrollments").select("student_id", { count: "exact", head: true }),
    supabase.from("questions").select("id", { count: "exact", head: true }).eq("teacher_id", teacherId),
    supabase.from("exams").select("id", { count: "exact", head: true }),
  ]);
  return {
    classes: classes.count ?? 0,
    students: students.count ?? 0,
    questions: questions.count ?? 0,
    exams: exams.count ?? 0,
  };
}
