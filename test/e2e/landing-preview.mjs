// Regenerates public/img/weak-link-sample*.png from the demo: node test/e2e/landing-preview.mjs public/img  (BASE=http://localhost:8787 for a local build)
import { createRequire } from 'module'; const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2];
const b = await chromium.launch();
const cfgs = [
 {name:'weak-link-sample', w:1280, dpr:1, scheme:'light'},
 {name:'weak-link-sample-dark', w:1280, dpr:1, scheme:'dark'},
 {name:'weak-link-sample-phone', w:390, dpr:2, scheme:'light'},
 {name:'weak-link-sample-phone-dark', w:390, dpr:2, scheme:'dark'},
];
for (const c of cfgs) {
  const ctx = await b.newContext({viewport:{width:c.w,height:900}, deviceScaleFactor:c.dpr, colorScheme:c.scheme});
  const p = await ctx.newPage(); await p.addInitScript(() => { try { localStorage.setItem('oc_seen_welcome', '1'); } catch {} }); const errs=[]; p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
  await p.goto((process.env.BASE||'https://oly-companion.aadarsh-labs.workers.dev')+'/app/?demo=1',{waitUntil:'networkidle'});
  await p.evaluate(()=>document.fonts.ready);
  const r = await p.evaluate(()=>{
    const badge=(document.getElementById('demobar') || document.querySelector('main h1')).getBoundingClientRect();
    const cap=document.querySelector('main section details.more').getBoundingClientRect();
    const main=document.querySelector('main .stack-32').getBoundingClientRect();
    return {top:badge.top+scrollY, bottom:cap.bottom+scrollY, left:main.left, right:main.right};
  });
  const pad=16, top=r.top;
  const clip={x:r.left-pad, y:top, width:(r.right-r.left)+2*pad, height:r.bottom+pad+8-top};
  await p.screenshot({path:`${out}/${c.name}.png`, clip, fullPage:true});
  console.log(c.name, JSON.stringify(clip), 'errs', errs.length);
  await ctx.close();
}
await b.close();
