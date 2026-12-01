import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";

export async function db() {
  return createClient(await cookies());
}

// Supabase returns a related row as an object, or sometimes as a one-item array.
export function one<T>(v: T | T[] | null | undefined): T | null {
  if (Array.isArray(v)) return v[0] ?? null;
  return v ?? null;
}

export function countOf(v: { count: number }[] | { count: number } | null | undefined): number {
  return one(v)?.count ?? 0;
}
