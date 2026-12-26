// Browser side data layer. Talks only to our Worker (/auth/session, /api/*). Workouts are cached in the browser only.
import type { HevyWorkout } from "../core/types.ts";

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
export interface Progress { done: number; total: number }
export type HevyErrorKind = "signed_out" | "expired" | "rate_limited" | "http";
export class HevyError extends Error {
  kind: HevyErrorKind;
  constructor(kind: HevyErrorKind, msg: string) { super(msg); this.kind = kind; }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** GET with backoff on 429 (Hevy sends no Retry-After; the 1,000 req / 5 min window is shared by every user). */
export async function getJson<T>(f: Fetch, path: string, opts: { tries?: number; baseMs?: number } = {}): Promise<T> {
  const tries = opts.tries ?? 6, base = opts.baseMs ?? 1000;
  for (let i = 0; i < tries; i++) {
    const r = await f("/api" + path, { credentials: "same-origin" });
    if (r.ok) return (await r.json()) as T;
    if (r.status === 401) {
      const body = await r.json().catch(() => ({}));
      throw new HevyError(body.error === "expired" ? "expired" : "signed_out", "Not signed in");
    }
    if (r.status === 429 || r.status >= 500) { await sleep(base * 2 ** i * (0.75 + Math.random() * 0.5)); continue; }
    throw new HevyError("http", `Hevy answered ${r.status}`);
  }
  throw new HevyError("rate_limited", "Hevy is busy. Try again in a few minutes.");
}

export async function session(f: Fetch): Promise<{ connected: boolean; username?: string; reason?: string }> {
  const call = async () => (await f("/auth/session", { credentials: "same-origin" })).json();
  // Refresh tokens rotate and are single use: serialise the session check across tabs so two tabs never refresh
  // with the same token (the second tab then sends the cookie the first one just received).
  const locks = (globalThis as any).navigator?.locks;
  if (locks?.request) return locks.request("oc-session", call);
  return call();
}

/** Access tokens last about an hour. On a 401, ask /auth/session once to refresh (same cross tab lock) and say if it is worth retrying. */
const refreshed = async (f: Fetch) => (await session(f).catch(() => ({ connected: false }))).connected;
async function withRefresh<T>(f: Fetch, call: () => Promise<T>): Promise<T> {
  try { return await call(); }
  catch (e) {
    if (!(e instanceof HevyError) || (e.kind !== "expired" && e.kind !== "signed_out") || !(await refreshed(f))) throw e;
    return call();
  }
}

/** Create one routine. Only a 401 is retried (Hevy refused it, so nothing was created); any other answer is returned as is. */
export async function saveRoutine(f: Fetch, body: unknown): Promise<Response> {
  const post = () => f("/api/v1/routines", { method: "POST", credentials: "same-origin",
    headers: { "content-type": "application/json", "x-oc": "1" }, body: JSON.stringify(body) });
  const r = await post();
  return r.status === 401 && (await refreshed(f)) ? post() : r;
}

/** True only when the server confirmed that the session cookie is deleted. */
export async function disconnect(f: Fetch): Promise<boolean> {
  try { return (await f("/auth/disconnect", { method: "POST", credentials: "same-origin", headers: { "x-oc": "1" } })).ok; } catch { return false; }
}

export interface ExerciseTemplate { id: string; title: string; is_custom?: boolean }
/** Hevy's exercise list, read only when a planned lift is not in the user's own log. Kept in memory only. */
export async function fetchTemplates(f: Fetch, opts: { baseMs?: number; tries?: number } = {}): Promise<ExerciseTemplate[]> {
  const out: ExerciseTemplate[] = [];
  for (let page = 1, count = 1; page <= count; page++) {
    const d = await withRefresh(f, () => getJson<{ page_count: number; exercise_templates?: ExerciseTemplate[] }>(f, `/v1/exercise_templates?page=${page}&pageSize=100`, opts));
    count = Math.min(d.page_count || 1, 30);
    out.push(...(d.exercise_templates ?? []));
  }
  return out;
}

interface Page { page: number; page_count: number; workouts: HevyWorkout[] }
const PAGE_SIZE = 10; // Hevy maximum

/** Fetch the whole history: page 1 tells the page count, the rest go out `concurrency` at a time. */
export async function fetchAllWorkouts(f: Fetch, onProgress?: (p: Progress) => void,
  opts: { concurrency?: number; baseMs?: number; maxPages?: number } = {}): Promise<HevyWorkout[]> {
  const first = await getJson<Page>(f, `/v1/workouts?page=1&pageSize=${PAGE_SIZE}`, opts);
  const total = Math.min(first.page_count || 1, opts.maxPages ?? 500);
  const pages: HevyWorkout[][] = [first.workouts ?? []];
  let done = 1;
  onProgress?.({ done, total });
  let next = 2;
  const worker = async () => {
    while (next <= total) {
      const p = next++;
      const d = await getJson<Page>(f, `/v1/workouts?page=${p}&pageSize=${PAGE_SIZE}`, opts);
      pages[p - 1] = d.workouts ?? [];
      onProgress?.({ done: ++done, total });
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, opts.concurrency ?? 3) }, worker));
  return pages.flat();
}

interface EventsPage { page: number; page_count: number; events: Array<{ type: "updated" | "deleted"; workout?: HevyWorkout; id?: string }> }

