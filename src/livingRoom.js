// Living room pilot: CC0 models and PBR textures, loaded from relative paths.
// Other rooms keep their existing materials. The same helpers can dress another room later.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { nightSkyBackdrop, moonlightPool, gauntFace, tatteredCloth, woodFloor } from './textures.js';

const loader = new GLTFLoader();
const texLoader = new THREE.TextureLoader();

function loadTexture(url, repeatX, repeatY, srgb) {
  return new Promise((resolve, reject) => {
    texLoader.load(url, (t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeatX, repeatY);
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = 2;
      resolve(t);
    }, undefined, reject);
  });
}

function loadGLTF(url) {
  return new Promise((resolve, reject) => loader.load(url, resolve, undefined, reject));
}

function pbr(maps, extra = {}) {
  return new THREE.MeshStandardMaterial({
    map: maps.map || null,
    normalMap: maps.normal || null,
    roughnessMap: maps.arm || null,
    metalnessMap: maps.arm || null,
    roughness: 1,
    metalness: 1,
    ...extra,
  });
}

async function surfaceSet(base, repeatX, repeatY) {
  const [map, normal, arm] = await Promise.all([
    loadTexture(base + '_Diffuse_1k.webp', repeatX, repeatY, true),
    loadTexture(base + '_nor_gl_1k.webp', repeatX, repeatY, false),
    loadTexture(base + '_arm_1k.webp', repeatX, repeatY, false),
  ]);
  return { map, normal, arm };
}

function addPlane(parent, mat, w, h, x, y, z, ry = 0, rx = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, 0);
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

function box(parent, mat, x, y, z, w, h, d, ry = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (ry) m.rotation.y = ry;
  parent.add(m);
  return m;
}

// Merge multiple axis-aligned boxes sharing one material into a single draw call.
function mergedBoxes(parent, mat, specs, opts = {}) {
  const pos = [], norm = [], uv = [], idx = [];
  let baseVert = 0;
  for (const [x, y, z, w, h, d] of specs) {
    const g = new THREE.BoxGeometry(w, h, d);
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const u = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z);
      norm.push(n.getX(i), n.getY(i), n.getZ(i));
      if (opts.worldUV) {
        const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i));
        const px = p.getX(i) + x, py = p.getY(i) + y, pz = p.getZ(i) + z;
        const sc = opts.worldUV;
        if (nx > 0.5) uv.push(pz * sc, py * sc);
        else if (ny > 0.5) uv.push(px * sc, pz * sc);
        else uv.push(px * sc, py * sc);
      } else {
        uv.push(u.getX(i), u.getY(i));
      }
    }
    const gi = g.index;
    for (let i = 0; i < gi.count; i++) idx.push(gi.getX(i) + baseVert);
    baseVert += p.count;
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, mat);
  parent.add(mesh);
  return mesh;
}

function prepareModel(gltf, opts = {}) {
  const root = gltf.scene;
  if (opts.scale) root.scale.setScalar(opts.scale);
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = false;
    o.receiveShadow = false;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (opts.overrideMap) {
        o.material = new THREE.MeshStandardMaterial({
          map: opts.overrideMap,
          normalMap: m.normalMap || null,
          color: opts.color ?? 0xffffff,
          roughness: opts.roughness ?? 0.62,
          metalness: opts.metalness ?? 0.04,
        });
        break;
      }
      if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
      m.envMapIntensity = 0.15;
      if (opts.color !== undefined) m.color.setHex(opts.color);
      if (opts.roughness !== undefined) m.roughness = opts.roughness;
      if (opts.metalness !== undefined) m.metalness = opts.metalness;
    }
  });
  return root;
}

function place(parent, obj, x, y, z, ry) {
  obj.position.set(x, y, z);
  obj.rotation.y = ry;
  parent.add(obj);
  return obj;
}

