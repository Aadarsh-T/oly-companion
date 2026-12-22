// Screen 1 (weak link) + demo mode. Vanilla DOM; all numbers come from core models.
import { weakLinkModel, summaryText, cleanOverCjText, type WeakLinkModel } from "../core/weaklink.ts";
import { sampleWorkouts, SAMPLE_LABEL } from "../demo/sampleLifter.ts";
import { loadHistory, fetchBodyweights, session, getJson, HevyError } from "../client/hevy.ts";
import { fromKg } from "../core/plates.ts";
import { zonesHtml } from "./zones.ts";
import { mountSinclair } from "./sinclair.ts";
import { mountSession } from "./session.ts";
import { drawCard, saveCard } from "./card.ts";
import { LIFT_LABEL, type LiftKey } from "../core/lifts.ts";
import { collectSets } from "../core/bests.ts";
import { parseMap, setMapping, mappableExercises, applyMap } from "../core/custom.ts";
import type { HevyWorkout, SetRef } from "../core/types.ts";
import { snapshot, parseSnapshot, sinceText } from "../core/since.ts";
import { tabPrints, parsePrints, tabDot } from "../core/tabdot.ts";

// Custom exercise map (template id -> lift): first party cookie oc_map, this browser only.
const readMap = () => {
  const raw = document.cookie.split("; ").find((c) => c.startsWith("oc_map="));
  try { return parseMap(raw ? decodeURIComponent(raw.slice(7)) : null); } catch { return {}; }
};
const writeMap = (m: Record<string, LiftKey>) => {
  document.cookie = `oc_map=${encodeURIComponent(JSON.stringify(m))}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
};
let rawWs: HevyWorkout[] = [];
let username = "";
// localStorage helpers (per-browser conveniences only; every read/write may throw in private modes).
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } } };

const main = document.getElementById("main")!;
const who = document.getElementById("who")!;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
// All maths is in kg; display follows the Hevy profile unit (weight_unit "kg" | "lbs").
let unit: "kg" | "lb" = "kg";
const kg = (n: number) => { const v = Math.round(fromKg(n, unit) * 10) / 10; return Number.isInteger(v) ? String(v) : v.toFixed(1); };
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

// Ratio rows share one scale so bars compare: 50% to 100%.
const LO = 0.5, HI = 1.0;
const pos = (v: number) => `${Math.max(0, Math.min(100, ((v - LO) / (HI - LO)) * 100)).toFixed(1)}%`;

function setLink(s: SetRef, demo: boolean) {
  const t = `${esc(s.workoutTitle)}, ${day(s.date)}, set ${s.setIndex + 1}`;
  return demo ? `<span class="num" title="${t}">${kg(s.weightKg)}</span>`
    : `<a class="num" href="https://hevy.com/workout/${encodeURIComponent(s.workoutId)}" title="${t}">${kg(s.weightKg)}</a>`;
}

// "Since your last visit": signed in, 12 week window only (other windows change the verdict on purpose).
const sinceKey = () => "oc_last_seen:" + username;
function sinceHtml(m: WeakLinkModel, ws: HevyWorkout[], demo: boolean) {
  if (demo || !username || m.windowWeeks !== 12 || m.thin) return "";
  const cur = snapshot(m, ws.length, Date.now()), prev = parseSnapshot(store.get(sinceKey()));
  if (!prev) { store.set(sinceKey(), JSON.stringify(cur)); return ""; }
  const t = sinceText(prev, cur, kg, unit, day);
  return t ? `<p class="caption-5 since" id="since">${esc(t)} <button type="button" class="linkbtn caption-5" id="since-x" aria-label="Dismiss: since your last visit">Dismiss</button></p>` : "";
}
function render(m: WeakLinkModel, ws: HevyWorkout[], demo: boolean) {
  const statusWord = { low: "below range", in: "in range", high: "above range", missing: "no data" } as const;
  const isLim = (i: number) => { const r = m.ratios[i];
    return !r.def.context && !!m.limiter && (r.status === "low" ? r.def.lowMeans : r.def.highMeans) === m.limiter && r.status !== "in"; };
  // UX.md: rows that drive the verdict (snatch/C&J and clean/back squat, which the verdict rests on; the limiter, anything out of range) stay visible.
  const key = (i: number) => i < 2 || isLim(i) || (!m.ratios[i].def.context && (m.ratios[i].status === "low" || m.ratios[i].status === "high"));
  const rowHtml = m.ratios.map((r, i) => {
    const lim = isLim(i);
    const band = `left:${pos(r.def.lo || LO)};width:calc(${pos(r.def.hi)} - ${pos(r.def.lo || LO)})`;
    const fill = r.value === null ? "" : `<div class="fill" style="width:${pos(r.value)}"></div>${lim ? `<div class="mark" style="left:${pos(r.value)}"></div>` : ""}`;
    return `<div class="row${lim ? " limiter" : ""}">
      <div><p class="body-6 label-in">${esc(r.def.label)}</p>
        <div class="track" aria-hidden="true"><div class="band" style="${band}"></div>${fill}</div></div>
      <p class="body-6 r num">${r.value === null ? "–" : pct(r.value)}</p>
      <p class="caption-5 r status">${r.def.lo === 0 && r.status === "in" ? "not limiting" : statusWord[r.status]}${r.estimated ? ", est." : ""}<span class="sr">; range ${r.def.lo ? pct(r.def.lo) + " to " : "up to "}${pct(r.def.hi)}</span></p>
    </div>`;
  });
  const shown = rowHtml.filter((_, i) => key(i)), rest = rowHtml.filter((_, i) => !key(i));
  const rows = shown.join("") + (rest.length ? `<details class="more allr"><summary class="caption-4">Show all ${m.ratios.length} ratios</summary>${rest.join("")}</details>` : "");

  const all = collectSets(ws);
  const since = Date.now() - m.windowWeeks * 7 * 864e5;
  const evidence = m.bests.filter((b) => b.recent).slice(0, 6).map((b) => {
    const bucket = all.get(b.lift as LiftKey)!;
    const heavy = [...bucket.made.filter((s) => s.reps === 1), ...bucket.missed]
      .filter((s) => Date.parse(s.date) >= since && s.weightKg >= 0.85 * b.recent!.weightKg)
      .sort((x, y) => Date.parse(x.date) - Date.parse(y.date)).slice(-12);
    const missed = new Set(bucket.missed);
    const same = (x: SetRef, y: SetRef) => x.workoutId === y.workoutId && x.exerciseIndex === y.exerciseIndex && x.setIndex === y.setIndex;
    const oly = ["snatch", "cleanJerk", "clean", "jerk"].includes(b.lift);
    const att = heavy.map((s) => missed.has(s) ? `<span class="num miss">${kg(s.weightKg)}<span class="sr"> missed</span></span>`
      : `<span class="num${same(s, b.recent!) ? " best" : ""}">${kg(s.weightKg)}</span>`).join("");
    const mr = b.makeRate ? `${b.makeRate.made} of ${b.makeRate.made + b.makeRate.missed}` : "";
    return `<tr><td class="body-5 ev-lift">${esc(b.label)}</td><td class="r body-6 ev-best">${setLink(b.recent!, demo)}<span class="ph caption-5"> ${unit}</span></td>
      <td class="caption-5 ev-date">${day(b.recent!.date)}</td><td class="body-6 ev-att"><div class="attempts">${oly ? (att || '<span class="caption-5">none in this window</span>') : `<span class="caption-5">best set ${kg(b.recent!.weightKg)} x ${b.recent!.reps}</span>`}</div></td>
      <td class="r body-6 ev-made">${mr ? `<span class="ph caption-5">made </span><span class="num">${mr}</span>` : ""}</td></tr>`;
  }).join("");

  const map = readMap();
  const unknown = demo ? [] : mappableExercises(rawWs, map);
  const opts = (sel: LiftKey | null) => `<option value="">Not counted</option>` + (Object.keys(LIFT_LABEL) as LiftKey[])
    .map((k) => `<option value="${k}"${k === sel ? " selected" : ""}>${LIFT_LABEL[k]}</option>`).join("");
  const nMapped = unknown.filter((u) => u.mapped).length;
  const mapping = unknown.length ? `<details class="stack-8 mapbox"${nMapped ? " open" : ""}>
      <summary class="body-5 sum">Other exercises in your log <span class="caption-5">${nMapped ? `${nMapped} mapped` : `${unknown.length} not counted`}</span></summary>
      <p class="caption-5">Exercises with a load that this page does not count (bench press and the like are fine to leave). If one is really a snatch, clean, jerk, squat or pull under your own name, say which. Kept in a cookie in this browser only.</p>
      <table class="map"><thead><tr class="caption-3"><th>Exercise in Hevy</th><th class="r">Sets</th><th>Counts as</th></tr></thead><tbody>
      ${unknown.map((u) => `<tr><td class="body-6">${esc(u.title)}</td><td class="r body-6 num">${u.sets}</td>
        <td><select class="caption-4" data-map="${esc(u.id)}" aria-label="${esc(u.title)} counts as">${opts(u.mapped)}</select></td></tr>`).join("")}
      </tbody></table></details>` : "";
  main.innerHTML = `<div class="stack-32">
    <div class="stack-8">
      <h1 class="heading-5">Weak link</h1>
      <p class="caption-5">Best made lift in the last ${m.windowWeeks} weeks, compared with published coaching ranges.</p>
      <nav class="segs" aria-label="Window">${WINDOWS.map((w) => `<a class="seg caption-4${w === m.windowWeeks ? " on" : ""}" href="${q(`view=weak&win=${w}`)}"${w === m.windowWeeks ? ' aria-current="page"' : ""}>${w === 52 ? "1 year" : `${w} weeks`}</a>`).join("")}</nav>
    </div>
    <div class="stack-8"><div class="verdict"><p class="body-3">${esc(m.verdict)}</p></div>
    ${sinceHtml(m, ws, demo)}
    ${m.cleanOverCj ? `<p class="caption-5 note">${esc(cleanOverCjText(m.cleanOverCj, kg, unit))}</p>` : ""}</div>
    ${m.thin && !demo ? `<div class="stack-12 thinbox"><p class="body-6">See every screen with sixteen weeks of synthetic training, or log a few lifts in Hevy and come back.</p>
      <div class="btnrow"><a class="btn button-sm btn-primary" href="/app/?demo=1">Try the sample lifter</a></div>
      <details class="more"><summary class="caption-4">What to log in Hevy</summary><ul class="caption-5 totals">
        <li>Hevy's built-in Snatch, Clean and Jerk, Clean, Jerk, Power Snatch or Power Clean.</li>
        <li>Front Squat and Squat (Barbell), so the strength ratios can be worked out.</li>
        <li>Normal sets with weight and reps. Log a miss as a failure set of one rep, or as 0 reps.</li>
        <li>Lifts under your own exercise names can be counted with "Other exercises in your log" below.</li></ul></details></div>` : ""}
    ${m.thin ? "" : `<section class="stack-8" aria-labelledby="h-ratios">
      <h2 id="h-ratios" class="heading-6">Ratios</h2>
      <div class="hdr caption-3"><span>Grey band: coaching range. Scale 50% to 100%.</span><span class="r">Yours</span><span class="r"></span></div>
      <div class="rows">${rows}</div>
      <details class="more"><summary class="caption-4">How the ranges were set</summary><p class="caption-5">Ranges: Greg Everett, Catalyst Athletics ("a very loose guideline"); Bob Takano, Breaking Muscle (Soviet averages of elite lifters); front to back squat: Christian Bosse (a coach's range, high bar squat, shown for context only).${m.ratios.some((r) => r.estimated) ? " est.: no squat single in this window, so the 1 rep max is estimated from your best set of 2 to 5 reps (Epley)." : ""} <a href="/sources/">Sources</a></p></details>
    </section>`}
    ${evidence ? `<details class="more stack-8"${m.thin ? " open" : ""}>
      <summary class="body-5 sum" id="h-ev">See the lifts behind this <span class="caption-5">${m.bests.filter((b) => b.recent).slice(0, 6).length} lifts, ${m.windowWeeks === 52 ? "1 year" : m.windowWeeks + " weeks"}</span></summary>
      <table class="ev"><thead><tr class="caption-3"><th>Lift</th><th class="r">Best (${unit})</th><th>Date</th><th>Heavy singles, 85% and up</th><th class="r">Made, ${m.windowWeeks} wk</th></tr></thead>
      <tbody>${evidence}</tbody></table>
      <p class="caption-5">Struck through: missed (a failure set of one rep, or a set logged with 0 reps). Warmups are ignored.</p>
    </details>` : ""}
    ${m.thin ? "" : `<div class="stack-8"><div class="btnrow"><button id="copysum" class="btn button-sm" type="button">Copy as text for your coach</button>
      <button id="savecard" class="btn button-sm" type="button">Save as image</button></div>
      <p id="copymsg" class="caption-5" role="status"></p></div>`}
    ${mapping}
  </div>`;
  const sx = document.getElementById("since-x");
  if (sx) sx.onclick = () => { store.set(sinceKey(), JSON.stringify(snapshot(m, ws.length, Date.now()))); sx.parentElement?.remove(); };
  const cb = document.getElementById("copysum");
  if (cb) cb.onclick = async () => {
    const text = summaryText(m, { w: kg, unit, day });
    const msg = document.getElementById("copymsg")!;
    try { await navigator.clipboard.writeText(text); msg.textContent = "Copied. Paste it into a message."; }
    catch { msg.innerHTML = `<textarea class="caption-4 copybox" rows="8" readonly aria-label="Summary text">${esc(text)}</textarea>`;
      (msg.querySelector("textarea") as HTMLTextAreaElement).select(); }
  };
  const sc = document.getElementById("savecard") as HTMLButtonElement | null;
  if (sc) sc.onclick = async () => {
    const msg = document.getElementById("copymsg")!;
    sc.disabled = true;
    try {
      const how = await saveCard(await drawCard(m, { w: kg, unit, day, isLimiter: isLim, sample: demo }), `weak-link-${new Date().toISOString().slice(0, 10)}.png`);
      msg.textContent = how === "shared" ? "Shared." : how === "downloaded" ? "Image saved. Made in this browser; nothing was uploaded." : "";
    } catch { msg.textContent = "This browser could not make the image. Copy as text works instead."; }
    finally { sc.disabled = false; }
  };
  main.querySelectorAll<HTMLSelectElement>("[data-map]").forEach((el) => (el.onchange = () => {
    writeMap(setMapping(readMap(), el.dataset.map!, el.value as LiftKey | ""));
    show(applyMap(rawWs, readMap()), false);
  }));
}

const params = new URLSearchParams(location.search);
const WINDOWS = [8, 12, 52] as const; // 12 = default: one training cycle; 8 = this block; 52 = the year
const VIEWS = [["weak", "Weak link"], ["zones", "Training load"], ["sinclair", "Sinclair"], ["session", "Next session"]] as const;
/** Link to another view, keeping demo mode. */
// Links keep the demo flag and the chosen windows (weak link ?win=, zones ?weeks=) across tabs unless the link sets them.
const q = (extra: string) => {
  const keep = ["win", "weeks"].filter((k) => params.has(k) && !new RegExp(`(^|&)${k}=`).test(extra))
    .map((k) => `&${k}=${encodeURIComponent(params.get(k)!)}`).join("");
  return "/app/?" + (params.has("demo") ? "demo=1&" : "") + extra + keep;
};
function nav(view: string, dot: string | null = null) {
  const el = document.getElementById("tabs");
  if (!el) return;
  el.innerHTML = VIEWS.map(([k, label]) => `<a class="tab caption-4${k === view ? " on" : ""}" href="${q("view=" + k)}"${k === view ? ' aria-current="page"' : ""}>${label}${k === dot ? '<span class="tdot" aria-hidden="true"></span><span class="sr"> (updated since you last opened it)</span>' : ""}</a>`).join("");
}
// One dot on the first tab whose result changed since it was last opened (signed in only; per Hevy user, this browser).
function tabDotFor(ws: HevyWorkout[], view: string, demo: boolean): string | null {
  if (demo || !username) return null;
  const key = "oc_tabs:" + username;
  const { dot, next } = tabDot(parsePrints(store.get(key)), tabPrints(ws, new Date()), view);
  store.set(key, JSON.stringify(next));
  return dot;
}
function show(ws: HevyWorkout[], demo: boolean) {
  // Returning users (UX.md): last tab and windows are remembered in localStorage (oc_ prefix); a URL value wins.
  const v = params.get("view") ?? store.get("oc_view");
  const view = v === "zones" || v === "sinclair" || v === "session" ? v : "weak";
  store.set("oc_view", view);
  let dot: string | null = null;
  try { dot = tabDotFor(ws, view, demo); } catch { /* a dot is never worth breaking the page */ }
  nav(view, dot);
  const banner = "";
  if (demo && !document.getElementById("demobar")) document.querySelector(".tabs-bar")?.insertAdjacentHTML("afterend",
    `<div id="demobar" class="demobar"><div class="demobar-in"><span class="caption-4">${SAMPLE_LABEL} · not your data</span><a class="caption-4" href="/auth/start">Use my Hevy data</a></div></div>`);
  if (view === "session") {
    mountSession(main, banner, ws, { demo, unit, esc });
    document.title = "Next session · Oly Companion for Hevy";
  } else if (view === "sinclair") {
    mountSinclair(main, banner, ws, { demo, kg, unit, esc, loadBodyweights: () => fetchBodyweights(fetch.bind(window)) });
    document.title = "Sinclair · Oly Companion for Hevy";
  } else if (view === "zones") {
    const weeks = (params.get("weeks") ?? store.get("oc_weeks")) === "8" ? 8 : 4;
    store.set("oc_weeks", String(weeks));
    main.innerHTML = banner + zonesHtml(ws, new Date(), weeks, { demo, kg, unit, esc, q });
    document.title = "Training load · Oly Companion for Hevy";
  } else {
    const w0 = Number(params.get("win") ?? store.get("oc_win"));
    const win = (WINDOWS as readonly number[]).includes(w0) ? w0 : 12;
    store.set("oc_win", String(win));
    render(weakLinkModel(ws, new Date(), { weeks: win }), ws, demo);
    if (banner) main.insertAdjacentHTML("afterbegin", banner);
  }
}

function empty(msg: string) {
  main.innerHTML = `<div class="stack-16"><h1 class="heading-5">Weak link</h1><p class="body-3">${esc(msg)}</p>
    <p><a class="btn button-sm" href="/app/?demo=1">Try the sample lifter</a></p></div>`;
}

async function boot() {
  const demo = params.has("demo");
  if (demo) {
    const ws = sampleWorkouts(new Date());
    who.textContent = "";
    show(ws, true);
    return;
  }
  const s = await session(fetch.bind(window)).catch(() => ({ connected: false }));
  if (!s.connected) {
    const r = (s as { reason?: string }).reason;
    location.href = "/?connect=" + (r === "expired" ? "expired" : r === "hevy_unavailable" ? "unavailable" : "signin");
    return;
  }
  who.textContent = (s as any).username ?? "";
  username = (s as any).username ?? "";
  const disc = document.getElementById("disc") as HTMLButtonElement | null;
  if (disc) {
    disc.hidden = false;
    disc.onclick = async () => {
      await fetch("/auth/disconnect", { method: "POST" }).catch(() => null);
      try { sessionStorage.clear(); } catch { /* storage blocked */ }
      // The per-user summaries (since-last-visit snapshot, tab fingerprints) hold best weights: Disconnect removes them too.
      try { Object.keys(localStorage).filter((k) => k.startsWith("oc_last_seen:") || k.startsWith("oc_tabs:")).forEach((k) => localStorage.removeItem(k)); } catch { /* storage blocked */ }
      location.href = "/?connect=disconnected";
    };
  }
  try {
    const info = await getJson<{ data?: { weight_unit?: string } }>(fetch.bind(window), "/v1/user/info").catch((e) => {
      if (e instanceof HevyError && e.kind !== "http") throw e; return {};
    });
    unit = info.data?.weight_unit === "lbs" ? "lb" : "kg";
    let store: Storage | null = null;
    try { store = window.sessionStorage; } catch { /* storage blocked: read Hevy every time */ }
    const ws = await loadHistory(fetch.bind(window), store, (s as any).username ?? "", (p) => {
      main.setAttribute("aria-busy", "true");
      main.querySelector(".skel")?.setAttribute("style", `width:${Math.round((p.done / p.total) * 100)}%`);
      const msg = document.getElementById("loadmsg");
      if (msg && p.total > 1) { msg.hidden = false; msg.textContent = `Reading your Hevy log: ${p.done} of ${p.total} pages. Only the first visit reads it all.`; }
    });
    main.removeAttribute("aria-busy");
    if (!ws.length) return empty("Your Hevy log has no workouts yet.");
    rawWs = ws;
    show(applyMap(ws, readMap()), false);
  } catch (e) {
    if (e instanceof HevyError && (e.kind === "expired" || e.kind === "signed_out")) { location.href = "/?connect=expired"; return; }
    empty(e instanceof Error ? e.message : "Something went wrong while reading Hevy.");
  }
}
// One-time welcome (UX.md): native <dialog>, shown once; any close sets oc_seen_welcome. "How it works" reopens it.
const CARDS = [
  ["Find the lift holding your total back", "Oly Companion compares your snatch, clean & jerk and squats from your Hevy log with published coaching ratios, and says which lift is behind."],
  ["Read only, kept in your browser", "It reads your workouts to find your bests. It writes to Hevy only when you press Save to Hevy. Nothing is stored on our server and no AI model sees your data."],
  ["Start with Weak link", "Weak link gives the verdict. Training load, Sinclair and Next session go deeper when you want them."],
] as const;
function welcome(opener?: HTMLElement) {
  let dlg = document.getElementById("welcome") as HTMLDialogElement | null;
  if (!dlg) {
    document.body.insertAdjacentHTML("beforeend", `<dialog id="welcome" class="welcome" aria-labelledby="wl-t"><div class="stack-16">
      <div class="wl-top"><p class="caption-5" id="wl-n"></p><button type="button" class="linkbtn caption-4" data-wl="skip">Skip</button></div>
      <h2 class="heading-5" id="wl-t"></h2><p class="body-5" id="wl-p"></p>
      <div class="btnrow" id="wl-b"></div></div></dialog>`);
    dlg = document.getElementById("welcome") as HTMLDialogElement;
    dlg.addEventListener("close", () => { store.set("oc_seen_welcome", "1"); (dlg as any)._opener?.focus?.(); });
  }
  const d = dlg;
  (d as any)._opener = opener;
  const step = (i: number) => {
    d.querySelector("#wl-n")!.textContent = `${i + 1} of ${CARDS.length}`;
    d.querySelector("#wl-t")!.textContent = CARDS[i][0];
    d.querySelector("#wl-p")!.textContent = CARDS[i][1];
    const last = i === CARDS.length - 1;
    d.querySelector("#wl-b")!.innerHTML = last
      ? `<button type="button" class="btn button-sm btn-primary" data-wl="close">Start</button>${params.has("demo") ? "" : `<a class="btn button-sm" href="/app/?demo=1">Try the sample lifter</a>`}`
      : `<button type="button" class="btn button-sm btn-primary" data-wl="next">Next</button>`;
    d.querySelectorAll<HTMLButtonElement>("[data-wl]").forEach((b) => (b.onclick = () => b.dataset.wl === "next" ? step(i + 1) : d.close()));
    (d.querySelector("#wl-b button") as HTMLButtonElement).focus();
  };
  if (!d.open) d.showModal();
  step(0);
}
function helpButton() {
  const wrap = document.querySelector(".who-wrap");
  if (!wrap || document.getElementById("howit")) return;
  wrap.insertAdjacentHTML("afterbegin", `<button id="howit" class="linkbtn caption-5" type="button">How it works</button> `);
  const b = document.getElementById("howit") as HTMLButtonElement;
  b.onclick = () => welcome(b);
}
helpButton();
boot().then(() => { if (!store.get("oc_seen_welcome") && document.getElementById("tabs")?.children.length) welcome(); });
