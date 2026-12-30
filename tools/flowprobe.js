import { launch } from './launch.js';
const b = await launch(); const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto('http://localhost:8765/house/index.html'); await p.waitForTimeout(1500); await p.click('#deskBtn');
const res = await p.evaluate(() => {
  const h = window.__horror; h.game.setBlood(2); const f = h.world.flow;
  f.geometry.computeBoundingBox();
  const bb = f.geometry.boundingBox;
  return { visible: f.visible, parentVisible: f.parent.visible, bb: [bb.min.toArray(), bb.max.toArray()], count: f.geometry.index.count, mat: f.material.opacity, side: f.material.side };
});
console.log(JSON.stringify(res));
await b.close();
