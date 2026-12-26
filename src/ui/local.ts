// Settings that must never reach a server (typed bodyweight, Sinclair table, exercise map): localStorage, because the browser
// sends a cookie with every request. If storage is blocked they last until the page is left.
const mem = new Map<string, string>();
export function getLocal(k: string): string | null {
  try { return localStorage.getItem(k) ?? mem.get(k) ?? null; } catch { return mem.get(k) ?? null; }
}
export function setLocal(k: string, v: string) {
  mem.set(k, v);
  try { localStorage.setItem(k, v); } catch { /* storage blocked */ }
}
const OLD = ["oc_pref", "oc_map"];
export function dropOldCookies() { for (const k of OLD) document.cookie = `${k}=; Path=/; Max-Age=0; SameSite=Lax`; }
/** Earlier versions kept these two in cookies: move them over once, then delete the cookies. */
export function moveOldCookies() {
  for (const k of OLD) {
    const raw = document.cookie.split("; ").find((c) => c.startsWith(k + "="));
    if (raw && getLocal(k) === null) try { setLocal(k, decodeURIComponent(raw.slice(k.length + 1))); } catch { /* malformed: drop it */ }
  }
  dropOldCookies();
}
