import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Who is calling generate-teardown. config.toml keeps verify_jwt = false
// because service callers have no user token, so this file is the only thing
// standing between a request and a paid model call.
export type Caller =
  // `db` acts as the signed-in user, so row level security applies to it.
  | { kind: "user"; userId: string; userEmail: string | null; db: SupabaseClient }
  // Scripts holding SCRY_SERVICE_KEY: the health check and the eval runner.
  | { kind: "service" };

export type AuthResult =
  | { ok: true; caller: Caller }
  | { ok: false; status: 401 | 503; error: string; message: string };

// Deliberately not in the function's Access-Control-Allow-Headers: browsers
// have no business sending it.
export const SERVICE_KEY_HEADER = "x-scry-service-key";
const MIN_SERVICE_KEY_LENGTH = 32;

const UNAUTHORIZED: AuthResult = {
  ok: false,
  status: 401,
  error: "unauthorized",
  message: "Please sign in to continue.",
};

// Comparing digests rather than the strings keeps the time taken independent
// of how much of the key matched.
async function sameSecret(a: string, b: string): Promise<boolean> {
  const digest = async (s: string) =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [da, db] = await Promise.all([digest(a), digest(b)]);
  let diff = 0;
  for (let i = 0; i < da.length; i++) diff |= da[i] ^ db[i];
  return diff === 0;
}

export async function authenticate(req: Request): Promise<AuthResult> {
  const serviceKey = req.headers.get(SERVICE_KEY_HEADER);
  if (serviceKey !== null) {
    const expected = Deno.env.get("SCRY_SERVICE_KEY") ?? "";
    // An unset or trivially short secret turns the service path off.
    if (expected.length < MIN_SERVICE_KEY_LENGTH) {
      console.error("Service key sent, but SCRY_SERVICE_KEY is unset or too short");
      return UNAUTHORIZED;
    }
    return (await sameSecret(serviceKey, expected))
      ? { ok: true, caller: { kind: "service" } }
      : UNAUTHORIZED;
  }

  const token = req.headers.get("Authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token || token.split(".").length !== 3) return UNAUTHORIZED;

  const db = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_ANON_KEY") ?? "",
    {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    },
  );

  // Asks the Auth server, which checks the signature, expiry and session.
  const { data, error } = await db.auth.getUser(token);
  if (error) {
    // No status, or a 5xx, means Auth could not answer. Still refuse, but
    // don't tell a signed-in user to sign in again.
    if (!error.status || error.status >= 500) {
      console.error("Auth server unavailable:", error.message);
      return {
        ok: false,
        status: 503,
        error: "auth_unavailable",
        message: "We couldn't verify your sign-in. Please try again.",
      };
    }
    return UNAUTHORIZED;
  }
  if (!data.user) return UNAUTHORIZED;

  return {
    ok: true,
    caller: { kind: "user", userId: data.user.id, userEmail: data.user.email ?? null, db },
  };
}
