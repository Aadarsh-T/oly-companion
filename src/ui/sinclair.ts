// Screen 3 (Sinclair). Table choice and a typed bodyweight live in a small first party cookie (oc_pref), never on the server.
// Hevy bodyweights are read only when the user presses the button, kept in memory, and dropped on reload.
import { sinclairModel, type BodyWeight } from "../core/sinclairModel.ts";
import { toKg } from "../core/plates.ts";
import type { HevyWorkout } from "../core/types.ts";

export interface Prefs { sex?: "men" | "women"; bw?: number } // bw in kg
export function readPrefs(): Prefs {
  try {
    const raw = document.cookie.split("; ").find((c) => c.startsWith("oc_pref="));
    return raw ? JSON.parse(decodeURIComponent(raw.slice(8))) : {};
  } catch { return {}; }
}
export function writePrefs(p: Prefs) {
  document.cookie = `oc_pref=${encodeURIComponent(JSON.stringify(p))}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
}

interface Ctx { demo: boolean; kg: (n: number) => string; unit: "kg" | "lb"; esc: (s: string) => string;
  loadBodyweights: () => Promise<BodyWeight[]> }

const day = (d: Date) => d.toLocaleDateString(undefined, { day: "numeric", month: "short" });

function chart(points: Array<{ x: string; y: number | null }>, label: string, unitLabel: string, width: number, note = "") {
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
    ${points.map((p, i) => (p.y === null ? "" : `<circle cx="${x(i)}" cy="${y(p.y)}" r="3" class="dot${i === points.length - 1 ? " last" : ""}"/>`)).join("")}
    ${points.map((p, i) => (i % Math.ceil(points.length / (W < 480 ? 4 : 6)) === 0 || i === points.length - 1 ? `<text x="${x(i)}" y="${H - 8}" text-anchor="${i === points.length - 1 ? "end" : i === 0 ? "start" : "middle"}" class="ax">${p.x}</text>` : "")).join("")}
  </svg><figcaption class="caption-5">${note}${label} (${unitLabel}) per 4 week block, by block end date.</figcaption></figure>`;
}

