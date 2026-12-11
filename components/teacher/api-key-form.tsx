"use client";

import { useT } from "@/components/i18n";
import { useActionState, useState } from "react";
import { createApiKey } from "@/app/teacher/api/actions";
import { btn, inputClass } from "@/components/ui";

export function ApiKeyForm() {
  const t = useT();
  const [state, formAction, pending] = useActionState(createApiKey, undefined);
  const [copied, setCopied] = useState<number | null>(null);
  return (
    <div className="flex flex-col gap-4">
      <form action={formAction} className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="key-name" className="sr-only">
          {t("Key name")}</label>
        <input id="key-name" name="name" required maxLength={80} placeholder={t("What is this key for? e.g. School website")} className={inputClass} />
        <button type="submit" disabled={pending} className={btn.primary}>
          {pending ? t("Creating…") : t("Create key")}
        </button>
      </form>
      {state?.error ? (
        <p role="alert" className="text-sm font-medium text-wrong">
          {state.error}
        </p>
      ) : null}
      {state?.key ? (
        <div role="status" className="rounded-xl border-[1.5px] border-correct/40 bg-correct/5 p-4">
          <p className="text-sm font-semibold">{t("Copy your key now — it won’t be shown again.")}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 rounded-lg bg-night px-3 py-2 font-mono text-xs break-all text-white">{state.key}</code>
            <button
              type="button"
              className={btn.secondary}
              onClick={() => {
                navigator.clipboard?.writeText(state.key!).then(() => setCopied(state.at ?? 0));
              }}
            >
              {copied === state.at ? t("Copied") : t("Copy")}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
