import { Suspense } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { homeFor } from "@/lib/auth-types";
import { getT } from "@/lib/i18n-server";
import { LangSwitch } from "@/components/i18n";
import { Logo } from "@/components/logo";
import { Loading } from "@/components/ui";
import { RoleChooser } from "@/components/account-forms";

export default function WelcomePage() {
  return (
    <Suspense fallback={<Loading />}>
      <Welcome />
    </Suspense>
  );
}

// After signing in with Google: pick the account type once
async function Welcome() {
  await connection();
  const supabase = createClient(await cookies());
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role, role_chosen, full_name").eq("id", user.id).single();
  if (profile?.role_chosen) redirect(homeFor(profile.role));
  const t = await getT();
  return (
    <>
      <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col justify-center gap-6 px-4 py-10">
        <div className="flex items-center justify-between gap-3">
          <Logo href="/" />
          <LangSwitch />
        </div>
        <div>
          <h1 className="font-display text-3xl font-bold">{t("Welcome to Examly")}{profile?.full_name ? `, ${profile.full_name}` : ""}</h1>
          <p className="mt-2 text-muted">{t("How will you use Examly?")} {t("You can only choose once.")}</p>
        </div>
        <RoleChooser />
      </main>
    </>
  );
}
