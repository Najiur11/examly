"use server";

import { getT } from "@/lib/i18n-server";
import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { createClient } from "@/utils/supabase/server";
import type { ActionState } from "@/lib/action-types";

export async function adminSetRole(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  const supabase = createClient(await cookies());
  const { error } = await supabase.rpc("admin_set_role", { p_user: String(fd.get("user_id") ?? ""), p_role: String(fd.get("role") ?? "") });
  if (error) return { error: t(error.message ?? "") };
  refresh();
  return { ok: t("Account type changed."), at: Date.now() };
}
