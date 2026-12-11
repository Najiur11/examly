import "server-only";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { adminClient } from "@/lib/supabase-admin";
import type { Role } from "@/lib/auth-types";

// One-click demo accounts. Turned on with DEMO_MODE=1 (needs the Supabase secret key
// and supabase/013_demo.sql). Their data is rebuilt by demo_reset() every few hours.
export const DEMO_DOMAIN = "demo.example.com";
export const DEMO_RESET_HOURS = 3;

const STUDENTS = ["Sara Ahmed", "Tanvir Hasan", "Emily Chen", "Lucas García", "Omar Farouk", "Priya Das"];
const ACCOUNTS = [
  { key: "teacher", name: "Nadia Islam" },
  { key: "parent", name: "Karim Ahmed" },
  ...STUDENTS.map((name, i) => ({ key: `student${i + 1}`, name })),
];
const emailOf = (key: string) => `${key}@${DEMO_DOMAIN}`;

export function demoEnabled() {
  return process.env.DEMO_MODE === "1" && adminClient() !== null;
}

export const isDemoEmail = (email: string | null | undefined) => !!email && email.toLowerCase().endsWith(`@${DEMO_DOMAIN}`);

// True when the signed-in user is one of the demo accounts
export async function isDemoUser(): Promise<boolean> {
  const supabase = createClient(await cookies());
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return isDemoEmail(user?.email);
}

// Makes sure the demo accounts exist and the sample data is fresh. Returns the email to sign in with.
export async function prepareDemo(role: Extract<Role, "teacher" | "student" | "parent">): Promise<string> {
  const admin = adminClient();
  if (!admin) throw new Error("Demo is not set up.");

  const emails = ACCOUNTS.map((a) => emailOf(a.key));
  const ids = new Map<string, string>();
  const { data: existing } = await admin.from("profiles").select("id, email").in("email", emails);
  for (const p of existing ?? []) ids.set(p.email as string, p.id as string);

  let created = false;
  for (const a of ACCOUNTS) {
    const email = emailOf(a.key);
    if (ids.has(email)) continue;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
      password: crypto.randomUUID() + "Aa1!",
      user_metadata: { full_name: a.name, role: a.key === "teacher" ? "teacher" : a.key === "parent" ? "parent" : "student" },
    });
    if (error || !data.user) throw new Error(error?.message ?? "Could not create the demo accounts.");
    ids.set(email, data.user.id);
    created = true;
  }

  const { data: state, error: stateError } = await admin.from("demo_state").select("reset_at").maybeSingle();
  if (stateError) throw new Error("Run supabase/013_demo.sql first.");
  const stale = !state?.reset_at || Date.now() - new Date(state.reset_at).getTime() > DEMO_RESET_HOURS * 3600_000;
  if (created || stale) {
    const { error } = await admin.rpc("demo_reset", {
      p_teacher: ids.get(emailOf("teacher")),
      p_parent: ids.get(emailOf("parent")),
      p_students: STUDENTS.map((_, i) => ids.get(emailOf(`student${i + 1}`))),
      p_names: ACCOUNTS.map((a) => a.name),
    });
    if (error) throw new Error(error.message);
  }

  const key = role === "student" ? "student1" : role;
  if (role === "student") await admin.rpc("demo_fresh_quiz", { p_student: ids.get(emailOf(key)) });
  return emailOf(key);
}

// Signs the visitor in as a demo account without a password (a one-time magic-link token)
export async function signInAsDemo(email: string) {
  const admin = adminClient();
  if (!admin) throw new Error("Demo is not set up.");
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data.properties?.hashed_token) throw new Error(error?.message ?? "Could not sign in to the demo.");
  const supabase = createClient(await cookies());
  const token_hash = data.properties.hashed_token;
  let { error: otpError } = await supabase.auth.verifyOtp({ type: "magiclink", token_hash });
  // Newer Supabase versions call this type "email"
  if (otpError) ({ error: otpError } = await supabase.auth.verifyOtp({ type: "email", token_hash }));
  if (otpError) throw new Error(otpError.message);
}
