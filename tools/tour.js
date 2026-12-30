import { launch, watch } from './launch.js';
const tag = process.argv[2] || 'tour';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
watch(page, errors);
await page.goto('http://localhost:8765/house/index.html?debug=1');
await page.waitForTimeout(1500);
await page.click('#deskBtn');
await page.waitForTimeout(800);
const views = [
  ['front_garden', 0, 0, 12, 0],
  ['hall', -0.7, 0, 5.3, 180],
  ['living', -3.0, 0, 2.0, 60],
  ['dining', 3.0, 0, 1.5, -140],
  ['kitchen', -3.2, 0, -1.8, 20],
  ['bathroom', 3.0, 0, -1.5, -150],
  ['bedroom1', -3.5, 3.2, 2.5, 30],
  ['bedroom2', 3.5, 3.2, 0.0, -120],
  ['landing', -0.7, 3.2, 5.2, 180],
  ['attic', 1.5, 6.2, 2.5, -150],
  ['basement', -3.0, -3, -1.0, 160],
  ['back_garden', -4.75, 0, -8.0, 180],
  ['stairs_up', -0.6, 0, -1.5, 0],
  ['stairs_basement', -6.95, -0.0, -0.2, 180],
];
await page.evaluate(() => { window.__horror.interact('flashlight'); });
for (const [name, x, y, z, yaw] of views) {
  await page.evaluate(([x, y, z, yaw]) => { const h = window.__horror; h.teleport(x, y, z, 0); h.look(yaw, -5); }, [x, y, z, yaw]);
  await page.waitForTimeout(700);
  const st = await page.evaluate(() => window.__horror.state());
  console.log(name, 'room=', st.room, 'pos=', st.pos.map((v) => v.toFixed(2)).join(','));
  await page.screenshot({ path: `screenshots/${tag}_${name}.png` });
}
console.log('errors', errors);
await browser.close();
