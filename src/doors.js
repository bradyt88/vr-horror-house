// Door interaction and animation.
import * as THREE from 'three';

export class DoorSystem {
  constructor(doors, audio) {
    this.doors = doors;
    this.audio = audio;
    this.byId = new Map(doors.map((d) => [d.id, d]));
  }

  get(id) { return this.byId.get(id); }

  center(d) {
    return d.axis === 'x'
      ? new THREE.Vector3((d.a0 + d.a1) / 2, d.y0 + 1.1, d.fixed)
      : new THREE.Vector3(d.fixed, d.y0 + 1.1, (d.a0 + d.a1) / 2);
  }

  /**
   * Try to toggle a door. Returns 'opened' | 'closed' | 'locked'.
   * canUnlock(door) lets the game decide whether a locked door may open (e.g. player holds the key).
   */
  toggle(d, canUnlock) {
    const pos = this.center(d);
    if (d.locked && !d.open) {
      if (canUnlock && canUnlock(d)) {
        d.locked = false;
        d.open = true; d.target = 1;
        this.audio?.play('unlock', { position: pos.toArray() });
        return 'unlocked';
      }
      this.audio?.play('locked', { position: pos.toArray() });
      return 'locked';
    }
    d.open = !d.open;
    d.target = d.open ? 1 : 0;
    this.audio?.play('door', { position: pos.toArray(), close: !d.open });
    return d.open ? 'opened' : 'closed';
  }

  /** Force a door state (used by scares). */
  setOpen(d, open, silent = false) {
    if (d.locked && open) return;
    if (d.open === open) return;
    d.open = open; d.target = open ? 1 : 0;
    if (!silent) this.audio?.play('door', { position: this.center(d).toArray(), close: !open });
  }

  update(dt) {
    for (const d of this.doors) {
      if (Math.abs(d.angle - d.target) < 0.001) { d.angle = d.target; continue; }
      const speed = 3.2;
      d.angle += Math.sign(d.target - d.angle) * Math.min(Math.abs(d.target - d.angle), speed * dt);
      const axisSign = d.axis === 'x' ? 1 : -1;
      d.pivot.rotation.y = -d.swing * d.dir * d.angle * Math.PI * 0.52 * axisSign;
    }
  }

  reset() {
    for (const d of this.doors) {
      d.open = !!d.initialOpen;
      d.target = d.open ? 1 : 0;
      d.angle = d.target;
      d.locked = !!d.initialLocked;
      const axisSign = d.axis === 'x' ? 1 : -1;
      d.pivot.rotation.y = -d.swing * d.dir * d.angle * Math.PI * 0.52 * axisSign;
    }
  }
}
