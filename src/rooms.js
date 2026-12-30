// Room / level definitions and the house builder.
//
// The level is data: ROOMS lists every area (used for "which room am I in",
// teleport targets and screenshots). To add a room, add an entry here and
// build its geometry in buildHouse() (or a separate builder that pushes into
// the same arrays). See README.md.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './textures.js';

export const FLOOR = { basement: -3.0, ground: 0, upper: 3.2, attic: 6.2 };

// Area volumes. Checked in order; first match wins, so small areas (stairs)
// come before large ones.
export const ROOMS = [
  { id: 'stairs_basement', name: 'Cellar Stairs', box: [-7.75, -6.15, -5.4, -0.8], y: [-3.2, 1.2], spawn: [-6.95, -1.6, -2.2, 180] },
  { id: 'stairs_up', name: 'Stairs', box: [0.2, 1.5, -0.4, 4.8], y: [-0.2, 4.4], spawn: [0.85, 1.6, 2.2, 0] },
  { id: 'stairs_attic', name: 'Attic Stairs', box: [-1.5, -0.2, -4.9, -0.2], y: [3.0, 7.4], spawn: [-0.85, 4.7, -2.5, 180] },
  { id: 'front_garden', name: 'Front Garden', box: [-12, 12, 6, 16], y: [-1, 3], spawn: [0, 0, 11.5, 0] },
  { id: 'back_garden', name: 'Back Garden', box: [-12, 12, -16, -6], y: [-1, 3], spawn: [-4.75, 0, -8.5, 180] },
  { id: 'living', name: 'Living Room', box: [-8, -1.5, 0, 6], y: [-0.5, 3.0], spawn: [-4.8, 0, 3.0, 90] },
  { id: 'dining', name: 'Dining Room', box: [1.5, 8, 0, 6], y: [-0.5, 3.0], spawn: [4.8, 0, 3.0, -90] },
  { id: 'kitchen', name: 'Kitchen', box: [-8, -1.5, -6, 0], y: [-0.5, 3.0], spawn: [-3.6, 0, -2.6, 60] },
  { id: 'bathroom', name: 'Bathroom', box: [1.5, 8, -6, 0], y: [-0.5, 3.0], spawn: [4.5, 0, -2.5, -90] },
  { id: 'hall', name: 'Hallway', box: [-1.5, 1.5, -6, 6], y: [-0.5, 3.0], spawn: [0, 0, 4.8, 0] },
  { id: 'bedroom1', name: 'Bedroom', box: [-8, -1.5, -6, 6], y: [3.0, 6.0], spawn: [-4.8, 3.2, 0.5, 90] },
  { id: 'bedroom2', name: 'Second Bedroom', box: [1.5, 8, -6, 6], y: [3.0, 6.0], spawn: [4.8, 3.2, 0.5, -90] },
  { id: 'landing', name: 'Upstairs Landing', box: [-1.5, 1.5, -6, 6], y: [3.0, 6.0], spawn: [-0.6, 3.2, 5.0, 180] },
  { id: 'attic', name: 'Attic', box: [-8, 8, -6, 6], y: [6.0, 9.5], spawn: [-0.85, 6.2, 1.0, 180] },
  { id: 'basement', name: 'Basement', box: [-8, 8, -6, 6], y: [-4, -0.5], spawn: [-5.5, -3, -3.5, 0] },
];

export function roomAt(x, y, z) {
  for (const r of ROOMS) {
    const b = r.box;
    if (x >= b[0] && x <= b[1] && z >= b[2] && z <= b[3] && y >= r.y[0] && y <= r.y[1]) return r;
  }
  return null;
}

// ---------------------------------------------------------------- geometry batching
class Batch {
  constructor() { this.groups = new Map(); }
  add(mat, geo) {
    if (!this.groups.has(mat)) this.groups.set(mat, []);
    this.groups.get(mat).push(geo);
  }
  /** axis-aligned box, centred at (x,y,z) */
  box(mat, x, y, z, w, h, d, ry = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    this.add(mat, g);
  }
  build(parent, opts = {}) {
    const meshes = [];
    for (const [mat, geos] of this.groups) {
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      const m = new THREE.Mesh(merged, mat);
      m.matrixAutoUpdate = false;
      parent.add(m);
      meshes.push(m);
    }
    this.groups.clear();
    return meshes;
  }
}

