import { getT } from "@/lib/i18n-server";
import type { ReactNode } from "react";
import { Logo } from "@/components/logo";
import { logout } from "@/app/auth/actions";

export async function DashboardShell({ children }: { children: ReactNode }) {
  const t = await getT();
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
          <Logo />
          <form action={logout}>
            <button
              type="submit"
              className="h-11 rounded-xl border-[1.5px] border-line px-4 text-sm font-semibold transition hover:border-ink"
            >
              {t("Log out")}</button>
          </form>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">{children}</main>
    </div>
  );
}

export async function DashboardLoading() {
  const t = await getT();
  return <p className="text-muted">{t("Loading your dashboard…")}</p>;
}

export async function RoleBadge({ role }: { role: "teacher" | "student" }) {
  const t = await getT();
  const style =
    role === "teacher" ? "bg-brand text-white" : "bg-marker text-night";
  return (
    <span className={`rounded-full px-3 py-1 text-sm font-semibold ${style}`}>
      {role === "teacher" ? t("Teacher") : t("Student")}
    </span>
  );
}
