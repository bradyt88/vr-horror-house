// Entry point: renderer, input (XR controllers + desktop fallback), interaction,
// game state, messages, scares visuals and the debug hook.
import * as THREE from 'three';
import { buildHouse, roomAt, ROOMS } from './rooms.js';
import { Movement } from './movement.js';
import { DoorSystem } from './doors.js';
import { Flashlight } from './flashlight.js';
import { TaskSystem, TASKS } from './tasks.js';
import { IntensityManager } from './intensity.js';
import { AudioSystem } from './audio.js';
import { goreFace, textPanel } from './textures.js';

const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');

// ------------------------------------------------------------------ renderer
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.shadowMap.enabled = false;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 120);
const rig = new THREE.Group();
rig.add(camera);
scene.add(rig);
camera.position.set(0, 1.65, 0);

const hemi = new THREE.HemisphereLight(0x8a96b8, 0x2a2018, 0.85);
scene.add(hemi);
const moonLight = new THREE.DirectionalLight(0x7d8cb8, 0.55);
moonLight.position.set(-10, 20, 15);
scene.add(moonLight);

const world = buildHouse(scene);
for (const d of world.doors) { d.initialOpen = d.open; d.initialLocked = d.locked; }

// ------------------------------------------------------------------ in-view overlays (attached to camera)
const faceTex = goreFace(3);
const gorePlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: faceTex, transparent: true, depthTest: false, opacity: 0 }));
gorePlane.position.set(0, 0, -0.6);
gorePlane.renderOrder = 999;
gorePlane.visible = false;
camera.add(gorePlane);

const tintPlane = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthTest: false, opacity: 0 }));
tintPlane.position.set(0, 0, -0.5);
tintPlane.renderOrder = 998;
camera.add(tintPlane);

const msgPanel = textPanel('', { style: 'dark', fontSize: 44, align: 'center', w: 1024, h: 256 });
const msgMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.155), new THREE.MeshBasicMaterial({ map: msgPanel.texture, transparent: true, depthTest: false, opacity: 0 }));
msgMesh.position.set(0, -0.26, -0.8);
msgMesh.renderOrder = 1000;
camera.add(msgMesh);

const endPanel = textPanel('', { style: 'dark', fontSize: 52, align: 'center', w: 1024, h: 512 });
const endMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.55), new THREE.MeshBasicMaterial({ map: endPanel.texture, transparent: true, depthTest: false }));
endMesh.position.set(0, 0, -1.2);
endMesh.renderOrder = 1001;
endMesh.visible = false;
camera.add(endMesh);

// crosshair (desktop)
const crosshair = new THREE.Mesh(new THREE.RingGeometry(0.003, 0.0045, 16), new THREE.MeshBasicMaterial({ color: 0xdddddd, transparent: true, opacity: 0.6, depthTest: false }));
crosshair.position.set(0, 0, -0.5);
crosshair.renderOrder = 997;
camera.add(crosshair);

// held item anchor (desktop: in front of camera; XR: on the controller)
const handAnchor = new THREE.Group();
handAnchor.position.set(0.22, -0.22, -0.5);
camera.add(handAnchor);

// flashlight holder for desktop
const deskFlashHolder = new THREE.Group();
deskFlashHolder.position.set(0.26, -0.3, -0.55);
deskFlashHolder.scale.setScalar(0.8);
camera.add(deskFlashHolder);

// ------------------------------------------------------------------ figures
function makeFigure() {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: '#07070a', emissive: '#030303' });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 1.35, 8), mat); body.position.y = 0.68;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshLambertMaterial({ color: '#8a8078' })); head.position.y = 1.5;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), mat); hair.position.y = 1.52;
  const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.8, 6), mat); armL.position.set(-0.24, 0.85, 0);
  const armR = armL.clone(); armR.position.x = 0.24;
  g.add(body, head, hair, armL, armR);
  g.visible = false;
  scene.add(g);
  return g;
}
const figure = makeFigure();
const possessionFigure = makeFigure();

