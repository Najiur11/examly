"use client";

import { useLocale, useT } from "@/components/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { markNotificationsRead, pollNotifications, type NotificationItem } from "@/app/account/actions";

// Bell with unread count. Checks every minute while the app is open and shows a
// browser notification for anything new (if the user allowed it).
export function NotificationBell() {
  const t = useT();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">("default");
  const seen = useRef<Set<string> | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const poll = useCallback(async () => {
    try {
      const r = await pollNotifications();
      setUnread(r.unread);
      setItems(r.items);
      // First load only remembers what exists; later loads announce new ones
      if (seen.current && typeof Notification !== "undefined" && Notification.permission === "granted") {
        for (const n of r.items) {
          if (!n.read && !seen.current.has(n.id)) {
            const note = new Notification(n.title, { body: n.body ?? undefined, tag: n.id, icon: "/icon-192.png" });
            note.onclick = () => {
              window.focus();
              if (n.link) window.location.href = n.link;
            };
          }
        }
      }
      seen.current = new Set(r.items.map((n) => n.id));
    } catch {
      // offline or signed out: try again next time
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      setPerm(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
      void poll();
    });
    const id = setInterval(() => void poll(), 60_000);
    return () => clearInterval(id);
  }, [poll]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={unread ? `Notifications, ${unread} unread` : t("Notifications")}
        className="relative flex h-10 w-10 items-center justify-center rounded-xl text-muted transition hover:bg-mist hover:text-ink"
      >
        <Icon name="bell" size={20} />
        {unread > 0 ? (
          <span className="absolute -top-0.5 -end-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-wrong px-1 text-[11px] font-bold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        ) : null}
      </button>
      {open ? (
        <div className="fixed inset-x-3 top-16 z-50 rounded-2xl border border-line bg-surface p-2 shadow-xl lg:absolute lg:inset-x-auto lg:top-12 lg:start-0 lg:w-80">
          <div className="flex items-center justify-between px-2 py-1.5">
            <p className="font-display font-bold">{t("Notifications")}</p>
            {unread > 0 ? (
              <button
                type="button"
                onClick={async () => {
                  await markNotificationsRead();
                  void poll();
                }}
                className="text-xs font-semibold text-brand hover:underline"
              >
                {t("Mark all read")}</button>
            ) : null}
          </div>
          {items.length === 0 ? (
            <p className="px-2 py-6 text-center text-sm text-muted">{t("Nothing yet.")}</p>
          ) : (
            <ul className="max-h-96 overflow-y-auto">
              {items.map((n) => (
                <li key={n.id}>
                  <Link
                    href={n.link ?? "/notifications"}
                    onClick={() => {
                      setOpen(false);
                      if (!n.read) void markNotificationsRead([n.id]).then(poll);
                    }}
                    className={`block rounded-xl px-3 py-2.5 text-sm transition hover:bg-mist ${n.read ? "" : "bg-brand/5"}`}
                  >
                    <span className="flex items-start gap-2">
                      {!n.read ? <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand" aria-label={t("Unread")} /> : null}
                      <span className="min-w-0">
                        <span className="block font-semibold">{n.title}</span>
                        {n.body ? <span className="block truncate text-xs text-muted">{n.body}</span> : null}
                        <span className="block text-[11px] text-muted">{new Date(n.createdAt).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" })}</span>
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-1 flex items-center justify-between gap-2 border-t border-line px-2 pt-2">
            <Link href="/notifications" onClick={() => setOpen(false)} className="text-xs font-semibold text-brand hover:underline">
              {t("See all")}</Link>
            {perm === "default" ? (
              <button
                type="button"
                onClick={async () => setPerm(await Notification.requestPermission())}
                className="text-xs font-semibold text-muted hover:text-ink"
              >
                {t("Turn on browser alerts")}</button>
            ) : perm === "granted" ? (
              <span className="text-[11px] text-muted">{t("Browser alerts on")}</span>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
