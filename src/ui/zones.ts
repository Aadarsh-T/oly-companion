// Screen 2 (intensity zones): one sentence and one picture (the lift trained most); everything else sits behind a disclosure.
// Nothing is called too light or too heavy: see zonesVerdict.
import { zonesModel, zonesVerdict, mainLift, zoneLabel, JUDGED, type ZonesModel } from "../core/zonesModel.ts";
import type { HevyWorkout } from "../core/types.ts";
import type { ZoneLift } from "../core/zonesModel.ts";

const MAX = 32;
const pos = (v: number) => `${Math.max(0, Math.min(100, (v / MAX) * 100)).toFixed(1)}%`;
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

// REDESIGN s4.2: one row per judged lift, 4 zones drawn as stacks of plate discs (one disc per 2 reps, a thin disc for an odd
// rep), Prilepin's range as a chalk bracket beside each stack.
const SHORT: Record<string, string> = { "<70": "<70%", "70-80": "70-80%", "80-90": "80-90%", "90+": "90%+" };
const DISC = 10, BASE = 176;
const dy = (reps: number) => BASE - (reps / 2) * DISC;
let pidN = 0;
export function stacksSvg(l: ZoneLift): string {
  const pid = `zh${++pidN}`;
  const cols = l.cells.map((c, j) => {
    const x0 = j * 80 + 14;
    const cls = "zd-in";
    const n = c.medianReps === null ? 0 : Math.round(Math.min(c.medianReps, 34));
    const discs: string[] = [];
    for (let i = 0; i < Math.floor(n / 2); i++) discs.push(`<rect class="${cls}" x="${x0}" y="${BASE - (i + 1) * DISC + 1}" width="40" height="${DISC - 1}" rx="2"/>`);
    if (n % 2) discs.push(`<rect class="${cls}" x="${x0 + 8}" y="${BASE - (Math.floor(n / 2) + 1) * DISC + 3}" width="24" height="${DISC - 3}" rx="1.5"/>`);
    const y1 = dy(c.range[1]), y0 = dy(c.range[0]);
    // The median sits under the floor, above the zone label, so it never overlaps the hatch (QA 14).
    // Prilepin's range as the same chalk hatch the Weak link sleeves use, behind the stack, no separate edge line (QA 21).
    // Polish 2: a faint column from the floor to the top of the range sits behind the stack, so the stack shares the
    // range's baseline and "inside / below the range" reads at a glance; the hatch marks Prilepin's min to max.
    const bracket = `<rect class="zcol" x="${x0 - 4}" y="${y1}" width="48" height="${BASE - y1}" rx="2"/><rect class="zband" x="${x0 - 4}" y="${y1}" width="48" height="${y0 - y1}" fill="url(#${pid})"/>`;
    const lab = `<text class="zlab" x="${x0 + 20}" y="${BASE + 34}" text-anchor="middle">${SHORT[c.zone] ?? c.zone}</text>`;
    const val = `<text class="zval-t" x="${x0 + 20}" y="${BASE + 17}" text-anchor="middle">${c.medianReps === null ? "–" : fmt(c.medianReps)}</text>`;
    return `<line class="zfloor" x1="${x0 - 6}" x2="${x0 + 46}" y1="${BASE + .5}" y2="${BASE + .5}"/>${bracket}${discs.join("")}${val}${lab}`;
  }).join("");
  return `<svg class="zstacks" viewBox="0 0 320 ${BASE + 39}" aria-hidden="true"><defs><pattern id="${pid}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="6" class="zh-a"/><rect x="3" width="3" height="6" class="zh-b"/></pattern></defs>${cols}</svg>`;
}

export function zonesHtml(ws: HevyWorkout[], now: Date, weeks: 4 | 8, opts: { demo: boolean; kg: (n: number) => string; unit: string; esc: (s: string) => string; q: (extra: string) => string }) {
  const m: ZonesModel = zonesModel(ws, now, weeks);
  const detail = (l: ZoneLift) => {
    const drawn = JUDGED.includes(l.lift);
    const rows = l.cells.map((c) => `<tr><td class="body-6">${zoneLabel(c.zone)}</td><td class="r body-6 num">${c.medianReps === null ? "–" : fmt(c.medianReps)}</td>
      <td class="r body-6 num">${c.sessions}</td><td class="r body-6 num">${c.totalReps}</td>${drawn ? `<td class="r body-6 num">${c.range[0]} to ${c.range[1]}</td>` : ""}</tr>`).join("");
    return `<section class="stack-8 zlift" aria-labelledby="z-${l.lift}"><h3 id="z-${l.lift}" class="title-3">${opts.esc(l.label)}</h3>
      <p class="caption-5">100% = ${opts.kg(l.bestKg)} ${opts.unit}, ${l.best.estFrom ? `estimated 1 rep max from ${opts.kg(l.best.estFrom.weightKg)} x ${l.best.estFrom.reps} (Epley)` : l.best.reps > 1 ? `your heaviest set (${l.best.reps} reps)` : "best"} in 12 weeks</p>
      <table class="zt"><thead><tr class="caption-3"><th>Zone</th><th class="r">Reps a session</th><th class="r">Sessions</th><th class="r">Reps</th>${drawn ? '<th class="r">Prilepin</th>' : ""}</tr></thead><tbody>${rows}</tbody></table></section>`;
  };
  const row = (l: ZoneLift) => `<div class="zrow"><p class="title-4 zrow-n">${opts.esc(l.label)}</p>${stacksSvg(l)}<p class="sr">${opts.esc(l.label)}: ${l.cells.map((c) => `${zoneLabel(c.zone)} ${c.medianReps === null ? "none logged" : `${fmt(c.medianReps)} reps a session`}`).join(", ")}.</p></div>`;
  const main = mainLift(m);
  const others = m.lifts.filter((l) => JUDGED.includes(l.lift) && l !== main && l.cells.some((c) => c.totalReps));
  const tab = (w: number) => `<a class="seg caption-4${w === weeks ? " on" : ""}" href="${opts.q(`view=zones&weeks=${w}`)}"${w === weeks ? ' aria-current="page"' : ""}>Last ${w} weeks</a>`;
  return `<div class="stack-32">
    <div class="stack-8">
      <h1 class="heading-5">Training load</h1>
      <nav class="segs" aria-label="Period">${tab(4)}${tab(8)}</nav>
    </div>
    <div class="verdict"><p class="body-3">${opts.esc(zonesVerdict(m))}</p></div>
    ${main ? `<div class="zrows"><p class="caption-5">Your usual session, by % of your best. One disc = 2 reps. Hatched: Prilepin's range for a session spent in that one zone.</p>${row(main)}</div>` : ""}
    ${others.length ? `<details class="more stack-16"><summary class="body-5 sum">Show the other lifts <span class="caption-5">${opts.esc(others.map((l) => l.label.toLowerCase()).join(", "))}</span></summary><div class="zrows">${others.map(row).join("")}</div></details>` : ""}
    ${m.lifts.length ? `<details class="more stack-16"><summary class="body-5 sum">See the numbers</summary>${m.lifts.map(detail).join("")}</details>` : ""}
    <details class="more"><summary class="caption-4">What this shows</summary><p class="caption-5">The number under each stack is the median reps per session, over the sessions that reached that zone. Warmups and sets under 50% are left out. Prilepin's table records what elite Soviet lifters did in a session at one intensity. Most sessions mix zones, so being under a range is normal. Greg Everett calls the table "descriptive, not prescriptive". <a href="/sources/">Sources</a></p></details>
  </div>`;
}
