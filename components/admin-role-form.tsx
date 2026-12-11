"use client";

import { useT } from "@/components/i18n";
import { useActionState } from "react";
import { adminSetRole } from "@/app/admin/actions";

export function RoleSelect({ userId, role, self }: { userId: string; role: string; self: boolean }) {
  const t = useT();
  const [state, formAction] = useActionState(adminSetRole, undefined);
  return (
    <form action={formAction} className="flex items-center gap-2">
      <input type="hidden" name="user_id" value={userId} />
      <select
        name="role"
        defaultValue={role}
        disabled={self}
        aria-label={t("Account type")}
        onChange={(e) => {
          if (window.confirm(t("Change this account to {role}?", { role: t(e.target.value === "admin" ? "Admin" : e.target.value === "teacher" ? "Teacher" : e.target.value === "parent" ? "Parent" : "Student") }))) e.currentTarget.form?.requestSubmit();
          else e.currentTarget.value = role;
        }}
        className="h-9 rounded-lg border-[1.5px] border-line bg-surface px-2 text-sm disabled:opacity-60"
      >
        {["student", "teacher", "parent", "admin"].map((r) => (
          <option key={r} value={r}>
            {r[0].toUpperCase() + r.slice(1)}
          </option>
        ))}
      </select>
      {state?.error ? <span className="text-xs text-wrong">{state.error}</span> : state?.ok ? <span className="text-xs text-correct">✓</span> : null}
    </form>
  );
}
