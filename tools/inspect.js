import { launch, watch } from './launch.js';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; watch(page, errors);
await page.goto('http://localhost:8765/house/index.html');
await page.waitForTimeout(1500);
await page.click('#deskBtn');
await page.evaluate(() => window.__horror.interact('flashlight'));
await page.waitForTimeout(500);
const info = await page.evaluate(() => {
  const h = window.__horror; const g = h.world.flashlight;
  const out = [];
  g.traverse((o) => { out.push({ type: o.type, pos: o.position.toArray(), scale: o.scale.toArray(), geo: o.geometry && o.geometry.parameters }); });
  const wp = g.getWorldPosition(new h.scene.position.constructor());
  return { out, wp: wp.toArray(), parent: g.parent.type, camPos: h.camera.getWorldPosition(new h.scene.position.constructor()).toArray() };
});
console.log(JSON.stringify(info, null, 1));
await browser.close();
