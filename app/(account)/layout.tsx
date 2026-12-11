import { Suspense, type ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { Loading } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { navFor } from "@/lib/nav";

// Pages every account type shares (settings, notifications), shown in that user's own shell
export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<Loading />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

async function Shell({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  return (
    <AppShell role={user.role} items={navFor(user.role)}>
      {children}
    </AppShell>
  );
}
