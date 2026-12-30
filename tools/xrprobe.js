import { launch, watch } from './launch.js';
const browser = await launch();
const page = await browser.newPage();
const errors = []; watch(page, errors);
page.on('console', m => console.log('console', m.type(), m.text()));
await page.goto('http://localhost:8765/house/node_modules/iwer/build/iwer.module.js').catch(e=>console.log(e.message));
const r = await page.evaluate(async () => {
  try { const m = await import('/house/node_modules/iwer/build/iwer.module.js'); const d = new m.XRDevice(m.metaQuest3); d.installRuntime(); return { ok: true, xr: !!navigator.xr, sup: await navigator.xr.isSessionSupported('immersive-vr') }; } catch (e) { return { err: String(e) }; }
});
console.log(r, errors);
await browser.close();
