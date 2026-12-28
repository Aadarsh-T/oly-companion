// "Save as image": a 1080 x 1350 PNG of the weak link attempt board (REDESIGN s5): verdict headline, the two loaded bars with
// scoreboard kg, the weak link ratio as a bar sleeve. Drawn on a canvas in the browser; nothing leaves the device (download or
// the phone's share sheet). The bars are the same barbell() SVG as on the page, drawn onto the canvas as images.
import type { WeakLinkModel } from "../core/weaklink.ts";
import { barbell } from "./barbell.ts";

const W = 1080, H = 1350, PAD = 60;
const C = { base: "#111214", panel: "#1B1D21", strip: "#0B0C0E", line: "#2A2D33", chalk: "#F2EFE8", soft: "#D9D5CC", steel: "#A9AEB6",
  red: "#E0312B", redText: "#FF6B5E", sleeve: "#4A4E56" };
const DISPLAY = "'Big Shoulders Display', 'Arial Narrow', sans-serif", UI = "'Bricolage Grotesque', system-ui, sans-serif";
const LO = 0.5, HI = 1.0;
const BAR = 225; // height of one loaded bar row

export interface CardFmt { w: (kg: number) => string; unit: string; day: (iso: string) => string; isLimiter: (i: number) => boolean; sample?: boolean;
  headline?: string; lifter?: string; bar?: 20 | 15; collars?: boolean;
  /** The latest earned plate sticker (REDESIGN s5: shown on the share card), stuck on the board's top right corner. */
  sticker?: { big: string; small: string; ring: string } }

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const t = line ? `${line} ${word}` : word;
    if (ctx.measureText(t).width > max && line) { out.push(line); line = word; } else line = t;
  }
  if (line) out.push(line);
  return out;
}

function svgImage(svg: string, w: number, h: number): Promise<HTMLImageElement | null> {
  const img = new Image(w, h);
  const src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg.replace("<svg ", `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" `));
  return new Promise((res) => { img.onload = () => res(img); img.onerror = () => res(null); img.src = src; });
}

