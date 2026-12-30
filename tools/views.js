import { launch, watch } from './launch.js';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; watch(page, errors);
await page.goto('http://localhost:8765/house/index.html');
await page.waitForTimeout(1500);
await page.click('#deskBtn');
await page.waitForTimeout(500);
const shot = async (name, x, y, z, yaw, pitch = -5) => {
  await page.evaluate(([x, y, z, yaw, pitch]) => { const h = window.__horror; h.teleport(x, y, z, yaw); h.look(0, pitch); }, [x, y, z, yaw, pitch]);
  await page.waitForTimeout(4200);
  await page.screenshot({ path: 'screenshots/v_' + name + '.png' });
};
await shot('front_garden_dark', 0, 0, 12, 0);
await page.evaluate(() => window.__horror.interact('flashlight'));
await shot('front_garden', 0, 0, 12, 0);
await shot('living_flashlight', -4.5, 0, 5.3, 0, -8);
await shot('kitchen', -3.0, 0, -1.6, 15, -8);
await shot('kitchen_fridge', -3.6, 0, -1.2, 90, -5);
await shot('bedroom1', -3.5, 3.2, 2.5, 30, -8);
await shot('attic', 2.0, 6.2, -2.0, 160, -8);
await shot('basement', 1.0, -3, -2.0, 180, -5);
await shot('hall_stairs', -0.6, 0, 0.5, 150, -5);
await page.evaluate(() => { const h = window.__horror; h.game.setBlood(2); });
await shot('stairs_blood', 0.85, 3.2, 5.4, 180, -35);
await shot('cellar_stairs_blood', -6.95, 0, -0.45, 0, -30);

// desktop raycast interaction: stand before front door, aim at it, press E
await page.evaluate(() => { window.__horror.teleport(0, 0, 7.6, 0); window.__horror.look(0, -5); });
await page.waitForTimeout(300);
console.log('target at front door:', await page.evaluate(() => window.__horror.target()));
await page.keyboard.press('KeyE');
await page.waitForTimeout(600);
console.log('front door open after E:', await page.evaluate(() => window.__horror.doors.get('front_door').open));
await page.keyboard.press('KeyF');
await page.waitForTimeout(200);
console.log('flashlight on after F:', await page.evaluate(() => window.__horror.state().flashlightOn));
console.log('errors', errors);
await browser.close();
