import { plural } from "@/lib/i18n";
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { nowMs } from "@/lib/time";
import { InstituteLogo } from "@/components/institute";
import { examAllDone, finalizeMine, getExamForStudent, getLeaderboard, getMyRequests, getReview, getRunnerData, resumeAttempt } from "@/lib/student-data";
import { examModeLabel, resultsVisible, type ReviewItem } from "@/lib/results";
import { ReviewRequestForm } from "@/components/exam/review-request";
import { CertificateButton } from "@/components/exam/certificate-button";
import { getT } from "@/lib/i18n-server";
import type { T } from "@/lib/i18n";
import { ReviewList, outcomeCounts } from "@/components/exam/review-list";
import { TextSizeControl } from "@/components/a11y";
import { Loading } from "@/components/ui";
import { LocalTime } from "@/components/client-bits";
import { Logo } from "@/components/logo";
import { Icon } from "@/components/icons";
import { ExamRunner } from "@/components/exam/exam-runner";
import { StartButton } from "@/components/exam/start-panel";

export default async function ExamPage({ params }: PageProps<"/exam/[id]">) {
  const t = await getT();
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-3xl p-6">
          <Loading label={t("Loading exam…")} />
        </div>
      }
    >
        <ExamScreen params={params} />
    </Suspense>
  );
}


async function Frame({ children }: { children: ReactNode }) {
  const t = await getT();
  return (
    <div className="flex min-h-dvh flex-1 flex-col">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Logo href="/student" />
          <div className="flex items-center gap-3">
            <TextSizeControl />
            <Link href="/student" className="text-sm font-semibold text-muted hover:text-ink">
              {t("← Dashboard")}</Link>
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        {children}
      </main>
    </div>
  );
}

