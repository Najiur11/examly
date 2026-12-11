import "server-only";
import { adminClient } from "@/lib/supabase-admin";
import { providerById, type ProviderId } from "@/lib/ai-providers";

export class AiError extends Error {}

/*
 * What we send to the AI. `file` is the original PDF/photo (Gemini reads it directly).
 * Other services can't read PDFs, so the browser also sends the PDF's text and its pages
 * as pictures; services that can read pictures get those.
 */
export type AiInput = {
  prompt: string;
  file?: { mime: string; base64: string } | null;
  pages?: string[]; // JPEG pages, base64
  fileText?: string; // text found in the PDF
};

type KeyRow = { id: string; api_key: string; label: string; provider: ProviderId; model: string | null; base_url: string | null; vision: boolean };

async function config() {
  const db = adminClient();
  if (!db) throw new AiError("AI is not set up: SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) is missing from .env.local.");
  const [{ data: keys, error }, { data: settings }] = await Promise.all([
    db.from("ai_keys").select("*").eq("active", true).order("position").order("created_at"),
    db.from("ai_settings").select("model").maybeSingle(),
  ]);
  if (error) throw new AiError("AI is not set up yet: run 011_rich_ai.sql and 012_ai_providers.sql in Supabase.");
  if (!keys || keys.length === 0) throw new AiError("No AI key yet. The Super admin can add one on the AI settings page.");
  const rows = (keys as Record<string, unknown>[]).map((k) => ({
    id: k.id as string,
    api_key: k.api_key as string,
    label: k.label as string,
    provider: ((k.provider as string) || "gemini") as ProviderId,
    model: (k.model as string | null) ?? null,
    base_url: (k.base_url as string | null) ?? null,
    vision: k.vision === undefined ? true : !!k.vision,
  }));
  return { db, keys: rows, geminiModel: (settings?.model as string | undefined) || "gemini-flash-latest" };
}

export async function aiAvailable(): Promise<boolean> {
  try {
    await config();
    return true;
  } catch {
    return false;
  }
}

const BUSY = /high demand|overloaded|unavailable|try again later|capacity/i;
const KEY_PROBLEM = /quota|rate.?limit|exhausted|api key|permission|billing|expired|invalid.*key|credit|insufficient|unauthori[sz]ed|forbidden/i;
const GEMINI_FALLBACK = "gemini-flash-lite-latest";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Outcome = { ok: true; text: string } | { ok: false; status: number; msg: string };

/* ---------- Gemini ---------- */

