// Screen 3 (Sinclair). Table choice and a typed bodyweight live in local storage (oc_pref) and are never sent to a server.
// Hevy bodyweights are read only when the user presses the button, kept in memory, and dropped on reload.
import { sinclairModel, type BodyWeight } from "../core/sinclairModel.ts";
import { toKg } from "../core/plates.ts";
import { rollNumbers } from "./flow.ts";
import { refocus } from "./focus.ts";
import { getLocal, setLocal } from "./local.ts";
import type { HevyWorkout } from "../core/types.ts";

export interface Prefs { sex?: "men" | "women"; bw?: number } // bw in kg
export function readPrefs(): Prefs {
  try { return JSON.parse(getLocal("oc_pref") ?? "{}") ?? {}; } catch { return {}; }
}
export function writePrefs(p: Prefs) { setLocal("oc_pref", JSON.stringify(p)); }

interface Ctx { demo: boolean; kg: (n: number) => string; unit: "kg" | "lb"; esc: (s: string) => string;
  loadBodyweights: () => Promise<BodyWeight[]>;
  /** Signed-in only: returns a sticker for a new Sinclair high (and stores the high); "" otherwise. */
  award?: (blocks: Array<{ sinclair: number | null; totalKg: number | null }>, sex: "men" | "women") => string }

const day = (d: Date) => d.toLocaleDateString(undefined, { day: "numeric", month: "short" });

