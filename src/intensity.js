// Scare / intensity manager.
//
// Phases:
//   calm   - before the riddle. Only a couple of very subtle events.
//   hunt   - after the riddle. Timer runs toward possession (default 300 s).
// Warning stages escalate from halfway (default 150 s): stage 1 at 50%,
// stage 2 at 70%, stage 3 at 85%. Possession at 100%.
//
// Scare events are data in SCARES; each has a minimum stage and a weight.
import * as THREE from 'three';

export const DEFAULT_TIMING = {
  possessionSeconds: 300,
  warningFractions: [0.5, 0.7, 0.85],
};

export class IntensityManager {
  constructor(game, timing = {}) {
    this.game = game;
    this.timing = { ...DEFAULT_TIMING, ...timing };
    this.reset();
  }

  reset() {
    this.phase = 'calm';
    this.elapsed = 0;          // seconds since the riddle
    this.stage = 0;
    this.timeScale = 1;
    this.nextScare = 0;
    this.calmEvents = 0;
    this.calmTimer = 45;
    this.shift = null;         // active mind-trick {t, duration}
    this.nextShift = 0;
    this.flash = null;
    this.figure = null;
    this.silenceDone = false;
    this.bloodLevel = 0;
  }

  startHunt() {
    this.phase = 'hunt';
    this.elapsed = 0;
    this.stage = 0;
    this.nextScare = 12;
    this.nextShift = 22;
    this.game.setBlood(1);
  }

  get duration() { return this.timing.possessionSeconds; }
  get remaining() { return Math.max(0, this.duration - this.elapsed); }
  get progress() { return Math.min(1, this.elapsed / this.duration); }

  /** 0..1 tension value for audio/visuals */
  get tension() {
    if (this.phase === 'calm') return 0.08 + this.game.tasks.completedCount * 0.05;
    if (this.phase !== 'hunt') return this.phase === 'possession' ? 1 : 0.1;
    return 0.3 + this.progress * 0.7;
  }

  update(dt) {
    const g = this.game;
    dt *= this.timeScale;
    this.updateEffects(dt);
    if (g.state !== 'playing') return;

    if (this.phase === 'calm') {
      // sparse, subtle: at most two quiet events before the riddle
      this.calmTimer -= dt;
      if (this.calmTimer <= 0 && this.calmEvents < 2) {
        this.calmEvents++;
        this.calmTimer = 70;
        if (this.calmEvents === 1) g.audio.play('knock', { position: this.behind(4), count: 2, volume: 0.35 });
        else g.audio.play('scrape', { position: this.above(3), duration: 1.6 });
      }
      return;
    }
    if (this.phase !== 'hunt') return;

    this.elapsed += dt;
    const p = this.progress;
    const wf = this.timing.warningFractions;
    let stage = 0;
    if (p >= wf[2]) stage = 3; else if (p >= wf[1]) stage = 2; else if (p >= wf[0]) stage = 1;
    if (stage > this.stage) {
      this.stage = stage;
      g.onWarning(stage);
    }
    if (stage >= 2) g.setBlood(2);

    // silence drop once, shortly before the first warning
    if (!this.silenceDone && p >= wf[0] - 0.06) {
      this.silenceDone = true;
      g.audio.silenceDrop(3.5);
    }

    if (p >= 1) { g.startPossession(); return; }

    this.nextScare -= dt;
    if (this.nextScare <= 0) {
      this.triggerScare();
      const base = [26, 19, 14, 10][this.stage];
      this.nextScare = base * (0.75 + Math.random() * 0.5);
    }
    this.nextShift -= dt;
    if (this.nextShift <= 0) {
      this.startShift(5 + Math.random() * 5);
      const base = [55, 42, 34, 26][this.stage];
      this.nextShift = base * (0.8 + Math.random() * 0.4);
    }
  }

  behind(dist = 2) {
    const g = this.game;
    const f = g.headForward();
    const h = g.headPosition();
    return [h.x - f.x * dist, h.y, h.z - f.z * dist];
  }
  above(dist = 2) {
    const h = this.game.headPosition();
    return [h.x, h.y + dist, h.z];
  }

  triggerScare(forceType = null) {
    const g = this.game;
    const options = [
      { type: 'behind_steps', min: 0, w: 3 },
      { type: 'whisper', min: 0, w: 3 },
      { type: 'knock', min: 0, w: 2 },
      { type: 'impact', min: 0, w: 2 },
      { type: 'door_slam', min: 0, w: 2 },
      { type: 'figure_door', min: 1, w: 3 },
      { type: 'breath_behind', min: 1, w: 2 },
      { type: 'gore_flash', min: 1, w: 2 },
      { type: 'flicker', min: 0, w: 2 },
      { type: 'above', min: 2, w: 2 },
      { type: 'gore_linger', min: 2, w: 2 },
      { type: 'figure_behind', min: 3, w: 3 },
    ].filter((o) => o.min <= this.stage);
    let pick = forceType;
    if (!pick) {
      let total = options.reduce((s, o) => s + o.w, 0);
      let r = Math.random() * total;
      for (const o of options) { r -= o.w; if (r <= 0) { pick = o.type; break; } }
    }
    this.lastScare = pick;
    const head = g.headPosition();
    switch (pick) {
      case 'behind_steps': g.audio.play('steps_behind', { position: this.behind(3.5), count: 4 }); break;
      case 'whisper': {
        const side = Math.random() < 0.5 ? 1 : -1;
        const f = g.headForward();
        g.audio.play('whisper', { position: [head.x + f.z * side * 1.2, head.y, head.z - f.x * side * 1.2] });
        break;
      }
      case 'knock': g.audio.play('knock', { position: this.randomWallPoint(), count: 3 }); break;
      case 'impact': g.audio.play('impact', { position: this.behind(5), volume: 0.9 }); g.shake(0.4); break;
      case 'door_slam': {
        const d = g.nearestDoor(8);
        if (d) { g.doors.setOpen(d, false, true); g.audio.play('impact', { position: g.doors.center(d).toArray(), volume: 0.8 }); }
        else g.audio.play('impact', { position: this.behind(4) });
        break;
      }
      case 'figure_door': g.showFigure('door', 1.6); g.audio.play('whisper', { volume: 0.6 }); break;
      case 'breath_behind': g.audio.play('breath', { position: this.behind(0.8), volume: 1 }); break;
      case 'gore_flash': g.goreFlash(0.28); break;
      case 'flicker': g.flashlight.flicker = 2.5; g.audio.play('click', { volume: 0.3 }); break;
      case 'above': g.audio.play('steps_behind', { position: this.above(2.5), count: 5 }); break;
      case 'gore_linger': g.goreFlash(2.2, true); break;
      case 'figure_behind': g.showFigure('behind', 0.1); g.audio.play('breath', { position: this.behind(1), volume: 1 }); break;
    }
    return pick;
  }

  randomWallPoint() {
    const h = this.game.headPosition();
    const a = Math.random() * Math.PI * 2;
    return [h.x + Math.cos(a) * 4, h.y, h.z + Math.sin(a) * 4];
  }

  startShift(duration = 7) {
    if (this.shift) return;
    this.shift = { t: 0, duration };
    this.game.setCorrupted(true);
    this.game.audio.play('scrape', { duration: 1.2 });
  }

  endShift() {
    if (!this.shift) return;
    this.shift = null;
    this.game.setCorrupted(false);
    this.game.audio.play('impact', { volume: 0.5 });
  }

  updateEffects(dt) {
    if (this.shift) {
      this.shift.t += dt;
      if (this.shift.t >= this.shift.duration) this.endShift();
    }
  }
}
