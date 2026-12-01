import type { ReactNode } from "react";
import { Logo } from "@/components/logo";
import { logout } from "@/app/auth/actions";

export function DashboardShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
          <Logo />
          <form action={logout}>
            <button
              type="submit"
              className="h-11 rounded-xl border-[1.5px] border-line px-4 text-sm font-semibold transition hover:border-ink"
            >
              Log out
            </button>
          </form>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">{children}</main>
    </div>
  );
}

export function DashboardLoading() {
  return <p className="text-muted">Loading your dashboard…</p>;
}

export function RoleBadge({ role }: { role: "teacher" | "student" }) {
  const style =
    role === "teacher" ? "bg-brand text-white" : "bg-marker text-ink";
  return (
    <span className={`rounded-full px-3 py-1 text-sm font-semibold ${style}`}>
      {role === "teacher" ? "Teacher" : "Student"}
    </span>
  );
}
