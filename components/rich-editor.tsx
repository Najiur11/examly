"use client";

import { useRef, useState } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Color, FontFamily, FontSize, TextStyle } from "@tiptap/extension-text-style";
import TextAlign from "@tiptap/extension-text-align";
import Image from "@tiptap/extension-image";
import Highlight from "@tiptap/extension-highlight";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import { createClient } from "@/utils/supabase/client";
import { MAX_IMAGE_BYTES, QUESTION_IMAGE_TYPES, questionImageUrl } from "@/lib/storage";
import { useT } from "@/components/i18n";

const FONTS = [
  { label: "Default", value: "" },
  { label: "Noto Sans Bengali", value: "Noto Sans Bengali" },
  { label: "Serif", value: "Georgia, serif" },
  { label: "Mono", value: "ui-monospace, monospace" },
];
const SIZES = ["12px", "14px", "16px", "18px", "20px", "24px", "28px", "32px"];
const COLORS = ["#111827", "#dc2626", "#ea580c", "#ca8a04", "#16a34a", "#2563eb", "#7c3aed", "#db2777", "#6b7280"];

/*
 * Word-like editor for questions and section text.
 * Writes two hidden fields: `${name}` (plain text, used for search and marking)
 * and `${name}_html` (the formatted text, cleaned again on the server).
 */
export function RichEditor({
  name,
  initialHtml = "",
  placeholder,
  minHeight = 120,
  onTextChange,
  compact = false,
}: {
  name: string;
  initialHtml?: string;
  placeholder?: string;
  minHeight?: number;
  onTextChange?: (text: string) => void;
  compact?: boolean;
}) {
  const t = useT();
  const [html, setHtml] = useState(initialHtml);
  const [text, setText] = useState("");
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: false }),
      TextStyle,
      Color,
      FontFamily,
      FontSize,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Image.configure({ inline: false }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
    ],
    content: initialHtml || "",
    editorProps: {
      attributes: {
        class: "rich min-h-[var(--min-h)] px-4 py-3 outline-none",
        "aria-label": placeholder ?? t("Text"),
        role: "textbox",
        "aria-multiline": "true",
      },
    },
    onCreate: ({ editor }) => {
      const t = editor.getText({ blockSeparator: "\n" });
      setText(t);
      onTextChange?.(t);
    },
    onUpdate: ({ editor }) => {
      const t = editor.getText({ blockSeparator: "\n" });
      setHtml(editor.isEmpty ? "" : editor.getHTML());
      setText(t);
      onTextChange?.(t);
    },
  });

  return (
    <div
      className="overflow-hidden rounded-xl border-[1.5px] border-line bg-surface transition focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/15"
      style={{ ["--min-h" as string]: `${minHeight}px` }}
    >
      {editor ? <Toolbar editor={editor} compact={compact} /> : <div className="h-11 border-b border-line bg-paper" />}
      <div className="relative">
        {editor && editor.isEmpty && placeholder ? (
          <p aria-hidden className="pointer-events-none absolute top-3 start-4 text-muted/70">
            {placeholder}
          </p>
        ) : null}
        <EditorContent editor={editor} />
      </div>
      <input type="hidden" name={name} value={text} />
      <input type="hidden" name={`${name}_html`} value={html} />
    </div>
  );
}

function Btn({ on, label, onClick, children, disabled }: { on?: boolean; label: string; onClick: () => void; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={on}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`inline-flex h-8 min-w-8 items-center justify-center rounded-md px-1.5 text-sm font-semibold transition disabled:opacity-40 ${
        on ? "bg-brand text-white" : "text-ink hover:bg-mist"
      }`}
    >
      {children}
    </button>
  );
}

function Sep() {
  return <span aria-hidden className="mx-0.5 h-5 w-px bg-line" />;
}