// ------------------------------------------------------------------ systems
const audio = new AudioSystem();
const doors = new DoorSystem(world.doors, audio);
const flashlight = new Flashlight(scene, world, audio);
const movement = new Movement(world);

const game = {
  state: 'menu', // menu | playing | possession | won
  audio, doors, flashlight, movement, world,
  tasks: null,
  intensity: null,
  heldAnchor: handAnchor,
  message(text, seconds = 3.2) {
    msgPanel.redraw(text, { style: 'dark', fontSize: 44, align: 'center' });
    msgTimer = seconds;
  },
  interactable(id) { return world.interactables.find((i) => i.id === id); },
  onTaskComplete(id) {
    audio.play('chime');
    const t = TASKS.find((x) => x.id === id);
    game.message(`Finished: ${t.label}`);
    updateJournal();
  },
  onClue() {
    for (const r of world.riddles) r.mesh.visible = true;
    audio.play('reveal');
    intensity.startHunt();
    updateJournal();
    setTimeout(() => game.message('Something has left you a message. It is written on the walls.', 5), 1500);
  },
  onWarning(stage) {
    audio.play('warning', { stage });
    const texts = {
      1: 'The walls begin to weep. It knows you are looking.',
      2: 'Your heartbeat is not the only one in the house.',
      3: 'It is almost inside you. Get out.',
    };
    game.message(texts[stage], 4.5);
    if (stage === 1) flashlight.flicker = 3;
    if (stage >= 2) { flashlight.flicker = 4; goreFlash(0.3); }
    if (stage === 3) { showFigure('door', 2.0); audio.play('scream', { position: intensity.behind(6), volume: 0.6, duration: 1.2 }); }
    warningPulse = 1.2;
  },
  setBlood(level) {
    intensity.bloodLevel = level;
    world.blood.forEach((m, i) => { m.visible = level >= 2 || i % 2 === 0; });
    world.flow.visible = level >= 2;
    world.flow2.visible = level >= 2;
  },
  setCorrupted(on) {
    world.corrupted.visible = on;
    world.corruptBlood.forEach((m) => { m.visible = on; });
    hemi.color.set(on ? 0xb04040 : 0x8a96b8);
    scene.fog.color.set(on ? 0x140404 : 0x06080d);
    corrupted = on;
  },
  headPosition() { const v = new THREE.Vector3(); camera.getWorldPosition(v); return v; },
  headForward() { const v = new THREE.Vector3(); camera.getWorldDirection(v); v.y = 0; return v.normalize(); },
  headYaw() {
    const f = game.headForward();
    return Math.atan2(-f.x, -f.z);
  },
  nearestDoor(maxDist) {
    const h = game.headPosition();
    let best = null, bd = maxDist;
    for (const d of world.doors) {
      if (d.locked) continue;
      const c = doors.center(d);
      if (Math.abs(c.y - (h.y - 1.1)) > 2.2) continue;
      const dist = Math.hypot(c.x - h.x, c.z - h.z);
      if (dist < bd && dist > 1.2) { bd = dist; best = d; }
    }
    return best;
  },
  pulseObject(obj) { obj.userData.pulse = 0.4; },
  holdObject(it) {
    heldItem = it;
    game.heldAnchor.attach(it.group);
    it.group.position.set(0, 0, 0);
    it.group.rotation.set(0, 0, 0);
  },
  releaseHeld() {
    if (!heldItem) return;
    world.root.attach(heldItem.group);
    heldItem.group.position.copy(heldItem.home);
    heldItem = null;
  },
  goreFlash,
  showFigure,
  shake(amount) { shakeAmt = Math.max(shakeAmt, amount); },
  startPossession,
  updateJournal,
};
let heldItem = null;
let msgTimer = 0;
let shakeAmt = 0;
let corrupted = false;
let warningPulse = 0;
let gore = null; // {t, duration, linger}
let figureTimer = null;
const tasks = new TaskSystem(game);
game.tasks = tasks;
const intensity = new IntensityManager(game);
game.intensity = intensity;

