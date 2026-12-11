"use client";

import { useT } from "@/components/i18n";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";

const demo = [
  {
    subject: "Physics · Midterm",
    q: "A ball is dropped from rest. How fast is it moving after 2 seconds? (g = 9.8 m/s²)",
    options: ["4.9 m/s", "9.8 m/s", "19.6 m/s", "39.2 m/s"],
    correct: 2,
  },
  {
    subject: "Biology · Quiz 4",
    q: "Which part of the cell produces most of its energy?",
    options: ["Nucleus", "Mitochondria", "Ribosome", "Cell wall"],
    correct: 1,
  },
  {
    subject: "Math · Chapter 7",
    q: "What is the value of x if 3x + 7 = 22?",
    options: ["3", "4", "5", "6"],
    correct: 2,
  },
];

// An animated mock of the student exam screen: picks answers, saves, moves on.
export function HeroExamCard() {
  const t = useT();
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(24 * 60 + 18);

  useEffect(() => {
    const tick = setInterval(() => setSeconds((s) => (s > 0 ? s - 1 : 24 * 60 + 18)), 1000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    const pick = setTimeout(() => setPicked(demo[index].correct), 1400);
    const next = setTimeout(() => {
      setPicked(null);
      setIndex((i) => (i + 1) % demo.length);
    }, 3600);
    return () => {
      clearTimeout(pick);
      clearTimeout(next);
    };
  }, [index]);

  const item = demo[index];
  const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
  const ss = String(seconds % 60).padStart(2, "0");
  const qNumber = 7 + index;

  return (
    <div className="relative" aria-hidden="true">
      <div className="absolute -inset-6 -z-10 rounded-[40px] bg-brand/10 blur-2xl" />
      <div className="rounded-[28px] border border-line bg-surface p-5 shadow-[0_30px_80px_rgba(16,20,54,0.14)] sm:p-7">
        <div className="flex items-center justify-between gap-3">
          <span key={item.subject} className="animate-pop text-sm font-semibold text-muted">
            {t(item.subject)}
          </span>
          <span className="flex items-center gap-2 rounded-full bg-night px-3 py-1.5 text-sm font-semibold text-white tabular-nums">
            <Icon name="clock" size={15} className="text-marker" />
            {mm}:{ss}
          </span>
        </div>

        <div className="mt-5 flex flex-col gap-2">
          <span className="text-xs font-semibold text-muted">{t("Question")}{" "}{qNumber} {t("of 20")}</span>
          <div className="h-1.5 rounded-full bg-mist">
            <div
              className="h-1.5 rounded-full bg-brand transition-all duration-700"
              style={{ width: `${(qNumber / 20) * 100}%` }}
            />
          </div>
        </div>

        <p key={item.q} className="mt-5 min-h-[3.5rem] animate-fade-up text-base font-medium leading-relaxed sm:text-lg">
          {t(item.q)}
        </p>

        <ul className="mt-4 flex flex-col gap-2">
          {item.options.map((o, i) => {
            const on = picked === i;
            return (
              <li
                key={`${index}-${o}`}
                style={{ animationDelay: `${i * 70}ms` }}
                className={`flex animate-fade-up items-center gap-3 rounded-2xl border-2 px-4 py-3 text-sm transition-all duration-300 sm:text-base ${
                  on ? "scale-[1.02] border-brand bg-brand/5 font-semibold" : "border-line"
                }`}
              >
                <span
                  className={`h-5 w-5 shrink-0 rounded-full border-2 transition-all duration-300 ${
                    on ? "border-[6px] border-brand bg-marker" : "border-[#b8bcd6]"
                  }`}
                />
                <span dir="auto">{t(o)}</span>
              </li>
            );
          })}
        </ul>

        <div className="mt-5 flex items-center justify-between gap-3">
          <span
            className={`flex items-center gap-1.5 text-sm font-semibold text-correct transition-opacity duration-300 ${
              picked === null ? "opacity-0" : "opacity-100"
            }`}
          >
            <Icon name="check" size={16} />
            {t("Saved just now")}</span>
          <span className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white">{t("Next")}</span>
        </div>
      </div>

      <div className="absolute -top-11 start-4 hidden animate-float items-center gap-2 rounded-2xl border border-line bg-surface px-4 py-3 shadow-lg sm:flex">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-correct/10 text-correct">
          <Icon name="check" size={16} />
        </span>
        <span className="text-sm font-semibold">{t("Auto-graded instantly")}</span>
      </div>
      <div
        className="absolute -end-4 -bottom-6 hidden animate-float items-center gap-2 rounded-2xl bg-night px-4 py-3 text-white shadow-lg sm:flex"
        style={{ animationDelay: "-3s" }}
      >
        <Icon name="shield" size={18} className="text-marker" />
        <span className="text-sm font-semibold">{t("Fair-play on")}</span>
      </div>
    </div>
  );
}
