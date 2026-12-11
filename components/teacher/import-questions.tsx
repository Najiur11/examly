"use client";

import { useT } from "@/components/i18n";
import { useState, useTransition } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { MathText } from "@/components/math-text";
import { btn } from "@/components/ui";
import { importQuestions } from "@/app/teacher/actions";
import { CSV_TEMPLATE, parseCsv, rowsToDrafts, textToDrafts, type ImportRow } from "@/lib/import-parse";
import { toSavePayload } from "@/lib/question-input";
import { questionTypeLabel } from "@/lib/results";

type Checked = ImportRow & { error: string | null };

function downloadTemplate() {
  const csv = CSV_TEMPLATE.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(",")).join("\r\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "examly-questions-template.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function readFile(file: File): Promise<ImportRow[]> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv") || name.endsWith(".txt")) {
    return rowsToDrafts(parseCsv(await file.text()));
  }
  if (name.endsWith(".xlsx")) {
    const { readSheet } = await import("read-excel-file/browser");
    const rows = await readSheet(file);
    return rowsToDrafts(rows.map((r) => r.map((c) => (c === null || c === undefined ? "" : String(c)))));
  }
  if (name.endsWith(".docx")) {
    const mammoth = (await import("mammoth/mammoth.browser")).default;
    const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return textToDrafts(value);
  }
  throw new Error("Use a .xlsx, .csv or .docx file. Old .xls and .doc files need to be saved in the new format first.");
}

export function ImportQuestions() {
  const t = useT();
  const [rows, setRows] = useState<Checked[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [readError, setReadError] = useState<string | null>(null);
  const [result, setResult] = useState<{ saved: number; errors: { row: number; error: string }[] } | null>(null);
  const [saving, startSaving] = useTransition();

  const onFile = async (file: File) => {
    setReadError(null);
    setResult(null);
    setRows(null);
    setFileName(file.name);
    try {
      const parsed = await readFile(file);
      if (parsed.length === 0) throw new Error("No questions found. Check the file follows the format on the right.");
      setRows(
        parsed.map((r) => {
          const b = toSavePayload(r.draft);
          return { ...r, error: "error" in b ? b.error : null };
        })
      );
    } catch (e) {
      setReadError(e instanceof Error ? e.message : t("Couldn’t read this file."));
    }
  };

  const good = rows?.filter((r) => !r.error) ?? [];
  const bad = rows?.filter((r) => r.error) ?? [];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <label className={`${btn.primary} cursor-pointer has-focus-visible:ring-4 has-focus-visible:ring-brand/30`}>
          <Icon name="plus" size={18} />
          {t("Choose a file")}<input
            type="file"
            accept=".xlsx,.csv,.docx,.txt"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onFile(f);
              e.target.value = "";
            }}
          />
        </label>
        <button type="button" onClick={downloadTemplate} className={btn.secondary}>
          {t("Download a template")}</button>
        {fileName ? <span className="text-sm text-muted">{fileName}</span> : null}
      </div>

      {readError ? (
        <p role="alert" className="rounded-xl bg-wrong/10 px-4 py-3 text-sm font-medium text-wrong">
          {readError}
        </p>
      ) : null}

      {result ? (
        <div role="status" className="flex flex-col gap-2 rounded-2xl bg-correct/10 p-4 text-sm">
          <p className="font-semibold text-correct">
            {t("{n} questions added to your bank.", { n: result.saved })}</p>
          {result.errors.length > 0 ? (
            <ul className="list-disc ps-5 text-wrong">
              {result.errors.map((e) => (
                <li key={e.row}>
                  {t("Question")}{" "}{e.row}: {e.error}
                </li>
              ))}
            </ul>
          ) : null}
          <Link href="/teacher/questions" className="font-semibold text-brand hover:underline">
            {t("Go to the question bank →")}</Link>
        </div>
      ) : null}

      {rows && !result ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-paper p-4">
            <p className="text-sm">
              <span className="font-semibold text-correct">{t("{n} ready", { n: good.length })}</span>
              {bad.length > 0 ? <span className="font-semibold text-wrong"> · {bad.length} {t("need fixing (skipped)")}</span> : null}
            </p>
            <button
              type="button"
              disabled={good.length === 0 || saving}
              onClick={() =>
                startSaving(async () => {
                  const res = await importQuestions(good.map((r) => r.draft));
                  setResult(res);
                })
              }
              className={btn.primary}
            >
              {saving ? t("Importing…") : t("Import {n} questions", { n: good.length })}
            </button>
          </div>

          <ol className="flex flex-col gap-2">
            {rows.map((r, i) => (
              <li
                key={i}
                className={`rounded-2xl border p-4 text-sm ${r.error ? "border-wrong/40 bg-wrong/5" : "border-line bg-surface"}`}
              >
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-muted">
                  <span>{r.source}</span>
                  <span className="rounded-full bg-mist px-2 py-0.5 text-ink">{t(questionTypeLabel[r.draft.type])}</span>
                  {r.draft.topic ? <span>· {r.draft.topic}</span> : null}
                  {r.draft.difficulty ? <span>{t("· level")}{" "}{r.draft.difficulty}</span> : null}
                </div>
                <p className="mt-1.5 font-medium">
                  <MathText text={r.draft.body || t("(no question text)")} />
                </p>
                {r.draft.type.startsWith("mcq") || r.draft.type === "true_false" ? (
                  <p className="mt-1 text-xs text-muted">
                    {(r.draft.type === "true_false" ? ["True", "False"] : (r.draft.options ?? []).filter(Boolean))
                      .map((o, j) => `${"ABCDEF"[j]}) ${o}${r.draft.correct?.includes(j + 1) ? " ✓" : ""}`)
                      .join("   ")}
                  </p>
                ) : null}
                {r.draft.type === "short_answer" ? <p className="mt-1 text-xs text-muted">{t("Accepted:")}{" "}{(r.draft.accepted ?? []).join(" · ")}</p> : null}
                {r.error ? (
                  <p className="mt-2 font-semibold text-wrong" role="alert">
                    {r.error}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </div>
  );
}
