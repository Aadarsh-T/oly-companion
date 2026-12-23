// The loaded bar: a side-view SVG of a barbell with plates per side in IWF colours (kg) or neutral steel (lb).
// One function, reused on Weak link, Next session, the landing hero, the empty state and the share card.
// Loading is real: greedy from the biggest plate down, collars (2.5 kg each) counted in kg, 15 kg bar when asked.
// `total` is in the DISPLAY unit (kg or lb) - no conversion happens here.

export type Unit = "kg" | "lb";
export interface BarOpts {
  unit?: Unit;          // default kg
  bar?: 20 | 15;        // kg bar weight (lb always 45)
  collars?: boolean;    // kg only; default true when the load allows them (total >= bar + 5)
  animate?: boolean;    // adds the plate-loading classes (CSS does the motion; reduced motion = final state)
  idPrefix?: string;    // unused for now, kept for future gradients
}
export interface BarLoad {
  unit: Unit;
  bar: number;
  total: number;        // what is drawn (nearest loadable to the request)
  requested: number;
  perSide: number[];    // plates per side, biggest first
  collars: boolean;
  label: string;        // screen-reader text, also usable as a caption
  caption: string;      // short: "25 + 2.5 + 1 per side"
}

const KG = [25, 20, 15, 10, 5, 2.5, 2, 1.5, 1, 0.5];
const LB = [45, 35, 25, 10, 5, 2.5];
const COLLAR_KG = 2.5;

// IWF colours: 25/2.5 red, 20/2 blue, 15/1.5 yellow, 10/1 green, 5/0.5 white. Hex is the fallback; CSS classes win.
const KG_COLOUR: Record<string, [string, string]> = {
  "25": ["red", "#E0312B"], "20": ["blue", "#2563C9"], "15": ["yellow", "#F5C518"], "10": ["green", "#2E9E5B"], "5": ["white", "#F4F2EC"],
  "2.5": ["red", "#E0312B"], "2": ["blue", "#2563C9"], "1.5": ["yellow", "#F5C518"], "1": ["green", "#2E9E5B"], "0.5": ["white", "#F4F2EC"],
};
const STEEL = "#A9AEB6", EDGE = "#0D0E10";
// lb iron plates: one steel family, darker for heavier plates, so a 45/25/10/5 stack reads as separate plates (QA 19).
const LB_SHADE: Record<string, string> = { "45": "#4F545C", "35": "#5E636B", "25": "#6E737B", "10": "#80858D", "5": "#9398A0", "2.5": "#A7ACB3" };

// [height, thickness] in viewBox units (viewBox 300 x 120, plates centred on y = 60).
const KG_SHAPE: Record<string, [number, number]> = {
  "25": [112, 15], "20": [112, 13], "15": [112, 11], "10": [112, 9], "5": [80, 8],
  "2.5": [64, 6], "2": [58, 6], "1.5": [52, 6], "1": [46, 5], "0.5": [40, 5],
};
const LB_SHAPE: Record<string, [number, number]> = {
  "45": [112, 14], "35": [100, 12], "25": [86, 10], "10": [64, 7], "5": [52, 6], "2.5": [44, 5],
};

const fmt = (v: number) => (Number.isInteger(v) ? String(v) : String(+v.toFixed(2)));

function greedy(side: number, sizes: number[]): { plates: number[]; left: number } {
  const plates: number[] = [];
  let s = +side.toFixed(3);
  for (const p of sizes) while (s >= p - 1e-9) { plates.push(p); s = +(s - p).toFixed(3); }
  return { plates, left: s };
}

