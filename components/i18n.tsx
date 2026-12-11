"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { LANGS, langInfo, makeT, type Dict, type Lang } from "@/lib/i18n";

const LangContext = createContext<{ lang: Lang; dict: Dict }>({ lang: "en", dict: {} });

// The root layout reads the "lang" cookie and passes that language's dictionary
export function LangProvider({ lang, dict, children }: { lang: Lang; dict: Dict; children: ReactNode }) {
  const value = useMemo(() => ({ lang, dict }), [lang, dict]);
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useLang() {
  return useContext(LangContext).lang;
}

export function useLocale() {
  return langInfo(useContext(LangContext).lang).locale;
}

export function useT() {
  const { lang, dict } = useContext(LangContext);
  return useMemo(() => makeT(lang, dict), [lang, dict]);
}

// Saves the choice in a cookie so server pages can read it
function saveLang(l: Lang) {
  document.cookie = `lang=${l}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  document.documentElement.setAttribute("lang", l);
  document.documentElement.setAttribute("dir", langInfo(l).dir);
}

export function LangSwitch({ dark = false }: { dark?: boolean }) {
  const lang = useLang();
  const router = useRouter();
  return (
    <label className="relative flex items-center">
      <span className="sr-only">Language</span>
      <select
        value={lang}
        onChange={(e) => {
          saveLang(e.target.value as Lang);
          router.refresh();
        }}
        className={`h-8 cursor-pointer appearance-none rounded-lg ps-2.5 pe-7 text-xs font-bold outline-none focus-visible:ring-2 focus-visible:ring-brand ${
          dark ? "bg-white/10 text-white" : "bg-mist text-ink"
        }`}
      >
        {LANGS.map((l) => (
          <option key={l.code} value={l.code} className="text-ink">
            {l.label}
          </option>
        ))}
      </select>
      <svg aria-hidden="true" viewBox="0 0 20 20" className="pointer-events-none absolute end-2 h-3.5 w-3.5 opacity-60">
        <path d="M5 7l5 6 5-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </label>
  );
}
