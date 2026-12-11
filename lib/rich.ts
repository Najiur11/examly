import "server-only";
import katex from "katex";
import { cleanHtml } from "@/lib/sanitize";

const unescape = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");

function math(tex: string, block: boolean) {
  return katex.renderToString(unescape(tex), { displayMode: block, throwOnError: false, output: "htmlAndMathml", trust: false, strict: "ignore" });
}

// Formatted text ready to show: cleaned, with $maths$ drawn (inside text only, never inside tags)
export function displayHtml(html: string | null | undefined): string | null {
  const clean = cleanHtml(html);
  if (!clean) return null;
  if (!/\$[^$]+\$/.test(clean)) return clean;
  return clean
    .split(/(<[^>]+>)/g)
    .map((part) =>
      part.startsWith("<")
        ? part
        : part
            .replace(/\$\$([\s\S]+?)\$\$/g, (_, t) => math(t, true))
            .replace(/\$([^$\n]+?)\$/g, (_, t) => math(t, false))
    )
    .join("");
}