function chart(points: Array<{ x: string; y: number | null }>, label: string, unitLabel: string, width: number, note = "") {
  // Start the axis at the first block with a value (QA 9: a blank first block read as a missing month).
  const first = points.findIndex((p) => p.y !== null);
  if (first > 0) points = points.slice(first);
  const ys = points.map((p) => p.y).filter((y): y is number => y !== null);
  if (ys.length < 2) return "";
  // Plot about 3.2:1 (measured analytics references: Umami 2.9, Plausible 3.2), never under 152 px tall.
  const L = 48, R = 16, T = 16, B = 32, W = Math.max(280, Math.min(1024, Math.round(width)));
  const H = T + B + Math.max(152, Math.min(300, Math.round((W - L - R) / 3.2)));
  const lo = Math.floor((Math.min(...ys) * 0.95) / 10) * 10, hi = Math.ceil((Math.max(...ys) * 1.02) / 10) * 10;
  const x = (i: number) => L + (i * (W - L - R)) / Math.max(1, points.length - 1);
  const y = (v: number) => T + ((hi - v) * (H - T - B)) / (hi - lo || 1);
  const ticks = [lo, Math.round((lo + hi) / 2), hi];
  const path = points.map((p, i) => (p.y === null ? "" : `${x(i).toFixed(1)},${y(p.y).toFixed(1)}`)).filter(Boolean).join(" ");
  return `<figure class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label} per 4 week block, ${points[0].x} to ${points[points.length - 1].x}">
    ${ticks.map((t) => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${L - 8}" y="${y(t) + 4}" text-anchor="end" class="ax">${t}</text>`).join("")}
    <rect x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" class="plotarea" fill="none" stroke="none" data-plot/>
    <polyline points="${path}" class="line"/>
    ${(() => { // REDESIGN s4.3 / hallmark data viz: markers only on the latest point and the best point ("Best"; a tie goes to the newest block).
      const last = points.map((p) => p.y).lastIndexOf(points.filter((p) => p.y !== null).slice(-1)[0]?.y ?? null);
      const best = points.reduce((b, p, i) => (p.y !== null && (b < 0 || p.y >= (points[b].y as number)) ? i : b), -1);
      const mk = (i: number, cls: string) => `<circle cx="${x(i)}" cy="${y(points[i].y as number)}" r="4.5" class="dot ${cls}"/>`;
      const anchor = best === points.length - 1 ? "end" : best === 0 ? "start" : "middle";
      return (best >= 0 ? mk(best, "best") + `<text x="${x(best)}" y="${y(points[best].y as number) - 10}" text-anchor="${anchor}" class="ax best-t">Best</text>` : "") + (last >= 0 && last !== best ? mk(last, "last") : "");
    })()}
    ${(() => { // QA 20: each date label centred under its own point; clamped only as far as needed to stay inside the svg.
      const n = points.length, step = Math.ceil(n / (W < 480 ? 4 : 6)), half = (s: string) => s.length * 3.6 + 2;
      const lastX = x(n - 1);
      return points.map((p, i) => {
        if (!(i % step === 0 || i === n - 1)) return "";
        if (i !== n - 1 && lastX - x(i) < half(p.x) + half(points[n - 1].x) + 6) return ""; // would touch the last label
        const cx = Math.min(W - half(p.x), Math.max(half(p.x), x(i)));
        return `<text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" class="ax">${p.x}</text>`;
      }).join("");
    })()}
  </svg><figcaption class="caption-5">${note}${label} (${unitLabel}) per 4 week block, by block end date.</figcaption></figure>`;
}

export function mountSinclair(main: HTMLElement, banner: string, ws: HevyWorkout[], ctx: Ctx) {
  const prefs = readPrefs();
  let measurements: BodyWeight[] | null = null, bwErr = "";
  const demoBw = 80.6; // sample lifter only, labelled
  const draw = (focusSel: string | null = null) => {
    // QA 34: an open settings panel stays open across re-renders (edit -> commit must not snap it shut).
    const wasOpen = !!main.querySelector<HTMLDetailsElement>("details.settings")?.open;
    const sex = prefs.sex ?? (ctx.demo ? "men" : null); // the sample lifter is a man; real users choose
    const manualKg = ctx.demo ? demoBw : prefs.bw ?? null;
    // No table chosen yet: still show the total board (the total needs no table; Sinclair stays empty until a table is picked).
    const m = sinclairModel(ws, new Date(), sex ? { sex, manualKg, measurements: measurements ?? undefined } : { sex: "men", manualKg: null });
    const cur = m?.current;
    const bwVal = manualKg ? ctx.kg(manualKg) : "";
    const rows = m ? m.blocks.map((b) => `<tr><td class="caption-5">${day(b.start)} to ${day(b.end)}</td>
      <td class="r body-6 num">${b.snatch ? ctx.kg(b.snatch.weightKg) : "–"}</td><td class="r body-6 num">${b.cj ? ctx.kg(b.cj.weightKg) : "–"}</td>
      <td class="r body-6 num">${b.totalKg !== null ? ctx.kg(b.totalKg) : "–"}</td>
      <td class="r body-6 num">${b.bwKg ? ctx.kg(b.bwKg) : "–"}${b.bwSource === "hevy" ? '<span class="sr"> from Hevy</span>' : ""}</td>
      <td class="r body-6 num">${b.sinclair !== null ? b.sinclair.toFixed(1) : "–"}</td></tr>`).join("") : "";
    const useSinclair = !!m && m.blocks.some((b) => b.sinclair !== null);
    // UX.md: settings are a setup card until both are known, then one editable line.
    const hasBw = ctx.demo || !!manualKg || !!measurements;
    const ready = !!sex && hasBw;
    const bwLine = ctx.demo ? `${ctx.kg(demoBw)} ${ctx.unit} (sample)` : measurements ? `${measurements.length} Hevy weigh ins` : manualKg ? `${bwVal} ${ctx.unit}` : "";
    const settingsSummary = ready ? `<summary class="caption-4">${bwLine} · ${sex === "men" ? "men's" : "women's"} table · <span class="u">Edit</span></summary>`
      : `<summary class="body-5 sum">Sinclair needs your bodyweight and which table to use</summary>`;
    main.innerHTML = banner + `<div class="stack-32">
      <div class="stack-8"><h1 class="heading-5">Sinclair</h1>
        <p class="caption-5">Sinclair is a score that lets lifters of different bodyweights compare totals. Total = best made snatch + best made clean &amp; jerk in each 4 week block; Sinclair = total x the IWF coefficient for your bodyweight.</p></div>
      <details class="more settings"${ready && !wasOpen ? "" : " open"}>${settingsSummary}
      <form class="sform">
        <fieldset class="stack-8"><legend class="caption-3">Coefficient table</legend>
          <label class="body-6"><input type="radio" name="sex" value="men"${sex === "men" ? " checked" : ""}> Men</label>
          <label class="body-6"><input type="radio" name="sex" value="women"${sex === "women" ? " checked" : ""}> Women</label>
        </fieldset>
        <div class="stack-8"><label class="caption-3" for="bw">Bodyweight (${ctx.unit})</label>
          <input id="bw" class="num body-6" inputmode="decimal" value="${bwVal}" ${ctx.demo ? "disabled" : ""} placeholder="${ctx.unit === "kg" ? "e.g. 80.6" : "e.g. 177.5"}">
          ${ctx.demo ? `<p class="caption-5">Sample lifter bodyweight (synthetic).</p>` : `<p class="caption-5">Kept in this browser only. It is not sent to our server.</p>`}
        </div>
        ${ctx.demo ? "" : `<div class="stack-8 consent"><p class="caption-3">Or use your Hevy bodyweights</p>
          <p class="caption-5">Reads your body measurements from Hevy (weight only is used), once. The weigh ins stay in this tab. Your highest Sinclair score and its total are kept in this browser until you disconnect.</p>
          <button id="usebw" class="btn button-sm" type="button"${measurements ? " disabled" : ""}>${measurements ? `Using ${measurements.length} Hevy weigh ins` : "Read my Hevy bodyweights"}</button>
          ${bwErr ? `<p class="caption-5 err" role="alert">${ctx.esc(bwErr)}</p>` : ""}</div>`}
      </form></details>
      ${!sex ? `<p class="body-3">Pick the men's or women's coefficient table to see your Sinclair. Your total is below already.</p>` : ""}
      ${m!.note ? `<p class="body-3">${ctx.esc(m!.note)}</p>` : `
      <section class="stack-16" data-dashboard aria-label="Sinclair summary">
      <div class="board sboard">
        <p class="strip"><span>Current block <b>${day(cur!.start)} to ${day(cur!.end)}</b></span>${cur!.bwKg ? `<span>Bodyweight <b>${ctx.kg(cur!.bwKg)} ${ctx.unit}</b></span>` : ""}</p>
        <div class="sb-in stack-16">
          <p class="sb-score">${cur!.sinclair !== null ? `<span class="score-xl" data-flow="${cur!.sinclair.toFixed(1)}" data-flow-id="sinclair">${cur!.sinclair.toFixed(1)}</span>` : `<span class="score-xl">${cur!.totalKg !== null ? ctx.kg(cur!.totalKg) : "–"}</span>`}
            <span class="caption-5">${cur!.sinclair !== null ? `Sinclair points, ${m!.table.cycle} ${sex === "men" ? "men's" : "women's"} table` : cur!.totalKg !== null ? `${ctx.unit} total; ${sex ? "add a bodyweight" : "pick a table and add a bodyweight"} for Sinclair` : "no total in this block"}</span></p>
          ${ctx.award && sex ? ctx.award(m!.blocks, sex) : ""}
          ${cur!.totalKg !== null ? `<div class="atts" aria-hidden="true"><div class="att"><span class="att-t">Snatch</span><span class="score">${ctx.kg(cur!.snatch!.weightKg)}</span></div><span class="att-op">+</span>
            <div class="att"><span class="att-t">Clean &amp; jerk</span><span class="score">${ctx.kg(cur!.cj!.weightKg)}</span></div><span class="att-op">=</span>
            <div class="att att-total"><span class="att-t">Total</span><span class="score">${ctx.kg(cur!.totalKg)}</span></div></div>
          <p class="sr-only">Total ${ctx.kg(cur!.totalKg)} ${ctx.unit} = ${ctx.kg(cur!.snatch!.weightKg)} + ${ctx.kg(cur!.cj!.weightKg)}${cur!.bwKg ? ` at ${ctx.kg(cur!.bwKg)} ${ctx.unit} bodyweight${cur!.bwSource === "hevy" && cur!.bwDate ? ` (from Hevy, ${day(new Date(cur!.bwDate + "T12:00:00Z"))})` : ""}` : ""}.</p>${cur!.bwKg && cur!.bwSource === "hevy" && cur!.bwDate ? `<p class="caption-5" aria-hidden="true">Bodyweight from Hevy, ${day(new Date(cur!.bwDate + "T12:00:00Z"))}.</p>` : ""}` : ""}
        </div>
      </div>
      ${chart(m!.blocks.map((b) => ({ x: day(b.end), y: useSinclair ? b.sinclair : (b.totalKg === null ? null : Number(ctx.kg(b.totalKg))) })), useSinclair ? "Sinclair" : "Total", useSinclair ? "points" : ctx.unit, main.clientWidth - 32, ctx.demo ? "Sample lifter, synthetic data. " : "")}
      </section>
      <details class="more"><summary class="caption-4">See each block</summary>
      <table class="sin"><thead><tr class="caption-3"><th>Block</th><th class="r">Snatch</th><th class="r">C&amp;J</th><th class="r">Total</th><th class="r">Bodyweight</th><th class="r">Sinclair</th></tr></thead><tbody>${rows}</tbody></table></details>
      <p class="caption-5">${ctx.demo ? "The sample bodyweight is used for every block. " : m!.blocks.some((b) => b.bwSource === "manual") ? "Where Hevy has no weigh in, the bodyweight you typed is used for every block. " : ""}Coefficients: IWF ${m!.table.cycle} cycle. Estimates, not official results. <a href="/sources/">Sources</a></p>`}
    </div>`;
    rollNumbers(main);
    main.querySelector<HTMLFormElement>("form.sform")?.addEventListener("submit", (e) => e.preventDefault()); // no inline handler: the CSP forbids it
    main.querySelectorAll<HTMLInputElement>('input[name="sex"]').forEach((r) => (r.onchange = () => { prefs.sex = r.value as "men" | "women"; writePrefs(prefs); draw(`input[name="sex"][value="${r.value}"]`); }));
    const bw = main.querySelector<HTMLInputElement>("#bw");
    // QA 33: 'change' fires before Tab moves focus, so re-render on the next tick and keep focus where the user went.
    if (bw && !ctx.demo) bw.onchange = () => setTimeout(() => {
      const a = document.activeElement as HTMLElement | null;
      const sel = a && a !== bw && a.id && main.contains(a) ? `#${a.id}` : "#bw";
      const v = parseFloat(bw.value.replace(",", "."));
      if (v > 20 && v < 400) { prefs.bw = Math.round(toKg(v, ctx.unit) * 100) / 100; writePrefs(prefs); draw(sel); }
      else if (!bw.value.trim()) { delete prefs.bw; writePrefs(prefs); draw(sel); }
    }, 0);
    const use = main.querySelector<HTMLButtonElement>("#usebw");
    if (use) use.onclick = async () => {
      use.disabled = true; use.textContent = "Reading…";
      try { measurements = await ctx.loadBodyweights(); bwErr = measurements.length ? "" : "Hevy has no weigh ins for you. Type a bodyweight instead."; if (!measurements.length) measurements = null; }
      catch { bwErr = "Hevy did not return body measurements. Type a bodyweight instead."; }
      draw("#usebw");
    };
    refocus(main, focusSel);
  };
  draw();
}
