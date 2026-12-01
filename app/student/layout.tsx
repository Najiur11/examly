import { AppShell } from "@/components/app-shell";
import type { NavItem } from "@/components/side-nav";

const items: NavItem[] = [{ href: "/student", label: "Dashboard", icon: "home", exact: true }];

export default function StudentLayout({ children }: LayoutProps<"/student">) {
  return (
    <AppShell role="student" items={items}>
      {children}
    </AppShell>
  );
}
