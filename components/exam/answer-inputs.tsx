"use client";
import { plural } from "@/lib/i18n";

import { useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { Icon } from "@/components/icons";
import { MathText } from "@/components/math-text";
import { MAX_ANSWER_FILE_BYTES, safeFileName } from "@/lib/storage";
import { runTests, type TestResult } from "@/lib/code-runner";
import type { FreeResponse } from "@/lib/results";
import type { PracticeFeedback, RunnerQuestion } from "@/lib/student-data";
import { useT } from "@/components/i18n";

export type AnswerVal = { ids?: string[]; resp?: FreeResponse };
type Change = (v: AnswerVal, opts?: { typing?: boolean }) => void;

const letters = "ABCDEF";

export function isAnswered(q: RunnerQuestion, v: AnswerVal | undefined) {
  if (!v) return false;
  switch (q.type) {
    case "mcq_single":
    case "mcq_multi":
    case "true_false":
      return (v.ids?.length ?? 0) > 0;
    case "short_answer":
    case "essay":
      return !!v.resp?.text?.trim();
    case "fill_blank":
      return (v.resp?.blanks ?? []).some((b) => b?.trim());
    case "matching":
      return Object.values(v.resp?.pairs ?? {}).some(Boolean);
    case "ordering":
      return (v.resp?.order?.length ?? 0) > 0;
    case "file_upload":
      return !!v.resp?.path;
    case "coding":
      return !!v.resp?.code?.trim();
    case "creative":
      return Object.values(v.resp?.parts ?? {}).some((x) => x?.trim());
  }
}

// Creative question: one writing box for each part (ক, খ, গ, ঘ)
export function CreativeInput({ q, value, onChange, disabled }: { q: RunnerQuestion; value: AnswerVal | undefined; onChange: Change; disabled: boolean }) {
  const t = useT();
  const mine = value?.resp?.parts ?? {};
  return (
    <ol className="flex flex-col gap-5">
      {(q.data.parts ?? []).map((p) => (
        <li key={p.label} className="flex flex-col gap-2">
          <label htmlFor={`cq-${q.id}-${p.label}`} className="flex items-start justify-between gap-3 leading-relaxed">
            <span>
              <span className="font-bold">{p.label})</span> <MathText text={p.text} />
            </span>
            <span className="shrink-0 rounded-full bg-mist px-2 py-0.5 text-xs font-semibold text-muted">{plural(t, p.marks, "{n} mark", "{n} marks")}</span>
          </label>
          <textarea
            id={`cq-${q.id}-${p.label}`}
            value={mine[p.label] ?? ""}
            disabled={disabled}
            rows={p.marks >= 3 ? 6 : 3}
            maxLength={8000}
            onChange={(e) => onChange({ resp: { parts: { ...mine, [p.label]: e.target.value } } }, { typing: true })}
            placeholder={t("Write your answer here…")}
            className={`${inputBase} py-3 leading-relaxed`}
          />
        </li>
      ))}
    </ol>
  );
}

