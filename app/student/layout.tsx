import { AppShell } from "@/components/app-shell";
import { navFor } from "@/lib/nav";

export default function StudentLayout({ children }: LayoutProps<"/student">) {
  return (
    <AppShell role="student" items={navFor("student")}>
      {children}
    </AppShell>
  );
}
