"use client";

import { useActionState } from "react";
import Link from "next/link";
import { signup } from "@/app/auth/actions";
import { AuthShell, Field, FormMessage, primaryButton } from "@/components/auth-shell";

const roles = [
  { value: "teacher", title: "I’m a teacher", note: "Create classes and exams" },
  { value: "student", title: "I’m a student", note: "Join classes and take exams" },
];

export default function SignupPage() {
  const [state, formAction, pending] = useActionState(signup, undefined);

  return (
    <AuthShell title="Create your account" subtitle="It’s free. Pick how you’ll use Examly.">
      <form action={formAction} className="flex flex-col gap-5">
        <fieldset className="grid grid-cols-2 gap-3">
          <legend className="mb-2 text-sm font-semibold">I am signing up as</legend>
          {roles.map((r, i) => (
            <label
              key={r.value}
              className="flex cursor-pointer flex-col gap-1 rounded-2xl border-[1.5px] border-line p-4 transition has-checked:border-brand has-checked:bg-brand/5 has-focus-visible:ring-4 has-focus-visible:ring-brand/15"
            >
              <input
                type="radio"
                name="role"
                value={r.value}
                defaultChecked={i === 0}
                className="sr-only"
              />
              <span className="font-semibold">{r.title}</span>
              <span className="text-sm text-muted">{r.note}</span>
            </label>
          ))}
        </fieldset>
        <Field label="Full name" name="full_name" autoComplete="name" />
        <Field label="Email" name="email" type="email" autoComplete="email" />
        <Field label="Password (8+ characters)" name="password" type="password" autoComplete="new-password" />
        <FormMessage error={state?.error} message={state?.message} />
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? "Creating account…" : "Create account"}
        </button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-brand hover:underline">
          Log in
        </Link>
      </p>
    </AuthShell>
  );
}
