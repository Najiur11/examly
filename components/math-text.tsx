import katex from "katex";

// Shows text with LaTeX maths: $x^2$ inline, $$\frac{a}{b}$$ on its own line.
// Anything that isn't valid LaTeX is shown as written.
type Part = { kind: "text" | "inline" | "block"; value: string };

function split(text: string): Part[] {
  const parts: Part[] = [];
  const re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push({ kind: "text", value: text.slice(last, m.index) });
    parts.push(m[1] !== undefined ? { kind: "block", value: m[1] } : { kind: "inline", value: m[2] });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ kind: "text", value: text.slice(last) });
  return parts;
}

export function hasMath(text: string) {
  return /\$[^$]+\$/.test(text);
}

export function MathText({ text, className }: { text: string; className?: string }) {
  if (!hasMath(text)) return <span dir="auto" className={`whitespace-pre-line ${className ?? ""}`}>{text}</span>;
  return (
    <span dir="auto" className={`whitespace-pre-line ${className ?? ""}`}>
      {split(text).map((p, i) => {
        if (p.kind === "text") return <span key={i}>{p.value}</span>;
        const html = katex.renderToString(p.value, {
          displayMode: p.kind === "block",
          throwOnError: false,
          output: "htmlAndMathml",
          trust: false,
          strict: "ignore",
        });
        return p.kind === "block" ? (
          <span key={i} className="my-2 block overflow-x-auto" dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <span key={i} dangerouslySetInnerHTML={{ __html: html }} />
        );
      })}
    </span>
  );
}
