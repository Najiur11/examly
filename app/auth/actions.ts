"use server";

import { getT } from "@/lib/i18n-server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { homeFor, type AuthState, type Role } from "@/lib/auth-types";
import { demoEnabled, prepareDemo, signInAsDemo } from "@/lib/demo";

export async function signup(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const t = await getT();
  const fullName = String(formData.get("full_name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const roleIn = formData.get("role");
  // Starting an institute = a teacher account that is the institute's admin
  const institute = roleIn === "institute";
  const role: Role = institute || roleIn === "teacher" ? "teacher" : roleIn === "parent" ? "parent" : "student";
  const instituteName = institute ? String(formData.get("institute_name") ?? "").trim() : "";

  if (institute && (instituteName.length < 2 || instituteName.length > 120)) return { error: t("Please enter the institute’s name.") };
  if (!fullName) return { error: t("Please enter your name.") };
  if (!email) return { error: t("Please enter your email.") };
  if (password.length < 8) return { error: t("Password must be at least 8 characters.") };

  const supabase = createClient(await cookies());
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    // The database trigger reads these to create the profile row
    options: { data: { full_name: fullName, role, ...(institute ? { institute_name: instituteName } : {}) } },
  });

  if (error) return { error: t(error.message ?? "") };

  // Email confirmation is on: no session until the user clicks the link
  if (!data.session) {
    return { message: t("Account created. Check your email to confirm it, then log in.") };
  }

  redirect(institute ? "/institute" : homeFor(role));
}

export async function login(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const t = await getT();
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) return { error: t("Please enter your email and password.") };

  const supabase = createClient(await cookies());
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) return { error: t("Wrong email or password.") };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", data.user.id)
    .single();

  redirect(homeFor(profile?.role));
}

export async function logout() {
  const supabase = createClient(await cookies());
  await supabase.auth.signOut();
  redirect("/login");
}

// One click: sign in as a demo teacher, student or parent (only when DEMO_MODE=1)
export async function demoLogin(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const t = await getT();
  const roleIn = formData.get("role");
  const role = roleIn === "teacher" || roleIn === "parent" ? roleIn : "student";
  if (!demoEnabled()) return { error: t("The demo is not available right now.") };
  try {
    await signInAsDemo(await prepareDemo(role));
  } catch (e) {
    return { error: t("The demo is not available right now.") + (e instanceof Error ? ` (${e.message})` : "") };
  }
  redirect(homeFor(role));
}
