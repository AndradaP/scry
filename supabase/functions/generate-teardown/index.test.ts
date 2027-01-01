// @vitest-environment node
//
// Runs the real handler and the real supabase-js client; only the network is
// faked. Any request the fake does not recognise fails the test.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const SUPABASE_URL = "https://project.test";
const SERVICE_KEY = "test-service-key-that-is-long-enough-0000";
const DEV_EMAIL = "ioana.andrada.api@gmail.com";
const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const TEARDOWN_ID = "22222222-2222-4222-8222-222222222222";

const jwt = (claims: object, signature: string) => {
  const part = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
  return `${part({ alg: "HS256", typ: "JWT" })}.${part(claims)}.${signature}`;
};
const exp = 4102444800;
const VALID = jwt({ sub: OWNER_ID, email: "user@example.com", exp }, "valid");
const DEV = jwt({ sub: OWNER_ID, email: DEV_EMAIL, exp }, "valid-dev");
const FORGED = jwt({ sub: OWNER_ID, email: DEV_EMAIL, exp }, "forged");

const SECTIONS = {
  product_overview: "Overview.",
  strategy_and_positioning: "Strategy.",
  key_insights: "Insights.",
};

// Fake backend state, reset before each test.
let authDown: boolean;
let dbDown: boolean;
let dailyCount: number | null;
let teardown: { id: string; user_id: string; chat_message_count: number } | null;
let raceChatCount: boolean;
let env: Record<string, string | undefined>;
let calls: { method: string; url: URL; headers: Headers; body: string }[];
let handler: (req: Request) => Promise<Response>;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const req = new Request(input, init);
  const url = new URL(req.url);
  const body = await req.text();
  calls.push({ method: req.method, url, headers: req.headers, body });
  const eq = (col: string) => url.searchParams.get(col)?.replace(/^eq\./, "");

  if (url.origin === SUPABASE_URL) {
    if (url.pathname === "/auth/v1/user") {
      if (authDown) return json({ message: "down" }, 500);
      const token = req.headers.get("Authorization")?.slice(7);
      if (token === VALID) return json({ id: OWNER_ID, email: "user@example.com" });
      if (token === DEV) return json({ id: OWNER_ID, email: DEV_EMAIL });
      return json({ code: 403, error_code: "bad_jwt", msg: "invalid JWT" }, 403);
    }
    if (url.pathname === "/rest/v1/rpc/search_lenny_corpus") return json([]);

    // Mirrors production: only a signed-in user's token has access here.
    const token = req.headers.get("Authorization")?.slice(7);
    if (dbDown || (token !== VALID && token !== DEV)) {
      return json({ code: "42501", message: "permission denied" }, 403);
    }
    if (url.pathname === "/rest/v1/usage_limits") {
      return json(dailyCount === null ? [] : [{ teardown_count: dailyCount }]);
    }
    if (url.pathname === "/rest/v1/rpc/increment_usage") {
      dailyCount = (dailyCount ?? 0) + 1;
      return new Response(null, { status: 204 });
    }
    if (url.pathname === "/rest/v1/teardowns") {
      const owned = teardown && eq("id") === teardown.id && eq("user_id") === teardown.user_id;
      if (req.method === "GET") return json(owned ? [teardown] : []);
      if (req.method === "PATCH") {
        if (raceChatCount) teardown!.chat_message_count++;
        if (!owned || eq("chat_message_count") !== String(teardown!.chat_message_count)) return json([]);
        Object.assign(teardown!, JSON.parse(body));
        return json([{ id: teardown!.id }]);
      }
    }
  }
  if (url.hostname === "api.exa.ai") return json({ results: [] });
  if (url.hostname === "api.anthropic.com") {
    if (JSON.parse(body).stream) {
      return new Response(
        'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Hello"}}\n\n',
        { headers: { "Content-Type": "text/event-stream" } },
      );
    }
    return json({ content: [{ type: "text", text: JSON.stringify(SECTIONS) }] });
  }
  throw new Error(`Unexpected request: ${req.method} ${req.url}`);
}

const paidCalls = () => calls.filter((c) => c.url.origin !== SUPABASE_URL);
const callsTo = (path: string) => calls.filter((c) => c.url.pathname === path);

const post = (body: object, headers: Record<string, string> = {}) =>
  handler(
    new Request(`${SUPABASE_URL}/functions/v1/generate-teardown`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    }),
  );
const as = (token: string) => ({ Authorization: `Bearer ${token}` });

const generate = { mode: "generate", productName: "Notion", timezone: "UTC" };
const critique = {
  mode: "critique",
  productName: "Notion",
  timezone: "UTC",
  userTeardown: "Notion wins teams over with flexible documents that grow into databases. ".repeat(6),
};
const chat = {
  mode: "chat",
  teardownId: TEARDOWN_ID,
  teardownContext: "Context",
  chatMessages: [{ role: "user", content: "Why?" }],
  timezone: "UTC",
};
const MODES = [["generate", generate], ["critique", critique], ["chat", chat]] as const;

