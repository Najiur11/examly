"use client";
import { plural } from "@/lib/i18n";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { LogoMark } from "@/components/logo";
import { TextSizeControl } from "@/components/a11y";
import { WebcamProctor } from "@/components/exam/webcam";
import { useT } from "@/components/i18n";
import { QuestionImage } from "@/components/question-preview";
import {
  BlanksInput,
  ChoiceInput,
  CodeInput,
  CreativeInput,
  FeedbackPanel,
  FileInput,
  MatchInput,
  OrderInput,
  TextInput,
  isAnswered,
  type AnswerVal,
} from "@/components/exam/answer-inputs";
import { checkPracticeAnswer, logEvent, nextAdaptiveQuestion, saveAnswer, submitExam } from "@/app/student/actions";
import type { PaperSection, PracticeFeedback, RunnerQuestion, SavedAnswer } from "@/lib/student-data";
import { InstituteLogo } from "@/components/institute";
import { RichText } from "@/components/rich-text";

export type PaperHeader = {
  institute: string | null;
  logo: string | null;
  subject: string | null;
  minutes: number;
  totalMarks: number;
  instructions: string | null;
  instructionsHtml?: string | null;
};
import type { ExamMode } from "@/lib/results";

type SaveState = "saving" | "saved" | "error";
type Answers = Record<string, AnswerVal>;

const CHOICE = new Set(["mcq_single", "mcq_multi", "true_false"]);
const kindOf = (type: string): "single" | "multi" | "free" =>
  type === "mcq_multi" ? "multi" : type === "mcq_single" || type === "true_false" ? "single" : "free";

function format(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/* ---------- Answers not yet confirmed by the server, kept on this device ---------- */

const pendingKey = (attemptId: string) => `examly:pending:${attemptId}`;

function readPending(attemptId: string): Answers {
  try {
    const raw = localStorage.getItem(pendingKey(attemptId));
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? (parsed as Answers) : {};
  } catch {
    return {};
  }
}

function writePending(attemptId: string, update: (p: Answers) => void) {
  try {
    const p = readPending(attemptId);
    update(p);
    if (Object.keys(p).length) localStorage.setItem(pendingKey(attemptId), JSON.stringify(p));
    else localStorage.removeItem(pendingKey(attemptId));
  } catch {
    // storage blocked (private mode): saving still works while online
  }
}

/* ---------- Browser state as React stores ---------- */

function subscribeOnline(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

function subscribeFullscreen(cb: () => void) {
  document.addEventListener("fullscreenchange", cb);
  return () => document.removeEventListener("fullscreenchange", cb);
}

const same = (a: AnswerVal | undefined, b: AnswerVal | undefined) => JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});

