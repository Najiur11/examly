import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { nowMs } from "@/lib/time";
import { getExamForStudent, getReview, getRunnerData, type ReviewItem } from "@/lib/student-data";
import { Loading } from "@/components/ui";
import { LocalTime } from "@/components/client-bits";
import { Logo } from "@/components/logo";
import { Icon } from "@/components/icons";
import { ExamRunner } from "@/components/exam/exam-runner";
import { StartButton } from "@/components/exam/start-panel";

export default function ExamPage({ params }: PageProps<"/exam/[id]">) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-3xl p-6">
          <Loading label="Loading exam…" />
        </div>
      }
    >
      <ExamScreen params={params} />
    </Suspense>
  );
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Logo href="/student" />
          <Link href="/student" className="text-sm font-semibold text-muted hover:text-ink">
            ← Dashboard
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-12">{children}</main>
    </div>
  );
}

async function ExamScreen({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireRole("student");
  const { id } = await params;
  const data = await getExamForStudent(id, user.id);
  if (!data) notFound();
  const { exam, attempt } = data;
  const now = nowMs();
  const opens = new Date(exam.starts_at).getTime();
  const closes = new Date(exam.ends_at).getTime();

  // In progress (or time ran out but not yet submitted): show the exam itself
  if (attempt && !attempt.submittedAt) {
    const { questions, saved } = await getRunnerData(exam.id, attempt.id, exam.shuffle);
    return (
      <ExamRunner
        attemptId={attempt.id}
        title={exam.title}
        className={exam.className}
        deadlineIso={attempt.deadline}
        serverNow={now}
        negativeMark={exam.negative_mark}
        questions={questions}
        saved={saved}
      />
    );
  }

  // Submitted
  if (attempt?.submittedAt) {
    if (!exam.results_published || attempt.score === null) {
      return (
        <Frame>
          <div className="mx-auto flex max-w-xl animate-fade-up flex-col items-center gap-5 py-10 text-center">
            <span className="flex h-20 w-20 animate-pop items-center justify-center rounded-full bg-correct text-white">
              <Icon name="check" size={40} />
            </span>
            <h1 className="font-display text-3xl font-bold sm:text-4xl">Submitted!</h1>
            <p className="text-lg text-muted">
              Your answers for <span className="font-semibold text-ink">{exam.title}</span> are in. Your score will appear here as soon as your teacher publishes the results.
            </p>
            <Link href="/student" className="mt-2 inline-flex h-12 items-center rounded-xl bg-brand px-6 font-semibold text-white transition hover:bg-brand-dark">
              Back to dashboard
            </Link>
          </div>
        </Frame>
      );
    }
    const review = await getReview(attempt.id);
    return (
      <Frame>
        <Results title={exam.title} className={exam.className} score={attempt.score} max={attempt.maxScore ?? 0} review={review} />
      </Frame>
    );
  }

  // Not started yet
  const rules = [
    { icon: "clock" as const, text: `You’ll have ${exam.duration_minutes} minutes once you start. The timer keeps running even if you close the page.` },
    { icon: "save" as const, text: "Every answer saves the moment you pick it. If your internet drops, saves retry automatically." },
    { icon: "shield" as const, text: "Leaving this tab is recorded and shown to your teacher." },
    { icon: "check" as const, text: "When the timer reaches zero, your exam submits itself." },
  ];

  return (
    <Frame>
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[1.2fr_1fr]">
        <div className="flex animate-fade-up flex-col gap-5">
          <p className="text-sm font-semibold text-muted">{exam.className}</p>
          <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">{exam.title}</h1>
          <div className="flex flex-wrap gap-3 text-sm">
            <span className="rounded-full bg-mist px-3 py-1.5 font-semibold">{exam.duration_minutes} minutes</span>
            {exam.negative_mark > 0 ? (
              <span className="rounded-full bg-wrong/10 px-3 py-1.5 font-semibold text-wrong">−{exam.negative_mark} per wrong answer</span>
            ) : (
              <span className="rounded-full bg-correct/10 px-3 py-1.5 font-semibold text-correct">No negative marking</span>
            )}
          </div>

          {now < opens ? (
            <div className="mt-2 rounded-3xl border border-line bg-white p-6">
              <p className="text-sm font-semibold text-muted">This exam opens</p>
              <p className="mt-1 font-display text-2xl font-bold">
                <LocalTime iso={exam.starts_at} />
              </p>
              <p className="mt-2 text-sm text-muted">Come back then. Refresh this page to start.</p>
            </div>
          ) : now >= closes ? (
            <div className="mt-2 rounded-3xl border border-wrong/30 bg-wrong/5 p-6">
              <p className="font-display text-xl font-bold text-wrong">This exam has closed</p>
              <p className="mt-1 text-sm text-muted">
                It closed on <LocalTime iso={exam.ends_at} />.
              </p>
            </div>
          ) : (
            <div className="mt-2 flex flex-col gap-3">
              <StartButton examId={exam.id} />
              <p className="text-sm text-muted">
                Open until <LocalTime iso={exam.ends_at} />
              </p>
            </div>
          )}
        </div>

        <div className="animate-fade-up rounded-3xl bg-ink p-6 text-white [animation-delay:120ms] sm:p-8">
          <p className="font-display text-xl font-bold">Before you begin</p>
          <ul className="mt-5 flex flex-col gap-4">
            {rules.map((r) => (
              <li key={r.text} className="flex gap-3 text-sm leading-relaxed text-white/80">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-marker">
                  <Icon name={r.icon} size={16} />
                </span>
                {r.text}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Frame>
  );
}

function Results({
  title,
  className,
  score,
  max,
  review,
}: {
  title: string;
  className: string;
  score: number;
  max: number;
  review: ReviewItem[];
}) {
  const pct = max > 0 ? Math.max(0, Math.round((score / max) * 100)) : 0;
  const correct = review.filter((r) => r.selected && r.selected === r.correct).length;
  const wrong = review.filter((r) => r.selected && r.selected !== r.correct).length;
  const skipped = review.length - correct - wrong;
  const letters = "ABCDEF";
  const circumference = 2 * Math.PI * 52;

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-1 items-center gap-6 rounded-3xl bg-ink p-6 text-white sm:grid-cols-[auto_1fr] sm:p-8">
        <div className="relative mx-auto h-36 w-36">
          <svg viewBox="0 0 120 120" className="h-36 w-36 -rotate-90" role="img" aria-label={`Score ${pct} percent`}>
            <circle cx="60" cy="60" r="52" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="12" />
            <circle
              cx="60"
              cy="60"
              r="52"
              fill="none"
              stroke="#FFB224"
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - pct / 100)}
              className="transition-[stroke-dashoffset] duration-1000"
            />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center font-display text-3xl font-bold">{pct}%</span>
        </div>
        <div className="text-center sm:text-left">
          <p className="text-sm font-semibold text-white/60">{className}</p>
          <h1 className="mt-1 font-display text-3xl font-bold sm:text-4xl">{title}</h1>
          <p className="mt-2 text-lg text-white/80">
            You scored <span className="font-bold text-marker">{score}</span> out of {max}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2 sm:justify-start">
            <span className="rounded-full bg-correct px-3 py-1 text-sm font-semibold">{correct} correct</span>
            <span className="rounded-full bg-wrong px-3 py-1 text-sm font-semibold">{wrong} wrong</span>
            <span className="rounded-full bg-white/15 px-3 py-1 text-sm font-semibold">{skipped} skipped</span>
          </div>
        </div>
      </div>

      {review.length > 0 ? (
        <section className="flex flex-col gap-4">
          <h2 className="font-display text-2xl font-bold">Review your answers</h2>
          {review.map((r, i) => {
            const isRight = !!r.selected && r.selected === r.correct;
            return (
              <article key={r.questionId} className="rounded-3xl border border-line bg-white p-5 sm:p-6">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-medium leading-relaxed">
                    <span className="mr-2 font-bold text-muted">{i + 1}.</span>
                    {r.body}
                  </p>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                      isRight ? "bg-correct/10 text-correct" : r.selected ? "bg-wrong/10 text-wrong" : "bg-mist text-muted"
                    }`}
                  >
                    {isRight ? "Correct" : r.selected ? "Wrong" : "Skipped"}
                  </span>
                </div>
                <ul className="mt-4 flex flex-col gap-2">
                  {r.options.map((o, j) => {
                    const isCorrect = o.id === r.correct;
                    const picked = o.id === r.selected;
                    return (
                      <li
                        key={o.id}
                        className={`flex items-center gap-3 rounded-xl border-[1.5px] px-3 py-2.5 text-sm ${
                          isCorrect ? "border-correct bg-correct/5 font-semibold" : picked ? "border-wrong bg-wrong/5" : "border-line"
                        }`}
                      >
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                            isCorrect ? "bg-correct text-white" : picked ? "bg-wrong text-white" : "bg-mist text-muted"
                          }`}
                        >
                          {isCorrect ? <Icon name="check" size={14} /> : letters[j]}
                        </span>
                        <span className="min-w-0 flex-1 break-words">{o.body}</span>
                        {picked ? <span className="text-xs font-semibold text-muted">Your answer</span> : null}
                      </li>
                    );
                  })}
                </ul>
              </article>
            );
          })}
        </section>
      ) : null}
    </div>
  );
}
