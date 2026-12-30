import { launch } from './launch.js';
const b = await launch(); const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto('http://localhost:8765/house/index.html'); await p.waitForTimeout(1500); await p.click('#deskBtn');
await p.evaluate(() => { const h = window.__horror; h.teleport(-2.4, 0, -0.1, 0); h.look(0, -8); });
await p.waitForTimeout(400);
console.log(await p.evaluate(() => {
  const h = window.__horror;
  const fr = h.world.interactables.find(i => i.id === 'fridge');
  const o = fr.objects[0];
  o.geometry.computeBoundingBox();
  const wp = new h.scene.position.constructor(); o.getWorldPosition(wp);
  return JSON.stringify({ target: h.target(), doorWorld: wp.toArray(), bb: [o.geometry.boundingBox.min.toArray(), o.geometry.boundingBox.max.toArray()], visible: o.visible, parent: o.parent.visible });
}));
await p.evaluate(() => { const h = window.__horror; h.teleport(-2.4, 0, 0.6, 180); h.look(0, -8); });
await p.waitForTimeout(400);
console.log('from z 0.6 facing +z?', await p.evaluate(() => window.__horror.target()));
await b.close();
