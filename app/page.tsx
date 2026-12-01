import Link from "next/link";
import { Logo } from "@/components/logo";
import { Icon, type IconName } from "@/components/icons";
import { HeroExamCard } from "@/components/landing/hero-card";
import { Reveal } from "@/components/landing/reveal";

const features: { icon: IconName; title: string; text: string; accent?: boolean }[] = [
  { icon: "questions", title: "Question bank", text: "Write each question once, tag it by topic and difficulty, and reuse it in any exam." },
  { icon: "check", title: "Instant auto-grading", text: "Objective answers are marked the second a student submits, negative marking included." },
  { icon: "clock", title: "Timer & auto-save", text: "A live countdown, answers saved on every click, and automatic submission when time runs out." },
  { icon: "shield", title: "Fair-play by design", text: "Shuffled questions for every student, and correct answers that never reach the browser." },
  { icon: "chart", title: "Results & insights", text: "Averages, top scores and every submission at a glance. Publish results when you’re ready." },
  { icon: "spark", title: "AI question builder", text: "Turn a topic or your notes into a draft set of questions to review and approve.", accent: true },
];

const marquee = ["Auto-grading", "Question bank", "Live timer", "Auto-save", "Join codes", "Negative marking", "Shuffled questions", "Instant results", "Open source"];