export async function dressLivingRoom(world, onProgress) {
  const group = new THREE.Group();
  group.name = 'livingRoomPilot';
  world.root.add(group);
  const status = { loaded: 0, failed: [] };
  const step = (label, ok) => {
    status.loaded++;
    if (!ok) status.failed.push(label);
    onProgress?.(status);
  };

  let woodDiffuse = null;
  const jobs = [];

  const surfaceJob = (async () => {
    try {
      const [floor, wall, plaster, brick] = await Promise.all([
        surfaceSet('./assets/textures/old_wood_floor/old_wood_floor', 3.2, 3.0),
        surfaceSet('./assets/textures/decrepit_wallpaper/decrepit_wallpaper', 2.4, 1.2),
        surfaceSet('./assets/textures/painted_plaster_wall/painted_plaster_wall', 1.4, 1.4),
        surfaceSet('./assets/textures/brick_wall_04/brick_wall_04', 1.0, 1.0),
      ]);
      woodDiffuse = woodFloor('#9e6c44', '#744a2a', 7);
      woodDiffuse.wrapS = woodDiffuse.wrapT = THREE.RepeatWrapping;
      woodDiffuse.repeat.set(3, 3);

      const floorMat = pbr(floor, { metalness: 0.05 });
      const wallMat = pbr(wall, { color: 0xb7aa98, metalness: 0.02 });
      const trimMat = pbr(plaster, { color: 0x6b5340, roughness: 0.78, metalness: 0.04 });
      const hearthMat = pbr(plaster, { color: 0x5c5852, roughness: 0.88, metalness: 0.05 });
      const brickMat = pbr(brick, { color: 0xc2aa96, roughness: 0.9, metalness: 0.02 });

      addPlane(group, floorMat, 6.4, 5.9, -4.75, 0.012, 3.0, 0, -Math.PI / 2);
      // Merge the 7 living room wallpaper faces into 1 draw call (world-space UVs)
      mergedBoxes(group, wallMat, [
        [-7.915, 1.48, 3.0, 0.01, 2.95, 6.3],
        [-4.75, 1.48, 0.085, 6.3, 2.95, 0.01],
        [-1.585, 1.48, 3.0, 0.01, 2.95, 5.9],
        [-6.55, 1.48, 5.915, 2.7, 2.95, 0.01],
        [-2.7, 1.48, 5.915, 2.2, 2.95, 0.01],
        [-4.5, 0.425, 5.915, 1.4, 0.85, 0.01],
        [-4.5, 2.72, 5.915, 1.4, 0.55, 0.01],
      ], { worldUV: 0.4 });

      // All skirting, window trim, jambs, mullions & door trim in 1 draw call
      const skirtH = 0.14, skirtD = 0.035, trim = 0.085;
      mergedBoxes(group, trimMat, [
        [-7.88, skirtH / 2, 3.0, skirtD, skirtH, 5.8],
        [-4.75, skirtH / 2, 0.12, 6.2, skirtH, skirtD],
        [-1.62, skirtH / 2, 3.0, skirtD, skirtH, 5.8],
        [-6.55, skirtH / 2, 5.88, 2.7, skirtH, skirtD],
        [-2.7, skirtH / 2, 5.88, 2.2, skirtH, skirtD],
        [-4.5, skirtH / 2, 5.88, 1.42, skirtH, skirtD],
        [-5.2, 1.65, 5.87, trim, 1.72, 0.1],
        [-3.8, 1.65, 5.87, trim, 1.72, 0.1],
        [-4.5, 2.45, 5.87, 1.58, trim, 0.1],
        [-4.5, 0.85, 5.84, 1.64, 0.065, 0.18],
        [-5.2, 1.65, 6.06, 0.04, 1.62, 0.34],
        [-3.8, 1.65, 6.06, 0.04, 1.62, 0.34],
        [-4.5, 2.45, 6.06, 1.44, 0.04, 0.34],
        [-4.5, 0.85, 6.06, 1.44, 0.04, 0.34],
        [-4.5, 1.65, 6.0, 0.035, 1.56, 0.03],
        [-4.5, 1.65, 6.0, 1.36, 0.035, 0.03],
        [-1.58, 1.12, 2.36, 0.06, 2.24, 0.08],
        [-1.58, 1.12, 3.64, 0.06, 2.24, 0.08],
        [-1.58, 2.22, 3.0, 0.06, 0.08, 1.36],
      ]);

      // Moonlit night-sky backdrop outside beyond the front garden fence (z = 16.4)
      const skyMat = new THREE.MeshBasicMaterial({ map: nightSkyBackdrop(), fog: false, depthWrite: false });
      const skyPlane = addPlane(group, skyMat, 22, 11, -4.5, 4.4, 16.4, Math.PI);
      skyPlane.userData.outdoor = true;
      skyPlane.userData.noOcclude = true;

      // Bare silhouette tree trunks outside the window (1 draw call; fine branches are in nightSkyBackdrop)
      const treeMat = new THREE.MeshStandardMaterial({ color: 0x0d1118, roughness: 0.95 });
      const trees = mergedBoxes(group, treeMat, [
        [-6.2, 1.9, 10.8, 0.22, 3.8, 0.22],
        [-2.7, 1.7, 12.2, 0.20, 3.4, 0.20],
      ]);
      trees.userData.outdoor = true;

      // Thin glass pane
      const glass = new THREE.Mesh(
        new THREE.PlaneGeometry(1.36, 1.56),
        new THREE.MeshStandardMaterial({ color: 0x8aa0c0, transparent: true, opacity: 0.12, roughness: 0.08, metalness: 0.1, depthWrite: false })
      );
      glass.position.set(-4.5, 1.65, 6.02);
      glass.rotation.y = Math.PI;
      glass.userData.noOcclude = true;
      group.add(glass);

      // Faint moonlight pool cast onto the living room floor inside the window
      const poolMat = new THREE.MeshBasicMaterial({
        map: moonlightPool(),
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      const floorPool = addPlane(group, poolMat, 2.0, 2.2, -4.5, 0.017, 4.55, 0, -Math.PI / 2);
      floorPool.userData.noOcclude = true;
      floorPool.renderOrder = 1;

      // Fireplace: brick chimney breast, jambs, lintel & hearth border (1 draw call, uniform world UVs)
      const sootMat = new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.97, metalness: 0.02 });
      const ashMat = new THREE.MeshStandardMaterial({ color: 0x2c2927, roughness: 0.98, metalness: 0.0 });
      const charMat = new THREE.MeshStandardMaterial({ color: 0x100c0a, roughness: 0.95, metalness: 0.02 });
      const ironMat = new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.55, metalness: 0.72 });
      const mantelMat = pbr(plaster, { color: 0x7b5c43, roughness: 0.72, metalness: 0.04 });

      mergedBoxes(group, brickMat, [
        [-4.80, 2.12, 0.28, 1.56, 1.72, 0.36],
        [-5.45, 0.64, 0.34, 0.44, 1.12, 0.48],
        [-4.15, 0.64, 0.34, 0.44, 1.12, 0.48],
        [-4.80, 1.04, 0.34, 1.74, 0.32, 0.48],
        [-4.80, 0.025, 0.99, 2.02, 0.05, 0.05],
      ], { worldUV: 0.95 });

      mergedBoxes(group, sootMat, [
        [-4.80, 0.49, 0.14, 0.92, 0.80, 0.06],
        [-5.22, 0.49, 0.34, 0.05, 0.80, 0.38],
        [-4.38, 0.49, 0.34, 0.05, 0.80, 0.38],
        [-4.80, 0.87, 0.34, 0.90, 0.05, 0.38],
      ]);

      box(group, hearthMat, -4.80, 0.045, 0.56, 1.98, 0.09, 0.84);
      box(group, ashMat, -4.80, 0.105, 0.36, 0.72, 0.03, 0.30);

      const grateSpecs = [[-4.80, 0.16, 0.50, 0.62, 0.028, 0.022]];
      for (let gx = -5.06; gx <= -4.54; gx += 0.13) grateSpecs.push([gx, 0.155, 0.37, 0.018, 0.02, 0.26]);
      mergedBoxes(group, ironMat, grateSpecs);

      const addLog = (lx, ly, lz, len, rad, rx, ry, rz) => {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.1, len, 7), charMat);
        m.position.set(lx, ly, lz);
        m.rotation.set(rx, ry, rz);
        group.add(m);
      };
      addLog(-4.82, 0.21, 0.36, 0.54, 0.042, 0.1, 0.18, Math.PI / 2 + 0.08);
      addLog(-4.76, 0.25, 0.33, 0.46, 0.036, -0.15, -0.32, Math.PI / 2 - 0.14);
      addLog(-4.88, 0.23, 0.40, 0.38, 0.030, 0.22, 0.52, Math.PI / 2 + 0.22);

      mergedBoxes(group, mantelMat, [
        [-4.80, 1.24, 0.40, 1.98, 0.08, 0.60],
        [-4.80, 1.185, 0.37, 1.84, 0.04, 0.52],
        [-5.48, 1.10, 0.54, 0.11, 0.16, 0.12],
        [-4.12, 1.10, 0.54, 0.11, 0.16, 0.12],
      ]);

      step('surfaces', true);
    } catch (err) {
      console.warn('Living room surfaces failed', err);
      step('surfaces', false);
    }
  })();
  jobs.push(surfaceJob);

  const models = [
    { id: 'sofa', url: './assets/models/Sofa_01/Sofa_01_1k.gltf', pos: [-7.42, 0.0, 3.0], ry: Math.PI / 2 },
    {
      id: 'table',
      url: './assets/models/CoffeeTable_01/CoffeeTable_01_1k.gltf',
      pos: [-5.55, 0.0, 3.0],
      ry: Math.PI / 2,
      needsWood: true,
      opts: { color: 0xffffff, roughness: 0.62, metalness: 0.04 },
    },
    {
      id: 'sideboard',
      url: './assets/models/ClassicConsole_01/ClassicConsole_01_1k.gltf',
      pos: [-4.5, 0.0, 5.42],
      ry: Math.PI,
      opts: { color: 0xd8c2ac, roughness: 0.70, metalness: 0.05 },
    },
    { id: 'clock', url: './assets/models/vintage_grandfather_clock_01/vintage_grandfather_clock_01_1k.gltf', pos: [-6.85, 0.12, 0.48], ry: 0 },
    { id: 'frameA', url: './assets/models/fancy_picture_frame_01/fancy_picture_frame_01_1k.gltf', pos: [-7.88, 1.85, 4.6], ry: Math.PI / 2 },
    { id: 'frameB', url: './assets/models/fancy_picture_frame_01/fancy_picture_frame_01_1k.gltf', pos: [-7.88, 1.85, 1.5], ry: Math.PI / 2 },
  ];
  for (const spec of models) {
    jobs.push((async () => {
      try {
        const gltf = await loadGLTF(spec.url);
        if (spec.needsWood) await surfaceJob;
        const opts = spec.needsWood && woodDiffuse ? { ...spec.opts, overrideMap: woodDiffuse } : spec.opts;
        const obj = prepareModel(gltf, opts);
        place(group, obj, ...spec.pos, spec.ry);
        step(spec.id, true);
      } catch (err) {
        console.warn('Living room model failed', spec.id, err);
        step(spec.id, false);
      }
    })());
  }

  await Promise.all(jobs);
  return { group, status };
}

