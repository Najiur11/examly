// Interface languages. English text is the key, so anything not translated
// yet simply shows in English. Use {name} for values: t("{n} answered", { n: 3 }).
// The dictionaries live in lib/i18n/*.ts and are loaded on the server only.
export type Lang = "en" | "bn" | "zh" | "es" | "ar";
export type T = (key: string, vars?: Record<string, string | number>) => string;
export type Dict = Record<string, string>;

export const LANGS: { code: Lang; label: string; short: string; locale: string; dir: "ltr" | "rtl" }[] = [
  { code: "en", label: "English", short: "EN", locale: "en-GB", dir: "ltr" },
  { code: "bn", label: "বাংলা", short: "বাং", locale: "bn-BD", dir: "ltr" },
  { code: "zh", label: "中文", short: "中", locale: "zh-CN", dir: "ltr" },
  { code: "es", label: "Español", short: "ES", locale: "es-ES", dir: "ltr" },
  { code: "ar", label: "العربية", short: "ع", locale: "ar", dir: "rtl" },
];

export const isLang = (v: unknown): v is Lang => LANGS.some((l) => l.code === v);
export const langInfo = (lang: Lang) => LANGS.find((l) => l.code === lang) ?? LANGS[0];

const bnDigits = (s: string) => s.replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);

export function makeT(lang: Lang, dict: Dict = {}): T {
  const num = lang === "bn" ? bnDigits : (s: string) => s;
  return (key, vars) => {
    let s = dict[key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(typeof v === "number" ? num(String(v)) : String(v));
    return s;
  };
}

// "1 mark" / "3 marks": picks the singular key when n is 1
export function plural(t: T, n: number, one: string, many: string) {
  return t(n === 1 ? one : many, { n });
}
