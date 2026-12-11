// Turns questions pasted from Word, a PDF or a notebook into drafts.
//   ১। বাংলাদেশের রাজধানী কোনটি?
//   ক) চট্টগ্রাম  খ) ঢাকা*  গ) খুলনা  ঘ) সিলেট
// The right option is marked with * (or a line "উত্তর: খ" / "Ans: b").
// A question with no options but an answer line becomes a short-answer question;
// one with neither becomes a written-answer question.
import type { QuestionDraft } from "@/lib/question-input";

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
const toLatinDigits = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));

const Q_START = /^\s*(?:প্রশ্ন\s*)?(\d{1,3})\s*[.)।:]\s*(.*)$/;
const ANSWER = /^\s*(?:সঠিক\s*উত্তর|উত্তর|উঃ|ans(?:wer)?|correct)\s*[:：\-=]\s*(.+)$/i;
const OPT_MARK = /(^|\s)\(?([কখগঘঙচ]|[a-fA-F])\s*[).।]\s*/g;
const BN_LABELS = "কখগঘঙচ";

const labelIndex = (l: string) => {
  const bn = BN_LABELS.indexOf(l);
  return bn >= 0 ? bn : "abcdef".indexOf(l.toLowerCase());
};

function splitOptions(text: string): string[] {
  const marks = [...text.matchAll(OPT_MARK)];
  // Options must come in order: ক খ গ … or a b c …
  const opts: string[] = [];
  let expected = 0;
  let start = -1;
  for (const m of marks) {
    if (labelIndex(m[2]) !== expected) continue;
    const at = (m.index ?? 0) + m[1].length;
    if (start >= 0) opts.push(text.slice(start, at).trim());
    start = at + m[0].length - m[1].length;
    expected++;
  }
  if (start >= 0) opts.push(text.slice(start).trim());
  return opts;
}

const hasOptionStart = (line: string) => {
  const m = [...line.matchAll(OPT_MARK)];
  return m.length > 0 && labelIndex(m[0][2]) === 0 && (m[0].index ?? 0) <= 2;
};

type Block = { body: string[]; options: string; answer: string | null };

export function parsePastedQuestions(raw: string): { drafts: QuestionDraft[]; problems: string[] } {
  const lines = raw.replace(/\r/g, "").split("\n");
  const blocks: Block[] = [];
  let cur: Block | null = null;
  for (const original of lines) {
    const line = original.trim();
    if (!line) continue;
    const q = toLatinDigits(line).match(Q_START);
    const ans = line.match(ANSWER);
    if (q) {
      cur = { body: [line.slice(line.length - q[2].length).trim()], options: "", answer: null };
      blocks.push(cur);
    } else if (!cur) {
      continue;
    } else if (ans) {
      cur.answer = ans[1].trim();
    } else if (cur.options || hasOptionStart(line)) {
      cur.options += " " + line;
    } else {
      cur.body.push(line);
    }
  }

  const drafts: QuestionDraft[] = [];
  const problems: string[] = [];
  blocks.forEach((b, n) => {
    const body = b.body.join("\n").trim();
    if (!body) return problems.push(`Question ${n + 1}: no text`);
    // Options may also sit at the end of the question line itself
    let optText = b.options.trim();
    let qText = body;
    if (!optText) {
      const inline = body.search(/(^|\s)\(?(ক|a|A)\s*[).]\s+/);
      if (inline > 0) {
        const tail = body.slice(inline);
        if (splitOptions(tail).length >= 2) {
          optText = tail;
          qText = body.slice(0, inline).trim();
        }
      }
    }
    const options = optText ? splitOptions(optText) : [];
    if (options.length >= 2) {
      const correct: number[] = [];
      const clean = options.map((o, i) => {
        if (/^[*✓✔]|[*✓✔]$/.test(o)) correct.push(i + 1);
        return o.replace(/^[*✓✔]\s*|\s*[*✓✔]$/g, "").trim();
      });
      if (b.answer && correct.length === 0) {
        const a = b.answer.replace(/[()).।\s]/g, "");
        const idx = a.length === 1 ? labelIndex(a) : -1;
        if (idx >= 0 && idx < clean.length) correct.push(idx + 1);
        else {
          const byText = clean.findIndex((o) => o.toLowerCase() === b.answer!.toLowerCase());
          if (byText >= 0) correct.push(byText + 1);
        }
      }
      if (correct.length === 0) problems.push(`Question ${n + 1}: mark the right option with * or add “উত্তর: খ”`);
      drafts.push({ type: correct.length > 1 ? "mcq_multi" : "mcq_single", body: qText, options: clean.slice(0, 6), correct });
    } else if (b.answer) {
      drafts.push({ type: "short_answer", body: qText, accepted: b.answer.split(/\s*[|/]\s*/).filter(Boolean) });
    } else {
      drafts.push({ type: "essay", body: qText });
    }
  });
  return { drafts, problems };
}
