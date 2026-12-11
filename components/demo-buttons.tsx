"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { demoLogin } from "@/app/auth/actions";
import { useT } from "@/components/i18n";
import { Icon, type IconName } from "@/components/icons";

const ROLES: { role: "teacher" | "student" | "parent"; label: string; icon: IconName }[] = [
  { role: "teacher", label: "Teacher", icon: "classes" },
  { role: "student", label: "Student", icon: "exams" },
  { role: "parent", label: "Parent", icon: "users" },
];

function RoleButton({ role, label, icon, dark }: { role: string; label: string; icon: IconName; dark: boolean }) {
  const { pending, data } = useFormStatus();
  const mine = pending && data?.get("role") === role;
  const t = useT();
  return (
    <button
      type="submit"
      name="role"
      value={role}
      disabled={pending}
      className={`flex h-12 flex-1 items-center justify-center gap-2 rounded-xl border-[1.5px] px-3 text-sm font-semibold transition disabled:opacity-60 ${
        dark ? "border-white/20 bg-white/10 text-white hover:bg-white/20" : "border-line bg-surface hover:border-ink"
      }`}
    >
      <Icon name={icon} size={18} />
      {mine ? t("Opening…") : t(label)}
    </button>
  );
}

// "Try the demo": one click signs in as a sample teacher, student or parent
export function DemoButtons({ dark = false }: { dark?: boolean }) {
  const t = useT();
  const [state, action] = useActionState(demoLogin, undefined);
  return (
    <form action={action} className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {ROLES.map((r) => (
          <RoleButton key={r.role} {...r} dark={dark} />
        ))}
      </div>
      {state?.error ? (
        <p role="alert" className={`text-sm ${dark ? "text-marker" : "text-wrong"}`}>
          {state.error}
        </p>
      ) : (
        <p className={`text-xs ${dark ? "text-white/60" : "text-muted"}`}>{t("No sign-up needed. Sample data resets every few hours.")}</p>
      )}
    </form>
  );
}
