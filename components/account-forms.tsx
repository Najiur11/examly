"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/client-bits";
import { btn, inputClass } from "@/components/ui";
import { useT } from "@/components/i18n";
import { chooseRole, linkChild, saveSettings, unlinkParent } from "@/app/account/actions";

export function SettingsForm({ name, optOut }: { name: string; optOut: boolean }) {
  const t = useT();
  const [state, formAction] = useActionState(saveSettings, undefined);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <label className="flex flex-col gap-2 text-sm font-semibold">
        {t("Your name")}
        <input name="full_name" required maxLength={120} defaultValue={name} className={inputClass} />
      </label>
      <label className="flex cursor-pointer items-center gap-3 text-sm">
        <input type="checkbox" name="email_opt_out" defaultChecked={optOut} className="h-5 w-5 accent-brand" />
        {t("Don’t send me emails")}
      </label>
      <FormMessage state={state} />
      <SubmitButton pendingText="…" className={`${btn.primary} self-start`}>
        {t("Save")}
      </SubmitButton>
    </form>
  );
}

export function RoleChooser() {
  const t = useT();
  const [state, formAction] = useActionState(chooseRole, undefined);
  return (
    <form action={formAction} className="flex flex-col gap-3">
      {(
        [
          ["teacher", t("I’m a teacher"), t("Create classes, write questions, run exams and mark them.")],
          ["student", t("I’m a student"), t("Join your teacher’s class and take exams.")],
          ["parent", t("I’m a parent"), t("Follow your child’s exams and results.")],
        ] as const
      ).map(([value, label, hint]) => (
        <button
          key={value}
          type="submit"
          name="role"
          value={value}
          className="flex flex-col items-start rounded-2xl border-2 border-line bg-surface p-5 text-start transition hover:border-brand"
        >
          <span className="font-display text-lg font-bold">{label}</span>
          <span className="text-sm text-muted">{hint}</span>
        </button>
      ))}
      <div className="flex flex-col gap-3 rounded-2xl border-2 border-line bg-surface p-5">
        <span className="font-display text-lg font-bold">{t("I’m starting an institute")}</span>
        <span className="-mt-2 text-sm text-muted">{t("For a school, college or coaching centre. You become its admin.")}</span>
        <label className="sr-only" htmlFor="welcome-institute">
          {t("Institute name")}</label>
        <input id="welcome-institute" name="institute_name" maxLength={120} placeholder={t("Institute name")} className={inputClass} />
        <button type="submit" name="role" value="institute" className={`${btn.primary} self-start`}>
          {t("Create institute")}</button>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

export function LinkChildForm() {
  const t = useT();
  const [state, formAction] = useActionState(linkChild, undefined);
  return (
    <form action={formAction} className="flex flex-col gap-3" key={state?.at ?? 0}>
      <label htmlFor="child-code" className="text-sm font-semibold">
        {t("Your child’s parent code")}</label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input id="child-code" name="code" required maxLength={12} placeholder="e.g. 7F3A9C21" className={`${inputClass} font-mono tracking-[0.2em] uppercase`} />
        <SubmitButton pendingText={t("Linking…")} className={`${btn.primary} shrink-0`}>
          {t("Add child")}</SubmitButton>
      </div>
      <p className="text-xs text-muted">{t("Your child finds this code in their Settings, under “Parent access”.")}</p>
      <FormMessage state={state} />
    </form>
  );
}

export function UnlinkButton({ otherId, label }: { otherId: string; label: string }) {
  const [state, formAction] = useActionState(unlinkParent, undefined);
  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (!window.confirm("Remove this link?")) e.preventDefault();
      }}
    >
      <input type="hidden" name="other_id" value={otherId} />
      <button type="submit" className="text-xs font-semibold text-wrong hover:underline">
        {label}
      </button>
      {state?.error ? <span className="ms-2 text-xs text-wrong">{state.error}</span> : null}
    </form>
  );
}