// Shows the result of running tests (used by students and teachers)
export function TestResults({ results }: { results: TestResult[] }) {
  const t = useT();
  const passed = results.filter((r) => r.pass).length;
  return (
    <div className="flex flex-col gap-2" role="status">
      <p className={`text-sm font-semibold ${passed === results.length ? "text-correct" : "text-wrong"}`}>
        {t("Passed {a} of {b} tests", { a: passed, b: results.length })}
      </p>
      <ol className="flex flex-col gap-2">
        {results.map((r, i) => (
          <li key={i} className={`rounded-xl border-[1.5px] p-3 font-mono text-xs ${r.pass ? "border-correct/40 bg-correct/5" : "border-wrong/40 bg-wrong/5"}`}>
            <p className="mb-1 font-sans text-xs font-semibold">
              {t("Test {n}", { n: i + 1 })}: {r.pass ? t("passed") : t("failed")}
            </p>
            {r.input ? <p className="whitespace-pre-wrap"><span className="text-muted">{t("input:")} </span>{r.input}</p> : null}
            <p className="whitespace-pre-wrap"><span className="text-muted">{t("expected:")} </span>{r.expected}</p>
            {!r.pass ? <p className="whitespace-pre-wrap"><span className="text-muted">{t("got:")} </span>{r.output || t("(nothing)")}</p> : null}
            {r.error ? <p className="mt-1 whitespace-pre-wrap text-wrong">{t(r.error)}</p> : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function CodeInput({ q, value, onChange, disabled }: { q: RunnerQuestion; value: AnswerVal | undefined; onChange: Change; disabled: boolean }) {
  const t = useT();
  const code = value?.resp?.code ?? q.data.starter ?? "";
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<TestResult[] | null>(null);
  const lang = q.data.language === "python" ? t("Python") : t("JavaScript");
  const samples = q.data.samples ?? [];
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-muted">
        <span>{lang}</span>
        <span>{q.data.language === "python" ? t("input() reads a line · print() writes") : t("readline() reads a line · console.log() writes")}</span>
      </div>
      <label htmlFor={`code-${q.id}`} className="sr-only">
        {t("Your code")}</label>
      <textarea
        id={`code-${q.id}`}
        value={code}
        disabled={disabled}
        rows={14}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        maxLength={20000}
        onKeyDown={(e) => {
          // Tab inserts spaces instead of leaving the editor
          if (e.key === "Tab" && !e.shiftKey) {
            e.preventDefault();
            const t = e.currentTarget;
            const start = t.selectionStart;
            const next = code.slice(0, start) + "    " + code.slice(t.selectionEnd);
            onChange({ resp: { code: next } }, { typing: true });
            requestAnimationFrame(() => t.setSelectionRange(start + 4, start + 4));
          }
        }}
        onChange={(e) => onChange({ resp: { code: e.target.value } }, { typing: true })}
        className="w-full rounded-xl border-[1.5px] border-line bg-night px-4 py-3 font-mono text-sm leading-relaxed text-white outline-none focus:border-brand focus:ring-4 focus:ring-brand/15"
      />
      {samples.length > 0 ? (
        <div className="flex flex-col gap-3">
          <button
            type="button"
            disabled={running || !code.trim()}
            onClick={async () => {
              setRunning(true);
              try {
                setResults(await runTests(q.data.language ?? "javascript", code, samples));
              } finally {
                setRunning(false);
              }
            }}
            className="self-start rounded-xl bg-night px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-night-soft disabled:opacity-40"
          >
            {running ? (q.data.language === "python" ? t("Running (Python loads the first time)…") : t("Running…")) : t("Run the sample tests ({n})", { n: samples.length })}
          </button>
          {results ? <TestResults results={results} /> : null}
          <p className="text-xs text-muted">{t("Your teacher’s marking also uses hidden tests, so make sure your program works for any input.")}</p>
        </div>
      ) : null}
    </div>
  );
}

const inputBase =
  "w-full rounded-xl border-[1.5px] border-line bg-surface px-4 text-base outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15 disabled:bg-paper";

export function ChoiceInput({ q, value, onChange, disabled }: { q: RunnerQuestion; value: AnswerVal | undefined; onChange: Change; disabled: boolean }) {
  const multi = q.type === "mcq_multi";
  const mine = value?.ids ?? [];
  const choose = (id: string) => {
    if (disabled) return;
    if (multi) onChange({ ids: mine.includes(id) ? mine.filter((x) => x !== id) : [...mine, id] });
    else if (mine[0] !== id) onChange({ ids: [id] });
  };
  return (
    <div
      role={multi ? "group" : "radiogroup"}
      aria-labelledby="question-text"
      aria-describedby={multi ? "question-hint" : undefined}
      className={q.type === "true_false" ? "grid grid-cols-1 gap-3 sm:grid-cols-2" : "flex flex-col gap-3"}
    >
      {q.options.map((o, i) => {
        const on = mine.includes(o.id);
        return (
          <button
            key={o.id}
            type="button"
            role={multi ? "checkbox" : "radio"}
            aria-checked={on}
            aria-disabled={disabled || undefined}
            onClick={() => choose(o.id)}
            className={`flex min-h-14 items-center gap-4 rounded-2xl border-2 px-4 py-3 text-start text-base transition-all duration-200 sm:px-5 ${
              on ? "scale-[1.01] border-brand bg-brand/5 font-semibold" : "border-line hover:border-brand/40 hover:bg-paper"
            } ${disabled ? "cursor-default" : ""}`}
          >
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center text-sm font-bold transition ${multi ? "rounded-lg" : "rounded-full"} ${
                on ? "bg-brand text-white" : "bg-mist text-muted"
              }`}
            >
              {multi && on ? <Icon name="check" size={16} /> : letters[i]}
            </span>
            <MathText text={o.body} className="min-w-0 break-words" />
          </button>
        );
      })}
    </div>
  );
}

export function TextInput({ q, value, onChange, disabled }: { q: RunnerQuestion; value: AnswerVal | undefined; onChange: Change; disabled: boolean }) {
  const t = useT();
  const text = value?.resp?.text ?? "";
  if (q.type === "essay") {
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    return (
      <div className="flex flex-col gap-2">
        <label htmlFor={`essay-${q.id}`} className="sr-only">
          {t("Your answer")}</label>
        <textarea
          id={`essay-${q.id}`}
          value={text}
          disabled={disabled}
          rows={10}
          maxLength={10000}
          onChange={(e) => onChange({ resp: { text: e.target.value } }, { typing: true })}
          placeholder={t("Write your answer here…")}
          className={`${inputBase} py-3 leading-relaxed`}
        />
        <p className="text-end text-xs text-muted">{t("{n} words", { n: words })}</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={`short-${q.id}`} className="text-sm font-semibold text-muted">
        {t("Your answer")}
      </label>
      <input
        id={`short-${q.id}`}
        value={text}
        disabled={disabled}
        maxLength={300}
        autoComplete="off"
        onChange={(e) => onChange({ resp: { text: e.target.value } }, { typing: true })}
        className={`${inputBase} h-14`}
      />
    </div>
  );
}

export function BlanksInput({ q, value, onChange, disabled }: { q: RunnerQuestion; value: AnswerVal | undefined; onChange: Change; disabled: boolean }) {
  const t = useT();
  const segs = q.data.segments ?? [];
  const blanks = value?.resp?.blanks ?? [];
  return (
    <p className="text-lg leading-[3rem]">
      {segs.map((seg, i) => (
        <span key={i}>
          <MathText text={seg} />
          {i < segs.length - 1 ? (
            <input
              value={blanks[i] ?? ""}
              disabled={disabled}
              aria-label={t("Blank {n}", { n: i + 1 })}
              maxLength={100}
              autoComplete="off"
              onChange={(e) => {
                const next = Array.from({ length: segs.length - 1 }, (_, j) => (j === i ? e.target.value : (blanks[j] ?? "")));
                onChange({ resp: { blanks: next } }, { typing: true });
              }}
              className="mx-1 inline-block h-10 w-36 rounded-lg border-b-2 border-brand bg-brand/5 px-2 text-center font-semibold outline-none focus:ring-4 focus:ring-brand/15 disabled:opacity-80"
            />
          ) : null}
        </span>
      ))}
    </p>
  );
}

export function MatchInput({ q, value, onChange, disabled }: { q: RunnerQuestion; value: AnswerVal | undefined; onChange: Change; disabled: boolean }) {
  const t = useT();
  const pairs = value?.resp?.pairs ?? {};
  const right = q.data.right ?? [];
  return (
    <ul className="flex flex-col gap-3">
      {(q.data.left ?? []).map((l, i) => (
        <li key={l.id} className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[1fr_auto_1fr]">
          <span className="rounded-xl bg-paper px-4 py-3 font-medium">
            <MathText text={l.text} />
          </span>
          <span className="hidden text-muted sm:block" aria-hidden="true">
            →
          </span>
          <select
            value={pairs[l.id] ?? ""}
            disabled={disabled}
            aria-label={t("Match for {x}", { x: l.text })}
            onChange={(e) => onChange({ resp: { pairs: { ...pairs, [l.id]: e.target.value } } })}
            className={`${inputBase} h-12`}
          >
            <option value="">{t("Choose…")}</option>
            {right.map((r) => (
              <option key={r.id} value={r.id}>
                {r.text}
              </option>
            ))}
          </select>
          {i < (q.data.left ?? []).length - 1 ? <span className="h-px bg-line sm:hidden" /> : null}
        </li>
      ))}
    </ul>
  );
}

export function OrderInput({ q, value, onChange, disabled }: { q: RunnerQuestion; value: AnswerVal | undefined; onChange: Change; disabled: boolean }) {
  const t = useT();
  const items = q.data.items ?? [];
  const byId = new Map(items.map((x) => [x.id, x.text]));
  const order = value?.resp?.order?.length ? value.resp.order : items.map((x) => x.id);
  const answered = (value?.resp?.order?.length ?? 0) > 0;
  const move = (i: number, d: -1 | 1) => {
    const next = [...order];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange({ resp: { order: next } });
  };
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">{t("Use the arrows to put the items in the right order, top to bottom.")}</p>
      <ol className="flex flex-col gap-2" aria-label={t("Items to put in order")}>
        {order.map((id, i) => (
          <li key={id} className="flex items-center gap-3 rounded-2xl border-2 border-line bg-surface px-3 py-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-mist text-sm font-bold text-brand">{i + 1}</span>
            <MathText text={byId.get(id) ?? ""} className="min-w-0 flex-1" />
            <span className="flex gap-1">
              <button
                type="button"
                disabled={disabled || i === 0}
                onClick={() => move(i, -1)}
                className="flex h-10 w-10 items-center justify-center rounded-xl border-[1.5px] border-line text-sm transition hover:border-ink disabled:opacity-30"
                aria-label={t("Move “{x}” up", { x: byId.get(id) ?? "" })}
              >
                ▲
              </button>
              <button
                type="button"
                disabled={disabled || i === order.length - 1}
                onClick={() => move(i, 1)}
                className="flex h-10 w-10 items-center justify-center rounded-xl border-[1.5px] border-line text-sm transition hover:border-ink disabled:opacity-30"
                aria-label={t("Move “{x}” down", { x: byId.get(id) ?? "" })}
              >
                ▼
              </button>
            </span>
          </li>
        ))}
      </ol>
      {!answered && !disabled ? (
        <button
          type="button"
          onClick={() => onChange({ resp: { order } })}
          className="self-start rounded-xl px-3 py-2 text-sm font-semibold text-brand transition hover:bg-brand/10"
        >
          {t("This order is right, save it")}</button>
      ) : null}
    </div>
  );
}

export function FileInput({
  q,
  value,
  onChange,
  disabled,
  attemptId,
  online,
}: {
  q: RunnerQuestion;
  value: AnswerVal | undefined;
  onChange: Change;
  disabled: boolean;
  attemptId: string;
  online: boolean;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = value?.resp?.path ? value.resp : null;

  const upload = async (file: File) => {
    setError(null);
    if (file.size > MAX_ANSWER_FILE_BYTES) return setError(t("The file must be 10 MB or smaller."));
    if (!online) return setError(t("You’re offline. Upload the file when the connection is back."));
    setBusy(true);
    try {
      const path = `${attemptId}/${q.id}/${Date.now()}-${safeFileName(file.name)}`;
      const { error: upErr } = await createClient().storage.from("answer-files").upload(path, file, {
        contentType: file.type || "application/octet-stream",
        upsert: true,
      });
      if (upErr) throw upErr;
      onChange({ resp: { path, name: file.name.slice(0, 120), size: file.size } });
    } catch {
      setError(t("Upload failed. Check your connection and try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {current ? (
        <p className="flex flex-wrap items-center gap-2 rounded-xl bg-correct/10 px-4 py-3 text-sm font-semibold text-correct">
          <Icon name="check" size={16} />
          {t("Uploaded:")}{" "}{current.name}
          {current.size ? <span className="font-normal text-muted">({Math.max(1, Math.round(current.size / 1024))} {t("KB)")}</span> : null}
        </p>
      ) : null}
      {!disabled ? (
        <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line px-4 py-6 text-center transition hover:border-brand has-focus-visible:ring-4 has-focus-visible:ring-brand/30">
          <Icon name="plus" size={22} className="text-brand" />
          <span className="font-semibold">{busy ? t("Uploading…") : current ? t("Replace the file") : t("Choose a file to upload")}</span>
          <span className="text-xs text-muted">{t("Photo, PDF or document · up to 10 MB")}</span>
          <input
            type="file"
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f);
              e.target.value = "";
            }}
          />
        </label>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm font-medium text-wrong">
          {error}
        </p>
      ) : null}
    </div>
  );
}

// Practice mode: right/wrong, the right answer and the explanation
export function FeedbackPanel({ q, fb }: { q: RunnerQuestion; fb: PracticeFeedback }) {
  const t = useT();
  const tone =
    fb.outcome === "correct"
      ? "border-correct/40 bg-correct/5 text-correct"
      : fb.outcome === "partial"
        ? "border-marker/50 bg-marker/10 text-[#7a4a00]"
        : fb.outcome === "pending"
          ? "border-brand/30 bg-brand/5 text-brand"
          : "border-wrong/40 bg-wrong/5 text-wrong";
  const title =
    fb.outcome === "correct" ? t("Correct!") : fb.outcome === "partial" ? t("Partly right") : fb.outcome === "pending" ? t("Your teacher will mark this") : fb.outcome === "skipped" ? t("No answer") : t("Not quite");
  let right: string | null = null;
  if (fb.correct_option_ids?.length) {
    right = q.options
      .filter((o) => fb.correct_option_ids.includes(o.id))
      .map((o) => o.body)
      .join(" · ");
  } else if (fb.answer?.accepted?.length) right = fb.answer.accepted.join(" · ");
  else if (fb.answer?.blanks?.length) right = fb.answer.blanks.map((b, i) => `${i + 1}) ${b.join(" / ")}`).join("   ");
  else if (fb.answer?.pairs) {
    const r = new Map((q.data.right ?? []).map((x) => [x.id, x.text]));
    right = (q.data.left ?? []).map((l) => `${l.text} → ${r.get(fb.answer.pairs?.[l.id] ?? "") ?? "?"}`).join(" · ");
  } else if (fb.answer?.order?.length) {
    const m = new Map((q.data.items ?? []).map((x) => [x.id, x.text]));
    right = fb.answer.order.map((id, i) => `${i + 1}. ${m.get(id)}`).join("   ");
  }
  return (
    <div role="status" className={`animate-pop rounded-2xl border-[1.5px] p-4 ${tone}`}>
      <p className="font-display text-lg font-bold">{title}</p>
      {right && fb.outcome !== "correct" ? (
        <p className="mt-1 text-sm text-ink">
          <span className="font-semibold">{t("Right answer:")} </span>
          <MathText text={right} />
        </p>
      ) : null}
      {fb.explanation ? (
        <p className="mt-2 text-sm text-ink">
          <span className="font-semibold">{t("Why:")} </span>
          <MathText text={fb.explanation} />
        </p>
      ) : null}
    </div>
  );
}
