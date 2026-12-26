// Screen 4 (next session builder). Preview first; Hevy is written to only when the user presses "Save to Hevy".
import { TEMPLATES, baseNote, buildSession, groupSets, templateIdsFromCatalog, templateIdsFromHistory, routinePayload, saveErrorMessage, UNSURE, type Plan } from "../core/session.ts";
import { collectSets, maxBests } from "../core/bests.ts";
import { fetchTemplates, saveRoutine } from "../client/hevy.ts";
import { barbell, barLoad } from "./barbell.ts";
import { refocus } from "./focus.ts";
import { KG_PLATES, KG_PLATES_15, LB_PLATES, fromKg, type PlateSet } from "../core/plates.ts";
import { LIFT_LABEL, type LiftKey } from "../core/lifts.ts";
import type { HevyWorkout } from "../core/types.ts";

interface Ctx { demo: boolean; /** signed in, but shown the sample because the log has no Olympic lifts */ connected?: boolean; unit: "kg" | "lb"; esc: (s: string) => string }
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : String(+n.toFixed(2)));

export function mountSession(main: HTMLElement, banner: string, ws: HevyWorkout[], ctx: Ctx) {
  const now = new Date();
  const bests = maxBests(collectSets(ws), now, 12);
  const bestsKg: Partial<Record<LiftKey, number>> = {};
  const fromAllTime = new Set<LiftKey>(), estimated = new Set<LiftKey>(), baseReps: Partial<Record<LiftKey, number>> = {};
  for (const [lift, b] of bests) {
    const s = b.recent ?? b.allTime;
    if (s) { bestsKg[lift] = s.weightKg; if (!b.recent) fromAllTime.add(lift); if (s.estFrom) estimated.add(lift); baseReps[lift] = s.reps; }
  }
  // Ids found in Hevy's list are kept for this tab, so opening this screen again does not read the whole list again.
  const known = (): Partial<Record<LiftKey, string>> => { try { return JSON.parse(sessionStorage.getItem("oc_tpl") ?? "{}") ?? {}; } catch { return {}; } };
  const asked = (() => { try { return sessionStorage.getItem("oc_tpl") !== null; } catch { return false; } })();
  let ids = { ...known(), ...templateIdsFromHistory(ws) };
  let lookingUp = !ctx.demo && !asked && TEMPLATES.some((t) => t.items.some((i) => !ids[i.lift]));
  // Last template and bar are remembered in this browser (UX.md returning users).
  const ls = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } } };
  const t0 = ls.get("oc_template");
  let tid = TEMPLATES.some((x) => x.id === t0) ? t0! : TEMPLATES[0].id, bar: "20" | "15" = ls.get("oc_bar") === "15" ? "15" : "20", collars = ls.get("oc_collars") === "1", msg = "", msgKind: "ok" | "err" | "" = "", saving = false;
  const plates = (): PlateSet => (ctx.unit === "lb" ? LB_PLATES : bar === "15" ? KG_PLATES_15 : KG_PLATES);

  // REDESIGN s4.4: a small loaded bar per set (collars counted in kg), its plates as a caption and as the screen reader label.
  const onBar = (load: number) => {
    const o = { unit: ctx.unit as "kg" | "lb", bar: (bar === "15" ? 15 : 20) as 20 | 15, collars };
    return `${barbell(load, o)}<span class="caption-5 num">${barLoad(load, o).caption}</span>`;
  };
  const table = (plan: Plan) => plan.items.map((it) => {
    const rows = groupSets(it.sets).map(({ first, count, set: s }) => `<tr><td class="caption-5 num">${count > 1 ? `${first}-${first + count - 1}` : first}</td><td class="r body-6 num">${Math.round(s.pct * 100)}%</td>
      <td class="r body-6 num"><strong class="load">${fmt(s.load)}</strong></td><td class="r body-6 num">${s.reps}</td>
      <td><div class="onbar">${onBar(s.load)}</div></td></tr>`).join("");
    const saved = ids[it.lift] ? "" : `<p class="caption-5">${lookingUp ? "Looking this lift up in Hevy…" : "Hevy's exercise list has no match for this lift, so it will not be saved to the routine. Add it in Hevy by hand."}</p>`;
    return `<section class="stack-8"><div class="lift-h"><h2 class="title-3">${ctx.esc(it.label)}</h2>
      <p class="caption-5">% of ${ctx.esc(LIFT_LABEL[it.baseLift].toLowerCase())} best ${fmt(Math.round(fromKg(it.baseKg!, ctx.unit) * 10) / 10)} ${ctx.unit}${fromAllTime.has(it.baseLift) ? " (all time; none in 12 weeks)" : ""}${estimated.has(it.baseLift) ? " (estimated 1 rep max, Epley)" : ""}${baseNote(baseReps[it.baseLift] ?? 1)}. Rest ${Math.round(it.rest / 60 * 10) / 10} min.</p></div>
      <table class="plan"><thead><tr class="caption-3"><th>Sets</th><th class="r">%</th><th class="r">Load (${ctx.unit})</th><th class="r">Reps</th><th>On the bar${ctx.unit === "kg" && collars ? ", 2.5 kg collars" : ""}</th></tr></thead><tbody>${rows}</tbody></table>${ctx.demo ? "" : saved}</section>`;
  }).join("");

  const draw = (focusSel: string | null = null) => {
    const t = TEMPLATES.find((x) => x.id === tid)!;
    const plan = buildSession(t, bestsKg, ctx.unit, plates());
    const canSave = !ctx.demo && !lookingUp && plan.items.some((i) => ids[i.lift]);
    const saved = !!msg && msgKind === "ok"; // one save per session shown: no accidental duplicate routines (free cap is 4)
    main.innerHTML = banner + `<div class="stack-32">
      <div class="stack-8"><h1 class="heading-5">Next session</h1>
        <p class="caption-5">Pick a session. Loads come from your current bests and are rounded to plates you can put on the bar. Nothing is sent to Hevy until you press save.</p></div>
      <div class="stack-12">
        <nav class="segs wrap" aria-label="Session">${TEMPLATES.map((x) => `<button type="button" class="seg caption-4${x.id === tid ? " on" : ""}" data-t="${x.id}"${x.id === tid ? ' aria-pressed="true"' : ' aria-pressed="false"'}>${ctx.esc(x.name)}</button>`).join("")}</nav>
        ${ctx.unit === "kg" ? `<details class="more" id="barset"><summary class="caption-4">${bar} kg bar, ${collars ? "2.5 kg collars" : "light clips"} · <span class="u">Edit</span></summary>
          <nav class="segs" aria-label="Bar">${["20", "15"].map((b) => `<button type="button" class="seg caption-4${b === bar ? " on" : ""}" data-bar="${b}" aria-pressed="${b === bar}">${b} kg bar</button>`).join("")}</nav>
          <nav class="segs" aria-label="Collars">${[["0", "Light clips"], ["1", "2.5 kg collars"]].map(([v, n]) => `<button type="button" class="seg caption-4${(v === "1") === collars ? " on" : ""}" data-collars="${v}" aria-pressed="${(v === "1") === collars}">${n}</button>`).join("")}</nav></details>` : `<p class="caption-5">45 lb bar, plates 45 to 2.5 lb.</p>`}
      </div>
      <div class="verdict"><p class="body-3">${ctx.esc(t.note)}</p>
        ${plan.missing.length ? `<p class="caption-5">Left out, no best logged: ${plan.missing.map((l) => LIFT_LABEL[l].toLowerCase()).join(", ")}.</p>` : ""}</div>
      ${plan.items.length ? table(plan) : `<p class="body-3">This session needs bests you have not logged yet. Try another session.</p>`}
      <div class="stack-8">
        ${ctx.connected ? "" : ctx.demo ? `<a class="btn btn-hevy button-sm" href="/auth/start">Connect Hevy to save</a>`
          : `<button id="save" class="btn btn-hevy button-sm" type="button"${canSave && !saving && !saved ? "" : " disabled"}>${saving ? "Saving…" : saved ? "Saved to Hevy" : "Save to Hevy as a routine"}</button>`}
        <p class="caption-5">${ctx.connected ? "Sample lifter: this session cannot be saved. Log a snatch or a clean & jerk in Hevy and it is built from your own bests." : ctx.demo ? "Sample lifter: connect your Hevy account to save a session as a routine." : "Creates one new routine in Hevy. Free Hevy accounts hold up to 4 routines."}</p>
        ${msg && msgKind === "ok" ? `<div class="goodlift" id="savemsg" tabindex="-1" role="status"><div class="gl-lights" aria-hidden="true"><span></span><span></span><span></span></div>
          <div class="stack-8"><p class="gl-t">Good lift</p><p class="body-6">Three white lights. ${ctx.esc(msg)} <a class="caption-4" href="https://hevy.com/routines" target="_blank" rel="noopener">Open my routines in Hevy</a></p></div></div>`
          : msg ? `<p id="savemsg" tabindex="-1" class="body-6 ${msgKind === "err" ? "err" : ""}" role="${msgKind === "err" ? "alert" : "status"}">${ctx.esc(msg)}${msg === UNSURE ? ` <a class="caption-4" href="https://hevy.com/routines" target="_blank" rel="noopener">Open my routines in Hevy</a>` : ""}</p>` : ""}
      </div>
    </div>`;
    main.querySelectorAll<HTMLButtonElement>("[data-t]").forEach((b) => (b.onclick = () => { tid = b.dataset.t!; ls.set("oc_template", tid); msg = ""; draw(`[data-t="${tid}"]`); }));
    main.querySelectorAll<HTMLButtonElement>("[data-bar]").forEach((b) => (b.onclick = () => { bar = b.dataset.bar as "20" | "15"; ls.set("oc_bar", bar); msg = ""; draw(`[data-bar="${bar}"]`); }));
    main.querySelectorAll<HTMLButtonElement>("[data-collars]").forEach((b) => (b.onclick = () => { collars = b.dataset.collars === "1"; ls.set("oc_collars", collars ? "1" : "0"); msg = ""; draw(`[data-collars="${b.dataset.collars}"]`); }));
    const save = main.querySelector<HTMLButtonElement>("#save");
    if (save && canSave && !saved) save.onclick = async () => {
      saving = true; msg = ""; draw("#save");
      const { body, skipped } = routinePayload(plan, ids);
      try {
        const r = await saveRoutine(fetch.bind(window), body);
        if (r.ok) {
          msgKind = "ok";
          msg = `Saved "${body.routine.title}" to your Hevy routines. In the Hevy app it is on the Workout tab.${skipped.length ? ` Left out: ${skipped.map((l) => LIFT_LABEL[l].toLowerCase()).join(", ")}.` : ""}`;
        } else { msgKind = "err"; msg = saveErrorMessage(r.status, await r.json().catch(() => null)); }
      } catch { msgKind = "err"; msg = UNSURE; }
      saving = false; draw("#savemsg");
    };
    refocus(main, focusSel);
  };
  draw();
  // A lifter who never logged pulls or jerks still gets the whole routine: Hevy's list supplies the ids. If it fails, those lifts are left out and said so.
  if (lookingUp) fetchTemplates(fetch.bind(window), { tries: 3 }).then((list) => {
    const found = templateIdsFromCatalog(list);
    ids = { ...found, ...ids };
    if (list.length) try { sessionStorage.setItem("oc_tpl", JSON.stringify(found)); } catch { /* storage blocked: ask again next time */ }
  }).catch(() => null)
    .finally(() => { lookingUp = false; const a = document.activeElement as HTMLElement | null;
      draw(a?.dataset.t ? `[data-t="${a.dataset.t}"]` : a?.dataset.bar ? `[data-bar="${a.dataset.bar}"]` : null); });
}
