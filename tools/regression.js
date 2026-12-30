// Regression checks for the stage 1 bug fixes. Serves from a subpath is not required;
// default URL is the local subpath server: http://127.0.0.1:8765/house/index.html
// Usage: node tools/regression.js
import { launch, watch } from './launch.js';

const URL = process.env.HOUSE_URL || 'http://127.0.0.1:8765/house/index.html';
const browser = await launch();
const errors = [];
const check = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
let failed = 0;
const expect = (c, m) => { check(c, m); if (!c) failed++; };

const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
watch(page, errors);
await page.goto(URL);
await page.waitForFunction(() => window.__horror && window.__horror.assetsReady(), null, { timeout: 25000 });
await page.click('#deskBtn');
await page.waitForFunction(() => window.__horror.state().state === 'playing', null, { timeout: 10000 });

const audio = await page.evaluate(async () => {
  const a = window.__horror.audio;
  const made = [];
  const orig = a.ctx.createPanner.bind(a.ctx);
  a.ctx.createPanner = () => { const p = orig(); made.push(p); return p; };
  a.play('footstep', { position: [1, 1.5, 2], surface: 'wood' });
  const spatialSteps = made.length;
  made.length = 0;
  a.play('steps_behind', { position: [-2, 1.6, 3], count: 1 });
  await new Promise((r) => setTimeout(r, 80));
  const spatialBehind = made.length;
  const loops = [];
  const cbs = a.ctx.createBufferSource.bind(a.ctx);
  a.ctx.createBufferSource = () => { const s = cbs(); loops.push(s); return s; };
  a.play('possession');
  return {
    spatialSteps,
    spatialBehind,
    drone: a.droneGains.map((g) => +g.gain.value.toFixed(3)),
    loopFlags: loops.map((s) => s.loop),
  };
});
expect(audio.spatialSteps > 0, 'footsteps with a position are spatialised');
expect(audio.spatialBehind > 0, 'steps_behind footsteps are spatialised');
expect(audio.drone[2] === 0, 'high dissonant drone layer is silent before the hunt');
expect(audio.loopFlags.some(Boolean), 'long scare noises loop instead of cutting off');

const flow = await page.evaluate(async () => {
  const h = window.__horror;
  h.game.setBlood(2);
  const a = h.world.flow.material.map.offset.y;
  const b = h.world.flow2.material.map.offset.y;
  const t0 = performance.now();
  while (performance.now() - t0 < 3000) {
    if (h.world.flow.material.map.offset.y - a < -0.01 && h.world.flow2.material.map.offset.y - b < -0.01) break;
    await new Promise((r) => requestAnimationFrame(r));
  }
  return { flow: h.world.flow.material.map.offset.y - a, flow2: h.world.flow2.material.map.offset.y - b };
});
expect(flow.flow < -0.01 && flow.flow2 < -0.01, 'both stair blood flows animate');

const shift = await page.evaluate(() => {
  const h = window.__horror;
  h.intensity.startShift(20);
  const pos = h.world.corrupted.children[0].geometry.attributes.position;
  let front = 0, basement = 0, doorCover = 0;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (z > 5.5) front++;
    if (y < -0.5) basement++;
    if (x > -5.3 && x < -4.2 && y > 0.2 && y < 2.0 && z < -5.7 && z > -6.1) doorCover++;
  }
  h.intensity.endShift();
  return { front, basement, doorCover };
});
expect(shift.front > 0, 'corrupted overlay covers the front walls');
expect(shift.basement > 0, 'corrupted overlay reaches the basement');
expect(shift.doorCover === 0, 'corrupted overlay leaves the back door opening clear');

const riddles = await page.evaluate(() => window.__horror.world.riddles.map((r) => r.overflow === false || (r.panel && r.panel.overflow === false)));
expect(riddles.length === 6 && riddles.every(Boolean), 'all six riddle panels fit their text');

