// Stick / keyboard locomotion with wall collision and floor following.
// The player rig (feet position) is moved; the headset/camera stays a child of the rig.
import * as THREE from 'three';

export class Movement {
  constructor(world, opts = {}) {
    this.world = world; // { colliders, surfaces, doors }
    this.radius = opts.radius ?? 0.26;
    this.speed = opts.speed ?? 2.3;
    this.position = new THREE.Vector3(0, 0, 0); // feet
    this.yaw = 0;           // rig yaw
    this.stepUp = 0.45;
    this.snapAngle = THREE.MathUtils.degToRad(opts.snapDegrees ?? 30);
    this.snapArmed = true;
    this.moved = 0;         // distance moved since last footstep query
    this.enabled = true;
  }

  teleport(x, y, z, yawDeg = null) {
    this.position.set(x, y, z);
    if (yawDeg !== null) this.yaw = THREE.MathUtils.degToRad(yawDeg);
    const h = this.floorHeight(x, z, y, true);
    if (h !== null) this.position.y = h;
  }

  /** Height of the walkable surface at (x,z) closest to currentY. */
  floorHeight(x, z, currentY, any = false) {
    let best = null, bestD = Infinity;
    const e = 0.02;
    for (const s of this.world.surfaces) {
      if (x < s.minX - e || x > s.maxX + e || z < s.minZ - e || z > s.maxZ + e) continue;
      let h;
      if (s.ramp) {
        const a = s.ramp.axis === 'z' ? z : x;
        const t = THREE.MathUtils.clamp((a - s.ramp.a0) / (s.ramp.a1 - s.ramp.a0), 0, 1);
        h = s.ramp.h0 + (s.ramp.h1 - s.ramp.h0) * t;
      } else h = s.y;
      if (!any && h > currentY + this.stepUp) continue;
      const d = Math.abs(h - currentY);
      if (d < bestD) { bestD = d; best = h; }
    }
    return best;
  }

  blocked(x, z, feetY) {
    const r = this.radius;
    const bodyLow = feetY + 0.35, bodyHigh = feetY + 1.7;
    for (const c of this.world.colliders) {
      if (c.door && c.door.open) continue;
      if (c.maxY < bodyLow || c.minY > bodyHigh) continue;
      const cx = THREE.MathUtils.clamp(x, c.minX, c.maxX);
      const cz = THREE.MathUtils.clamp(z, c.minZ, c.maxZ);
      const dx = x - cx, dz = z - cz;
      if (dx * dx + dz * dz < r * r) return true;
    }
    return false;
  }

  /**
   * move: {x, y} stick axes, x right+, y forward is negative (xr-standard).
   * headYaw: world yaw of the head (for movement direction).
   * turn: right stick x.
   */
  update(dt, move, headYaw, turn, rig) {
    if (!this.enabled) { this.applySnap(turn, rig); return; }
    // snap turning
    this.applySnap(turn, rig);

    let mx = move.x, my = move.y;
    const mag = Math.hypot(mx, my);
    if (mag < 0.15) return;
    const scale = Math.min(1, mag);
    mx /= mag; my /= mag;
    // forward vector from head yaw: three.js camera looks down -Z when yaw=0
    const fx = -Math.sin(headYaw), fz = -Math.cos(headYaw);
    const rx = Math.cos(headYaw), rz = -Math.sin(headYaw);
    const fwd = -my;
    const dx = (fx * fwd + rx * mx) * scale * this.speed * dt;
    const dz = (fz * fwd + rz * mx) * scale * this.speed * dt;
    // sub-step so a slow frame cannot tunnel through thin walls
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.12));
    for (let i = 0; i < steps; i++) this.tryMove(dx / steps, dz / steps);
  }

  applySnap(turn, rig) {
    if (Math.abs(turn) < 0.3) { this.snapArmed = true; return; }
    if (!this.snapArmed || Math.abs(turn) < 0.7) return;
    this.snapArmed = false;
    this.snapTurn(turn > 0 ? -this.snapAngle : this.snapAngle, rig);
  }

  /** Rotate the rig around the head so the view turns in place. */
  snapTurn(angle, rig, headWorldPos = null) {
    const pivot = headWorldPos || this._pivot || new THREE.Vector3();
    if (!headWorldPos && rig.userData.head) rig.userData.head.getWorldPosition(pivot);
    else if (!headWorldPos) pivot.copy(rig.position);
    const ox = rig.position.x - pivot.x, oz = rig.position.z - pivot.z;
    const c = Math.cos(angle), s = Math.sin(angle);
    rig.position.x = pivot.x + ox * c + oz * s;
    rig.position.z = pivot.z - ox * s + oz * c;
    rig.rotation.y += angle;
    this.yaw = rig.rotation.y;
    this.position.copy(rig.position);
  }

  tryMove(dx, dz) {
    const p = this.position;
    const before = p.clone();
    // axis separated sliding
    const attempt = (nx, nz) => {
      if (this.blocked(nx, nz, p.y)) return false;
      const h = this.floorHeight(nx, nz, p.y);
      if (h === null) return false;
      p.set(nx, h, nz);
      return true;
    };
    if (!attempt(p.x + dx, p.z + dz)) {
      const okX = attempt(p.x + dx, p.z);
      if (!okX) attempt(p.x, p.z + dz);
      else attempt(p.x, p.z + dz);
    }
    this.moved += Math.hypot(p.x - before.x, p.z - before.z);
  }
}
