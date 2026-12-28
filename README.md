# Oly Companion - an Olympic weightlifting companion for Hevy
Reads your Hevy log and answers the questions weightlifters ask: which lift is holding the total back, how heavy the last
block really was, what the Sinclair score is, and what the next session looks like in real plates. Plain maths, every
number traceable to the set it came from. No AI model sees user data; there is no database.
Hevy Labs 2026 entry (Niche). Not made or endorsed by Hevy.

Contributors: read BRAND.md before designing anything.

## Screens
1. Weak link - bests (8 wk / 12 wk / 1 yr window and all time), ratios vs published coaching ranges (sources page), a one
   line verdict, heavy singles with misses struck through, make rate. Custom exercise names can be mapped to a lift once.
2. Intensity zones - lifts per % zone of the current best over 4 or 8 weeks next to Prilepin's table.
3. Sinclair - total and Sinclair per 4 week block (IWF table; bodyweight typed or read from Hevy on a button press).
4. Next session - three classic session shapes filled from your bests (or, with no snatch or clean & jerk logged, from bests you type), rounded to real plates (kg/lb, 20/15 kg bar);
   "Save to Hevy" creates one routine. Free-plan routine cap explained.
Sample data mode (`/app/?demo=1`): a deterministic synthetic lifter, always labelled.

## Layout
- src/worker.ts - Cloudflare Worker: Hevy OAuth (code flow, state), AES-GCM encrypted HttpOnly cookie session, a narrow
  allowlisted proxy to api.hevyapp.com, static assets.
- src/core/ - pure maths, no I/O: lifts (title matching), custom (map of custom exercises, kept in local storage), bests (+ make rate),
  ratios (sourced ranges), zones + zonesModel (Prilepin), sinclair + sinclairModel, plates, weaklink, session.
- src/client/hevy.ts - browser data layer: /auth/session first (the only place tokens refresh), then paged fetch with
  limited concurrency and 429 backoff. Workouts stay in the browser.
- src/ui/ - vanilla DOM screens (app.ts = weak link + routing; zones, sinclair, session).
- src/demo/sampleLifter.ts - synthetic sample lifter for demo mode and tests.
- public/ - static pages (start, privacy, terms, sources, 404), styles, self-hosted Big Shoulders Display + Bricolage Grotesque fonts (OFL). `npm run build`
  writes public/app/app.js.

## Commands
- `npm test` - Node >= 22.18 runs the TypeScript tests directly (type stripping; no runtime dependencies).
- `npm run build` - bundles the UI with esbuild.
- `npm run smoke` - Playwright browser test of the signed-in path with Hevy mocked (no network).
- Local preview of the UI with sample data: `npm run build && cd public && python3 -m http.server`, open /app/?demo=1.
- Deploy: `npx wrangler deploy` with secrets HEVY_CLIENT_ID, HEVY_CLIENT_SECRET, COOKIE_KEY (base64, 32 bytes) set via
  `wrangler secret put`. Never commit secrets.

## Facts the code relies on (checked 2026-12-22)
- OAuth scopes are fixed per app (no incremental consent), so the start page explains every scope up front.
- POST /v1/routines on a free account with 4 routines -> 403 {"error":"routine-limit-exceeded"}.
- 429 has an empty body and no Retry-After; the 1,000 req / 5 min limit is per server IP, shared by all users.

## Feedback
Open an issue: https://github.com/Aadarsh-T/oly-companion/issues

## Licence
MIT (code). Fonts: Big Shoulders Display and Bricolage Grotesque (used in the app), Geist (legacy files), SIL Open Font License. canvas-confetti (ISC, bundled). number-flow (MIT, bundled).
