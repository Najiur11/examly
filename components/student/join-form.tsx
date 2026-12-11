"use client";

import { useT } from "@/components/i18n";
import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/client-bits";
import { Icon } from "@/components/icons";
import { btn } from "@/components/ui";
import { joinClass } from "@/app/student/actions";

export function JoinClassForm() {
  const t = useT();
  const [state, formAction] = useActionState(joinClass, undefined);
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <label htmlFor="join-code" className="text-sm font-semibold">
        {t("Class code")}</label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          key={state?.at ?? 0}
          id="join-code"
          name="code"
          required
          maxLength={6}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="e.g. 4F9A2C"
          className="h-14 w-full min-w-0 flex-1 rounded-2xl border-[1.5px] border-line bg-surface px-5 font-mono text-2xl font-bold tracking-[0.3em] uppercase outline-none transition placeholder:text-base placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:normal-case focus:border-brand focus:ring-4 focus:ring-brand/15"
        />
        <SubmitButton pendingText={t("Joining…")} className={`${btn.primary} h-14 shrink-0 rounded-2xl px-6 text-base whitespace-nowrap`}>
          {t("Join class")}<Icon name="arrow" size={18} />
        </SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}
