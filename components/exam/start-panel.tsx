"use client";

import { useT } from "@/components/i18n";
import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/client-bits";
import { Icon } from "@/components/icons";
import { startExam } from "@/app/student/actions";

export function StartButton({ examId }: { examId: string }) {
  const t = useT();
  const [state, formAction] = useActionState(startExam, undefined);
  return (
    <form
      action={formAction}
      // Full screen needs a click, so ask for it here. If the browser refuses, the exam still starts.
      onSubmit={() => {
        void document.documentElement.requestFullscreen?.().catch(() => {});
      }}
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="exam_id" value={examId} />
      <SubmitButton
        pendingText={t("Starting…")}
        className="inline-flex h-14 items-center justify-center gap-2 rounded-2xl bg-brand px-8 text-lg font-semibold text-white shadow-[0_14px_30px_rgba(51,70,224,0.35)] transition hover:-translate-y-0.5 hover:bg-brand-dark disabled:opacity-60"
      >
        {t("Start exam")}<Icon name="arrow" size={20} />
      </SubmitButton>
      {state?.error ? <FormMessage state={state} /> : null}
    </form>
  );
}