export default function Home() {
  return (
    <div className="flex flex-1 flex-col overflow-x-clip">
      {/* Nav */}
      <header className="sticky top-0 z-40 border-b border-line/60 bg-paper/80 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
          <Logo />
          <nav aria-label="Main" className="hidden items-center gap-8 text-sm font-semibold text-muted md:flex">
            <a href="#features" className="transition hover:text-ink">Features</a>
            <a href="#portals" className="transition hover:text-ink">Teachers &amp; students</a>
            <a href="#how" className="transition hover:text-ink">How it works</a>
          </nav>
          <div className="flex items-center gap-1 sm:gap-2">
            <Link href="/login" className="rounded-xl px-3 py-2.5 text-sm font-semibold transition hover:bg-mist sm:px-4">
              Log in
            </Link>
            <Link href="/signup" className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white shadow-[0_8px_20px_rgba(51,70,224,0.3)] transition hover:-translate-y-0.5 hover:bg-brand-dark sm:px-5">
              Get started
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(circle_at_1px_1px,#d5d8e8_1px,transparent_0)] [background-size:28px_28px] [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_75%)]" />
        <div className="mx-auto grid w-full max-w-7xl grid-cols-1 items-center gap-14 px-5 pt-14 pb-20 sm:px-8 sm:pt-20 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:pt-24 lg:pb-28">
          <div className="flex flex-col gap-7">
            <span className="flex animate-fade-up items-center gap-2 self-start rounded-full border border-marker/50 bg-marker/15 px-4 py-2 text-sm font-semibold text-[#7a4a00]">
              <span className="h-2 w-2 animate-pulse rounded-full bg-marker" />
              Open source · Free for every classroom
            </span>
            <h1 className="animate-fade-up font-display text-[2.6rem] leading-[1.03] font-bold tracking-tight [animation-delay:100ms] sm:text-6xl lg:text-7xl">
              Online exams that{" "}
              <span className="relative inline-block text-brand">
                grade themselves
                <svg aria-hidden="true" viewBox="0 0 300 20" preserveAspectRatio="none" className="absolute -bottom-2 left-0 h-3 w-full text-marker">
                  <path d="M3 14C60 5 180 3 297 10" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" className="[stroke-dasharray:320] [stroke-dashoffset:320] animate-[draw_1s_0.7s_ease-out_forwards]" />
                </svg>
              </span>
            </h1>
            <p className="max-w-xl animate-fade-up text-lg leading-relaxed text-muted [animation-delay:200ms] sm:text-xl">
              Teachers build, schedule and grade exams in one place. Students take them in a calm, distraction-free space, and results arrive the moment the clock stops.
            </p>
            <div className="flex animate-fade-up flex-wrap gap-3 [animation-delay:300ms]">
              <Link href="/signup" className="group inline-flex items-center gap-2 rounded-2xl bg-brand px-6 py-4 text-lg font-semibold text-white shadow-[0_14px_30px_rgba(51,70,224,0.35)] transition hover:-translate-y-0.5 hover:bg-brand-dark">
                Start as a teacher
                <Icon name="arrow" size={20} className="transition group-hover:translate-x-1" />
              </Link>
              <Link href="/signup" className="inline-flex items-center rounded-2xl border-[1.5px] border-line bg-white px-6 py-4 text-lg font-semibold transition hover:-translate-y-0.5 hover:border-ink">
                Join as a student
              </Link>
            </div>
            <ul className="flex animate-fade-up flex-wrap gap-x-6 gap-y-2 text-sm font-medium text-muted [animation-delay:400ms]">
              {["No credit card", "Unlimited classes", "Works on any device"].map((t) => (
                <li key={t} className="flex items-center gap-1.5">
                  <Icon name="check" size={16} className="text-correct" />
                  {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="animate-fade-up px-2 [animation-delay:250ms] sm:px-6 lg:px-0">
            <HeroExamCard />
          </div>
        </div>
      </section>

      {/* Marquee */}
      <div className="border-y border-line bg-white py-5" aria-hidden="true">
        <div className="flex w-max animate-marquee gap-10 pr-10">
          {[...marquee, ...marquee].map((m, i) => (
            <span key={i} className="flex items-center gap-10 font-display text-xl font-semibold whitespace-nowrap text-ink/70">
              {m}
              <span className="h-2 w-2 rounded-full bg-marker" />
            </span>
          ))}
        </div>
      </div>

      {/* Features */}
      <section id="features" className="mx-auto w-full max-w-7xl scroll-mt-20 px-5 py-20 sm:px-8 sm:py-28">
        <Reveal className="max-w-2xl">
          <p className="text-sm font-bold tracking-[0.12em] text-brand uppercase">Features</p>
          <h2 className="mt-3 font-display text-4xl font-bold tracking-tight sm:text-5xl">Everything an exam needs, nothing it doesn’t.</h2>
        </Reveal>
        <div className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5">
          {features.map((f, i) => (
            <Reveal key={f.title} delay={(i % 3) * 90}>
              <div className="group h-full rounded-3xl border border-line bg-white p-7 transition duration-300 hover:-translate-y-1.5 hover:border-brand/30 hover:shadow-[0_24px_50px_rgba(16,20,54,0.10)]">
                <span className={`flex h-12 w-12 items-center justify-center rounded-2xl transition duration-300 group-hover:scale-110 group-hover:rotate-[-6deg] ${f.accent ? "bg-marker/25 text-[#9a5b00]" : "bg-mist text-brand"}`}>
                  <Icon name={f.icon} size={24} />
                </span>
                <h3 className="mt-5 font-display text-xl font-bold">{f.title}</h3>
                <p className="mt-2 leading-relaxed text-muted">{f.text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Portals */}
      <section id="portals" className="scroll-mt-20 bg-ink text-white">
        <div className="mx-auto w-full max-w-7xl px-5 py-20 sm:px-8 sm:py-28">
          <Reveal className="max-w-2xl">
            <p className="text-sm font-bold tracking-[0.12em] text-marker uppercase">Two portals</p>
            <h2 className="mt-3 font-display text-4xl font-bold tracking-tight sm:text-5xl">Built for both sides of the exam.</h2>
          </Reveal>
          <div className="mt-12 grid grid-cols-1 gap-5 lg:grid-cols-2">
            {[
              {
                tag: "For teachers",
                tagClass: "bg-brand",
                title: "Set it up once. Let Examly run it.",
                points: ["Create classes and share a join code", "Build exams from your question bank", "Schedule the window and the time limit", "See every score the moment it’s submitted", "Publish results when you’re ready"],
              },
              {
                tag: "For students",
                tagClass: "bg-marker text-ink",
                title: "Focus on the questions, not the tool.",
                points: ["Join a class with one short code", "A calm, timed exam screen", "Answers saved on every click", "Automatic submission when time is up", "Scores the moment they’re published"],
              },
            ].map((p, i) => (
              <Reveal key={p.tag} delay={i * 120}>
                <div className="h-full rounded-[28px] border border-white/10 bg-ink-soft p-7 transition duration-300 hover:border-white/25 sm:p-9">
                  <span className={`inline-block rounded-full px-3.5 py-1.5 text-sm font-semibold ${p.tagClass}`}>{p.tag}</span>
                  <h3 className="mt-5 font-display text-2xl font-bold sm:text-3xl">{p.title}</h3>
                  <ul className="mt-6 flex flex-col gap-3.5">
                    {p.points.map((pt) => (
                      <li key={pt} className="flex items-start gap-3 text-white/80">
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-marker">
                          <Icon name="check" size={14} />
                        </span>
                        {pt}
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="mx-auto w-full max-w-7xl scroll-mt-20 px-5 py-20 sm:px-8 sm:py-28">
        <Reveal className="max-w-2xl">
          <p className="text-sm font-bold tracking-[0.12em] text-brand uppercase">How it works</p>
          <h2 className="mt-3 font-display text-4xl font-bold tracking-tight sm:text-5xl">From blank page to graded in three steps.</h2>
        </Reveal>
        <div className="relative mt-14 grid grid-cols-1 gap-5 md:grid-cols-3">
          <div aria-hidden="true" className="absolute top-8 right-[16%] left-[16%] hidden h-0.5 bg-[repeating-linear-gradient(90deg,#c9cde3_0_10px,transparent_10px_20px)] md:block" />
          {[
            { n: "1", title: "Create a class", text: "Name it and share the short code. Students join in seconds." },
            { n: "2", title: "Build the exam", text: "Pick questions, set the time limit and the window, done." },
            { n: "3", title: "Get results", text: "Every submission is graded instantly. Publish when ready." },
          ].map((s, i) => (
            <Reveal key={s.n} delay={i * 140}>
              <div className="relative flex flex-col items-start gap-4 md:items-center md:text-center">
                <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-brand font-display text-2xl font-bold text-white shadow-[0_12px_30px_rgba(51,70,224,0.35)]">
                  {s.n}
                </span>
                <h3 className="font-display text-xl font-bold">{s.title}</h3>
                <p className="max-w-xs leading-relaxed text-muted">{s.text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="px-5 pb-20 sm:px-8 sm:pb-28">
        <Reveal>
          <div className="relative mx-auto w-full max-w-7xl overflow-hidden rounded-[32px] bg-brand px-7 py-14 text-white sm:px-14 sm:py-16">
            <div aria-hidden="true" className="absolute -top-24 -right-24 h-72 w-72 animate-spin-slow rounded-[38%] border-[28px] border-white/10" />
            <div aria-hidden="true" className="absolute -bottom-20 left-1/3 h-48 w-48 animate-float rounded-full bg-marker/20 blur-2xl" />
            <div className="relative flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
              <div className="max-w-2xl">
                <h2 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">Your next exam can grade itself.</h2>
                <p className="mt-4 text-lg text-white/80">Free and open source. Set up your first class in under a minute.</p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link href="/signup" className="rounded-2xl bg-white px-6 py-4 text-lg font-semibold text-ink transition hover:-translate-y-0.5">
                  Get started free
                </Link>
                <a href="https://github.com/Najiur11/examly" className="rounded-2xl bg-marker px-6 py-4 text-lg font-semibold text-ink transition hover:-translate-y-0.5">
                  Star on GitHub
                </a>
              </div>
            </div>
          </div>
        </Reveal>
      </section>

      {/* Footer */}
      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-7xl flex-col items-start justify-between gap-6 px-5 py-10 sm:flex-row sm:items-center sm:px-8">
          <Logo />
          <p className="text-sm text-muted">© 2026 Examly · Open source</p>
        </div>
      </footer>
    </div>
  );
}
