"use client";

import { useActionState } from "react";
import Link from "next/link";
import { login } from "@/app/auth/actions";
import { AuthShell, Field, FormMessage, primaryButton } from "@/components/auth-shell";

export default function LoginPage() {
  const [state, formAction, pending] = useActionState(login, undefined);

  return (
    <AuthShell title="Welcome back" subtitle="Log in to your Examly account.">
      <form action={formAction} className="flex flex-col gap-5">
        <Field label="Email" name="email" type="email" autoComplete="email" />
        <Field label="Password" name="password" type="password" autoComplete="current-password" />
        <FormMessage error={state?.error} message={state?.message} />
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? "Logging in…" : "Log in"}
        </button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        New to Examly?{" "}
        <Link href="/signup" className="font-semibold text-brand hover:underline">
          Create an account
        </Link>
      </p>
    </AuthShell>
  );
}
