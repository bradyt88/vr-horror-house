import { launch, watch } from './launch.js';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; watch(page, errors);
await page.goto('http://localhost:8765/house/index.html');
await page.waitForTimeout(1500);
await page.click('#deskBtn');
const act = (id) => page.evaluate((id) => window.__horror.interact(id), id);
await page.evaluate(() => window.__horror.setPossessionSeconds(90));
for (const d of ['doll_window', 'doll_bed', 'doll_chair', 'doll_shelf']) await act(d);
await act('fridge'); await act('cupboard');
for (const j of ['jar_salt', 'jar_pepper', 'jar_herbs']) { await act(j); await act('pot'); }
for (let i = 0; i < 4; i++) await act('dial0');
for (let i = 0; i < 3; i++) await act('dial1');
for (let i = 0; i < 8; i++) await act('dial2');
await act('trunk');
await page.evaluate(() => window.__horror.teleport(-4.5, 0, 3.2, 0));
const t0 = Date.now();
let seen = false, dur = null, start = null;
while (Date.now() - t0 < 45000) {
  const s = await page.evaluate(() => window.__horror.state());
  if (s.shift && !seen) {
    seen = true;
    start = s.elapsed;
    console.log('shift started at', s.elapsed.toFixed(1), 'phase', s.phase, 'corrupted', s.corrupted);
    await page.screenshot({ path: 'screenshots/shift_seen.png' });
  }
  if (seen && !s.shift && dur === null) {
    dur = s.elapsed - start;
    console.log('shift ended at', s.elapsed.toFixed(1), 'length', dur.toFixed(1));
    break;
  }
  await page.waitForTimeout(200);
}
console.log(seen ? 'PASS mind-trick shift occurred' : 'FAIL mind-trick shift occurred');
if (dur !== null) console.log((dur >= 4.5 && dur <= 10.5 ? 'PASS' : 'FAIL') + ' shift lasted about 5-10 seconds (' + dur.toFixed(1) + ')');
console.log('errors', errors);
await browser.close();