async function gemini(apiKey: string, model: string, input: AiInput, json: boolean, timeoutMs: number): Promise<Outcome> {
  const parts: unknown[] = [{ text: input.prompt }];
  if (input.file) parts.push({ inline_data: { mime_type: input.file.mime, data: input.file.base64 } });
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({ contents: [{ role: "user", parts }], ...(json ? { generationConfig: { responseMimeType: "application/json" } } : {}) }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const body = (await res.json().catch(() => null)) as {
    error?: { message?: string };
    candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
    promptFeedback?: { blockReason?: string };
  } | null;
  if (!res.ok) return { ok: false, status: res.status, msg: body?.error?.message || `Gemini error ${res.status}` };
  if (body?.promptFeedback?.blockReason) return { ok: false, status: 400, msg: "The AI refused this request. Try different wording." };
  const text = (body?.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought && p.text).map((p) => p.text).join("");
  return text ? { ok: true, text } : { ok: false, status: 502, msg: "The AI gave an empty answer." };
}

/* ---------- OpenAI-compatible (Grok, Groq, OpenRouter, Mistral, Cerebras, GitHub, others) ---------- */

async function openaiCompat(k: KeyRow, model: string, input: AiInput, json: boolean, timeoutMs: number): Promise<Outcome> {
  const base = (k.base_url || providerById(k.provider).baseUrl).replace(/\/+$/, "");
  if (!base) return { ok: false, status: 400, msg: "This key has no service address (base URL)." };
  let text = input.prompt;
  if (input.file && input.fileText?.trim()) text += `\n\n--- Text of the attached file ---\n${input.fileText.slice(0, 120_000)}`;
  const pictures = input.file
    ? input.file.mime.startsWith("image/")
      ? [`data:${input.file.mime};base64,${input.file.base64}`]
      : (input.pages ?? []).map((p) => `data:image/jpeg;base64,${p}`)
    : [];
  if (input.file && !input.fileText?.trim() && (!k.vision || pictures.length === 0)) {
    return { ok: false, status: 415, msg: "This service can’t read scanned pages or photos." };
  }
  const content = k.vision && pictures.length ? [{ type: "text", text }, ...pictures.slice(0, 15).map((url) => ({ type: "image_url", image_url: { url } }))] : text;
  const send = (withFormat: boolean) =>
    fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${k.api_key}`,
        ...(k.provider === "openrouter" ? { "HTTP-Referer": process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000", "X-Title": "Examly" } : {}),
      },
      body: JSON.stringify({ model, messages: [{ role: "user", content }], ...(json && withFormat ? { response_format: { type: "json_object" } } : {}) }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  let res = await send(true);
  let body = (await res.json().catch(() => null)) as { error?: { message?: string } | string; message?: string; choices?: { message?: { content?: string | { text?: string }[] } }[] } | null;
  const errMsg = () => (typeof body?.error === "string" ? body.error : body?.error?.message) || body?.message || `Error ${res.status}`;
  // Some models don't support JSON mode: ask again without it
  if (!res.ok && res.status === 400 && /response_format|json/i.test(errMsg())) {
    res = await send(false);
    body = (await res.json().catch(() => null)) as typeof body;
  }
  if (!res.ok) return { ok: false, status: res.status, msg: errMsg() };
  const c = body?.choices?.[0]?.message?.content;
  const out = typeof c === "string" ? c : Array.isArray(c) ? c.map((x) => x.text ?? "").join("") : "";
  return out ? { ok: true, text: out } : { ok: false, status: 502, msg: "The AI gave an empty answer." };
}

async function callKey(k: KeyRow, geminiModel: string, input: AiInput, json: boolean, timeoutMs: number): Promise<Outcome> {
  try {
    if (k.provider === "gemini") {
      const models = [...new Set([k.model || geminiModel, GEMINI_FALLBACK])];
      let last: Outcome = { ok: false, status: 503, msg: "busy" };
      for (const m of models) {
        for (let attempt = 0; attempt < 2; attempt++) {
          last = await gemini(k.api_key, m, input, json, timeoutMs);
          if (last.ok) return last;
          if (last.status === 503 || BUSY.test(last.msg)) {
            if (attempt === 0) await sleep(2500);
            continue;
          }
          break;
        }
        if (!last.ok && !(last.status === 503 || last.status === 404 || BUSY.test(last.msg))) return last;
      }
      return last;
    }
    const model = k.model || providerById(k.provider).model;
    if (!model) return { ok: false, status: 400, msg: "This key has no model name." };
    let r = await openaiCompat(k, model, input, json, timeoutMs);
    if (!r.ok && (r.status === 503 || BUSY.test(r.msg))) {
      await sleep(2500);
      r = await openaiCompat(k, model, input, json, timeoutMs);
    }
    return r;
  } catch (e) {
    return { ok: false, status: 599, msg: e instanceof Error && e.name === "TimeoutError" ? "The AI took too long to answer." : "Could not reach the AI service. Check the internet connection." };
  }
}

/*
 * Asks the AI and returns its JSON answer. Keys are tried from top to bottom (any service);
 * when one is busy, out of quota, broken or can't read the file, the next one is used.
 */
export async function askAiJson(input: AiInput, opts: { timeoutMs?: number } = {}): Promise<unknown> {
  const { db, keys, geminiModel } = await config();
  const errors: string[] = [];
  for (const k of keys) {
    const r = await callKey(k, geminiModel, input, true, opts.timeoutMs ?? 180_000);
    if (r.ok) {
      const { data: row } = await db.from("ai_keys").select("uses").eq("id", k.id).maybeSingle();
      await db.from("ai_keys").update({ last_used_at: new Date().toISOString(), uses: ((row?.uses as number) ?? 0) + 1, last_error: null, last_error_at: null }).eq("id", k.id);
      try {
        return parseJson(r.text);
      } catch {
        errors.push(`${k.label}: unreadable answer`);
        continue;
      }
    }
    errors.push(`${k.label} (${providerById(k.provider).name}): ${r.msg}`);
    // Remember real key problems (not "busy" or "can't read this file")
    if (r.status !== 415 && !BUSY.test(r.msg) && (KEY_PROBLEM.test(r.msg) || [401, 402, 403, 404, 429].includes(r.status))) {
      await db.from("ai_keys").update({ last_error: r.msg.slice(0, 500), last_error_at: new Date().toISOString() }).eq("id", k.id);
    }
  }
  if (errors.every((e) => BUSY.test(e))) throw new AiError("All AI services are busy right now. Please try again in a few minutes.");
  throw new AiError(`No AI service could answer. ${errors.slice(-3).join(" · ")}`);
}

function parseJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(t);
  } catch {
    const a = t.indexOf("{");
    const b = t.lastIndexOf("}");
    if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
    throw new AiError("The AI’s answer could not be read.");
  }
}

// One cheap request to check a key works. "busy" = the key was accepted but the service is overloaded.
export async function testAiKey(k: Omit<KeyRow, "id" | "label">, geminiModel: string): Promise<{ problem: string | null; busy: boolean }> {
  const r = await callKey({ ...k, id: "", label: "" }, geminiModel, { prompt: "Reply with the word OK." }, false, 30_000);
  if (r.ok) return { problem: null, busy: false };
  if (r.status === 503 || BUSY.test(r.msg)) return { problem: null, busy: true };
  return { problem: r.msg, busy: false };
}

// The models a key can use (for the Super admin's model list)
export async function listModels(provider: ProviderId, apiKey: string, baseUrl: string | null): Promise<string[]> {
  try {
    if (provider === "gemini") {
      const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": apiKey }, signal: AbortSignal.timeout(20_000) });
      const body = (await res.json().catch(() => null)) as { models?: { name: string; supportedGenerationMethods?: string[] }[] } | null;
      return (body?.models ?? []).filter((m) => m.supportedGenerationMethods?.includes("generateContent")).map((m) => m.name.replace(/^models\//, ""));
    }
    const base = (baseUrl || providerById(provider).baseUrl).replace(/\/+$/, "");
    if (provider === "github") {
      const res = await fetch("https://models.github.ai/catalog/models", { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(20_000) });
      const body = (await res.json().catch(() => null)) as { id: string }[] | null;
      return Array.isArray(body) ? body.map((m) => m.id) : [];
    }
    const res = await fetch(`${base}/models`, { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(20_000) });
    const body = (await res.json().catch(() => null)) as { data?: { id: string }[] } | null;
    const ids = (body?.data ?? []).map((m) => m.id);
    return provider === "openrouter" ? ids.filter((id) => id.endsWith(":free") || id === "openrouter/free").concat(ids.filter((id) => !id.endsWith(":free"))) : ids;
  } catch {
    return [];
  }
}
