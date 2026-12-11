import { getT } from "@/lib/i18n-server";
import { Suspense } from "react";
import { cookies } from "next/headers";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import { Card, Loading, PageHeader, inputClass, btn } from "@/components/ui";
import { LocalTime } from "@/components/client-bits";
import { RoleSelect } from "@/components/admin-role-form";

export default function AdminUsersPage({ searchParams }: PageProps<"/admin/users">) {
  return (
    <Suspense fallback={<Loading />}>
      <Users searchParams={searchParams} />
    </Suspense>
  );
}

async function Users({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = await getT();
  const me = await requireRole("admin");
  const q = String((await searchParams).q ?? "").trim();
  const supabase = createClient(await cookies());
  const { data } = await supabase.rpc("admin_users", { p_search: q || null });
  const users = (data ?? []) as { id: string; full_name: string; email: string | null; role: string; created_at: string; classes: number; exams: number; attempts: number }[];
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t("Users")} subtitle={`${users.length}${users.length === 500 ? "+" : ""} accounts${q ? ` matching “${q}”` : ""}`} />
      <form className="flex max-w-xl gap-2" role="search">
        <label htmlFor="user-search" className="sr-only">
          {t("Search by name or email")}</label>
        <input id="user-search" name="q" defaultValue={q} placeholder={t("Search by name or email")} className={inputClass} />
        <button type="submit" className={btn.primary}>
          {t("Search")}</button>
      </form>
      <Card>
        <div className="-mx-5 overflow-x-auto sm:-mx-7">
          <table className="w-full min-w-[720px] text-start text-sm">
            <thead>
              <tr className="border-b border-line text-xs font-semibold tracking-wide text-muted uppercase">
                <th scope="col" className="px-5 py-3 sm:px-7">{t("Name")}</th>
                <th scope="col" className="px-3 py-3">{t("Type")}</th>
                <th scope="col" className="px-3 py-3 text-end">{t("Classes")}</th>
                <th scope="col" className="px-3 py-3 text-end">{t("Exams made")}</th>
                <th scope="col" className="px-3 py-3 text-end">{t("Exams taken")}</th>
                <th scope="col" className="px-5 py-3 sm:px-7">{t("Joined")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-5 py-3 sm:px-7">
                    <span className="block font-semibold">{u.full_name || "—"}</span>
                    <span className="block text-xs text-muted">{u.email}</span>
                  </td>
                  <td className="px-3 py-3">
                    <RoleSelect userId={u.id} role={u.role} self={u.id === me.id} />
                  </td>
                  <td className="px-3 py-3 text-end tabular-nums">{u.classes}</td>
                  <td className="px-3 py-3 text-end tabular-nums">{u.exams}</td>
                  <td className="px-3 py-3 text-end tabular-nums">{u.attempts}</td>
                  <td className="px-5 py-3 whitespace-nowrap sm:px-7">
                    <LocalTime iso={u.created_at} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