export function buildHouse(scene) {
  const root = new THREE.Group();
  scene.add(root);

  // ---------------- materials ----------------
  const rep = (t, x, y) => { const c = t.clone(); c.repeat.set(x, y); c.needsUpdate = true; return c; };
  const woodTex = TX.woodFloor();
  const wallTexA = TX.wallpaper('#3d3a31', '#2e2c25', 11);
  const wallTexB = TX.wallpaper('#3a3438', '#2b262a', 17);
  const M = {
    floor: new THREE.MeshLambertMaterial({ map: rep(woodTex, 6, 6) }),
    floorUp: new THREE.MeshLambertMaterial({ map: rep(TX.woodFloor('#3e2c20', '#22150c', 8), 6, 6) }),
    wall: new THREE.MeshLambertMaterial({ map: rep(wallTexA, 3, 1.5) }),
    wall2: new THREE.MeshLambertMaterial({ map: rep(wallTexB, 3, 1.5) }),
    ceiling: new THREE.MeshLambertMaterial({ color: '#3a3632' }),
    exterior: new THREE.MeshLambertMaterial({ map: rep(TX.brick(), 6, 3) }),
    roof: new THREE.MeshLambertMaterial({ color: '#15151a' }),
    grass: new THREE.MeshLambertMaterial({ map: rep(TX.grass(), 14, 14) }),
    stone: new THREE.MeshLambertMaterial({ map: rep(TX.stone(), 2, 2) }),
    tile: new THREE.MeshLambertMaterial({ map: rep(TX.tiles(), 3, 3) }),
    wood: new THREE.MeshLambertMaterial({ map: rep(TX.woodFloor('#5a3b24', '#2e1c0e', 5), 1, 1), color: '#b8a090' }),
    darkWood: new THREE.MeshLambertMaterial({ color: '#2c1d14' }),
    fabric: new THREE.MeshLambertMaterial({ color: '#3b3a44' }),
    fabric2: new THREE.MeshLambertMaterial({ color: '#4a2f2c' }),
    sheet: new THREE.MeshLambertMaterial({ color: '#8a8478' }),
    metal: new THREE.MeshLambertMaterial({ color: '#4c5054' }),
    rust: new THREE.MeshLambertMaterial({ color: '#4a3326' }),
    white: new THREE.MeshLambertMaterial({ color: '#a8a49a' }),
    black: new THREE.MeshLambertMaterial({ color: '#0b0b0d' }),
    glass: new THREE.MeshLambertMaterial({ color: '#1a2438', emissive: '#0c1426' }),
    fence: new THREE.MeshLambertMaterial({ color: '#2a221c' }),
    porcelain: new THREE.MeshLambertMaterial({ color: '#b9bcb8' }),
    brass: new THREE.MeshLambertMaterial({ color: '#8a7035' }),
    doll: new THREE.MeshLambertMaterial({ color: '#c9b49a' }),
    atticWood: new THREE.MeshLambertMaterial({ map: rep(TX.woodFloor('#3a2a1c', '#1d130a', 12), 4, 4) }),
  };
  // corrupted variants used by mind-trick shifts
  const corruptMat = new THREE.MeshLambertMaterial({ map: rep(TX.wallpaper('#3a0c0c', '#220404', 23), 3, 1.5), emissive: '#1a0000' });

  const B = new Batch();            // normal static geometry
  const BO = new Batch();           // outdoor static geometry, lit by the moon only
  const C = new Batch();            // corrupted overlay geometry (hidden until a shift)
  const colliders = [];             // {minX,maxX,minZ,maxZ,minY,maxY, door?, tag?}
  const surfaces = [];              // walkable surfaces
  const doors = [];
  const interactables = [];
  const blood = [];                 // decals shown after the riddle
  const panels = [];

  const collide = (minX, maxX, minZ, maxZ, minY, maxY, extra = {}) => colliders.push({ minX, maxX, minZ, maxZ, minY, maxY, ...extra });
  const flat = (minX, maxX, minZ, maxZ, y) => surfaces.push({ minX, maxX, minZ, maxZ, y });
  const ramp = (minX, maxX, minZ, maxZ, axis, a0, h0, a1, h1) => surfaces.push({ minX, maxX, minZ, maxZ, ramp: { axis, a0, h0, a1, h1 } });

  const T = 0.16; // wall thickness

  /**
   * Wall along an axis. axis 'x': wall runs along X at z=fixed. axis 'z': runs along Z at x=fixed.
   * openings: [{a0, a1, top}] gaps (doorways), top = opening height (default 2.15)
   */
  function wall(axis, fixed, from, to, y0, height, openings, mat, exterior = false) {
    const cuts = [...openings].sort((p, q) => p.a0 - q.a0);
    let cursor = from;
    const seg = (a, b, ya, yb, isExterior) => {
      if (b - a < 0.01 || yb - ya < 0.01) return;
      const len = b - a, mid = (a + b) / 2, yc = (ya + yb) / 2;
      if (axis === 'x') {
        B.box(mat, mid, yc, fixed, len, yb - ya, T);
        if (isExterior) BO.box(M.exterior, mid, yc, fixed + (fixed > 0 ? T : -T), len, yb - ya, T);
        collide(a, b, fixed - T, fixed + T, ya, yb);
      } else {
        B.box(mat, fixed, yc, mid, T, yb - ya, len);
        if (isExterior) BO.box(M.exterior, fixed + (fixed > 0 ? T : -T), yc, mid, T, yb - ya, len);
        collide(fixed - T, fixed + T, a, b, ya, yb);
      }
    };
    for (const o of cuts) {
      seg(cursor, o.a0, y0, y0 + height, exterior);
      const top = o.top ?? 2.15;
      if (o.sill) {
        seg(o.a0, o.a1, y0, y0 + o.sill, exterior); // window sill
        // Closed window glass blocks movement and physical head peeking
        if (axis === 'x') collide(o.a0, o.a1, fixed - T, fixed + T, y0 + o.sill, y0 + top);
        else collide(fixed - T, fixed + T, o.a0, o.a1, y0 + o.sill, y0 + top);
      }
      seg(o.a0, o.a1, y0 + top, y0 + height, exterior); // lintel
      o._wall = { axis, fixed, y0 };
      cursor = o.a1;
    }
    seg(cursor, to, y0, y0 + height, exterior);
  }

  // ---------------------------------------------------------------- doors
  const doorMat = new THREE.MeshLambertMaterial({ map: TX.woodFloor('#4a2f1c', '#241408', 2), color: '#c0a890' });
  const frontDoorMat = new THREE.MeshLambertMaterial({ color: '#2a1a22' });
  function door(id, axis, fixed, a0, a1, y0, opts = {}) {
    const w = a1 - a0, h = opts.h ?? 2.12;
    const pivot = new THREE.Group();
    const hingeAtA0 = !opts.hingeAtEnd;
    const hinge = hingeAtA0 ? a0 : a1;
    if (axis === 'x') pivot.position.set(hinge, y0, fixed);
    else pivot.position.set(fixed, y0, hinge);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(axis === 'x' ? w : 0.07, h, axis === 'x' ? 0.07 : w), opts.mat || doorMat);
    const dir = hingeAtA0 ? 1 : -1;
    if (axis === 'x') mesh.position.set(dir * w / 2, h / 2, 0);
    else mesh.position.set(0, h / 2, dir * w / 2);
    pivot.add(mesh);
    // handle
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), M.brass);
    if (axis === 'x') knob.position.set(dir * (w - 0.12), h / 2, 0.07);
    else knob.position.set(0.07, h / 2, dir * (w - 0.12));
    pivot.add(knob);
    root.add(pivot);
    const d = {
      id, axis, fixed, a0, a1, y0, w, h, pivot, mesh, dir, kind: 'door',
      open: !!opts.open, angle: 0, target: 0, locked: !!opts.locked,
      swing: opts.swing ?? 1, label: opts.label || 'Door',
    };
    d.target = d.open ? 1 : 0; d.angle = d.target;
    pivot.rotation.y = -d.swing * dir * d.angle * Math.PI * 0.52 * (axis === 'x' ? 1 : -1);
    const col = { door: d };
    if (axis === 'x') collide(a0, a1, fixed - 0.08, fixed + 0.08, y0, y0 + h, col);
    else collide(fixed - 0.08, fixed + 0.08, a0, a1, y0, y0 + h, col);
    doors.push(d);
    interactables.push({ id, kind: 'door', door: d, objects: [mesh, knob], pos: axis === 'x' ? new THREE.Vector3((a0 + a1) / 2, y0 + 1.1, fixed) : new THREE.Vector3(fixed, y0 + 1.1, (a0 + a1) / 2) });
    return d;
  }

  // ---------------------------------------------------------------- floors
  const G = FLOOR.ground, U = FLOOR.upper, A = FLOOR.attic, S = FLOOR.basement;
  // ground floor slab with hole for cellar stairs (x -7.75..-6.15, z -5.4..-0.8)
  const slab = (mat, y, x0, x1, z0, z1, holes = [], thick = 0.2) => {
    // split rectangle around holes (holes assumed not touching; simple slicing along z then x)
    let rects = [[x0, x1, z0, z1]];
    for (const [hx0, hx1, hz0, hz1] of holes) {
      const next = [];
      for (const [rx0, rx1, rz0, rz1] of rects) {
        if (hx1 <= rx0 || hx0 >= rx1 || hz1 <= rz0 || hz0 >= rz1) { next.push([rx0, rx1, rz0, rz1]); continue; }
        if (hz0 > rz0) next.push([rx0, rx1, rz0, hz0]);
        if (hz1 < rz1) next.push([rx0, rx1, hz1, rz1]);
        const mz0 = Math.max(rz0, hz0), mz1 = Math.min(rz1, hz1);
        if (hx0 > rx0) next.push([rx0, hx0, mz0, mz1]);
        if (hx1 < rx1) next.push([hx1, rx1, mz0, mz1]);
      }
      rects = next;
    }
    for (const [rx0, rx1, rz0, rz1] of rects) B.box(mat, (rx0 + rx1) / 2, y - thick / 2, (rz0 + rz1) / 2, rx1 - rx0, thick, rz1 - rz0);
  };

  const cellarHole = [-7.75, -6.15, -5.4, -0.8];
  const upHole = [0.2, 1.5, -0.4, 4.8];
  const atticHole = [-1.5, -0.2, -4.9, -0.2];

  slab(M.floor, G, -8, 8, -6, 6, [cellarHole]);
  slab(M.floorUp, U, -8, 8, -6, 6, [upHole, atticHole]);
  slab(M.atticWood, A, -8, 8, -6, 6, [atticHole]);
  slab(M.stone, S, -8, 8, -6, 6);
  // ceilings, cut around the stair holes so the player does not walk through a solid plane
  slab(M.ceiling, U - 0.21, -8, 8, -6, 6, [upHole, atticHole], 0.02);
  slab(M.ceiling, A - 0.21, -8, 8, -6, 6, [atticHole], 0.02);
  // attic ceiling / roof underside
  B.box(M.atticWood, 0, A + 2.7, 0, 16.4, 0.1, 12.4);

  // walkable surfaces
  flat(-12, 12, 6, 16, 0);     // front garden
  flat(-12, 12, -16, -6, 0);   // back garden
  flat(-8.1, -6, 6, 6.3, 0);   // thresholds (front)
  flat(-8, 8, -6.3, -6, 0);
  flat(-8, 8, 6, 6.3, 0);
  // ground floor, excluding the cellar hole and the footprint of the stairs to the upper floor
  // (otherwise the floor under the stairs is closer than the ramp and the player never climbs)
  flat(-8, cellarHole[0], -6, 6, G);
  flat(cellarHole[1], upHole[0], -6, 6, G);
  flat(upHole[1], 8, -6, 6, G);
  flat(cellarHole[0], cellarHole[1], cellarHole[3], 6, G);
  flat(cellarHole[0], cellarHole[1], -6, cellarHole[2], G);
  flat(upHole[0], upHole[1], upHole[3], 6, G);
  flat(upHole[0], upHole[1], -6, upHole[2], G);
  // upper floor excluding holes
  flat(-8, atticHole[0], -6, 6, U);
  flat(atticHole[1], upHole[0], -6, 6, U);
  flat(upHole[1], 8, -6, 6, U);
  flat(atticHole[0], atticHole[1], atticHole[3], 6, U);
  flat(atticHole[0], atticHole[1], -6, atticHole[2], U);
  flat(upHole[0], upHole[1], upHole[3], 6, U);
  flat(upHole[0], upHole[1], -6, upHole[2], U);
  // attic excluding hole
  flat(-8, atticHole[0], -6, 6, A);
  flat(atticHole[1], 8, -6, 6, A);
  flat(atticHole[0], atticHole[1], atticHole[3], 6, A);
  flat(atticHole[0], atticHole[1], -6, atticHole[2], A);
  // basement
  flat(-8, 8, -6, 6, S);

  // ---------------------------------------------------------------- stairs
  function stairs(id, x0, x1, zStart, zEnd, yStart, yEnd, steps, mat) {
    const dz = (zEnd - zStart) / steps, dy = (yEnd - yStart) / steps;
    for (let i = 0; i < steps; i++) {
      const top = yStart + dy * (i + 1);
      const zc = zStart + dz * (i + 0.5);
      const bottom = Math.min(yStart, yEnd) - 0.3;
      B.box(mat, (x0 + x1) / 2, (top + bottom) / 2, zc, x1 - x0, top - bottom, Math.abs(dz) + 0.01);
    }
    ramp(x0, x1, Math.min(zStart, zEnd), Math.max(zStart, zEnd), 'z', zStart, yStart, zEnd, yEnd);
  }
  // up stairs: from z=-0.4 (ground) to z=4.8 (upper), x 0.2..1.5
  stairs('up', 0.2, 1.5, -0.4, 4.8, G, U, 16, M.darkWood);
  // attic stairs: from z=-4.9 (upper) to z=-0.2 (attic), x -1.5..-0.2
  stairs('attic', -1.5, -0.2, -4.9, -0.2, U, A, 15, M.darkWood);
  // cellar stairs: top at z=-0.8 (ground), bottom at z=-5.4 (basement)
  stairs('cellar', -7.75, -6.15, -0.8, -5.4, G, S, 15, M.stone);

  // stair rails / side guards (invisible collision + visible rail)
  const rail = (x0, x1, z0, z1, y0, y1, visible = true) => {
    if (visible) B.box(M.darkWood, (x0 + x1) / 2, y1 - 0.05, (z0 + z1) / 2, x1 - x0, 0.08, z1 - z0);
    collide(x0, x1, z0, z1, y0, y1);
  };
  // up stairs: open side at x=0.2, guard from ground to above upper floor
  rail(0.12, 0.2, -0.4, 4.8, -0.1, U + 0.95);
  for (let z = -0.2; z < 4.8; z += 0.6) B.box(M.darkWood, 0.16, U * ((z + 0.4) / 5.2) + 0.5, z, 0.06, 1.0, 0.06);
  // attic stairs: open side x=-0.2
  rail(-0.2, -0.12, -4.9, -0.2, U - 0.1, A + 0.95);
  // cellar stairs: open side x=-6.15 and bottom end
  rail(-6.15, -6.07, -5.4, -0.8, S - 0.1, G + 0.95);
  rail(-7.75, -6.07, -5.5, -5.4, S - 0.1, G + 0.95, false);

  // ---------------------------------------------------------------- exterior shell & walls
  // Ground floor
  wall('x', 6, -8, 8, G, 3.0, [{ a0: -0.6, a1: 0.6 }, { a0: -5.2, a1: -3.8, sill: 0.85, top: 2.45 }], M.wall, true); // living room window opening          // front wall
  wall('x', -6, -8, 8, G, 3.0, [{ a0: -5.35, a1: -4.15 }], M.wall, true);      // back wall (back door)
  wall('z', -8, -6, 6, G, 3.0, [], M.wall, true);
  wall('z', 8, -6, 6, G, 3.0, [], M.wall, true);
  wall('z', -1.5, -6, 6, G, 3.0, [{ a0: -3.6, a1: -2.4 }, { a0: 2.4, a1: 3.6 }], M.wall); // hall | living/kitchen
  wall('z', 1.5, -6, 6, G, 3.0, [{ a0: -3.6, a1: -2.4 }, { a0: 2.4, a1: 3.6 }], M.wall);  // hall | dining/bath
  wall('x', 0, -8, -1.5, G, 3.0, [], M.wall2);  // living | kitchen
  wall('x', 0, 1.5, 8, G, 3.0, [], M.wall2);    // dining | bathroom

  // Upper floor
  wall('x', 6, -8, 8, U, 2.8, [], M.wall2, true);
  wall('x', -6, -8, 8, U, 2.8, [], M.wall2, true);
  wall('z', -8, -6, 6, U, 2.8, [], M.wall2, true);
  wall('z', 8, -6, 6, U, 2.8, [], M.wall2, true);
  wall('z', -1.5, -6, 6, U, 2.8, [{ a0: 0.6, a1: 1.8 }], M.wall);
  wall('z', 1.5, -6, 6, U, 2.8, [{ a0: 0.6, a1: 1.8 }], M.wall);

  // Attic (low walls)
  wall('x', 6, -8, 8, A, 2.6, [], M.atticWood, true);
  wall('x', -6, -8, 8, A, 2.6, [], M.atticWood, true);
  wall('z', -8, -6, 6, A, 2.6, [], M.atticWood, true);
  wall('z', 8, -6, 6, A, 2.6, [], M.atticWood, true);

  // Basement
  wall('x', 6, -8, 8, S, 2.8, [], M.stone);
  wall('x', -6, -8, 8, S, 2.8, [], M.stone);
  wall('z', -8, -6, 6, S, 2.8, [], M.stone);
  wall('z', 8, -6, 6, S, 2.8, [], M.stone);

  // ---------------------------------------------------------------- doors
  door('front_door', 'x', 6, -0.6, 0.6, G, { mat: frontDoorMat, label: 'Front door', swing: -1 });
  door('back_door', 'x', -6, -5.35, -4.15, G, { mat: frontDoorMat, label: 'Back door', locked: true, swing: -1 });
  door('living_door', 'z', -1.5, 2.4, 3.6, G, { open: true });
  door('dining_door', 'z', 1.5, 2.4, 3.6, G, { open: true });
  door('kitchen_door', 'z', -1.5, -3.6, -2.4, G);
  door('bathroom_door', 'z', 1.5, -3.6, -2.4, G);
  door('bedroom1_door', 'z', -1.5, 0.6, 1.8, U);
  door('bedroom2_door', 'z', 1.5, 0.6, 1.8, U);

  // ---------------------------------------------------------------- windows (visual)
  const win = (axis, fixed, a, y, w = 1.3, h = 1.5, out = 1) => {
    const frame = M.darkWood;
    if (axis === 'x') {
      B.box(M.glass, a, y, fixed + out * 0.09, w, h, 0.02);
      B.box(frame, a, y + h / 2, fixed + out * 0.1, w + 0.14, 0.08, 0.06);
      B.box(frame, a, y - h / 2, fixed + out * 0.1, w + 0.14, 0.08, 0.06);
      B.box(frame, a, y, fixed + out * 0.1, 0.05, h, 0.07);
      B.box(frame, a, y, fixed + out * 0.1, w, 0.05, 0.07);
    } else {
      B.box(M.glass, fixed + out * 0.09, y, a, 0.02, h, w);
      B.box(frame, fixed + out * 0.1, y + h / 2, a, 0.06, 0.08, w + 0.14);
      B.box(frame, fixed + out * 0.1, y - h / 2, a, 0.06, 0.08, w + 0.14);
      B.box(frame, fixed + out * 0.1, y, a, 0.07, h, 0.05);
      B.box(frame, fixed + out * 0.1, y, a, 0.07, 0.05, w);
    }
  };
  // inside faces
  win('x', 6, 4.5, 1.7, 1.4, 1.6, -1); // living window is a real opening
  win('x', -6, 4.5, 1.7, 1.4, 1.6, 1); win('x', -6, -1.5, 1.7, 1.2, 1.4, 1);
  win('z', -8, 3, 1.7, 1.4, 1.6, 1); win('z', 8, 3, 1.7, 1.4, 1.6, -1);
  win('z', -8, -3, 1.7, 1.4, 1.6, 1); win('z', 8, -3.5, 1.8, 0.9, 0.9, -1);
  win('x', 6, -4.5, U + 1.6, 1.4, 1.5, -1); win('x', 6, 4.5, U + 1.6, 1.4, 1.5, -1);
  win('x', -6, -4.5, U + 1.6, 1.4, 1.5, 1); win('x', -6, 4.5, U + 1.6, 1.4, 1.5, 1);
  win('z', -8, 0, U + 1.6, 1.4, 1.5, 1); win('z', 8, 0, U + 1.6, 1.4, 1.5, -1);
  win('z', -8, 0, A + 1.3, 1.0, 1.0, 1);
  // outside faces of windows
  win('x', 6 + T, 4.5, 1.7, 1.4, 1.6, 1);
  win('x', 6 + T, -4.5, U + 1.6, 1.4, 1.5, 1); win('x', 6 + T, 4.5, U + 1.6, 1.4, 1.5, 1);

  // ---------------------------------------------------------------- gardens
  {
    const gx0 = -12.2, gx1 = 12.2, gz0 = -16.2, gz1 = 16.2;
    const [hx0, hx1, hz0, hz1] = cellarHole;
    const parts = [
      [gx0, gx1, gz0, hz0],
      [gx0, gx1, hz1, gz1],
      [gx0, hx0, hz0, hz1],
      [hx1, gx1, hz0, hz1],
    ];
    for (const [x0, x1, z0, z1] of parts) BO.box(M.grass, (x0 + x1) / 2, -0.06, (z0 + z1) / 2, x1 - x0, 0.1, z1 - z0);
  }
  // path to front door and back door
  BO.box(M.stone, 0, 0.005, 8.6, 1.4, 0.02, 5.2);
  BO.box(M.stone, -4.75, 0.005, -8.2, 1.4, 0.02, 4.4);
  // fence
  const fenceRun = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.round(len / 0.35);
    for (let i = 0; i <= n; i++) {
      const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n;
      BO.box(M.fence, x, 0.6, z, 0.08, 1.2, 0.08);
    }
    const horiz = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    BO.box(M.fence, (x0 + x1) / 2, 0.95, (z0 + z1) / 2, horiz ? len : 0.04, 0.06, horiz ? 0.04 : len);
    BO.box(M.fence, (x0 + x1) / 2, 0.45, (z0 + z1) / 2, horiz ? len : 0.04, 0.06, horiz ? 0.04 : len);
    collide(Math.min(x0, x1) - 0.06, Math.max(x0, x1) + 0.06, Math.min(z0, z1) - 0.06, Math.max(z0, z1) + 0.06, -0.1, 1.3);
  };
  fenceRun(-12, 16, 12, 16); fenceRun(-12, -16, 12, -16);
  fenceRun(-12, -16, -12, 16); fenceRun(12, -16, 12, 16);
  // side strips beside the house
  // dead trees
  const tree = (x, z, s = 1) => {
    BO.box(M.darkWood, x, 2 * s, z, 0.35 * s, 4 * s, 0.35 * s);
    BO.box(M.darkWood, x + 0.6 * s, 3.4 * s, z, 1.2 * s, 0.15 * s, 0.15 * s, 0.4);
    BO.box(M.darkWood, x - 0.5 * s, 3.0 * s, z + 0.3 * s, 1.1 * s, 0.12 * s, 0.12 * s, -0.6);
    BO.box(M.darkWood, x + 0.2 * s, 4.1 * s, z - 0.2 * s, 0.12 * s, 1.2 * s, 0.12 * s);
    collide(x - 0.25 * s, x + 0.25 * s, z - 0.25 * s, z + 0.25 * s, 0, 4);
  };
  tree(-8, 12, 1.1); tree(8.5, 13, 0.9); tree(-8.5, -12, 1.2); tree(7, -11, 1);
  // gate in back fence (locked, decorative)
  BO.box(M.metal, 0, 0.7, -15.95, 1.6, 1.4, 0.05);

  // moon
  const moon = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshBasicMaterial({ map: TX.moonGlow(), transparent: true, depthWrite: false, fog: false }));
  moon.position.set(-18, 26, -40); moon.lookAt(0, 2, 0);
  root.add(moon);
  scene.background = new THREE.Color('#05070c');
  scene.fog = new THREE.FogExp2('#06080d', 0.035);

  // roof (visual, outside)
  // simple pitched roof from two slabs
  const roofA = new THREE.BoxGeometry(17.2, 0.15, 7.6);
  roofA.rotateX(0.42); roofA.translate(0, A + 4.1, 3.3);
  BO.add(M.roof, roofA);
  const roofB = new THREE.BoxGeometry(17.2, 0.15, 7.6);
  roofB.rotateX(-0.42); roofB.translate(0, A + 4.1, -3.3);
  BO.add(M.roof, roofB);

  // ---------------------------------------------------------------- furniture helpers
  const solid = (x, y, z, w, h, d, mat, ry = 0) => {
    B.box(mat, x, y + h / 2, z, w, h, d, ry);
    const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry));
    const ew = (w * c + d * s) / 2, ed = (w * s + d * c) / 2;
    collide(x - ew, x + ew, z - ed, z + ed, y, y + h);
  };
  const decor = (x, y, z, w, h, d, mat, ry = 0) => B.box(mat, x, y + h / 2, z, w, h, d, ry);

  // text panel helper: returns mesh with panel api
  function panel(text, opts, x, y, z, ry, w, h) {
    const p = TX.textPanel(text, opts);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: p.texture }));
    m.position.set(x, y, z); m.rotation.y = ry;
    root.add(m);
    p.mesh = m;
    panels.push(p);
    return p;
  }

  // ======================= LIVING ROOM =======================
  // Living room placeholders are replaced by CC0 models in src/livingRoom.js.
  // Keep the collision volumes so movement stays the same.
  collide(-7.85, -6.95, 1.8, 4.2, G, G + 0.9);             // sofa
  collide(-6.1, -5.1, 2.7, 3.3, G, G + 0.45);              // coffee table
  collide(-5.3, -3.7, 5.25, 5.75, G, G + 0.9);             // sideboard
  collide(-7.05, -6.55, 0.3, 0.7, G, G + 2.2);             // grandfather clock
  collide(-5.7, -3.9, 0.05, 0.7, G, G + 1.25);             // fireplace

  // FLASHLIGHT on the sideboard (detailed anodized metal/rubber torch)
  const flashlight = new THREE.Group();
  const flMetal = new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: 0.46, metalness: 0.72 });
  const flGripMat = new THREE.MeshStandardMaterial({ color: 0x131417, roughness: 0.90, metalness: 0.06 });
  const flRingMat = new THREE.MeshStandardMaterial({ color: 0x3b3f47, roughness: 0.40, metalness: 0.76 });
  const flReflMat = new THREE.MeshStandardMaterial({ color: 0x8a909a, roughness: 0.22, metalness: 0.85, side: THREE.BackSide });
  const flLensMat = new THREE.MeshStandardMaterial({ color: 0xffe8be, emissive: 0x3a2c14, emissiveIntensity: 0.45, roughness: 0.18, metalness: 0.05, transparent: true, opacity: 0.62 });
  const flBody = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.19, 14), flMetal);
  flBody.rotation.x = Math.PI / 2;
  const flGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.0225, 0.0225, 0.105, 14), flGripMat);
  flGrip.rotation.x = Math.PI / 2; flGrip.position.z = 0.015;
  const flTail = new THREE.Mesh(new THREE.CylinderGeometry(0.0225, 0.020, 0.028, 14), flRingMat);
  flTail.rotation.x = Math.PI / 2; flTail.position.z = 0.102;
  // rotation.x = +PI/2 maps +Y to +Z (back/handle) and -Y to -Z (front/beam)
  const flCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.030, 0.028, 14), flMetal);
  flCollar.rotation.x = Math.PI / 2; flCollar.position.z = -0.108;
  const flHead = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.036, 0.050, 16), flMetal);
  flHead.rotation.x = Math.PI / 2; flHead.position.z = -0.145;
  const flBezel = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.0032, 8, 16), flRingMat);
  flBezel.position.z = -0.170;
  const flReflector = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.031, 0.024, 14, 1, true), flReflMat);
  flReflector.rotation.x = Math.PI / 2; flReflector.position.z = -0.156;
  const flBulb = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe6b8 }));
  flBulb.position.z = -0.146;
  const flSwitch = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.007, 0.022), flGripMat);
  flSwitch.position.set(0, 0.023, -0.058);
  const flLens = new THREE.Mesh(new THREE.CircleGeometry(0.033, 16), flLensMat);
  flLens.position.z = -0.169; flLens.rotation.y = Math.PI;
  flashlight.add(flBody, flGrip, flTail, flCollar, flHead, flBezel, flReflector, flBulb, flSwitch, flLens);
  flashlight.position.set(-4.5, G + 0.98, 5.42);
  flashlight.rotation.y = 0.6;
  root.add(flashlight);
  // glow marker so it can be found in the dark
  const flGlow = new THREE.PointLight(0xffe0a0, 0.65, 2.2, 2);
  flGlow.position.set(-4.5, G + 1.18, 5.32);
  root.add(flGlow);
  interactables.push({ id: 'flashlight', kind: 'flashlight', objects: [flBody, flGrip, flHead, flLens], group: flashlight, pos: flashlight.position.clone() });

  panel('The lights are dead. There is a torch on the sideboard by the window in the living room.\n\nThe house wants three things finished:\n  - something in a bedroom upstairs\n  - something in the kitchen\n  - something in the attic\n\nRead the notes you find.',
    { title: 'WELCOME HOME', fontSize: 30 }, -1.41, 1.6, 5.0, Math.PI / 2, 0.85, 0.7);

  // journal board in hall
  const journal = panel('', { title: 'THE HOUSE WANTS', fontSize: 32, style: 'dark' }, 1.41, 1.6, 5.0, -Math.PI / 2, 0.85, 0.7);

  // ======================= DINING ROOM =======================
  solid(4.8, G, 3.0, 2.4, 0.76, 1.2, M.wood);
  for (const [cx, cz] of [[4.0, 2.1], [5.6, 2.1], [4.0, 3.9], [5.6, 3.9]]) solid(cx, G, cz, 0.45, 0.95, 0.45, M.darkWood);
  solid(7.6, G, 4.8, 0.5, 2.0, 1.4, M.darkWood); // cabinet
  decor(4.8, G + 0.76, 3.0, 0.12, 0.3, 0.12, M.brass); // candlestick
  B.box(M.white, 4.8, G + 1.12, 3.0, 0.04, 0.4, 0.04);

  // ======================= KITCHEN =======================
  // counters along back wall, leaving back door clear (x -5.35..-4.15)
  solid(-7.0, G, -5.6, 1.9, 0.9, 0.65, M.wood);
  decor(-7.0, G + 0.9, -5.6, 1.95, 0.05, 0.7, M.stone);
  solid(-2.9, G, -5.6, 2.4, 0.9, 0.65, M.wood);
  decor(-2.9, G + 0.9, -5.6, 2.45, 0.05, 0.7, M.stone);
  // stove
  solid(-3.0, G, -5.55, 0.8, 0.92, 0.7, M.white);
  for (const [bx, bz] of [[-3.2, -5.7], [-2.8, -5.7], [-3.2, -5.4], [-2.8, -5.4]]) B.box(M.black, bx, G + 0.93, bz, 0.22, 0.02, 0.22);
  // POT on the stove
  const pot = new THREE.Group();
  const potBody = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.2, 14), M.metal);
  potBody.position.y = 0.1;
  pot.add(potBody);
  pot.position.set(-3.0, G + 0.94, -5.55);
  root.add(pot);
  interactables.push({ id: 'pot', kind: 'pot', objects: [potBody], pos: new THREE.Vector3(-3.0, G + 1.05, -5.55) });

  // fridge (holds herbs): hollow shell so the jar inside is visible and reachable once the door is open
  const fridgeShell = (x, y, z, w, h, d) => { B.box(M.porcelain, x, y, z, w, h, d); };
  // body spans x -2.775..-2.025, z -1.575..-0.825, y 0..1.9. Opening faces +z.
  fridgeShell(-2.4, G + 0.95, -1.545, 0.75, 1.9, 0.06);          // back
  fridgeShell(-2.745, G + 0.95, -1.2, 0.06, 1.9, 0.75);          // left
  fridgeShell(-2.055, G + 0.95, -1.2, 0.06, 1.9, 0.75);          // right
  fridgeShell(-2.4, G + 1.87, -1.2, 0.75, 0.06, 0.75);           // top
  fridgeShell(-2.4, G + 0.04, -1.2, 0.75, 0.08, 0.75);           // bottom
  fridgeShell(-2.4, G + 0.92, -1.22, 0.62, 0.025, 0.58);         // shelf
  collide(-2.775, -2.025, -1.575, -0.825, G, G + 1.9);
  const fridgeDoor = new THREE.Group();
  fridgeDoor.position.set(-2.77, G, -0.80); // hinged on the -x side, door faces +z
  const fd = new THREE.Mesh(new THREE.BoxGeometry(0.74, 1.8, 0.06), M.porcelain);
  fd.position.set(0.37, 0.95, 0);
  fridgeDoor.add(fd);
  root.add(fridgeDoor);
  interactables.push({ id: 'fridge', kind: 'container', objects: [fd], pos: new THREE.Vector3(-2.4, G + 1.0, -0.8), group: fridgeDoor, open: false });
  // wall cupboard on the back wall, hollow, door hinged on its left edge
  // carcass x -2.45..-1.55, y 1.45..2.25, z -5.925..-5.575, open toward +z
  B.box(M.wood, -2.0, G + 1.85, -5.905, 0.9, 0.8, 0.04);     // back
  B.box(M.wood, -2.43, G + 1.85, -5.75, 0.04, 0.8, 0.35);    // left
  B.box(M.wood, -1.57, G + 1.85, -5.75, 0.04, 0.8, 0.35);    // right
  B.box(M.wood, -2.0, G + 2.23, -5.75, 0.9, 0.04, 0.35);     // top
  B.box(M.wood, -2.0, G + 1.47, -5.75, 0.9, 0.04, 0.35);     // bottom
  const cupboard = new THREE.Group();
  cupboard.position.set(-2.43, G + 1.85, -5.55); // left hinge, front face
  const cupDoor = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.76, 0.04), M.darkWood);
  cupDoor.position.set(0.43, 0, 0);
  cupboard.add(cupDoor);
  root.add(cupboard);
  interactables.push({ id: 'cupboard', kind: 'container', objects: [cupDoor], pos: new THREE.Vector3(-2.0, G + 1.85, -5.55), group: cupboard, open: false });

  // jars
  function jar(id, color, x, y, z, labelText) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.16, 10), new THREE.MeshLambertMaterial({ color }));
    body.position.y = 0.08;
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 10), M.brass);
    lid.position.y = 0.17;
    g.add(body, lid);
    const lab = TX.textPanel(labelText, { fontSize: 90, align: 'center', w: 128, h: 64 });
    const lm = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.05), new THREE.MeshBasicMaterial({ map: lab.texture }));
    lm.position.set(0, 0.08, 0.071);
    g.add(lm);
    g.position.set(x, y, z);
    root.add(g);
    interactables.push({ id, kind: 'jar', objects: [body, lid], group: g, pos: g.position.clone(), home: g.position.clone(), label: labelText });
    return g;
  }
  jar('jar_salt', '#e8e4d8', -6.6, G + 0.95, -5.55, 'SALT');
  jar('jar_pepper', '#1c1a1a', -2.0, G + 1.49, -5.74, 'PEPPER');
  jar('jar_herbs', '#3d5a2a', -2.4, G + 0.935, -1.18, 'HERBS');
  jar('jar_sugar', '#d8c8e0', -7.4, G + 0.95, -5.55, 'SUGAR');

  panel('Grandmother would not start the broth until the white salt, pale as bone, had gone in.\n\nThe black pepper followed, once the salt had sunk.\nThe herbs came last, and only from the cold place.\n\nThere is a pale jar on the counter that does not belong in the pot.',
    { title: 'RECIPE', fontSize: 30 }, -7.91, 1.65, -3.2, Math.PI / 2, 0.9, 0.75);

  // ======================= BATHROOM =======================
  slab(M.tile, G + 0.01, 1.6, 7.9, -5.9, -0.1, [], 0.01);
  solid(6.9, G, -4.6, 1.8, 0.6, 0.85, M.porcelain); // tub
  solid(2.2, G, -5.4, 0.6, 0.85, 0.45, M.porcelain); // sink
  B.box(M.glass, 2.2, G + 1.5, -5.9, 0.5, 0.7, 0.02);
  solid(7.4, G, -1.0, 0.5, 0.45, 0.6, M.porcelain); // toilet
  // bathroom mirror text? no

  // ======================= BEDROOM 1 (task) =======================
  solid(-6.6, U, -4.6, 2.0, 0.5, 2.4, M.darkWood);      // bed
  decor(-6.6, U + 0.5, -4.6, 1.9, 0.18, 2.3, M.sheet);
  decor(-6.6, U + 0.5, -5.5, 1.9, 0.7, 0.1, M.darkWood); // headboard
  decor(-6.6, U + 0.7, -5.3, 1.4, 0.12, 0.4, M.white);   // pillow
  solid(-2.1, U, -5.4, 0.9, 0.8, 0.5, M.wood);           // dresser
  solid(-7.4, U, 4.8, 0.6, 0.45, 0.6, M.fabric2);        // chair
  decor(-7.4, U + 0.45, 5.05, 0.6, 0.6, 0.08, M.fabric2);
  // shelf on east wall? on wall x=-1.5, z=-3
  decor(-1.75, U + 1.3, -3.0, 0.35, 0.05, 1.2, M.wood);

  function doll(id, x, y, z, dress) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.22, 8), new THREE.MeshLambertMaterial({ color: dress }));
    body.position.y = 0.11;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), M.doll);
    head.position.y = 0.28;
    const eyeM = new THREE.MeshBasicMaterial({ color: '#050505' });
    const e1 = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 4), eyeM); e1.position.set(-0.025, 0.29, 0.058);
    const e2 = e1.clone(); e2.position.x = 0.025;
    g.add(body, head, e1, e2);
    g.position.set(x, y, z);
    root.add(g);
    interactables.push({ id, kind: 'doll', objects: [body, head], group: g, pos: new THREE.Vector3(x, y + 0.2, z) });
    return g;
  }
  doll('doll_window', -7.6, U + 0.0, 0.0, '#6a2a2a');           // watching the window (west wall window at z=0)
  // windowsill ledge
  decor(-7.85, U + 0.75, 0.0, 0.25, 0.05, 1.6, M.darkWood);
  const dw = interactables.find((i) => i.id === 'doll_window');
  dw.group.position.y = U + 0.8; dw.pos.y = U + 1.0;
  doll('doll_bed', -6.0, U, -3.35, '#2a3a6a');                  // by the bed (foot of bed)
  doll('doll_chair', -7.4, U + 0.45, 4.8, '#6a5a2a');           // sitting in the chair
  doll('doll_shelf', -1.75, U + 1.35, -3.0, '#2a5a3a');         // on the shelf

  // music box on dresser
  const musicBox = new THREE.Group();
  const mbBody = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.2), M.darkWood);
  mbBody.position.y = 0.07;
  const mbLid = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.03, 0.2), M.wood);
  mbLid.position.set(0, 0.15, 0);
  musicBox.add(mbBody, mbLid);
  musicBox.position.set(-2.1, U + 0.8, -5.4);
  root.add(musicBox);
  interactables.push({ id: 'music_box', kind: 'music_box', objects: [mbBody, mbLid], pos: new THREE.Vector3(-2.1, U + 0.9, -5.4) });

  panel('At dusk the doll on the sill kept watch while the others slept.\n\nWhen the lamp went out, the one at the foot of the bed was tucked in next.\nOnly then did she lift the one from the chair,\nand last of all the one left waiting on the shelf.\n\nWind them so, and the music box will open.',
    { title: 'A CHILD\'S NOTE', fontSize: 30 }, -7.91, U + 1.65, -2.6, Math.PI / 2, 0.95, 0.8);

  // ======================= BEDROOM 2 =======================
  solid(6.4, U, 4.4, 1.6, 0.5, 2.2, M.darkWood);
  decor(6.4, U + 0.5, 4.4, 1.5, 0.18, 2.1, M.fabric2);
  solid(2.2, U, -5.3, 1.4, 2.1, 0.6, M.darkWood); // wardrobe
  solid(7.4, U, -4.8, 0.6, 0.6, 0.6, M.wood);
  // rocking horse / toy
  decor(4.0, U, 0.0, 0.3, 0.5, 0.8, M.wood);

  // ======================= ATTIC (task) =======================
  solid(-6.5, A, -4.8, 1.2, 0.8, 0.8, M.wood);  // crates
  decor(-6.5, A + 0.8, -4.8, 0.8, 0.6, 0.6, M.wood);
  solid(6.5, A, 4.5, 1.5, 1.0, 0.8, M.darkWood);
  // sheet-covered furniture
  solid(5.5, A, -4.5, 1.2, 1.3, 0.9, M.sheet);
  solid(-5.5, A, 4.6, 1.6, 0.9, 0.8, M.sheet);

  // trunk with 3 dials
  const trunk = new THREE.Group();
  const trBody = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.6, 0.6), M.darkWood);
  trBody.position.y = 0.3;
  const trLid = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 0.62), M.wood);
  trLid.position.set(0, 0.66, 0);
  trunk.add(trBody, trLid);
  trunk.position.set(3.5, A, -5.55);
  root.add(trunk);
  collide(2.95, 4.05, -5.85, -5.25, A, A + 0.7);
  const dialPanels = [];
  const dialMeshes = [];
  for (let i = 0; i < 3; i++) {
    const dp = TX.textPanel('0', { fontSize: 150, align: 'center', w: 128, h: 160, style: 'dark' });
    const dm = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.18), new THREE.MeshBasicMaterial({ map: dp.texture }));
    dm.position.set(3.5 - 0.2 + i * 0.2, A + 0.36, -5.24);
    root.add(dm);
    dialPanels.push(dp); dialMeshes.push(dm);
    interactables.push({ id: 'dial' + i, kind: 'dial', index: i, objects: [dm], pos: dm.position.clone() });
  }
  interactables.push({ id: 'trunk', kind: 'trunk', objects: [trBody, trLid], pos: new THREE.Vector3(3.5, A + 0.5, -5.3), lid: trLid });

  // clues
  // height chart on a beam (west side)
  panel('ELSIE\n\nage four,\nwhen the fever came', { title: 'HEIGHT CHART', fontSize: 40, align: 'center' }, -7.9, A + 1.4, 2.0, Math.PI / 2, 0.6, 0.9);
  // calendar
  panel('M A R C H\n\nthe month the\ncradle was emptied', { fontSize: 40, align: 'center', style: 'blood' }, 7.9, A + 1.5, -1.0, -Math.PI / 2, 0.7, 0.7);
  // pocket watch on a crate
  const watchPanel = panel('VIII', { fontSize: 110, align: 'center' }, -6.5, A + 1.41, -4.8, 0, 0.3, 0.3);
  watchPanel.mesh.rotation.x = -Math.PI / 2;
  panel('The trunk remembers three things, in this order:\n\nthe age carved on the beam,\nthe month the calendar would not forget,\nthe hour the watch refused to leave.\n\nTouch a dial to turn it.\nTouch the trunk to try the lock.',
    { title: 'A LETTER', fontSize: 30 }, 0.0, A + 1.55, -5.9, 0, 1.0, 0.8);

  // ======================= BASEMENT =======================
  slab(M.stone, S + 0.005, -7.9, 7.9, -5.9, 5.9, [], 0.005);
  // bench with toolbox
  solid(4.5, S, -5.4, 2.2, 0.85, 0.7, M.wood);
  const toolbox = new THREE.Group();
  const tbBody = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.25, 0.3), M.rust);
  tbBody.position.y = 0.125;
  const tbLid = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.04, 0.3), M.rust);
  tbLid.position.y = 0.27;
  toolbox.add(tbBody, tbLid);
  toolbox.position.set(4.2, S + 0.85, -5.4);
  root.add(toolbox);
  interactables.push({ id: 'toolbox', kind: 'toolbox', objects: [tbBody, tbLid], pos: new THREE.Vector3(4.2, S + 1.0, -5.4), lid: tbLid });

  // tall locker
  const locker = new THREE.Group();
  const lkBody = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.9, 0.55), M.metal);
  lkBody.position.set(0, 0.95, -0.05);
  const lkDoor = new THREE.Group();
  lkDoor.position.set(-0.4, 0, 0.23);
  const lkd = new THREE.Mesh(new THREE.BoxGeometry(0.78, 1.86, 0.04), new THREE.MeshLambertMaterial({ color: '#565c60' }));
  lkd.position.set(0.39, 0.95, 0);
  lkDoor.add(lkd);
  locker.add(lkBody, lkDoor);
  locker.position.set(-1.0, S, -5.6);
  root.add(locker);
  collide(-1.4, -0.6, -5.9, -5.3, S, S + 1.9);
  interactables.push({ id: 'locker', kind: 'locker', objects: [lkBody, lkd], pos: new THREE.Vector3(-1.0, S + 1.1, -5.3), door: lkDoor });
  // key inside locker
  const key = new THREE.Group();
  const kRing = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.01, 6, 12), M.brass);
  const kShaft = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.12, 0.01), M.brass);
  kShaft.position.y = -0.08;
  const kBit = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.02, 0.01), M.brass);
  kBit.position.set(0.02, -0.12, 0);
  key.add(kRing, kShaft, kBit);
  key.position.set(-1.0, S + 1.0, -5.55);
  key.visible = false;
  root.add(key);
  interactables.push({ id: 'key', kind: 'key', objects: [kRing, kShaft], group: key, pos: key.position.clone() });
  // shelves, boiler
  solid(7.3, S, 2.0, 0.6, 1.8, 2.4, M.darkWood);
  solid(-7.2, S, 4.5, 1.0, 1.6, 1.0, M.rust);
  solid(3.0, S, 4.8, 1.2, 0.8, 0.8, M.wood);

  // ---------------------------------------------------------------- riddle panels (hidden until clue)
  const riddleText = 'Where the house keeps what it would rather forget,\ngo down, past the stair that swallows the light.\n\nAmong the workman\'s leavings, cold iron waits\nbehind a door that stands, not one that lies.\n\nCarry what you find to the door that faces the night,\nbefore the house decides you belong to it.';
  const riddles = [];
  const riddleSpots = [
    [0.0, 1.6, -5.88, 0],                 // hall, back wall
    [-6.7, 1.65, -5.88, 0],               // kitchen, back wall left of the back door
    [-6.8, U + 1.6, 5.88, Math.PI],       // bedroom1, clear of the window
    [2.7, U + 1.6, 5.88, Math.PI],        // bedroom2, clear of the window
    [2.4, A + 1.55, 5.88, Math.PI],       // attic front wall
    [-6.8, 1.6, 5.88, Math.PI],           // living room, clear of the window
  ];
  for (const [x, y, z, ry] of riddleSpots) {
    const p = panel(riddleText, { title: 'IT HAS LEFT YOU A MESSAGE', titleSize: 34, fontSize: 30, style: 'blood', align: 'center', w: 1024, h: 800 }, x, y, z, ry, 1.15, 0.9);
    p.mesh.visible = false;
    riddles.push(p);
  }

  // ---------------------------------------------------------------- blood decals (after riddle)
  const splatTex = [TX.bloodSplat(1), TX.bloodSplat(2, true), TX.bloodSplat(3), TX.bloodSplat(4, true)];
  function decal(x, y, z, ry, size, tex = 0, rx = 0) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: splatTex[tex % splatTex.length], transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0);
    m.visible = false;
    m.renderOrder = 2;
    m.userData.noOcclude = true;
    root.add(m);
    blood.push(m);
    return m;
  }
  // walls
  decal(-4.8, 1.5, 0.09, 0, 1.6, 1);                 // living, wall z=0
  decal(-1.41, 1.6, -1.0, Math.PI / 2, 1.4, 0);      // hall
  decal(1.41, 1.4, 4.6, -Math.PI / 2, 1.5, 3);
  decal(4.0, 1.6, 5.91, Math.PI, 1.8, 1);            // dining
  decal(-7.91, 1.5, 2.0, Math.PI / 2, 1.5, 2);       // living west
  decal(-3.0, 1.7, -5.9, 0, 1.4, 1);                 // kitchen
  decal(7.91, 1.5, -2.0, -Math.PI / 2, 1.6, 3);      // bathroom
  decal(-7.91, U + 1.5, 3.0, Math.PI / 2, 1.8, 1);   // bedroom1
  decal(-4.0, U + 1.6, -5.91, 0, 1.6, 0);            // bedroom1 back
  decal(7.91, U + 1.5, 2.5, -Math.PI / 2, 1.6, 3);   // bedroom2
  decal(1.41, U + 1.5, -3.0, -Math.PI / 2, 1.5, 1);  // landing
  decal(0, A + 1.4, -5.9, 0, 2.0, 1);                // attic
  decal(-7.9, A + 1.4, -2.0, Math.PI / 2, 1.6, 2);
  decal(3.0, S + 1.5, 5.9, Math.PI, 2.0, 1);         // basement
  decal(-7.9, S + 1.4, 0.0, Math.PI / 2, 1.8, 3);
  // floors
  decal(-4.5, 0.012, 3.5, 0, 1.6, 2, -Math.PI / 2);
  decal(0.0, 0.012, -2.0, 0, 1.4, 0, -Math.PI / 2);
  decal(-5.0, U + 0.012, 1.0, 0, 1.8, 0, -Math.PI / 2);
  decal(4.5, U + 0.012, -1.0, 0, 1.5, 2, -Math.PI / 2);
  decal(-3.0, A + 0.012, 0.0, 0, 2.0, 0, -Math.PI / 2);
  decal(1.0, S + 0.012, -2.0, 0, 2.2, 2, -Math.PI / 2);

  // flowing blood down the stairs, hidden until later warning stage.
  // Built as a strip that follows the step tops so it is never buried inside the steps.
  const flowTex = TX.bloodFlow();
  const stairFlow = (x0, x1, zStart, zEnd, yStart, yEnd, steps) => {
    const pos = [], uv = [], idx = [];
    const dz = (zEnd - zStart) / steps, dy = (yEnd - yStart) / steps;
    let v = 0, k = 0;
    const push = (x, y, z, vv) => { pos.push(x, y + 0.015, z); uv.push(x === x0 ? 0 : 1, vv); };
    for (let i = 0; i < steps; i++) {
      const top = yStart + dy * (i + 1);
      const za = zStart + dz * i, zb = zStart + dz * (i + 1);
      const len = Math.abs(dz);
      // tread
      push(x0, top, za, v); push(x1, top, za, v); v += len;
      push(x0, top, zb, v); push(x1, top, zb, v);
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); k += 4;
      // riser down to next tread (or floor)
      const nextTop = i < steps - 1 ? yStart + dy * (i + 2) : yEnd;
      push(x0, top, zb, v); push(x1, top, zb, v); v += Math.abs(top - nextTop);
      push(x0, nextTop, zb, v); push(x1, nextTop, zb, v);
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); k += 4;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const map = flowTex.clone(); map.needsUpdate = true;
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.88, depthWrite: false, side: THREE.DoubleSide }));
    m.visible = false;
    m.renderOrder = 2;
    m.userData.noOcclude = true;
    root.add(m);
    return m;
  };
  const flow = stairFlow(0.3, 1.45, 4.8, -0.4, U, G, 16);          // from upper landing down to hall
  const flow2 = stairFlow(-7.7, -6.2, -0.8, -5.4, G, S, 15);       // cellar stairs
  flow2.material.map.repeat.set(1, 1);

  // ---------------------------------------------------------------- corrupted overlay (mind-trick)
  // Build a second set of wall surfaces with the corrupted material, slightly offset inward.
  const overlay = (axis, fixed, from, to, y0, h, inward) => {
    if (to - from < 0.02 || h < 0.02) return;
    const g = new THREE.PlaneGeometry(to - from, h);
    // rotate first, then translate, otherwise the rotation swings the plane onto the opposite wall
    if (axis === 'x') {
      if (inward < 0) g.rotateY(Math.PI);
      g.translate((from + to) / 2, y0 + h / 2, fixed + inward);
    } else {
      g.rotateY(inward > 0 ? Math.PI / 2 : -Math.PI / 2);
      g.translate(fixed + inward, y0 + h / 2, (from + to) / 2);
    }
    C.add(corruptMat, g);
  };
  const overlayWall = (axis, fixed, from, to, y0, h, inward, gaps = []) => {
    const cuts = [...gaps].sort((a, b) => a.a0 - b.a0);
    let cursor = from;
    for (const gap of cuts) {
      overlay(axis, fixed, cursor, gap.a0, y0, h, inward);
      const top = gap.top ?? 2.15;
      if (h > top) overlay(axis, fixed, gap.a0, gap.a1, y0 + top, h - top, inward);
      cursor = gap.a1;
    }
    overlay(axis, fixed, cursor, to, y0, h, inward);
  };
  overlayWall('x', 6, -7.9, 7.9, G, 2.95, -0.1, [{ a0: -0.6, a1: 0.6 }]);
  overlayWall('x', -6, -7.9, 7.9, G, 2.95, 0.1, [{ a0: -5.35, a1: -4.15 }]);
  overlay('x', 6, -7.9, 7.9, U, 2.75, -0.1);
  overlay('x', -6, -7.9, 7.9, U, 2.75, 0.1);
  for (const y0 of [G, U]) {
    overlay('z', -8, -5.9, 5.9, y0, y0 === G ? 2.95 : 2.75, 0.1);
    overlay('z', 8, -5.9, 5.9, y0, y0 === G ? 2.95 : 2.75, -0.1);
  }
  overlay('x', 6, -7.9, 7.9, A, 2.5, -0.1);
  overlay('x', -6, -7.9, 7.9, A, 2.5, 0.1);
  overlay('z', -8, -5.9, 5.9, A, 2.5, 0.1);
  overlay('z', 8, -5.9, 5.9, A, 2.5, -0.1);
  overlay('x', 6, -7.9, 7.9, S, 2.7, -0.1);
  overlay('x', -6, -7.9, 7.9, S, 2.7, 0.1);
  overlay('z', -8, -5.9, 5.9, S, 2.7, 0.1);
  overlay('z', 8, -5.9, 5.9, S, 2.7, -0.1);
  const corrupted = new THREE.Group();
  C.build(corrupted);
  corrupted.visible = false;
  root.add(corrupted);
  // extra blood for corruption
  const corruptBlood = [];
  for (const [x, y, z, ry] of [[-6, 1.5, 5.88, Math.PI], [6, 1.5, 5.88, Math.PI], [-7.88, 1.2, -3, Math.PI / 2], [7.88, 1.8, 3, -Math.PI / 2], [-2, U + 1.5, 5.88, Math.PI], [3, U + 1.4, -5.88, 0], [0, A + 1.3, 5.88, Math.PI]]) {
    const m = decal(x, y, z, ry, 2.4, 1);
    blood.pop();
    corruptBlood.push(m);
  }

  const indoorMeshes = B.build(root);
  const outdoorMeshes = BO.build(root);
  // Outdoor batches are tagged so their materials can keep the moon and sky.
  // Do not use Three.js layers 1 or 2: in WebXR those are the left and right eyes.
  for (const m of outdoorMeshes) {
    m.userData.outdoor = true;
    m.material = m.material.clone();
    m.material.userData.outdoor = true;
  }
  for (const m of indoorMeshes) m.userData.outdoor = false;

  return {
    root, colliders, surfaces, doors, interactables, blood, flow, flow2, flowTex,
    corrupted, corruptBlood, riddles, journal, panels, flashlight, flGlow, key, materials: M,
    containers: { fridgeDoor, cupboard },
    dialPanels, musicLid: mbLid, trunkLid: trLid,
  };
}
