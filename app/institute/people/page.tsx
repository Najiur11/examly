import { getT } from "@/lib/i18n-server";
import { Suspense } from "react";
import { loadInstituteAdmin } from "@/lib/institute-admin";
import { Badge, Card, EmptyState, Loading, btn, inputClass } from "@/components/ui";
import { ActionButton, LocalTime } from "@/components/client-bits";
import { InstituteHeader } from "@/components/institute-header";
import { setMember } from "../actions";

export default function PeoplePage({ searchParams }: PageProps<"/institute/people">) {
  return (
    <Suspense fallback={<Loading />}>
      <People searchParams={searchParams} />
    </Suspense>
  );
}

type Person = { user_id: string; full_name: string; email: string | null; role: string; status: string; joined_at: string; classes: number; exams: number };

async function People({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = await getT();
  const { user, institute, supabase } = await loadInstituteAdmin();
  const q = String((await searchParams).q ?? "").trim().toLowerCase();
  const { data } = await supabase.rpc("institute_people", { p_inst: institute.id });
  const all = (data ?? []) as Person[];
  const match = (p: Person) => !q || p.full_name.toLowerCase().includes(q) || (p.email ?? "").toLowerCase().includes(q);
  const pending = all.filter((p) => p.status === "pending");
  const staff = all.filter((p) => p.status === "approved" && p.role !== "student" && match(p));
  const students = all.filter((p) => p.role === "student" && match(p));
  const f = (p: Person) => ({ institute_id: institute.id, user_id: p.user_id });

  const who = (p: Person) => (
    <span className="min-w-0">
      <span className="block truncate font-semibold">{p.full_name || t("Unnamed")}</span>
      <span className="block truncate text-xs text-muted">{p.email}</span>
    </span>
  );

  return (
    <div className="flex flex-col gap-8">
      <InstituteHeader name={institute.name} logoUrl={institute.logoUrl} pending={pending.length} subtitle={t("Approve teachers, make admins, and remove people who have left.")} />

      {pending.length > 0 ? (
        <Card className="border-marker/60">
          <h2 className="font-display text-xl font-bold">{t("Waiting for approval")}</h2>
          <p className="mt-1 text-sm text-muted">{t("These teachers used your teacher code. Approve only people you know.")}</p>
          <ul className="mt-3 flex flex-col divide-y divide-line">
            {pending.map((p) => (
              <li key={p.user_id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                {who(p)}
                <span className="flex flex-wrap items-start gap-2">
                  <ActionButton action={setMember} fields={{ ...f(p), action: "approve" }} label={t("Approve")} pendingLabel="…" icon="check" className={btn.primary} />
                  <ActionButton action={setMember} fields={{ ...f(p), action: "remove" }} label={t("Decline")} pendingLabel="…" confirmText={t("Decline {name}?", { name: p.full_name })} className={btn.danger} />
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <form className="flex max-w-xl gap-2" role="search">
        <label htmlFor="people-search" className="sr-only">
          {t("Search by name or email")}</label>
        <input id="people-search" name="q" defaultValue={q} placeholder={t("Search by name or email")} className={inputClass} />
        <button type="submit" className={btn.primary}>
          {t("Search")}</button>
      </form>

      <Card>
        <h2 className="font-display text-xl font-bold">{t("Teachers (")}{staff.length})</h2>
        {staff.length === 0 ? (
          <p className="mt-2 text-sm text-muted">{t("No teachers")}{q ? t(" match your search") : ""}.</p>
        ) : (
          <ul className="mt-3 flex flex-col divide-y divide-line">
            {staff.map((p) => (
              <li key={p.user_id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <span className="flex min-w-0 items-center gap-3">
                  {who(p)}
                  {p.role === "admin" ? <Badge tone="blue">{t("Admin")}</Badge> : null}
                  {p.user_id === user.id ? <Badge tone="gray">{t("You")}</Badge> : null}
                </span>
                <span className="flex flex-wrap items-center gap-3">
                  <span className="text-xs text-muted tabular-nums">
                    {t("{a} classes · {b} exams", { a: p.classes, b: p.exams })}
                  </span>
                  {p.user_id === user.id ? null : p.role === "admin" ? (
                    <ActionButton action={setMember} fields={{ ...f(p), action: "make_teacher" }} label={t("Remove admin")} pendingLabel="…" confirmText={t("{name} stops being an admin. Continue?", { name: p.full_name })} className={btn.secondary} />
                  ) : (
                    <ActionButton action={setMember} fields={{ ...f(p), action: "make_admin" }} label={t("Make admin")} pendingLabel="…" confirmText={t("{name} will be able to manage the whole institute. Continue?", { name: p.full_name })} className={btn.secondary} />
                  )}
                  {p.user_id === user.id ? null : (
                    <ActionButton
                      action={setMember}
                      fields={{ ...f(p), action: "remove" }}
                      label={t("Remove")}
                      pendingLabel="…"
                      icon="trash"
                      confirmText={t("Remove {name} from {inst}? Their classes and exams stay, but they can’t create new ones here.", { name: p.full_name, inst: institute.name })}
                      className={btn.danger}
                    />
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <h2 className="font-display text-xl font-bold">{t("Students (")}{students.length})</h2>
        {students.length === 0 ? (
          q ? (
            <p className="mt-2 text-sm text-muted">{t("No students match your search.")}</p>
          ) : (
            <EmptyState icon="users" title={t("No students yet")} text={t("Share the student code from the Overview tab. Students who join any class here appear too.")} />
          )
        ) : (
          <ul className="mt-3 flex flex-col divide-y divide-line">
            {students.map((p) => (
              <li key={p.user_id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                {who(p)}
                <span className="flex flex-wrap items-center gap-3">
                  <span className="text-xs text-muted tabular-nums">
                    {p.classes} {t("classes ·")}{" "}{p.exams} {t("exams taken · joined")}{" "}<LocalTime iso={p.joined_at} withTime={false} />
                  </span>
                  <ActionButton
                    action={setMember}
                    fields={{ ...f(p), action: "remove" }}
                    label={t("Remove")}
                    pendingLabel="…"
                    icon="trash"
                    confirmText={t("Remove {name}? They leave every class at {inst}. Their past results are kept.", { name: p.full_name, inst: institute.name })}
                    className={btn.danger}
                  />
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
