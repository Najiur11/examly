// Reads questions from a spreadsheet (CSV / Excel) or a Word document.
// Spreadsheet columns (first row = headings, any order, case doesn't matter):
//   type, question, option_a … option_f, correct, accepted, topic, difficulty, explanation
// Word: numbered questions ("1.", "Q1." or "Q:"), options "A)" … "F)", a * after each
// correct option, and optional lines "Type:", "Answer:", "Topic:", "Difficulty:", "Explanation:".
import type { QuestionDraft } from "@/lib/question-input";
import type { QuestionType } from "@/lib/results";

export type ImportRow = { source: string; draft: QuestionDraft };

const TYPE_ALIASES: Record<string, QuestionType> = {
  single: "mcq_single", mcq: "mcq_single", mcq_single: "mcq_single", choice: "mcq_single",
  multi: "mcq_multi", multiple: "mcq_multi", mcq_multi: "mcq_multi", checkbox: "mcq_multi",
  tf: "true_false", truefalse: "true_false", true_false: "true_false", "true/false": "true_false", "true-false": "true_false",
  short: "short_answer", short_answer: "short_answer", text: "short_answer",
  essay: "essay", written: "essay", long: "essay", broad: "essay",
  blank: "fill_blank", blanks: "fill_blank", fill: "fill_blank", fill_blank: "fill_blank",
  match: "matching", matching: "matching",
  order: "ordering", ordering: "ordering", sequence: "ordering",
  file: "file_upload", upload: "file_upload", file_upload: "file_upload",
};

export function toType(raw: string | undefined | null): QuestionType | null {
  const k = (raw ?? "").trim().toLowerCase().replace(/\s+/g, "_");
  return k ? (TYPE_ALIASES[k] ?? TYPE_ALIASES[k.replace(/_/g, "")] ?? null) : null;
}

const LETTERS = "abcdef";

// "A, C" / "a c" / "1,3" / "True" → 1-based positions
function correctPositions(raw: string, options: string[]): number[] {
  const out = new Set<number>();
  for (const part of raw.split(/[\s,;/|]+/).filter(Boolean)) {
    const p = part.toLowerCase().replace(/[().]/g, "");
    if (p.length === 1 && LETTERS.includes(p)) out.add(LETTERS.indexOf(p) + 1);
    else if (/^\d+$/.test(p)) out.add(Number(p));
    else {
      const i = options.findIndex((o) => o.trim().toLowerCase() === part.trim().toLowerCase());
      if (i >= 0) out.add(i + 1);
    }
  }
  return [...out];
}

// Builds a draft from loose fields; shared by both formats
function buildDraft(f: {
  type: string | null;
  body: string;
  options: string[];
  correctRaw: string;
  starred: number[];
  answerRaw: string;
  topic: string;
  difficulty: string;
  explanation: string;
}): QuestionDraft {
  let type = toType(f.type);
  const options = f.options.map((o) => o.trim()).filter(Boolean);
  let correct = f.starred.length ? f.starred : correctPositions(f.correctRaw || f.answerRaw, options);

  if (!type) {
    if (/\[\[[^\]]+\]\]/.test(f.body)) type = "fill_blank";
    else if (options.length >= 2) type = correct.length > 1 ? "mcq_multi" : "mcq_single";
    else if (f.answerRaw.trim()) type = "short_answer";
    else type = "essay";
  }
  if (type === "true_false") {
    const v = (f.correctRaw || f.answerRaw).trim().toLowerCase();
    correct = v.startsWith("t") || v === "a" || v === "1" || v === "সত্য" ? [1] : v ? [2] : [];
  }

  const difficulty = Number(f.difficulty);
  const draft: QuestionDraft = {
    type,
    body: f.body.trim(),
    topic: f.topic.trim(),
    difficulty: Number.isFinite(difficulty) && difficulty >= 1 && difficulty <= 5 ? difficulty : null,
    explanation: f.explanation.trim(),
    options,
    correct,
  };
  if (type === "short_answer") {
    draft.accepted = (f.answerRaw || f.correctRaw).split("|").map((s) => s.trim()).filter(Boolean);
  }
  if (type === "matching") {
    draft.pairs = options.map((o) => {
      const [left, ...rest] = o.split(/\s*(?:=|->|→)\s*/);
      return { left: left ?? "", right: rest.join(" ") };
    });
  }
  if (type === "ordering") draft.items = options;
  return draft;
}

/* ---------- CSV ---------- */

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const s = text.replace(/^﻿/, "");
  // Excel in some locales saves with ; instead of ,
  const firstLine = s.split(/\r?\n/, 1)[0] ?? "";
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

