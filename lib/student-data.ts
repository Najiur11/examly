import { db, one } from "@/lib/db";
import { seededShuffle } from "@/lib/shuffle";

/* eslint-disable @typescript-eslint/no-explicit-any */

export type StudentExam = {
  id: string;
  title: string;
  className: string;
  starts_at: string;
  ends_at: string;
  duration_minutes: number;
  results_published: boolean;
  attempt: { id: string; submittedAt: string | null; deadline: string } | null;
  score: number | null;
  maxScore: number | null;
};

export async function getMyClasses(studentId: string) {
  const supabase = await db();
  const { data } = await supabase
    .from("enrollments")
    .select("joined_at, classes(id, name, description)")
    .eq("student_id", studentId)
    .order("joined_at", { ascending: false });
  return ((data ?? []) as any[])
    .map((e) => one(e.classes) as any)
    .filter(Boolean)
    .map((c) => ({ id: c.id as string, name: c.name as string, description: (c.description as string | null) ?? null }));
}

export async function getMyExams(studentId: string): Promise<StudentExam[]> {
  const supabase = await db();
  const [{ data: exams }, { data: attempts }] = await Promise.all([
    supabase
      .from("exams")
      .select("id, title, starts_at, ends_at, duration_minutes, results_published, classes(name)")
      .order("starts_at", { ascending: true }),
    supabase
      .from("attempts")
      .select("id, exam_id, submitted_at, deadline, results(score, max_score)")
      .eq("student_id", studentId),
  ]);

  const byExam = new Map(((attempts ?? []) as any[]).map((a) => [a.exam_id as string, a]));

  return ((exams ?? []) as any[]).map((e) => {
    const a = byExam.get(e.id);
    const r = a ? (one(a.results) as any) : null;
    return {
      id: e.id,
      title: e.title,
      className: (one(e.classes) as any)?.name ?? "",
      starts_at: e.starts_at,
      ends_at: e.ends_at,
      duration_minutes: e.duration_minutes,
      results_published: e.results_published,
      attempt: a ? { id: a.id, submittedAt: a.submitted_at ?? null, deadline: a.deadline } : null,
      score: r ? Number(r.score) : null,
      maxScore: r ? Number(r.max_score) : null,
    };
  });
}

export type RunnerQuestion = {
  id: string;
  body: string;
  marks: number;
  options: { id: string; body: string }[];
};

export async function getExamForStudent(examId: string, studentId: string) {
  const supabase = await db();
  const { data: exam } = await supabase
    .from("exams")
    .select("id, title, starts_at, ends_at, duration_minutes, negative_mark, shuffle_questions, results_published, classes(name)")
    .eq("id", examId)
    .maybeSingle();
  if (!exam) return null;

  const { data: attempt } = await supabase
    .from("attempts")
    .select("id, started_at, deadline, submitted_at, results(score, max_score)")
    .eq("exam_id", examId)
    .eq("student_id", studentId)
    .maybeSingle();

  const e = exam as any;
  const a = attempt as any;
  const r = a ? (one(a.results) as any) : null;

  return {
    exam: {
      id: e.id as string,
      title: e.title as string,
      className: (one(e.classes) as any)?.name ?? "",
      starts_at: e.starts_at as string,
      ends_at: e.ends_at as string,
      duration_minutes: e.duration_minutes as number,
      negative_mark: Number(e.negative_mark ?? 0),
      shuffle: Boolean(e.shuffle_questions),
      results_published: Boolean(e.results_published),
    },
    attempt: a
      ? {
          id: a.id as string,
          deadline: a.deadline as string,
          submittedAt: (a.submitted_at as string | null) ?? null,
          score: r ? Number(r.score) : null,
          maxScore: r ? Number(r.max_score) : null,
        }
      : null,
  };
}

// Questions and saved answers for an open attempt (only readable once the exam has opened)
export async function getRunnerData(examId: string, attemptId: string, shuffle: boolean) {
  const supabase = await db();
  const [{ data: rows }, { data: answers }] = await Promise.all([
    supabase
      .from("exam_questions")
      .select("position, marks, questions(id, body, question_options(id, body, position))")
      .eq("exam_id", examId)
      .order("position", { ascending: true }),
    supabase.from("answers").select("question_id, selected_option_id").eq("attempt_id", attemptId),
  ]);

  let questions: RunnerQuestion[] = ((rows ?? []) as any[])
    .map((r) => {
      const q = one(r.questions) as any;
      if (!q) return null;
      const options = ([...(q.question_options ?? [])] as any[])
        .sort((x, y) => x.position - y.position)
        .map((o) => ({ id: o.id as string, body: o.body as string }));
      return {
        id: q.id as string,
        body: q.body as string,
        marks: Number(r.marks),
        options: shuffle ? seededShuffle(options, attemptId + q.id) : options,
      };
    })
    .filter((q): q is RunnerQuestion => q !== null);

  if (shuffle) questions = seededShuffle(questions, attemptId);

  const saved: Record<string, string> = {};
  for (const ans of (answers ?? []) as any[]) {
    if (ans.selected_option_id) saved[ans.question_id] = ans.selected_option_id;
  }
  return { questions, saved };
}

export type ReviewItem = {
  position: number;
  questionId: string;
  body: string;
  marks: number;
  options: { id: string; body: string }[];
  selected: string | null;
  correct: string | null;
};

export async function getReview(attemptId: string): Promise<ReviewItem[]> {
  const supabase = await db();
  const { data, error } = await supabase.rpc("get_attempt_review", { p_attempt: attemptId });
  if (error || !data) return [];
  return (data as any[]).map((r) => ({
    position: r.q_position,
    questionId: r.question_id,
    body: r.body,
    marks: Number(r.marks),
    options: (r.options ?? []) as { id: string; body: string }[],
    selected: r.selected_option_id ?? null,
    correct: r.correct_option_id ?? null,
  }));
}
