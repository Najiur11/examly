"use client";

import { useT } from "@/components/i18n";
import { useActionState, useState } from "react";
import { FormMessage, SubmitButton } from "@/components/client-bits";
import { requestReview } from "@/app/student/actions";

// Student asks the teacher to look at a mark again
export function ReviewRequestForm({ attemptId, questionId, label = "Ask your teacher to check this" }: { attemptId: string; questionId: string | null; label?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(requestReview, undefined);
  if (state?.ok) return <FormMessage state={state} />;
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="self-start rounded-lg px-2 py-1 text-sm font-semibold text-brand transition hover:bg-brand/10">
        {label}
      </button>
    );
  }
  return (
    <form action={formAction} className="flex flex-col gap-2 rounded-2xl bg-paper p-3">
      <input type="hidden" name="attempt_id" value={attemptId} />
      <input type="hidden" name="question_id" value={questionId ?? ""} />
      <label htmlFor={`rr-${questionId ?? "all"}`} className="text-sm font-semibold">
        {t("What should your teacher look at?")}</label>
      <textarea
        id={`rr-${questionId ?? "all"}`}
        name="message"
        rows={3}
        maxLength={1000}
        required
        placeholder={t("e.g. I think my answer means the same as the right one because…")}
        className="rounded-xl border-[1.5px] border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand focus:ring-4 focus:ring-brand/15"
      />
      <div className="flex gap-2">
        <SubmitButton pendingText={t("Sending…")} className="h-10 rounded-xl bg-brand px-4 text-sm font-semibold text-white disabled:opacity-60">
          {t("Send request")}</SubmitButton>
        <button type="button" onClick={() => setOpen(false)} className="h-10 rounded-xl px-3 text-sm font-semibold text-muted hover:bg-mist">
          {t("Cancel")}</button>
      </div>
      <FormMessage state={state} />
    </form>
  );
}
