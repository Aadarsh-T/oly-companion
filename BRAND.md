# BRAND (draft 2026-12-22) - read before designing anything
Binding rules: ../design/DESIGN.md (elayadesign PART B + exceptions). References and why: ../design/REFERENCES.md.
System anchor: Plausible live demo (measured). Domain anchor: a meet scoresheet (attempt columns, struck through misses).

## Voice
A coach's notebook. Short, specific, a little dry. Weightlifting words (snatch, C&J, make rate, singles, % of best,
Prilepin, Sinclair, pulls). Sentence case. No hyphens in copy, no exclamation marks, no "unlock / journey / elevate /
AI powered / insights / game changer". Estimates are called estimates. Sources are named where a range is used.

## Type (Geist only; Geist Mono only for numbers in tables and charts, tabular figures)
Named styles from DESIGN.md B1, used here:
- heading-5 (24/32 semibold): screen title ("Weak link").   heading-6 (20/28 semibold): section titles.
- title-3 (16/24 medium): verdict sentence lead.            body-3 (16/24 regular): verdict sentence, prose.
- body-6 (14/20 regular): table rows (Plausible rows are 14 px). caption-3 (12/16 semibold): table headers (Plausible 12/600).
- caption-5 (12/16 regular): definitions, sources, dates. Numbers: Geist Mono 14/20 (body-6 metrics), key number per screen
  in Geist Mono at text-3xl 30/36 medium.
Never below 12 px anywhere (designtaste: no label under 11 px; we keep 12).

## Colour tokens
Light: page #FFFFFF, surface #FAFAFA, ink #27272A, strong ink #18181B, muted #71717B, faint #9F9FA9, rule #E4E4E7
(all measured on Plausible). Dark (B4 list only): page #181818, surface #1F1F1F, raised #272727, rule #313131;
ink #E4E4E7, muted #A1A1AA. ONE accent = competition plate red #C8102E (primary action + the key number per screen only).
Range bands (coaching range on a ratio row): neutral #E4E4E7 light / #313131 dark; the lifter's bar ink; never red/green
meaning alone (status also in words: "below range", "in range", "above range").

## Spacing, radius, motion
Spacing tokens only: 0 2 4 8 12 16 24 32 40 48 64 80 96. Main button padding 8 x 12. Content max width 1056 px (Plausible);
phone gutter 16. Radius: rounded-md (6) cards and buttons, rounded (4) bars, rounded-sm (2) inputs. Row rhythm ~36-40 px.
Motion: rare; base curve cubic-bezier(0.22,1,0.36,1); colour hover 200 ms; respects prefers-reduced-motion.

## Product visual (weak link screen)
One row per ratio, Plausible style: label left, bar behind the row on a shared 0-120% scale, coaching range drawn as a
band on the same scale, value right aligned in Geist Mono, status word after it. The limiting lift is marked AT its bar
end. Under the table, the evidence per lift as a scoresheet row: heavy singles in date order, misses struck through
(+ hidden "missed" text), best in semibold; every kg links to its workout and set. Phone: the table becomes stacked rows
(label + value on one line, bar full width under it), not a shrunk desktop table.

## Components (to build)
Top bar (solid, plain), segmented tabs (Plausible tabs: 12 px uppercase is NOT used - sentence case caption-4 with 2 px
underline), table, ratio row, attempt row, verdict block, empty state, skeleton rows (no spinners), inline error, button
(primary red, secondary outline), consent screen, footer (privacy, terms, source, "Not affiliated with Hevy").

## Checklist and evidence
Per screen: DESIGN.md quick checklist -> ../CHECKLIST.md; glance check (heading hidden) at 1440 / 390 / 375;
check-dashboard.mjs on static exports of weak link + zones -> ../design/evidence/.