export function ExamRunner({
  attemptId,
  examId,
  title,
  className,
  deadlineIso,
  serverNow,
  negativeMark,
  mode,
  totalPlanned,
  blockCopy = false,
  webcam = false,
  questions: initialQuestions,
  saved,
  feedback: initialFeedback,
  sections = [],
  paper: paperHeader,
}: {
  attemptId: string;
  examId: string;
  title: string;
  className: string;
  deadlineIso: string;
  serverNow: number;
  negativeMark: number;
  mode: ExamMode;
  totalPlanned: number; // adaptive: how many questions in all
  blockCopy?: boolean;
  webcam?: boolean;
  questions: RunnerQuestion[];
  saved: Record<string, SavedAnswer>;
  feedback: Record<string, PracticeFeedback>;
  sections?: PaperSection[];
  paper?: PaperHeader;
}) {
  const router = useRouter();
  const t = useT();
  const deadline = new Date(deadlineIso).getTime();
  const adaptive = mode === "adaptive";
  const practice = mode === "practice";
  // Standard exams show the whole paper at once, section by section, like a printed paper
  const paperMode = mode === "standard" && !!paperHeader;

  const [questions, setQuestions] = useState<RunnerQuestion[]>(initialQuestions);
  const typeById = useRef(new Map(initialQuestions.map((q) => [q.id, q.type as string])));
  const [index, setIndex] = useState(adaptive ? Math.max(0, initialQuestions.length - 1) : 0);
  const [answers, setAnswers] = useState<Answers>(() =>
    Object.fromEntries(Object.entries(saved).map(([k, v]) => [k, { ids: v.ids, resp: v.resp }]))
  );
  const [locked, setLocked] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(Object.entries(saved).map(([k, v]) => [k, !!v.locked]))
  );
  const [feedback, setFeedback] = useState<Record<string, PracticeFeedback>>(initialFeedback);
  const [checking, setChecking] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [finished, setFinished] = useState(false);
  const [copyNote, setCopyNote] = useState(false);
  const [otherDevice, setOtherDevice] = useState(false);
  const [saveState, setSaveState] = useState<Record<string, SaveState>>({});
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [remaining, setRemaining] = useState(deadline - serverNow);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [tabLeaves, setTabLeaves] = useState(0);
  const [fsExits, setFsExits] = useState(0);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [unsavedBlock, setUnsavedBlock] = useState(false);
  const [submitting, startSubmit] = useTransition();

  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const isFullscreen = useSyncExternalStore(subscribeFullscreen, () => !!document.fullscreenElement, () => false);
  const canFullscreen = useSyncExternalStore(
    subscribeFullscreen,
    () => !!document.fullscreenEnabled,
    () => false
  );

  const offset = useRef<number | null>(null);
  const submittedRef = useRef(false);
  const lastFailAt = useRef(0);
  const typingTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const wasFullscreen = useRef(false);
  const answersRef = useRef(answers);
  const saveStateRef = useRef(saveState);

  useEffect(() => {
    answersRef.current = answers;
    saveStateRef.current = saveState;
  }, [answers, saveState]);

  const timeLeft = useCallback(() => {
    if (offset.current === null) offset.current = serverNow - Date.now();
    return deadline - (Date.now() + offset.current);
  }, [deadline, serverNow]);

  // Sends one answer. Kept on this device until the server confirms it.
  const persist = useCallback(
    async (questionId: string, val: AnswerVal): Promise<boolean> => {
      setSaveState((s) => ({ ...s, [questionId]: "saving" }));
      let ok = false;
      try {
        const res = await saveAnswer(attemptId, questionId, val, kindOf(typeById.current.get(questionId) ?? "free"));
        ok = res.ok;
        if (res.otherDevice) setOtherDevice(true);
        if (res.locked) {
          // Already checked or passed (practice / adaptive): nothing more to send
          setLocked((l) => ({ ...l, [questionId]: true }));
          writePending(attemptId, (p) => delete p[questionId]);
        }
      } catch {
        ok = false;
      }
      // Only update if the answer didn't change while saving
      if (same(answersRef.current[questionId], val)) {
        setSaveState((s) => ({ ...s, [questionId]: ok ? "saved" : "error" }));
        if (ok) writePending(attemptId, (p) => delete p[questionId]);
      }
      return ok;
    },
    [attemptId]
  );

  // Sends everything still waiting. Returns how many could not be sent.
  const flush = useCallback(async () => {
    for (const t of typingTimers.current.values()) clearTimeout(t);
    typingTimers.current.clear();
    const pending = readPending(attemptId);
    let failed = 0;
    for (const [qid, val] of Object.entries(pending)) {
      if (!typeById.current.has(qid)) continue;
      if (!(await persist(qid, val))) failed++;
    }
    return failed;
  }, [attemptId, persist]);

  const doSubmit = useCallback(
    (force = false) => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      setConfirmOpen(false);
      setSubmitError(null);
      setUnsavedBlock(false);
      startSubmit(async () => {
        // Before the deadline, make sure every answer reached the server first
        if (timeLeft() > 0) {
          const failed = await flush();
          if (failed > 0 && !force) {
            submittedRef.current = false;
            setUnsavedBlock(true);
            setSubmitError(
              t("{n} answers haven’t reached the server yet. Check your internet and try again, or submit without them.", { n: failed })
            );
            return;
          }
        }
        const res = await submitExam(attemptId).catch(() => ({ ok: false, error: undefined }));
        if (!res.ok) {
          submittedRef.current = false;
          lastFailAt.current = Date.now();
          setSubmitError(res.error ?? t("Couldn’t submit. Check your connection and try again."));
          return;
        }
        writePending(attemptId, (p) => {
          for (const k of Object.keys(p)) delete p[k];
        });
        if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
        router.refresh();
      });
    },
    [attemptId, flush, router, timeLeft, t]
  );

  // Countdown, synced to the server clock. Submits automatically at zero.
  useEffect(() => {
    const tick = () => {
      const left = timeLeft();
      setRemaining(left);
      // At zero, submit; after a failed try, wait a few seconds before trying again
      if (left <= 0 && Date.now() - lastFailAt.current > 5000) doSubmit();
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [timeLeft, doSubmit]);

  // Answers left on this device from before (offline, closed tab): show and send them
  useEffect(() => {
    const pending = readPending(attemptId);
    const ids = Object.keys(pending).filter((qid) => typeById.current.has(qid));
    // Drop anything that isn't a question in this exam
    writePending(attemptId, (p) => {
      for (const k of Object.keys(p)) if (!typeById.current.has(k)) delete p[k];
    });
    if (ids.length === 0) return;
    const restored = { ...answersRef.current };
    for (const qid of ids) restored[qid] = pending[qid];
    answersRef.current = restored;
    queueMicrotask(() => {
      setAnswers(restored);
      for (const qid of ids) void persist(qid, pending[qid]);
    });
  }, [attemptId, persist]);

  // Retry failed saves every few seconds and when the connection comes back
  useEffect(() => {
    const retry = () => {
      for (const [qid, st] of Object.entries(saveStateRef.current)) {
        const val = answersRef.current[qid];
        if (st === "error" && val) void persist(qid, val);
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
        void logEvent(attemptId, "tab_hidden").catch(() => {});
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

  // Copy and paste turned off for this exam: block and record (at most once every 10 s per kind)
  useEffect(() => {
    if (!blockCopy) return;
    const last: Record<string, number> = {};
    const block = (kind: "copy_blocked" | "paste_blocked") => (e: Event) => {
      e.preventDefault();
      setCopyNote(true);
      if (!submittedRef.current && Date.now() - (last[kind] ?? 0) > 10_000) {
        last[kind] = Date.now();
        void logEvent(attemptId, kind).catch(() => {});
      }
    };
    const onCopy = block("copy_blocked");
    const onPaste = block("paste_blocked");
    const onMenu = (e: Event) => e.preventDefault();
    document.addEventListener("copy", onCopy);
    document.addEventListener("cut", onCopy);
    document.addEventListener("paste", onPaste);
    document.addEventListener("contextmenu", onMenu);
    return () => {
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("cut", onCopy);
      document.removeEventListener("paste", onPaste);
      document.removeEventListener("contextmenu", onMenu);
    };
  }, [blockCopy, attemptId]);

  const cameraOff = useCallback(() => {
    if (!submittedRef.current) void logEvent(attemptId, "camera_off").catch(() => {});
  }, [attemptId]);

  // Record leaving full screen
  useEffect(() => {
    const onChange = () => {
      const full = !!document.fullscreenElement;
      if (wasFullscreen.current && !full && !submittedRef.current) {
        setFsExits((n) => n + 1);
        void logEvent(attemptId, "fullscreen_exit").catch(() => {});
      }
      wasFullscreen.current = full;
    };
    wasFullscreen.current = !!document.fullscreenElement;
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [attemptId]);

  const enterFullscreen = () => {
    void document.documentElement.requestFullscreen?.().catch(() => {});
  };

  const total = adaptive ? Math.max(totalPlanned, questions.length) : questions.length;
  const q = questions[Math.min(index, Math.max(questions.length - 1, 0))];
  const answeredCount = questions.filter((x) => isAnswered(x, answers[x.id])).length;
  const unanswered = total - answeredCount;
  const flaggedCount = questions.filter((x) => flagged[x.id]).length;
  const timeUp = remaining <= 0;
  const urgent = remaining < 60_000;
  const warning = remaining < 5 * 60_000;
  const waiting = Object.values(saveState).filter((s) => s !== "saved").length;
  const letters = "ABCDEF";
  const multi = q?.type === "mcq_multi";
  const isLocked = !!(q && locked[q.id]);

  const setAnswer = useCallback(
    (questionId: string, val: AnswerVal, opts?: { typing?: boolean }) => {
      if (submittedRef.current || timeLeft() <= 0) return;
      setAnswers((a) => ({ ...a, [questionId]: val }));
      answersRef.current = { ...answersRef.current, [questionId]: val };
      writePending(attemptId, (p) => {
        p[questionId] = val;
      });
      // While typing, send after a short pause instead of on every key
      const t = typingTimers.current.get(questionId);
      if (t) clearTimeout(t);
      if (opts?.typing) {
        setSaveState((s) => ({ ...s, [questionId]: "saving" }));
        typingTimers.current.set(
          questionId,
          setTimeout(() => {
            typingTimers.current.delete(questionId);
            void persist(questionId, answersRef.current[questionId] ?? val);
          }, 800)
        );
      } else {
        void persist(questionId, val);
      }
    },
    [attemptId, persist, timeLeft]
  );

  const onChange = useCallback(
    (val: AnswerVal, opts?: { typing?: boolean }) => {
      if (!q || locked[q.id]) return;
      setAnswer(q.id, val, opts);
    },
    [q, locked, setAnswer]
  );

  const choose = useCallback(
    (optionId: string) => {
      if (!q || locked[q.id] || !CHOICE.has(q.type)) return;
      const current = answersRef.current[q.id]?.ids ?? [];
      if (q.type === "mcq_multi") {
        setAnswer(q.id, { ids: current.includes(optionId) ? current.filter((x) => x !== optionId) : [...current, optionId] });
      } else if (current[0] !== optionId) {
        setAnswer(q.id, { ids: [optionId] });
      }
    },
    [q, locked, setAnswer]
  );

  // Practice: lock this answer and show the right answer
  const check = async () => {
    if (!q || checking) return;
    setChecking(true);
    try {
      await flush();
      const fb = await checkPracticeAnswer(attemptId, q.id);
      if (fb) {
        setFeedback((f) => ({ ...f, [q.id]: fb }));
        setLocked((l) => ({ ...l, [q.id]: true }));
      }
    } finally {
      setChecking(false);
    }
  };

  // Adaptive: lock this answer and fetch the next question
  const advance = async () => {
    if (advancing || finished) return;
    setAdvancing(true);
    try {
      await flush();
      const res = await nextAdaptiveQuestion(attemptId, examId);
      if (!res.ok) {
        setSubmitError("Couldn’t load the next question. Check your connection and try again.");
        return;
      }
      setSubmitError(null);
      if (q) setLocked((l) => ({ ...l, [q.id]: true }));
      if (res.question) {
        const nq = res.question;
        typeById.current.set(nq.id, nq.type);
        setQuestions((qs) => [...qs, nq]);
        setIndex(questions.length);
      } else {
        setFinished(true);
        setConfirmOpen(true);
      }
    } finally {
      setAdvancing(false);
    }
  };

  const go = (i: number) => {
    if (adaptive) return;
    const n = Math.min(Math.max(i, 0), questions.length - 1);
    setIndex(n);
    if (paperMode) document.getElementById(`q-${questions[n]?.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // Keyboard: ←/→ move between questions; 1–6 or A–F pick an option
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (paperMode || confirmOpen || e.ctrlKey || e.metaKey || e.altKey) return;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable) return;
      if (!adaptive && e.key === "ArrowRight") setIndex((i) => Math.min(i + 1, questions.length - 1));
      else if (!adaptive && e.key === "ArrowLeft") setIndex((i) => Math.max(i - 1, 0));
      else if (q && CHOICE.has(q.type)) {
        const k = e.key.toLowerCase();
        const n = /^[1-6]$/.test(k) ? Number(k) - 1 : "abcdef".indexOf(k);
        if (n >= 0 && n < q.options.length) {
          e.preventDefault();
          choose(q.options[n].id);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmOpen, questions.length, q, choose, adaptive, paperMode]);

  if (questions.length === 0 || !q) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 text-center">
        <p className="text-muted">{t("This exam has no questions yet. Please check back with your teacher.")}</p>
      </div>
    );
  }

  const status = saveState[q.id];
  const mine = answers[q.id];
  const answeredNow = isAnswered(q, mine);
  const fb = feedback[q.id];

  return (
    <div className="flex min-h-dvh flex-1 flex-col">
      {/* Top bar */}
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-7xl items-center gap-3 px-4 py-3 sm:px-6">
          <LogoMark size={32} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-display font-bold">{title}</p>
            <p className="truncate text-xs text-muted">{className}</p>
          </div>
          <div className="hidden md:block">
            <TextSizeControl />
          </div>
          <div
            role="timer"
            aria-live="off"
            aria-label={t("Time left {x}", { x: format(remaining) })}
            className={`flex items-center gap-2 rounded-full px-3.5 py-2 font-display text-base font-bold tabular-nums sm:text-lg ${
              urgent ? "animate-pulse bg-wrong text-white" : warning ? "bg-marker text-night" : "bg-night text-white"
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
            {t("Submit")}
          </button>
        </div>
        <div className="h-1 bg-mist">
          <div className="h-1 bg-brand transition-all duration-500" style={{ width: `${(answeredCount / total) * 100}%` }} />
        </div>
      </header>

      {webcam && !submitting && !timeUp ? <WebcamProctor attemptId={attemptId} onCameraOff={cameraOff} /> : null}

      {otherDevice ? (
        <div role="alert" className="border-b border-wrong/30 bg-wrong/10 px-4 py-2.5 text-center text-sm font-semibold text-wrong">
          {t("This exam is open on another device, so answers from here aren’t saved. Ask your teacher to unlock it.")}</div>
      ) : null}

      {blockCopy && copyNote ? (
        <div role="status" className="border-b border-marker/40 bg-marker/15 px-4 py-2 text-center text-sm font-medium text-night dark:text-marker">
          {t("Copy and paste are turned off for this exam. Your teacher can see attempts.")}</div>
      ) : null}

      {!online ? (
        <div role="status" className="border-b border-wrong/30 bg-wrong/10 px-4 py-2.5 text-center text-sm font-medium text-wrong">
          {t("You’re offline. Keep going: your answers are kept on this device and will be sent when the connection is back.")}
        </div>
      ) : null}

      {tabLeaves + fsExits > 0 ? (
        <div role="status" className="border-b border-marker/40 bg-marker/15 px-4 py-2.5 text-center text-sm font-medium text-[#7a4a00]">
          {tabLeaves > 0 ? t("You left the exam tab {n} times.", { n: tabLeaves }) + " " : ""}
          {fsExits > 0 ? t("You left full screen {n} times.", { n: fsExits }) + " " : ""}
          {t("Your teacher can see this.")}</div>
      ) : null}

      {canFullscreen && !isFullscreen && !timeUp && !submitting ? (
        <div className="flex flex-wrap items-center justify-center gap-3 border-b border-line bg-paper px-4 py-2.5 text-sm">
          <span className="font-medium">{t("This exam is meant to be taken in full screen.")}</span>
          <button
            type="button"
            onClick={enterFullscreen}
            className="h-9 rounded-lg bg-night px-3 text-sm font-semibold text-white transition hover:bg-night-soft"
          >
            {t("Enter full screen")}
          </button>
        </div>
      ) : null}

      {timeUp || submitting ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
          <span className="h-12 w-12 animate-spin rounded-full border-4 border-mist border-t-brand" />
          <p className="font-display text-2xl font-bold">{timeUp ? t("Time’s up. Submitting your answers…") : t("Submitting your answers…")}</p>
          {submitError && timeUp ? (
            <div className="flex flex-col items-center gap-3">
              <p role="alert" className="text-wrong">{submitError}</p>
              <button type="button" onClick={() => doSubmit(true)} className="h-11 rounded-xl bg-brand px-5 font-semibold text-white">
                {t("Try again")}</button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[1fr_300px] lg:py-10">
          {paperMode && paperHeader ? (
            <section aria-label={title} className={`flex min-w-0 flex-col gap-6 ${blockCopy ? "select-none" : ""}`}>
              {submitError ? (
                <div role="alert" className="flex flex-col gap-3 rounded-2xl border border-wrong/30 bg-wrong/5 p-4 text-sm sm:flex-row sm:items-center">
                  <p className="flex-1 font-medium text-wrong">{submitError}</p>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => doSubmit()} className="h-10 rounded-xl bg-brand px-4 font-semibold text-white">
                      {t("Try again")}</button>
                    {unsavedBlock ? (
                      <button type="button" onClick={() => doSubmit(true)} className="h-10 rounded-xl border-[1.5px] border-line bg-surface px-4 font-semibold">
                        {t("Submit anyway")}</button>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {/* Paper header */}
              <div className="rounded-3xl border border-line bg-surface p-5 text-center sm:p-8">
                {paperHeader.institute ? (
                  <div className="flex flex-col items-center gap-2">
                    <InstituteLogo name={paperHeader.institute} url={paperHeader.logo} size={56} />
                    <p className="font-display text-xl font-bold sm:text-2xl">{paperHeader.institute}</p>
                  </div>
                ) : null}
                <h1 className="mt-2 font-display text-2xl font-bold sm:text-3xl">{title}</h1>
                <p className="mt-1 text-muted">
                  {[paperHeader.subject, className].filter(Boolean).join(" · ")}
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-x-6 gap-y-1 border-t border-line pt-4 text-sm font-semibold">
                  <span>{t("Time: {n} minutes", { n: paperHeader.minutes })}</span>
                  <span>{t("Total marks: {n}", { n: paperHeader.totalMarks })}</span>
                  {negativeMark > 0 ? <span className="text-wrong">{t("−{n} for each wrong MCQ", { n: negativeMark })}</span> : null}
                </div>
                {paperHeader.instructionsHtml ? (
                  <div className="rich mt-3 text-start text-sm" dangerouslySetInnerHTML={{ __html: paperHeader.instructionsHtml }} />
                ) : paperHeader.instructions ? (
                  <p className="mt-3 text-sm whitespace-pre-wrap text-muted">{paperHeader.instructions}</p>
                ) : null}
              </div>

              {groupBySection(questions, sections).map((grp) => (
                <div key={grp.id} className="flex flex-col gap-4">
                  {grp.title ? (
                    <div className="border-b-2 border-ink/80 pb-2">
                      <h2 className="font-display text-xl font-bold">{grp.title}</h2>
                      <p className="text-sm text-muted">
                        {grp.instructions ? `${grp.instructions} · ` : ""}
                        {plural(t, grp.items.reduce((x, it) => x + it.q.marks, 0), "{n} mark", "{n} marks")}
                      </p>
                      {grp.html ? <div className="rich mt-3 rounded-2xl bg-surface p-4" dangerouslySetInnerHTML={{ __html: grp.html }} /> : null}
                    </div>
                  ) : null}
                  {grp.items.map(({ q: x, i }) => {
                    const val = answers[x.id];
                    const lockedX = !!locked[x.id];
                    const change = (v: AnswerVal, o?: { typing?: boolean }) => {
                      if (!lockedX) setAnswer(x.id, v, o);
                    };
                    const st = saveState[x.id];
                    return (
                      <article
                        key={x.id}
                        id={`q-${x.id}`}
                        onFocusCapture={() => setIndex(i)}
                        className={`scroll-mt-28 flex flex-col gap-4 rounded-3xl border bg-surface p-5 sm:p-7 ${i === index ? "border-brand/50" : "border-line"}`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            {x.type === "fill_blank" ? (
                              <p className="font-semibold">
                                {t("{n}.", { n: i + 1 })} {t("Fill in the blanks")}
                              </p>
                            ) : (
                              <div className="flex gap-2 text-lg leading-relaxed font-medium">
                                <span className="font-bold">{t("{n}.", { n: i + 1 })}</span>
                                <RichText html={x.bodyHtml} text={x.body} className="min-w-0 flex-1" />
                              </div>
                            )}
                            {x.type === "mcq_multi" ? <p className="mt-1 text-sm font-semibold text-brand">{t("Select all that apply. You need every correct option for the marks.")}</p> : null}
                          </div>
                          <span className="shrink-0 rounded-full bg-mist px-2.5 py-1 text-xs font-bold">{t(x.marks === 1 ? "{n} mark" : "{n} marks", { n: x.marks })}</span>
                        </div>
                        <QuestionImage path={x.imagePath} alt={t("Picture for this question")} />
                        {CHOICE.has(x.type) ? (
                          <ChoiceInput q={x} value={val} onChange={change} disabled={lockedX} />
                        ) : x.type === "short_answer" || x.type === "essay" ? (
                          <TextInput q={x} value={val} onChange={change} disabled={lockedX} />
                        ) : x.type === "fill_blank" ? (
                          <BlanksInput q={x} value={val} onChange={change} disabled={lockedX} />
                        ) : x.type === "matching" ? (
                          <MatchInput q={x} value={val} onChange={change} disabled={lockedX} />
                        ) : x.type === "ordering" ? (
                          <OrderInput q={x} value={val} onChange={change} disabled={lockedX} />
                        ) : x.type === "coding" ? (
                          <CodeInput q={x} value={val} onChange={change} disabled={lockedX} />
                        ) : x.type === "creative" ? (
                          <CreativeInput q={x} value={val} onChange={change} disabled={lockedX} />
                        ) : (
                          <FileInput q={x} value={val} onChange={change} disabled={lockedX} attemptId={attemptId} online={online} />
                        )}
                        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <button
                            type="button"
                            onClick={() => setFlagged((f) => ({ ...f, [x.id]: !f[x.id] }))}
                            aria-pressed={!!flagged[x.id]}
                            className={`h-9 rounded-lg px-3 font-semibold transition ${flagged[x.id] ? "bg-marker text-night" : "text-muted hover:bg-mist"}`}
                          >
                            {flagged[x.id] ? t("Marked for review") : t("Mark for review")}
                          </button>
                          <span aria-live="polite" className={`font-semibold ${st === "error" ? "text-wrong" : st === "saving" ? "text-muted" : "text-correct"} ${st ? "" : "invisible"}`}>
                            {st === "error" ? (online ? t("Not saved yet, retrying…") : t("Kept on this device")) : st === "saving" ? t("Saving…") : t("Saved")}
                          </span>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ))}
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                className="h-14 rounded-2xl bg-brand text-lg font-semibold text-white transition hover:bg-brand-dark"
              >
                {t("Submit exam")}
              </button>
            </section>
          ) : (
          <section aria-labelledby="question-text" className="flex flex-col gap-6">
            {submitError ? (
              <div role="alert" className="flex flex-col gap-3 rounded-2xl border border-wrong/30 bg-wrong/5 p-4 text-sm sm:flex-row sm:items-center">
                <p className="flex-1 font-medium text-wrong">{submitError}</p>
                <div className="flex gap-2">
                  <button type="button" onClick={() => doSubmit()} className="h-10 rounded-xl bg-brand px-4 font-semibold text-white">
                    {t("Try again")}</button>
                  {unsavedBlock ? (
                    <button
                      type="button"
                      onClick={() => doSubmit(true)}
                      className="h-10 rounded-xl border-[1.5px] border-line bg-surface px-4 font-semibold"
                    >
                      {t("Submit anyway")}</button>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-semibold text-muted">
                {t("Question {i} of {n}", { i: index + 1, n: total })} · {t(q.marks === 1 ? "{n} mark" : "{n} marks", { n: q.marks })}
                {negativeMark > 0 ? ` · −${negativeMark} if wrong` : ""}
              </p>
              <span
                aria-live="polite"
                className={`flex items-center gap-1.5 text-sm font-semibold ${
                  status === "error" ? "text-wrong" : status === "saving" ? "text-muted" : "text-correct"
                } ${status ? "opacity-100" : "opacity-0"}`}
              >
                {status === "error" ? (
                  online ? t("Not saved yet, retrying…") : t("Kept on this device")
                ) : status === "saving" ? (
                  t("Saving…")
                ) : (
                  <>
                    <Icon name="check" size={16} />
                    {t("Saved")}
                  </>
                )}
              </span>
            </div>

            <div
              key={q.id}
              className={`animate-fade-up flex flex-col gap-6 rounded-3xl border border-line bg-surface p-5 sm:p-8 ${blockCopy ? "select-none" : ""}`}
            >
              <div>
                {q.type === "true_false" ? (
                  <p className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">{t("True or false?")}</p>
                ) : null}
                {q.type === "fill_blank" ? (
                  <p id="question-text" className="text-sm font-semibold text-muted">
                    {t("Fill in the blanks")}
                  </p>
                ) : (
                  <h1 id="question-text" className="text-lg leading-relaxed font-medium sm:text-xl">
                    <RichText html={q.bodyHtml} text={q.body} />
                  </h1>
                )}
                {multi ? (
                  <p id="question-hint" className="mt-2 text-sm font-semibold text-brand">
                    {t("Select all that apply. You need every correct option for the marks.")}
                  </p>
                ) : null}
              </div>
              <QuestionImage path={q.imagePath} alt={t("Picture for this question")} />
              {CHOICE.has(q.type) ? (
                <ChoiceInput q={q} value={mine} onChange={onChange} disabled={isLocked} />
              ) : q.type === "short_answer" || q.type === "essay" ? (
                <TextInput q={q} value={mine} onChange={onChange} disabled={isLocked} />
              ) : q.type === "fill_blank" ? (
                <BlanksInput q={q} value={mine} onChange={onChange} disabled={isLocked} />
              ) : q.type === "matching" ? (
                <MatchInput q={q} value={mine} onChange={onChange} disabled={isLocked} />
              ) : q.type === "ordering" ? (
                <OrderInput q={q} value={mine} onChange={onChange} disabled={isLocked} />
              ) : q.type === "coding" ? (
                <CodeInput q={q} value={mine} onChange={onChange} disabled={isLocked} />
              ) : q.type === "creative" ? (
                <CreativeInput q={q} value={mine} onChange={onChange} disabled={isLocked} />
              ) : (
                <FileInput q={q} value={mine} onChange={onChange} disabled={isLocked} attemptId={attemptId} online={online} />
              )}

              {fb ? <FeedbackPanel q={q} fb={fb} /> : null}

              <div className="flex flex-wrap items-center gap-2">
                {practice && !fb ? (
                  <button
                    type="button"
                    onClick={() => void check()}
                    disabled={!answeredNow || checking}
                    className="h-11 rounded-xl bg-night px-5 text-sm font-semibold text-white transition hover:bg-night-soft disabled:opacity-40"
                  >
                    {checking ? "…" : t("Check answer")}
                  </button>
                ) : null}
                {answeredNow && !isLocked && q.type !== "ordering" && q.type !== "file_upload" ? (
                  <button
                    type="button"
                    onClick={() => setAnswer(q.id, {})}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-muted transition hover:bg-mist hover:text-ink"
                  >
                    {t("Clear answer")}
                  </button>
                ) : null}
                {isLocked && !fb ? <span className="text-sm text-muted">{t("This answer is locked.")}</span> : null}
              </div>
            </div>

            {adaptive ? (
              <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-muted">
                  {t("Adaptive exam: answer, then go on. You can’t come back to earlier questions.")}</p>
                <button
                  type="button"
                  onClick={() => void advance()}
                  disabled={advancing || finished}
                  className="h-12 rounded-xl bg-brand px-6 font-semibold text-white transition hover:bg-brand-dark disabled:opacity-50"
                >
                  {advancing ? t("Loading…") : questions.length >= total ? t("Finish") : answeredNow ? t("Next question →") : t("Skip and go on →")}
                </button>
              </div>
            ) : (
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-3">
                <button
                  type="button"
                  onClick={() => go(index - 1)}
                  disabled={index === 0}
                  className="h-12 justify-self-start rounded-xl border-[1.5px] border-line bg-surface px-4 font-semibold transition hover:border-ink disabled:opacity-40 sm:px-5"
                >
                  ←<span className="hidden sm:inline"> {t("Previous")}</span>
                  <span className="sr-only sm:hidden">{t("Previous")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFlagged((f) => ({ ...f, [q.id]: !f[q.id] }))}
                  aria-pressed={!!flagged[q.id]}
                  className={`h-12 rounded-xl px-3 text-sm font-semibold transition sm:px-4 sm:text-base ${
                    flagged[q.id] ? "bg-marker text-night" : "text-muted hover:bg-mist"
                  }`}
                >
                  {flagged[q.id] ? t("Marked for review") : t("Mark for review")}
                </button>
                {index < total - 1 ? (
                  <button
                    type="button"
                    onClick={() => go(index + 1)}
                    className="h-12 justify-self-end rounded-xl bg-brand px-5 font-semibold text-white transition hover:bg-brand-dark sm:px-6"
                  >
                    {t("Next →")}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmOpen(true)}
                    className="h-12 justify-self-end rounded-xl bg-correct px-5 font-semibold text-white transition hover:opacity-90 sm:px-6"
                  >
                    {t("Finish")}
                  </button>
                )}
              </div>
            )}
            <p className="hidden text-xs text-muted sm:block">
              {adaptive ? "" : t("Keyboard: ← → to move between questions")}
              {CHOICE.has(q.type) ? (adaptive ? "" : " · ") + t("1–{n} or A–{l} to pick an option", { n: q.options.length, l: letters[q.options.length - 1] }) : ""}
            </p>
          </section>

          )}

          {/* Question palette */}
          <aside aria-label={t("All questions")} className="lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-3xl border border-line bg-surface p-5">
              <div className="mb-4 flex items-center justify-between">
                <p className="font-display font-bold">{t("Questions")}</p>
                <p className="text-sm text-muted">
                  {t("{a}/{b} answered", { a: answeredCount, b: total })}
                </p>
              </div>
              <ol className="grid grid-cols-6 gap-2 sm:grid-cols-10 lg:grid-cols-5">
                {questions.map((x, i) => {
                  const answered = isAnswered(x, answers[x.id]);
                  const current = i === index;
                  return (
                    <li key={x.id}>
                      <button
                        type="button"
                        onClick={() => go(i)}
                        disabled={adaptive}
                        aria-current={current ? "step" : undefined}
                        aria-label={`${t("Question {n}", { n: i + 1 })}${answered ? t(", answered") : ""}${flagged[x.id] ? t(", marked for review") : ""}`}
                        className={`relative flex aspect-square w-full items-center justify-center rounded-xl text-sm font-bold transition ${
                          current ? "ring-2 ring-ink ring-offset-2" : ""
                        } ${answered ? "bg-brand text-white" : "bg-mist text-muted hover:bg-line"}`}
                      >
                        {i + 1}
                        {flagged[x.id] ? <span className="absolute -top-1 -end-1 h-3 w-3 rounded-full border-2 border-surface bg-marker" /> : null}
                      </button>
                    </li>
                  );
                })}
              </ol>
              <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted">
                <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-brand" />{t("Answered")}</span>
                <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-mist" />{t("Not answered")}</span>
                <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-marker" />{t("For review")}</span>
              </div>
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                className="mt-5 h-12 w-full rounded-xl bg-brand font-semibold text-white transition hover:bg-brand-dark"
              >
                {t("Submit exam")}
              </button>
            </div>
            <div className="mt-4 flex items-center justify-between gap-3 px-1 md:hidden">
              <span className="text-xs font-semibold text-muted">{t("Text size")}</span>
              <TextSizeControl />
            </div>
            <p className="mt-4 px-1 text-xs leading-relaxed text-muted">
              {t("Answers save automatically, even offline. The exam submits itself when the timer reaches zero.")}
            </p>
          </aside>
        </div>
      )}

      {/* Confirm dialog */}
      {confirmOpen ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-night/50 p-4 backdrop-blur-sm sm:items-center">
          <div role="dialog" aria-modal="true" aria-labelledby="confirm-title" className="w-full max-w-md animate-pop rounded-3xl bg-surface p-7">
            <h2 id="confirm-title" className="font-display text-2xl font-bold">{t("Submit your exam?")}</h2>
            <ul className="mt-4 flex flex-col gap-2 text-sm">
              <li className="flex justify-between rounded-xl bg-paper px-4 py-3">
                <span>{t("Answered")}</span>
                <span className="font-bold">{t("{a} of {b}", { a: answeredCount, b: total })}</span>
              </li>
              {unanswered > 0 ? (
                <li className="flex justify-between rounded-xl bg-wrong/10 px-4 py-3 text-wrong">
                  <span>{t("Not answered")}</span>
                  <span className="font-bold">{unanswered}</span>
                </li>
              ) : null}
              {flaggedCount > 0 ? (
                <li className="flex justify-between rounded-xl bg-marker/20 px-4 py-3 text-[#7a4a00]">
                  <span>{t("Marked for review")}</span>
                  <span className="font-bold">{flaggedCount}</span>
                </li>
              ) : null}
              {waiting > 0 ? (
                <li className="flex justify-between rounded-xl bg-wrong/10 px-4 py-3 text-wrong">
                  <span>{t("Still being saved")}</span>
                  <span className="font-bold">{waiting}</span>
                </li>
              ) : null}
            </ul>
            <p className="mt-4 text-sm text-muted">{t("You can’t change your answers after submitting.")}</p>
            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row">
              <button
                type="button"
                autoFocus
                onClick={() => setConfirmOpen(false)}
                className="h-12 w-full rounded-xl border-[1.5px] border-line font-semibold transition hover:border-ink sm:flex-1"
              >
                {t("Keep working")}
              </button>
              <button type="button" onClick={() => doSubmit()} className="h-12 w-full rounded-xl bg-brand font-semibold text-white transition hover:bg-brand-dark sm:flex-1">
                {t("Submit now")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// Questions grouped by section, numbered straight through; questions with no section come last
function groupBySection(questions: RunnerQuestion[], sections: PaperSection[]) {
  const groups = sections.map((x) => ({ id: x.id, title: x.title as string | null, instructions: x.instructions, html: x.html ?? null, items: [] as { q: RunnerQuestion; i: number }[] }));
  const rest = { id: "rest", title: null as string | null, instructions: null as string | null, html: null as string | null, items: [] as { q: RunnerQuestion; i: number }[] };
  const byId = new Map(groups.map((g) => [g.id, g]));
  questions.forEach((q, i) => (byId.get(q.sectionId ?? "") ?? rest).items.push({ q, i }));
  return [...groups, rest].filter((g) => g.items.length > 0);
}