async function ExamScreen({ params }: { params: Promise<{ id: string }> }) {
  const t = await getT();
  const user = await requireRole("student");
  const { id } = await params;
  let data = await getExamForStudent(id, user.id);
  if (!data) notFound();
  const now = nowMs();
  // Time ran out while the page was closed: submit and grade it now
  if (data.attempt && !data.attempt.submittedAt && now >= new Date(data.attempt.deadline).getTime()) {
    await finalizeMine();
    data = (await getExamForStudent(id, user.id)) ?? data;
  }
  const { exam, attempt } = data;
  const visible =
    resultsVisible(exam, now) ||
    (!!attempt?.submittedAt && (exam.results_published || !!exam.results_publish_at) && resultsVisible(exam, now, 0, await examAllDone(exam.id)));
  const opens = new Date(exam.starts_at).getTime();
  const closes = new Date(exam.closesAt).getTime();

  // In progress (or time ran out but not yet submitted): show the exam itself
  if (attempt && !attempt.submittedAt) {
    const { blocked } = await resumeAttempt(exam.id);
    if (blocked) {
      return (
        <Frame>
          <div className="mx-auto flex max-w-lg flex-col items-center gap-4 py-16 text-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-wrong/10 text-wrong">
              <Icon name="shield" size={30} />
            </span>
            <h1 className="font-display text-3xl font-bold">{t("Open on another device")}</h1>
            <p className="text-muted">
              <span className="font-semibold text-ink">{exam.title}</span> {t("can only be answered on the device you started it on. If you need to switch, ask your teacher to unlock it, then reload this page.")}</p>
          </div>
        </Frame>
      );
    }
    const { questions, saved, feedback, sections } = await getRunnerData(exam.id, attempt, { shuffle: exam.shuffle, mode: exam.mode });
    return (
      <ExamRunner
        attemptId={attempt.id}
        examId={exam.id}
        title={exam.title}
        className={exam.className}
        deadlineIso={attempt.deadline}
        serverNow={now}
        negativeMark={exam.negative_mark}
        mode={exam.mode}
        totalPlanned={exam.question_count ?? questions.length}
        blockCopy={exam.block_copy}
        webcam={exam.webcam}
        questions={questions}
        saved={saved}
        feedback={feedback}
        sections={sections}
        paper={{
          institute: exam.instituteName,
          logo: exam.instituteLogo,
          subject: exam.subject,
          minutes: exam.duration_minutes + exam.extraMinutes,
          totalMarks: questions.reduce((x, q) => x + q.marks, 0),
          instructions: exam.instructions,
          instructionsHtml: exam.instructionsHtml,
        }}
      />
    );
  }

  // Submitted
  if (attempt?.submittedAt) {
    if (!visible || attempt.score === null) {
      return (
        <Frame>
          <div className="mx-auto flex max-w-xl animate-fade-up flex-col items-center gap-5 py-10 text-center">
            <span className="flex h-20 w-20 animate-pop items-center justify-center rounded-full bg-correct text-white">
              <Icon name="check" size={40} />
            </span>
            <h1 className="font-display text-3xl font-bold sm:text-4xl">{t("Submitted!")}</h1>
            <p className="text-lg text-muted">
              {t("Your answers for")}{" "}<span className="font-semibold text-ink">{exam.title}</span> {t("are in.")}{" "}
              {exam.results_publish_at ? (
                <>
                  {t("Results will be published on")}{" "}<span className="font-semibold text-ink"><LocalTime iso={exam.results_publish_at} /></span>.
                </>
              ) : (
                t("Your score will appear here as soon as your teacher publishes the results.")
              )}
            </p>
            <Link href="/student" className="mt-2 inline-flex h-12 items-center rounded-xl bg-brand px-6 font-semibold text-white transition hover:bg-brand-dark">
              {t("Back to dashboard")}</Link>
          </div>
        </Frame>
      );
    }
    const [review, requests, board] = await Promise.all([
      getReview(attempt.id),
      getMyRequests(attempt.id),
      exam.show_leaderboard ? getLeaderboard(exam.id) : Promise.resolve([]),
    ]);
    const pct = attempt.maxScore ? (Math.max(0, attempt.score) / attempt.maxScore) * 100 : 0;
    const certificate = exam.certificate_min_percent !== null && attempt.pending === 0 && pct >= exam.certificate_min_percent;
    return (
      <Frame>
        <Results
          attemptId={attempt.id}
          title={exam.title}
          className={exam.className}
          score={attempt.score}
          max={attempt.maxScore ?? 0}
          pending={attempt.pending}
          review={review.items}
          fileLinks={review.fileLinks}
          requests={requests}
          comment={attempt.comment}
          board={board}
          certificate={certificate}
          t={t}
        />
      </Frame>
    );
  }

  // Not started yet
  const modeRule =
    exam.mode === "practice"
      ? { icon: "spark" as const, text: t("Practice exam: after each answer, press “Check answer” to see if you’re right and why. Checked answers can’t be changed.") }
      : exam.mode === "adaptive"
        ? { icon: "spark" as const, text: t("Adaptive exam: one question at a time. Questions get harder or easier depending on your answers. You can’t go back.") }
        : null;
  const optionRules = [
    exam.lock_device ? { icon: "shield" as const, text: t("One device only: once you start, you can only answer on this device.") } : null,
    exam.block_copy ? { icon: "shield" as const, text: t("Copy and paste are turned off. Attempts are recorded.") } : null,
    exam.webcam
      ? { icon: "shield" as const, text: t("Your browser will ask to use the camera. A small photo is taken about once a minute and only your teacher can see it.") }
      : null,
  ].filter((r): r is { icon: "shield"; text: string } => r !== null);
  const rules = [
    ...(modeRule ? [modeRule] : []),
    ...optionRules,
    {
      icon: "clock" as const,
      text: t("You’ll have {n} minutes once you start.", { n: exam.duration_minutes + exam.extraMinutes }) + (exam.extraMinutes ? " " + t("(including {n} extra from your teacher)", { n: exam.extraMinutes }) : "") + " " + t("The timer keeps running even if you close the page."),
    },
    { icon: "save" as const, text: t("Every answer saves the moment you pick it. If your internet drops, answers are kept on this device and sent when you’re back online.") },
    { icon: "shield" as const, text: t("The exam opens in full screen. Leaving full screen or this tab is recorded and shown to your teacher.") },
    { icon: "check" as const, text: t("When the timer reaches zero, your exam submits itself.") },
  ];

  return (
    <Frame>
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[1.2fr_1fr]">
        <div className="flex animate-fade-up flex-col gap-5">
          {exam.instituteName ? (
            <div className="flex items-center gap-3">
              <InstituteLogo name={exam.instituteName} url={exam.instituteLogo} size={44} />
              <p className="font-display text-lg font-bold">{exam.instituteName}</p>
            </div>
          ) : null}
          <p className="text-sm font-semibold text-muted">{exam.className}</p>
          <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">{exam.title}</h1>
          <div className="flex flex-wrap gap-3 text-sm">
            <span className="rounded-full bg-mist px-3 py-1.5 font-semibold">{t("{n} minutes", { n: exam.duration_minutes + exam.extraMinutes })}</span>
            {exam.mode !== "standard" ? (
              <span className="rounded-full bg-brand/10 px-3 py-1.5 font-semibold text-brand">{t(examModeLabel[exam.mode])}</span>
            ) : null}
            {exam.question_count ? (
              <span className="rounded-full bg-mist px-3 py-1.5 font-semibold">{plural(t, exam.question_count, "{n} question", "{n} questions")}</span>
            ) : null}
            {exam.negative_mark > 0 ? (
              <span className="rounded-full bg-wrong/10 px-3 py-1.5 font-semibold text-wrong">−{exam.negative_mark} {t("per wrong answer")}</span>
            ) : (
              <span className="rounded-full bg-correct/10 px-3 py-1.5 font-semibold text-correct">{t("No negative marking")}</span>
            )}
          </div>

          {now < opens ? (
            <div className="mt-2 rounded-3xl border border-line bg-surface p-6">
              <p className="text-sm font-semibold text-muted">{t("This exam opens")}</p>
              <p className="mt-1 font-display text-2xl font-bold">
                <LocalTime iso={exam.starts_at} />
              </p>
              <p className="mt-2 text-sm text-muted">{t("Come back then. Refresh this page to start.")}</p>
            </div>
          ) : now >= closes ? (
            <div className="mt-2 rounded-3xl border border-wrong/30 bg-wrong/5 p-6">
              <p className="font-display text-xl font-bold text-wrong">{t("This exam has closed")}</p>
              <p className="mt-1 text-sm text-muted">
                {t("It closed on")}{" "}<LocalTime iso={exam.closesAt} />.
              </p>
            </div>
          ) : (
            <div className="mt-2 flex flex-col gap-3">
              <StartButton examId={exam.id} />
              <p className="text-sm text-muted">
                {t("Open until")}{" "}<LocalTime iso={exam.closesAt} />
              </p>
            </div>
          )}
        </div>

        <div className="animate-fade-up rounded-3xl bg-night p-6 text-white [animation-delay:120ms] sm:p-8">
          <p className="font-display text-xl font-bold">{t("Before you begin")}</p>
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

async function Results({
  attemptId,
  title,
  className,
  score,
  max,
  pending,
  review,
  fileLinks,
  requests,
  comment,
  board,
  certificate,
  t,
}: {
  attemptId: string;
  title: string;
  className: string;
  score: number;
  max: number;
  pending: number;
  review: ReviewItem[];
  fileLinks: Record<string, string>;
  requests: { id: string; questionId: string | null; message: string; status: "open" | "accepted" | "rejected"; reply: string | null }[];
  comment: string | null;
  board: { rank: number; name: string; score: number; max: number; isMe: boolean }[];
  certificate: boolean;
  t: T;
}) {
  const pct = max > 0 ? Math.max(0, Math.round((score / max) * 100)) : 0;
  const { correct, wrong, partial, skipped } = outcomeCounts(review);
  const circumference = 2 * Math.PI * 52;

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-1 items-center gap-6 rounded-3xl bg-night p-6 text-white sm:grid-cols-[auto_1fr] sm:p-8">
        <div className="relative mx-auto h-36 w-36">
          <svg viewBox="0 0 120 120" className="h-36 w-36 -rotate-90" role="img" aria-label={t("Score {n} percent", { n: pct })}>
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
        <div className="text-center sm:text-start">
          <p className="text-sm font-semibold text-white/60">{className}</p>
          <h1 className="mt-1 font-display text-3xl font-bold sm:text-4xl">{title}</h1>
          <p className="mt-2 text-lg text-white/80">
            {t("You scored")} <span className="font-bold text-marker">{score}</span> / {max}
            {pending > 0 ? t(" so far") : ""}
          </p>
          {pending > 0 ? (
            <p className="mt-1 text-sm text-white/70">
              {t("{n} answers still being marked by your teacher. Your score may go up.", { n: pending })}</p>
          ) : null}
          <div className="mt-4 flex flex-wrap justify-center gap-2 sm:justify-start">
            <span className="rounded-full bg-correct px-3 py-1 text-sm font-semibold">{t("{n} correct", { n: correct })}</span>
            {partial > 0 ? <span className="rounded-full bg-marker px-3 py-1 text-sm font-semibold text-night">{t("{n} partly right", { n: partial })}</span> : null}
            <span className="rounded-full bg-wrong px-3 py-1 text-sm font-semibold">{t("{n} wrong", { n: wrong })}</span>
            <span className="rounded-full bg-white/15 px-3 py-1 text-sm font-semibold">{t("{n} skipped", { n: skipped })}</span>
          </div>
        </div>
      </div>

      {certificate ? <CertificateButton attemptId={attemptId} label={t("Get your certificate")} /> : null}

      {board.length > 0 ? (
        <section aria-labelledby="board-heading" className="rounded-3xl border border-line bg-surface p-5 sm:p-6">
          <h2 id="board-heading" className="mb-3 flex items-center gap-2 font-display text-lg font-bold">
            <Icon name="award" size={20} className="text-marker" />
            {t("Leaderboard")}
          </h2>
          <ol className="flex flex-col gap-1.5">
            {board.map((r) => (
              <li
                key={`${r.rank}-${r.name}-${r.isMe}`}
                className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm ${r.isMe ? "bg-brand/10 font-semibold" : "bg-paper"}`}
              >
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${r.rank <= 3 ? "bg-marker text-night" : "bg-mist text-muted"}`}>{r.rank}</span>
                <span className="min-w-0 flex-1 truncate">
                  {r.name}
                  {r.isMe ? t(" (you)") : ""}
                </span>
                <span className="tabular-nums">
                  {r.score} / {r.max}
                </span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {comment ? (
        <section aria-labelledby="comment-heading" className="rounded-3xl border-[1.5px] border-brand/30 bg-brand/5 p-5 sm:p-6">
          <h2 id="comment-heading" className="font-display text-lg font-bold text-brand">
            {t("Your teacher’s comment")}
          </h2>
          <p className="mt-2 leading-relaxed whitespace-pre-line">{comment}</p>
        </section>
      ) : null}

      {review.length > 0 ? (
        <section className="flex flex-col gap-4" aria-labelledby="review-heading">
          <h2 id="review-heading" className="font-display text-2xl font-bold">
            {t("Review your answers")}
          </h2>
          <ReviewList
            review={review}
            fileLinks={fileLinks}
            extra={(item) => {
              const mine = requests.filter((r) => r.questionId === item.questionId);
              return (
                <div className="flex flex-col gap-2">
                  {mine.map((r) => (
                    <div key={r.id} className="rounded-xl bg-paper p-3 text-sm">
                      <p>
                        <span className="font-semibold">{t("You asked:")}{" "}</span>“{r.message}”
                      </p>
                      <p className={`mt-1 font-semibold ${r.status === "open" ? "text-muted" : r.status === "accepted" ? "text-correct" : "text-wrong"}`}>
                        {r.status === "open" ? t("Waiting for your teacher") : r.status === "accepted" ? t("Accepted") : t("Declined")}
                        {r.reply ? <span className="font-normal text-ink"> · {r.reply}</span> : null}
                      </p>
                    </div>
                  ))}
                  {mine.every((r) => r.status !== "open") && item.outcome !== "correct" ? (
                    <ReviewRequestForm attemptId={attemptId} questionId={item.questionId} />
                  ) : null}
                </div>
              );
            }}
          />
        </section>
      ) : null}
    </div>
  );
}
