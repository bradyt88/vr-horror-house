import { launch } from './launch.js';
const b = await launch(); const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto('http://localhost:8765/house/index.html'); await p.waitForTimeout(1500); await p.click('#deskBtn');
const res = await p.evaluate(() => {
  const h = window.__horror; const m = h.movement;
  const x = -6.95, z = -2.35, y = -0.84;
  const cols = h.world.colliders.filter((c) => {
    const cx = Math.max(c.minX, Math.min(x, c.maxX)), cz = Math.max(c.minZ, Math.min(z, c.maxZ));
    return Math.hypot(x - cx, z - cz) < 0.3 && c.maxY > y + 0.35 && c.minY < y + 1.7;
  });
  const surf = h.world.surfaces.filter((s) => x >= s.minX - 0.02 && x <= s.maxX + 0.02 && z >= s.minZ - 0.02 && z <= s.maxZ + 0.02);
  return { cols, surf, blocked: m.blocked(x, z, y), floor: m.floorHeight(x, z, y) };
});
console.log(JSON.stringify(res, null, 1));
await b.close();
