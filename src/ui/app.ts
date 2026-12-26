// Screen 1 (weak link) + demo mode. Vanilla DOM; all numbers come from core models.
import { weakLinkModel, noOly, cleanFromSquat, summaryText, cleanOverCjShort, type WeakLinkModel } from "../core/weaklink.ts";
import { sampleWorkouts, SAMPLE_LABEL } from "../demo/sampleLifter.ts";
import { loadHistory, fetchBodyweights, session, getJson, HevyError, disconnect } from "../client/hevy.ts";
import { fromKg } from "../core/plates.ts";
import { zonesHtml } from "./zones.ts";
import { mountSinclair, readPrefs } from "./sinclair.ts";
import { mountSession } from "./session.ts";
import { getLocal, setLocal, moveOldCookies, dropOldCookies } from "./local.ts";
import { drawCard, saveCard } from "./card.ts";
import { rollNumbers } from "./flow.ts";
import { barbell } from "./barbell.ts";
import confetti from "canvas-confetti";
import { demoBestSticker, earnedStickers, parseHave, sinclairHigh, parseHigh, type Sticker } from "../core/stickers.ts";
import { LIFT_LABEL, type LiftKey } from "../core/lifts.ts";
import { collectSets } from "../core/bests.ts";
import { parseMap, setMapping, mappableExercises, applyMap } from "../core/custom.ts";
import type { HevyWorkout, SetRef } from "../core/types.ts";
import { snapshot, parseSnapshot, sinceText } from "../core/since.ts";
import { tabPrints, parsePrints, tabDot } from "../core/tabdot.ts";

// Custom exercise map (template id -> lift): local storage oc_map, this browser only.
moveOldCookies();
const readMap = () => parseMap(getLocal("oc_map"));
const writeMap = (m: Record<string, LiftKey>) => setLocal("oc_map", JSON.stringify(m));
let rawWs: HevyWorkout[] = [];
let username = "";
// localStorage helpers (per-browser conveniences only; every read/write may throw in private modes).
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } } };

