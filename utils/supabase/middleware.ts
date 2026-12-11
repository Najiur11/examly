import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Keeps the user's login session fresh on every request.
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Refreshes the session. Do not remove this line.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Not logged in? Keep them out of the dashboards.
  const path = request.nextUrl.pathname;
  const isPrivate = ["/teacher", "/student", "/exam", "/parent", "/admin", "/welcome", "/notifications", "/settings", "/join", "/institute"].some((p) =>
    path.startsWith(p)
  );
  if (!user && isPrivate) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  // A random id for this browser, used by exams that allow one device only
  if (!request.cookies.get("examly-device")) {
    supabaseResponse.cookies.set("examly-device", crypto.randomUUID(), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 365 * 2,
      path: "/",
    });
  }
  return supabaseResponse;
}