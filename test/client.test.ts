import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchAllWorkouts, getJson, syncSince, loadHistory, CACHE_KEY, HevyError, session } from "../src/client/hevy.ts";
import { sampleWorkouts } from "../src/demo/sampleLifter.ts";

const all = sampleWorkouts(new Date("2026-12-20T20:00:00Z"));
const pageCount = Math.ceil(all.length / 10);
function fakeApi(opts: { fail429?: number } = {}) {
  let n429 = opts.fail429 ?? 0;
  const seen: string[] = [];
  const f = async (u: string) => {
    seen.push(u);
    if (n429-- > 0) return new Response("", { status: 429 });
    const url = new URL("https://x" + u);
    if (url.pathname === "/api/v1/workouts") {
      const p = Number(url.searchParams.get("page"));
      return Response.json({ page: p, page_count: pageCount, workouts: all.slice((p - 1) * 10, p * 10) });
    }
    if (url.pathname === "/api/v1/workouts/events") {
      return Response.json({ page: 1, page_count: 1, events: [
        { type: "deleted", id: all[0].id },
        { type: "updated", workout: { ...all[1], title: "Edited" } }] });
    }
    return new Response("", { status: 404 });
  };
  return { f, seen };
}

test("fetches every page once, in order, with progress", async () => {
  const { f, seen } = fakeApi();
  const prog: number[] = [];
  const ws = await fetchAllWorkouts(f, (p) => prog.push(p.done), { concurrency: 3, baseMs: 1 });
  assert.deepEqual(ws.map((w) => w.id), all.map((w) => w.id));
  assert.equal(seen.length, pageCount);
  assert.equal(prog.at(-1), pageCount);
});

test("backs off on 429 then succeeds; gives up with a rate_limited error", async () => {
  const { f, seen } = fakeApi({ fail429: 2 });
  const d = await getJson<any>(f, "/v1/workouts?page=1&pageSize=10", { baseMs: 1 });
  assert.equal(d.page, 1);
  assert.equal(seen.length, 3);
  const { f: f2 } = fakeApi({ fail429: 99 });
  await assert.rejects(getJson(f2, "/v1/workouts?page=1", { baseMs: 1, tries: 3 }), (e: any) => e instanceof HevyError && e.kind === "rate_limited");
});

test("401 expired surfaces as an expired error", async () => {
  const f = async () => Response.json({ error: "expired" }, { status: 401 });
  await assert.rejects(getJson(f, "/v1/workouts"), (e: any) => e.kind === "expired");
});

test("events sync applies deletes and updates", async () => {
  const { f } = fakeApi();
  const ws = await syncSince(f, all, "2026-12-01T00:00:00Z", { baseMs: 1 });
  assert.equal(ws.length, all.length - 1);
  assert.equal(ws[0].title, "Edited");
});

function memStore(full = false) {
  const m = new Map<string, string>();
  return { m, getItem: (k: string) => m.get(k) ?? null, removeItem: (k: string) => { m.delete(k); },
    setItem: (k: string, v: string) => { if (full) throw new Error("QuotaExceededError"); m.set(k, v); } };
}

test("history: first load reads every page and caches; next load asks only for events", async () => {
  const store = memStore();
  const a = fakeApi();
  const ws1 = await loadHistory(a.f, store, "lifter", undefined, { baseMs: 1 });
  assert.equal(ws1.length, all.length);
  assert.equal(a.seen.length, pageCount);
  assert.ok(store.m.has(CACHE_KEY));
  const b = fakeApi();
  const ws2 = await loadHistory(b.f, store, "lifter", undefined, { baseMs: 1 });
  assert.equal(b.seen.length, 1);
  assert.match(b.seen[0], /\/workouts\/events\?/);
  assert.equal(ws2.length, all.length - 1);
  assert.equal(ws2[0].title, "Edited");
});

test("history: another user, a corrupt cache, a full store or a failing events call fall back to a full read", async () => {
  const store = memStore();
  await loadHistory(fakeApi().f, store, "lifter", undefined, { baseMs: 1 });
  const other = fakeApi();
  await loadHistory(other.f, store, "someone-else", undefined, { baseMs: 1 });
  assert.equal(other.seen.length, pageCount);
  store.m.set(CACHE_KEY, "{not json");
  const bad = fakeApi();
  assert.equal((await loadHistory(bad.f, store, "lifter", undefined, { baseMs: 1 })).length, all.length);
  const full = memStore(true);
  assert.equal((await loadHistory(fakeApi().f, full, "lifter", undefined, { baseMs: 1 })).length, all.length);
  assert.equal(full.m.size, 0);
  const s2 = memStore();
  await loadHistory(fakeApi().f, s2, "lifter", undefined, { baseMs: 1 });
  const seen: string[] = [];
  const evFails = async (u: string) => {
    seen.push(u);
    if (u.includes("/events")) return new Response("", { status: 404 });
    return fakeApi().f(u);
  };
  assert.equal((await loadHistory(evFails, s2, "lifter", undefined, { baseMs: 1 })).length, all.length);
  assert.equal(seen.length, 1 + pageCount);
});

test("history: an expired session during the events call still sends the user to sign in", async () => {
  const store = memStore();
  await loadHistory(fakeApi().f, store, "lifter", undefined, { baseMs: 1 });
  const f = async () => Response.json({ error: "expired" }, { status: 401 });
  await assert.rejects(loadHistory(f, store, "lifter", undefined, { baseMs: 1 }), (e: any) => e.kind === "expired");
});

test("events sync: newest event wins (Hevy lists newest first)", async () => {
  const f = async () => Response.json({ page: 1, page_count: 1, events: [
    { type: "updated", workout: { ...all[2], title: "Second edit" } },
    { type: "updated", workout: { ...all[2], title: "First edit" } },
    { type: "updated", workout: { ...all[3], title: "Recreated" } },
    { type: "deleted", id: all[3].id }] });
  const ws = await syncSince(f, all, "2026-12-01T00:00:00Z", { baseMs: 1 });
  assert.equal(ws.find((w) => w.id === all[2].id)?.title, "Second edit");
  assert.equal(ws.find((w) => w.id === all[3].id)?.title, "Recreated");
});

test("session() runs under a cross-tab Web Lock when the browser has one", async () => {
  const names: string[] = [];
  const nav = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { configurable: true,
    value: { locks: { request: async (n: string, cb: () => Promise<unknown>) => { names.push(n); return cb(); } } } });
  try {
    const s = await session((async () => Response.json({ connected: true, username: "x" })) as any);
    assert.deepEqual([names, s.connected], [["oc-session"], true]);
  } finally { if (nav) Object.defineProperty(globalThis, "navigator", nav); }
});