function updateJournal() {
  world.journal.redraw(tasks.journalText(), { title: 'THE HOUSE WANTS', fontSize: 32, style: 'dark' });
}

function goreFlash(duration = 0.3, linger = false) {
  gore = { t: 0, duration, linger };
  gorePlane.visible = true;
  audio.play(linger ? 'whisper' : 'scream', { volume: linger ? 0.8 : 0.7, duration: 0.8 });
}

function showFigure(where, seconds) {
  const h = game.headPosition();
  const f = game.headForward();
  let placed = false;
  if (where === 'door') {
    // prefer a doorway in front of the player, otherwise ahead
    let best = null, bd = 9;
    for (const d of world.doors) {
      const c = doors.center(d);
      const to = new THREE.Vector3(c.x - h.x, 0, c.z - h.z);
      const dist = to.length();
      if (dist < bd && dist > 1.5 && Math.abs(c.y - movement.position.y) < 1.5 && to.normalize().dot(f) > 0.2) { bd = dist; best = c; }
    }
    if (best) { figure.position.set(best.x, best.y - 1.1, best.z); placed = true; }
  }
  if (!placed && where === 'behind') {
    figure.position.set(h.x - f.x * 1.3, movement.position.y, h.z - f.z * 1.3);
    placed = true;
  }
  if (!placed) {
    figure.position.set(h.x + f.x * 4, movement.position.y, h.z + f.z * 4);
  }
  figure.lookAt(h.x, figure.position.y, h.z);
  figure.visible = true;
  clearTimeout(figureTimer);
  figureTimer = setTimeout(() => { figure.visible = false; }, seconds * 1000);
  if (where === 'behind') {
    // appears behind; revealed only if the player turns. Hide after a while.
    clearTimeout(figureTimer);
    figureTimer = setTimeout(() => { figure.visible = false; }, 6000);
  }
}

// ------------------------------------------------------------------ possession / win / restart
let possessionT = 0;
function startPossession() {
  if (game.state !== 'playing') return;
  game.state = 'possession';
  intensity.phase = 'possession';
  possessionT = 0;
  movement.enabled = false;
  audio.play('possession');
  endMesh.visible = false;
}

function restart() {
  // full restart from the beginning of the house
  tasks.reset();
  if (heldItem) game.releaseHeld();
  intensity.reset();
  doors.reset();
  flashlight.reset();
  for (const it of world.interactables) {
    if (it.kind === 'jar') { it.used = false; it.group.visible = true; world.root.attach(it.group); it.group.position.copy(it.home); }
    if (it.kind === 'container') { it.group.rotation.y = 0; }
    if (it.kind === 'locker') it.door.rotation.y = 0;
    if (it.kind === 'trunk') { it.lid.position.set(0, 0.66, 0); }
  }
  world.key.visible = false;
  world.dialPanels.forEach((p) => p.redraw('0', { fontSize: 150, align: 'center', style: 'dark' }));
  for (const r of world.riddles) r.mesh.visible = false;
  world.blood.forEach((m) => { m.visible = false; });
  world.flow.visible = false; world.flow2.visible = false;
  game.setCorrupted(false);
  figure.visible = false;
  gorePlane.visible = false; gore = null;
  tintPlane.material.opacity = 0;
  endMesh.visible = false;
  msgMesh.material.opacity = 0;
  movement.enabled = true;
  placeAtStart();
  updateJournal();
  game.state = 'playing';
  audio.setIntensity(0.1, 0, false);
  game.message('The house begins again.', 3);
}

