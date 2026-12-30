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
import { textPanel } from './textures.js';
import { dressLivingRoom, loadFigureModel, animateFigure } from './livingRoom.js';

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

// Moon and sky light the outside. Indoor materials scale those two lights down in the shader
// so moonlight does not leak through walls. A dim ambient keeps rooms navigable, and the torch
// (a spotlight) is left at full strength indoors and outdoors.
// Three.js layers 1 and 2 are the WebXR eye layers, so every mesh and light stays on layer 0.
const hemi = new THREE.HemisphereLight(0x8a96b8, 0x2a2018, 0.62);
scene.add(hemi);
const moonLight = new THREE.DirectionalLight(0x7d8cb8, 0.55);
moonLight.position.set(-10, 20, 15);
scene.add(moonLight);
const indoorAmbient = new THREE.AmbientLight(0x6d7388, 0.07);
scene.add(indoorAmbient);

const world = buildHouse(scene);
for (const d of world.doors) { d.initialOpen = d.open; d.initialLocked = d.locked; }

const OUTDOOR_LIGHT_INDOORS = 0.045;
function dimOutdoorLight(material) {
  if (!material || material.userData.outdoorLightPatched) return;
  if (!(material.isMeshLambertMaterial || material.isMeshStandardMaterial || material.isMeshPhongMaterial)) return;
  material.userData.outdoorLightPatched = true;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uOutdoorLightScale = { value: OUTDOOR_LIGHT_INDOORS };
    shader.fragmentShader = 'uniform float uOutdoorLightScale;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      'getDirectionalLightInfo( directionalLight, directLight );',
      'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= uOutdoorLightScale;'
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      'irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );',
      'irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal ) * uOutdoorLightScale;'
    );
  };
  material.customProgramCacheKey = () => 'indoor-dim-outdoor-light';
  material.needsUpdate = true;
}
function applyIndoorLightScale(root) {
  root.traverse((o) => {
    if (!o.isMesh || o.userData.outdoor) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (m && m.userData && m.userData.outdoor) continue;
      dimOutdoorLight(m);
    }
  });
}
applyIndoorLightScale(world.root);
applyIndoorLightScale(scene);

// ------------------------------------------------------------------ in-view overlays (attached to camera)
const gorePlane = new THREE.Group(); // replaced by the shared figure; kept as a visibility flag for tests
gorePlane.visible = false;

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
let goreFigure = null;
const goreHolder = new THREE.Group();
goreHolder.name = 'goreLunge';
goreHolder.position.set(0, -1.80, -0.62);
goreHolder.visible = false;
const goreLight = new THREE.PointLight(0x9aa8c4, 1.35, 2.2, 2);
goreLight.position.set(0, 1.85, 0.42);
goreHolder.add(goreLight);
camera.add(goreHolder);
applyIndoorLightScale(scene);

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
    if (id === 'bedroom' && world.musicLid) {
      world.musicLid.rotation.x = -1.15;
      world.musicLid.position.set(0, 0.24, -0.08);
    }
    updateJournal();
  },
  onClue() {
    for (const r of world.riddles) r.mesh.visible = true;
    audio.play('reveal');
    intensity.startHunt();
    updateJournal();
    later(() => game.message('Something has left you a message. It is written on the walls.', 5), 1500);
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
    indoorAmbient.color.set(on ? 0xb04040 : 0x6d7388);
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
    const holder = xrActive ? (pendingHolder || heldHand || activeHandHolder()) : handAnchor;
    heldHand = xrActive ? holder : null;
    game.heldAnchor = holder;
    holder.attach(it.group);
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
let heldHand = null;
let msgTimer = 0;
let shakeAmt = 0;
let corrupted = false;
let warningPulse = 0;
let gore = null; // {t, duration, linger}
let figureTimer = null;
const pendingTimers = new Set();
function later(fn, ms) {
  const id = setTimeout(() => { pendingTimers.delete(id); fn(); }, ms);
  pendingTimers.add(id);
  return id;
}
function clearLater() {
  for (const id of pendingTimers) clearTimeout(id);
  pendingTimers.clear();
  if (figureTimer) { clearTimeout(figureTimer); figureTimer = null; }
}
game.later = later;
const tasks = new TaskSystem(game);
game.tasks = tasks;
const intensity = new IntensityManager(game);
game.intensity = intensity;

function updateJournal() {
  world.journal.redraw(tasks.journalText(), { title: 'THE HOUSE WANTS', fontSize: 32, style: 'dark' });
}

let possessionGoreShown = false;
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
  figureTimer = later(() => { figure.visible = false; }, seconds * 1000);
  if (where === 'behind') {
    // appears behind; revealed only if the player turns. Hide after a while.
    clearTimeout(figureTimer);
    figureTimer = later(() => { figure.visible = false; }, 6000);
  }
}

