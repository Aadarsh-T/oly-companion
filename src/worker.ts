// Cloudflare Worker: static UI (ASSETS) + Hevy OAuth + a NARROW allowlisted proxy to api.hevyapp.com.
// Privacy: no database. Tokens live only in an AES-GCM encrypted, HttpOnly cookie. Workouts never touch the server
// except in transit. Hevy Developer Terms 6(b) forbid general API proxies, hence the allowlist below.
// OAuth params verified from the developers.hevy.com docs bundle (2026-12-22):
//   authorize: https://hevy.com/oauth/authorize?client_id&redirect_uri&state   (scopes are fixed on the app)
//   token:     POST https://hevy.com/api/token  grant_type=authorization_code|refresh_token, code|refresh_token,
//              client_id, client_secret  -> { access_token, expires_in: 3600, refresh_token, user_id, username, profile_pic }
// Refresh tokens rotate and are single use, so ONLY /auth/session refreshes (the UI calls it once before any
// parallel /api fetches). /api/* never refreshes: an expired token gets 401 {"error":"expired"}.

export interface Env {
  HEVY_CLIENT_ID: string;
  HEVY_CLIENT_SECRET: string;
  COOKIE_KEY: string; // base64, 32 bytes
  ASSETS?: { fetch(req: Request): Promise<Response> };
  HEVY_AUTH_BASE?: string; // tests only
  HEVY_API_BASE?: string;  // tests only
}

const AUTH = (env: Env) => env.HEVY_AUTH_BASE ?? "https://hevy.com";
const API = (env: Env) => env.HEVY_API_BASE ?? "https://api.hevyapp.com";
const SESSION = "oc_s";
const STATE = "oc_state";
const REFRESH_EARLY_S = 300;

export interface Session { a: string; r: string; e: number; u: string } // access, refresh, expires (epoch s), username

// ---------- cookie crypto ----------
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function key(env: Env) {
  const raw = Uint8Array.from(atob(env.COOKIE_KEY), (c) => c.charCodeAt(0));
  if (raw.length !== 32) throw new Error("COOKIE_KEY must be 32 bytes base64");
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
export async function seal(env: Env, data: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(env),
    new TextEncoder().encode(JSON.stringify(data))));
  return b64(iv) + "." + b64(ct);
}
export async function unseal<T>(env: Env, token: string | undefined): Promise<T | null> {
  if (!token || !token.includes(".")) return null;
  try {
    const [iv, ct] = token.split(".");
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await key(env), unb64(ct));
    return JSON.parse(new TextDecoder().decode(pt)) as T;
  } catch { return null; }
}

