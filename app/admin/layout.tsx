import { AppShell } from "@/components/app-shell";
import { navFor } from "@/lib/nav";

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <AppShell role="admin" items={navFor("admin")}>
      {children}
    </AppShell>
  );
}
