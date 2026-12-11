"use client";

import { useT } from "@/components/i18n";
import { useSyncExternalStore } from "react";

// Text size for the whole app (100%, 112%, 125%). Saved on this device.
// app/layout.tsx applies the saved size before the page paints.
const KEY = "examly-text-size";
const SIZES = [
  { value: "100", label: "A", name: "Normal text" },
  { value: "112", label: "A+", name: "Larger text" },
  { value: "125", label: "A++", name: "Largest text" },
] as const;

function read() {
  try {
    const v = localStorage.getItem(KEY);
    return v === "112" || v === "125" ? v : "100";
  } catch {
    return "100";
  }
}

function subscribe(cb: () => void) {
  window.addEventListener("examly-text-size", cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener("examly-text-size", cb);
    window.removeEventListener("storage", cb);
  };
}

function apply(v: string) {
  try {
    localStorage.setItem(KEY, v);
  } catch {
    // storage blocked: still apply for this page
  }
  document.documentElement.style.fontSize = v === "100" ? "" : `${v}%`;
  window.dispatchEvent(new Event("examly-text-size"));
}

export function TextSizeControl({ dark = false }: { dark?: boolean }) {
  const t = useT();
  const current = useSyncExternalStore(subscribe, read, () => "100");
  return (
    <div role="group" aria-label={t("Text size")} className={`flex items-center rounded-lg p-0.5 ${dark ? "bg-white/10" : "bg-mist"}`}>
      {SIZES.map((s) => (
        <button
          key={s.value}
          type="button"
          onClick={() => apply(s.value)}
          aria-pressed={current === s.value}
          aria-label={t(s.name)}
          title={t(s.name)}
          className={`h-8 min-w-8 rounded-md px-1.5 text-xs font-bold transition ${
            current === s.value ? "bg-surface text-ink shadow-sm" : dark ? "text-white/70 hover:text-white" : "text-muted hover:text-ink"
          }`}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}

export function SkipLink({ href = "#main", label = "Skip to main content" }: { href?: string; label?: string }) {
  return (
    <a
      href={href}
      className="sr-only z-[100] rounded-xl bg-night px-4 py-3 font-semibold text-white focus:not-sr-only focus:fixed focus:top-3 focus:start-3"
    >
      {label}
    </a>
  );
}

/* ---------- Light / dark theme ---------- */

const THEME_KEY = "examly-theme";
type Theme = "light" | "dark" | "system";

function readTheme(): Theme {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

function applyTheme(t: Theme) {
  try {
    if (t === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, t);
  } catch {
    // ignore
  }
  const dark = t === "dark" || (t === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  window.dispatchEvent(new Event("examly-theme"));
}

function subscribeTheme(cb: () => void) {
  window.addEventListener("examly-theme", cb);
  return () => window.removeEventListener("examly-theme", cb);
}

export function ThemeToggle({ labels = { light: "Light", dark: "Dark", system: "Auto" } }: { labels?: Record<Theme, string> }) {
  const t = useT();
  const current = useSyncExternalStore(subscribeTheme, readTheme, () => "system" as Theme);
  return (
    <div role="group" aria-label={t("Theme")} className="flex items-center rounded-lg bg-mist p-0.5">
      {(["light", "dark", "system"] as const).map((t) => (
        <button
          key={t}
          type="button"
          onClick={() => applyTheme(t)}
          aria-pressed={current === t}
          className={`h-8 rounded-md px-2 text-xs font-bold transition ${current === t ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}
        >
          {labels[t]}
        </button>
      ))}
    </div>
  );
}
