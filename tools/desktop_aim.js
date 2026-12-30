import { launch, watch } from './launch.js';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; watch(page, errors);
await page.goto('http://localhost:8765/house/index.html');
await page.waitForTimeout(4000);
await page.click('#deskBtn');
await page.waitForTimeout(600);
const check = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
const st = () => page.evaluate(() => window.__horror.state());
const tgt = () => page.evaluate(() => window.__horror.target());

// Front door: stand in garden facing the door, aim with the crosshair, press E.
await page.evaluate(() => { const h = window.__horror; h.teleport(0, 0, 7.6, 0); h.look(0, -5); });
await page.waitForTimeout(400);
console.log('crosshair target:', await tgt());
check((await tgt()) === 'front_door', 'crosshair aims at front door');
await page.keyboard.press('KeyE');
await page.waitForTimeout(700);
check(await page.evaluate(() => window.__horror.doors.get('front_door').open), 'E opens the aimed front door');

// Look away: target should change, E should not toggle the door again if nothing aimed? Just record.
await page.evaluate(() => window.__horror.look(90, 0));
await page.waitForTimeout(300);
console.log('target looking away:', await tgt());

// Flashlight pickup by crosshair + left click.
const fl = [-4.5, 0.55, 5.5];
console.log('flashlight world', fl.map(v => v.toFixed(2)).join(','));
// stand a bit away and face it
await page.evaluate((fl) => {
  const h = window.__horror;
  const sx = fl[0], sz = fl[2] + 1.3;
  h.teleport(sx, 0, sz, 0);
  // face toward flashlight: yaw 0 looks -z, flashlight is at smaller z if we stand at +z
  const dx = fl[0] - sx, dz = fl[2] - sz;
  const yaw = Math.atan2(-dx, -dz) * 180 / Math.PI;
  const dy = fl[1] - 1.6;
  const dist = Math.hypot(dx, dz);
  const pitch = Math.atan2(dy, dist) * 180 / Math.PI;
  h.look(yaw, pitch);
}, fl);
await page.waitForTimeout(400);
console.log('target at flashlight:', await tgt(), 'held', (await st()).flashlight);
await page.mouse.click(640, 360, { button: 'left' });
await page.waitForTimeout(500);
let s = await st();
console.log('after left click', JSON.stringify({ held: s.flashlight, on: s.flashlightOn, target: await tgt() }));
check(s.flashlight === true, 'left click picks up aimed flashlight');

await page.keyboard.press('KeyF');
await page.waitForTimeout(200);
s = await st();
check(s.flashlight && s.flashlightOn === false, 'F turns held flashlight off');
await page.mouse.click(640, 360, { button: 'right' });
await page.waitForTimeout(200);
s = await st();
check(s.flashlightOn === true, 'right click turns flashlight back on');

// WASD movement
const before = (await st()).pos;
await page.keyboard.down('KeyW');
await page.waitForTimeout(4000);
await page.keyboard.up('KeyW');
await page.waitForTimeout(200);
const after = (await st()).pos;
console.log('pos', before.map(v=>v.toFixed(2)).join(','), '->', after.map(v=>v.toFixed(2)).join(','));
check(Math.hypot(after[0]-before[0], after[2]-before[2]) > 0.4, 'W moves the player');

console.log('errors', errors);
await browser.close();
