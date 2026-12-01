import Link from "next/link";
import { Logo } from "@/components/logo";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 py-5">
        <Logo />
        <nav className="flex items-center gap-2">
          <Link href="/login" className="rounded-xl px-4 py-3 font-semibold">
            Log in
          </Link>
          <Link
            href="/signup"
            className="rounded-xl bg-brand px-5 py-3 font-semibold text-white transition hover:bg-brand-dark"
          >
            Get started free
          </Link>
        </nav>
      </header>
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center gap-7 px-6 py-20">
        <span className="self-start rounded-full bg-marker/25 px-4 py-2 text-sm font-semibold text-[#7a4a00]">
          Open source · Free to use
        </span>
        <h1 className="max-w-3xl font-display text-5xl font-bold leading-[1.05] tracking-tight sm:text-6xl">
          Online exams that grade themselves.
        </h1>
        <p className="max-w-xl text-lg leading-relaxed text-muted">
          Teachers build, schedule and grade exams in one place. Students take them in a
          calm, distraction-free space, and results arrive the moment the clock stops.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/signup"
            className="rounded-2xl bg-brand px-6 py-4 text-lg font-semibold text-white transition hover:bg-brand-dark"
          >
            Start as a teacher
          </Link>
          <Link
            href="/signup"
            className="rounded-2xl border-[1.5px] border-line bg-white px-6 py-4 text-lg font-semibold transition hover:border-ink"
          >
            Join as a student
          </Link>
        </div>
      </main>
    </div>
  );
}
