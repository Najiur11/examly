import "server-only";
import sanitizeHtml from "sanitize-html";

const supabaseHost = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").hostname;
  } catch {
    return "";
  }
})();

const COLOR = [/^#[0-9a-f]{3,8}$/i, /^rgba?\([\d\s.,%]+\)$/i, /^[a-z]{3,20}$/i];

// Formatted text written by teachers (questions, sections, paper header) is cleaned
// before it is saved AND before it is shown, so nothing can run in a student's browser.
export function cleanHtml(html: string | null | undefined): string | null {
  if (!html) return null;
  const out = sanitizeHtml(html, {
    allowedTags: [
      "p", "br", "strong", "b", "em", "i", "u", "s", "span", "mark", "sub", "sup", "code",
      "h1", "h2", "h3", "h4", "ul", "ol", "li", "blockquote", "hr",
      "img", "table", "colgroup", "col", "thead", "tbody", "tr", "th", "td",
    ],
    allowedAttributes: {
      "*": ["style"],
      img: ["src", "alt", "width", "height", "style"],
      td: ["colspan", "rowspan", "colwidth", "style"],
      th: ["colspan", "rowspan", "colwidth", "style"],
      col: ["style", "span"],
      ol: ["start"],
      mark: ["data-color", "style"],
    },
    allowedStyles: {
      "*": {
        color: COLOR,
        "background-color": COLOR,
        "font-size": [/^\d{1,2}(\.\d+)?(px|pt|em|rem)$/],
        "font-family": [/^[\w\s,'"-]{1,80}$/],
        "text-align": [/^(left|right|center|justify)$/],
        width: [/^\d{1,4}(px|%)$/],
        "min-width": [/^\d{1,4}px$/],
      },
    },
    allowedSchemes: ["https"],
    allowedSchemesByTag: { img: ["https"] },
    // Pictures only from this site's own storage
    exclusiveFilter: (frame) => frame.tag === "img" && !!supabaseHost && !String(frame.attribs.src ?? "").includes(`//${supabaseHost}/`),
  }).trim();
  // Nothing left but empty paragraphs → treat as plain text
  return out.replace(/<p>\s*<\/p>/g, "").trim() ? out : null;
}

// Plain text of formatted text (for search, previews and AI)
export function htmlToText(html: string): string {
  return sanitizeHtml(html.replace(/<\/(p|h\d|li|tr|blockquote)>/g, "\n").replace(/<br\s*\/?>/g, "\n"), { allowedTags: [], allowedAttributes: {} })
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
