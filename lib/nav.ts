import type { NavItem } from "@/components/side-nav";
import type { Role } from "@/lib/auth-types";

// Sidebar links for each account type (labels are translated by the shell)
export function navFor(role: Role): NavItem[] {
  switch (role) {
    case "teacher":
      return [
        { href: "/teacher", label: "Overview", icon: "home", exact: true },
        { href: "/teacher/classes", label: "Classes", icon: "classes" },
        { href: "/teacher/questions", label: "Question bank", icon: "questions" },
        { href: "/teacher/exams", label: "Exams", icon: "exams" },
        { href: "/teacher/api", label: "API keys", icon: "key" },
      ];
    case "parent":
      return [{ href: "/parent", label: "Children", icon: "users", exact: true }];
    case "admin":
      return [
        { href: "/admin", label: "Overview", icon: "home", exact: true },
        { href: "/admin/institutes", label: "Institutes", icon: "building" },
        { href: "/admin/users", label: "Users", icon: "users" },
        { href: "/admin/ai", label: "AI settings", icon: "key" },
        { href: "/admin/classes", label: "Classes", icon: "classes" },
        { href: "/admin/activity", label: "Activity", icon: "clock" },
      ];
    default:
      return [
        { href: "/student", label: "Dashboard", icon: "home", exact: true },
        { href: "/student/progress", label: "My progress", icon: "chart" },
      ];
  }
}