/** Apply /v1/workouts/events since the last sync to a cached history (updated = upsert, deleted = remove). */
export async function syncSince(f: Fetch, cached: HevyWorkout[], since: string, opts: { baseMs?: number } = {}): Promise<HevyWorkout[]> {
  const byId = new Map(cached.map((w) => [w.id, w]));
  const events: EventsPage["events"] = [];
  for (let page = 1; page <= 100; page++) {
    const d = await getJson<EventsPage>(f, `/v1/workouts/events?page=${page}&pageSize=${PAGE_SIZE}&since=${encodeURIComponent(since)}`, opts);
    events.push(...(d.events ?? []));
    if (page >= (d.page_count || 1)) break;
  }
  // Hevy lists events newest first: apply them oldest first so the latest edit or delete wins.
  for (const e of events.reverse()) {
    if (e.type === "updated" && e.workout) byId.set(e.workout.id, e.workout);
    if (e.type === "deleted" && e.id) byId.delete(e.id);
  }
  return [...byId.values()].sort((a, b) => Date.parse(b.start_time) - Date.parse(a.start_time));
}

interface BodyPage { page: number; page_count: number; body_measurements?: Array<{ date: string; weight_kg: number | null }> }
/** Bodyweights from /v1/body_measurements, only after the user asked for them (Sinclair screen). Kept in memory only. */
export async function fetchBodyweights(f: Fetch, opts: { baseMs?: number; maxPages?: number } = {}): Promise<Array<{ date: string; kg: number }>> {
  const out: Array<{ date: string; kg: number }> = [];
  let page = 1, count = 1;
  do {
    const d = await withRefresh(f, () => getJson<BodyPage>(f, `/v1/body_measurements?page=${page}&pageSize=${PAGE_SIZE}`, opts));
    count = Math.min(d.page_count || 1, opts.maxPages ?? 50);
    for (const m of d.body_measurements ?? []) if (m.weight_kg && m.weight_kg > 0) out.push({ date: m.date, kg: m.weight_kg });
  } while (++page <= count);
  return out;
}

/** Keep only the fields the maths reads. */
export function slim(w: HevyWorkout): HevyWorkout {
  return {
    id: w.id, title: w.title, start_time: w.start_time,
    exercises: (w.exercises ?? []).map((e) => ({
      index: e.index, title: e.title, exercise_template_id: e.exercise_template_id,
      sets: (e.sets ?? []).map((s) => ({ index: s.index, type: s.type, weight_kg: s.weight_kg, reps: s.reps })),
    })),
  };
}

export interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
export const CACHE_KEY = "oc_ws";
type PackedSet = [number, string, number | null, number | null];
type Packed = [string, string, string, Array<[number, string, string, PackedSet[]]>];
interface Cache { v: 2; user: string; at: string; ws: Packed[] }
/** Arrays instead of named fields: a 3,000 workout log went over the storage quota with the names repeated for every set. */
export const pack = (ws: HevyWorkout[]): Packed[] => ws.map((w) => [w.id, w.title, w.start_time,
  w.exercises.map((e) => [e.index, e.title, e.exercise_template_id, e.sets.map((s): PackedSet => [s.index, s.type, s.weight_kg, s.reps])])]);
export const unpack = (p: Packed[]): HevyWorkout[] => p.map(([id, title, start_time, ex]) => ({ id, title, start_time,
  exercises: ex.map(([index, title, exercise_template_id, sets]) => ({ index, title, exercise_template_id,
    sets: sets.map(([index, type, weight_kg, reps]) => ({ index, type, weight_kg, reps })) })) }));

/**
 * Whole history, but only once per browser tab: the screens are separate pages, so without this every tab click
 * would re-read every page of workouts (a 500 workout log = 50 requests against Hevy's shared rate limit).
 * After the first load, only /v1/workouts/events since the last read is asked for (usually 1 request).
 * The copy lives in sessionStorage: gone when the tab closes or on Disconnect. Storage errors just mean no cache.
 */
export async function loadHistory(f: Fetch, store: Store | null, user: string, onProgress?: (p: Progress) => void,
  opts: { concurrency?: number; baseMs?: number; maxPages?: number; now?: () => Date } = {}): Promise<HevyWorkout[]> {
  const now = opts.now ?? (() => new Date());
  // 2 minutes of overlap so a workout saved while we were reading is not missed (events are upserts, so overlap is harmless).
  const stamp = new Date(now().getTime() - 120_000).toISOString();
  let cache: { at: string; ws: HevyWorkout[] } | null = null;
  try {
    const raw = store?.getItem(CACHE_KEY);
    const c = raw ? JSON.parse(raw) : null;
    if (c && c.v === 2 && c.user === user && typeof c.at === "string" && Array.isArray(c.ws)) cache = { at: c.at, ws: unpack(c.ws) };
  } catch { cache = null; }
  let ws: HevyWorkout[] | null = null;
  if (cache) {
    try { ws = (await syncSince(f, cache.ws, cache.at, opts)).map(slim); }
    catch (e) { if (e instanceof HevyError && e.kind !== "http") throw e; ws = null; }
  }
  if (!ws) ws = (await fetchAllWorkouts(f, onProgress, opts)).map(slim);
  try { store?.setItem(CACHE_KEY, JSON.stringify({ v: 2, user, at: stamp, ws: pack(ws) } satisfies Cache)); }
  catch { try { store?.removeItem(CACHE_KEY); } catch { /* storage blocked */ } }
  return ws;
}