async function waitFrames(p, n = 4) {
  await p.evaluate((n) => new Promise((resolve) => {
    let i = 0;
    const step = () => { if (++i >= n) resolve(); else requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }), n);
}
async function waitContainer(id) {
  await page.waitForFunction((id) => window.__horror.tasks.containers[id] === true, id, { timeout: 6000 });
  await waitFrames(page, 3);
}
async function aim(x, z, yaw, pitch) {
  await page.evaluate(([x, z, yaw, pitch]) => { const h = window.__horror; h.teleport(x, 0, z, yaw); h.look(yaw, pitch); }, [x, z, yaw, pitch]);
  await waitFrames(page, 4);
  return page.evaluate(() => window.__horror.target());
}
let t = await aim(-2.4, -0.15, 0, -30);
expect(t !== 'jar_herbs', 'closed fridge blocks the herbs jar');
await page.evaluate(() => window.__horror.interact('fridge'));
await waitContainer('fridge');
t = await aim(-2.4, -0.15, 0, -30);
expect(t === 'jar_herbs', 'opened fridge leaves the herbs jar reachable');
await page.evaluate(() => window.__horror.interact('cupboard'));
await waitContainer('cupboard');
t = await aim(-2.0, -4.6, 0, 0);
expect(t === 'jar_pepper', 'opened cupboard leaves the pepper jar reachable');
t = await aim(-0.6, -3.0, 90, 0);
expect(t === 'kitchen_door', 'a closed door leaf blocks interaction with what is behind it');

const restart = await page.evaluate(async () => {
  const h = window.__horror;
  h.interact('jar_pepper');
  h.tasks.complete('bedroom');
  const a = h.audio;
  let steps = 0;
  const orig = a.play.bind(a);
  a.play = (name, o) => { if (name === 'footstep') steps++; return orig(name, o); };
  a.play('steps_behind', { position: [0, 1, 0], count: 4 });
  for (let i = 0; i < 5; i++) h.restart();
  await new Promise((r) => setTimeout(r, 1900));
  a.play = orig;
  const jar = h.world.interactables.find((i) => i.id === 'jar_pepper');
  return {
    steps,
    held: h.state().held,
    tasks: h.state().tasks,
    jarRot: jar.group.rotation.x,
    music: h.world.musicLid.rotation.x,
    state: h.state().state,
    room: h.state().room,
  };
});
expect(restart.steps === 0, 'restart cancels pending scare footsteps');
expect(!restart.held && restart.tasks.length === 0, 'restart clears the held item and completed tasks');
expect(restart.music === 0 && restart.jarRot === 0, 'restart resets the music box lid and jar rotation');
expect(restart.state === 'playing' && restart.room === 'front_garden', 'repeated restarts return to the front garden');

const poss = await page.evaluate(async () => {
  const h = window.__horror;
  h.game.startPossession();
  let shows = 0, was = false;
  const hasFigure = !!h.goreHolder.getObjectByName('gauntFigure');
  const t0 = performance.now();
  while (performance.now() - t0 < 12000) {
    const vis = !!h.goreHolder.visible;
    if (vis && !was) shows++;
    was = vis;
    if (h.state().state === 'playing' && performance.now() - t0 > 500) break;
    await new Promise((r) => requestAnimationFrame(r));
  }
  return { shows, hasFigure, state: h.state().state, room: h.state().room };
});
expect(poss.hasFigure && poss.shows === 1, 'possession shows the 3D figure lunge exactly once');
expect(poss.state === 'playing' && poss.room === 'front_garden', 'possession restarts at the front garden');
await page.close();

// Emulated Quest flow
const xr = await browser.newPage({ viewport: { width: 1280, height: 720 } });
watch(xr, errors);
await xr.route('**/house/index.html', async (route) => {
  const res = await route.fetch();
  let body = await res.text();
  const tag = '<script type="module">import { XRDevice, metaQuest3 } from "/house/node_modules/iwer/build/iwer.module.js"; const d = new XRDevice(metaQuest3); d.installRuntime({ forceInstall: true }); window.__xrDevice = d;</script>\n';
  body = body.replace('<script type="module" src="./src/main.js"></script>', tag + '<script type="module" src="./src/main.js"></script>');
  await route.fulfill({ response: res, body, headers: { ...res.headers(), 'content-type': 'text/html' } });
});
await xr.goto(URL);
await xr.waitForFunction(() => window.__horror && window.__horror.assetsReady(), null, { timeout: 25000 });
await xr.click('#vrBtn');
await xr.waitForTimeout(1800);
const start = await xr.evaluate(() => ({ xr: window.__horror.state().xr, forward: window.__horror.game.headForward().toArray() }));
expect(start.xr && start.forward[2] < -0.5, 'VR start faces the house using the first XR pose');

await xr.evaluate(() => { window.__horror.teleport(-4.2, 0, 5.15, 180); });
await xr.waitForTimeout(400);
await xr.evaluate(() => { window.__xrDevice.position.z -= 0.9; });
await xr.waitForTimeout(700);
const fade = await xr.evaluate(() => {
  let opacity = 0;
  window.__horror.camera.traverse((o) => { if (o.renderOrder === 1100) opacity = o.material.opacity; });
  return { opacity, rig: window.__horror.rig.position.toArray() };
});
expect(fade.opacity > 0.8, 'leaning the head into a wall fades the view to black');
await xr.evaluate(() => { window.__xrDevice.position.z += 0.9; });
await xr.waitForTimeout(600);
const fadeBack = await xr.evaluate(() => {
  let opacity = 0;
  window.__horror.camera.traverse((o) => { if (o.renderOrder === 1100) opacity = o.material.opacity; });
  return opacity;
});
expect(fadeBack < 0.2, 'leaving the wall clears the fade');

await xr.evaluate(() => { const b = document.getElementById('leftHanded'); b.checked = true; b.dispatchEvent(new Event('change')); });
const stick = (hand, x, y) => xr.evaluate(([hand, x, y]) => { const c = window.__xrDevice.controllers[hand]; c.updateAxis('thumbstick', 'x-axis', x); c.updateAxis('thumbstick', 'y-axis', y); }, [hand, x, y]);
await xr.evaluate(() => window.__horror.teleport(0, 0, 11.5, 0));
await xr.waitForTimeout(300);
const p0 = (await xr.evaluate(() => window.__horror.state())).pos;
await stick('left', 0, -1); await xr.waitForTimeout(1200); await stick('left', 0, 0); await xr.waitForTimeout(200);
const p1 = (await xr.evaluate(() => window.__horror.state())).pos;
await stick('right', 0, -1); await xr.waitForTimeout(1200); await stick('right', 0, 0); await xr.waitForTimeout(200);
const p2 = (await xr.evaluate(() => window.__horror.state())).pos;
expect(Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) < 0.15 && Math.hypot(p2[0] - p1[0], p2[2] - p1[2]) > 0.4, 'left-handed mode moves with the right stick');
await xr.evaluate(() => { const b = document.getElementById('leftHanded'); b.checked = false; b.dispatchEvent(new Event('change')); });

