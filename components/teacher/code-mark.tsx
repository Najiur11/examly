"use client";

import { useT } from "@/components/i18n";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { TestResults } from "@/components/exam/answer-inputs";
import { runTests, type TestCase, type TestResult } from "@/lib/code-runner";
import { getCodingWork, saveCodingMark } from "@/app/teacher/actions";

// Runs every test (samples + hidden) of one coding answer in this browser and saves the mark
export function CodeMarkPanel({
  attemptId,
  questionId,
  language,
  code,
  tests,
  marks,
}: {
  attemptId: string;
  questionId: string;
  language: string;
  code: string;
  tests: TestCase[];
  marks: number;
}) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<TestResult[] | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  if (!code.trim()) return null;
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-paper p-4">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={busy || tests.length === 0}
          onClick={async () => {
            setBusy(true);
            setSaved(null);
            try {
              const r = await runTests(language, code, tests);
              setResults(r);
              const passed = r.filter((x) => x.pass).length;
              const res = await saveCodingMark(attemptId, questionId, passed, r.length, marks);
              setSaved(res.ok ? `Saved: ${Math.round(((marks * passed) / r.length) * 100) / 100} of ${marks} marks` : t("Couldn’t save the mark."));
              router.refresh();
            } finally {
              setBusy(false);
            }
          }}
          className="h-10 rounded-xl bg-night px-4 text-sm font-semibold text-white transition hover:bg-night-soft disabled:opacity-40"
        >
          {busy ? t("Running tests…") : t("Run all {n} tests and mark", { n: tests.length })}
        </button>
        {saved ? <span className="text-sm font-semibold text-correct">{saved}</span> : null}
      </div>
      {results ? <TestResults results={results} /> : null}
    </div>
  );
}

// Marks every not-yet-marked coding answer in the exam, one after another
export function BulkCodeMark({ examId }: { examId: string }) {
  const t = useT();
  const router = useRouter();
  const [state, setState] = useState<{ done: number; total: number; note: string } | null>(null);
  const running = state !== null && state.done < state.total;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={running}
        onClick={async () => {
          setState({ done: 0, total: 1, note: t("Collecting answers…") });
          const work = await getCodingWork(examId);
          if (work.length === 0) {
            setState({ done: 1, total: 1, note: t("No coding answers waiting.") });
            return;
          }
          for (const [i, w] of work.entries()) {
            setState({ done: i, total: work.length, note: t("Running {name}’s code…", { name: w.student }) });
            const r = await runTests(w.language, w.code, w.tests);
            await saveCodingMark(w.attemptId, w.questionId, r.filter((x) => x.pass).length, r.length, w.marks);
          }
          setState({ done: work.length, total: work.length, note: t("Marked {n} coding answers.", { n: work.length }) });
          router.refresh();
        }}
        className="h-10 rounded-xl bg-night px-4 text-sm font-semibold text-white transition hover:bg-night-soft disabled:opacity-50"
      >
        {running ? t("Marking {a} of {b}…", { a: state.done + 1, b: state.total }) : t("Mark all coding answers")}
      </button>
      {state ? (
        <span role="status" className="text-sm text-muted">
          {state.note}
        </span>
      ) : null}
    </div>
  );
}
