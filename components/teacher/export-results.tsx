"use client";

import { useT } from "@/components/i18n";
import { useState } from "react";
import { btn } from "@/components/ui";

type Row = {
  student: string;
  started: string;
  submitted: string | null;
  score: number | null;
  max: number | null;
  pending: number;
  tab: number;
  fullscreen: number;
};

// Downloads the results table as an Excel file (made in the browser)
export function ExportResults({ title, rows }: { title: string; rows: Row[] }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const { default: writeXlsxFile } = await import("write-excel-file/browser");
          const head = ["Student", "Started", "Submitted", "Score", t("Out of"), "Percent", t("Still to mark"), t("Left tab"), t("Left full screen")].map(
            (value) => ({ value, fontWeight: "bold" as const })
          );
          const data = rows.map((r) => [
            { value: r.student },
            { value: new Date(r.started), type: Date, format: "dd mmm yyyy hh:mm" },
            r.submitted ? { value: new Date(r.submitted), type: Date, format: "dd mmm yyyy hh:mm" } : { value: "In progress" },
            r.score === null ? { value: "" } : { value: r.score, type: Number },
            r.max === null ? { value: "" } : { value: r.max, type: Number },
            r.score === null || !r.max ? { value: "" } : { value: Math.round((Math.max(0, r.score) / r.max) * 1000) / 10, type: Number },
            { value: r.pending, type: Number },
            { value: r.tab, type: Number },
            { value: r.fullscreen, type: Number },
          ]);
          const safe = title.replace(/[^\w\- ]+/g, "").trim().slice(0, 60) || "exam";
          await writeXlsxFile([head, ...data], {
            columns: [{ width: 28 }, { width: 20 }, { width: 20 }, { width: 9 }, { width: 9 }, { width: 9 }, { width: 12 }, { width: 10 }, { width: 15 }],
          }).toFile(`${safe} results.xlsx`);
        } finally {
          setBusy(false);
        }
      }}
      className={`${btn.secondary} h-10`}
    >
      {busy ? t("Preparing…") : t("Download Excel")}
    </button>
  );
}

export function PrintButton() {
  const t = useT();
  return (
    <button type="button" onClick={() => window.print()} className={`${btn.primary} print:hidden`}>
      {t("Print or save as PDF")}</button>
  );
}
