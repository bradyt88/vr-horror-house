import { launch, watch } from './launch.js';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; watch(page, errors);
await page.goto('http://127.0.0.1:8765/house/index.html');
await page.waitForTimeout(1500);
await page.click('#deskBtn');
await page.waitForTimeout(500);
const st = async () => page.evaluate(() => window.__horror.state());
const act = async (id) => { const r = await page.evaluate((id) => window.__horror.interact(id), id); return r; };
const log = async (label) => { const s = await st(); console.log(label.padEnd(28), JSON.stringify({ state: s.state, phase: s.phase, tasks: s.tasks, clue: s.clue, lockerOpen: s.lockerOpen, hasKey: s.hasKey, backLocked: s.backDoorLocked, held: s.held, room: s.room })); };
const check = (cond, msg) => console.log((cond ? 'PASS ' : 'FAIL ') + msg);

await log('start');
check(await act('flashlight') === 'flashlight', 'pick up flashlight');
// key locked before clue
check(await act('locker') === 'locker_sealed', 'locker sealed before clue');
await act('toolbox');
check(!(await st()).hasKey, 'no key before clue');

// bedroom task: wrong order first
await act('doll_bed');
check((await st()).dollProgress === 0, 'wrong doll resets');
for (const d of ['doll_window', 'doll_bed', 'doll_chair', 'doll_shelf']) await act(d);
await log('bedroom done');
check((await st()).tasks.includes('bedroom'), 'bedroom task complete');

// kitchen: open fridge and cupboard, wrong order test
await act('fridge'); await act('cupboard');
await act('jar_salt'); await act('pot');
await act('jar_herbs'); const wrong = await act('pot');
check(wrong === 'pot_wrong', 'wrong jar order rejected');
for (const j of ['jar_salt', 'jar_pepper', 'jar_herbs']) { await act(j); await act('pot'); }
await log('kitchen done');
check((await st()).tasks.includes('kitchen'), 'kitchen task complete');
check(!(await st()).clue, 'no clue before all three');

// attic
for (let i = 0; i < 4; i++) await act('dial0');
for (let i = 0; i < 3; i++) await act('dial1');
check(await act('trunk') === 'trunk_locked', 'wrong code rejected');
for (let i = 0; i < 8; i++) await act('dial2');
check(await act('trunk') === 'trunk_open', 'correct code opens trunk');
await page.waitForTimeout(300);
await log('attic done');
const s1 = await st();
check(s1.clue && s1.phase === 'hunt', 'riddle given, hunt started');
const riddlesVisible = await page.evaluate(() => window.__horror.world.riddles.every((r) => r.mesh.visible));
check(riddlesVisible, 'riddle panels visible');

// key after clue
check(await act('locker') === 'locker_opened', 'locker opens after clue');
check(await act('key') === 'key_taken', 'key can be taken');
check((await st()).hasKey, 'has key');
await page.screenshot({ path: 'screenshots/loop_after_key.png' });

// back door
const res = await act('back_door');
check(res === 'unlocked', 'back door unlocks with key');
await page.evaluate(() => window.__horror.teleport(-4.75, 0, -7.5, 180));
await page.waitForTimeout(500);
await log('outside back');
check((await st()).state === 'won', 'win after exiting back door');
await page.screenshot({ path: 'screenshots/loop_win.png' });
await act('back_door'); // trigger restart? interact in won state restarts
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
await log('after restart');
console.log('errors', errors);
await browser.close();
