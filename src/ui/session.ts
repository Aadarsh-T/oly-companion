// Screen 4 (next session builder). Preview first; Hevy is written to only when the user presses "Save to Hevy".
import { TEMPLATES, baseNote, buildSession, groupSets, templateIdsFromCatalog, templateIdsFromHistory, routinePayload, saveErrorMessage, UNSURE, type Plan } from "../core/session.ts";
import { collectSets, maxBests } from "../core/bests.ts";
import { fetchTemplates, saveRoutine } from "../client/hevy.ts";
import { barbell, barLoad } from "./barbell.ts";
import { refocus } from "./focus.ts";
import { KG_PLATES, KG_PLATES_15, LB_PLATES, fromKg, type PlateSet } from "../core/plates.ts";
import { LIFT_LABEL, type LiftKey } from "../core/lifts.ts";
import { TYPED_LIFTS, TYPED_RANGE, canTypeBests, parseTyped, readTypedBests, withoutClean, type TypedBests, type TypedLift } from "../core/typed.ts";
import { getLocal, setLocal } from "./local.ts";
import type { HevyWorkout } from "../core/types.ts";

interface Ctx { demo: boolean; /** signed in, but shown the sample because this log (their own) has no Olympic lifts */ own?: HevyWorkout[]; unit: "kg" | "lb"; esc: (s: string) => string }
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : String(+n.toFixed(2)));

