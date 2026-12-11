import { getLang, getT } from "@/lib/i18n-server";
import { langInfo } from "@/lib/i18n";
import { Suspense } from "react";
import { cookies, headers } from "next/headers";
import { connection } from "next/server";
import QRCode from "qrcode";
import { createClient } from "@/utils/supabase/server";
import { Logo } from "@/components/logo";
import { Loading } from "@/components/ui";
import { PrintButton } from "@/components/teacher/export-results";

export default function CertificatePage({ params }: PageProps<"/certificate/[code]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Certificate params={params} />
    </Suspense>
  );
}

type Cert = {
  code: string;
  student: string;
  exam: string;
  class: string;
  teacher: string;
  score: number;
  max_score: number;
  issued_at: string;
  submitted_at: string;
};

// Public page: the QR code on the certificate opens this page, so anyone can check it.
async function Certificate({ params }: { params: Promise<{ code: string }> }) {
  const t = await getT();
  const { code } = await params;
  await connection();
  const supabase = createClient(await cookies());
  const { data } = await supabase.rpc("verify_certificate", { p_code: code });
  const c = data as Cert | null;

  if (!c) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center gap-4 px-4 text-center">
        <Logo href="/" />
        <h1 className="font-display text-3xl font-bold text-wrong">{t("Certificate not found")}</h1>
        <p className="text-muted">{t("The code “")}{code}{t("” doesn’t match any certificate issued by Examly.")}</p>
      </main>
    );
  }

  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const url = `${origin}/certificate/${c.code}`;
  const qr = await QRCode.toString(url, { type: "svg", margin: 0, width: 120, color: { dark: "#101436", light: "#ffffff" } });
  const pct = c.max_score > 0 ? Math.round((Math.max(0, Number(c.score)) / Number(c.max_score)) * 100) : 0;
  const date = new Date(c.submitted_at ?? c.issued_at).toLocaleDateString(langInfo(await getLang()).locale, { day: "numeric", month: "long", year: "numeric" });

  return (
    <main className="flex min-h-dvh flex-col items-center gap-6 bg-paper px-4 py-10 print:bg-white print:p-0">
      <div className="flex w-full max-w-3xl items-center justify-between print:hidden">
        <p className="flex items-center gap-2 rounded-full bg-correct/10 px-3 py-1.5 text-sm font-semibold text-correct">{t("✓ Verified by Examly")}</p>
        <PrintButton />
      </div>
      <article className="relative w-full max-w-3xl overflow-hidden rounded-3xl border-[6px] border-double border-[#101436] bg-white p-8 text-center text-[#101436] sm:p-12 print:rounded-none">
        <div className="mb-6 flex justify-center">
          <Logo href="/" />
        </div>
        <p className="text-sm font-semibold tracking-[0.3em] uppercase text-[#4a4f70]">{t("Certificate of achievement")}</p>
        <p className="mt-6 text-[#4a4f70]">{t("This certifies that")}</p>
        <h1 className="mt-2 font-display text-4xl font-bold sm:text-5xl">{c.student}</h1>
        <p className="mt-6 text-[#4a4f70]">completed</p>
        <p className="mt-1 font-display text-2xl font-bold">{c.exam}</p>
        <p className="text-[#4a4f70]">{c.class}</p>
        <p className="mt-6 inline-block rounded-full bg-[#3346e0] px-5 py-2 font-display text-xl font-bold text-white">
          {c.score} / {c.max_score} · {pct}%
        </p>
        <div className="mt-10 flex flex-col items-center justify-between gap-6 sm:flex-row sm:items-end">
          <div className="text-start">
            <p className="border-t-2 border-[#101436] pt-1 font-semibold">{c.teacher}</p>
            <p className="text-sm text-[#4a4f70]">{t("Teacher ·")}{" "}{date}</p>
          </div>
          <div className="flex flex-col items-center gap-1">
            <div className="h-[120px] w-[120px]" dangerouslySetInnerHTML={{ __html: qr }} aria-label={t("QR code to verify this certificate")} role="img" />
            <p className="font-mono text-xs tracking-widest">{c.code}</p>
          </div>
        </div>
      </article>
      <p className="max-w-3xl text-center text-xs text-muted print:hidden">{t("Scan the QR code or open this page’s address to check the certificate is genuine.")}</p>
    </main>
  );
}
