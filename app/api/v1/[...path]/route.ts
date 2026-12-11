import { createClient as createSupabase } from "@supabase/supabase-js";
import { hashKey } from "@/lib/api-key";

// Public REST API. Keys are checked inside the database (api_call), which
// only ever returns the key owner's own data.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" },
  });
}

async function call(req: Request, action: string, args: Record<string, unknown> = {}) {
  const auth = req.headers.get("authorization") ?? "";
  const key = auth.match(/^Bearer\s+(exk_[A-Za-z0-9_-]{10,})$/)?.[1];
  if (!key) return json({ error: "Missing API key. Send: Authorization: Bearer exk_…" }, 401);
  const supabase = createSupabase(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.rpc("api_call", { p_hash: hashKey(key), p_action: action, p_args: args });
  if (error) {
    const msg = error.message || "Request failed";
    return json({ error: msg }, /invalid api key/i.test(msg) ? 401 : 400);
  }
  return json({ data }, action === "create_question" ? 201 : 200);
}

type Ctx = { params: Promise<{ path: string[] }> };

export async function GET(req: Request, { params }: Ctx) {
  const p = (await params).path;
  if (p.length === 1 && p[0] === "classes") return call(req, "classes");
  if (p.length === 3 && p[0] === "classes" && p[2] === "students" && UUID.test(p[1])) return call(req, "students", { class_id: p[1] });
  if (p.length === 1 && p[0] === "exams") return call(req, "exams");
  if (p.length === 3 && p[0] === "exams" && p[2] === "results" && UUID.test(p[1])) return call(req, "results", { exam_id: p[1] });
  if (p.length === 1 && p[0] === "questions") return call(req, "questions");
  return json({ error: "Not found" }, 404);
}

export async function POST(req: Request, { params }: Ctx) {
  const p = (await params).path;
  if (!(p.length === 1 && p[0] === "questions")) return json({ error: "Not found" }, 404);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Body must be JSON." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Body must be a JSON object." }, 400);
  return call(req, "create_question", body as Record<string, unknown>);
}

export function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
    },
  });
}