export async function drawCard(m: WeakLinkModel, f: CardFmt): Promise<HTMLCanvasElement> {
  try { await Promise.all([`800 140px ${DISPLAY}`, `600 26px ${DISPLAY}`, `400 36px ${UI}`, `500 28px ${UI}`].map((s) => document.fonts.load(s))); } catch { /* system font */ }
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = C.base; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "rgba(255,255,255,0.018)"; for (let x = 0; x < W; x += 120) ctx.fillRect(x, 0, 1, H);
  // board panel + top strip
  const bx = PAD, by = PAD, bw = W - 2 * PAD, bh = H - 2 * PAD - 70;
  ctx.fillStyle = C.panel; ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 28); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 28); ctx.clip(); ctx.fillStyle = C.strip; ctx.fillRect(bx, by, bw, 72); ctx.restore();
  ctx.textBaseline = "alphabetic"; ctx.font = `600 26px ${DISPLAY}`;
  let sx = bx + 36;
  for (const [k, v] of [["LIFTER", (f.lifter || (f.sample ? "Sample" : "Me")).toUpperCase()], ["WINDOW", m.windowWeeks === 52 ? "1 YEAR" : `${m.windowWeeks} WEEKS`]]) {
    ctx.fillStyle = C.steel; ctx.fillText(k, sx, by + 46); sx += ctx.measureText(k + " ").width + 4;
    ctx.fillStyle = C.chalk; ctx.fillText(v, sx, by + 46); sx += ctx.measureText(v).width + 40;
  }
  const IX = bx + 48, IW = bw - 96;
  const lifts = (["snatch", "cleanJerk"] as const).map((k) => m.bests.find((b) => b.lift === k && b.recent)).filter(Boolean);
  const li = m.ratios.findIndex((_, i) => f.isLimiter(i));
  const ri = li >= 0 ? li : m.ratios.findIndex((r) => r.value !== null);
  let y = by + 72 + 150;
  // With a ratio to show, the headline is one line (smaller if needed, and clear of the sticker): the ratio is the evidence and must fit.
  const head = (f.headline || "Weak link").toUpperCase(), headMax = f.sticker ? IW - 148 : IW;
  let hs = 140;
  const headFont = () => (ctx.font = `800 ${hs}px ${DISPLAY}`);
  headFont();
  if (ri >= 0) while (hs > 80 && ctx.measureText(head).width > headMax) { hs -= 4; headFont(); }
  ctx.fillStyle = C.chalk;
  for (const l of wrap(ctx, head, headMax).slice(0, 2)) { ctx.fillText(l, IX, y); y += 128; }
  y -= 70;
  // The verdict is never cut: its type shrinks until every line fits above the bars (and the ratio).
  const room = by + bh - (ri >= 0 ? 214 : 30) - 24 - BAR * lifts.length - y;
  let vs = 36, lines: string[];
  do { ctx.font = `400 ${vs}px ${UI}`; lines = wrap(ctx, m.verdict || "Not enough lifts logged for a verdict yet.", IW); }
  while (lines.length * vs * 4 / 3 > room && (vs -= 1) >= 24);
  ctx.fillStyle = C.soft;
  for (const l of lines) { ctx.fillText(l, IX, y); y += Math.round(vs * 4 / 3); }
  y += 24;
  // two loaded bars, scoreboard numbers on the left
  for (const b of lifts) {
    const val = f.w(b!.recent!.weightKg);
    const img = await svgImage(barbell(Number(val), { unit: f.unit === "lb" ? "lb" : "kg", bar: f.bar ?? 20, collars: f.collars ?? false }), 600, 240);
    ctx.textAlign = "right"; ctx.font = `800 110px ${DISPLAY}`; ctx.fillStyle = b!.lift === m.limiter ? C.redText : C.chalk;
    ctx.fillText(val, IX + 250, y + 150);
    ctx.font = `600 24px ${DISPLAY}`; ctx.fillStyle = C.steel;
    ctx.fillText(`${f.unit.toUpperCase()} · ${b!.lift === "snatch" ? "SNATCH" : "CLEAN & JERK"}`, IX + 250, y + 186);
    ctx.textAlign = "left";
    if (img) ctx.drawImage(img, IX + 290, y + 20, 600 * 0.97, 240 * 0.97);
    y += BAR;
  }
  // the weak link ratio as one bar sleeve
  y += 60;
  if (ri >= 0) {
    const r = m.ratios[ri], out = r.status === "low" || r.status === "high";
    const pos = (v: number) => IX + Math.max(0, Math.min(1, (v - LO) / (HI - LO))) * (IW - 200);
    ctx.font = `500 30px ${UI}`; ctx.fillStyle = C.chalk; ctx.fillText(r.def.label, IX, y + 10);
    ctx.textAlign = "right"; ctx.font = `800 64px ${DISPLAY}`; ctx.fillStyle = out ? C.redText : C.chalk;
    ctx.fillText(`${(r.value! * 100).toFixed(1)}%`, IX + IW, y + 60); ctx.textAlign = "left";
    const ty = y + 40;
    ctx.fillStyle = C.sleeve; ctx.beginPath(); ctx.roundRect(IX, ty + 10, IW - 200, 14, 7); ctx.fill();
    const x0 = pos(r.def.lo || LO), x1 = pos(r.def.hi);
    ctx.save(); ctx.beginPath(); ctx.roundRect(x0, ty + 2, x1 - x0, 30, 4); ctx.clip();
    ctx.fillStyle = "rgba(242,239,232,0.14)"; ctx.fillRect(x0, ty, x1 - x0, 34);
    ctx.strokeStyle = "rgba(242,239,232,0.42)"; ctx.lineWidth = 4;
    for (let hx = x0 - 40; hx < x1 + 40; hx += 9) { ctx.beginPath(); ctx.moveTo(hx, ty + 34); ctx.lineTo(hx + 34, ty); ctx.stroke(); }
    ctx.restore();
    ctx.fillStyle = C.strip; ctx.beginPath(); ctx.roundRect(pos(r.value!) - 11, ty - 5, 22, 44, 5); ctx.fill();
    ctx.fillStyle = out ? C.red : C.chalk; ctx.beginPath(); ctx.roundRect(pos(r.value!) - 8, ty - 2, 16, 38, 4); ctx.fill();
    const pc = (v: number) => `${(v * 100).toFixed(1)}%`;
    ctx.font = `400 26px ${UI}`; ctx.fillStyle = C.steel;
    ctx.fillText(`Hatched: coaching range ${r.def.lo ? pc(r.def.lo) + " to " : "up to "}${pc(r.def.hi)}. Collar: ${f.sample ? "the sample lifter" : "me"}.`, IX, ty + 84);
  }
  if (f.sticker) { // a change-plate sticker, tilted, hard offset shadow, overlapping the board corner
    const cx = bx + bw - 96, cy = by + 64, r = 84;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-8 * Math.PI / 180);
    ctx.fillStyle = C.strip; ctx.beginPath(); ctx.arc(6, 8, r, 0, 2 * Math.PI); ctx.fill();
    ctx.fillStyle = C.panel; ctx.beginPath(); ctx.arc(0, 0, r, 0, 2 * Math.PI); ctx.fill();
    ctx.strokeStyle = f.sticker.ring; ctx.lineWidth = 10; ctx.beginPath(); ctx.arc(0, 0, r - 5, 0, 2 * Math.PI); ctx.stroke();
    ctx.textAlign = "center"; ctx.fillStyle = C.chalk; ctx.font = `800 ${f.sticker.big.length > 4 ? 40 : 52}px ${DISPLAY}`;
    ctx.fillText(f.sticker.big, 0, 10);
    ctx.font = `600 20px ${DISPLAY}`; ctx.fillStyle = C.steel;
    wrap(ctx, f.sticker.small.toUpperCase(), 120).slice(0, 2).forEach((l, i) => ctx.fillText(l, 0, 38 + i * 21));
    ctx.restore(); ctx.textAlign = "left";
  }
  // footer
  ctx.font = `500 26px ${UI}`; ctx.fillStyle = C.steel;
  ctx.fillText(f.sample ? "Sample lifter, synthetic data." : "From my Hevy log. Ranges are loose coaching guidelines.", PAD + 8, H - PAD + 4);
  ctx.textAlign = "right"; ctx.font = `800 30px ${DISPLAY}`; ctx.fillStyle = C.chalk;
  ctx.fillText("OLY·COMPANION", W - PAD - 8, H - PAD + 4); ctx.textAlign = "left";
  return cv;
}

/** Share sheet on phones that accept image files, otherwise a download. Returns what happened, for the status line. */
export async function saveCard(cv: HTMLCanvasElement, name: string): Promise<"shared" | "downloaded" | "cancelled"> {
  const blob: Blob = await new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/png"));
  const file = typeof File === "function" ? new File([blob], name, { type: "image/png" }) : null;
  const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
  if (file && nav.share && nav.canShare?.({ files: [file] }) && matchMedia("(pointer: coarse)").matches) {
    try { await nav.share({ files: [file] } as ShareData); return "shared"; }
    catch (e) { if ((e as Error).name === "AbortError") return "cancelled"; }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  return "downloaded";
}
