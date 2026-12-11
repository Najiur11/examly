"use server";

import { getT } from "@/lib/i18n-server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { createClient } from "@/utils/supabase/server";
import type { ActionState } from "@/lib/action-types";
import { homeFor } from "@/lib/auth-types";

async function client() {
  const supabase = createClient(await cookies());
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

export type NotificationItem = { id: string; kind: string; title: string; body: string | null; link: string | null; createdAt: string; read: boolean };

// Latest notifications + unread count. Also creates reminders that became due.
export async function pollNotifications(): Promise<{ unread: number; items: NotificationItem[] }> {
  const { supabase } = await client();
  await supabase.rpc("notify_due");
  const [{ data }, { count }] = await Promise.all([
    supabase.from("notifications").select("id, kind, title, body, link, created_at, read_at").order("created_at", { ascending: false }).limit(15),
    supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
  ]);
  return {
    unread: count ?? 0,
    items: ((data ?? []) as { id: string; kind: string; title: string; body: string | null; link: string | null; created_at: string; read_at: string | null }[]).map((n) => ({
      id: n.id,
      kind: n.kind,
      title: n.title,
      body: n.body,
      link: n.link,
      createdAt: n.created_at,
      read: !!n.read_at,
    })),
  };
}

export async function markNotificationsRead(ids?: string[]) {
  const { supabase } = await client();
  let q = supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  if (ids?.length) q = q.in("id", ids);
  await q;
  refresh();
}

export async function saveSettings(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const { supabase, user } = await client();
  const name = String(fd.get("full_name") ?? "").trim();
  if (!name) return { error: t("Please enter your name.") };
  const { error } = await supabase
    .from("profiles")
    .update({ full_name: name.slice(0, 120), email_opt_out: fd.get("email_opt_out") === "on" })
    .eq("id", user.id);
  if (error) return { error: t("Couldn’t save.") };
  refresh();
  return { ok: t("Saved."), at: Date.now() };
}

// Google sign-in: pick the account type once
export async function chooseRole(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const { supabase } = await client();
  const role = String(fd.get("role") ?? "");
  if (role === "institute") {
    const name = String(fd.get("institute_name") ?? "").trim();
    if (name.length < 2 || name.length > 120) return { error: t("Enter the institute’s name first.") };
    const { error } = await supabase.rpc("choose_role", { p_role: "teacher" });
    if (error) return { error: t(error.message ?? "") };
    const { error: e2 } = await supabase.rpc("create_institute", { p_name: name });
    if (e2) return { error: e2.message };
    redirect("/institute");
  }
  const { error } = await supabase.rpc("choose_role", { p_role: role });
  if (error) return { error: t(error.message ?? "") };
  redirect(homeFor(role));
}

/* ---------- Parents ---------- */

export async function linkChild(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const { supabase } = await client();
  const { data, error } = await supabase.rpc("link_child", { p_code: String(fd.get("code") ?? "") });
  if (error) return { error: error.message.includes("No student") ? t("No student has that code. Check it with your child.") : error.message };
  refresh();
  return { ok: t("{name} is now linked.", { name: data || t("Your child") }), at: Date.now() };
}

export async function unlinkParent(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const { supabase, user } = await client();
  const other = String(fd.get("other_id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(other)) return { error: t("Couldn’t remove the link.") };
  const { error } = await supabase.from("parent_links").delete().or(`and(parent_id.eq.${other},student_id.eq.${user.id}),and(parent_id.eq.${user.id},student_id.eq.${other})`);
  if (error) return { error: t("Couldn’t remove the link.") };
  refresh();
  return { ok: t("Removed.") };
}

/* ---------- Certificates ---------- */

export async function getCertificate(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const { supabase } = await client();
  const { data, error } = await supabase.rpc("issue_certificate", { p_attempt: String(fd.get("attempt_id") ?? "") });
  if (error || !data) return { error: error?.message ?? t("Couldn’t create the certificate.") };
  redirect(`/certificate/${data}`);
}
