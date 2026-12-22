// "Save as image": a 1080 x 1350 PNG of the weak link verdict, ratio bars and bests, drawn on a canvas in the browser.
// Nothing leaves the device: the image is downloaded or handed to the phone's share sheet (Web Share with files).
// Same visual language as the page (light theme tokens, Geist, one accent) so it reads as a screenshot of the tool.
import type { WeakLinkModel } from "../core/weaklink.ts";

const W = 1080, H = 1350, PAD = 80;
const C = { page: "#FFFFFF", ink: "#27272A", strong: "#18181B", muted: "#71717B", rule: "#E4E4E7", band: "#E4E4E7", accent: "#C8102E" };
const LO = 0.5, HI = 1.0;

export interface CardFmt { w: (kg: number) => string; unit: string; day: (iso: string) => string; isLimiter: (i: number) => boolean; sample?: boolean }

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

export async function drawCard(m: WeakLinkModel, f: CardFmt): Promise<HTMLCanvasElement> {
  try { await Promise.all(["500 40px Geist", "400 28px Geist", "500 28px 'Geist Mono'"].map((s) => document.fonts.load(s))); } catch { /* system font */ }
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = C.page; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";
  const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
  const x = (v: number) => PAD + Math.max(0, Math.min(1, (v - LO) / (HI - LO))) * (W - 2 * PAD);

  let y = PAD + 28;
  ctx.fillStyle = C.muted; ctx.font = "400 28px Geist, system-ui, sans-serif";
  ctx.fillText(`Weak link, last ${m.windowWeeks === 52 ? "year" : `${m.windowWeeks} weeks`}`, PAD, y);
  y += 72;
  ctx.fillStyle = C.strong; ctx.font = "500 48px Geist, system-ui, sans-serif";
  for (const l of wrap(ctx, m.verdict || "Not enough lifts logged for a verdict yet.", W - 2 * PAD).slice(0, 5)) { ctx.fillText(l, PAD, y); y += 62; }
  y += 30;

  const rs = m.ratios.map((r, i) => ({ r, i })).filter(({ r }) => r.value !== null).slice(0, 5);
  if (rs.length) {
    ctx.fillStyle = C.rule; ctx.fillRect(PAD, y, W - 2 * PAD, 2); y += 2;
    for (const { r, i } of rs) {
      const lim = f.isLimiter(i);
      y += 46;
      ctx.font = "400 30px Geist, system-ui, sans-serif"; ctx.fillStyle = C.ink; ctx.textAlign = "left";
      ctx.fillText(r.def.label, PAD, y);
      ctx.font = "500 30px 'Geist Mono', ui-monospace, monospace"; ctx.textAlign = "right"; ctx.fillStyle = lim ? C.accent : C.strong;
      ctx.fillText(`${pct(r.value!)}${r.estimated ? " est." : ""}`, W - PAD, y);
      ctx.textAlign = "left";
      y += 18;
      const bx = x(r.def.lo || LO), bw = x(r.def.hi) - bx;
      ctx.fillStyle = C.band; ctx.beginPath(); ctx.roundRect(bx, y, bw, 28, 6); ctx.fill();
      ctx.fillStyle = lim ? C.accent : C.ink; ctx.beginPath(); ctx.roundRect(PAD, y + 9, Math.max(10, x(r.value!) - PAD), 10, 5); ctx.fill();
      y += 28 + 16;
      ctx.fillStyle = C.rule; ctx.fillRect(PAD, y, W - 2 * PAD, 2); y += 2;
    }
    y += 34;
    ctx.font = "400 24px Geist, system-ui, sans-serif"; ctx.fillStyle = C.muted;
    const legend = `Grey band: published coaching range. Scale 50% to 100%.${rs.some(({ r }) => r.estimated) ? " est.: squat 1 rep max estimated from a set of 2 to 5 reps." : ""}`;
    for (const l of wrap(ctx, legend, W - 2 * PAD)) { ctx.fillText(l, PAD, y); y += 32; }
    y += 8;
  }

  const key = ["snatch", "cleanJerk", "backSquat", "frontSquat", "clean", "jerk"];
  const bests = m.bests.filter((b) => b.recent && key.includes(b.lift)).sort((a, b) => key.indexOf(a.lift) - key.indexOf(b.lift)).slice(0, 3);
  if (bests.length && y < H - 280) {
    y += 30;
    ctx.font = "400 28px Geist, system-ui, sans-serif"; ctx.fillStyle = C.muted;
    ctx.fillText(`Bests (${f.unit})`, PAD, y);
    y += 14;
    const colW = (W - 2 * PAD) / 3;
    bests.forEach((b, k) => {
      const cx = PAD + (k % 3) * colW, cy = y + 50 + Math.floor(k / 3) * 96;
      if (cy > H - 170) return;
      ctx.font = "500 40px 'Geist Mono', ui-monospace, monospace"; ctx.fillStyle = C.strong;
      ctx.fillText(`${f.w(b.recent!.weightKg)}${b.recent!.reps > 1 ? ` x ${b.recent!.reps}` : ""}`, cx, cy);
      ctx.font = "400 24px Geist, system-ui, sans-serif"; ctx.fillStyle = C.muted;
      ctx.fillText(`${b.label}, ${f.day(b.recent!.date)}`, cx, cy + 34);
    });
  }

  ctx.fillStyle = C.rule; ctx.fillRect(PAD, H - PAD - 54, W - 2 * PAD, 2);
  ctx.font = "400 24px Geist, system-ui, sans-serif"; ctx.fillStyle = C.muted;
  ctx.fillText(f.sample ? "Sample lifter, synthetic data. Oly Companion, for Hevy." : "From my Hevy log. Oly Companion, for Hevy. Ranges are guidelines, not targets.", PAD, H - PAD);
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