function placeAtStart() {
  // reset rig orientation, keep headset offset
  rig.rotation.set(0, 0, 0);
  rig.position.set(0, 0, 0);
  rig.updateMatrixWorld(true);
  const head = new THREE.Vector3();
  camera.getWorldPosition(head);
  // put the head at the spawn point
  rig.position.set(0 - head.x, 0, 11.5 - head.z);
  movement.position.copy(rig.position);
  movement.yaw = 0;
  // face the house (-Z): rotate rig so head forward points -Z
  const yaw = game.headYaw();
  rig.rotation.y = -yaw;
  rig.updateMatrixWorld(true);
  camera.getWorldPosition(head);
  rig.position.x += 0 - head.x;
  rig.position.z += 11.5 - head.z;
  movement.position.copy(rig.position);
  movement.yaw = rig.rotation.y;
  deskYaw = 0; deskPitch = 0;
  camera.rotation.set(0, 0, 0);
}

function win() {
  game.state = 'won';
  intensity.phase = 'won';
  movement.enabled = false;
  audio.play('escape');
  audio.setIntensity(0, 0, false);
  endPanel.redraw('You unlocked the back door\nand walked out into the night.\n\nThe house is behind you.\n\nPress the trigger or Enter to play again.', { title: 'YOU ESCAPED', style: 'dark', fontSize: 46, align: 'center' });
  endMesh.visible = true;
  game.setCorrupted(false);
}

// ------------------------------------------------------------------ interaction
const raycaster = new THREE.Raycaster();
raycaster.far = 3.0;
const interactMeshes = [];
for (const it of world.interactables) for (const o of it.objects) { o.userData.interactable = it; interactMeshes.push(o); }

const highlight = new THREE.Mesh(new THREE.RingGeometry(0.035, 0.05, 20), new THREE.MeshBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0.8, depthTest: false }));
highlight.renderOrder = 990;
highlight.visible = false;
scene.add(highlight);

function castFrom(origin, dir) {
  raycaster.set(origin, dir);
  const hits = raycaster.intersectObjects(interactMeshes, false);
  for (const h of hits) {
    const it = h.object.userData.interactable;
    if (it.kind === 'key' && !it.group.visible) continue;
    if (it.kind === 'flashlight' && flashlight.held) continue;
    if (it.kind === 'jar' && (!it.group.visible || heldItem === it)) continue;
    // visibility check up the chain
    let vis = true, o = h.object;
    while (o) { if (!o.visible) { vis = false; break; } o = o.parent; }
    if (!vis) continue;
    return { it, point: h.point, dist: h.distance };
  }
  return null;
}

let currentTarget = null;
function updateTarget(origin, dir) {
  currentTarget = castFrom(origin, dir);
  if (currentTarget) {
    highlight.visible = true;
    highlight.position.copy(currentTarget.point);
    highlight.lookAt(origin);
  } else highlight.visible = false;
}

function interact(it) {
  if (!it) return 'nothing';
  if (game.state === 'won' || game.state === 'possession') {
    if (game.state === 'won') restart();
    return 'end';
  }
  if (game.state !== 'playing') return 'not_playing';
  if (it.kind === 'door') {
    const d = it.door;
    const res = doors.toggle(d, (door) => door.id === 'back_door' && tasks.hasKey);
    if (d.id === 'back_door') {
      if (res === 'locked') game.message(tasks.hasKey ? 'The back door is locked.' : 'The back door is locked. It needs a key.');
      if (res === 'unlocked') { game.message('The key turns. The back door swings open.'); tasks.hasKey = false; }
    } else if (res === 'locked') game.message('It is locked.');
    return res;
  }
  if (it.kind === 'flashlight') {
    flashlight.pickUp(xrActive ? activeHandHolder() : deskFlashHolder);
    game.message('You take the torch. ' + (xrActive ? 'Squeeze the grip to switch it on or off.' : 'Press F to switch it on or off.'));
    return 'flashlight';
  }
  return tasks.handle(it);
}

