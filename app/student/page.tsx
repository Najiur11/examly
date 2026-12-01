import { Suspense } from "react";
import { requireRole } from "@/lib/auth";
import { Card, EmptyState, Loading, PageHeader } from "@/components/ui";

export default function StudentPage() {
  return (
    <Suspense fallback={<Loading />}>
      <StudentHome />
    </Suspense>
  );
}

async function StudentHome() {
  const user = await requireRole("student");
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={`Welcome, ${user.fullName || "student"}`} subtitle="Your classes and exams will appear here." />
      <Card>
        <EmptyState
          icon="classes"
          title="No classes yet"
          text="Joining a class with your teacher’s code is coming in the next step."
        />
      </Card>
    </div>
  );
}
