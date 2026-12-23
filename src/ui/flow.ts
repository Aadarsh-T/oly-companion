// REDESIGN s5 rolling numbers: hero numbers roll up once per tab (with the bar loading), and roll from the old value when they
// change on the page (Sinclair after a bodyweight edit). number-flow (MIT) skips the animation under prefers-reduced-motion.
// The plain number stays in the HTML, so screenshots, no-JS and screen readers read the final value.
import "number-flow";
import type NumberFlow from "number-flow";

const seen = new Map<string, number>();
const once = (): boolean => {
  try { if (sessionStorage.getItem("oc_rolled")) return false; sessionStorage.setItem("oc_rolled", "1"); } catch { /* storage blocked */ }
  return true;
};
let first: boolean | null = null;

/** Enhances every [data-flow="<value>"][data-flow-id] element under root. */
export function rollNumbers(root: ParentNode): void {
  if (typeof customElements === "undefined" || !customElements.get("number-flow")) return;
  if (first === null) first = once();
  root.querySelectorAll<HTMLElement>("[data-flow]").forEach((el) => {
    const v = Number(el.dataset.flow), id = el.dataset.flowId ?? "";
    if (!Number.isFinite(v)) return;
    const from = seen.get(id) ?? (first ? 0 : v);
    seen.set(id, v);
    if (from === v) return;
    const dec = (el.dataset.flow!.split(".")[1] ?? "").length;
    const nf = document.createElement("number-flow") as NumberFlow;
    nf.format = { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: false };
    nf.setAttribute("aria-hidden", "true");
    nf.update(from);
    const sr = document.createElement("span"); sr.className = "sr"; sr.textContent = el.textContent;
    el.replaceChildren(nf, sr);
    setTimeout(() => nf.update(v), 120);
  });
}
