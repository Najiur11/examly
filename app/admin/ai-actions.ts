"use server";

import { getT } from "@/lib/i18n-server";
import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { createClient } from "@/utils/supabase/server";
import { adminClient } from "@/lib/supabase-admin";
import { listModels, testAiKey } from "@/lib/ai";
import { providerById, PROVIDERS, type ProviderId } from "@/lib/ai-providers";
import type { ActionState } from "@/lib/action-types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const MODEL = /^[\w.:/@\-]{2,150}$/;

// Only the Super admin, and only when the server has the secret key
async function superAdmin() {
  const supabase = createClient(await cookies());
  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (isAdmin !== true) throw new Error("Super admins only.");
  const db = adminClient();
  if (!db) throw new Error("Add SUPABASE_SECRET_KEY to .env.local and restart the app.");
  return db;
}

async function run(fn: () => Promise<string | void>): Promise<ActionState> {
  const t = await getT();
  try {
    const ok = await fn();
    refresh();
    return { ok: ok || t("Saved."), at: Date.now() };
  } catch (e) {
    return { error: e instanceof Error ? t(e.message) : t("Something went wrong.") };
  }
}

async function geminiModel(db: NonNullable<ReturnType<typeof adminClient>>) {
  const { data } = await db.from("ai_settings").select("model").maybeSingle();
  return (data?.model as string) || "gemini-flash-latest";
}

const testMessage = (t: (s: string) => string, problem: string | null, busy: boolean, saved: boolean) =>
  problem
    ? `${saved ? t("Key saved, but the test failed") : t("The key does not work")}: ${problem}`
    : busy
      ? `${saved ? t("Key saved and accepted") : t("The key is accepted")}. ${t("The service is very busy right now, so AI may be slow for a few minutes.")}`
      : saved
        ? t("Key saved and tested: it works.")
        : t("The key works.");

export async function addAiKey(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  return run(async () => {
    const provider = str(fd, "provider") as ProviderId;
    if (!PROVIDERS.some((p) => p.id === provider)) throw new Error("Pick a service.");
    const preset = providerById(provider);
    const key = str(fd, "api_key");
    const label = (str(fd, "label") || preset.name).slice(0, 80);
    const model = str(fd, "model") || preset.model;
    const baseUrl = provider === "custom" ? str(fd, "base_url") : "";
    const vision = provider === "custom" ? fd.get("vision") === "on" : preset.vision;
    if (key.length < 10 || key.length > 500 || /\s/.test(key)) throw new Error("That doesn’t look like an API key.");
    if (provider !== "gemini" && !MODEL.test(model)) throw new Error("Write the model name.");
    if (provider === "custom" && !/^https:\/\/[\w.\-]+(:\d+)?(\/[\w.\-/]*)?$/.test(baseUrl)) throw new Error("Write the service address, e.g. https://api.example.com/v1");
    const db = await superAdmin();
    const row = { provider, api_key: key, model: provider === "gemini" ? (model === preset.model ? null : model) : model, base_url: baseUrl || null, vision };
    const { problem, busy } = await testAiKey(row, await geminiModel(db));
    const { data: last } = await db.from("ai_keys").select("position").order("position", { ascending: false }).limit(1).maybeSingle();
    const { error } = await db.from("ai_keys").insert({
      ...row,
      label,
      position: ((last?.position as number) ?? 0) + 1,
      last_error: problem,
      last_error_at: problem ? new Date().toISOString() : null,
    });
    if (error) throw new Error(error.message.includes("provider") ? t("Run 012_ai_providers.sql in Supabase first.") : error.message);
    return testMessage(t, problem, busy, true);
  });
}

export async function keyAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  return run(async () => {
    const id = str(fd, "id");
    const action = str(fd, "action");
    if (!UUID.test(id)) throw new Error("Unknown key.");
    const db = await superAdmin();
    if (action === "delete") {
      await db.from("ai_keys").delete().eq("id", id);
      return t("Key deleted.");
    }
    if (action === "toggle") {
      const { data } = await db.from("ai_keys").select("active").eq("id", id).single();
      await db.from("ai_keys").update({ active: !data?.active }).eq("id", id);
      return data?.active ? t("Key turned off.") : t("Key turned on.");
    }
    if (action === "up" || action === "down") {
      const { data } = await db.from("ai_keys").select("id, position").order("position").order("created_at");
      const list = (data ?? []) as { id: string }[];
      const i = list.findIndex((k) => k.id === id);
      const j = action === "up" ? i - 1 : i + 1;
      if (i >= 0 && j >= 0 && j < list.length) [list[i], list[j]] = [list[j], list[i]];
      for (const [n, k] of list.entries()) await db.from("ai_keys").update({ position: n + 1 }).eq("id", k.id);
      return t("Order saved.");
    }
    if (action === "test") {
      const { data: k } = await db.from("ai_keys").select("*").eq("id", id).single();
      if (!k) throw new Error("Unknown key.");
      const { problem, busy } = await testAiKey(
        { provider: (k.provider ?? "gemini") as ProviderId, api_key: k.api_key, model: k.model, base_url: k.base_url, vision: k.vision ?? true },
        await geminiModel(db)
      );
      await db.from("ai_keys").update({ last_error: problem, last_error_at: problem ? new Date().toISOString() : null }).eq("id", id);
      if (problem) throw new Error(testMessage(t, problem, busy, false));
      return testMessage(t, problem, busy, false);
    }
    throw new Error("Unknown action.");
  });
}

export async function setKeyModel(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  return run(async () => {
    const id = str(fd, "id");
    const model = str(fd, "model");
    if (!UUID.test(id)) throw new Error("Unknown key.");
    if (model && !MODEL.test(model)) throw new Error("That model name isn’t valid.");
    const db = await superAdmin();
    await db.from("ai_keys").update({ model: model || null }).eq("id", id);
    return t("Model saved. Press Test to check it.");
  });
}

// The model names a saved key can use
export async function loadModels(id: string): Promise<{ models?: string[]; error?: string }> {
  const t = await getT();
  try {
    if (!UUID.test(id)) return { error: t("Unknown key.") };
    const db = await superAdmin();
    const { data: k } = await db.from("ai_keys").select("provider, api_key, base_url").eq("id", id).single();
    if (!k) return { error: t("Unknown key.") };
    const models = await listModels((k.provider ?? "gemini") as ProviderId, k.api_key, k.base_url);
    return models.length ? { models } : { error: t("Couldn’t load the list. Check the key, or write the model name yourself.") };
  } catch (e) {
    return { error: e instanceof Error ? t(e.message) : t("Something went wrong.") };
  }
}

export async function saveAiModel(_p: ActionState, fd: FormData): Promise<ActionState> {
  const t = await getT();
  return run(async () => {
    const model = str(fd, "model");
    if (!/^[a-z0-9][a-z0-9.\-]{2,99}$/i.test(model)) throw new Error("Write a model name like gemini-flash-latest.");
    const db = await superAdmin();
    const { error } = await db.from("ai_settings").upsert({ id: true, model });
    if (error) throw new Error(error.message);
    return t("Model saved.");
  });
}
