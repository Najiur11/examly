"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { LogoMark } from "@/components/logo";
import { logTabHidden, saveAnswer, submitExam } from "@/app/student/actions";
import type { RunnerQuestion } from "@/lib/student-data";

type SaveState = "saving" | "saved" | "error";

function format(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function ExamRunner({
  attemptId,
  title,
  className,
  deadlineIso,
  serverNow,
  negativeMark,
  questions,
  saved,
}: {
  attemptId: string;
  title: string;
  className: string;
  deadlineIso: string;
  serverNow: number;
  negativeMark: number;
  questions: RunnerQuestion[];
  saved: Record<string, string>;
}) {
  const router = useRouter();
  const deadline = new Date(deadlineIso).getTime();

  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>(saved);
  const [saveState, setSaveState] = useState<Record<string, SaveState>>({});
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [remaining, setRemaining] = useState(deadline - serverNow);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [tabLeaves, setTabLeaves] = useState(0);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, startSubmit] = useTransition();

  const offset = useRef<number | null>(null);
  const submittedRef = useRef(false);
  const answersRef = useRef(answers);
  const saveStateRef = useRef(saveState);

  useEffect(() => {
    answersRef.current = answers;
    saveStateRef.current = saveState;
  }, [answers, saveState]);

  const doSubmit = useCallback(() => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setConfirmOpen(false);
    startSubmit(async () => {
      const res = await submitExam(attemptId);
      if (!res.ok) {
        submittedRef.current = false;
        setSubmitError(res.error ?? "Couldn’t submit. Check your connection and try again.");
        return;
      }
      router.refresh();
    });
  }, [attemptId, router]);

  // Countdown, synced to the server clock. Submits automatically at zero.
  useEffect(() => {
    const tick = () => {
      if (offset.current === null) offset.current = serverNow - Date.now();
      const left = deadline - (Date.now() + offset.current);
      setRemaining(left);
      if (left <= 0) doSubmit();
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [deadline, serverNow, doSubmit]);

  const persist = useCallback(
    async (questionId: string, optionId: string) => {
      setSaveState((s) => ({ ...s, [questionId]: "saving" }));
      try {
        const res = await saveAnswer(attemptId, questionId, optionId);
        // Only mark saved if the answer didn't change while saving
        if (answersRef.current[questionId] === optionId) {
          setSaveState((s) => ({ ...s, [questionId]: res.ok ? "saved" : "error" }));
        }
      } catch {
        setSaveState((s) => ({ ...s, [questionId]: "error" }));
      }
    },
    [attemptId]
  );

  // Retry failed saves every few seconds and when the connection comes back
  useEffect(() => {
    const retry = () => {
      for (const [qid, st] of Object.entries(saveStateRef.current)) {
        const opt = answersRef.current[qid];
        if (st === "error" && opt) void persist(qid, opt);
      }
    };
    const id = setInterval(retry, 5000);
    window.addEventListener("online", retry);
    return () => {
      clearInterval(id);
      window.removeEventListener("online", retry);
    };
  }, [persist]);

  // Record leaving the tab, and warn before closing the page
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden" && !submittedRef.current) {
        setTabLeaves((n) => n + 1);
        void logTabHidden(attemptId);
      }
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!submittedRef.current) e.preventDefault();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [attemptId]);

  const total = questions.length;
  const q = questions[index];
  const answeredCount = questions.filter((x) => answers[x.id]).length;
  const unanswered = total - answeredCount;
  const flaggedCount = questions.filter((x) => flagged[x.id]).length;
  const timeUp = remaining <= 0;
  const urgent = remaining < 60_000;
  const warning = remaining < 5 * 60_000;
  const letters = "ABCDEF";

  const choose = (optionId: string) => {
    if (timeUp || submitting) return;
    setAnswers((a) => ({ ...a, [q.id]: optionId }));
    answersRef.current = { ...answersRef.current, [q.id]: optionId };
    void persist(q.id, optionId);
  };

  const go = (i: number) => setIndex(Math.min(Math.max(i, 0), total - 1));

  // Keyboard: ←/→ move between questions
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (confirmOpen || t.tagName === "INPUT" || t.tagName === "TEXTAREA") return;
      if (e.key === "ArrowRight") setIndex((i) => Math.min(i + 1, total - 1));
      if (e.key === "ArrowLeft") setIndex((i) => Math.max(i - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmOpen, total]);

  if (total === 0) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 text-center">
        <p className="text-muted">This exam has no questions yet. Please check back with your teacher.</p>
      </div>
    );
  }

  const status = saveState[q.id];

  return (
    <div className="flex min-h-dvh flex-1 flex-col">
      {/* Top bar */}
      <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-7xl items-center gap-3 px-4 py-3 sm:px-6">
          <LogoMark size={32} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-display font-bold">{title}</p>
            <p className="truncate text-xs text-muted">{className}</p>
          </div>
          <div
            role="timer"
            aria-live="off"
            aria-label={`Time left ${format(remaining)}`}
            className={`flex items-center gap-2 rounded-full px-3.5 py-2 font-display text-base font-bold tabular-nums sm:text-lg ${
              urgent ? "animate-pulse bg-wrong text-white" : warning ? "bg-marker text-ink" : "bg-ink text-white"
            }`}
          >
            <Icon name="clock" size={18} className={urgent || warning ? "" : "text-marker"} />
            {format(remaining)}
          </div>
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            disabled={submitting || timeUp}
            className="hidden h-11 rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:opacity-60 sm:block"
          >
            Submit
          </button>
        </div>
        <div className="h-1 bg-mist">
          <div className="h-1 bg-brand transition-all duration-500" style={{ width: `${(answeredCount / total) * 100}%` }} />
        </div>
      </header>

      {tabLeaves > 0 ? (
        <div role="status" className="border-b border-marker/40 bg-marker/15 px-4 py-2.5 text-center text-sm font-medium text-[#7a4a00]">
          You left the exam tab {tabLeaves} time{tabLeaves > 1 ? "s" : ""}. Your teacher can see this.
        </div>
      ) : null}

      {timeUp || submitting ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
          <span className="h-12 w-12 animate-spin rounded-full border-4 border-mist border-t-brand" />
          <p className="font-display text-2xl font-bold">{timeUp ? "Time’s up. Submitting your answers…" : "Submitting your answers…"}</p>
          {submitError ? (
            <div className="flex flex-col items-center gap-3">
              <p role="alert" className="text-wrong">{submitError}</p>
              <button type="button" onClick={doSubmit} className="h-11 rounded-xl bg-brand px-5 font-semibold text-white">
                Try again
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[1fr_300px] lg:py-10">
          {/* Question */}
          <section aria-labelledby="question-text" className="flex flex-col gap-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-semibold text-muted">
                Question {index + 1} of {total} · {q.marks} mark{q.marks === 1 ? "" : "s"}
                {negativeMark > 0 ? ` · −${negativeMark} if wrong` : ""}
              </p>
              <span
                aria-live="polite"
                className={`flex items-center gap-1.5 text-sm font-semibold ${
                  status === "error" ? "text-wrong" : status === "saving" ? "text-muted" : "text-correct"
                } ${answers[q.id] ? "opacity-100" : "opacity-0"}`}
              >
                {status === "error" ? "Not saved yet, retrying…" : status === "saving" ? "Saving…" : (
                  <>
                    <Icon name="check" size={16} />
                    Saved
                  </>
                )}
              </span>
            </div>

            <div key={q.id} className="animate-fade-up rounded-3xl border border-line bg-white p-5 sm:p-8">
              <h1 id="question-text" className="text-lg leading-relaxed font-medium sm:text-xl">
                {q.body}
              </h1>
              <div role="radiogroup" aria-labelledby="question-text" className="mt-6 flex flex-col gap-3">
                {q.options.map((o, i) => {
                  const on = answers[q.id] === o.id;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => choose(o.id)}
                      className={`flex min-h-14 items-center gap-4 rounded-2xl border-2 px-4 py-3 text-left text-base transition-all duration-200 sm:px-5 ${
                        on ? "scale-[1.01] border-brand bg-brand/5 font-semibold" : "border-line hover:border-brand/40 hover:bg-paper"
                      }`}
                    >
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold transition ${
                          on ? "bg-brand text-white" : "bg-mist text-muted"
                        }`}
                      >
                        {letters[i]}
                      </span>
                      <span className="min-w-0 break-words">{o.body}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => go(index - 1)}
                disabled={index === 0}
                className="h-12 justify-self-start rounded-xl border-[1.5px] border-line bg-white px-4 font-semibold transition hover:border-ink disabled:opacity-40 sm:px-5"
              >
                ←<span className="hidden sm:inline"> Previous</span>
                <span className="sr-only sm:hidden">Previous</span>
              </button>
              <button
                type="button"
                onClick={() => setFlagged((f) => ({ ...f, [q.id]: !f[q.id] }))}
                aria-pressed={!!flagged[q.id]}
                className={`h-12 rounded-xl px-3 text-sm font-semibold transition sm:px-4 sm:text-base ${
                  flagged[q.id] ? "bg-marker text-ink" : "text-muted hover:bg-mist"
                }`}
              >
                {flagged[q.id] ? "Marked for review" : "Mark for review"}
              </button>
              {index < total - 1 ? (
                <button
                  type="button"
                  onClick={() => go(index + 1)}
                  className="h-12 justify-self-end rounded-xl bg-brand px-5 font-semibold text-white transition hover:bg-brand-dark sm:px-6"
                >
                  Next →
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmOpen(true)}
                  className="h-12 justify-self-end rounded-xl bg-correct px-5 font-semibold text-white transition hover:opacity-90 sm:px-6"
                >
                  Finish
                </button>
              )}
            </div>
          </section>

          {/* Question palette */}
          <aside aria-label="All questions" className="lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-3xl border border-line bg-white p-5">
              <div className="mb-4 flex items-center justify-between">
                <p className="font-display font-bold">Questions</p>
                <p className="text-sm text-muted">
                  {answeredCount}/{total} answered
                </p>
              </div>
              <ol className="grid grid-cols-6 gap-2 sm:grid-cols-10 lg:grid-cols-5">
                {questions.map((x, i) => {
                  const answered = !!answers[x.id];
                  const current = i === index;
                  return (
                    <li key={x.id}>
                      <button
                        type="button"
                        onClick={() => go(i)}
                        aria-current={current ? "step" : undefined}
                        aria-label={`Question ${i + 1}${answered ? ", answered" : ""}${flagged[x.id] ? ", marked for review" : ""}`}
                        className={`relative flex aspect-square w-full items-center justify-center rounded-xl text-sm font-bold transition ${
                          current ? "ring-2 ring-ink ring-offset-2" : ""
                        } ${answered ? "bg-brand text-white" : "bg-mist text-muted hover:bg-line"}`}
                      >
                        {i + 1}
                        {flagged[x.id] ? <span className="absolute -top-1 -right-1 h-3 w-3 rounded-full border-2 border-white bg-marker" /> : null}
                      </button>
                    </li>
                  );
                })}
              </ol>
              <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted">
                <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-brand" />Answered</span>
                <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-mist" />Not answered</span>
                <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-marker" />For review</span>
              </div>
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                className="mt-5 h-12 w-full rounded-xl bg-brand font-semibold text-white transition hover:bg-brand-dark"
              >
                Submit exam
              </button>
            </div>
            <p className="mt-4 px-1 text-xs leading-relaxed text-muted">
              Answers save automatically. The exam submits itself when the timer reaches zero.
            </p>
          </aside>
        </div>
      )}

      {/* Confirm dialog */}
      {confirmOpen ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 p-4 backdrop-blur-sm sm:items-center">
          <div role="dialog" aria-modal="true" aria-labelledby="confirm-title" className="w-full max-w-md animate-pop rounded-3xl bg-white p-7">
            <h2 id="confirm-title" className="font-display text-2xl font-bold">Submit your exam?</h2>
            <ul className="mt-4 flex flex-col gap-2 text-sm">
              <li className="flex justify-between rounded-xl bg-paper px-4 py-3">
                <span>Answered</span>
                <span className="font-bold">{answeredCount} of {total}</span>
              </li>
              {unanswered > 0 ? (
                <li className="flex justify-between rounded-xl bg-wrong/10 px-4 py-3 text-wrong">
                  <span>Not answered</span>
                  <span className="font-bold">{unanswered}</span>
                </li>
              ) : null}
              {flaggedCount > 0 ? (
                <li className="flex justify-between rounded-xl bg-marker/20 px-4 py-3 text-[#7a4a00]">
                  <span>Marked for review</span>
                  <span className="font-bold">{flaggedCount}</span>
                </li>
              ) : null}
            </ul>
            <p className="mt-4 text-sm text-muted">You can’t change your answers after submitting.</p>
            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row">
              <button
                type="button"
                autoFocus
                onClick={() => setConfirmOpen(false)}
                className="h-12 w-full rounded-xl border-[1.5px] border-line font-semibold transition hover:border-ink sm:flex-1"
              >
                Keep working
              </button>
              <button type="button" onClick={doSubmit} className="h-12 w-full rounded-xl bg-brand font-semibold text-white transition hover:bg-brand-dark sm:flex-1">
                Submit now
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
