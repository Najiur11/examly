import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { homeFor } from "@/lib/auth-types";

// Google (and email links) come back here with a one-time code
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const supabase = createClient(await cookies());
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return NextResponse.redirect(new URL("/login?error=google", url.origin));
  }
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", url.origin));
  const { data: profile } = await supabase.from("profiles").select("role, role_chosen").eq("id", user.id).single();
  const next = profile?.role_chosen === false ? "/welcome" : homeFor(profile?.role);
  return NextResponse.redirect(new URL(next, url.origin));
}
