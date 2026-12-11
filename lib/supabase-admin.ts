import "server-only";
import { createClient } from "@supabase/supabase-js";

// Server-only client with full access, used ONLY for the AI keys (which nobody else may read).
// Needs SUPABASE_SERVICE_ROLE_KEY (or the newer SUPABASE_SECRET_KEY) in .env.local.
export function adminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!key || !url) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