function activeHandHolder() {
  return rightHand || leftHand || deskFlashHolder;
}

// ------------------------------------------------------------------ XR controllers
let xrActive = false;
let leftHand = null, rightHand = null;
const controllers = [];
for (let i = 0; i < 2; i++) {
  const c = renderer.xr.getController(i);
  const grip = renderer.xr.getControllerGrip(i);
  rig.add(c, grip);
  const rayGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -3)]);
  const ray = new THREE.Line(rayGeo, new THREE.LineBasicMaterial({ color: 0xaa3333, transparent: true, opacity: 0.35 }));
  c.add(ray);
  const model = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.12), new THREE.MeshLambertMaterial({ color: '#222' }));
  grip.add(model);
  const info = { c, grip, handedness: null, ray };
  c.addEventListener('connected', (e) => {
    info.handedness = e.data.handedness;
    info.source = e.data;
    if (e.data.handedness === 'left') leftHand = grip; else rightHand = grip;
    if (flashlight.held) flashlight.setHolder(activeHandHolder());
    if (heldItem) { game.heldAnchor = activeHandHolder(); activeHandHolder().attach(heldItem.group); heldItem.group.position.set(0, 0, 0); }
  });
  c.addEventListener('disconnected', () => { info.handedness = null; });
  c.addEventListener('selectstart', () => { xrInteract(c); });
  c.addEventListener('squeezestart', () => {
    if (info.handedness === 'left' && tasks.held) { tasks.dropHeld(); return; }
    if (!flashlight.toggle()) xrInteract(c);
  });
  controllers.push(info);
  grip.userData.holder = true;
}

function xrInteract(c) {
  if (game.state === 'won') { restart(); return; }
  const o = new THREE.Vector3(), q = new THREE.Quaternion();
  c.getWorldPosition(o); c.getWorldQuaternion(q);
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  const hit = castFrom(o, dir);
  if (hit) interact(hit.it);
}

renderer.xr.addEventListener('sessionstart', () => {
  xrActive = true;
  crosshair.visible = false;
  document.body.classList.add('in-xr');
});
renderer.xr.addEventListener('sessionend', () => {
  xrActive = false;
  crosshair.visible = true;
  document.body.classList.remove('in-xr');
  if (flashlight.held) flashlight.setHolder(deskFlashHolder);
});

// ------------------------------------------------------------------ desktop input
const keys = new Set();
let deskYaw = 0, deskPitch = 0;
let desktopStarted = false;
window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (game.state === 'menu') return;
  if (e.code === 'KeyE' || e.code === 'Enter') {
    if (game.state === 'won') { restart(); return; }
    if (currentTarget) interact(currentTarget.it);
  }
  if (e.code === 'KeyF') flashlight.toggle();
  if (e.code === 'KeyQ') tasks.dropHeld();
  if (e.code === 'KeyR' && game.state === 'possession') { /* automatic */ }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
renderer.domElement.addEventListener('mousedown', (e) => {
  if (!desktopStarted || xrActive || game.state === 'menu') return;
  if (document.pointerLockElement !== renderer.domElement) renderer.domElement.requestPointerLock?.();
  if (game.state === 'won') { restart(); return; }
  if (e.button === 0 && currentTarget) interact(currentTarget.it);
  if (e.button === 2) flashlight.toggle();
});
renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('mousemove', (e) => {
  if (xrActive || document.pointerLockElement !== renderer.domElement) return;
  deskYaw -= e.movementX * 0.0022;
  deskPitch -= e.movementY * 0.0022;
  deskPitch = Math.max(-1.4, Math.min(1.4, deskPitch));
});

// ------------------------------------------------------------------ start screen
const overlay = document.getElementById('overlay');
const vrBtn = document.getElementById('vrBtn');
const deskBtn = document.getElementById('deskBtn');
const vrNote = document.getElementById('vrNote');

