import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { Logo } from "@/components/logo";
import { SideNav, type NavItem } from "@/components/side-nav";
import { Icon } from "@/components/icons";
import { logout } from "@/app/auth/actions";
import { SkipLink, TextSizeControl, ThemeToggle } from "@/components/a11y";
import { LangSwitch } from "@/components/i18n";
import { NotificationBell } from "@/components/notification-bell";
import { getT } from "@/lib/i18n-server";
import { isDemoUser } from "@/lib/demo";
import { homeFor, roleLabel, type Role } from "@/lib/auth-types";
import { getInstituteContext } from "@/lib/institute";
import { InstituteLogo, InstituteSwitcher } from "@/components/institute";

const roleColor: Record<Role, string> = {
  teacher: "bg-brand text-white",
  student: "bg-marker text-night",
  parent: "bg-correct text-white",
  admin: "bg-night text-white",
};

// Full-width app layout: sidebar on laptops/desktops, top bar + scrollable tabs on phones.
// Reads the language cookie, so it renders inside its own Suspense boundary.
export function AppShell(props: { role: Role; items: NavItem[]; children: ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-dvh flex-1" />}>
      <Shell {...props} />
    </Suspense>
  );
}

async function Shell({ role, items, children }: { role: Role; items: NavItem[]; children: ReactNode }) {
  await connection();
  const [t, demo] = await Promise.all([getT(), isDemoUser()]);
  // Teachers and students work inside an institute: show it, and let them switch
  const inInstitute = role === "teacher" || role === "student";
  const ctx = inInstitute ? await getInstituteContext() : null;
  const approved = (ctx?.memberships ?? []).filter((m) => m.status === "approved" && !m.suspended);
  const extra: NavItem[] = [];
  if (ctx?.isAdmin) extra.push({ href: "/institute", label: t("Institute admin"), icon: "building" });
  if (inInstitute) extra.push({ href: "/join", label: t("My institutes"), icon: "building" });
  const navItems = [
    ...[...items, ...extra].map((i) => ({ ...i, label: t(i.label) })),
    { href: "/settings", label: t("Settings"), icon: "settings" as const },
  ];
  const prefs = (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-muted">{t("Text size")}</span>
        <TextSizeControl />
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-muted">{t("Theme")}</span>
        <ThemeToggle labels={{ light: t("Light"), dark: t("Dark"), system: t("Auto") }} />
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-muted">{t("Language")}</span>
        <LangSwitch />
      </div>
    </div>
  );

  return (
    <>
      <div className="flex min-h-dvh flex-1 flex-col lg:flex-row">
        <SkipLink label={t("Skip to main content")} />
        <aside className="sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur lg:h-dvh lg:w-64 lg:shrink-0 lg:border-e lg:border-b-0 print:hidden">
          <div className="flex h-full flex-col">
            <div className="flex items-center justify-between gap-2 px-4 py-3 sm:px-6 lg:px-5 lg:py-6">
              <Logo href={homeFor(role)} />
              <span className="flex shrink-0 items-center gap-1">
                <NotificationBell />
                {/* On phones the badge fits next to the bell; on the narrow sidebar it gets its own line */}
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap lg:hidden ${roleColor[role]}`}>{t(roleLabel[role])}</span>
              </span>
            </div>
            <div className="-mt-3 mb-3 hidden px-5 lg:block">
              <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${roleColor[role]}`}>{t(roleLabel[role])}</span>
            </div>
            {ctx?.current ? (
              <div className="mx-4 mb-3 flex items-center gap-3 rounded-2xl border border-line bg-paper p-3 sm:mx-6 lg:mx-4">
                <InstituteLogo name={ctx.current.name} url={ctx.current.logoUrl} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm leading-tight font-bold" title={ctx.current.name}>
                    {ctx.current.name}
                  </p>
                  {approved.length > 1 ? (
                    <div className="mt-1">
                      <InstituteSwitcher options={approved.map((m) => ({ id: m.id, name: m.name }))} currentId={ctx.current.id} />
                    </div>
                  ) : (
                    <p className="text-xs text-muted">{t(ctx.current.role === "admin" ? "Admin" : ctx.current.role === "teacher" ? "Teacher" : "Student")}</p>
                  )}
                </div>
              </div>
            ) : null}
            <Suspense fallback={<div className="h-12 lg:flex-1" />}>
              <SideNav items={navItems} />
            </Suspense>
            <div className="hidden px-5 pt-4 lg:block">{prefs}</div>
            <form action={logout} className="hidden p-4 lg:block">
              <button
                type="submit"
                className="flex h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-muted transition hover:bg-mist hover:text-ink"
              >
                <Icon name="logout" size={18} />
                {t("Log out")}
              </button>
            </form>
          </div>
        </aside>
        <main id="main" tabIndex={-1} className="w-full min-w-0 flex-1 px-4 py-6 outline-none sm:px-6 sm:py-8 lg:px-10 lg:py-10 2xl:px-14 print:p-0">
          {demo ? (
            <p role="note" className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border-[1.5px] border-marker/60 bg-marker/10 px-4 py-3 text-sm print:hidden">
              <span className="font-semibold">{t("You’re using the demo.")}</span>
              <span className="text-muted">{t("Everyone shares these accounts, and all changes are reset every few hours.")}</span>
              <a href="/signup" className="font-semibold text-brand hover:underline">
                {t("Create your own free account →")}
              </a>
            </p>
          ) : null}
          <div className="mx-auto w-full max-w-[1400px]">{children}</div>
          <div className="mt-10 max-w-sm lg:hidden print:hidden">{prefs}</div>
          <form action={logout} className="mt-6 lg:hidden print:hidden">
            <button type="submit" className="flex items-center gap-2 text-sm font-semibold text-muted">
              <Icon name="logout" size={16} />
              {t("Log out")}
            </button>
          </form>
        </main>
      </div>
    </>
  );
}
