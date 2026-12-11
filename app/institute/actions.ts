"use server";

import { getT } from "@/lib/i18n-server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { createClient } from "@/utils/supabase/server";
import type { ActionState } from "@/lib/action-types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

async function client() {
  const supabase = createClient(await cookies());
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  return { supabase, user, role: profile?.role as string | undefined };
}

/* ---------- Everyone: join, create, switch, leave ---------- */

export async function joinInstitute(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const code = str(fd, "code");
  if (!code) return { error: t("Enter the institute code.") };
  const { supabase, role } = await client();
  const { data, error } = await supabase.rpc("join_institute", { p_code: code });
  if (error) return { error: t(error.message ?? "") };
  const r = data as { name: string; status: string };
  if (r.status === "pending") {
    refresh();
    return { ok: t("Request sent to {x}. You can start once their admin approves you.", { x: r.name }), at: Date.now() };
  }
  redirect(role === "teacher" ? "/teacher" : "/student");
}

export async function createInstitute(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const name = str(fd, "name");
  if (name.length < 2) return { error: t("Enter the institute’s name.") };
  if (name.length > 120) return { error: t("Keep the name under 120 characters.") };
  const { supabase } = await client();
  const { error } = await supabase.rpc("create_institute", { p_name: name });
  if (error) return { error: t(error.message ?? "") };
  redirect("/institute");
}

export async function switchInstitute(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const id = str(fd, "institute_id");
  if (!UUID.test(id)) return { error: t("Unknown institute.") };
  const { supabase, role } = await client();
  const { error } = await supabase.rpc("set_current_institute", { p_inst: id });
  if (error) return { error: t(error.message ?? "") };
  redirect(role === "teacher" ? "/teacher" : "/student");
}

export async function leaveInstitute(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const id = str(fd, "institute_id");
  if (!UUID.test(id)) return { error: t("Unknown institute.") };
  const { supabase, user } = await client();
  const { error, count } = await supabase.from("institute_members").delete({ count: "exact" }).eq("institute_id", id).eq("user_id", user.id);
  if (error) return { error: t(error.message ?? "") };
  if (!count) return { error: t("Admins can’t leave. Make someone else admin first.") };
  refresh();
  return { ok: t("You left the institute."), at: Date.now() };
}

/* ---------- Institute admin ---------- */

export async function setMember(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const inst = str(fd, "institute_id");
  const user = str(fd, "user_id");
  const action = str(fd, "action");
  if (!UUID.test(inst) || !UUID.test(user)) return { error: t("Unknown member.") };
  if (!["approve", "remove", "make_admin", "make_teacher"].includes(action)) return { error: t("Unknown action.") };
  const { supabase } = await client();
  const { error } = await supabase.rpc("institute_set_member", { p_inst: inst, p_user: user, p_action: action });
  if (error) return { error: t(error.message ?? "") };
  refresh();
  return { ok: t("Saved."), at: Date.now() };
}

export async function newInstituteCode(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const inst = str(fd, "institute_id");
  const which = str(fd, "which");
  if (!UUID.test(inst) || !["student", "teacher"].includes(which)) return { error: t("Unknown code.") };
  const { supabase } = await client();
  const { error } = await supabase.rpc("institute_new_code", { p_inst: inst, p_which: which });
  if (error) return { error: t(error.message ?? "") };
  refresh();
  return { ok: t("New code made. The old one no longer works."), at: Date.now() };
}

export async function saveInstitute(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const inst = str(fd, "institute_id");
  const name = str(fd, "name");
  const address = str(fd, "address");
  const phone = str(fd, "phone");
  if (!UUID.test(inst)) return { error: t("Unknown institute.") };
  if (name.length < 2 || name.length > 120) return { error: t("The name must be 2–120 characters.") };
  if (address.length > 300) return { error: t("Address is too long.") };
  if (phone.length > 40) return { error: t("Phone number is too long.") };
  const { supabase } = await client();
  const { error } = await supabase
    .from("institutes")
    .update({ name, address: address || null, phone: phone || null })
    .eq("id", inst);
  if (error) return { error: t(error.message ?? "") };
  refresh();
  return { ok: t("Saved."), at: Date.now() };
}

// The logo file is uploaded from the browser; this stores its path (or clears it)
export async function saveInstituteLogo(inst: string, path: string | null): Promise<ActionState> {
  const t = await getT();
  if (!UUID.test(inst)) return { error: t("Unknown institute.") };
  if (path !== null && !path.startsWith(`${inst}/`)) return { error: t("Upload the logo again.") };
  const { supabase } = await client();
  const { error } = await supabase.from("institutes").update({ logo_path: path }).eq("id", inst);
  if (error) return { error: t(error.message ?? "") };
  refresh();
  return { ok: path ? t("Logo saved.") : t("Logo removed."), at: Date.now() };
}

export async function adminDeleteExam(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const exam = str(fd, "exam_id");
  if (!UUID.test(exam)) return { error: t("Unknown exam.") };
  const { supabase } = await client();
  const { error } = await supabase.rpc("institute_delete_exam", { p_exam: exam });
  if (error) return { error: t(error.message ?? "") };
  refresh();
  return { ok: t("Exam deleted."), at: Date.now() };
}

/* ---------- Super admin ---------- */

export async function setInstituteStatus(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const inst = str(fd, "institute_id");
  const status = str(fd, "status");
  if (!UUID.test(inst) || !["active", "suspended"].includes(status)) return { error: t("Unknown institute.") };
  const { supabase } = await client();
  const { error } = await supabase.rpc("admin_set_institute_status", { p_inst: inst, p_status: status });
  if (error) return { error: t(error.message ?? "") };
  refresh();
  return { ok: t("Saved."), at: Date.now() };
}