async function beginAudio() { try { await audio.start(); } catch (e) { console.warn('audio', e); } }

deskBtn.addEventListener('click', async () => {
  await beginAudio();
  overlay.style.display = 'none';
  desktopStarted = true;
  startGame();
});

vrBtn.addEventListener('click', async () => {
  await beginAudio();
  if (!navigator.xr) { vrNote.textContent = 'VR is not available in this browser. You can play on desktop.'; return; }
  try {
    const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] });
    await renderer.xr.setSession(session);
    overlay.style.display = 'none';
    startGame();
  } catch (e) {
    vrNote.textContent = 'Could not start VR: ' + (e && e.message ? e.message : e);
  }
});

if (navigator.xr && navigator.xr.isSessionSupported) {
  navigator.xr.isSessionSupported('immersive-vr').then((ok) => {
    if (!ok) { vrBtn.disabled = true; vrNote.textContent = 'No VR headset detected in this browser. Desktop mode works with keyboard and mouse.'; }
  }).catch(() => {});
} else {
  vrBtn.disabled = true;
  vrNote.textContent = 'WebXR is not available in this browser. Desktop mode works with keyboard and mouse.';
}

function startGame() {
  if (game.state === 'menu') {
    placeAtStart();
    game.state = 'playing';
    updateJournal();
    game.message('Find the torch in the living room.', 4);
  }
}

// ------------------------------------------------------------------ loop
let lastFrameTime = performance.now();
let stepDist = 0;
const tmpO = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpD = new THREE.Vector3();

function updateInput(dt) {
  if (game.state !== 'playing' && game.state !== 'won') return;
  let mx = 0, my = 0, turn = 0;
  let headYaw = game.headYaw();
  if (xrActive) {
    for (const info of controllers) {
      const gp = info.source && info.source.gamepad;
      if (!gp) continue;
      const ax = gp.axes.length >= 4 ? [gp.axes[2], gp.axes[3]] : [gp.axes[0] || 0, gp.axes[1] || 0];
      if (info.handedness === 'left') { mx = ax[0]; my = ax[1]; }
      if (info.handedness === 'right') { turn = ax[0]; }
    }
  } else {
    if (keys.has('KeyW') || keys.has('ArrowUp')) my -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) my += 1;
    if (keys.has('KeyA')) mx -= 1;
    if (keys.has('KeyD')) mx += 1;
    if (keys.has('ArrowLeft')) rig.rotation.y += dt * 1.8;
    if (keys.has('ArrowRight')) rig.rotation.y -= dt * 1.8;
    camera.rotation.set(deskPitch, deskYaw, 0, 'YXZ');
    headYaw = game.headYaw();
  }
  rig.updateMatrixWorld(true);
  movement.position.copy(rig.position);
  movement.update(dt, { x: mx, y: my }, headYaw, turn, rig);
  rig.position.copy(movement.position);

  // footsteps
  if (movement.moved > 0) {
    stepDist += movement.moved;
    movement.moved = 0;
    if (stepDist > 0.75) {
      stepDist = 0;
      const r = roomAt(movement.position.x, movement.position.y + 0.5, movement.position.z);
      audio.play('footstep', { surface: r && r.id.includes('garden') ? 'grass' : 'wood', volume: 0.7 });
    }
  }
}

function updateTargeting() {
  if (xrActive) {
    // highlight from right controller if available
    const info = controllers.find((c) => c.handedness === 'right') || controllers[0];
    info.c.getWorldPosition(tmpO); info.c.getWorldQuaternion(tmpQ);
    tmpD.set(0, 0, -1).applyQuaternion(tmpQ);
    updateTarget(tmpO, tmpD);
  } else {
    camera.getWorldPosition(tmpO); camera.getWorldDirection(tmpD);
    updateTarget(tmpO, tmpD);
  }
}

