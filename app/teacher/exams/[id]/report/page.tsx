import { getT } from "@/lib/i18n-server";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { finalizeExpired, getExam } from "@/lib/teacher-data";
import { itemAnalysis } from "@/lib/analysis";
import { questionTypeLabel } from "@/lib/results";
import { Loading } from "@/components/ui";
import { LocalTime } from "@/components/client-bits";
import { PrintButton } from "@/components/teacher/export-results";

export default function ReportPage({ params }: PageProps<"/teacher/exams/[id]/report">) {
  return (
    <Suspense fallback={<Loading />}>
      <Report params={params} />
    </Suspense>
  );
}

// A printable results report. "Print or save as PDF" uses the browser's print dialog.
async function Report({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  await requireRole("teacher");
  const { id } = await params;
  await finalizeExpired(id);
  const data = await getExam(id);
  if (!data) notFound();
  const { exam, questions, attempts, notStarted } = data;
  const done = attempts.filter((a) => a.submittedAt && a.score !== null);
  const pcts = done.map((a) => (a.maxScore ? (Math.max(0, a.score ?? 0) / a.maxScore) * 100 : 0));
  const avg = pcts.length ? pcts.reduce((s, x) => s + x, 0) / pcts.length : null;
  const items = itemAnalysis(questions, attempts);
  const sorted = [...attempts].sort((a, b) => (b.score ?? -1e9) - (a.score ?? -1e9));

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 bg-surface p-6 text-ink print:max-w-none print:p-0">
      <div className="flex items-center justify-between gap-3 print:hidden">
        <Link href={`/teacher/exams/${id}`} className="text-sm font-semibold text-muted hover:text-ink">
          {t("← Back to the exam")}</Link>
        <PrintButton />
      </div>
      <header className="border-b border-line pb-4">
        <p className="text-sm text-muted">{exam.className}</p>
        <h1 className="font-display text-3xl font-bold">{exam.title} {t("· Results")}</h1>
        <p className="mt-1 text-sm text-muted">
          <LocalTime iso={exam.starts_at} /> – <LocalTime iso={exam.ends_at} /> · {exam.duration_minutes} {t("min ·")}{" "}{questions.length} questions
        </p>
      </header>
      <section className="grid grid-cols-4 gap-3 text-center">
        {[
          ["Submitted", `${done.length} / ${attempts.length + notStarted.length}`],
          ["Average", avg === null ? "–" : `${avg.toFixed(1)}%`],
          ["Highest", pcts.length ? `${Math.round(Math.max(...pcts))}%` : "–"],
          ["Lowest", pcts.length ? `${Math.round(Math.min(...pcts))}%` : "–"],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-line p-3">
            <p className="text-xs text-muted">{k}</p>
            <p className="font-display text-xl font-bold">{v}</p>
          </div>
        ))}
      </section>
      <section>
        <h2 className="mb-2 font-display text-lg font-bold">{t("Students")}</h2>
        <table className="w-full border-collapse text-start text-sm">
          <thead>
            <tr className="border-b-2 border-ink text-xs uppercase">
              <th className="py-2">#</th>
              <th className="py-2">{t("Student")}</th>
              <th className="py-2 text-end">{t("Score")}</th>
              <th className="py-2 text-end">%</th>
              <th className="py-2 text-end">{t("Left tab / full screen")}</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((a, i) => (
              <tr key={a.id} className="border-b border-line break-inside-avoid">
                <td className="py-1.5">{i + 1}</td>
                <td className="py-1.5">{a.studentName}</td>
                <td className="py-1.5 text-end tabular-nums">{a.score === null ? "–" : `${a.score} / ${a.maxScore}`}{a.pending ? " *" : ""}</td>
                <td className="py-1.5 text-end tabular-nums">{a.score === null || !a.maxScore ? "–" : `${Math.round((Math.max(0, a.score) / a.maxScore) * 100)}%`}</td>
                <td className="py-1.5 text-end tabular-nums">{a.tabLeaves} / {a.fullscreenExits}</td>
              </tr>
            ))}
            {notStarted.map((s) => (
              <tr key={s.id} className="border-b border-line text-muted">
                <td className="py-1.5">–</td>
                <td className="py-1.5">{s.name}</td>
                <td className="py-1.5 text-end" colSpan={3}>{t("Did not take the exam")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {attempts.some((a) => a.pending) ? <p className="mt-1 text-xs text-muted">{t("* some answers still to be marked")}</p> : null}
      </section>
      <section className="break-before-page">
        <h2 className="mb-2 font-display text-lg font-bold">{t("Questions")}</h2>
        <table className="w-full border-collapse text-start text-sm">
          <thead>
            <tr className="border-b-2 border-ink text-xs uppercase">
              <th className="py-2">#</th>
              <th className="py-2">{t("Question")}</th>
              <th className="py-2 text-end">{t("Got right")}</th>
              <th className="py-2">{t("Note")}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it, i) => (
              <tr key={it.id} className="border-b border-line align-top break-inside-avoid">
                <td className="py-1.5">{i + 1}</td>
                <td className="py-1.5">
                  {it.body}
                  <span className="block text-xs text-muted">{t(questionTypeLabel[it.type])}</span>
                </td>
                <td className="py-1.5 text-end tabular-nums">{it.facility === null ? "–" : `${Math.round(it.facility * 100)}%`}</td>
                <td className="py-1.5 text-xs">{it.flags.map((f) => t(f.text)).join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
