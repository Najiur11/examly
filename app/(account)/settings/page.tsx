import { Suspense } from "react";
import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import { getT } from "@/lib/i18n-server";
import { Card, Loading, PageHeader } from "@/components/ui";
import { SettingsForm, UnlinkButton } from "@/components/account-forms";
import { TextSizeControl, ThemeToggle } from "@/components/a11y";
import { LangSwitch } from "@/components/i18n";
import { emailEnabled } from "@/lib/email";

export default function SettingsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Settings />
    </Suspense>
  );
}

async function Settings() {
  const user = await getCurrentUser();
  const t = await getT();
  const supabase = createClient(await cookies());
  const { data: profile } = await supabase.from("profiles").select("full_name, email_opt_out").eq("id", user.id).single();
  let parentCode: string | null = null;
  let parents: { id: string; name: string }[] = [];
  if (user.role === "student") {
    const [{ data: code }, { data: links }] = await Promise.all([
      supabase.rpc("my_parent_code"),
      supabase.from("parent_links").select("parent_id, profiles!parent_links_parent_id_fkey(full_name)").eq("student_id", user.id),
    ]);
    parentCode = (code as string | null) ?? null;
    parents = ((links ?? []) as { parent_id: string; profiles: { full_name: string } | { full_name: string }[] | null }[]).map((l) => {
      const p = Array.isArray(l.profiles) ? l.profiles[0] : l.profiles;
      return { id: l.parent_id, name: p?.full_name || t("Parent") };
    });
  }

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t("Settings")} subtitle={user.email} />
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
        <Card>
          <h2 className="mb-4 font-display text-xl font-bold">{t("Profile")}</h2>
          <SettingsForm name={profile?.full_name ?? user.fullName} optOut={!!profile?.email_opt_out} />
          {!emailEnabled() ? <p className="mt-3 text-xs text-muted">{t("Email sending isn’t set up on this site yet, so no emails are sent.")}</p> : null}
        </Card>
        <Card>
          <h2 className="mb-4 font-display text-xl font-bold">{t("Display")}</h2>
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-semibold">{t("Language")}</span>
              <LangSwitch />
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-semibold">{t("Theme")}</span>
              <ThemeToggle labels={{ light: t("Light"), dark: t("Dark"), system: t("Auto") }} />
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-semibold">{t("Text size")}</span>
              <TextSizeControl />
            </div>
          </div>
        </Card>
        {user.role === "student" ? (
          <Card>
            <h2 className="mb-1 font-display text-xl font-bold">{t("Parent access")}</h2>
            <p className="mb-4 text-sm text-muted">
              {t("A parent can follow your exams and published results. Give them this code; they type it in after making a parent account.")}</p>
            <p className="rounded-2xl bg-night px-5 py-4 text-center font-mono text-3xl font-bold tracking-[0.3em] text-marker">{parentCode ?? "—"}</p>
            {parents.length > 0 ? (
              <ul className="mt-4 flex flex-col gap-2">
                {parents.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 rounded-xl bg-paper px-4 py-2.5 text-sm">
                    <span className="font-semibold">{p.name}</span>
                    <UnlinkButton otherId={p.id} label={t("Remove")} />
                  </li>
                ))}
              </ul>
            ) : null}
          </Card>
        ) : null}
      </div>
    </div>
  );
}