export function mountSession(main: HTMLElement, banner: string, ws: HevyWorkout[], ctx: Ctx) {
  const now = new Date();
  // No snatch and no clean & jerk in the log: the lifter can type bests (QHEVY-TYPED). Local storage only, used by this screen only.
  const log = ctx.own ?? ws;
  const canType = (!ctx.demo || !!ctx.own) && canTypeBests(log);
  let typed: TypedBests = canType ? readTypedBests(getLocal("oc_typed")) : {};
  const isTyped = () => Object.keys(typed).length > 0;
  const sample = () => ctx.demo && !isTyped(); // the loads on screen are the sample lifter's
  let bestsKg: Partial<Record<LiftKey, number>> = {};
  const fromAllTime = new Set<LiftKey>(), estimated = new Set<LiftKey>();
  let baseReps: Partial<Record<LiftKey, number>> = {};
  const readBests = () => {
    bestsKg = {}; baseReps = {}; fromAllTime.clear(); estimated.clear();
    for (const [lift, b] of maxBests(collectSets(sample() ? ws : log), now, 12)) {
      const s = b.recent ?? b.allTime;
      if (s) { bestsKg[lift] = s.weightKg; if (!b.recent) fromAllTime.add(lift); if (s.estFrom) estimated.add(lift); baseReps[lift] = s.reps; }
    }
    for (const l of TYPED_LIFTS) if (typed[l] !== undefined) { bestsKg[l] = typed[l]; baseReps[l] = 1; fromAllTime.delete(l); estimated.delete(l); }
  };
  readBests();
  /** The note saved with the routine: says that loads were typed, and when some come from the log. */
  const typedNote = (plan: Plan) => `Loads from bests typed in Oly Companion${plan.items.some((i) => typed[i.baseLift as TypedLift] === undefined) ? " and bests in this Hevy log" : ""}, rounded to plates.`;
  // Ids found in Hevy's list are kept for this tab, so opening this screen again does not read the whole list again.
  const known = (): Partial<Record<LiftKey, string>> => { try { return JSON.parse(sessionStorage.getItem("oc_tpl") ?? "{}") ?? {}; } catch { return {}; } };
  let asked = (() => { try { return sessionStorage.getItem("oc_tpl") !== null; } catch { return false; } })();
  let ids = { ...known(), ...templateIdsFromHistory(log) };
  let lookFailed = false;
  const mustLook = () => !sample() && !asked && TEMPLATES.some((t) => t.items.some((i) => !ids[i.lift]));
  let lookingUp = mustLook();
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
    const saved = ids[it.lift] ? "" : `<p class="caption-5">${lookingUp ? "Looking this lift up in Hevy…" : lookFailed ? "Hevy's exercise list could not be read, so this session cannot be saved yet. Reload the page to try again." : "Hevy's exercise list has no match for this lift, so it will not be saved to the routine. Add it in Hevy by hand."}</p>`;
    return `<section class="stack-8"><div class="lift-h"><h2 class="title-3">${ctx.esc(it.label)}</h2>
      <p class="caption-5">% of ${typed[it.baseLift as TypedLift] !== undefined ? `the ${ctx.esc(LIFT_LABEL[it.baseLift].toLowerCase())} best you typed,` : `${ctx.esc(LIFT_LABEL[it.baseLift].toLowerCase())} best${isTyped() ? " in your Hevy log" : ""}`} ${fmt(Math.round(fromKg(it.baseKg!, ctx.unit) * 10) / 10)} ${ctx.unit}${fromAllTime.has(it.baseLift) ? " (all time; none in 12 weeks)" : ""}${estimated.has(it.baseLift) ? " (estimated 1 rep max, Epley)" : ""}${baseNote(baseReps[it.baseLift] ?? 1)}. Rest ${Math.round(it.rest / 60 * 10) / 10} min.</p></div>
      <table class="plan"><thead><tr class="caption-3"><th>Sets</th><th class="r">%</th><th class="r">Load (${ctx.unit})</th><th class="r">Reps</th><th>On the bar${ctx.unit === "kg" && collars ? ", 2.5 kg collars" : ""}</th></tr></thead><tbody>${rows}</tbody></table>${sample() ? "" : saved}</section>`;
  }).join("");

  // The typed bests form: open until something is typed, then one editable line (same pattern as the Sinclair settings).
  const shown = (l: TypedLift) => (typed[l] === undefined ? "" : fmt(fromKg(typed[l]!, ctx.unit)));
  let draft: Partial<Record<TypedLift, string>> = {}, errs: Partial<Record<TypedLift, string>> = {}, formErr = "", formOpen = !isTyped();
  const typedForm = () => {
    const line = TYPED_LIFTS.filter((l) => typed[l] !== undefined).map((l) => `${LIFT_LABEL[l].toLowerCase()} ${shown(l)}`).join(", ");
    const name: Record<TypedLift, string> = { snatch: "Snatch", cleanJerk: "Clean &amp; jerk", backSquat: "Back squat" };
    return `<details class="more settings" id="typed"${formOpen ? " open" : ""}><summary class="${isTyped() ? "caption-4" : "body-5 sum"}">${isTyped() ? `Bests you typed: ${ctx.esc(line)} ${ctx.unit} · <span class="u">Edit</span>` : "No snatch or clean &amp; jerk in your log? Type your bests"}</summary>
      <form class="sform tform" id="typedform" novalidate>
        ${TYPED_LIFTS.map((l) => `<div class="stack-8"><label class="caption-3" for="tb-${l}">${name[l]} (${ctx.unit})</label>
          <input id="tb-${l}" data-typed="${l}" class="num body-6" inputmode="decimal" autocomplete="off" value="${ctx.esc(draft[l] ?? shown(l))}"${errs[l] ? ` aria-invalid="true" aria-describedby="te-${l}"` : ""}>
          ${errs[l] ? `<p class="caption-5 err" id="te-${l}">${ctx.esc(errs[l]!)}</p>` : ""}</div>`).join("")}
        <div class="stack-8 tform-end"><p class="caption-5">Your best single for each lift. Leave out any you do not know. Used on this screen only and kept in this browser; Disconnect deletes them.</p>
          ${formErr ? `<p class="caption-5 err" id="typederr" role="alert">${ctx.esc(formErr)}</p>` : ""}
          <div class="btnrow"><button class="btn button-sm btn-primary" type="submit">Build my session</button>${isTyped() ? `<button class="linkbtn caption-4" type="button" id="typedclear">Clear typed bests</button>` : ""}</div></div>
      </form></details>`;
  };
  const setTyped = (t: TypedBests) => {
    typed = t; setLocal("oc_typed", JSON.stringify(t));
    draft = {}; errs = {}; formErr = ""; formOpen = !isTyped(); msg = "";
    readBests();
  };
  const draw = (focusSel: string | null = null) => {
    const t = TEMPLATES.find((x) => x.id === tid)!;
    const plan = buildSession(isTyped() ? withoutClean(t, bestsKg) : t, bestsKg, ctx.unit, plates());
    // After a failed read of Hevy's list a missing id says nothing about Hevy, so no part of a session is saved (free cap is 4 routines).
    const canSave = !sample() && !lookingUp && plan.items.some((i) => ids[i.lift]) && !(lookFailed && plan.items.some((i) => !ids[i.lift]));
    const saved = !!msg && msgKind === "ok"; // one save per session shown: no accidental duplicate routines (free cap is 4)
    main.innerHTML = (ctx.demo && !sample() ? "" : banner) + `<div class="stack-32">
      <div class="stack-8"><h1 class="heading-5">Next session</h1>
        <p class="caption-5">Pick a session. Loads come from ${isTyped() ? "the bests you typed" : ctx.own ? "the sample lifter's bests until you type yours," : "your current bests"} and are rounded to plates you can put on the bar. Nothing is sent to Hevy until you press save.</p></div>
      ${canType ? typedForm() : ""}
      <div class="stack-12">
        <nav class="segs wrap" aria-label="Session">${TEMPLATES.map((x) => `<button type="button" class="seg caption-4${x.id === tid ? " on" : ""}" data-t="${x.id}"${x.id === tid ? ' aria-pressed="true"' : ' aria-pressed="false"'}>${ctx.esc(x.name)}</button>`).join("")}</nav>
        ${ctx.unit === "kg" ? `<details class="more" id="barset"><summary class="caption-4">${bar} kg bar, ${collars ? "2.5 kg collars" : "light clips"} · <span class="u">Edit</span></summary>
          <nav class="segs" aria-label="Bar">${["20", "15"].map((b) => `<button type="button" class="seg caption-4${b === bar ? " on" : ""}" data-bar="${b}" aria-pressed="${b === bar}">${b} kg bar</button>`).join("")}</nav>
          <nav class="segs" aria-label="Collars">${[["0", "Light clips"], ["1", "2.5 kg collars"]].map(([v, n]) => `<button type="button" class="seg caption-4${(v === "1") === collars ? " on" : ""}" data-collars="${v}" aria-pressed="${(v === "1") === collars}">${n}</button>`).join("")}</nav></details>` : `<p class="caption-5">45 lb bar, plates 45 to 2.5 lb.</p>`}
      </div>
      <div class="verdict"><p class="body-3">${ctx.esc(t.note)}</p>
        ${plan.missing.length ? `<p class="caption-5">Left out, no best ${canType ? "typed or " : ""}logged: ${plan.missing.map((l) => LIFT_LABEL[l].toLowerCase()).join(", ")}.</p>` : ""}</div>
      ${plan.items.length ? table(plan) : `<p class="body-3">${canType ? "This session needs a best you have not typed or logged yet. Type it above, or try another session." : "This session needs bests you have not logged yet. Try another session."}</p>`}
      <div class="stack-8">
        ${ctx.own && sample() ? "" : sample() ? `<a class="btn btn-hevy button-sm" href="/auth/start">Connect Hevy to save</a>`
          : `<button id="save" class="btn btn-hevy button-sm" type="button"${canSave && !saving && !saved ? "" : " disabled"}>${saving ? "Saving…" : saved ? "Saved to Hevy" : "Save to Hevy as a routine"}</button>`}
        <p class="caption-5">${ctx.own && sample() ? "Sample lifter: this session cannot be saved. Type your bests above, or log a snatch or a clean & jerk in Hevy, and it is built from yours." : sample() ? "Sample lifter: connect your Hevy account to save a session as a routine." : "Creates one new routine in Hevy. Free Hevy accounts hold up to 4 routines."}</p>
        ${msg && msgKind === "ok" ? `<div class="goodlift" id="savemsg" tabindex="-1" role="status"><div class="gl-lights" aria-hidden="true"><span></span><span></span><span></span></div>
          <div class="stack-8"><p class="gl-t">Good lift</p><p class="body-6">Three white lights. ${ctx.esc(msg)} <a class="caption-4" href="https://hevy.com/routines" target="_blank" rel="noopener">Open my routines in Hevy</a></p></div></div>`
          : msg ? `<p id="savemsg" tabindex="-1" class="body-6 ${msgKind === "err" ? "err" : ""}" role="${msgKind === "err" ? "alert" : "status"}">${ctx.esc(msg)}${msg === UNSURE ? ` <a class="caption-4" href="https://hevy.com/routines" target="_blank" rel="noopener">Open my routines in Hevy</a>` : ""}</p>` : ""}
      </div>
    </div>`;
    main.querySelectorAll<HTMLButtonElement>("[data-t]").forEach((b) => (b.onclick = () => { tid = b.dataset.t!; ls.set("oc_template", tid); msg = ""; draw(`[data-t="${tid}"]`); }));
    main.querySelectorAll<HTMLButtonElement>("[data-bar]").forEach((b) => (b.onclick = () => { bar = b.dataset.bar as "20" | "15"; ls.set("oc_bar", bar); msg = ""; draw(`[data-bar="${bar}"]`); }));
    main.querySelectorAll<HTMLButtonElement>("[data-collars]").forEach((b) => (b.onclick = () => { collars = b.dataset.collars === "1"; ls.set("oc_collars", collars ? "1" : "0"); msg = ""; draw(`[data-collars="${b.dataset.collars}"]`); }));
    // What is on screen must stay what is being posted until Hevy answers, or "Saved" would stand under other loads.
    if (saving) main.querySelectorAll<HTMLButtonElement | HTMLInputElement>("[data-t], [data-bar], [data-collars], #typedform input, #typedform button").forEach((el) => (el.disabled = true));
    const save = main.querySelector<HTMLButtonElement>("#save");
    if (save && canSave && !saved) save.onclick = async () => {
      saving = true; msg = ""; draw("#save");
      const { body, skipped } = routinePayload(plan, ids, undefined, isTyped() ? typedNote(plan) : undefined);
      try {
        const r = await saveRoutine(fetch.bind(window), body);
        if (r.ok) {
          msgKind = "ok";
          msg = `Saved "${body.routine.title}" to your Hevy routines. In the Hevy app it is on the Workout tab.${skipped.length ? ` Left out: ${skipped.map((l) => LIFT_LABEL[l].toLowerCase()).join(", ")}.` : ""}`;
        } else { msgKind = "err"; msg = saveErrorMessage(r.status, await r.json().catch(() => null)); }
      } catch { msgKind = "err"; msg = UNSURE; }
      saving = false; draw("#savemsg");
    };
    const form = main.querySelector<HTMLFormElement>("#typedform");
    if (form) {
      const fields = [...form.querySelectorAll<HTMLInputElement>("[data-typed]")];
      fields.forEach((el) => (el.oninput = () => { draft[el.dataset.typed as TypedLift] = el.value; }));
      form.addEventListener("submit", (e) => {
        e.preventDefault(); // no inline handler: the CSP forbids it
        const next: TypedBests = {}; errs = {}; formErr = "";
        for (const el of fields) {
          const l = el.dataset.typed as TypedLift, r = parseTyped(el.value, l, ctx.unit);
          draft[l] = el.value;
          if (r.error) errs[l] = r.error; else if (r.kg !== null) next[l] = r.kg;
        }
        const bad = TYPED_LIFTS.find((l) => errs[l]);
        if (bad) { formOpen = true; return draw(`#tb-${bad}`); }
        if (!Object.keys(next).length && !isTyped()) { formErr = "Type at least one best first."; return draw("#tb-snatch"); }
        setTyped(next); lookUp(); draw(isTyped() ? "#typed summary" : "#tb-snatch");
      });
      main.querySelector<HTMLDetailsElement>("#typed")!.ontoggle = (e) => { formOpen = (e.target as HTMLDetailsElement).open; };
      const clear = main.querySelector<HTMLButtonElement>("#typedclear");
      if (clear) clear.onclick = () => { setTyped({}); draw("#tb-snatch"); };
    }
    refocus(main, focusSel);
  };
  // A lifter who never logged pulls or jerks still gets the whole routine: Hevy's list supplies the ids. If it fails, those lifts are left out and said so.
  function lookUp() {
    if (!mustLook()) return;
    lookingUp = asked = true;
    fetchTemplates(fetch.bind(window), { tries: 3 }).then((list) => {
      if (!list.length) throw new Error("empty exercise list"); // Hevy's list is never empty: treat it as not read
      const found = templateIdsFromCatalog(list);
      ids = { ...found, ...ids };
      try { sessionStorage.setItem("oc_tpl", JSON.stringify(found)); } catch { /* storage blocked: ask again next time */ }
    }).catch(() => { lookFailed = true; })
      .finally(() => { lookingUp = false; const a = document.activeElement as HTMLElement | null, at = (a as HTMLInputElement | null)?.selectionStart ?? null;
        const sel = a?.dataset.t ? `[data-t="${a.dataset.t}"]` : a?.dataset.bar ? `[data-bar="${a.dataset.bar}"]` : a?.dataset.typed ? `#${a.id}` : a?.closest("#typed > summary") ? "#typed > summary" : null;
        draw(sel);
        if (a?.dataset.typed && at !== null) main.querySelector<HTMLInputElement>(sel!)?.setSelectionRange(at, at); });
  }
  lookUp();
  draw();
}
