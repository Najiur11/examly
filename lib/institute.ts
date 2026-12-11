import { cache } from "react";
import { db } from "@/lib/db";
import { instituteLogoUrl } from "@/lib/storage";

export type Membership = {
  id: string;
  name: string;
  logoUrl: string | null;
  role: "admin" | "teacher" | "student";
  status: "pending" | "approved";
  suspended: boolean;
  isCurrent: boolean;
};

// The user's institutes and the one they're working in (once per request)
export const getInstituteContext = cache(async () => {
  const supabase = await db();
  const { data } = await supabase.rpc("my_institutes");
  const memberships: Membership[] = ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string,
    name: r.name as string,
    logoUrl: instituteLogoUrl(r.logo_path as string | null),
    role: r.role as Membership["role"],
    status: r.status as Membership["status"],
    suspended: r.institute_status === "suspended",
    isCurrent: !!r.is_current,
  }));
  const current = memberships.find((m) => m.isCurrent) ?? null;
  return { memberships, current, isAdmin: current?.role === "admin" };
});

export async function currentInstituteId() {
  return (await getInstituteContext()).current?.id ?? null;
}
