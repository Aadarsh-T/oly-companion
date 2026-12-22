// axe-core audit of every page (light+dark, 375+1440; demo data). Not part of npm run smoke (axe-core is not a dependency).
// Usage: npm run build && npm i --no-save axe-core@4.10.2 && node test/e2e/a11y.audit.mjs "$PWD/public" node_modules/axe-core/axe.min.js
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const axeSrc = readFileSync(process.argv[3], "utf8");
const root = "file://" + process.argv[2] + "/";
const types = { html: "text/html", css: "text/css", js: "text/javascript", svg: "image/svg+xml", png: "image/png", woff2: "font/woff2" };
const pages = ["/", "/privacy/", "/terms/", "/sources/", "/404.html", "/app/?demo=1&view=weak", "/app/?demo=1&view=zones", "/app/?demo=1&view=sinclair", "/app/?demo=1&view=session"];
const b = await chromium.launch();
const all = {};
for (const scheme of ["light", "dark"]) for (const w of [375, 1440]) {
  const p = await b.newPage({ viewport: { width: w, height: 900 }, colorScheme: scheme });
  await p.route("http://oc.test/**", async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/auth/session") return route.fulfill({ status: 200, contentType: "application/json", body: '{"connected":false}' });
    const path = u.pathname.endsWith("/") ? u.pathname + "index.html" : u.pathname;
    try { return route.fulfill({ status: 200, body: readFileSync(new URL("." + path, root)), contentType: types[path.split(".").pop()] ?? "application/octet-stream" }); }
    catch { return route.fulfill({ status: 404, body: "nf" }); }
  });
  for (const pg of pages) {
    await p.goto("http://oc.test" + pg); await p.waitForTimeout(800);
    if (pg.includes("sinclair") && await p.$('input[value="men"]')) { await p.check('input[value="men"]'); await p.waitForTimeout(300); }
    await p.addScriptTag({ content: axeSrc });
    const r = await p.evaluate(async () => (await axe.run(document, { resultTypes: ["violations"] })).violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 4).map(n => n.target.join(" ") + " :: " + (n.failureSummary || "").split("\n").slice(1, 2).join("")) })));
    for (const v of r) { const k = pg + " | " + v.id; (all[k] ??= { ...v, where: [] }).where.push(scheme + w); }
  }
  await p.close();
}
await b.close();
for (const [k, v] of Object.entries(all)) { console.log(`${k} [${v.impact}] ${v.help} @ ${v.where.join(",")}`); v.nodes.forEach(n => console.log("    " + n)); }
console.log(Object.keys(all).length ? "VIOLATIONS" : "CLEAN");
