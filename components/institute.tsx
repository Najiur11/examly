"use client";

import { useActionState, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { FormMessage, SubmitButton } from "@/components/client-bits";
import { Icon } from "@/components/icons";
import { btn, inputClass } from "@/components/ui";
import { useT } from "@/components/i18n";
import { MAX_IMAGE_BYTES, QUESTION_IMAGE_TYPES } from "@/lib/storage";
import {
  createInstitute,
  joinInstitute,
  saveInstitute,
  saveInstituteLogo,
  switchInstitute,
} from "@/app/institute/actions";
import type { ActionState } from "@/lib/action-types";

// Square logo, or the institute's first letter when it has none
export function InstituteLogo({ name, url, size = 40 }: { name: string; url: string | null; size?: number }) {
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" width={size} height={size} className="shrink-0 rounded-xl border border-line bg-white object-contain" style={{ width: size, height: size }} />
  ) : (
    <span
      aria-hidden
      className="flex shrink-0 items-center justify-center rounded-xl bg-brand/10 font-display font-bold text-brand"
      style={{ width: size, height: size, fontSize: size * 0.45 }}
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

// Menu: pick which institute to work in
export function InstituteSwitcher({ options, currentId }: { options: { id: string; name: string }[]; currentId: string }) {
  const t = useT();
  const [state, formAction, pending] = useActionState(switchInstitute, undefined);
  return (
    <form action={formAction} className="flex flex-col gap-1">
      <label htmlFor="institute-switch" className="sr-only">
        {t("Switch institute")}
      </label>
      <select
        id="institute-switch"
        name="institute_id"
        defaultValue={currentId}
        disabled={pending}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="h-8 w-full rounded-lg border border-line bg-surface px-2 text-xs font-semibold"
      >
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
      {state?.error ? <span className="text-xs text-wrong">{state.error}</span> : null}
    </form>
  );
}

export function JoinInstituteForm({ teacher }: { teacher: boolean }) {
  const t = useT();
  const [state, formAction] = useActionState(joinInstitute, undefined);
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <label className="flex flex-col gap-2 text-sm font-semibold">
        {teacher ? t("Teacher code") : t("Institute code")}
        <input
          name="code"
          required
          maxLength={20}
          autoComplete="off"
          placeholder="e.g. 7F3K9Q2A"
          className={`${inputClass} font-mono tracking-widest uppercase`}
        />
      </label>
      <FormMessage state={state} />
      <SubmitButton pendingText="…" className={`${btn.primary} self-start`}>
        {teacher ? t("Send request") : t("Join institute")}
      </SubmitButton>
    </form>
  );
}

export function CreateInstituteForm() {
  const t = useT();
  const [state, formAction] = useActionState(createInstitute, undefined);
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <label className="flex flex-col gap-2 text-sm font-semibold">
        {t("Institute name")}<input name="name" required minLength={2} maxLength={120} placeholder={t("e.g. ABC School & College")} className={inputClass} />
      </label>
      <FormMessage state={state} />
      <SubmitButton pendingText={t("Creating…")} className={`${btn.primary} self-start`}>
        {t("Create institute")}</SubmitButton>
    </form>
  );
}

export function InstituteSettingsForm({
  id,
  name,
  address,
  phone,
}: {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
}) {
  const t = useT();
  const [state, formAction] = useActionState(saveInstitute, undefined);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="institute_id" value={id} />
      <label className="flex flex-col gap-2 text-sm font-semibold">
        {t("Name")}<input name="name" required minLength={2} maxLength={120} defaultValue={name} className={inputClass} />
      </label>
      <label className="flex flex-col gap-2 text-sm font-semibold">
        {t("Address")}{" "}<span className="font-normal text-muted">{t("(optional)")}</span>
        <input name="address" maxLength={300} defaultValue={address ?? ""} className={inputClass} />
      </label>
      <label className="flex flex-col gap-2 text-sm font-semibold">
        {t("Phone")}{" "}<span className="font-normal text-muted">{t("(optional)")}</span>
        <input name="phone" maxLength={40} defaultValue={phone ?? ""} className={inputClass} />
      </label>
      <FormMessage state={state} />
      <SubmitButton pendingText={t("Saving…")} className={`${btn.primary} self-start`}>
        {t("Save")}</SubmitButton>
    </form>
  );
}

// Uploads into institute-logos/{institute id}/… then saves the path
export function LogoUpload({ id, name, url }: { id: string; name: string; url: string | null }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<ActionState>(undefined);

  const upload = async (file: File) => {
    setState(undefined);
    if (!QUESTION_IMAGE_TYPES.includes(file.type)) return setState({ error: t("Use a PNG, JPG, GIF or WebP picture.") });
    if (file.size > MAX_IMAGE_BYTES) return setState({ error: t("The logo must be 5 MB or smaller.") });
    setBusy(true);
    try {
      const ext = file.type.split("/")[1].replace("jpeg", "jpg");
      const path = `${id}/${Date.now()}.${ext}`;
      const { error } = await createClient().storage.from("institute-logos").upload(path, file, { contentType: file.type });
      if (error) throw error;
      setState(await saveInstituteLogo(id, path));
    } catch (e) {
      setState({ error: e instanceof Error ? e.message : t("Upload failed. Try again.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-4">
        <InstituteLogo name={name} url={url} size={72} />
        <div className="flex flex-wrap gap-2">
          <label className={`${btn.secondary} cursor-pointer has-focus-visible:ring-4 has-focus-visible:ring-brand/30`}>
            <Icon name="plus" size={16} />
            {busy ? t("Uploading…") : url ? t("Change logo") : t("Upload logo")}
            <input
              type="file"
              accept={QUESTION_IMAGE_TYPES.join(",")}
              className="sr-only"
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) upload(f);
              }}
            />
          </label>
          {url ? (
            <button type="button" className={btn.danger} disabled={busy} onClick={async () => setState(await saveInstituteLogo(id, null))}>
              {t("Remove")}</button>
          ) : null}
        </div>
      </div>
      <p className="text-xs text-muted">{t("A square picture works best (at least 200 × 200). It appears on every dashboard and exam paper.")}</p>
      <FormMessage state={state} />
    </div>
  );
}
