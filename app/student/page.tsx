import { Suspense } from "react";
import { requireRole } from "@/lib/auth";
import { DashboardShell, DashboardLoading, RoleBadge } from "@/components/dashboard-shell";

export default function StudentPage() {
  return (
    <DashboardShell>
      <Suspense fallback={<DashboardLoading />}>
        <StudentHome />
      </Suspense>
    </DashboardShell>
  );
}

async function StudentHome() {
  const user = await requireRole("student");

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-4xl font-bold tracking-tight">
          Welcome, {user.fullName || "student"}
        </h1>
        <RoleBadge role="student" />
      </div>
      <section className="rounded-3xl border border-line bg-white p-8">
        <h2 className="font-display text-2xl font-bold">Your exams</h2>
        <p className="mt-2 text-muted">
          You haven’t joined a class yet. Joining with a class code is coming in the next step.
        </p>
      </section>
    </div>
  );
}
