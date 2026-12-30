import { launch, watch } from './launch.js';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; watch(page, errors);
await page.route('**/house/index.html', async (route) => {
  const res = await route.fetch();
  let body = await res.text();
  const tag = '<script type="module">import { XRDevice, metaQuest3 } from "/house/node_modules/iwer/build/iwer.module.js"; const d = new XRDevice(metaQuest3); d.installRuntime({ forceInstall: true }); window.__xrDevice = d;</script>\n';
  body = body.replace('<script type="module" src="./src/main.js"></script>', tag + '<script type="module" src="./src/main.js"></script>');
  await route.fulfill({ response: res, body, headers: { ...res.headers(), 'content-type': 'text/html' } });
});
await page.goto('http://127.0.0.1:8765/house/index.html');
await page.waitForTimeout(2000);
const supported = await page.evaluate(async () => { return navigator.xr && navigator.xr.isSessionSupported('immersive-vr'); });
console.log('emulated immersive-vr supported:', supported);
await page.screenshot({ path: 'screenshots/xr_start.png' });
const check = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
check(supported === true, 'emulated headset reports immersive-vr support');
const disabled = await page.evaluate(() => document.getElementById('vrBtn').disabled);
console.log('vr button disabled:', disabled);
await page.click('#vrBtn');
await page.waitForTimeout(2500);
let s = await page.evaluate(() => window.__horror.state());
console.log('after enter vr', JSON.stringify(s));
check(s.xr === true, 'XR session started and renderer in XR mode');
await page.screenshot({ path: 'screenshots/xr_front_garden.png' });

const stick = (hand, x, y) => page.evaluate(([hand, x, y]) => { const c = window.__xrDevice.controllers[hand]; c.updateAxis('thumbstick', 'x-axis', x); c.updateAxis('thumbstick', 'y-axis', y); }, [hand, x, y]);
const button = (hand, id, v) => page.evaluate(([hand, id, v]) => { window.__xrDevice.controllers[hand].updateButtonValue(id, v); }, [hand, id, v]);

const before = s.pos;
await stick('left', 0, -1);
await page.waitForTimeout(6000);
await stick('left', 0, 0);
await page.waitForTimeout(300);
s = await page.evaluate(() => window.__horror.state());
console.log('after left stick forward', s.pos.map((v) => v.toFixed(2)).join(','), s.room);
check(Math.hypot(s.pos[0] - before[0], s.pos[2] - before[2]) > 0.5, 'left stick moves the player');

const yawBefore = await page.evaluate(() => window.__horror.rig.rotation.y);
await stick('right', 1, 0);
await page.waitForTimeout(400);
await stick('right', 0, 0);
await page.waitForTimeout(300);
const yawAfter = await page.evaluate(() => window.__horror.rig.rotation.y);
console.log('yaw', yawBefore.toFixed(2), '->', yawAfter.toFixed(2));
check(Math.abs(yawAfter - yawBefore) > 0.3, 'right stick snap turns');

await page.evaluate(() => window.__horror.teleport(0, 0, 7.2, 0));
await page.waitForTimeout(800);
const tgt = await page.evaluate(() => window.__horror.target());
console.log('target from right controller:', tgt);
await button('right', 'trigger', 1);
await page.waitForTimeout(250);
await button('right', 'trigger', 0);
await page.waitForTimeout(800);
const doorOpen = await page.evaluate(() => window.__horror.doors.get('front_door').open);
console.log('front door open:', doorOpen);
check(doorOpen === true, 'trigger opens the front door');

await page.evaluate(() => window.__horror.interact('flashlight'));
await page.waitForTimeout(300);
const on1 = (await page.evaluate(() => window.__horror.state())).flashlightOn;
await button('right', 'squeeze', 1); await page.waitForTimeout(200); await button('right', 'squeeze', 0); await page.waitForTimeout(300);
const on2 = (await page.evaluate(() => window.__horror.state())).flashlightOn;
console.log('flashlight on before/after grip', on1, on2);
check(on1 !== on2, 'grip toggles flashlight in XR');

for (const [name, x, y, z, yaw] of [['living', -4.5, 0, 5.3, 0], ['bedroom1', -4.5, 3.2, 1.0, 0], ['attic', 1.0, 6.2, 0.5, -140], ['basement', 1.5, -3, -2.5, 180], ['kitchen', -4.0, 0, -2.5, 30]]) {
  await page.evaluate(([x, y, z, yaw]) => window.__horror.teleport(x, y, z, yaw), [x, y, z, yaw]);
  await page.waitForTimeout(700);
  await page.screenshot({ path: 'screenshots/xr_' + name + '.png' });
}
console.log('errors', errors);
await browser.close();
