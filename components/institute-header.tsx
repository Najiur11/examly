import { getT } from "@/lib/i18n-server";
import { InstituteLogo } from "@/components/institute";
import { InstituteTabs } from "@/components/institute-tabs";

// Logo + name + sub-menu at the top of every institute admin page
export async function InstituteHeader({ name, logoUrl, pending, subtitle }: { name: string; logoUrl: string | null; pending: number; subtitle: string }) {
  const t = await getT();
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-4">
        <InstituteLogo name={name} url={logoUrl} size={64} />
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">{t("Institute admin")}</p>
          <h1 className="truncate font-display text-3xl font-bold tracking-tight sm:text-4xl">{name}</h1>
          <p className="mt-1 text-muted">{subtitle}</p>
        </div>
      </div>
      <InstituteTabs pending={pending} />
    </div>
  );
}
