import { cookies, headers } from "next/headers";

// This browser's id (set by the proxy) and the visitor's IP address
export async function deviceAndIp() {
  const [c, h] = await Promise.all([cookies(), headers()]);
  const device = c.get("examly-device")?.value ?? null;
  const fwd = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = fwd || h.get("x-real-ip") || null;
  return { device, ip };
}
