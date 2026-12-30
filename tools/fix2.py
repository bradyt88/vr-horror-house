
p='src/rooms.js'
s=open(p).read()
old_start = s.index("  // flowing blood on the stairs (up stairs), hidden until later stage")
old_end = s.index("  root.add(flow2);") + len("  root.add(flow2);")
new = '''  // flowing blood down the stairs, hidden until later warning stage.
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
    root.add(m);
    return m;
  };
  const flow = stairFlow(0.3, 1.45, 4.8, -0.4, U, G, 16);          // from upper landing down to hall
  const flow2 = stairFlow(-7.7, -6.2, -0.8, -5.4, G, S, 15);       // cellar stairs
  flow2.material.map.repeat.set(1, 1);'''
s = s[:old_start] + new + s[old_end:]
open(p,'w').write(s)
print('ok')
