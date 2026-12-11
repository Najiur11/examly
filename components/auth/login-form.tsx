"use client";

import { useT } from "@/components/i18n";
import { useActionState } from "react";
import Link from "next/link";
import { login } from "@/app/auth/actions";
import { GoogleButton } from "@/components/google-button";
import { AuthShell, Field, FormMessage, primaryButton } from "@/components/auth-shell";
import { DemoButtons } from "@/components/demo-buttons";

export function LoginForm({ demo }: { demo: boolean }) {
  const t = useT();
  const [state, formAction, pending] = useActionState(login, undefined);

  return (
    <AuthShell title={t("Welcome back")} subtitle={t("Log in to your Examly account.")}>
      <form action={formAction} className="flex flex-col gap-5">
        <Field label={t("Email")} name="email" type="email" autoComplete="email" />
        <Field label={t("Password")} name="password" type="password" autoComplete="current-password" />
        <FormMessage error={state?.error} message={state?.message} />
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? t("Logging in…") : t("Log in")}
        </button>
      </form>
      <div className="my-5 flex items-center gap-3 text-xs font-semibold text-muted">
        <span className="h-px flex-1 bg-line" />
        {t("or")}
        <span className="h-px flex-1 bg-line" />
      </div>
      <GoogleButton />
      <p className="mt-6 text-center text-sm text-muted">
        {t("New to Examly?")}{" "}
        <Link href="/signup" className="font-semibold text-brand hover:underline">
          {t("Create an account")}</Link>
      </p>
      {demo ? (
        <div className="mt-6 rounded-2xl bg-paper p-4">
          <p className="mb-3 text-sm font-semibold">{t("Just looking? Try the demo as a…")}</p>
          <DemoButtons />
        </div>
      ) : null}
    </AuthShell>
  );
}
