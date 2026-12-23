// Keyboard users keep their place when a screen re-renders after a pick (QA 31): focus the same control again,
// or its <details> summary when the re-render closed that panel.
export function refocus(root: ParentNode, sel: string | null): void {
  if (!sel) return;
  const el = root.querySelector<HTMLElement>(sel);
  if (!el) return;
  const d = el.closest("details");
  if (d && (!d.open || (el as HTMLButtonElement).disabled)) { d.querySelector<HTMLElement>("summary")?.focus(); return; }
  el.focus();
}
