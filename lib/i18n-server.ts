import "server-only";
import { cookies } from "next/headers";
import { isLang, makeT, type Dict, type Lang } from "@/lib/i18n";
import bn from "@/lib/i18n/bn";
import zh from "@/lib/i18n/zh";
import es from "@/lib/i18n/es";
import ar from "@/lib/i18n/ar";

const dicts: Record<Lang, Dict> = { en: {}, bn, zh, es, ar };

export function dictFor(lang: Lang): Dict {
  return dicts[lang];
}

export async function getLang(): Promise<Lang> {
  const v = (await cookies()).get("lang")?.value;
  return isLang(v) ? v : "en";
}

export async function getT() {
  const lang = await getLang();
  return makeT(lang, dicts[lang]);
}
