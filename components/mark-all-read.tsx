"use client";

import { useTransition } from "react";
import { btn } from "@/components/ui";
import { markNotificationsRead } from "@/app/account/actions";

export function MarkAllRead({ label }: { label: string }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} onClick={() => start(() => markNotificationsRead())} className={btn.secondary}>
      {label}
    </button>
  );
}
