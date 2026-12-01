import { Suspense } from "react";
import { requireRole } from "@/lib/auth";
import { DashboardShell, DashboardLoading, RoleBadge } from "@/components/dashboard-shell";

export default function TeacherPage() {
  return (
    <DashboardShell>
      <Suspense fallback={<DashboardLoading />}>
        <TeacherHome />
      </Suspense>
    </DashboardShell>
  );
}

async function TeacherHome() {
  const user = await requireRole("teacher");

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-4xl font-bold tracking-tight">
          Welcome, {user.fullName || "teacher"}
        </h1>
        <RoleBadge role="teacher" />
      </div>
      <section className="rounded-3xl border border-line bg-white p-8">
        <h2 className="font-display text-2xl font-bold">Your classes</h2>
        <p className="mt-2 text-muted">
          You haven’t created a class yet. Creating classes is the next step we’ll build.
        </p>
      </section>
    </div>
  );
}
