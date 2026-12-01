import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { homeFor, type CurrentUser, type Role } from "@/lib/auth-types";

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
    .select("full_name, role")
    .eq("id", user.id)
    .single();
  if (!profile) redirect("/login");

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
  return user;
}
