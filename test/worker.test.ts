import { test } from "node:test";
import assert from "node:assert/strict";
import { handle, seal, unseal, allowed, type Env, type Session } from "../src/worker.ts";

const env: Env = { HEVY_CLIENT_ID: "cid", HEVY_CLIENT_SECRET: "csecret",
  COOKIE_KEY: Buffer.from(new Uint8Array(32).fill(7)).toString("base64"),
  HEVY_AUTH_BASE: "https://auth.test", HEVY_API_BASE: "https://api.test" };
const O = "https://oly.test";

function mockFetch(handler: (url: string, init: RequestInit) => Response) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  globalThis.fetch = (async (u: any, init: any = {}) => { calls.push({ url: String(u), init }); return handler(String(u), init); }) as any;
  return calls;
}
const cookieVal = (res: Response, name: string) => {
  for (const c of res.headers.getSetCookie()) if (c.startsWith(name + "=")) return c.split(";")[0].slice(name.length + 1);
  return undefined;
};

test("seal/unseal round trip; tampering and wrong key fail", async () => {
  const s = await seal(env, { a: "x", r: "y", e: 1, u: "z" });
  assert.deepEqual(await unseal(env, s), { a: "x", r: "y", e: 1, u: "z" });
  const bad = s.slice(0, -2) + (s.endsWith("A") ? "B" : "A") + s.slice(-1);
  assert.equal(await unseal(env, bad), null);
  const other = { ...env, COOKIE_KEY: Buffer.from(new Uint8Array(32).fill(9)).toString("base64") };
  assert.equal(await unseal(other, s), null);
  assert.equal(await unseal(env, undefined), null);
});

test("proxy allowlist is narrow", () => {
  assert.ok(allowed("GET", "/v1/workouts"));
  assert.ok(allowed("POST", "/v1/routines"));
  assert.ok(!allowed("POST", "/v1/workouts"));
  assert.ok(!allowed("GET", "/v1/routines/abc"));
  assert.ok(!allowed("GET", "/v1/workouts/../user/info"));
  assert.ok(!allowed("DELETE", "/v1/pinned_notes/1"));
});

test("full sign in: start sets state, callback checks it and stores an encrypted session", async () => {
  const start = await handle(new Request(O + "/auth/start"), env);
  assert.equal(start.status, 302);
  const loc = new URL(start.headers.get("location")!);
  assert.equal(loc.origin + loc.pathname, "https://auth.test/oauth/authorize");
  assert.equal(loc.searchParams.get("redirect_uri"), O + "/auth/callback");
  const state = cookieVal(start, "oc_state")!;
  assert.equal(loc.searchParams.get("state"), state);

  // wrong state -> refused, no token call
  let calls = mockFetch(() => new Response("{}"));
  let r = await handle(new Request(O + "/auth/callback?code=C&state=WRONG", { headers: { cookie: `oc_state=${state}` } }), env);
  assert.equal(r.headers.get("location"), "/?connect=state");
  assert.equal(calls.length, 0);

  calls = mockFetch(() => Response.json({ access_token: "plain-access-token-xyz", refresh_token: "RT", expires_in: 3600, username: "lifter" }));
  r = await handle(new Request(O + `/auth/callback?code=C&state=${state}`, { headers: { cookie: `oc_state=${state}` } }), env);
  assert.equal(r.headers.get("location"), "/app");
  const body = new URLSearchParams(String(calls[0].init.body));
  assert.deepEqual([body.get("grant_type"), body.get("code"), body.get("client_secret")], ["authorization_code", "C", "csecret"]);
  const sess = await unseal<Session>(env, cookieVal(r, "oc_s"));
  assert.equal(sess!.a, "plain-access-token-xyz");
  assert.ok(!cookieVal(r, "oc_s")!.includes("plain-access-token-xyz"));
});

