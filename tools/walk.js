import { launch, watch } from './launch.js';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; watch(page, errors);
await page.goto('http://127.0.0.1:8765/house/index.html');
await page.waitForTimeout(1500);
await page.click('#deskBtn');
await page.waitForTimeout(500);
const pos = () => page.evaluate(() => { const s = window.__horror.state(); return { p: s.pos, room: s.room }; });
const tp = (x, y, z, yaw = 0) => page.evaluate(([x, y, z, yaw]) => { window.__horror.teleport(x, y, z, yaw); }, [x, y, z, yaw]);
async function hold(code, ms) { await page.keyboard.down(code); await page.waitForTimeout(ms); await page.keyboard.up(code); await page.waitForTimeout(100); }
const fmt = (s) => `${s.room} (${s.p.map((v) => v.toFixed(2)).join(', ')})`;
const check = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);

// 1. walk forward from front garden to the closed front door -> blocked
await tp(0, 0, 11.5);
await hold('KeyW', 9000);
let s = await pos(); console.log('walk to front door:', fmt(s));
check(s.p[2] > 6.2 && s.p[2] < 7.0, 'closed front door blocks entry');
await page.evaluate(() => window.__horror.interact('front_door'));
await page.waitForTimeout(600);
await hold('KeyW', 2600);
s = await pos(); console.log('through front door:', fmt(s));
check(s.p[2] < 5.5, 'entered hall through open front door');

// 2. walls block: from hall walk left into living wall? hall left wall at x=-1.5 with door at z 2.4..3.6. Stand at z=5 facing left
await tp(-0.6, 0, 5.0, 90);
await hold('KeyW', 1500);
s = await pos(); console.log('push into hall wall:', fmt(s));
check(s.p[0] > -1.3, 'hall wall blocks');

// 3. stairs up: bottom of up stairs is z=-0.4, x 0.2..1.5. Approach from z=-1.2 at x=0.85 facing +z (yaw 180)
await tp(0.85, 0, -1.2, 180);
await hold('KeyW', 4200);
s = await pos(); console.log('climb up stairs:', fmt(s));
check(s.p[1] > 3.0, 'reached upper floor via stairs');
await page.screenshot({ path: 'screenshots/walk_upstairs_top.png' });

// 4. into bedroom 1: door at x=-1.5, z 0.6..1.8. From landing
await tp(-0.8, 3.2, 1.2, 90);
await page.evaluate(() => window.__horror.interact('bedroom1_door'));
await page.waitForTimeout(700);
await hold('KeyW', 1500);
s = await pos(); console.log('into bedroom1:', fmt(s));
check(s.room === 'bedroom1', 'entered bedroom 1');

// 5. attic stairs: bottom at z=-4.9, x -1.5..-0.2, ascends toward z=-0.2. Approach from z=-5.5 facing +z
await tp(-0.85, 3.2, -5.6, 180);
await hold('KeyW', 4200);
s = await pos(); console.log('climb attic stairs:', fmt(s));
check(s.p[1] > 6.0, 'reached attic via stairs');
await page.screenshot({ path: 'screenshots/walk_attic_top.png' });

// 6. back down attic stairs: from top z=-0.2 going toward -z
await hold('KeyS', 4500);
s = await pos(); console.log('descend attic stairs:', fmt(s));

// 7. down to ground: top of up stairs at z=4.8, descend toward -z
await tp(0.85, 3.2, 5.3, 0);
await hold('KeyW', 4500);
s = await pos(); console.log('descend to ground:', fmt(s));
check(s.p[1] < 0.3, 'descended to ground floor');

// 8. cellar stairs: top at z=-0.8, x -7.75..-6.15, descends toward -z. approach from z=-0.2
await tp(-6.95, 0, -0.5, 0);
await hold('KeyW', 8000);
s = await pos(); console.log('descend cellar:', fmt(s));
check(s.p[1] < -2.8, 'reached basement via stairs');
await page.screenshot({ path: 'screenshots/walk_basement_bottom.png' });
// climb back
await hold('KeyS', 4500);
s = await pos(); console.log('climb out of cellar:', fmt(s));
check(s.p[1] > -0.2, 'climbed back to ground from basement');

// 9. side of cellar hole blocked
await tp(-6.0, 0, -3.0, 90);
await hold('KeyW', 1200);
s = await pos(); console.log('side of cellar hole:', fmt(s));
check(s.p[1] > -0.2, 'cellar stair side rail prevents falling in');

// 10. back door locked without key: from kitchen
await tp(-4.75, 0, -4.5, 0);
await hold('KeyW', 1500);
s = await pos(); console.log('closed back door:', fmt(s));
check(s.p[2] > -6.0, 'closed back door blocks exit');

// 11. fence
await tp(0, 0, 14, 180);
await hold('KeyW', 2000);
s = await pos(); console.log('fence:', fmt(s));
check(s.p[2] < 15.9, 'fence blocks');

// 12. strafe and turning
await tp(0, 0, 11.5, 0);
await hold('KeyD', 800);
s = await pos(); console.log('strafe right:', fmt(s));
check(s.p[0] > 0.8, 'strafe works');
console.log('errors', errors);
await browser.close();