const audioResume = await xr.evaluate(async () => {
  const a = window.__horror.audio;
  await a.ctx.suspend();
  window.__xrDevice.updateVisibilityState('hidden');
  await new Promise((r) => setTimeout(r, 250));
  window.__xrDevice.updateVisibilityState('visible');
  await new Promise((r) => setTimeout(r, 600));
  return a.ctx.state;
});
expect(audioResume === 'running', 'audio resumes when the headset becomes visible again');

const button = async (hand) => {
  await xr.evaluate((hand) => window.__xrDevice.controllers[hand].updateButtonValue('trigger', 1), hand);
  await xr.waitForTimeout(220);
  await xr.evaluate((hand) => window.__xrDevice.controllers[hand].updateButtonValue('trigger', 0), hand);
  await xr.waitForTimeout(350);
};
const heldSide = () => xr.evaluate(() => {
  const h = window.__horror;
  const id = h.state().held;
  if (!id) return { held: null };
  const it = h.world.interactables.find((i) => i.id === id);
  const grips = [];
  h.rig.traverse((o) => { if (o.userData && o.userData.holder) grips.push({ x: o.getWorldPosition(o.position.clone()).x, holds: o.children.includes(it.group) }); });
  grips.sort((a, b) => a.x - b.x);
  const holder = grips.find((g) => g.holds);
  return { held: id, side: holder ? (holder === grips[0] ? 'left' : 'right') : 'none' };
});
await xr.evaluate(() => { window.__horror.interact('cupboard'); window.__horror.teleport(-1.78, 0, -4.6, 0); });
await xr.waitForTimeout(450);
await button('left');
const leftHeld = await heldSide();
expect(leftHeld.held === 'jar_pepper' && leftHeld.side === 'left', 'left trigger holds a jar in the left hand');
await xr.evaluate(() => { window.__horror.restart(); window.__horror.interact('cupboard'); window.__horror.teleport(-2.28, 0, -4.6, 0); });
await xr.waitForTimeout(450);
await button('right');
const rightHeld = await heldSide();
expect(rightHeld.held === 'jar_pepper' && rightHeld.side === 'right', 'right trigger holds a jar in the right hand');

