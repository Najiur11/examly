"use client";

import { useT } from "@/components/i18n";

import { useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { Icon } from "@/components/icons";
import { MAX_IMAGE_BYTES, QUESTION_IMAGE_TYPES, questionImageUrl } from "@/lib/storage";

// Uploads a picture for a question into the teacher's own folder of the
// question-images bucket and reports the stored path.
export function ImageUpload({ value, onChange }: { value: string | null; onChange: (path: string | null) => void }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const upload = async (file: File) => {
    setError(null);
    if (!QUESTION_IMAGE_TYPES.includes(file.type)) return setError(t("Use a PNG, JPG, GIF or WebP picture."));
    if (file.size > MAX_IMAGE_BYTES) return setError(t("The picture must be 5 MB or smaller."));
    setBusy(true);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Please log in again.");
      const ext = file.type.split("/")[1].replace("jpeg", "jpg");
      const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage.from("question-images").upload(path, file, { contentType: file.type });
      if (upErr) throw upErr;
      onChange(path);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("Upload failed. Try again."));
    } finally {
      setBusy(false);
    }
  };

  const url = questionImageUrl(value);
  return (
    <div className="flex flex-col gap-2">
      {url ? (
        <div className="relative self-start">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={t("Question picture")} className="max-h-48 rounded-xl border border-line object-contain" />
          <button
            type="button"
            onClick={() => onChange(null)}
            className="absolute -top-2 -end-2 flex h-8 w-8 items-center justify-center rounded-full bg-night text-white shadow"
            aria-label={t("Remove picture")}
          >
            <Icon name="trash" size={14} />
          </button>
        </div>
      ) : (
        <label className="flex h-11 cursor-pointer items-center gap-2 self-start rounded-xl border-[1.5px] border-dashed border-line px-4 text-sm font-semibold text-muted transition hover:border-brand hover:text-brand has-focus-visible:ring-4 has-focus-visible:ring-brand/30">
          <Icon name="plus" size={16} />
          {busy ? t("Uploading…") : t("Add a picture or diagram")}
          <input
            type="file"
            accept={QUESTION_IMAGE_TYPES.join(",")}
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f);
              e.target.value = "";
            }}
          />
        </label>
      )}
      {error ? (
        <p role="alert" className="text-xs font-medium text-wrong">
          {error}
        </p>
      ) : null}
    </div>
  );
}
