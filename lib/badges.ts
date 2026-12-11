// Badges a student earns from their published results (worked out, not stored)
import type { ProgressPoint, TopicStat } from "@/lib/student-data";

export type Badge = { id: string; title: string; text: string; earned: boolean };

export function badgesFor(points: ProgressPoint[], topics: TopicStat[]): Badge[] {
  const pcts = points.map((p) => p.percent);
  const last3 = pcts.slice(-3);
  const rising = last3.length === 3 && last3[0] < last3[1] && last3[1] < last3[2];
  const master = topics.find((t) => t.answered >= 5 && t.possible > 0 && t.earned / t.possible >= 0.9);
  return [
    { id: "first", title: "First step", text: "Finished your first exam", earned: points.length >= 1 },
    { id: "five", title: "Regular", text: "5 exams with results", earned: points.length >= 5 },
    { id: "ten", title: "Veteran", text: "10 exams with results", earned: points.length >= 10 },
    { id: "high", title: "High flyer", text: "Scored 90% or more", earned: pcts.some((p) => p >= 90) },
    { id: "perfect", title: "Perfect", text: "Scored 100%", earned: pcts.some((p) => p >= 100) },
    { id: "rising", title: "On the rise", text: "Your last 3 scores each went up", earned: rising },
    { id: "master", title: "Topic master", text: master ? `90%+ in ${master.topic}` : "90%+ in a topic (5+ questions)", earned: !!master },
  ];
}