function updateEffects(dt, time) {
  // message fade
  if (msgTimer > 0) { msgTimer -= dt; msgMesh.material.opacity = Math.min(1, msgMesh.material.opacity + dt * 4); }
  else msgMesh.material.opacity = Math.max(0, msgMesh.material.opacity - dt * 2);

  // gore flash: fade in/out, never rapid strobing
  if (gore) {
    gore.t += dt;
    const d = gore.duration;
    let a;
    if (gore.linger) a = Math.min(1, gore.t / 0.25) * (gore.t > d - 0.4 ? Math.max(0, (d - gore.t) / 0.4) : 1);
    else a = gore.t < d * 0.5 ? gore.t / (d * 0.5) : Math.max(0, 1 - (gore.t - d * 0.5) / (d * 0.5));
    gorePlane.material.opacity = a * 0.95;
    const s = gore.linger ? 0.55 : 0.8;
    gorePlane.scale.set(s, s, 1);
    if (gore.t >= d) { gore = null; gorePlane.visible = false; }
  }

  // warning pulse: slow red breathing of the view edges, max ~0.5 Hz
  let tint = 0, tintColor = 0x000000;
  if (intensity.phase === 'hunt' && intensity.stage >= 1) {
    const freq = 0.25 + intensity.stage * 0.12;
    const pulse = (Math.sin(time * Math.PI * 2 * freq) + 1) / 2;
    tint = pulse * 0.12 * intensity.stage;
    tintColor = 0x550000;
  }
  if (corrupted) { tint = Math.max(tint, 0.18); tintColor = 0x400000; }
  if (warningPulse > 0) warningPulse -= dt;

  // possession sequence (~8 s), then full restart
  if (game.state === 'possession') {
    possessionT += dt;
    const t = possessionT;
    tintColor = 0x300000;
    tint = Math.min(0.75, t / 6);
    if (t > 0.8 && !possessionFigure.visible) {
      const h = game.headPosition();
      const f = game.headForward();
      possessionFigure.scale.setScalar(1.15);
      possessionFigure.visible = true;
    }
    if (possessionFigure.visible) {
      const h = game.headPosition();
      const f = game.headForward();
      const dist = Math.max(0.75, 1.6 - t * 0.15);
      possessionFigure.position.set(h.x + f.x * dist, movement.position.y, h.z + f.z * dist);
      possessionFigure.lookAt(h.x, possessionFigure.position.y, h.z);
    }
    if (t > 3.2 && !gore) { gore = { t: 0, duration: 3.0, linger: true }; gorePlane.visible = true; }
    if (t > 6.2) { tintColor = 0x000000; tint = Math.min(1, (t - 6.2) / 0.8); }
    if (t > 7.6) {
      possessionFigure.visible = false;
      endPanel.redraw('It is inside you now.\n\nThe house begins again.', { style: 'dark', fontSize: 52, align: 'center' });
      restart();
      endMesh.visible = true;
      setTimeout(() => { if (game.state === 'playing') endMesh.visible = false; }, 3500);
    }
  }

  tintPlane.material.color.set(tintColor);
  tintPlane.material.opacity += (tint - tintPlane.material.opacity) * Math.min(1, dt * 6);

  // shake
  if (shakeAmt > 0.001) {
    shakeAmt *= Math.pow(0.05, dt);
    tintPlane.position.x = (Math.random() - 0.5) * 0.02 * shakeAmt;
  }

  // flowing blood animation
  if (world.flow.visible) {
    world.flowTex.offset.y -= dt * 0.25;
    world.flow2.material.map.offset.y -= dt * 0.25;
  }

  // doll pulses
  for (const it of world.interactables) {
    if (it.group && it.group.userData.pulse > 0) {
      it.group.userData.pulse -= dt;
      it.group.rotation.y += dt * 6;
    }
  }

  // win check: back door unlocked and player outside in back garden
  if (game.state === 'playing') {
    const bd = doors.get('back_door');
    if (!bd.locked && movement.position.z < -6.4 && movement.position.y > -0.5) win();
  }
}

