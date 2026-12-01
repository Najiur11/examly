"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { homeFor, type AuthState, type Role } from "@/lib/auth-types";

export async function signup(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const fullName = String(formData.get("full_name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const role: Role = formData.get("role") === "teacher" ? "teacher" : "student";

  if (!fullName) return { error: "Please enter your name." };
  if (!email) return { error: "Please enter your email." };
  if (password.length < 8) return { error: "Password must be at least 8 characters." };

  const supabase = createClient(await cookies());
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    // The database trigger reads these to create the profile row
    options: { data: { full_name: fullName, role } },
  });

  if (error) return { error: error.message };

  // Email confirmation is on: no session until the user clicks the link
  if (!data.session) {
    return { message: "Account created. Check your email to confirm it, then log in." };
  }

  redirect(homeFor(role));
}

export async function login(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) return { error: "Please enter your email and password." };

  const supabase = createClient(await cookies());
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) return { error: "Wrong email or password." };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", data.user.id)
    .single();

  redirect(homeFor(profile?.role === "teacher" ? "teacher" : "student"));
}

export async function logout() {
  const supabase = createClient(await cookies());
  await supabase.auth.signOut();
  redirect("/login");
}
