"use client";

import { useT } from "@/components/i18n";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";

export type NavItem = { href: string; label: string; icon: IconName; exact?: boolean };

export function SideNav({ items }: { items: NavItem[] }) {
  const t = useT();
  const pathname = usePathname();
  return (
    <nav aria-label={t("Main")} className="overflow-x-auto px-3 pb-3 lg:flex-1 lg:overflow-visible lg:px-3 lg:pb-0">
      <ul className="flex gap-1 lg:flex-col">
        {items.map((item) => {
          const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
          return (
            <li key={item.href} className="shrink-0">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex h-10 items-center gap-2.5 rounded-xl px-3 text-sm font-semibold whitespace-nowrap transition lg:h-11 ${
                  active ? "bg-brand text-white shadow-sm" : "text-muted hover:bg-mist hover:text-ink"
                }`}
              >
                <Icon name={item.icon} size={18} />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
