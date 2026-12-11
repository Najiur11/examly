import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { homeFor, type CurrentUser, type Role } from "@/lib/auth-types";
import { getInstituteContext } from "@/lib/institute";

// Reads the logged-in user and their profile. Sends to /login if not logged in.
export async function getCurrentUser(): Promise<CurrentUser> {
  await connection();
  const supabase = createClient(await cookies());

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, role, role_chosen")
    .eq("id", user.id)
    .single();
  if (!profile) redirect("/login");
  // Signed in with Google but hasn't picked teacher / student / parent yet
  if (profile.role_chosen === false) redirect("/welcome");

  return {
    id: user.id,
    email: user.email ?? "",
    fullName: profile.full_name,
    role: profile.role,
  };
}

// Same as getCurrentUser, but also sends the user to their own dashboard
// if they open the other role's page (e.g. a student opening /teacher).
export async function requireRole(role: Role): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (user.role !== role) redirect(homeFor(user.role));
  // Teachers work inside an institute: join or create one first
  if (role === "teacher" && !(await getInstituteContext()).current) redirect("/join");
  return user;
}

// Admin of the institute the teacher is working in
export async function requireInstituteAdmin() {
  const user = await requireRole("teacher");
  const ctx = await getInstituteContext();
  if (!ctx.isAdmin || !ctx.current) redirect("/teacher");
  return { user, institute: ctx.current };
}
