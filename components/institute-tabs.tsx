"use client";

import { useT } from "@/components/i18n";
import Link from "next/link";
import { usePathname } from "next/navigation";

const tabs = [
  { href: "/institute", label: "Overview", exact: true },
  { href: "/institute/people", label: "Teachers & students" },
  { href: "/institute/classes", label: "Classes" },
  { href: "/institute/exams", label: "Exams" },
  { href: "/institute/settings", label: "Settings" },
];

// Sub-menu of the institute admin panel
export function InstituteTabs({ pending }: { pending: number }) {
  const t = useT();
  const pathname = usePathname();
  return (
    <nav aria-label={t("Institute admin")} className="-mx-1 overflow-x-auto">
      <ul className="flex gap-1 border-b border-line px-1">
        {tabs.map((tab) => {
          const active = tab.exact ? pathname === tab.href : pathname.startsWith(tab.href);
          return (
            <li key={tab.href} className="shrink-0">
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`-mb-px flex h-11 items-center gap-2 border-b-2 px-3 text-sm font-semibold whitespace-nowrap transition ${
                  active ? "border-brand text-brand" : "border-transparent text-muted hover:text-ink"
                }`}
              >
                {t(tab.label)}
                {tab.href === "/institute/people" && pending > 0 ? (
                  <span className="rounded-full bg-marker px-1.5 text-xs text-night">{pending}</span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
