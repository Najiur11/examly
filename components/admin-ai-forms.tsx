"use client";

import { useT } from "@/components/i18n";
import { useActionState, useState, useTransition } from "react";
import { FormMessage, SubmitButton } from "@/components/client-bits";
import { btn, inputClass } from "@/components/ui";
import { addAiKey, loadModels, saveAiModel, setKeyModel } from "@/app/admin/ai-actions";
import { PROVIDERS, providerById } from "@/lib/ai-providers";

export function AddAiKeyForm() {
  const t = useT();
  const [state, formAction] = useActionState(addAiKey, undefined);
  const [provider, setProvider] = useState("gemini");
  const p = providerById(provider);
  return (
    <form key={state?.at ?? 0} action={formAction} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        {t("Service")}<select name="provider" value={provider} onChange={(e) => setProvider(e.target.value)} className={inputClass}>
          {PROVIDERS.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </label>
      <p className="-mt-1 text-xs text-muted">
        {p.free}{" "}
        {p.keyUrl ? (
          <a href={p.keyUrl} target="_blank" rel="noreferrer" className="font-semibold text-brand hover:underline">
            {t("Get a key →")}</a>
        ) : null}
      </p>
      <input name="label" maxLength={80} placeholder={t("Name, e.g. {x} (my account)", { x: p.name })} aria-label={t("Key name")} className={inputClass} />
      <input name="api_key" required autoComplete="off" placeholder={t("API key")} aria-label={t("API key")} className={`${inputClass} font-mono`} />
      {provider === "custom" ? (
        <>
          <input name="base_url" required placeholder={t("Service address, e.g. https://api.example.com/v1")} aria-label={t("Service address")} className={`${inputClass} font-mono`} />
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" name="vision" className="h-4 w-4 accent-brand" />
            {t("This model can read pictures")}</label>
        </>
      ) : null}
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        {t("Model")}{" "}<span className="font-normal text-muted">{t("(you can load the full list after saving)")}</span>
        <input key={provider} name="model" defaultValue={p.model} placeholder={t("model name")} aria-label={t("Model")} className={`${inputClass} font-mono`} />
      </label>
      <FormMessage state={state} />
      <SubmitButton pendingText={t("Testing the key…")} className={`${btn.primary} self-start`}>
        {t("Save and test")}</SubmitButton>
    </form>
  );
}

// Change a saved key's model, with the list loaded from the service
export function KeyModelForm({ id, model }: { id: string; model: string }) {
  const t = useT();
  const [state, formAction] = useActionState(setKeyModel, undefined);
  const [models, setModels] = useState<string[]>([]);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const listId = `models-${id}`;
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <input name="model" defaultValue={model} list={listId} aria-label={t("Model")} className="h-9 w-64 rounded-lg border-[1.5px] border-line bg-surface px-2 font-mono text-xs" />
      <datalist id={listId}>
        {models.map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setErr("");
            const r = await loadModels(id);
            if (r.error) setErr(r.error);
            else setModels(r.models ?? []);
          })
        }
        className="h-9 rounded-lg px-2 text-xs font-semibold text-brand hover:bg-brand/10"
      >
        {pending ? t("Loading…") : models.length ? t("{n} models loaded", { n: models.length }) : t("Load model list")}
      </button>
      <SubmitButton pendingText="…" className="h-9 rounded-lg bg-brand px-3 text-xs font-semibold text-white">
        {t("Save model")}</SubmitButton>
      {err ? <span className="w-full text-xs text-wrong">{err}</span> : null}
      {state?.error ? <span className="w-full text-xs text-wrong">{state.error}</span> : state?.ok ? <span className="w-full text-xs text-correct">{state.ok}</span> : null}
    </form>
  );
}

export function AiModelForm({ model }: { model: string }) {
  const t = useT();
  const [state, formAction] = useActionState(saveAiModel, undefined);
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input name="model" required defaultValue={model} aria-label={t("Model name")} className={`${inputClass} font-mono`} />
      <FormMessage state={state} />
      <SubmitButton pendingText={t("Saving…")} className={`${btn.primary} self-start`}>
        {t("Save model")}</SubmitButton>
    </form>
  );
}
