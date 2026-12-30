import { launch } from './launch.js';
const b = await launch(); const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto('http://localhost:8765/house/index.html'); await p.waitForTimeout(1500); await p.click('#deskBtn');
console.log(await p.evaluate(() => {
  const h = window.__horror;
  const fr = h.world.interactables.find(i => i.id === 'fridge');
  const herbs = h.world.interactables.find(i => i.id === 'jar_herbs');
  const wp = new h.scene.position.constructor();
  fr.objects[0].getWorldPosition(wp);
  const out = [];
  h.scene.traverse(o => { if (o.isMesh && o.geometry.parameters && o.geometry.parameters.width === 0.75 && o.geometry.parameters.height === 1.9) out.push(o.position.toArray()); });
  return JSON.stringify({ door: wp.toArray(), herbs: herbs.group.position.toArray(), solids: out, group: fr.group.position.toArray(), rot: fr.group.rotation.y });
}));
await b.close();