export function mountSinclair(main: HTMLElement, banner: string, ws: HevyWorkout[], ctx: Ctx) {
  const prefs = readPrefs();
  let measurements: BodyWeight[] | null = null, bwErr = "";
  const demoBw = 80.6; // sample lifter only, labelled
  const draw = () => {
    const sex = prefs.sex ?? (ctx.demo ? "men" : null); // the sample lifter is a man; real users choose
    const manualKg = ctx.demo ? demoBw : prefs.bw ?? null;
    const m = sex ? sinclairModel(ws, new Date(), { sex, manualKg, measurements: measurements ?? undefined }) : null;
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
      <details class="more settings"${ready ? "" : " open"}>${settingsSummary}
      <form class="sform" onsubmit="return false">
        <fieldset class="stack-8"><legend class="caption-3">Coefficient table</legend>
          <label class="body-6"><input type="radio" name="sex" value="men"${sex === "men" ? " checked" : ""}> Men</label>
          <label class="body-6"><input type="radio" name="sex" value="women"${sex === "women" ? " checked" : ""}> Women</label>
        </fieldset>
        <div class="stack-8"><label class="caption-3" for="bw">Bodyweight (${ctx.unit})</label>
          <input id="bw" class="num body-6" inputmode="decimal" value="${bwVal}" ${ctx.demo ? "disabled" : ""} placeholder="${ctx.unit === "kg" ? "e.g. 80.6" : "e.g. 177.5"}">
          ${ctx.demo ? `<p class="caption-5">Sample lifter bodyweight (synthetic).</p>` : `<p class="caption-5">Kept in a cookie in this browser only.</p>`}
        </div>
        ${ctx.demo ? "" : `<div class="stack-8 consent"><p class="caption-3">Or use your Hevy bodyweights</p>
          <p class="caption-5">Reads your body measurements from Hevy (weight only is used), once, in this tab. Nothing is saved.</p>
          <button id="usebw" class="btn button-sm" type="button"${measurements ? " disabled" : ""}>${measurements ? `Using ${measurements.length} Hevy weigh ins` : "Read my Hevy bodyweights"}</button>
          ${bwErr ? `<p class="caption-5 err" role="alert">${ctx.esc(bwErr)}</p>` : ""}</div>`}
      </form></details>
      ${!sex ? `<p class="body-3">Pick the men's or women's coefficient table to see your Sinclair.</p>` : m!.note ? `<p class="body-3">${ctx.esc(m!.note)}</p>` : `
      <section class="stack-16" data-dashboard aria-label="Sinclair summary">
      <div class="verdict stack-8">
        <p class="caption-5">Current block, ${day(cur!.start)} to ${day(cur!.end)}</p>
        <p><span class="key num">${cur!.sinclair !== null ? cur!.sinclair.toFixed(1) : (cur!.totalKg !== null ? ctx.kg(cur!.totalKg) + " " + ctx.unit : "–")}</span>
          <span class="caption-5">${cur!.sinclair !== null ? `Sinclair points, ${m!.table.cycle} ${sex === "men" ? "men's" : "women's"} table` : cur!.totalKg !== null ? "total; add a bodyweight for Sinclair" : "no total in this block"}</span></p>
        ${cur!.totalKg !== null ? `<p class="body-6">Total ${ctx.kg(cur!.totalKg)} ${ctx.unit} = ${ctx.kg(cur!.snatch!.weightKg)} + ${ctx.kg(cur!.cj!.weightKg)}${cur!.bwKg ? ` at ${ctx.kg(cur!.bwKg)} ${ctx.unit} bodyweight${cur!.bwSource === "hevy" && cur!.bwDate ? ` (from Hevy, ${day(new Date(cur!.bwDate + "T12:00:00Z"))})` : ""}` : ""}.</p>` : ""}
      </div>
      ${chart(m!.blocks.map((b) => ({ x: day(b.end), y: useSinclair ? b.sinclair : (b.totalKg === null ? null : Number(ctx.kg(b.totalKg))) })), useSinclair ? "Sinclair" : "Total", useSinclair ? "points" : ctx.unit, main.clientWidth - 32, ctx.demo ? "Sample lifter, synthetic data. " : "")}
      </section>
      <details class="more"><summary class="caption-4">See each block</summary>
      <table class="sin"><thead><tr class="caption-3"><th>Block</th><th class="r">Snatch</th><th class="r">C&amp;J</th><th class="r">Total</th><th class="r">Bodyweight</th><th class="r">Sinclair</th></tr></thead><tbody>${rows}</tbody></table></details>
      <p class="caption-5">${ctx.demo ? "The sample bodyweight is used for every block. " : m!.blocks.some((b) => b.bwSource === "manual") ? "Where Hevy has no weigh in, the bodyweight you typed is used for every block. " : ""}Coefficients: IWF ${m!.table.cycle} cycle. Estimates, not official results. <a href="/sources/">Sources</a></p>`}
    </div>`;
    main.querySelectorAll<HTMLInputElement>('input[name="sex"]').forEach((r) => (r.onchange = () => { prefs.sex = r.value as "men" | "women"; writePrefs(prefs); draw(); }));
    const bw = main.querySelector<HTMLInputElement>("#bw");
    if (bw && !ctx.demo) bw.onchange = () => {
      const v = parseFloat(bw.value.replace(",", "."));
      if (v > 20 && v < 400) { prefs.bw = Math.round(toKg(v, ctx.unit) * 100) / 100; writePrefs(prefs); draw(); }
      else if (!bw.value.trim()) { delete prefs.bw; writePrefs(prefs); draw(); }
    };
    const use = main.querySelector<HTMLButtonElement>("#usebw");
    if (use) use.onclick = async () => {
      use.disabled = true; use.textContent = "Reading…";
      try { measurements = await ctx.loadBodyweights(); bwErr = measurements.length ? "" : "Hevy has no weigh ins for you. Type a bodyweight instead."; if (!measurements.length) measurements = null; }
      catch { bwErr = "Hevy did not return body measurements. Type a bodyweight instead."; }
      draw();
    };
  };
  draw();
}
