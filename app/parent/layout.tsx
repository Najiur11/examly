import { AppShell } from "@/components/app-shell";
import { navFor } from "@/lib/nav";

export default function ParentLayout({ children }: LayoutProps<"/parent">) {
  return (
    <AppShell role="parent" items={navFor("parent")}>
      {children}
    </AppShell>
  );
}