// Data that came from Hevy: the tab's workout copy and the per-user summaries. Cleared whenever the connection has ended (Disconnect,
// expired, or access removed in Hevy). `all` (Disconnect) also removes every setting, the typed bodyweight and the exercise map.
const BYE = "oc_bye";
function wipe(all: boolean) {
  try { sessionStorage.clear(); } catch { /* storage blocked */ }
  try {
    const own = ["oc_last_seen:", "oc_tabs:", "oc_stickers:", "oc_sinclair_high:"];
    Object.keys(localStorage).filter((k) => all ? k.startsWith("oc_") : own.some((o) => k.startsWith(o))).forEach((k) => localStorage.removeItem(k));
    // Tells other open tabs (storage event) to drop their copy too, and why.
    localStorage.setItem(BYE, all ? "disconnected" : "expired"); localStorage.removeItem(BYE);
  } catch { /* storage blocked */ }
  if (all) dropOldCookies();
}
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
// REDESIGN s4.1: the verdict as a huge headline naming the lift.
function headlineFor(m: WeakLinkModel): string {
  if (m.thin) return m.bests.some((b) => (b.lift === "snatch" || b.lift === "cleanJerk") && b.recent) ? "Not enough lifts yet" : "Empty bar";
  switch (m.limiter) {
    case "snatch": return "Your snatch";
    case "cleanJerk": return "Your clean & jerk";
    case "clean": return "Your clean";
    case "jerk": return "Your jerk";
    case "backSquat": case "frontSquat": return "Squat strength";
    default: return "Nothing lagging";
  }
}
// Competition collars weigh 2.5 kg each; most gyms use light clips, so they are counted only when the lifter says so (Next session, bar settings).
const collarPref = (): boolean => { try { return localStorage.getItem("oc_collars") === "1"; } catch { return false; } };
const barPref = (): 20 | 15 => { try { return localStorage.getItem("oc_bar") === "15" ? 15 : 20; } catch { return 20; } };
// Two loaded bars: best snatch and best clean & jerk in the window, scoreboard numbers beside them.
function boardBars(m: WeakLinkModel): string {
  const lifts = (["snatch", "cleanJerk"] as LiftKey[]).map((k) => m.bests.find((b) => b.lift === k && b.recent)).filter(Boolean);
  if (!lifts.length) return `<div class="bars">${barbell(unit === "lb" ? 45 : 20, { unit, bar: barPref(), collars: collarPref(), animate: true })}</div>`;
  return `<div class="bars">${lifts.map((b) => {
    const v = Math.round(fromKg(b!.recent!.weightKg, unit) * 10) / 10;
    const lim = b!.lift === m.limiter;
    return `<div class="lift${lim ? " lagging" : ""}"><p class="lift-n"><span class="score" data-flow="${kg(b!.recent!.weightKg)}" data-flow-id="${b!.lift}">${kg(b!.recent!.weightKg)}</span><small>${unit}</small><span class="lift-t">${b!.lift === "snatch" ? "Snatch" : "Clean & jerk"}</span></p>${barbell(v, { unit, bar: barPref(), collars: collarPref(), animate: true })}</div>`;
  }).join("")}</div>`;
}
const sinceKey = () => "oc_last_seen:" + username;
const stickKey = () => "oc_stickers:" + username;
// REDESIGN s5: a plate sticker for an earned moment; one confetti burst (plate colours) only for a new best.
function stickerHtml(st: Sticker): string {
  const [big, small] = st.kind === "best" ? [kg(st.kg!), st.title.replace("New best ", "New best · ")] : st.kind === "first" ? ["GO", "Bar loaded"]
    : st.kind === "sinclair" ? [st.id.split(":")[1].split(".")[0], "Sinclair high"] : ["ALL IN", "Balanced"];
  return `<span class="sticker st-${st.kind}" role="img" aria-label="Sticker: ${esc(st.title)}${st.kind === "best" ? ` ${kg(st.kg!)} ${unit}` : ""}"><b>${esc(big)}</b><small>${esc(small)}</small></span>`;
}
// Fire the burst where it can be seen: if the welcome dialog is open, wait until it closes.
function burstSoon(onFire?: () => void) {
  setTimeout(() => {
    const go = () => { burst(); onFire?.(); };
    const dlg = document.querySelector<HTMLDialogElement>("dialog#welcome[open]");
    if (dlg) dlg.addEventListener("close", () => setTimeout(go, 250), { once: true }); else go();
  }, 350);
}
function burst() {
  confetti({ particleCount: 90, spread: 70, origin: { y: 0.3 }, shapes: ["circle"], colors: ["#E0312B", "#2563C9", "#F5C518", "#2E9E5B", "#F4F2EC"], disableForReducedMotion: true });
}
// "New Sinclair high. Frame it." - once per high, stored per user + table; one confetti burst. Kept on screen across redraws.
// The newest earned sticker, for the share card (ids: first | balanced | best:<lift>:<kg> | sinclair:<score>).
function latestSticker(): { big: string; small: string; ring: string } | undefined {
  if (!username) return undefined;
  let have: string[] = [];
  try { have = parseHave(localStorage.getItem(stickKey())); } catch { return undefined; }
  const id = have[have.length - 1];
  if (!id) return undefined;
  const [k, a, b] = id.split(":");
  if (k === "first") return { big: "GO", small: "Bar loaded", ring: "#2563C9" };
  if (k === "balanced") return { big: "ALL IN", small: "Balanced", ring: "#F5C518" };
  if (k === "sinclair" && a) return { big: a.split(".")[0], small: "Sinclair high", ring: "#2E9E5B" };
  if (k === "best" && a in LIFT_LABEL && b) return { big: kg(Number(b)), small: `New best ${LIFT_LABEL[a as LiftKey].toLowerCase()}`, ring: "#E0312B" };
  return undefined;
}
function sinclairAward() {
  let shown = "";
  return (blocks: Array<{ sinclair: number | null; totalKg: number | null }>, sex: "men" | "women") => {
    const key = `oc_sinclair_high:${username}:${sex}`;
    const r = sinclairHigh(parseHigh(store.get(key)), blocks);
    if (r.high) store.set(key, JSON.stringify(r.high));
    if (r.sticker) {
      let have: string[] = [];
      try { have = parseHave(localStorage.getItem(stickKey())); } catch { /* storage blocked */ }
      if (!have.includes(r.sticker.id)) {
        try { localStorage.setItem(stickKey(), JSON.stringify([...have, r.sticker.id])); } catch { /* storage blocked */ }
        shown = `<div class="stickers">${stickerHtml(r.sticker)}<p class="body-5 sticker-line">New Sinclair high. Frame it.</p></div>`;
        burstSoon();
      }
    }
    return shown;
  };
}
// Demo (QA review 2 item 13): show the sample's own recent best as a sticker, labelled; one confetti burst per browser.
function demoSticker(m: WeakLinkModel): string {
  const st = demoBestSticker(m, Date.now());
  if (!st) return "";
  if (!guest && !store.get("oc_demo_burst")) burstSoon(() => store.set("oc_demo_burst", "1"));
  return `<div class="stickers">${stickerHtml(st)}<p class="body-5 sticker-line">${guest ? "Sample: new best this week" : "New best this week"}</p></div>`;
}
function demoCardSticker(m: WeakLinkModel): { big: string; small: string; ring: string } | undefined {
  const st = demoBestSticker(m, Date.now());
  return st ? { big: kg(st.kg!), small: st.title, ring: "#E0312B" } : undefined;
}
function sinceHtml(m: WeakLinkModel, ws: HevyWorkout[], demo: boolean) {
  if (demo) return m.windowWeeks === 12 && !m.thin ? demoSticker(m) : "";
  if (!username || m.windowWeeks !== 12 || m.thin) return "";
  const cur = snapshot(m, ws.length, Date.now()), prev = parseSnapshot(store.get(sinceKey()));
  let have: string[] = [];
  try { have = parseHave(localStorage.getItem(stickKey())); } catch { /* storage blocked */ }
  const earned = earnedStickers(prev, cur, m, have);
  if (earned.length) {
    try { localStorage.setItem(stickKey(), JSON.stringify([...have, ...earned.map((x) => x.id)])); } catch { /* storage blocked */ }
    if (earned.some((x) => x.kind === "best")) burstSoon();
  }
  const line = { first: "Bar loaded: your Hevy log is in.", best: "New best. Frame it.", balanced: "Every judged ratio in range.", sinclair: "New Sinclair high." } as const;
  const lead = earned.find((x) => x.kind === "best") ?? earned[0];
  const stickers = earned.length ? `<div class="stickers">${earned.map(stickerHtml).join("")}<p class="body-5 sticker-line">${line[lead.kind]}</p></div>` : "";
  if (!prev) { store.set(sinceKey(), JSON.stringify(cur)); return stickers; }
  const t = sinceText(prev, cur, kg, unit, day);
  return stickers + (t ? `<p class="caption-5 since" id="since">${esc(t)} <button type="button" class="linkbtn caption-5" id="since-x" aria-label="Dismiss: since your last visit">Dismiss</button></p>` : "");
}
// Board strip bodyweight (REDESIGN s4.1): sample 80.6 kg, signed in = the Sinclair bodyweight if one is set, else left out.
function stripBw(demo: boolean): string {
  const bw = demo ? 80.6 : readPrefs().bw;
  return bw ? `<span><i class="lbl">Bodyweight </i><b>${kg(bw)} ${unit}</b></span>` : "";
}
function render(m: WeakLinkModel, ws: HevyWorkout[], demo: boolean) {
  const statusWord = { low: "Below range", in: "In range", high: "Above range", missing: "No data" } as const;
  const isLim = (i: number) => { const r = m.ratios[i];
    return !r.def.context && !!m.limiter && (r.status === "low" ? r.def.lowMeans : r.def.highMeans) === m.limiter && r.status !== "in"; };
  // UX.md: rows that drive the verdict (snatch/C&J and clean/back squat, which the verdict rests on; the limiter, anything out of range) stay visible.
  const key = (i: number) => i < 2 || isLim(i) || (!m.ratios[i].def.context && (m.ratios[i].status === "low" || m.ratios[i].status === "high"));
  const rowHtml = m.ratios.map((r, i) => {
    const lim = isLim(i);
    const band = `left:${pos(r.def.lo || LO)};width:calc(${pos(r.def.hi)} - ${pos(r.def.lo || LO)})`;
    const out = !r.def.context && (r.status === "low" || r.status === "high");
    const fill = r.value === null ? "" : `<div class="collar${out ? " out" : ""}" style="left:${pos(r.value)}"></div>`;
    return `<div class="row${lim ? " limiter" : ""}">
      <div><p class="body-6 label-in">${esc(r.def.label)}</p>
        <div class="track" aria-hidden="true"><div class="band" style="${band}"></div>${fill}</div></div>
      <p class="r rv${out ? " bad" : ""}">${r.value === null ? "–" : pct(r.value)}</p>
      <p class="caption-5 r status">${r.def.context && r.value !== null ? "Context only" : statusWord[r.status]}${r.estimated ? ", est." : ""}<span class="sr">; range ${r.def.lo ? pct(r.def.lo) + " to " : "up to "}${pct(r.def.hi)}</span></p>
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
      <td class="caption-5 ev-date">${day(b.recent!.date)}</td><td class="body-6 ev-att"><div class="attempts">${oly && b.recent!.reps === 1 ? (att || '<span class="caption-5">none in this window</span>') : `<span class="caption-5">best set ${kg(b.recent!.weightKg)} x ${b.recent!.reps}</span>`}</div></td>
      <td class="r body-6 ev-made">${mr ? `<span class="ph caption-5">made </span><span class="num">${mr}</span>` : ""}</td></tr>`;
  }).join("");

  const map = readMap();
  const unknown = demo ? [] : mappableExercises(rawWs, map);
  const opts = (sel: LiftKey | null) => `<option value="">Not counted</option>` + (Object.keys(LIFT_LABEL) as LiftKey[])
    .map((k) => `<option value="${k}"${k === sel ? " selected" : ""}>${LIFT_LABEL[k]}</option>`).join("");
  const nMapped = unknown.filter((u) => u.mapped).length;
  const mapping = unknown.length ? `<details class="stack-8 mapbox"${nMapped ? " open" : ""}>
      <summary class="body-5 sum">Other exercises in your log <span class="caption-5">${nMapped ? `${nMapped} mapped` : `${unknown.length} not counted`}</span></summary>
      <p class="caption-5">Exercises with a load that this page does not count (bench press and the like are fine to leave). If one is really a snatch, clean, jerk, squat or pull under your own name, say which. Kept in this browser only.</p>
      <table class="map"><thead><tr class="caption-3"><th>Exercise in Hevy</th><th class="r">Sets</th><th>Counts as</th></tr></thead><tbody>
      ${unknown.map((u) => `<tr><td class="body-6">${esc(u.title)}</td><td class="r body-6 num">${u.sets}</td>
        <td><select class="caption-4" data-map="${esc(u.id)}" aria-label="${esc(u.title)} counts as">${opts(u.mapped)}</select></td></tr>`).join("")}
      </tbody></table></details>` : "";
  main.innerHTML = `<div class="stack-32">
    <section class="board" aria-labelledby="h-weak">
      <div class="strip"><p class="strip-who"><span><i class="lbl">Lifter </i><b>${demo ? "Sample" : esc(username || "You")}</b></span>${stripBw(demo)}</p>
        <nav class="segs segs-strip" aria-label="Window">${WINDOWS.map((w) => `<a class="seg${w === m.windowWeeks ? " on" : ""}" href="${q(`view=weak&win=${w}`)}"${w === m.windowWeeks ? ' aria-current="page"' : ""}>${w === 52 ? 1 : w}<span aria-hidden="true">${w === 52 ? " yr" : " wk"}</span><span class="sr">${w === 52 ? " year" : " weeks"}, best made lifts in this window</span></a>`).join("")}</nav></div>
      <div class="board-hero">
        <div class="stack-12">
          <h1 id="h-weak" class="display-xl"><span class="sr">Weak link: </span>${esc(headlineFor(m))}</h1>
          <p class="body-3 verdict-line">${esc(m.verdict)}</p>
          ${sinceHtml(m, ws, demo)}
        </div>
        ${boardBars(m)}
      </div>
    </section>
    ${m.thin && !demo ? `<div class="stack-12 thinbox"><p class="body-6">Empty bar. Log a snatch or a clean &amp; jerk in Hevy and we'll load it. Or see every screen with sixteen weeks of synthetic training.</p>
      <div class="btnrow"><a class="btn button-sm btn-primary" href="/app/?demo=1">Try the sample lifter</a></div>
      <details class="more"><summary class="caption-4">What to log in Hevy</summary><ul class="caption-5 totals">
        <li>Hevy's built-in Snatch, Clean and Jerk, Clean, Jerk, Power Snatch or Power Clean.</li>
        <li>Front Squat and Squat (Barbell), so the strength ratios can be worked out.</li>
        <li>Normal sets with weight and reps. Log a miss as a failure set of one rep, or as 0 reps.</li>
        <li>Lifts under your own exercise names can be counted with "Other exercises in your log" below.</li></ul></details></div>` : ""}
    ${m.thin ? "" : `<section class="stack-8" aria-labelledby="h-ratios">
      <h2 id="h-ratios" class="heading-6">Ratios</h2>
      <div class="hdr caption-3"><span>Hatched: coaching range. Collar: yours. Scale 50% to 100%.</span><span class="r">Yours</span><span class="r"></span></div>
      <div class="rows">${rows}</div>
      ${m.cleanOverCj ? `<p class="caption-5 note">${esc(cleanOverCjShort(m.cleanOverCj, kg, unit))}</p>` : ""}
      <details class="more"><summary class="caption-4">How the ranges were set</summary><p class="caption-5">Ranges: Greg Everett, Catalyst Athletics ("a very loose guideline"); Bob Takano, Breaking Muscle (Soviet averages of elite lifters, shown for context only); front to back squat: Christian Bosse (a coach's range, high bar squat, shown for context only).${m.ratios.some((r) => r.estimated) ? " est.: no squat single in this window, so the 1 rep max is estimated from your best set of 2 to 5 reps (Epley)." : ""} <a href="/sources/">Sources</a></p></details>
    </section>`}
    ${evidence ? `<details class="more stack-8"${m.thin ? " open" : ""}>
      <summary class="body-5 sum" id="h-ev">See the lifts behind this <span class="caption-5">${m.bests.filter((b) => b.recent).slice(0, 6).length} lifts, ${m.windowWeeks === 52 ? "1 year" : m.windowWeeks + " weeks"}</span></summary>
      <table class="ev"><thead><tr class="caption-3"><th>Lift</th><th class="r">Best (${unit})</th><th>Date</th><th>Heavy singles, 85% and up</th><th class="r">Made, ${m.windowWeeks} wk</th></tr></thead>
      <tbody>${evidence}</tbody></table>
      <p class="caption-5">Struck through: missed (a failure set of one rep, or a set logged with 0 reps). Warmups are ignored.</p>
    </details>` : ""}
    ${m.thin ? "" : `<div class="stack-8"><div class="btnrow"><a class="btn button-sm btn-primary" href="${q("view=session")}">Build next session</a><button id="copysum" class="btn button-sm" type="button">Copy as text for your coach</button>
      <button id="savecard" class="btn button-sm" type="button">Save as image</button></div>
      <p id="copymsg" class="caption-5" role="status"></p></div>`}
    ${mapping}
  </div>`;
  if (!m.thin) rollNumbers(main);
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
      const how = await saveCard(await drawCard(m, { w: kg, unit, day, isLimiter: isLim, sample: demo, headline: headlineFor(m), lifter: demo ? "Sample" : username, bar: barPref(), collars: collarPref(), sticker: demo ? demoCardSticker(m) : latestSticker() }), `weak-link-${new Date().toISOString().slice(0, 10)}.png`);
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
  const keep = ["win", "weeks", "own"].filter((k) => params.has(k) && !new RegExp(`(^|&)${k}=`).test(extra))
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
let guest = false; // signed in, no Olympic lifts: the sample lifter is shown in place
function guestNote(mine: HevyWorkout[]): string {
  // The full note is on Weak link only; the other tabs keep the one line label.
  const weak = !["zones", "sinclair", "session"].includes(params.get("view") ?? store.get("oc_view") ?? "weak");
  const c = weak ? cleanFromSquat(mine, new Date()) : null;
  const r = (n: number) => String(Math.round(fromKg(n, unit)));
  return `<section class="stack-8 guest" aria-label="About this page"><p class="body-5"><b>${mine.length ? "Your Hevy log has no Olympic lifts yet" : "Your Hevy log is empty"}, so this is the sample lifter (synthetic data, not yours).</b>${weak ? " Log a snatch or a clean &amp; jerk in Hevy and these screens fill with your own numbers." : ""}</p>
    ${c ? `<p class="body-5" id="squatline">From your own log: a back squat of ${c.estimated ? "about " : ""}${r(c.squatKg)} ${unit}${c.estimated ? " (estimated 1 rep max)" : ""} usually goes with a clean of about ${r(c.loKg)} to ${r(c.hiKg)} ${unit} in trained lifters. That is a loose estimate, not a weight to try on day one. <a href="/sources/">Source</a></p>` : ""}
    ${mine.length && weak ? `<p class="caption-5"><a href="${q("view=weak&own=1")}">See my own log instead</a>, for example if your lifts have their own names.</p>` : ""}</section>`;
}
function show(ws: HevyWorkout[], demo: boolean, banner = "") {
  // Returning users (UX.md): last tab and windows are remembered in localStorage (oc_ prefix); a URL value wins.
  const v = params.get("view") ?? store.get("oc_view");
  const view = v === "zones" || v === "sinclair" || v === "session" ? v : "weak";
  store.set("oc_view", view);
  let dot: string | null = null;
  try { dot = tabDotFor(ws, view, demo); } catch { /* a dot is never worth breaking the page */ }
  nav(view, dot);
  if (demo && !guest && !document.getElementById("demobar")) document.querySelector(".tabs-bar")?.insertAdjacentHTML("afterend",
    `<div id="demobar" class="demobar" role="region" aria-label="Sample data"><div class="demobar-in"><span class="caption-4">${SAMPLE_LABEL} · not your data</span><a class="caption-4" href="/auth/start">Use my Hevy data</a></div></div>`);
  if (view === "session") {
    mountSession(main, banner, ws, { demo, connected: guest, unit, esc });
    document.title = "Next session · Oly Companion for Hevy";
  } else if (view === "sinclair") {
    mountSinclair(main, banner, ws, { demo, kg, unit, esc, loadBodyweights: () => fetchBodyweights(fetch.bind(window)), award: demo || !username ? undefined : sinclairAward() });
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
  // A failed check (offline, server error) is not the end of the connection, so nothing is cleared for it.
  const s = await session(fetch.bind(window)).catch(() => ({ connected: false, reason: "hevy_unavailable" }));
  if (!s.connected) {
    const r = (s as { reason?: string }).reason;
    if (r !== "hevy_unavailable") wipe(false);
    location.href = "/?connect=" + (r === "expired" ? "expired" : r === "hevy_unavailable" ? "unavailable" : "signin");
    return;
  }
  // Back can bring this page back from memory after Disconnect, with the old numbers on it. Hide it and ask the server again.
  addEventListener("pageshow", (e) => { if (e.persisted) { document.documentElement.style.display = "none"; location.reload(); } });
  addEventListener("storage", (e) => { if (e.key === BYE && e.newValue) { try { sessionStorage.clear(); } catch { /* storage blocked */ } location.href = e.newValue === "disconnected" ? "/?connect=disconnected" : "/?connect=expired"; } });
  who.textContent = (s as any).username ?? "";
  username = (s as any).username ?? "";
  const disc = document.getElementById("disc") as HTMLButtonElement | null;
  if (disc) {
    disc.hidden = false;
    disc.onclick = async () => {
      disc.disabled = true;
      if (!(await disconnect(fetch.bind(window)))) {
        disc.disabled = false;
        document.getElementById("discerr")?.remove();
        main.insertAdjacentHTML("afterbegin", `<p id="discerr" class="body-6 err" role="alert">Disconnect did not work, so you are still connected. Check your connection and try again.</p>`);
        return;
      }
      wipe(true);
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
      if (msg && p.total > 1) { msg.hidden = false; msg.textContent = `Reading your Hevy log: ${p.done} of ${p.total} pages. Later screens in this tab only read what changed.`; }
    });
    main.removeAttribute("aria-busy");
    rawWs = ws;
    const mine = applyMap(ws, readMap());
    // No Olympic lifts anywhere in the log: show the sample screens in place, labelled, instead of four near empty tabs.
    if (noOly(mine) && !params.has("own")) { guest = true; return show(sampleWorkouts(new Date()), true, guestNote(mine)); }
    if (!ws.length) return empty("Your Hevy log has no workouts yet.");
    show(mine, false);
  } catch (e) {
    if (e instanceof HevyError && (e.kind === "expired" || e.kind === "signed_out")) { wipe(false); location.href = "/?connect=expired"; return; }
    empty(e instanceof Error ? e.message : "Something went wrong while reading Hevy.");
  }
}
// One-time welcome (UX.md): native <dialog>, shown once; any close sets oc_seen_welcome. "How it works" reopens it.
const CARDS = [
  ["Find the lift holding your total back", "Oly Companion compares your snatch, clean & jerk and squats from your Hevy log with published coaching ratios, and says which lift is behind."],
  ["Nothing changes in Hevy unless you save", "It reads your workouts to find your bests. It writes to Hevy only when you press Save to Hevy. Nothing is stored on our server and no AI model sees your data."],
  ["Start with Weak link", "Weak link gives the verdict. Training load, Sinclair and Next session go deeper when you want them. When you beat a best in Hevy, a plate sticker appears."],
] as const;
function welcome(opener?: HTMLElement) {
  let dlg = document.getElementById("welcome") as HTMLDialogElement | null;
  if (!dlg) {
    document.body.insertAdjacentHTML("beforeend", `<dialog id="welcome" class="welcome" aria-labelledby="wl-t"><div class="stack-16">
      <div class="wl-top"><p class="caption-5" id="wl-n"></p><button type="button" class="linkbtn caption-4" data-wl="skip">Skip</button></div>
      <div class="wl-bar" id="wl-bar" aria-hidden="true"></div>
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
    // REDESIGN s4.6: the bar gains plates card by card - empty bar, two plates, fully loaded with collars.
    d.querySelector("#wl-bar")!.innerHTML = [barbell(20, { collars: false }), barbell(60, { collars: false, animate: true }), barbell(82, { collars: false, animate: true })][i];
    const last = i === CARDS.length - 1;
    d.querySelector("#wl-b")!.innerHTML = last
      ? `<button type="button" class="btn button-sm btn-primary" data-wl="close">Load my bar</button>${params.has("demo") ? "" : `<a class="btn button-sm" href="/app/?demo=1">Try the sample lifter</a>`}`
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
boot().then(() => { if (!guest && !store.get("oc_seen_welcome") && document.getElementById("tabs")?.children.length) welcome(); });
