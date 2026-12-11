// Same rule as the SQL function results_visible(): practice exams show at once;
// others only after everyone is done (closing time, extra time, late access)
// and the teacher published them or the scheduled time has passed.
export function resultsVisible(
  e: { ends_at: string; results_published: boolean; results_publish_at: string | null; mode?: string },
  now: number,
  effectiveEnd?: number,
  allDone = false
) {
  if (e.mode === "practice") return true;
  // Everyone has submitted: results may be published before the closing time
  if (!allDone && now < Math.max(new Date(e.ends_at).getTime(), effectiveEnd ?? 0)) return false;
  if (e.results_published) return true;
  return !!e.results_publish_at && now >= new Date(e.results_publish_at).getTime();
}

export type QuestionType =
  | "mcq_single"
  | "mcq_multi"
  | "true_false"
  | "short_answer"
  | "essay"
  | "fill_blank"
  | "matching"
  | "ordering"
  | "file_upload"
  | "coding"
  | "creative";

export const questionTypeLabel: Record<QuestionType, string> = {
  mcq_single: "Single answer",
  mcq_multi: "Multiple answers",
  true_false: "True / False",
  short_answer: "Short answer",
  essay: "Written answer",
  fill_blank: "Fill in the blanks",
  matching: "Matching",
  ordering: "Put in order",
  file_upload: "File upload",
  coding: "Coding",
  creative: "Creative (CQ)",
};

// Marked by the teacher rather than automatically
export const MANUAL_TYPES: QuestionType[] = ["essay", "file_upload", "creative"];

export type Outcome = "correct" | "partial" | "wrong" | "skipped" | "pending";

export type ExamMode = "standard" | "practice" | "adaptive";

export const examModeLabel: Record<ExamMode, string> = {
  standard: "Standard",
  practice: "Practice",
  adaptive: "Adaptive",
};

// Same rule as grade_attempt(): right only when the picked set equals the correct set.
export function answerOutcome(selected: string[] | null, correct: string[] | null): "correct" | "wrong" | "skipped" {
  if (!selected || selected.length === 0) return "skipped";
  const a = [...selected].sort();
  const b = [...(correct ?? [])].sort();
  return a.length === b.length && a.every((x, i) => x === b[i]) ? "correct" : "wrong";
}

// Fair-play flags shown to teachers
export type FairPlay = { tabLeaves: number; fullscreenExits: number; fast: boolean; flagged: boolean; reasons: string[] };

export function fairPlay(opts: {
  tabLeaves: number;
  fullscreenExits: number;
  startedAt: string;
  submittedAt: string | null;
  durationMinutes: number;
  score: number | null;
  maxScore: number | null;
}): FairPlay {
  const reasons: string[] = [];
  const events = opts.tabLeaves + opts.fullscreenExits;
  if (opts.tabLeaves > 0) reasons.push(`Left the tab ${opts.tabLeaves}×`);
  if (opts.fullscreenExits > 0) reasons.push(`Left full screen ${opts.fullscreenExits}×`);

  // Finished in under a fifth of the time with a high score
  let fast = false;
  if (opts.submittedAt && opts.score !== null && opts.maxScore) {
    const usedMs = new Date(opts.submittedAt).getTime() - new Date(opts.startedAt).getTime();
    fast = usedMs < opts.durationMinutes * 60_000 * 0.2 && opts.score / opts.maxScore >= 0.8;
    if (fast) reasons.push(`Scored ${Math.round((opts.score / opts.maxScore) * 100)}% in ${Math.max(1, Math.round(usedMs / 60_000))} min`);
  }
  return { tabLeaves: opts.tabLeaves, fullscreenExits: opts.fullscreenExits, fast, flagged: events >= 3 || fast, reasons };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export type MatchItem = { id: string; text: string };
export type QuestionData = {
  segments?: string[];
  left?: MatchItem[];
  right?: MatchItem[];
  items?: MatchItem[];
  language?: "javascript" | "python";
  starter?: string;
  samples?: { input: string; output: string }[];
  parts?: CreativePart[]; // creative: ক, খ, গ, ঘ
};
export type CreativePart = { label: string; text: string; marks: number };
export type AnswerKey = {
  accepted?: string[];
  case_sensitive?: boolean;
  blanks?: string[][];
  pairs?: Record<string, string>;
  order?: string[];
  tests?: { input: string; output: string }[];
};
export type FreeResponse = {
  text?: string;
  parts?: Record<string, string>; // creative: label → answer
  blanks?: string[];
  pairs?: Record<string, string>;
  order?: string[];
  path?: string;
  name?: string;
  size?: number;
  code?: string;
};
export type RubricLine = { criterion: string; points: number };

export type ReviewItem = {
  position: number;
  questionId: string;
  type: QuestionType;
  body: string;
  bodyHtml?: string | null;
  topic: string | null;
  imagePath: string | null;
  data: QuestionData;
  marks: number;
  options: { id: string; body: string }[];
  selected: string[] | null;
  correct: string[] | null;
  response: FreeResponse | null;
  answer: AnswerKey | null;
  explanation: string | null;
  rubric: RubricLine[] | null;
  points: number | null;
  outcome: Outcome | null;
  gradeComment: string | null;
  rubricScores: number[] | null;
  graded: boolean; // the teacher set this mark by hand
};

// Rows from the SQL function get_attempt_review()
export function toReviewItems(data: unknown): ReviewItem[] {
  return ((data ?? []) as any[]).map((r) => ({
    position: r.q_position,
    questionId: r.question_id,
    type: (r.q_type ?? "mcq_single") as QuestionType,
    body: r.body,
    bodyHtml: r.body_html ?? null,
    topic: r.topic ?? null,
    imagePath: r.image_path ?? null,
    data: (r.data ?? {}) as QuestionData,
    marks: Number(r.marks),
    options: (r.options ?? []) as { id: string; body: string }[],
    selected: (r.selected_option_ids as string[] | null) ?? null,
    correct: (r.correct_option_ids as string[] | null) ?? null,
    response: (r.response as FreeResponse | null) ?? null,
    answer: (r.answer as AnswerKey | null) ?? null,
    explanation: r.explanation ?? null,
    rubric: (r.rubric as RubricLine[] | null) ?? null,
    points: r.points === null || r.points === undefined ? null : Number(r.points),
    outcome: (r.outcome as Outcome | null) ?? null,
    gradeComment: r.grade_comment ?? null,
    rubricScores: (r.rubric_scores as number[] | null) ?? null,
    graded: !!r.graded,
  }));
}
