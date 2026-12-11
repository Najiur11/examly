"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { FormMessage, SubmitButton } from "@/components/client-bits";
import { Icon } from "@/components/icons";
import { btn, inputClass } from "@/components/ui";
import { useT } from "@/components/i18n";
import { createFolder, deleteFolder, moveToFolder, renameFolder } from "@/app/teacher/paper-actions";

export type FolderChip = { id: string; name: string; count: number };

// Folder row on top of the question bank
export function FolderBar({ folders, active, all, loose }: { folders: FolderChip[]; active: string; all: number; loose: number }) {
  const t = useT();
  const [adding, setAdding] = useState(false);
  const [state, formAction] = useActionState(createFolder, undefined);
  const chip = (href: string, label: string, count: number, on: boolean, icon = "📁") => (
    <Link
      key={href}
      href={href}
      aria-current={on ? "page" : undefined}
      className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border-[1.5px] px-3 text-sm font-semibold transition ${
        on ? "border-brand bg-brand text-white" : "border-line bg-surface hover:border-ink"
      }`}
    >
      <span aria-hidden>{icon}</span>
      <span className="max-w-48 truncate">{label}</span>
      <span className={on ? "text-white/80" : "text-muted"}>{count}</span>
    </Link>
  );
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {chip("/teacher/questions", t("All questions"), all, active === "", "📚")}
        {folders.map((f) => chip(`/teacher/questions?folder=${f.id}`, f.name, f.count, active === f.id))}
        {loose > 0 ? chip("/teacher/questions?folder=none", t("No folder"), loose, active === "none", "🗂️") : null}
        <button
          type="button"
          onClick={() => setAdding(!adding)}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-brand transition hover:bg-brand/10"
        >
          <Icon name="plus" size={16} />
          {t("New folder")}
        </button>
      </div>
      {adding ? (
        <form action={formAction} className="flex max-w-xl flex-col gap-2 sm:flex-row">
          <input name="name" required maxLength={120} autoFocus placeholder={t("e.g. Half Yearly — Physics")} aria-label={t("Folder name")} className={inputClass} />
          <SubmitButton pendingText="…" className={btn.primary}>
            {t("Create folder")}
          </SubmitButton>
        </form>
      ) : null}
      <FormMessage state={state} />
    </div>
  );
}

// Rename / delete the folder being viewed
export function FolderTools({ id, name }: { id: string; name: string }) {
  const t = useT();
  const [renaming, setRenaming] = useState(false);
  const [state, formAction] = useActionState(async (p: Parameters<typeof renameFolder>[0], fd: FormData) => {
    const r = await renameFolder(p, fd);
    if (r?.ok) setRenaming(false);
    return r;
  }, undefined);
  const [delState, delAction] = useActionState(deleteFolder, undefined);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {renaming ? (
        <form action={formAction} className="flex gap-2">
          <input type="hidden" name="folder_id" value={id} />
          <input name="name" required maxLength={120} defaultValue={name} aria-label={t("Folder name")} className={`${inputClass} h-10`} />
          <SubmitButton pendingText="…" className={`${btn.primary} h-10`}>
            {t("Save")}
          </SubmitButton>
        </form>
      ) : (
        <button type="button" onClick={() => setRenaming(true)} className="h-10 rounded-xl px-3 text-sm font-semibold text-muted hover:bg-mist hover:text-ink">
          {t("Rename folder")}
        </button>
      )}
      <form
        action={delAction}
        onSubmit={(e) => {
          if (!window.confirm(t("Delete this folder? Its questions stay in your bank, without a folder."))) e.preventDefault();
        }}
      >
        <input type="hidden" name="folder_id" value={id} />
        <button type="submit" className={btn.danger}>
          {t("Delete folder")}
        </button>
      </form>
      <FormMessage state={state ?? delState} />
    </div>
  );
}

// Small menu on each question to move it to another folder
export function MoveToFolder({ questionId, current, folders }: { questionId: string; current: string | null; folders: { id: string; name: string }[] }) {
  const t = useT();
  const [state, formAction, pending] = useActionState(moveToFolder, undefined);
  return (
    <form action={formAction} className="flex items-center gap-1">
      <input type="hidden" name="question_id" value={questionId} />
      <label className="flex items-center gap-1 text-xs text-muted">
        <span aria-hidden>📁</span>
        <span className="sr-only">{t("Folder")}</span>
        <select
          name="folder_id"
          defaultValue={current ?? ""}
          disabled={pending}
          onChange={(e) => e.currentTarget.form?.requestSubmit()}
          className="h-8 max-w-44 rounded-lg border border-line bg-surface px-1 text-xs"
        >
          <option value="">{t("No folder")}</option>
          {folders.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      </label>
      {state?.error ? <span className="text-xs text-wrong">{state.error}</span> : null}
    </form>
  );
}