// ---------- helpers ----------
function cookies(req: Request): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}
const setCookie = (name: string, value: string, maxAge: number) =>
  `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff", ...headers } });

// Exactly what the screens need. Anything else is refused.
const ALLOW: Array<[string, RegExp]> = [
  ["GET", /^\/v1\/user\/info$/],
  ["GET", /^\/v1\/workouts$/],
  ["GET", /^\/v1\/workouts\/events$/],
  ["GET", /^\/v1\/exercise_templates$/],
  ["GET", /^\/v1\/body_measurements$/],
  ["POST", /^\/v1\/routines$/],
];
export const allowed = (method: string, path: string) => ALLOW.some(([m, re]) => m === method && re.test(path));

type Tokens = { access_token: string; refresh_token: string; expires_in: number; username?: string };
/** Token call. `transient` = Hevy was unreachable or answered 429/5xx, so the refresh token was probably NOT used up. */
async function tokenCall(env: Env, form: Record<string, string>): Promise<{ t: Tokens | null; transient: boolean }> {
  let r: Response;
  try {
    r = await fetch(AUTH(env) + "/api/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: new URLSearchParams({ ...form, client_id: env.HEVY_CLIENT_ID, client_secret: env.HEVY_CLIENT_SECRET }),
    });
  } catch { return { t: null, transient: true }; }
  if (!r.ok) return { t: null, transient: r.status === 429 || r.status >= 500 };
  const t = (await r.json().catch(() => ({}))) as Tokens;
  if (!t.access_token || !t.refresh_token) return { t: null, transient: false };
  return { t, transient: false };
}
async function tokenRequest(env: Env, form: Record<string, string>) { return (await tokenCall(env, form)).t; }

const SESSION_MAX_AGE = 60 * 60 * 24 * 30;

// ---------- routes ----------
export async function handle(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const p = url.pathname;
  const c = cookies(req);

  if (p === "/auth/start") {
    const state = b64(crypto.getRandomValues(new Uint8Array(24)));
    const redirect = `${url.origin}/auth/callback`;
    const to = `${AUTH(env)}/oauth/authorize?` + new URLSearchParams({ client_id: env.HEVY_CLIENT_ID, redirect_uri: redirect, state });
    return new Response(null, { status: 302, headers: { location: to, "set-cookie": setCookie(STATE, state, 600), "cache-control": "no-store" } });
  }

  if (p === "/auth/callback") {
    const code = url.searchParams.get("code"), state = url.searchParams.get("state");
    const clear = setCookie(STATE, "", 0);
    if (url.searchParams.get("error")) return redirectHome("declined", clear);
    if (!code || !state || !c[STATE] || state !== c[STATE]) return redirectHome("state", clear);
    const t = await tokenRequest(env, { grant_type: "authorization_code", code });
    if (!t) return redirectHome("token", clear);
    const s: Session = { a: t.access_token, r: t.refresh_token, e: Math.floor(Date.now() / 1000) + (t.expires_in || 3600), u: t.username ?? "" };
    const h = new Headers({ location: "/app", "cache-control": "no-store" });
    h.append("set-cookie", clear);
    h.append("set-cookie", setCookie(SESSION, await seal(env, s), SESSION_MAX_AGE));
    return new Response(null, { status: 302, headers: h });
  }

  if (p === "/auth/session") {
    let s = await unseal<Session>(env, c[SESSION]);
    if (!s) return json({ connected: false });
    const headers: Record<string, string> = {};
    if (s.e - Date.now() / 1000 < REFRESH_EARLY_S) {
      const { t, transient } = await tokenCall(env, { grant_type: "refresh_token", refresh_token: s.r });
      if (!t) {
        // Refresh tokens are single use. A rejected refresh while the access token still works usually means another
        // tab rotated it first and the browser already holds the newer cookie: keep going and do NOT clear the cookie
        // (clearing would overwrite that newer cookie and sign the user out). Same when Hevy is just unreachable.
        const live = s.e > Date.now() / 1000 + 30;
        if (live) return json({ connected: true, username: s.u, expiresAt: s.e }, 200);
        if (transient) return json({ connected: false, reason: "hevy_unavailable" }, 200);
        return json({ connected: false, reason: "expired" }, 200, { "set-cookie": setCookie(SESSION, "", 0) });
      }
      s = { a: t.access_token, r: t.refresh_token, e: Math.floor(Date.now() / 1000) + (t.expires_in || 3600), u: t.username ?? s.u };
      headers["set-cookie"] = setCookie(SESSION, await seal(env, s), SESSION_MAX_AGE);
    }
    return json({ connected: true, username: s.u, expiresAt: s.e }, 200, headers);
  }

  if (p === "/auth/disconnect" && req.method === "POST") {
    if (req.headers.get("x-oc") !== "1") return json({ error: "csrf" }, 403); // another site cannot sign the user out
    // Hevy documents no revocation endpoint; the user can also remove the app in Hevy (Profile > Apps and AI plugins).
    return json({ connected: false }, 200, { "set-cookie": setCookie(SESSION, "", 0) });
  }

  if (p.startsWith("/api/")) {
    const path = p.slice(4);
    if (!allowed(req.method, path)) return json({ error: "not_allowed" }, 403);
    if (req.method === "POST" && req.headers.get("x-oc") !== "1") return json({ error: "csrf" }, 403);
    const s = await unseal<Session>(env, c[SESSION]);
    if (!s) return json({ error: "signed_out" }, 401);
    if (s.e <= Date.now() / 1000) return json({ error: "expired" }, 401);
    let upstream: Response;
    try { upstream = await fetch(API(env) + path + url.search, {
      method: req.method,
      headers: { authorization: `Bearer ${s.a}`, accept: "application/json",
        ...(req.method === "POST" ? { "content-type": "application/json" } : {}) },
      body: req.method === "POST" ? await req.text() : undefined,
    }); } catch { return json({ error: "hevy_unreachable" }, 502); }
    // Pass status through (429 has an empty body and no Retry-After; the UI backs off). Never cache user data.
    return new Response(upstream.body, { status: upstream.status,
      headers: { "content-type": upstream.headers.get("content-type") ?? "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  }

  if (env.ASSETS) return env.ASSETS.fetch(req);
  return new Response("Not found", { status: 404 });
}

function redirectHome(reason: string, cookie: string) {
  return new Response(null, { status: 302, headers: { location: `/?connect=${reason}`, "set-cookie": cookie, "cache-control": "no-store" } });
}

export default { fetch: handle };
