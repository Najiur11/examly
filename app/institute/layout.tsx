import { AppShell } from "@/components/app-shell";
import { navFor } from "@/lib/nav";

export default function InstituteLayout({ children }: LayoutProps<"/institute">) {
  return (
    <AppShell role="teacher" items={navFor("teacher")}>
      {children}
    </AppShell>
  );
}