export function rowsToDrafts(rows: string[][]): ImportRow[] {
  if (rows.length < 2) return [];
  const head = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  const col = (...names: string[]) => head.findIndex((h) => names.includes(h));
  const iType = col("type", "question_type");
  const iBody = col("question", "body", "text", "prompt");
  const iOpts = ["a", "b", "c", "d", "e", "f"].map((l) => col(`option_${l}`, `option${l}`, l, `opt_${l}`));
  const iCorrect = col("correct", "correct_answer", "right");
  const iAccepted = col("accepted", "accepted_answers", "answer", "answers");
  const iTopic = col("topic", "subject", "chapter");
  const iDiff = col("difficulty", "level");
  const iExpl = col("explanation", "explain", "solution");
  const get = (r: string[], i: number) => (i >= 0 ? String(r[i] ?? "").trim() : "");

  return rows.slice(1).map((r, n) => ({
    source: `Row ${n + 2}`,
    draft: buildDraft({
      type: get(r, iType) || null,
      body: get(r, iBody),
      options: iOpts.map((i) => get(r, i)),
      correctRaw: get(r, iCorrect),
      starred: [],
      answerRaw: get(r, iAccepted),
      topic: get(r, iTopic),
      difficulty: get(r, iDiff),
      explanation: get(r, iExpl),
    }),
  }));
}

/* ---------- Word (plain text from the document) ---------- */

export function textToDrafts(text: string): ImportRow[] {
  const lines = text.replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean);
  const out: ImportRow[] = [];
  type Acc = { n: number; body: string[]; options: string[]; starred: number[]; meta: Record<string, string> };
  let cur: Acc | null = null;
  const flush = () => {
    if (!cur) return;
    out.push({
      source: `Question ${cur.n}`,
      draft: buildDraft({
        type: cur.meta.type ?? null,
        body: cur.body.join("\n"),
        options: cur.options,
        correctRaw: cur.meta.correct ?? "",
        starred: cur.starred,
        answerRaw: cur.meta.answer ?? "",
        topic: cur.meta.topic ?? "",
        difficulty: cur.meta.difficulty ?? "",
        explanation: cur.meta.explanation ?? "",
      }),
    });
  };
  let count = 0;
  for (const line of lines) {
    // "1. …", "1) …", "Q1. …", "Q: …", "Question 3: …"
    const q = line.match(/^(?:q(?:uestion)?\s*\d*\s*[.):]|\d+\s*[.)])\s*(.+)$/i);
    const opt = line.match(/^\(?([a-fA-F])[).]\s+(.+)$/);
    const meta = line.match(/^(type|answer|correct|topic|difficulty|explanation)\s*:\s*(.*)$/i);
    if (q && !(cur && opt)) {
      flush();
      count++;
      cur = { n: count, body: [q[1]], options: [], starred: [], meta: {} };
    } else if (!cur) {
      continue; // text before the first question (title, instructions)
    } else if (opt) {
      let t = opt[2];
      if (/\s*\*\s*$/.test(t)) {
        t = t.replace(/\s*\*\s*$/, "");
        cur.starred.push(cur.options.length + 1);
      }
      cur.options.push(t);
    } else if (meta) {
      cur.meta[meta[1].toLowerCase()] = meta[2];
    } else if (cur.options.length === 0) {
      cur.body.push(line);
    }
  }
  flush();
  return out;
}

export const CSV_TEMPLATE = [
  ["type", "question", "option_a", "option_b", "option_c", "option_d", "correct", "accepted", "topic", "difficulty", "explanation"],
  ["single", "What is the capital of Bangladesh?", "Dhaka", "Khulna", "Sylhet", "Rajshahi", "A", "", "Geography", "1", "Dhaka has been the capital since 1971."],
  ["multi", "Which of these are vectors?", "Velocity", "Speed", "Force", "Mass", "A,C", "", "Physics", "3", ""],
  ["truefalse", "Sound travels faster in water than in air.", "", "", "", "", "True", "", "Physics", "2", ""],
  ["short", "Which river is the largest in Bangladesh?", "", "", "", "", "", "Padma|The Padma", "Geography", "2", ""],
  ["blank", "Water boils at [[100]] °C and freezes at [[0|zero]] °C.", "", "", "", "", "", "", "Science", "2", ""],
  ["matching", "Match each country with its capital.", "Bangladesh = Dhaka", "India = Delhi", "Nepal = Kathmandu", "", "", "", "Geography", "2", ""],
  ["ordering", "Put these in order, smallest first.", "Atom", "Molecule", "Cell", "Organ", "", "", "Biology", "3", ""],
  ["essay", "Describe a winter morning in your village.", "", "", "", "", "", "", "Writing", "3", ""],
  ["file", "Upload a photo of your graph for question 5.", "", "", "", "", "", "", "Maths", "", ""],
];
