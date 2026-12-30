import { launch } from './launch.js';
const b = await launch(); const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto('http://localhost:8765/house/index.html'); await p.waitForTimeout(1500); await p.click('#deskBtn');
await p.evaluate(() => { const h = window.__horror; h.teleport(-6.95, 0, -0.45, 0); h.look(0, -40); });
await p.waitForTimeout(500);
console.log(await p.evaluate(() => { const h = window.__horror; const c = h.camera; const d = new h.scene.position.constructor(); c.getWorldDirection(d); return JSON.stringify({ state: h.state(), cam: c.getWorldPosition(new h.scene.position.constructor()).toArray(), dir: d.toArray(), rigRot: h.rig.rotation.y, camRot: [c.rotation.x, c.rotation.y] }); }));
await p.screenshot({ path: 'screenshots/camprobe.png' });
await b.close();
