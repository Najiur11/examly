import { MathText } from "@/components/math-text";

// Shows a question's formatted text when it has some, otherwise its plain text.
// `html` must come from displayHtml() on the server (already cleaned).
export function RichText({ html, text, className }: { html?: string | null; text: string; className?: string }) {
  if (html) return <div dir="auto" className={`rich ${className ?? ""}`} dangerouslySetInnerHTML={{ __html: html }} />;
  return <MathText text={text} className={className} />;
}
