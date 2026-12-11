"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/client-bits";
import { Icon } from "@/components/icons";
import { getCertificate } from "@/app/account/actions";

export function CertificateButton({ attemptId, label }: { attemptId: string; label: string }) {
  const [state, formAction] = useActionState(getCertificate, undefined);
  return (
    <form action={formAction} className="flex flex-col gap-2">
      <input type="hidden" name="attempt_id" value={attemptId} />
      <SubmitButton pendingText="…" className="inline-flex h-11 items-center gap-2 self-start rounded-xl bg-marker px-5 font-semibold text-night transition hover:-translate-y-0.5">
        <Icon name="award" size={18} />
        {label}
      </SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
