import { getT } from "@/lib/i18n-server";
import { Suspense } from "react";
import { loadInstituteAdmin } from "@/lib/institute-admin";
import { Card, Loading } from "@/components/ui";
import { InstituteHeader } from "@/components/institute-header";
import { InstituteSettingsForm, LogoUpload } from "@/components/institute";

export default function InstituteSettingsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Settings />
    </Suspense>
  );
}

async function Settings() {
  const t = await getT();
  const { institute, details, overview } = await loadInstituteAdmin();
  return (
    <div className="flex flex-col gap-8">
      <InstituteHeader name={institute.name} logoUrl={institute.logoUrl} pending={Number(overview.pending ?? 0)} subtitle={t("Name and logo appear on every dashboard and exam at your institute.")} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-4 font-display text-xl font-bold">{t("Logo")}</h2>
          <LogoUpload id={institute.id} name={institute.name} url={institute.logoUrl} />
        </Card>
        <Card>
          <h2 className="mb-4 font-display text-xl font-bold">{t("Details")}</h2>
          <InstituteSettingsForm id={details.id} name={details.name} address={details.address} phone={details.phone} />
        </Card>
      </div>
    </div>
  );
}