test("session refresh rotates the refresh token; api never refreshes", async () => {
  const old: Session = { a: "AT", r: "RT1", e: Math.floor(Date.now() / 1000) + 10, u: "lifter" };
  const ck = `oc_s=${await seal(env, old)}`;
  let calls = mockFetch(() => Response.json({ access_token: "AT2", refresh_token: "RT2", expires_in: 3600 }));
  const r = await handle(new Request(O + "/auth/session", { headers: { cookie: ck } }), env);
  assert.equal((await r.json()).connected, true);
  assert.equal(new URLSearchParams(String(calls[0].init.body)).get("refresh_token"), "RT1");
  const s2 = await unseal<Session>(env, cookieVal(r, "oc_s"));
  assert.deepEqual([s2!.a, s2!.r, s2!.u], ["AT2", "RT2", "lifter"]);

  const expired: Session = { ...old, e: Math.floor(Date.now() / 1000) - 1 };
  calls = mockFetch(() => Response.json({}));
  const a = await handle(new Request(O + "/api/v1/workouts?page=1", { headers: { cookie: `oc_s=${await seal(env, expired)}` } }), env);
  assert.equal(a.status, 401);
  assert.equal(calls.length, 0);
});

test("api proxy passes the bearer token and the 429 status; POST needs the x-oc header", async () => {
  const s: Session = { a: "AT", r: "RT", e: Math.floor(Date.now() / 1000) + 3000, u: "l" };
  const ck = `oc_s=${await seal(env, s)}`;
  const calls = mockFetch(() => new Response("", { status: 429 }));
  const r = await handle(new Request(O + "/api/v1/workouts?page=2&pageSize=10", { headers: { cookie: ck } }), env);
  assert.equal(r.status, 429);
  assert.equal(calls[0].url, "https://api.test/v1/workouts?page=2&pageSize=10");
  assert.equal((calls[0].init.headers as any).authorization, "Bearer AT");
  const p = await handle(new Request(O + "/api/v1/routines", { method: "POST", body: "{}", headers: { cookie: ck } }), env);
  assert.equal(p.status, 403);
  const signedOut = await handle(new Request(O + "/api/v1/workouts"), env);
  assert.equal(signedOut.status, 401);
});

test("refresh race: a rejected refresh keeps a still-valid session and never clears the cookie", async () => {
  const now = Math.floor(Date.now() / 1000);
  const live: Session = { a: "AT", r: "RT-used-by-other-tab", e: now + 120, u: "lifter" };
  let calls = mockFetch(() => new Response('{"error":"invalid_grant"}', { status: 400 }));
  let r = await handle(new Request(O + "/auth/session", { headers: { cookie: `oc_s=${await seal(env, live)}` } }), env);
  assert.equal(calls.length, 1);
  assert.deepEqual(await r.json(), { connected: true, username: "lifter", expiresAt: live.e });
  assert.equal(r.headers.get("set-cookie"), null);

  // Hevy down while the access token is already expired: report it, keep the cookie (refresh token not used up).
  const dead: Session = { ...live, e: now - 5 };
  calls = mockFetch(() => new Response("busy", { status: 503 }));
  r = await handle(new Request(O + "/auth/session", { headers: { cookie: `oc_s=${await seal(env, dead)}` } }), env);
  assert.equal((await r.json()).reason, "hevy_unavailable");
  assert.equal(r.headers.get("set-cookie"), null);

  calls = mockFetch(() => { throw new TypeError("network"); });
  r = await handle(new Request(O + "/auth/session", { headers: { cookie: `oc_s=${await seal(env, dead)}` } }), env);
  assert.equal((await r.json()).reason, "hevy_unavailable");

  // Truly rejected and expired: sign out and clear the cookie.
  calls = mockFetch(() => new Response('{"error":"invalid_grant"}', { status: 400 }));
  r = await handle(new Request(O + "/auth/session", { headers: { cookie: `oc_s=${await seal(env, dead)}` } }), env);
  assert.equal((await r.json()).reason, "expired");
  assert.equal(cookieVal(r, "oc_s"), "");
});
