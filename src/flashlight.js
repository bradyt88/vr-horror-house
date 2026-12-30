// Pick-up flashlight. One spotlight, no shadows (Quest performance).
import * as THREE from 'three';
import { flashlightCookie } from './textures.js';

export class Flashlight {
  constructor(scene, world, audio) {
    this.scene = scene;
    this.world = world;
    this.audio = audio;
    this.group = world.flashlight;
    this.home = { pos: this.group.position.clone(), rot: this.group.rotation.clone(), parent: this.group.parent };
    this.held = false;
    this.on = true;
    this.flicker = 0;       // seconds of flicker remaining
    this.forcedOff = 0;     // seconds forced off
    this.light = new THREE.SpotLight(0xffe6b8, 0, 16, 0.48, 0.45, 1.3);
    this.light.map = flashlightCookie();
    this.light.castShadow = false;
    this.target = new THREE.Object3D();
    scene.add(this.light, this.target);
    this.light.target = this.target;
    this.holder = null;
  }

  pickUp(holder) {
    if (this.held) return;
    this.held = true;
    this.holder = holder;
    holder.add(this.group);
    this.group.position.set(0, 0, -0.05);
    this.group.rotation.set(0, 0, 0);
    this.world.flGlow.visible = false;
    this.on = true;
    this.audio?.play('pickup');
  }

  toggle() {
    if (!this.held) return false;
    this.on = !this.on;
    this.audio?.play('click');
    return true;
  }

  setHolder(holder) {
    if (!this.held) return;
    this.holder = holder;
    holder.add(this.group);
    this.group.position.set(0, 0, -0.05);
    this.group.rotation.set(0, 0, 0);
  }

  update(dt, time) {
    let intensity = 0;
    if (this.held && this.on) {
      intensity = 28;
      if (this.forcedOff > 0) { this.forcedOff -= dt; intensity = 0; }
      else if (this.flicker > 0) {
        this.flicker -= dt;
        // gentle flicker: dips, never a rapid strobe (changes at most ~6 times a second, and only dims)
        const n = Math.sin(time * 31) * Math.sin(time * 17.3);
        intensity *= n > 0.2 ? 1 : 0.25;
      }
    }
    this.light.intensity += (intensity - this.light.intensity) * Math.min(1, dt * 20);
    this.group.getWorldPosition(this.light.position);
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.group.getWorldQuaternion(new THREE.Quaternion()));
    this.light.position.addScaledVector(dir, 0.18);
    this.target.position.copy(this.light.position).addScaledVector(dir, 5);
  }

  reset() {
    this.held = false;
    this.on = true;
    this.flicker = 0; this.forcedOff = 0;
    this.home.parent.add(this.group);
    this.group.position.copy(this.home.pos);
    this.group.rotation.copy(this.home.rot);
    this.world.flGlow.visible = true;
    this.light.intensity = 0;
  }
}
