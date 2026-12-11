"use client";

import { useLocale, useT } from "@/components/i18n";
import { useActionState, useState, useSyncExternalStore } from "react";
import { useFormStatus } from "react-dom";
import { Icon } from "@/components/icons";
import type { ActionState } from "@/lib/action-types";

// Shows a date in the viewer's own time zone (rendered after load).
const noop = () => () => {};

// True only in the browser (false during server rendering and hydration).
export function useIsClient() {
  return useSyncExternalStore(noop, () => true, () => false);
}

export function LocalTime({ iso, withTime = true }: { iso: string; withTime?: boolean }) {
  const isClient = useIsClient();
  const locale = useLocale();
  const text = isClient
    ? new Date(iso).toLocaleString(locale, {
        day: "numeric",
        month: "short",
        year: "numeric",
        ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
      })
    : "…";
  return <time dateTime={iso}>{text}</time>;
}

export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          setCopied(false);
        }
      }}
      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border-[1.5px] border-line bg-surface px-3 text-xs font-semibold text-ink transition hover:border-ink"
      aria-label={`${label} ${value}`}
    >
      <Icon name={copied ? "check" : "copy"} size={14} />
      {copied ? t("Copied") : label}
    </button>
  );
}

export function SubmitButton({ children, pendingText, className }: { children: React.ReactNode; pendingText: string; className: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className}>
      {pending ? pendingText : children}
    </button>
  );
}

export function FormMessage({ state }: { state: ActionState }) {
  if (state?.error) {
    return (
      <p role="alert" className="rounded-xl bg-wrong/10 px-4 py-3 text-sm font-medium text-wrong">
        {state.error}
      </p>
    );
  }
  if (state?.ok) {
    return (
      <p role="status" className="animate-pop rounded-xl bg-correct/10 px-4 py-3 text-sm font-medium text-correct">
        {state.ok}
      </p>
    );
  }
  return null;
}

// A one-button form for small actions (delete, remove, publish), with optional confirm.
export function ActionButton({
  action,
  fields,
  label,
  pendingLabel,
  confirmText,
  className,
  icon,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  fields: Record<string, string>;
  label: string;
  pendingLabel: string;
  confirmText?: string;
  className: string;
  icon?: "trash" | "check" | "users";
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (confirmText && !window.confirm(confirmText)) e.preventDefault();
      }}
      className="flex flex-col items-end gap-1"
    >
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <button type="submit" disabled={pending} className={className}>
        {icon ? <Icon name={icon} size={16} /> : null}
        {pending ? pendingLabel : label}
      </button>
      {state?.error ? <span role="alert" className="max-w-xs text-end text-xs font-medium text-wrong">{state.error}</span> : null}
    </form>
  );
}
