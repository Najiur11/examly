import { Suspense } from "react";
import Link from "next/link";
import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import { getT } from "@/lib/i18n-server";
import { Card, EmptyState, Loading, PageHeader } from "@/components/ui";
import { LocalTime } from "@/components/client-bits";
import { MarkAllRead } from "@/components/mark-all-read";

export default function NotificationsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Notifications />
    </Suspense>
  );
}

async function Notifications() {
  await getCurrentUser();
  const t = await getT();
  const supabase = createClient(await cookies());
  await supabase.rpc("notify_due");
  const { data } = await supabase.from("notifications").select("id, title, body, link, created_at, read_at").order("created_at", { ascending: false }).limit(100);
  const items = (data ?? []) as { id: string; title: string; body: string | null; link: string | null; created_at: string; read_at: string | null }[];
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t("Notifications")} action={items.some((n) => !n.read_at) ? <MarkAllRead label={t("Mark all read")} /> : undefined} />
      <Card>
        {items.length === 0 ? (
          <EmptyState icon="bell" title={t("Nothing yet.")} text={t("New exams, results, announcements and replies show up here.")} />
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {items.map((n) => (
              <li key={n.id}>
                <Link href={n.link ?? "#"} className={`flex items-start gap-3 rounded-xl px-3 py-3 transition hover:bg-mist ${n.read_at ? "" : "bg-brand/5"}`}>
                  {!n.read_at ? <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-brand" aria-label={t("Unread")} /> : <span className="w-2 shrink-0" />}
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{n.title}</span>
                    {n.body ? <span className="block text-sm text-muted">{n.body}</span> : null}
                  </span>
                  <span className="shrink-0 text-xs text-muted">
                    <LocalTime iso={n.created_at} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
