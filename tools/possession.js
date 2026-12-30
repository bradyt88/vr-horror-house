import { launch, watch } from './launch.js';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; watch(page, errors);
await page.goto('http://127.0.0.1:8765/house/index.html');
await page.waitForTimeout(1500);
await page.click('#deskBtn');
const st = () => page.evaluate(() => window.__horror.state());
const check = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
const act = (id) => page.evaluate((id) => window.__horror.interact(id), id);
// 70 second possession timer so the first scheduled mind-trick shift (~22s) can occur
await page.evaluate(() => window.__horror.setPossessionSeconds(70)); // long enough for the first scheduled shift (~22s)
for (const d of ['doll_window', 'doll_bed', 'doll_chair', 'doll_shelf']) await act(d);
await act('fridge'); await act('cupboard');
for (const j of ['jar_salt', 'jar_pepper', 'jar_herbs']) { await act(j); await act('pot'); }
for (let i = 0; i < 4; i++) await act('dial0');
for (let i = 0; i < 3; i++) await act('dial1');
for (let i = 0; i < 8; i++) await act('dial2');
await act('trunk');
await page.evaluate(() => window.__horror.teleport(-4.5, 3.2, 1.0, 0));
let s = await st();
check(s.phase === 'hunt', 'hunt started');
const seen = new Set();
let shot = { 1: false, 2: false, 3: false };
let shiftSeen = false, bloodSeen = false;
const t0 = Date.now();
let possessed = false;
while (Date.now() - t0 < 120000) {
  s = await st();
  if (s.stage && !seen.has(s.stage)) { seen.add(s.stage); console.log(`stage ${s.stage} at ${s.elapsed.toFixed(1)}s`); }
  if (s.shift) shiftSeen = true;
  const b = await page.evaluate(() => window.__horror.world.blood.some((m) => m.visible));
  if (b) bloodSeen = true;
  if (s.stage >= 1 && !shot[s.stage]) { shot[s.stage] = true; await page.screenshot({ path: `screenshots/possession_stage${s.stage}.png` }); }
  if (s.state === 'possession' && !possessed) { possessed = true; console.log('possession at', s.elapsed.toFixed(1)); await page.waitForTimeout(2500); await page.screenshot({ path: 'screenshots/possession_sequence.png' }); }
  if (possessed && s.state === 'playing') break;
  await page.waitForTimeout(250);
}
s = await st();
console.log('after', JSON.stringify(s));
check(seen.has(1) && seen.has(2) && seen.has(3), 'three warning stages occurred');
check(possessed, 'possession triggered');
check(s.state === 'playing' && s.phase === 'calm' && s.tasks.length === 0 && !s.clue && s.backDoorLocked && s.room === 'front_garden', 'full restart at front garden');
check(shiftSeen, 'mind-trick shift occurred');
check(bloodSeen, 'blood appeared after riddle');
const rv = await page.evaluate(() => window.__horror.world.riddles.some((r) => r.mesh.visible) || window.__horror.world.blood.some((m) => m.visible));
check(!rv, 'riddles and blood hidden after restart');
await page.screenshot({ path: 'screenshots/possession_restart.png' });
console.log('errors', errors);
await browser.close();