await xr.evaluate(async () => { const s = window.__horror.renderer.xr.getSession(); if (s) await s.end(); });
await xr.waitForTimeout(700);
const exited = await xr.evaluate(() => ({ overlay: getComputedStyle(document.getElementById('overlay')).display, xr: window.__horror.state().xr }));
expect(exited.overlay !== 'none' && !exited.xr, 'exiting VR restores the start overlay');
await xr.click('#deskBtn');
await xr.waitForTimeout(400);
const desk = await xr.evaluate(() => ({ overlay: getComputedStyle(document.getElementById('overlay')).display, state: window.__horror.state().state, xr: window.__horror.state().xr }));
expect(desk.overlay === 'none' && desk.state === 'playing' && !desk.xr, 'desktop play works after leaving VR without a reload');
await xr.evaluate(() => { document.getElementById('overlay').style.display = 'flex'; });
await xr.click('#vrBtn');
await xr.waitForTimeout(1400);
const re = await xr.evaluate(() => ({ xr: window.__horror.state().xr, forward: window.__horror.game.headForward().toArray() }));
expect(re.xr && re.forward[2] < -0.5, 'VR can be re-entered and still faces the house');


// Lighting must not use WebXR eye layers (1 = left, 2 = right).
const layerAudit = await xr.evaluate(() => {
  const bad = [];
  window.__horror.scene.traverse((o) => {
    if ((o.isMesh || o.isLight || o.isLine || o.isPoints) && (o.layers.mask & 0b110)) {
      bad.push((o.isLight ? 'light:' : 'mesh:') + o.type + ':' + o.layers.mask);
    }
  });
  return bad;
});
expect(layerAudit.length === 0, 'no mesh or light uses WebXR eye layers 1 or 2' + (layerAudit.length ? ' (' + layerAudit.join(', ') + ')' : ''));

await xr.evaluate(() => { const h = window.__horror; h.interact('flashlight'); h.teleport(-4.2, 0, 4.5, 40); });
await xr.waitForTimeout(400);
const eyes = await xr.evaluate(async () => {
  const THREE = await import('/house/vendor/three.module.js');
  const h = window.__horror;
  const eyeCams = h.renderer.xr.getCamera().cameras;
  const copies = eyeCams.map((eye) => {
    const cam = new THREE.PerspectiveCamera();
    cam.projectionMatrix.copy(eye.projectionMatrix);
    cam.projectionMatrixInverse.copy(eye.projectionMatrixInverse);
    cam.matrixWorld.copy(eye.matrixWorld);
    cam.matrixWorldInverse.copy(eye.matrixWorld).invert();
    cam.matrixAutoUpdate = false;
    cam.layers.mask = eye.layers.mask;
    return cam;
  });
  h.renderer.xr.enabled = false;
  const w = 320, ht = 180;
  const bufs = [];
  for (const cam of copies) {
    const rt = new THREE.WebGLRenderTarget(w, ht);
    h.renderer.setRenderTarget(rt);
    h.renderer.render(h.scene, cam);
    const buf = new Uint8Array(w * ht * 4);
    h.renderer.readRenderTargetPixels(rt, 0, 0, w, ht, buf);
    bufs.push(buf);
    rt.dispose();
  }
  h.renderer.setRenderTarget(null);
  h.renderer.xr.enabled = true;
  const lit = [0, 0];
  let changed = 0;
  for (let i = 0; i < bufs[0].length; i += 4) {
    const l = bufs[0][i] + bufs[0][i + 1] + bufs[0][i + 2];
    const r = bufs[1][i] + bufs[1][i + 1] + bufs[1][i + 2];
    if (l > 18) lit[0]++;
    if (r > 18) lit[1]++;
    if (Math.abs(l - r) > 80) changed++;
  }
  return { masks: copies.map((c) => c.layers.mask), lit, changed, px: w * ht };
});
console.log('eyes_living', JSON.stringify(eyes));
expect(eyes.masks[0] === 3 && eyes.masks[1] === 5, 'emulated XR eyes use the left and right eye layer masks');
expect(eyes.lit[0] > 1500 && eyes.lit[1] > 1500, 'both XR eyes render the living room');
expect(Math.abs(eyes.lit[0] - eyes.lit[1]) / Math.max(eyes.lit[0], eyes.lit[1]) < 0.08, 'living room: left and right eyes show a similar amount of the scene');
expect(eyes.changed / eyes.px < 0.03, 'living room: left and right eye renders do not drop objects from one eye');

