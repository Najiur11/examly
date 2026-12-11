// Turns what a teacher typed (in the form or an imported file) into the
// payload the SQL function save_question() expects. Used in the browser and on the server.
import type { QuestionType } from "@/lib/results";

export type QuestionDraft = {
  type: QuestionType;
  body: string;
  topic?: string;
  difficulty?: number | null;
  imagePath?: string | null;
  explanation?: string;
  options?: string[]; // choice types
  correct?: number[]; // 1-based, choice types
  accepted?: string[]; // short answer
  caseSensitive?: boolean; // short answer
  pairs?: { left: string; right: string }[]; // matching
  items?: string[]; // ordering, in the right order
  rubric?: { criterion: string; points: number }[]; // written / file answers
  language?: "javascript" | "python"; // coding
  starter?: string; // coding
  samples?: { input: string; output: string }[]; // coding: students see these
  tests?: { input: string; output: string }[]; // coding: hidden
  parts?: { label: string; text: string; marks: number }[]; // creative
  setId?: string | null; // folder in the question bank
};

export type SavePayload = {
  type: QuestionType;
  body: string;
  topic: string;
  difficulty: number | null;
  image_path: string | null;
  explanation: string;
  options?: string[];
  correct?: number[];
  data?: Record<string, unknown>;
  answer?: Record<string, unknown>;
  rubric?: { criterion: string; points: number }[];
  set_id?: string | null;
  body_html?: string | null;
};

// ক, খ, গ, ঘ … for the parts of a creative question
export const CQ_LABELS = ["ক", "খ", "গ", "ঘ", "ঙ", "চ"];

const randomId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);

function shuffled<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  // Never leave it in the original order when there's more than one item
  if (out.length > 1 && out.every((x, i) => x === items[i])) out.push(out.shift() as T);
  return out;
}

// "Water boils at [[100]] °C" → segments around each blank + accepted answers.
// Several accepted answers go in one blank with | : [[0|zero]]
export function parseBlanks(body: string) {
  const segments: string[] = [];
  const blanks: string[][] = [];
  const re = /\[\[([^\]]*)\]\]/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    segments.push(body.slice(last, m.index));
    blanks.push(
      m[1]
        .split("|")
        .map((s) => s.trim())
        .filter(Boolean)
    );
    last = m.index + m[0].length;
  }
  segments.push(body.slice(last));
  const display = body.replace(re, "____");
  return { segments, blanks, display };
}

export const CHOICE_TYPES: QuestionType[] = ["mcq_single", "mcq_multi", "true_false"];

export function toSavePayload(d: QuestionDraft): { payload: SavePayload } | { error: string } {
  const body = (d.body ?? "").trim();
  if (!body) return { error: "Write the question first." };
  const base = {
    type: d.type,
    topic: (d.topic ?? "").trim(),
    difficulty: d.difficulty && d.difficulty >= 1 && d.difficulty <= 5 ? Math.round(d.difficulty) : null,
    image_path: d.imagePath || null,
    explanation: (d.explanation ?? "").trim(),
    set_id: d.setId || null,
  };
  const rubric = (d.rubric ?? [])
    .map((r) => ({ criterion: r.criterion.trim(), points: Number(r.points) }))
    .filter((r) => r.criterion && Number.isFinite(r.points) && r.points > 0);

  switch (d.type) {
    case "mcq_single":
    case "mcq_multi":
    case "true_false": {
      const options = d.type === "true_false" ? ["True", "False"] : (d.options ?? []).map((o) => o.trim());
      const correct = [...new Set(d.correct ?? [])].filter((n) => Number.isInteger(n) && n >= 1 && n <= options.length);
      if (options.length < 2) return { error: "Add at least two options." };
      if (options.length > 6) return { error: "Use at most six options." };
      if (options.some((o) => !o)) return { error: "Fill in every option, or remove the empty ones." };
      if (correct.length === 0) return { error: d.type === "mcq_multi" ? "Tick every correct option." : "Mark which option is correct." };
      if (d.type !== "mcq_multi" && correct.length !== 1) return { error: "Pick exactly one correct option." };
      return { payload: { ...base, body, options, correct } };
    }
    case "short_answer": {
      const accepted = [...new Set((d.accepted ?? []).map((a) => a.trim()).filter(Boolean))];
      if (accepted.length === 0) return { error: "Add at least one accepted answer." };
      return { payload: { ...base, body, answer: { accepted, case_sensitive: !!d.caseSensitive } } };
    }
    case "fill_blank": {
      const { segments, blanks, display } = parseBlanks(body);
      if (blanks.length === 0) return { error: "Mark each blank with double brackets, like [[Dhaka]]." };
      if (blanks.some((b) => b.length === 0)) return { error: "Every blank needs an answer inside the brackets." };
      return { payload: { ...base, body: display, data: { segments }, answer: { blanks } } };
    }
    case "matching": {
      const pairs = (d.pairs ?? []).map((p) => ({ left: p.left.trim(), right: p.right.trim() })).filter((p) => p.left || p.right);
      if (pairs.length < 2) return { error: "Add at least two pairs." };
      if (pairs.some((p) => !p.left || !p.right)) return { error: "Fill in both sides of every pair." };
      const left = pairs.map((p) => ({ id: `l${randomId()}`, text: p.left }));
      const right = pairs.map((p) => ({ id: `r${randomId()}`, text: p.right }));
      const answer = { pairs: Object.fromEntries(left.map((l, i) => [l.id, right[i].id])) };
      return { payload: { ...base, body, data: { left, right: shuffled(right) }, answer } };
    }
    case "ordering": {
      const items = (d.items ?? []).map((t) => t.trim()).filter(Boolean);
      if (items.length < 2) return { error: "Add at least two items." };
      const withIds = items.map((text) => ({ id: `i${randomId()}`, text }));
      return { payload: { ...base, body, data: { items: shuffled(withIds) }, answer: { order: withIds.map((x) => x.id) } } };
    }
    case "coding": {
      const clean = (xs?: { input: string; output: string }[]) =>
        (xs ?? []).map((t) => ({ input: t.input ?? "", output: (t.output ?? "").trim() })).filter((t) => t.output !== "" || t.input.trim() !== "");
      const samples = clean(d.samples);
      const hidden = clean(d.tests);
      const language = d.language === "python" ? "python" : "javascript";
      if (samples.length + hidden.length === 0) return { error: "Add at least one test case (input and expected output)." };
      if ([...samples, ...hidden].some((t) => t.output === "")) return { error: "Every test needs an expected output." };
      return {
        payload: {
          ...base,
          body,
          data: { language, starter: d.starter ?? "", samples },
          // Marking uses the sample tests and the hidden ones
          answer: { tests: [...samples, ...hidden] },
        },
      };
    }
    case "creative": {
      const parts = (d.parts ?? [])
        .map((p, i) => ({ label: (p.label || CQ_LABELS[i] || String(i + 1)).trim(), text: (p.text ?? "").trim(), marks: Number(p.marks) }))
        .filter((p) => p.text || p.marks);
      if (parts.length === 0) return { error: "Add the parts (ক, খ, গ, ঘ) of the question." };
      if (parts.length > 6) return { error: "Use at most six parts." };
      if (parts.some((p) => !p.text)) return { error: "Write every part, or remove the empty ones." };
      if (parts.some((p) => !Number.isFinite(p.marks) || p.marks <= 0)) return { error: "Give every part its marks." };
      return { payload: { ...base, body, data: { parts }, rubric } };
    }
    case "essay":
    case "file_upload":
      return { payload: { ...base, body, rubric } };
  }
}