// Reworked gaunt shadowy figure built on the CC0 Quaternius humanoid base.
// Original head vertices are collapsed into the neck so only the single gaunt, bowed,
// sunken-eyed head with draped dark hair is visible.
export async function loadFigureModel() {
  const gltf = await loadGLTF('./assets/models/figure/Male_Standing.glb');
  const container = new THREE.Group();
  container.name = 'gauntFigure';

  const base = prepareModel(gltf);
  base.scale.set(0.78, 1.13, 0.70);
  base.rotation.set(0.045, 0, 0.025);
  const shadowMat = new THREE.MeshStandardMaterial({ color: 0x07060a, roughness: 0.96, metalness: 0.02 });
  base.traverse((o) => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone();
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) > 1.44) {
        pos.setXYZ(i, pos.getX(i) * 0.3, 1.42, pos.getZ(i) * 0.3);
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    o.geometry = geo;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    o.material = Array.isArray(o.material) ? mats.map(() => shadowMat) : shadowMat;
  });
  container.add(base);

  const clothTex = tatteredCloth();
  const shroudMat = new THREE.MeshStandardMaterial({
    map: clothTex,
    color: 0x141318,
    transparent: true,
    alphaTest: 0.35,
    roughness: 0.96,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.25, 1.36, 12, 1, true), shroudMat);
  shroud.position.set(0, 1.00, 0.015);
  shroud.scale.set(1.0, 1, 0.66);
  shroud.rotation.set(0.05, 0, 0.025);
  container.add(shroud);

  const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.195, 0.26, 10, 1, true), shadowMat);
  cowl.position.set(0.005, 1.64, 0.025);
  cowl.scale.set(1.02, 1, 0.72);
  cowl.rotation.set(0.10, 0, 0.03);
  container.add(cowl);

  const headGroup = new THREE.Group();
  headGroup.name = 'gauntHead';
  headGroup.position.set(0.01, 1.80, 0.065);
  headGroup.rotation.set(0.14, 0, -0.15);

  const faceMat = new THREE.MeshStandardMaterial({
    map: gauntFace(),
    roughness: 0.88,
    metalness: 0.0,
  });
  const headGeo = new THREE.SphereGeometry(0.108, 18, 14);
  headGeo.scale(0.84, 1.24, 0.94);
  const headMesh = new THREE.Mesh(headGeo, faceMat);
  headMesh.rotation.y = -Math.PI / 2;
  headGroup.add(headMesh);

  const hairMat = new THREE.MeshStandardMaterial({
    map: clothTex,
    color: 0x0b0a0e,
    transparent: true,
    alphaTest: 0.3,
    roughness: 0.96,
    side: THREE.DoubleSide,
  });
  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.112, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.44), shadowMat);
  crown.scale.set(0.88, 1.25, 0.99);
  crown.position.set(0, 0.008, -0.010);
  headGroup.add(crown);

  // Curved dark hair drape hugging back & sides of head, leaving the gaunt face open at +Z
  const hairDrape = new THREE.Mesh(
    new THREE.CylinderGeometry(0.102, 0.138, 0.48, 14, 1, true, Math.PI * 0.28, Math.PI * 1.44),
    hairMat
  );
  hairDrape.position.set(0, -0.14, -0.012);
  hairDrape.scale.set(0.92, 1, 0.96);
  headGroup.add(hairDrape);

  container.add(headGroup);
  container.userData.headPart = headGroup;
  return container;
}

export function animateFigure(fig, time) {
  if (!fig || !fig.visible) return;
  const head = fig.getObjectByName('gauntHead');
  if (!head) return;
  const sway = Math.sin(time * 1.15) * 0.035;
  const twitch = Math.sin(time * 0.47) > 0.92 ? Math.sin(time * 9.0) * 0.06 : 0;
  head.rotation.z = -0.15 + sway + twitch;
  head.rotation.x = 0.14 + Math.sin(time * 0.8) * 0.03;
}
