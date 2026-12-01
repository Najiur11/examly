import { AppShell } from "@/components/app-shell";
import type { NavItem } from "@/components/side-nav";

const items: NavItem[] = [
  { href: "/teacher", label: "Overview", icon: "home", exact: true },
  { href: "/teacher/classes", label: "Classes", icon: "classes" },
  { href: "/teacher/questions", label: "Question bank", icon: "questions" },
  { href: "/teacher/exams", label: "Exams", icon: "exams" },
];

export default function TeacherLayout({ children }: LayoutProps<"/teacher">) {
  return (
    <AppShell role="teacher" items={items}>
      {children}
    </AppShell>
  );
}