function frame() {
  const nowMs = performance.now();
  const dt = Math.min(0.25, (nowMs - lastFrameTime) / 1000);
  lastFrameTime = nowMs;
  const time = nowMs / 1000;
  rig.userData.head = camera;
  updateInput(dt);
  doors.update(dt);
  updateTargeting();
  intensity.update(dt);
  updateEffects(dt, time);
  flashlight.update(dt, time);

  // audio listener + intensity
  if (audio.ready) {
    const hp = game.headPosition();
    const f = new THREE.Vector3(); camera.getWorldDirection(f);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
    audio.setListener(hp, f, up);
    audioTick -= dt;
    if (audioTick <= 0) { audioTick = 0.25; audio.setIntensity(intensity.tension, intensity.stage, intensity.phase === 'hunt'); }
  }
  renderer.render(scene, camera);
}
let audioTick = 0;
renderer.setAnimationLoop(frame);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

updateJournal();

// ------------------------------------------------------------------ debug hook (used by automated tests; harmless in play)
window.__horror = {
  game, world, movement, doors, flashlight, tasks, intensity, audio, renderer, scene, camera, rig, ROOMS,
  start: () => { overlay.style.display = 'none'; desktopStarted = true; beginAudio(); startGame(); },
  state: () => ({
    state: game.state, phase: intensity.phase, stage: intensity.stage, elapsed: intensity.elapsed,
    tasks: [...tasks.done], clue: tasks.clueGiven, hasKey: tasks.hasKey, lockerOpen: tasks.lockerOpen,
    held: tasks.held, flashlight: flashlight.held, flashlightOn: flashlight.on,
    pos: movement.position.toArray(), room: (roomAt(movement.position.x, movement.position.y + 0.5, movement.position.z) || {}).id,
    backDoorLocked: doors.get('back_door').locked, dials: [...tasks.dials], dollProgress: tasks.dollProgress, potProgress: tasks.potProgress,
    xr: xrActive, shift: !!intensity.shift, corrupted,
  }),
  teleport(x, y, z, yawDeg = 0) {
    rig.rotation.y = 0;
    rig.position.set(0, 0, 0);
    rig.updateMatrixWorld(true);
    const head = new THREE.Vector3(); camera.getWorldPosition(head);
    rig.position.set(x - head.x, y, z - head.z);
    rig.updateMatrixWorld(true);
    // orient
    const hy = game.headYaw();
    rig.rotation.y = THREE.MathUtils.degToRad(yawDeg) - hy;
    rig.updateMatrixWorld(true);
    camera.getWorldPosition(head);
    rig.position.x += x - head.x; rig.position.z += z - head.z;
    movement.position.copy(rig.position);
    movement.position.y = y;
    rig.position.y = y;
    deskYaw = 0; deskPitch = 0; camera.rotation.set(0, 0, 0);
  },
  look(yawDeg, pitchDeg = 0) { deskYaw = THREE.MathUtils.degToRad(yawDeg); deskPitch = THREE.MathUtils.degToRad(pitchDeg); camera.rotation.set(deskPitch, deskYaw, 0, 'YXZ'); rig.rotation.y = 0; },
  interact: (id) => interact(game.interactable(id) || (doors.get(id) ? { kind: 'door', door: doors.get(id) } : null)),
  target: () => currentTarget && currentTarget.it.id,
  setTimeScale: (s) => { intensity.timeScale = s; },
  setPossessionSeconds: (s) => { intensity.timing.possessionSeconds = s; },
  restart,
  roomAt,
};
if (DEBUG) {
  const dbg = document.createElement('div');
  dbg.id = 'debug';
  document.body.appendChild(dbg);
  setInterval(() => { const s = window.__horror.state(); dbg.textContent = JSON.stringify(s); }, 250);
}
