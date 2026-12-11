import { AppShell } from "@/components/app-shell";
import { navFor } from "@/lib/nav";

export default function TeacherLayout({ children }: LayoutProps<"/teacher">) {
  return (
    <AppShell role="teacher" items={navFor("teacher")}>
      {children}
    </AppShell>
  );
}