// ------------------------------------------------------------------ possession / win / restart
let possessionT = 0;
function startPossession() {
  if (game.state !== 'playing') return;
  game.state = 'possession';
  intensity.phase = 'possession';
  possessionT = 0;
  possessionGoreShown = false;
  possessionFigure.visible = false;
  movement.enabled = false;
  audio.play('possession');
  endMesh.visible = false;
}

function restart() {
  // full restart from the beginning of the house
  clearLater();
  audio.cancelPendingSteps();
  tasks.reset();
  if (heldItem) game.releaseHeld();
  intensity.reset();
  doors.reset();
  flashlight.reset();
  for (const it of world.interactables) {
    if (it.kind === 'jar') {
      it.used = false; it.group.visible = true; world.root.attach(it.group);
      it.group.position.copy(it.home);
      it.group.rotation.set(0, 0, 0);
      it.group.scale.set(1, 1, 1);
    }
    if (it.kind === 'container') { it.group.rotation.y = 0; }
    if (it.kind === 'locker') it.door.rotation.y = 0;
    if (it.kind === 'trunk') { it.lid.position.set(0, 0.66, 0); it.lid.rotation.x = 0; it.lid.position.z = 0; }
    if (it.kind === 'toolbox') it.lid.position.y = 0.27;
    if (it.kind === 'doll') it.group.rotation.y = 0;
  }
  world.key.visible = false;
  if (world.musicLid) { world.musicLid.rotation.x = 0; world.musicLid.position.set(0, 0.15, 0); }
  world.dialPanels.forEach((p) => p.redraw('0', { fontSize: 150, align: 'center', style: 'dark' }));
  for (const r of world.riddles) r.mesh.visible = false;
  world.blood.forEach((m) => { m.visible = false; });
  world.flow.visible = false; world.flow2.visible = false;
  game.setCorrupted(false);
  figure.visible = false;
  possessionFigure.visible = false;
  possessionGoreShown = false;
  gorePlane.visible = false; gore = null; goreHolder.visible = false;
  heldItem = null;
  game.heldAnchor = handAnchor;
  shakeAmt = 0;
  warningPulse = 0;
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
raycaster.layers.enableAll();
const interactMeshes = [];
for (const it of world.interactables) for (const o of it.objects) { o.userData.interactable = it; interactMeshes.push(o); }

const highlight = new THREE.Mesh(new THREE.RingGeometry(0.035, 0.05, 20), new THREE.MeshBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0.8, depthTest: false }));
highlight.renderOrder = 990;
highlight.visible = false;
scene.add(highlight);

function chainVisible(o) {
  while (o) { if (!o.visible) return false; o = o.parent; }
  return true;
}
function findInteractable(o) {
  while (o) { if (o.userData && o.userData.interactable) return o.userData.interactable; o = o.parent; }
  return null;
}

