"use client";

import { useT } from "@/components/i18n";
import { useActionState, useState } from "react";
import Link from "next/link";
import { signup } from "@/app/auth/actions";
import { GoogleButton } from "@/components/google-button";
import { AuthShell, Field, FormMessage, primaryButton } from "@/components/auth-shell";

const roles = [
  { value: "institute", title: "Institute", note: "School, college, coaching" },
  { value: "teacher", title: "Teacher", note: "Make classes and exams" },
  { value: "student", title: "Student", note: "Join classes, take exams" },
  { value: "parent", title: "Parent", note: "Follow my child’s results" },
];

export default function SignupPage() {
  const t = useT();
  const [state, formAction, pending] = useActionState(signup, undefined);
  const [role, setRole] = useState("teacher");

  return (
    <AuthShell title={t("Create your account")} subtitle={t("It’s free. Pick how you’ll use Examly.")}>
      <form action={formAction} className="flex flex-col gap-5">
        <fieldset className="grid grid-cols-2 gap-2">
          <legend className="mb-2 text-sm font-semibold">{t("I am signing up as")}</legend>
          {roles.map((r) => (
            <label
              key={r.value}
              className="flex cursor-pointer flex-col gap-0.5 rounded-xl border-[1.5px] border-line px-3 py-2.5 transition has-checked:border-brand has-checked:bg-brand/5 has-focus-visible:ring-4 has-focus-visible:ring-brand/15"
            >
              <input
                type="radio"
                name="role"
                value={r.value}
                checked={role === r.value}
                onChange={() => setRole(r.value)}
                className="sr-only"
              />
              <span className="text-sm leading-snug font-semibold">{t(r.title)}</span>
              <span className="text-xs leading-snug text-muted">{t(r.note)}</span>
            </label>
          ))}
        </fieldset>
        {role === "institute" ? (
          <>
            <Field label={t("Institute name")} name="institute_name" autoComplete="organization" />
            <p className="-mt-3 text-xs text-muted">{t("You become the institute’s admin and can teach there too. Teachers and students join with codes you share.")}</p>
          </>
        ) : null}
        <Field label={role === "institute" ? t("Your full name") : t("Full name")} name="full_name" autoComplete="name" />
        <Field label={t("Email")} name="email" type="email" autoComplete="email" />
        <Field label={t("Password (8+ characters)")} name="password" type="password" autoComplete="new-password" />
        <FormMessage error={state?.error} message={state?.message} />
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? t("Creating account…") : t("Create account")}
        </button>
      </form>
      <div className="my-5 flex items-center gap-3 text-xs font-semibold text-muted">
        <span className="h-px flex-1 bg-line" />
        {t("or")}
        <span className="h-px flex-1 bg-line" />
      </div>
      <GoogleButton label={t("Sign up with Google")} />
      <p className="mt-6 text-center text-sm text-muted">
        {t("Already have an account?")}{" "}
        <Link href="/login" className="font-semibold text-brand hover:underline">
          {t("Log in")}</Link>
      </p>
    </AuthShell>
  );
}
