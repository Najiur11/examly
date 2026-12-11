// Item analysis: how each question behaved across the class.
//   facility       share of the marks students got on it (1 = everyone right)
//   discrimination did strong students (top 27%) do better on it than weak ones (bottom 27%)?
//   top distractor the wrong option picked most often (choice questions)
import type { QuestionType } from "@/lib/results";

export type ItemQuestion = {
  id: string;
  body: string;
  type: QuestionType;
  marks: number;
  options: { id: string; body: string }[];
  correctIds: string[];
};

export type ItemAttempt = {
  score: number | null;
  maxScore: number | null;
  questionResults: { questionId: string; points: number; max: number; outcome: string }[];
  choices: { questionId: string; ids: string[] }[];
};

export type ItemStat = {
  id: string;
  body: string;
  type: QuestionType;
  seen: number;
  facility: number | null;
  correctRate: number | null;
  skipRate: number | null;
  discrimination: number | null;
  distractor: { body: string; count: number } | null;
  correctCount: number;
  flags: { tone: "green" | "amber" | "red"; text: string }[];
};

const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

export function itemAnalysis(questions: ItemQuestion[], attempts: ItemAttempt[]): ItemStat[] {
  const done = attempts.filter((a) => a.score !== null && a.maxScore);
  const ranked = [...done].sort((a, b) => (b.score ?? 0) / (b.maxScore ?? 1) - (a.score ?? 0) / (a.maxScore ?? 1));
  const k = Math.max(1, Math.round(ranked.length * 0.27));
  const upper = ranked.length >= 5 ? ranked.slice(0, k) : [];
  const lower = ranked.length >= 5 ? ranked.slice(-k) : [];

  return questions.map((q) => {
    const rows = done.map((a) => a.questionResults.find((r) => r.questionId === q.id)).filter((r): r is NonNullable<typeof r> => !!r);
    const graded = rows.filter((r) => r.outcome !== "pending");
    const share = (r: { points: number; max: number }) => (r.max > 0 ? Math.max(0, r.points) / r.max : 0);
    const facility = mean(graded.map(share));
    const correctRate = graded.length ? graded.filter((r) => r.outcome === "correct").length / graded.length : null;
    const skipRate = rows.length ? rows.filter((r) => r.outcome === "skipped").length / rows.length : null;

    const groupShare = (g: ItemAttempt[]) =>
      mean(
        g
          .map((a) => a.questionResults.find((r) => r.questionId === q.id))
          .filter((r): r is NonNullable<typeof r> => !!r && r.outcome !== "pending")
          .map(share)
      );
    const up = groupShare(upper);
    const low = groupShare(lower);
    const discrimination = up !== null && low !== null ? up - low : null;

    // Most-picked wrong option
    let distractor: ItemStat["distractor"] = null;
    let correctCount = 0;
    if (q.options.length > 0) {
      const counts = new Map<string, number>();
      for (const a of done) {
        const c = a.choices.find((x) => x.questionId === q.id);
        for (const id of c?.ids ?? []) counts.set(id, (counts.get(id) ?? 0) + 1);
      }
      correctCount = Math.max(0, ...q.correctIds.map((id) => counts.get(id) ?? 0));
      for (const o of q.options) {
        if (q.correctIds.includes(o.id)) continue;
        const n = counts.get(o.id) ?? 0;
        if (n > 0 && (!distractor || n > distractor.count)) distractor = { body: o.body, count: n };
      }
    }

    const flags: ItemStat["flags"] = [];
    if (graded.length >= 3 && facility !== null) {
      if (facility >= 0.9) flags.push({ tone: "amber", text: "Very easy" });
      else if (facility <= 0.3) flags.push({ tone: "red", text: "Very hard" });
    }
    if (discrimination !== null && discrimination < 0) flags.push({ tone: "red", text: "Weak students did better: check the key" });
    else if (discrimination !== null && discrimination < 0.15 && graded.length >= 5) flags.push({ tone: "amber", text: "Doesn’t separate strong and weak" });
    if (distractor && distractor.count > correctCount && q.type !== "mcq_multi") flags.push({ tone: "red", text: "A wrong option was picked more than the right one: may be unclear" });
    if (skipRate !== null && skipRate >= 0.3 && rows.length >= 3) flags.push({ tone: "amber", text: "Often skipped" });
    if (flags.length === 0 && graded.length >= 3) flags.push({ tone: "green", text: "Working well" });

    return { id: q.id, body: q.body, type: q.type, seen: rows.length, facility, correctRate, skipRate, discrimination, distractor, correctCount, flags };
  });
}
