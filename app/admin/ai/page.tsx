import { getT } from "@/lib/i18n-server";
import { Suspense } from "react";
import { requireRole } from "@/lib/auth";
import { adminClient } from "@/lib/supabase-admin";
import { Badge, Card, Loading, PageHeader, btn } from "@/components/ui";
import { ActionButton, LocalTime } from "@/components/client-bits";
import { AddAiKeyForm, AiModelForm, KeyModelForm } from "@/components/admin-ai-forms";
import { providerById } from "@/lib/ai-providers";
import { keyAction } from "../ai-actions";

export default function AiSettingsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <AiSettings />
    </Suspense>
  );
}

type KeyRow = { id: string; label: string; api_key: string; active: boolean; uses: number; last_used_at: string | null; last_error: string | null; last_error_at: string | null; provider?: string; model?: string | null };

async function AiSettings() {
  const t = await getT();
  await requireRole("admin");
  const db = adminClient();
  if (!db)
    return (
      <div className="flex flex-col gap-8">
        <PageHeader title={t("AI settings")} subtitle={t("AI keys for writing questions, reading PDFs and suggesting marks.")} />
        <Card>
          <h2 className="font-display text-xl font-bold">{t("One more setting is needed")}</h2>
          <p className="mt-2 text-sm">
            {t("AI keys are kept where only the server can read them. Add this line to")}{" "}<code className="font-mono">.env.local</code> {t("and restart")}{" "}<code className="font-mono">npm run dev</code>:
          </p>
          <pre className="mt-3 overflow-x-auto rounded-xl bg-night p-4 font-mono text-xs text-white">SUPABASE_SECRET_KEY=sb_secret_…</pre>
          <p className="mt-3 text-sm text-muted">
            {t("Find it in Supabase → Project Settings → API Keys → Secret keys (older projects: the “service_role” key, as SUPABASE_SERVICE_ROLE_KEY). Never share it or put it in code that runs in the browser.")}</p>
        </Card>
      </div>
    );

  const [{ data: keys, error }, { data: settings }] = await Promise.all([
    db.from("ai_keys").select("*").order("position").order("created_at"),
    db.from("ai_settings").select("model").maybeSingle(),
  ]);
  const rows = (keys ?? []) as KeyRow[];
  const mask = (k: string) => `${k.slice(0, 4)}…${k.slice(-4)}`;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t("AI settings")} subtitle={t("Keys for Gemini, Grok, Groq, OpenRouter, Mistral and more. They are tried from top to bottom: when one is busy or runs out, the next one answers. Teachers never see the keys.")} />
      {error ? (
        <p role="alert" className="rounded-2xl bg-wrong/10 p-4 text-sm text-wrong">
          {t("Run")}{" "}<code className="font-mono">011_rich_ai.sql</code> {t("and")} <code className="font-mono">012_ai_providers.sql</code> {t("in Supabase first.")}</p>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="font-display text-xl font-bold">{t("Add a key")}</h2>
          <p className="mt-1 mb-4 text-sm text-muted">
            {t("Add keys from several services: if one stops working, the next one is used automatically. Gemini reads PDFs and scans best, so keep one Gemini key near the top.")}</p>
          <AddAiKeyForm />
        </Card>
        <Card>
          <h2 className="font-display text-xl font-bold">{t("Default Gemini model")}</h2>
          <p className="mt-1 mb-4 text-sm text-muted">
            {t("For Gemini keys with no model of their own.")}{" "}<code className="font-mono">gemini-flash-latest</code> {t("always uses Google’s newest Flash model; when it is busy,")}{" "}<code className="font-mono">gemini-flash-lite-latest</code> {t("is tried.")}</p>
          <AiModelForm model={(settings?.model as string) || "gemini-flash-latest"} />
        </Card>
      </div>
      <Card>
        <h2 className="font-display text-xl font-bold">{t("Keys (")}{rows.length})</h2>
        <p className="mt-1 text-sm text-muted">{t("Used from top to bottom.")}</p>
        {rows.length === 0 ? (
          <p className="mt-3 text-sm text-muted">{t("No keys yet. Until you add one, the AI buttons tell teachers that AI is not set up.")}</p>
        ) : (
          <ul className="mt-3 flex flex-col divide-y divide-line">
            {rows.map((k, i) => (
              <li key={k.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2 font-semibold">
                    <span className="text-muted">{i + 1}.</span> {k.label} <Badge tone="blue">{providerById(k.provider ?? "gemini").name}</Badge>{" "}
                    <code className="font-mono text-xs text-muted">{mask(k.api_key)}</code>
                    {!k.active ? <Badge tone="gray">{t("Off")}</Badge> : k.last_error ? <Badge tone="red">{t("Problem")}</Badge> : <Badge tone="green">{t("Working")}</Badge>}
                  </span>
                  <span className="block text-xs text-muted">
                    {t("Used {n} times", { n: k.uses })}
                    {k.last_used_at ? (
                      <>
                        {" "}
                        {t("· last")}{" "}<LocalTime iso={k.last_used_at} />
                      </>
                    ) : null}
                  </span>
                  {k.last_error ? <span className="block max-w-xl text-xs text-wrong">{k.last_error}</span> : null}
                  <span className="mt-2 block">
                    <KeyModelForm id={k.id} model={k.model ?? (k.provider === "gemini" || !k.provider ? "" : providerById(k.provider).model)} />
                  </span>
                </span>
                <span className="flex flex-wrap items-start gap-1">
                  <ActionButton action={keyAction} fields={{ id: k.id, action: "test" }} label={t("Test")} pendingLabel="…" className={btn.secondary} />
                  {i > 0 ? <ActionButton action={keyAction} fields={{ id: k.id, action: "up" }} label="↑" pendingLabel="…" className={btn.secondary} /> : null}
                  {i < rows.length - 1 ? <ActionButton action={keyAction} fields={{ id: k.id, action: "down" }} label="↓" pendingLabel="…" className={btn.secondary} /> : null}
                  <ActionButton action={keyAction} fields={{ id: k.id, action: "toggle" }} label={k.active ? t("Turn off") : t("Turn on")} pendingLabel="…" className={btn.secondary} />
                  <ActionButton action={keyAction} fields={{ id: k.id, action: "delete" }} label={t("Delete")} pendingLabel="…" confirmText={t("Delete “{x}”?", { x: k.label })} className={btn.danger} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
