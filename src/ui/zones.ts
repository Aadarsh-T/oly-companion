// Screen 2 (intensity zones). Same row language as the weak link ratios: a coaching range band and the lifter's bar
// on one shared scale (0 to 32 reps per session), value right aligned, status in words.
import { zonesModel, zonesVerdict, zonesAction, zonesLiftLine, zoneLabel, JUDGED, type ZonesModel } from "../core/zonesModel.ts";
import type { HevyWorkout } from "../core/types.ts";

const MAX = 32;
const pos = (v: number) => `${Math.max(0, Math.min(100, (v / MAX) * 100)).toFixed(1)}%`;
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function zonesHtml(ws: HevyWorkout[], now: Date, weeks: 4 | 8, opts: { demo: boolean; kg: (n: number) => string; unit: string; esc: (s: string) => string; q: (extra: string) => string }) {
  const m: ZonesModel = zonesModel(ws, now, weeks);
  const word = { none: "none logged", under: "fewer than Prilepin", in: "within Prilepin", over: "more than Prilepin" } as const;
  const detailOf = new Map<string, string>();
  const lifts = m.lifts.map((l) => {
    const judged = JUDGED.includes(l.lift);
    const rows = l.cells.map((c) => {
      const band = `left:${pos(c.range[0])};width:calc(${pos(c.range[1])} - ${pos(c.range[0])})`;
      const heavyOver = judged && c.status === "over" && (c.zone === "90+" || c.zone === "80-90");
      const fill = c.medianReps === null ? "" : `<div class="fill" style="width:${pos(c.medianReps)}"></div>`;
      const status = judged ? word[c.status] : (c.medianReps === null ? "none logged" : "not judged");
      return `<div class="zcell${heavyOver ? " limiter" : ""}">
        <p class="caption-4">${zoneLabel(c.zone)}</p>
        <p class="zval"><span class="num title-3">${c.medianReps === null ? "–" : fmt(c.medianReps)}</span> <span class="caption-5">${c.medianReps === null ? "" : c.medianReps === 1 ? "rep" : "reps"}</span></p>
        <div class="track sm" aria-hidden="true"><div class="band" style="${band}"></div>${fill}</div>
        <p class="caption-5">${c.medianReps === null && c.zone === "<70" ? "none counted (warmups left out)" : status}<span class="sr">; Prilepin ${c.range[0]} to ${c.range[1]} reps</span></p>
      </div>`;
    }).join("");
    // Sessions and totals live behind one details per lift (UX.md: about 8 numbers visible by default).
    const totals = l.cells.filter((c) => c.sessions).map((c) => `<li>${zoneLabel(c.zone)}: ${c.sessions} session${c.sessions > 1 ? "s" : ""}, ${c.totalReps} rep${c.totalReps === 1 ? "" : "s"} in total</li>`).join("");
    const base = `<p class="caption-5">100% = ${opts.kg(l.bestKg)} ${opts.unit}, ${l.best.estFrom ? `estimated 1 rep max from ${opts.kg(l.best.estFrom.weightKg)} x ${l.best.estFrom.reps} (Epley)` : "best"} in 12 weeks${judged ? "" : ". not judged"}</p>`;
    const detail = `${base}<div class="zgrid">${rows}</div>
      ${totals ? `<details class="more"><summary class="caption-4">Show sessions and totals</summary><ul class="caption-5 totals">${totals}</ul></details>` : ""}`;
    detailOf.set(l.lift, detail);
    if (!judged) return `<section class="stack-8" aria-labelledby="z-${l.lift}">
      <div class="lift-h"><h2 id="z-${l.lift}" class="title-3">${opts.esc(l.label)}</h2></div>${detail}</section>`;
    // Judged lifts: one compact line; the zone grid opens on demand, and is open already for a lift that is too heavy.
    const line = zonesLiftLine(l);
    return `<section class="stack-8 zlift" aria-labelledby="z-${l.lift}">
      <div class="lift-h"><h2 id="z-${l.lift}" class="title-3">${opts.esc(l.label)}</h2></div>
      <p class="body-6 zline${line.heavyOver ? " limiter" : ""}">${opts.esc(line.text)}</p>
      <details class="more stack-8"${line.heavyOver ? " open" : ""}><summary class="caption-4">See reps per zone</summary>${detail}</details>
    </section>`;
  });
  // When every judged lift gets the same line (and none is too heavy), say it once instead of three identical rows.
  const jl = m.lifts.filter((l) => JUDGED.includes(l.lift));
  const jLines = jl.map((l) => zonesLiftLine(l));
  const same = jl.length > 1 && jLines.every((x) => x.text === jLines[0].text && !x.heavyOver);
  const names = jl.map((l, i) => (i ? l.label.toLowerCase() : l.label));
  const nameList = names.length < 2 ? names.join("") : names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
  const judgedHtml = same
    ? `<section class="stack-8 zlift" aria-labelledby="z-judged">
      <div class="lift-h"><h2 id="z-judged" class="title-3">${opts.esc(nameList)}</h2></div>
      <p class="body-6 zline">${opts.esc("All " + (jl.length === 2 ? "both" : String(jl.length === 3 ? "three" : jl.length)) + ": " + jLines[0].text[0].toLowerCase() + jLines[0].text.slice(1))}</p>
      <details class="more stack-16"><summary class="caption-4">See reps per zone</summary>${jl.map((l) => `<div class="stack-8"><h3 class="body-5">${opts.esc(l.label)}</h3>${detailOf.get(l.lift)}</div>`).join("")}</details>
    </section>`
    : lifts.filter((_, i) => JUDGED.includes(m.lifts[i].lift)).join("");
  const squatHtml = lifts.filter((_, i) => !JUDGED.includes(m.lifts[i].lift)).join("");
  const tab = (w: number) => `<a class="seg caption-4${w === weeks ? " on" : ""}" href="${opts.q(`view=zones&weeks=${w}`)}"${w === weeks ? ' aria-current="page"' : ""}>Last ${w} weeks</a>`;
  return `<div class="stack-32">
    <div class="stack-8">
      <h1 class="heading-5">Intensity zones (Prilepin)</h1>
      <p class="caption-5">Reps per session in each zone, as % of your current best. Prilepin's table is a classic chart of how many reps elite lifters did per session at each intensity. Warmups and sets under 50% are left out.</p>
      <nav class="segs" aria-label="Period">${tab(4)}${tab(8)}</nav>
    </div>
    <div class="verdict"><p class="body-3">${opts.esc(zonesVerdict(m))}</p>${zonesAction(m) ? `<p class="caption-4 action">${opts.esc(zonesAction(m))}</p>` : ""}</div>
    ${judgedHtml}
    ${squatHtml ? `<details class="more stack-16"><summary class="body-5 sum">Squats (shown, not judged) <span class="caption-5">Prilepin's data is snatch and clean &amp; jerk only</span></summary>${squatHtml}</details>` : ""}
    ${m.lifts.length ? `<details class="more"><summary class="caption-4">How to read the zones</summary><p class="caption-5">Big number: your median reps per session in that zone, over the sessions that reached it. Grey band: Prilepin's range, the same for every lift: ${m.lifts[0].cells.map((c) => `${zoneLabel(c.zone)} ${c.range[0]} to ${c.range[1]}`).join(" · ")}.</p></details>` : ""}
    <p class="caption-5">Prilepin's table describes what elite Soviet lifters did; Greg Everett calls it "descriptive, not prescriptive". <a href="/sources/">Sources</a></p>
  </div>`;
}