/** Works out what goes on the bar. Rounds to the nearest loadable total (ties down). */
export function barLoad(total: number, o: BarOpts = {}): BarLoad {
  const unit: Unit = o.unit ?? "kg";
  const bar = unit === "lb" ? 45 : (o.bar ?? 20);
  const sizes = unit === "lb" ? LB : KG;
  const step = 2 * sizes[sizes.length - 1];
  const req = Number.isFinite(total) ? total : bar;
  const collarsOk = unit === "kg" && o.collars !== false && req >= bar + 2 * COLLAR_KG - step / 2;
  const fixed = bar + (collarsOk ? 2 * COLLAR_KG : 0);
  const k = Math.max(0, (req - fixed) / step);
  const lo = Math.floor(k + 1e-9);
  const n = k - lo > 0.5 + 1e-9 ? lo + 1 : lo;
  const drawn = +(fixed + n * step).toFixed(2);
  const { plates } = greedy((drawn - fixed) / 2, sizes);
  const caption = plates.length ? `${plates.map(fmt).join(" + ")} per side` : collarsOk ? "collars only" : "empty bar";
  const what = plates.length ? `${caption}${collarsOk ? ", collars on" : ""}` : collarsOk ? "empty bar with collars" : "empty bar";
  const near = Math.abs(drawn - req) > 1e-6 ? ` (nearest loadable to ${fmt(+req.toFixed(2))} ${unit})` : "";
  return {
    unit, bar, total: drawn, requested: req, perSide: plates, collars: collarsOk, caption,
    label: `Bar loaded to ${fmt(drawn)} ${unit}${near}: ${what}${bar !== (unit === "lb" ? 45 : 20) ? `, ${bar} ${unit} bar` : ""}`,
  };
}

/** SVG markup for a loaded bar. Mirrored plates, inner collars (sleeve stops), outer collars when counted. */
export function barbell(total: number, o: BarOpts = {}): string {
  const L = barLoad(total, o);
  const shape = L.unit === "lb" ? LB_SHAPE : KG_SHAPE;
  const cy = 60, stop = 204, end = 300, gap = 1;
  const collarW = L.collars ? 8 : 0;
  let need = L.perSide.reduce((a, p) => a + shape[fmt(p)][1] + gap, 0) + collarW;
  const room = end - stop - 4;
  const scale = need > room ? room / need : 1;
  const parts: string[] = [];
  // bar shaft + sleeves (sleeves slightly thicker), inner sleeve stops
  parts.push(`<rect class="bb-steel" x="0" y="${cy - 3}" width="300" height="6" rx="3" fill="${STEEL}"/>`);
  parts.push(`<rect class="bb-steel" x="${stop - 4}" y="${cy - 12}" width="4" height="24" rx="1" fill="${STEEL}"/>`);
  parts.push(`<rect class="bb-steel" x="${300 - stop}" y="${cy - 12}" width="4" height="24" rx="1" fill="${STEEL}"/>`);
  const side = (dir: 1 | -1) => {
    const g: string[] = [];
    let x = stop;
    L.perSide.forEach((p, i) => {
      const [h, t0] = shape[fmt(p)];
      const t = +(t0 * scale).toFixed(2);
      const [cls, hex] = L.unit === "lb" ? ["steel", "#6B7079"] : KG_COLOUR[fmt(p)];
      const rx = dir === 1 ? x : 300 - x - t;
      g.push(`<rect class="bb-plate bb-${cls}" style="--i:${i}${L.unit === "lb" ? `;fill:${LB_SHADE[fmt(p)] ?? hex}` : ""}" x="${rx.toFixed(2)}" y="${cy - h / 2}" width="${t}" height="${h}" rx="2" fill="${L.unit === "lb" ? LB_SHADE[fmt(p)] ?? hex : hex}" stroke="${EDGE}" stroke-width="1.2"/>`);
      if (L.unit === "lb" && t >= 9) {
        const tx = (rx + t / 2).toFixed(2);
        g.push(`<text x="${tx}" y="${cy}" transform="rotate(-90 ${tx} ${cy})" text-anchor="middle" dominant-baseline="central" font-size="7" fill="#F2EFE8">${fmt(p)}</text>`);
      }
      x += t + gap * scale;
    });
    if (L.collars) {
      const cw = +(collarW * scale).toFixed(2);
      const rx = dir === 1 ? x : 300 - x - cw;
      g.push(`<rect class="bb-collar" style="--i:${L.perSide.length}" x="${rx.toFixed(2)}" y="${cy - 14}" width="${cw}" height="28" rx="2" fill="${STEEL}" stroke="${EDGE}"/>`);
    }
    return `<g class="bb-side bb-${dir === 1 ? "r" : "l"}">${g.join("")}</g>`;
  };
  parts.push(side(1), side(-1));
  const esc = L.label.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  return `<svg class="barbell${o.animate ? " bb-anim" : ""}" viewBox="0 0 300 120" role="img" aria-label="${esc}" data-total="${fmt(L.total)}">${parts.join("")}</svg>`;
}