beforeAll(async () => {
  env = { SUPABASE_URL, SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service-role" };
  vi.stubGlobal("fetch", fakeFetch);
  vi.stubGlobal("Deno", {
    env: { get: (key: string) => env[key] },
    serve: (fn: typeof handler) => { handler = fn; },
  });
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  await import("./index.ts");
});

beforeEach(() => {
  env.SCRY_SERVICE_KEY = SERVICE_KEY;
  authDown = false;
  dbDown = false;
  dailyCount = null;
  teardown = { id: TEARDOWN_ID, user_id: OWNER_ID, chat_message_count: 0 };
  raceChatCount = false;
  calls = [];
});

describe.each(MODES)("unverified callers in %s mode", (_mode, body) => {
  it.each([
    ["no token", {}],
    ["the signed-out frontend's header", { Authorization: "Bearer undefined" }],
    ["a forged token", as(FORGED)],
    ["a wrong service key", { "x-scry-service-key": "wrong" }],
    ["a wrong service key next to a valid token", { ...as(VALID), "x-scry-service-key": "wrong" }],
  ])("returns 401 and spends nothing for %s", async (_name, headers) => {
    const res = await post(body, headers as Record<string, string>);
    expect(res.status).toBe(401);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(await res.json()).toMatchObject({ error: "unauthorized", message: expect.any(String) });
    expect(paidCalls()).toEqual([]);
  });

  it("returns 503 and spends nothing when sign-in can't be checked", async () => {
    authDown = true;
    expect((await post(body, as(VALID))).status).toBe(503);
    expect(paidCalls()).toEqual([]);
  });

  it("spends nothing when the limit can't be read", async () => {
    dbDown = true;
    expect((await post(body, as(VALID))).status).toBe(500);
    expect(paidCalls()).toEqual([]);
  });
});

it("answers the CORS preflight without credentials", async () => {
  const res = await handler(new Request(SUPABASE_URL, { method: "OPTIONS" }));
  expect(res.status).toBe(200);
  expect(res.headers.get("Access-Control-Allow-Headers")).toContain("authorization");
  expect(calls).toEqual([]);
});

describe("signed-in users", () => {
  it.each([["generate", generate], ["critique", critique]])("serves and counts a %s", async (_mode, body) => {
    const res = await post(body, as(VALID));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ product_overview: "Overview." });
    expect(dailyCount).toBe(1);
  });

  it.each([["generate", generate], ["critique", critique]])("stops a %s at the daily limit", async (_mode, body) => {
    dailyCount = 5;
    const res = await post(body, as(VALID));
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ error: "daily_limit_exceeded" });
    expect(paidCalls()).toEqual([]);
  });

  it("does not return debug data", async () => {
    const res = await post({ ...generate, debug: true }, as(VALID));
    expect(await res.json()).not.toHaveProperty("_eval_debug");
  });

  it("exempts the verified developer account from the daily limit", async () => {
    dailyCount = 5;
    expect((await post(generate, as(DEV))).status).toBe(200);
    expect(dailyCount).toBe(5);
  });
});

describe("chat", () => {
  it("streams a reply to the owner and counts the message", async () => {
    const res = await post(chat, as(VALID));
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('{"text":"Hello"}');
    expect(teardown!.chat_message_count).toBe(1);
  });

  it("stops at the message limit", async () => {
    teardown!.chat_message_count = 10;
    const res = await post(chat, as(VALID));
    expect(res.status).toBe(429);
    expect(paidCalls()).toEqual([]);
  });

  it("refuses a teardown the caller does not own", async () => {
    teardown!.user_id = "33333333-3333-4333-8333-333333333333";
    for (const token of [VALID, DEV]) {
      expect((await post(chat, as(token))).status).toBe(404);
    }
    expect(paidCalls()).toEqual([]);
  });

  it.each([undefined, "", "not-a-uuid", 7])("requires a teardown id (%s)", async (teardownId) => {
    expect((await post({ ...chat, teardownId }, as(VALID))).status).toBe(400);
    expect(paidCalls()).toEqual([]);
  });

  it("does not answer a message it could not count", async () => {
    raceChatCount = true;
    expect((await post(chat, as(VALID))).status).toBe(409);
    expect(paidCalls()).toEqual([]);
  });
});

describe("service callers", () => {
  const service = { "x-scry-service-key": SERVICE_KEY };

  it("serves the health check without a user or a limit", async () => {
    const res = await post(generate, service);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ product_overview: "Overview." });
    expect(callsTo("/auth/v1/user")).toEqual([]);
    expect(callsTo("/rest/v1/rpc/increment_usage")).toEqual([]);
  });

  it("returns debug data to the eval script", async () => {
    const res = await post({ ...generate, debug: true }, service);
    expect(await res.json()).toHaveProperty("_eval_debug");
  });

  it.each([["critique", critique], ["chat", chat]])("refuses %s", async (_mode, body) => {
    expect((await post(body, service)).status).toBe(403);
    expect(paidCalls()).toEqual([]);
  });

  it.each([undefined, "", "short"])("is off when the secret is %s", async (secret) => {
    env.SCRY_SERVICE_KEY = secret;
    expect((await post(generate, { "x-scry-service-key": secret ?? "" })).status).toBe(401);
    expect(paidCalls()).toEqual([]);
  });
});