// Also verify both XR eyes in the hall
await xr.evaluate(() => { window.__horror.teleport(0, 0, 2.5, 180); });
await xr.waitForTimeout(500);
const hallEyes = await xr.evaluate(async () => {
  const THREE = await import('/house/vendor/three.module.js');
  const h = window.__horror;
  const xrCam = h.renderer.xr.getCamera();
  const copies = xrCam.cameras.map((eye) => {
    const cam = new THREE.PerspectiveCamera();
    cam.projectionMatrix.copy(eye.projectionMatrix);
    cam.projectionMatrixInverse.copy(eye.projectionMatrixInverse);
    cam.matrixWorld.copy(eye.matrixWorld);
    cam.matrixWorldInverse.copy(eye.matrixWorld).invert();
    cam.matrixAutoUpdate = false;
    cam.layers.mask = eye.layers.mask;
    return cam;
  });
  h.renderer.xr.enabled = false;
  const w = 320, ht = 180;
  const bufs = [];
  for (const cam of copies) {
    const rt = new THREE.WebGLRenderTarget(w, ht);
    h.renderer.setRenderTarget(rt);
    h.renderer.render(h.scene, cam);
    const buf = new Uint8Array(w * ht * 4);
    h.renderer.readRenderTargetPixels(rt, 0, 0, w, ht, buf);
    bufs.push(buf);
    rt.dispose();
  }
  h.renderer.setRenderTarget(null);
  h.renderer.xr.enabled = true;
  const lit = [0, 0];
  let changed = 0;
  for (let i = 0; i < bufs[0].length; i += 4) {
    const l = bufs[0][i] + bufs[0][i + 1] + bufs[0][i + 2];
    const r = bufs[1][i] + bufs[1][i + 1] + bufs[1][i + 2];
    if (l > 18) lit[0]++;
    if (r > 18) lit[1]++;
    if (Math.abs(l - r) > 80) changed++;
  }
  return { masks: copies.map((c) => c.layers.mask), lit, changed, px: w * ht };
});
console.log('eyes_hall', JSON.stringify(hallEyes));
expect(hallEyes.lit[0] > 1000 && hallEyes.lit[1] > 1000, 'both XR eyes render the hall');
expect(Math.abs(hallEyes.lit[0] - hallEyes.lit[1]) / Math.max(hallEyes.lit[0], hallEyes.lit[1]) < 0.08, 'hall: left and right eyes show a similar amount of the scene');
expect(hallEyes.changed / hallEyes.px < 0.03, 'hall: left and right eye renders do not drop objects from one eye');

const realErrors = errors.filter((e) => !e.includes("Can't change size while VR device is presenting"));
console.log('errors', realErrors);
if (realErrors.length) failed++;
console.log(failed ? 'FAILED ' + failed : 'ALL PASSED');
await browser.close();
process.exit(failed ? 1 : 0);
