// Sends email through Resend (https://resend.com) when RESEND_API_KEY and
// EMAIL_FROM are set in .env.local; otherwise does nothing. Never throws:
// an email problem must not break the page that triggered it.
type Recipient = { email: string; full_name?: string | null };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

export function emailEnabled() {
  return !!process.env.RESEND_API_KEY && !!process.env.EMAIL_FROM;
}

export async function sendEmails(to: Recipient[], subject: string, lines: string[], link?: { href: string; label: string }) {
  // Demo accounts have made-up addresses: never email them
  to = to.filter((r) => !r.email.toLowerCase().endsWith("@demo.example.com"));
  if (!emailEnabled() || to.length === 0) return;
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const html = (name?: string | null) => `<div style="font-family:system-ui,sans-serif;max-width:520px;color:#101436">
<p style="font-size:20px;font-weight:700;color:#3346e0;margin:0 0 16px">examly</p>
${name ? `<p>Hi ${esc(name)},</p>` : ""}
${lines.map((l) => `<p>${esc(l)}</p>`).join("")}
${link ? `<p><a href="${esc(site + link.href)}" style="display:inline-block;background:#3346e0;color:#fff;padding:10px 18px;border-radius:10px;text-decoration:none;font-weight:600">${esc(link.label)}</a></p>` : ""}
<p style="font-size:12px;color:#4a4f70">You can turn these emails off in Settings.</p></div>`;
  // Resend's batch endpoint takes up to 100 emails per call
  for (let i = 0; i < to.length; i += 100) {
    const batch = to.slice(i, i + 100).map((r) => ({ from: process.env.EMAIL_FROM, to: [r.email], subject, html: html(r.full_name) }));
    try {
      await fetch("https://api.resend.com/emails/batch", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify(batch),
      });
    } catch {
      // ignore: email is a nice-to-have
    }
  }
}