function castFrom(origin, dir) {
  raycaster.set(origin, dir);
  const hits = raycaster.intersectObject(world.root, true);
  for (const h of hits) {
    if (!chainVisible(h.object)) continue;
    if (h.object.userData && h.object.userData.noOcclude) continue;
    if (h.object.isLine) continue;
    const it = findInteractable(h.object);
    if (it) {
      if (it.kind === 'key' && !it.group.visible) continue;
      if (it.kind === 'flashlight' && flashlight.held) continue;
      if (it.kind === 'jar' && (!it.group.visible || heldItem === it)) continue;
      return { it, point: h.point, dist: h.distance };
    }
    // walls, furniture, closed doors and closed container shells block the ray
    if (h.object.isMesh) return null;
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
    flashlight.pickUp(xrActive ? (pendingHolder || activeHandHolder()) : deskFlashHolder);
    game.message('You take the torch. ' + (xrActive ? 'Squeeze the grip to switch it on or off.' : 'Press F to switch it on or off.'));
    return 'flashlight';
  }
  return tasks.handle(it);
}

let pendingHolder = null;
let leftHanded = false;
function activeHandHolder() {
  // torch sits in the dominant hand: right by default, left when left-handed
  if (leftHanded) return leftHand || rightHand || deskFlashHolder;
  return rightHand || leftHand || deskFlashHolder;
}
function holderOf(controller) {
  const info = controllers.find((c) => c.c === controller);
  return info ? info.grip : activeHandHolder();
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
    if (heldItem) {
      const holder = heldHand || activeHandHolder();
      game.heldAnchor = holder;
      holder.attach(heldItem.group);
      heldItem.group.position.set(0, 0, 0);
    }
  });
  c.addEventListener('disconnected', () => { info.handedness = null; });
  c.addEventListener('selectstart', () => { pendingHolder = holderOf(c); xrInteract(c); pendingHolder = null; });
  c.addEventListener('squeezestart', () => {
    if (tasks.held) { tasks.dropHeld(); return; }
    if (!flashlight.toggle()) { pendingHolder = holderOf(c); xrInteract(c); pendingHolder = null; }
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
  spawnPending = true;
  spawnFrames = 0;
  const session = renderer.xr.getSession();
  if (session) {
    session.addEventListener('visibilitychange', () => {
      if (session.visibilityState === 'visible') resumeAudio();
    });
  }
});
renderer.xr.addEventListener('sessionend', () => {
  xrActive = false;
  crosshair.visible = true;
  document.body.classList.remove('in-xr');
  if (flashlight.held) flashlight.setHolder(deskFlashHolder);
  if (heldItem) {
    game.heldAnchor = handAnchor;
    handAnchor.attach(heldItem.group);
    heldItem.group.position.set(0, 0, 0);
  }
  heldHand = null;
  overlay.style.display = 'flex';
  desktopStarted = false;
  spawnPending = false;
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
const leftHandedBox = document.getElementById('leftHanded');
if (leftHandedBox) leftHandedBox.addEventListener('change', () => { leftHanded = !!leftHandedBox.checked; });

async function beginAudio() { try { await audio.start(); } catch (e) { console.warn('audio', e); } }
function resumeAudio() { audio.resume?.(); }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') resumeAudio(); });
window.addEventListener('focus', resumeAudio);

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

let spawnPending = false;
let spawnFrames = 0;
function startGame() {
  if (game.state === 'menu') {
    game.state = 'playing';
    if (xrActive) { spawnPending = true; spawnFrames = 0; }
    else placeAtStart();
    updateJournal();
    game.message('Find the torch in the living room.', 4);
  } else if (xrActive) {
    // re-entering VR mid-game: face the house again from the current spot using the real pose
    spawnPending = false;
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
      const moveHand = leftHanded ? 'right' : 'left';
      const turnHand = leftHanded ? 'left' : 'right';
      if (info.handedness === moveHand) { mx = ax[0]; my = ax[1]; }
      if (info.handedness === turnHand) { turn = ax[0]; }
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
    // highlight whichever controller is pointing at something, preferring the closer hit
    let best = null;
    for (const info of controllers) {
      if (!info.handedness) continue;
      info.c.getWorldPosition(tmpO); info.c.getWorldQuaternion(tmpQ);
      tmpD.set(0, 0, -1).applyQuaternion(tmpQ);
      const hit = castFrom(tmpO, tmpD);
      if (hit && (!best || hit.dist < best.dist)) best = hit;
    }
    currentTarget = best;
    if (currentTarget) {
      highlight.visible = true;
      highlight.position.copy(currentTarget.point);
      highlight.lookAt(tmpO);
    } else highlight.visible = false;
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
    goreHolder.position.z = -0.74 + a * 0.22;
    if (gore.t >= d) { gore = null; gorePlane.visible = false; }
    goreHolder.visible = gorePlane.visible;

  }

  animateFigure(figure, time);
  animateFigure(possessionFigure, time);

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
    if (t > 3.2 && !possessionGoreShown) {
      possessionGoreShown = true;
      gore = { t: 0, duration: 3.0, linger: true };
      gorePlane.visible = true;
    }
    if (t > 6.2) { tintColor = 0x000000; tint = Math.min(1, (t - 6.2) / 0.8); }
    if (t > 7.6) {
      possessionFigure.visible = false;
      endPanel.redraw('It is inside you now.\n\nThe house begins again.', { style: 'dark', fontSize: 52, align: 'center' });
      restart();
      endMesh.visible = true;
      later(() => { if (game.state === 'playing') endMesh.visible = false; }, 3500);
    }
  }

  tintPlane.material.color.set(tintColor);
  tintPlane.material.opacity += (tint - tintPlane.material.opacity) * Math.min(1, dt * 6);

  // shake: a short dark pulse, never a camera shove (VR comfort)
  if (shakeAmt > 0.001) {
    shakeAmt *= Math.pow(0.05, dt);
    tint = Math.max(tint, Math.min(0.45, shakeAmt * 0.35));
  }
  if (warningPulse > 0) {
    tint = Math.max(tint, 0.18);
    tintColor = 0x550000;
  }

  // flowing blood animation
  if (world.flow.visible) {
    world.flow.material.map.offset.y -= dt * 0.25;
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

function headBlockedByWall() {
  const head = game.headPosition();
  const body = movement.position;
  // head inside a solid
  for (const c of world.colliders) {
    if (c.door && c.door.open) continue;
    if (head.y < c.minY || head.y > c.maxY) continue;
    if (head.x >= c.minX && head.x <= c.maxX && head.z >= c.minZ && head.z <= c.maxZ) return true;
  }
  // segment from the body to the head crosses a wall or closed door
  const dx = head.x - body.x, dz = head.z - body.z;
  if (Math.hypot(dx, dz) < 0.04) return false;
  for (const c of world.colliders) {
    if (c.door && c.door.open) continue;
    if (head.y < c.minY - 0.05 || head.y > c.maxY + 0.05) continue;
    if (segmentHitsBox(body.x, body.z, head.x, head.z, c)) return true;
  }
  return false;
}
function segmentHitsBox(x0, z0, x1, z1, c) {
  let t0 = 0, t1 = 1;
  const dx = x1 - x0, dz = z1 - z0;
  const clip = (p, q) => {
    if (Math.abs(p) < 1e-8) return q >= 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
    else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  if (!clip(-dx, x0 - c.minX)) return false;
  if (!clip(dx, c.maxX - x0)) return false;
  if (!clip(-dz, z0 - c.minZ)) return false;
  if (!clip(dz, c.maxZ - z0)) return false;
  return t1 >= t0;
}
let wallFade = 0;
const wallFadePlane = new THREE.Mesh(
  new THREE.PlaneGeometry(4, 4),
  new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthTest: false, opacity: 0 })
);
wallFadePlane.position.set(0, 0, -0.45);
wallFadePlane.renderOrder = 1100;
wallFadePlane.visible = false;
camera.add(wallFadePlane);

function updateWallFade(dt) {
  const blocked = xrActive && game.state !== 'menu' && headBlockedByWall();
  const target = blocked ? 1 : 0;
  const speed = blocked ? 8 : 3;
  wallFade += (target - wallFade) * Math.min(1, dt * speed);
  wallFadePlane.material.opacity = wallFade;
  wallFadePlane.visible = wallFade > 0.01;
}

function applyPendingSpawn() {
  if (!spawnPending || !xrActive) return;
  spawnFrames++;
  const head = new THREE.Vector3();
  camera.getWorldPosition(head);
  // wait until the XR camera has a real pose (not the default identity at the origin)
  const posed = Math.abs(head.y) > 0.2 || Math.abs(camera.quaternion.x) + Math.abs(camera.quaternion.y) + Math.abs(camera.quaternion.z) > 0.001;
  if (!posed && spawnFrames < 8) return;
  spawnPending = false;
  if (game.state === 'playing' || game.state === 'menu') placeAtStart();
}

function frame() {
  const nowMs = performance.now();
  const dt = Math.min(0.25, (nowMs - lastFrameTime) / 1000);
  lastFrameTime = nowMs;
  const time = nowMs / 1000;
  rig.userData.head = camera;
  applyPendingSpawn();
  updateInput(dt);
  doors.update(dt);
  updateTargeting();
  intensity.update(dt);
  updateEffects(dt, time);
  flashlight.update(dt, time);
  updateWallFade(dt);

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
let assetsReady = false;
let assetStatus = { loaded: 0, failed: [], figureFailed: false };
window.__horror = {
  game, world, movement, doors, flashlight, tasks, intensity, audio, renderer, scene, camera, rig, ROOMS,
  figure, possessionFigure, goreHolder, msgMesh,
  assetsReady: () => assetsReady,
  assetStatus: () => assetStatus,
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

// ------------------------------------------------------------------ CC0 living room and shared figure
const loadNote = document.createElement('div');
loadNote.id = 'loadNote';
loadNote.textContent = 'Loading the house…';
loadNote.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:20;color:#d8cfc2;font:14px sans-serif;background:rgba(0,0,0,0.55);padding:6px 10px;border-radius:4px;pointer-events:none';
document.body.appendChild(loadNote);

function replaceFigure(target, model) {
  const visible = target.visible;
  while (target.children.length) target.remove(target.children[0]);
  const clone = model.clone(true);
  target.add(clone);
  target.visible = visible;
}

const roomPromise = dressLivingRoom(world, (status) => {
  assetStatus.loaded = status.loaded;
  assetStatus.failed = [...status.failed];
  loadNote.textContent = status.failed.length ? 'Some room details could not load.' : 'Loading the house…';
}).then((result) => {
  applyIndoorLightScale(result.group);
  assetStatus.loaded = result.status.loaded;
  assetStatus.failed = [...result.status.failed];
  if (result.status.failed.length) loadNote.textContent = 'Some room details could not load. The house is still playable.';
  else loadNote.remove();
}).catch((err) => {
  console.warn(err);
  assetStatus.failed.push('room');
  loadNote.textContent = 'Some room details could not load. The house is still playable.';
});

const figurePromise = loadFigureModel().then((model) => {
  replaceFigure(figure, model);
  replaceFigure(possessionFigure, model);
  goreFigure = model.clone(true);
  goreFigure.position.set(0, 0, 0);
  goreHolder.add(goreFigure);
  applyIndoorLightScale(figure);
  applyIndoorLightScale(possessionFigure);
  applyIndoorLightScale(goreHolder);
}).catch((err) => {
  console.warn('Figure model failed, keeping the fallback figure', err);
  assetStatus.figureFailed = true;
});

Promise.allSettled([roomPromise, figurePromise]).then(() => { assetsReady = true; });
