import { getT } from "@/lib/i18n-server";
import { Suspense } from "react";
import Link from "next/link";
import { cookies } from "next/headers";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import { Card, EmptyState, Loading, PageHeader } from "@/components/ui";
import { LinkChildForm } from "@/components/account-forms";

export default function ParentPage() {
  return (
    <Suspense fallback={<Loading />}>
      <ParentHome />
    </Suspense>
  );
}

async function ParentHome() {
  const t = await getT();
  const user = await requireRole("parent");
  const supabase = createClient(await cookies());
  const { data } = await supabase.from("parent_links").select("student_id, profiles!parent_links_student_id_fkey(full_name)").eq("parent_id", user.id);
  const children = ((data ?? []) as { student_id: string; profiles: { full_name: string } | { full_name: string }[] | null }[]).map((l) => {
    const p = Array.isArray(l.profiles) ? l.profiles[0] : l.profiles;
    return { id: l.student_id, name: p?.full_name || t("Student") };
  });

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={user.fullName ? t("Hi, {name}", { name: user.fullName }) : t("Hi there")} subtitle={t("Follow your children’s exams and published results.")} />
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[1fr_400px]">
        <Card>
          <h2 className="mb-4 font-display text-xl font-bold">{t("Children")}</h2>
          {children.length === 0 ? (
            <EmptyState icon="users" title={t("No children linked yet")} text={t("Ask your child for their parent code (in their Settings) and add it on the right.")} />
          ) : (
            <ul className="flex flex-col gap-2">
              {children.map((c) => (
                <li key={c.id}>
                  <Link href={`/parent/${c.id}`} className="flex items-center gap-3 rounded-2xl bg-paper p-4 transition hover:bg-mist">
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-correct font-bold text-white">{c.name.charAt(0).toUpperCase()}</span>
                    <span className="flex-1 font-semibold">{c.name}</span>
                    <span className="text-sm font-semibold text-brand">{t("See results →")}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <h2 className="mb-4 font-display text-xl font-bold">{t("Add a child")}</h2>
          <LinkChildForm />
        </Card>
      </div>
    </div>
  );
}
