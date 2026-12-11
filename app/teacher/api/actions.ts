"use server";

import { getT } from "@/lib/i18n-server";
import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { createClient } from "@/utils/supabase/server";
import { requireRole } from "@/lib/auth";
import { newKey } from "@/lib/api-key";
import type { ActionState } from "@/lib/action-types";

export type KeyState = { error?: string; key?: string; at?: number } | undefined;

export async function createApiKey(_p: KeyState, fd: FormData): Promise<KeyState> {
  const t = await getT();
  await requireRole("teacher");
  const name = String(fd.get("name") ?? "").trim();
  if (!name) return { error: t("Give the key a name, e.g. “School website”.") };
  if (name.length > 80) return { error: t("Keep the name under 80 characters.") };
  const supabase = createClient(await cookies());
  const { count } = await supabase.from("api_keys").select("id", { count: "exact", head: true }).is("revoked_at", null);
  if ((count ?? 0) >= 10) return { error: t("You can have up to 10 active keys. Revoke one first.") };
  const k = newKey();
  const { error } = await supabase.from("api_keys").insert({ name, key_hash: k.hash, prefix: k.prefix });
  if (error) return { error: t(error.message ?? "") };
  refresh();
  return { key: k.key, at: Date.now() };
}

export async function revokeApiKey(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  await requireRole("teacher");
  const id = String(fd.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: t("Unknown key.") };
  const supabase = createClient(await cookies());
  const { error } = await supabase.from("api_keys").update({ revoked_at: new Date().toISOString() }).eq("id", id);
  if (error) return { error: t(error.message ?? "") };
  refresh();
  return { ok: t("Key revoked."), at: Date.now() };
}