function Toolbar({ editor, compact }: { editor: Editor; compact: boolean }) {
  const t = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      h1: e.isActive("heading", { level: 1 }),
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      left: e.isActive({ textAlign: "left" }),
      center: e.isActive({ textAlign: "center" }),
      right: e.isActive({ textAlign: "right" }),
      table: e.isActive("table"),
      size: (e.getAttributes("textStyle").fontSize as string | undefined) ?? "",
      font: (e.getAttributes("textStyle").fontFamily as string | undefined) ?? "",
      color: (e.getAttributes("textStyle").color as string | undefined) ?? "",
    }),
  });
  const c = () => editor.chain().focus();

  const upload = async (file: File) => {
    setErr("");
    if (!QUESTION_IMAGE_TYPES.includes(file.type)) return setErr(t("Use a PNG, JPG, GIF or WebP picture."));
    if (file.size > MAX_IMAGE_BYTES) return setErr(t("The picture must be 5 MB or smaller."));
    setBusy(true);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Please log in again.");
      const ext = file.type.split("/")[1].replace("jpeg", "jpg");
      const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from("question-images").upload(path, file, { contentType: file.type });
      if (error) throw error;
      const url = questionImageUrl(path);
      if (url) c().setImage({ src: url, alt: "" }).run();
    } catch (e) {
      setErr(e instanceof Error ? e.message : t("Upload failed. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col border-b border-line bg-paper">
      <div role="toolbar" aria-label={t("Formatting")} className="flex flex-wrap items-center gap-0.5 px-2 py-1.5">
        <Btn on={s.bold} label={t("Bold")} onClick={() => c().toggleBold().run()}>
          <b>B</b>
        </Btn>
        <Btn on={s.italic} label={t("Italic")} onClick={() => c().toggleItalic().run()}>
          <i className="font-serif">I</i>
        </Btn>
        <Btn on={s.underline} label={t("Underline")} onClick={() => c().toggleUnderline().run()}>
          <u>U</u>
        </Btn>
        {compact ? null : (
          <Btn on={s.strike} label={t("Strikethrough")} onClick={() => c().toggleStrike().run()}>
            <s>S</s>
          </Btn>
        )}
        <Sep />
        <select
          aria-label={t("Font size")}
          value={s.size}
          onChange={(e) => (e.target.value ? c().setFontSize(e.target.value).run() : c().unsetFontSize().run())}
          className="h-8 rounded-md border border-line bg-surface px-1 text-xs"
        >
          <option value="">{t("Size")}</option>
          {SIZES.map((x) => (
            <option key={x} value={x}>
              {parseInt(x)}
            </option>
          ))}
        </select>
        {compact ? null : (
          <select
            aria-label={t("Font")}
            value={s.font}
            onChange={(e) => (e.target.value ? c().setFontFamily(e.target.value).run() : c().unsetFontFamily().run())}
            className="h-8 max-w-28 rounded-md border border-line bg-surface px-1 text-xs"
          >
            {FONTS.map((f) => (
              <option key={f.label} value={f.value}>
                {f.value ? f.label : t("Font")}
              </option>
            ))}
          </select>
        )}
        <details className="relative">
          <summary className="flex h-8 cursor-pointer list-none items-center gap-1 rounded-md px-1.5 text-sm font-semibold hover:bg-mist" title={t("Text colour")}>
            <span className="font-bold" style={{ color: s.color || undefined }}>
              A
            </span>
            <span aria-hidden className="h-1 w-4 rounded" style={{ background: s.color || "currentColor" }} />
            <span className="sr-only">{t("Text colour")}</span>
          </summary>
          <div className="absolute top-9 start-0 z-20 flex w-44 flex-wrap gap-1.5 rounded-xl border border-line bg-surface p-2 shadow-lg">
            {COLORS.map((col) => (
              <button
                key={col}
                type="button"
                aria-label={col}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => c().setColor(col).run()}
                className="h-7 w-7 rounded-full border border-line"
                style={{ background: col }}
              />
            ))}
            <button type="button" onClick={() => c().unsetColor().run()} className="h-7 rounded-md px-2 text-xs font-semibold hover:bg-mist">
              {t("Reset")}
            </button>
            <button type="button" onClick={() => c().toggleHighlight({ color: "#fde68a" }).run()} className="h-7 rounded-md px-2 text-xs font-semibold hover:bg-mist">
              <mark className="bg-[#fde68a] px-1">{t("Highlight")}</mark>
            </button>
          </div>
        </details>
        <Sep />
        {compact ? null : (
          <>
            <Btn on={s.h1} label={t("Heading")} onClick={() => c().toggleHeading({ level: 1 }).run()}>
              H1
            </Btn>
            <Btn on={s.h2} label={t("Subheading")} onClick={() => c().toggleHeading({ level: 2 }).run()}>
              H2
            </Btn>
            <Btn on={s.h3} label={t("Small heading")} onClick={() => c().toggleHeading({ level: 3 }).run()}>
              H3
            </Btn>
            <Sep />
          </>
        )}
        <Btn on={s.left} label={t("Align left")} onClick={() => c().setTextAlign("left").run()}>
          <AlignIcon kind="left" />
        </Btn>
        <Btn on={s.center} label={t("Align centre")} onClick={() => c().setTextAlign("center").run()}>
          <AlignIcon kind="center" />
        </Btn>
        <Btn on={s.right} label={t("Align right")} onClick={() => c().setTextAlign("right").run()}>
          <AlignIcon kind="right" />
        </Btn>
        <Sep />
        <Btn on={s.bullet} label={t("Bullet list")} onClick={() => c().toggleBulletList().run()}>
          •≡
        </Btn>
        <Btn on={s.ordered} label={t("Numbered list")} onClick={() => c().toggleOrderedList().run()}>
          1≡
        </Btn>
        <Sep />
        <Btn label={t("Add picture")} disabled={busy} onClick={() => fileRef.current?.click()}>
          {busy ? "…" : "🖼"}
        </Btn>
        <input
          ref={fileRef}
          type="file"
          accept={QUESTION_IMAGE_TYPES.join(",")}
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) upload(f);
          }}
        />
        <Btn label={t("Add table")} onClick={() => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>
          ⊞
        </Btn>
        <Btn label={t("Undo")} onClick={() => c().undo().run()}>
          ↶
        </Btn>
        <Btn label={t("Redo")} onClick={() => c().redo().run()}>
          ↷
        </Btn>
      </div>
      {s.table ? (
        <div className="flex flex-wrap items-center gap-1 border-t border-line px-2 py-1 text-xs">
          <span className="font-semibold text-muted">{t("Table")}:</span>
          {[
            [t("+ Row"), () => c().addRowAfter().run()],
            [t("+ Column"), () => c().addColumnAfter().run()],
            [t("− Row"), () => c().deleteRow().run()],
            [t("− Column"), () => c().deleteColumn().run()],
            [t("Delete table"), () => c().deleteTable().run()],
          ].map(([label, fn]) => (
            <button key={label as string} type="button" onMouseDown={(e) => e.preventDefault()} onClick={fn as () => void} className="h-7 rounded-md px-2 font-semibold hover:bg-mist">
              {label as string}
            </button>
          ))}
        </div>
      ) : null}
      {err ? (
        <p role="alert" className="border-t border-line px-3 py-1 text-xs text-wrong">
          {err}
        </p>
      ) : null}
    </div>
  );
}

function AlignIcon({ kind }: { kind: "left" | "center" | "right" }) {
  const lines = kind === "left" ? [16, 10, 14] : kind === "center" ? [16, 10, 14] : [16, 10, 14];
  const x = (w: number) => (kind === "left" ? 2 : kind === "center" ? (20 - w) / 2 : 18 - w);
  return (
    <svg width="18" height="14" viewBox="0 0 20 14" aria-hidden>
      {lines.map((w, i) => (
        <rect key={i} x={x(w)} y={1 + i * 5} width={w} height="2" rx="1" fill="currentColor" />
      ))}
    </svg>
  );
}
