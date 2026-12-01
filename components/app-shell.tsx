import { Suspense, type ReactNode } from "react";
import { Logo } from "@/components/logo";
import { SideNav, type NavItem } from "@/components/side-nav";
import { Icon } from "@/components/icons";
import { logout } from "@/app/auth/actions";

// Full-width app layout: sidebar on laptops/desktops, top bar + scrollable tabs on phones.
export function AppShell({
  role,
  items,
  children,
}: {
  role: "teacher" | "student";
  items: NavItem[];
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col lg:flex-row">
      <aside className="sticky top-0 z-30 border-b border-line bg-white/90 backdrop-blur lg:h-dvh lg:w-64 lg:shrink-0 lg:border-r lg:border-b-0">
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-5 lg:py-6">
            <Logo href={role === "teacher" ? "/teacher" : "/student"} />
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                role === "teacher" ? "bg-brand text-white" : "bg-marker text-ink"
              }`}
            >
              {role === "teacher" ? "Teacher" : "Student"}
            </span>
          </div>
          <Suspense fallback={<div className="h-12 lg:flex-1" />}>
            <SideNav items={items} />
          </Suspense>
          <form action={logout} className="hidden p-4 lg:block">
            <button
              type="submit"
              className="flex h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-muted transition hover:bg-mist hover:text-ink"
            >
              <Icon name="logout" size={18} />
              Log out
            </button>
          </form>
        </div>
      </aside>
      <main className="w-full min-w-0 flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10 2xl:px-14">
        <div className="mx-auto w-full max-w-[1400px]">{children}</div>
        <form action={logout} className="mt-10 lg:hidden">
          <button type="submit" className="flex items-center gap-2 text-sm font-semibold text-muted">
            <Icon name="logout" size={16} />
            Log out
          </button>
        </form>
      </main>
    </div>
  );
}
