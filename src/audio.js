// Procedural spatial audio (Web Audio API).
//
// Every sound is played by name through play(name, opts). Version 1 registers
// procedural generators only. Later, file-based sounds (Suno tracks, free SFX)
// can be added without touching game code:
//
//   await audio.load('whisper', './assets/audio/whisper.mp3');   // registers a buffer
//   audio.play('whisper', { position: [x, y, z] });
//
// A loaded buffer takes priority over a procedural generator with the same name.
// Use audio.loop('name') for looping ambience / music beds.

export class AudioSystem {
  constructor() {
    this.ctx = null;
    this.buffers = new Map();     // name -> AudioBuffer (file based)
    this.generators = new Map();  // name -> (audio, opts) => void
    this.loops = new Map();
    this.intensity = 0;           // 0..1 overall tension
    this.stage = 0;               // warning stage 0..3
    this.hunt = false;            // true after the riddle
    this.silenced = false;
    this.enabled = true;
    this.pendingSteps = new Set();
    this.stepGeneration = 0;
    this.registerProcedural();
  }

  cancelPendingSteps() {
    this.stepGeneration++;
    for (const id of this.pendingSteps) clearTimeout(id);
    this.pendingSteps.clear();
  }

  /** Must be called from a user gesture. */
  async start() {
    if (this.ctx) { if (this.ctx.state !== 'running') await this.ctx.resume(); return; }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    // gentle limiter so stacked impacts never clip harshly
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -10;
    this.comp.ratio.value = 6;
    this.master.connect(this.comp).connect(ctx.destination);

    // ambience bus (ducked by silence drops)
    this.ambience = ctx.createGain();
    this.ambience.gain.value = 1;
    this.ambience.connect(this.master);

    this.noiseBuffer = this.makeNoise(3);
    this.buildDrones();
    if (ctx.state !== 'running') await ctx.resume();
  }

  get ready() { return !!this.ctx; }

  makeNoise(seconds) {
    const ctx = this.ctx;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      last = last * 0.6 + w * 0.4; // slightly brown
      d[i] = w * 0.7 + last * 0.6;
    }
    return buf;
  }

  noiseSource(loop = false) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuffer;
    s.loop = loop;
    return s;
  }

  /** Resume after the tab or headset sleeps. Safe to call any time. */
  async resume() {
    if (this.ctx && this.ctx.state !== 'running') {
      try { await this.ctx.resume(); } catch (e) { /* gesture may be required */ }
    }
  }

  /** Output node for a sound: panner if positioned, otherwise straight to master. */
  out(opts = {}, bus = null) {
    const ctx = this.ctx;
    const dest = bus || this.master;
    const g = ctx.createGain();
    g.gain.value = opts.volume ?? 1;
    if (opts.position) {
      const p = ctx.createPanner();
      p.panningModel = 'HRTF';
      p.distanceModel = 'inverse';
      p.refDistance = opts.refDistance ?? 1.2;
      p.maxDistance = 40;
      p.rolloffFactor = opts.rolloff ?? 1.1;
      const [x, y, z] = opts.position;
      if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; }
      else p.setPosition(x, y, z);
      g.connect(p).connect(dest);
      g.panner = p;
    } else {
      g.connect(dest);
    }
    return g;
  }

  setListener(pos, forward, up) {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    const t = this.ctx.currentTime;
    if (l.positionX) {
      l.positionX.setTargetAtTime(pos.x, t, 0.02);
      l.positionY.setTargetAtTime(pos.y, t, 0.02);
      l.positionZ.setTargetAtTime(pos.z, t, 0.02);
      l.forwardX.setTargetAtTime(forward.x, t, 0.02);
      l.forwardY.setTargetAtTime(forward.y, t, 0.02);
      l.forwardZ.setTargetAtTime(forward.z, t, 0.02);
      l.upX.setTargetAtTime(up.x, t, 0.02);
      l.upY.setTargetAtTime(up.y, t, 0.02);
      l.upZ.setTargetAtTime(up.z, t, 0.02);
    } else {
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
    }
  }

  // ---------------- public API ----------------

  async load(name, url) {
    if (!this.ctx) throw new Error('Audio not started');
    const res = await fetch(url);
    const arr = await res.arrayBuffer();
    const buf = await this.ctx.decodeAudioData(arr);
    this.buffers.set(name, buf);
    return buf;
  }

  register(name, generator) { this.generators.set(name, generator); }

  play(name, opts = {}) {
    if (!this.ctx || !this.enabled) return null;
    if (this.buffers.has(name)) return this.playBuffer(this.buffers.get(name), opts);
    const gen = this.generators.get(name);
    if (!gen) { console.warn('Unknown sound', name); return null; }
    return gen(this, opts);
  }

  playBuffer(buf, opts) {
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = !!opts.loop;
    src.playbackRate.value = opts.rate ?? 1;
    src.connect(this.out(opts, opts.ambience ? this.ambience : null));
    src.start(this.ctx.currentTime + (opts.delay || 0));
    return src;
  }

  /** Start a looping sound (file or procedural). Returns a handle with stop(). */
  loop(name, opts = {}) {
    if (!this.ctx) return { stop() {} };
    if (this.loops.has(name) && !opts.allowMultiple) return this.loops.get(name);
    let handle;
    if (this.buffers.has(name)) {
      const src = this.playBuffer(this.buffers.get(name), { ...opts, loop: true });
      handle = { stop: () => { try { src.stop(); } catch (e) {} } };
    } else if (name === 'drone') {
      handle = { stop: () => {} }; // drones run permanently, controlled by intensity
    } else {
      const gen = this.generators.get(name + ':loop');
      handle = gen ? gen(this, opts) : { stop() {} };
    }
    this.loops.set(name, handle);
    return handle;
  }

  stopLoop(name) {
    const h = this.loops.get(name);
    if (h) { h.stop(); this.loops.delete(name); }
  }

  /** intensity 0..1, stage 0..3, hunt flag */
  setIntensity(intensity, stage, hunt) {
    this.intensity = intensity;
    this.stage = stage;
    this.hunt = hunt;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // drone layers fade in with intensity
    this.droneGains.forEach((g, i) => {
      const targets = [
        0.16 + intensity * 0.1,            // low bed
        0.02 + intensity * 0.12,           // detuned mid
        hunt ? 0.03 + intensity * 0.12 : 0, // high dissonant
      ];
      g.gain.setTargetAtTime(targets[i], t, 1.5);
    });
    this.droneFilter.frequency.setTargetAtTime(180 + intensity * 700, t, 1.5);
  }

  /** Complete silence drop, then ambience creeps back. */
  silenceDrop(seconds = 3) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const g = this.ambience.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(0.0001, t, 0.05);
    g.setTargetAtTime(1, t + seconds, 0.8);
    this.silenced = true;
    setTimeout(() => { this.silenced = false; }, seconds * 1000);
  }

  setMasterVolume(v) { if (this.master) this.master.gain.value = v; }

  // ---------------- ambience ----------------

  buildDrones() {
    const ctx = this.ctx;
    this.droneGains = [];
    this.droneFilter = ctx.createBiquadFilter();
    this.droneFilter.type = 'lowpass';
    this.droneFilter.frequency.value = 200;
    this.droneFilter.connect(this.ambience);

    const layers = [
      [{ f: 41, type: 'sine' }, { f: 41.7, type: 'sine' }, { f: 82.3, type: 'triangle', g: 0.25 }],
      [{ f: 110, type: 'sawtooth', g: 0.25 }, { f: 116.5, type: 'sawtooth', g: 0.25 }, { f: 55, type: 'sine' }],
      [{ f: 622, type: 'sine', g: 0.3 }, { f: 659, type: 'sine', g: 0.3 }, { f: 311, type: 'triangle', g: 0.2 }],
    ];
    layers.forEach((defs, i) => {
      const g = ctx.createGain();
      g.gain.value = i === 0 ? 0.16 : 0.0;
      g.connect(i === 2 ? this.ambience : this.droneFilter);
      for (const d of defs) {
        const o = ctx.createOscillator();
        o.type = d.type; o.frequency.value = d.f;
        const og = ctx.createGain(); og.gain.value = d.g ?? 1;
        o.connect(og).connect(g);
        o.start();
      }
      // slow amplitude drift
      // drift multiplies the layer gain instead of adding to it, so a layer at 0 stays silent
      const mod = ctx.createGain();
      mod.gain.value = 1;
      g.disconnect();
      g.connect(mod).connect(i === 2 ? this.ambience : this.droneFilter);
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.05 + i * 0.037;
      const lfoG = ctx.createGain(); lfoG.gain.value = 0.28;
      lfo.connect(lfoG).connect(mod.gain);
      lfo.start();
      this.droneGains.push(g);
    });

    // wind: filtered noise, always faint
    const wind = this.noiseSource(true);
    const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 380; wf.Q.value = 0.6;
    const wg = ctx.createGain(); wg.gain.value = 0.05;
    wind.connect(wf).connect(wg).connect(this.ambience);
    wind.start();
    const wlfo = ctx.createOscillator(); wlfo.frequency.value = 0.08;
    const wlfoG = ctx.createGain(); wlfoG.gain.value = 0.035;
    wlfo.connect(wlfoG).connect(wg.gain); wlfo.start();

    // heartbeat / pulse scheduler, tempo linked to intensity
    this.nextPulse = ctx.currentTime + 2;
    this.pulseTimer = setInterval(() => this.schedulePulses(), 200);
  }

  schedulePulses() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const active = this.hunt || this.intensity > 0.3;
    if (this.nextPulse < ctx.currentTime) this.nextPulse = ctx.currentTime + 0.1;
    while (this.nextPulse < ctx.currentTime + 0.4) {
      if (active && !this.ended) {
        const vol = 0.25 + this.intensity * 0.7;
        this.heartbeat(this.nextPulse, vol);
      }
      // 1.25 s between beats at low tension, down to ~0.42 s near possession
      const interval = this.hunt ? 1.2 - this.intensity * 0.78 : 1.6;
      this.nextPulse += Math.max(0.4, interval);
    }
  }

  heartbeat(time, vol) {
    const ctx = this.ctx;
    for (const [dt, v] of [[0, 1], [0.16, 0.6]]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(58, time + dt);
      o.frequency.exponentialRampToValueAtTime(36, time + dt + 0.14);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, time + dt);
      g.gain.exponentialRampToValueAtTime(vol * v, time + dt + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, time + dt + 0.2);
      o.connect(g).connect(this.ambience);
      o.start(time + dt); o.stop(time + dt + 0.25);
    }
  }

  // ---------------- procedural generators ----------------

  env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  registerProcedural() {
    const R = (name, fn) => this.generators.set(name, fn);

    R('footstep', (a, o) => {
      const ctx = a.ctx, t = ctx.currentTime;
      const src = a.noiseSource();
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.surface === 'grass' ? 900 : 420 + Math.random() * 200;
      const g = ctx.createGain();
      a.env(g, t, 0.005, 0.25 * (o.volume ?? 1), 0.12);
      src.connect(f).connect(g).connect(a.out(o));
      src.start(t); src.stop(t + 0.2);
      if (o.surface !== 'grass') { // wooden knock
        const osc = ctx.createOscillator(); osc.type = 'sine';
        osc.frequency.setValueAtTime(110 + Math.random() * 30, t);
        osc.frequency.exponentialRampToValueAtTime(60, t + 0.1);
        const og = ctx.createGain(); a.env(og, t, 0.004, 0.18, 0.1);
        osc.connect(og).connect(a.out(o)); osc.start(t); osc.stop(t + 0.15);
      }
    });

    R('door', (a, o) => { // creak
      const ctx = a.ctx, t = ctx.currentTime;
      const out = a.out(o);
      const dur = o.close ? 0.5 : 0.9;
      const osc = ctx.createOscillator(); osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(o.close ? 180 : 120, t);
      const steps = 14;
      for (let i = 0; i < steps; i++) {
        osc.frequency.linearRampToValueAtTime((o.close ? 150 : 120) + Math.random() * 160, t + (i / steps) * dur);
      }
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 4;
      const g = ctx.createGain(); a.env(g, t, 0.05, 0.18, dur);
      osc.connect(f).connect(g).connect(out);
      osc.start(t); osc.stop(t + dur + 0.1);
      if (o.close) a.generators.get('thud')(a, { ...o, delay: dur * 0.9, volume: 0.6 });
    });

    R('thud', (a, o) => {
      const ctx = a.ctx, t = ctx.currentTime + (o.delay || 0);
      const osc = ctx.createOscillator(); osc.type = 'sine';
      osc.frequency.setValueAtTime(90, t); osc.frequency.exponentialRampToValueAtTime(40, t + 0.18);
      const g = ctx.createGain(); a.env(g, t, 0.005, 0.6 * (o.volume ?? 1), 0.25);
      osc.connect(g).connect(a.out(o)); osc.start(t); osc.stop(t + 0.3);
    });

    R('locked', (a, o) => { // rattle
      const ctx = a.ctx;
      for (let i = 0; i < 3; i++) {
        const t = ctx.currentTime + i * 0.09;
        const src = a.noiseSource();
        const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 2;
        const g = ctx.createGain(); a.env(g, t, 0.003, 0.25, 0.05);
        src.connect(f).connect(g).connect(a.out(o)); src.start(t); src.stop(t + 0.08);
      }
    });

    R('pickup', (a, o) => {
      const ctx = a.ctx, t = ctx.currentTime;
      const osc = ctx.createOscillator(); osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, t); osc.frequency.exponentialRampToValueAtTime(780, t + 0.08);
      const g = ctx.createGain(); a.env(g, t, 0.005, 0.15, 0.12);
      osc.connect(g).connect(a.out(o)); osc.start(t); osc.stop(t + 0.15);
    });

    R('click', (a, o) => { // flashlight switch
      const ctx = a.ctx, t = ctx.currentTime;
      const src = a.noiseSource();
      const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 2500;
      const g = ctx.createGain(); a.env(g, t, 0.002, 0.3, 0.03);
      src.connect(f).connect(g).connect(a.out(o)); src.start(t); src.stop(t + 0.05);
    });

    R('chime', (a, o) => { // music box, task solved / wrong
      const ctx = a.ctx;
      const notes = o.wrong ? [392, 370] : [659, 784, 988, 1319, 1175];
      notes.forEach((f, i) => {
        const t = ctx.currentTime + i * (o.wrong ? 0.3 : 0.22);
        const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = f;
        const ov = ctx.createOscillator(); ov.type = 'sine'; ov.frequency.value = f * 3.01;
        const g = ctx.createGain(); a.env(g, t, 0.005, 0.16, 0.9);
        const g2 = ctx.createGain(); g2.gain.value = 0.15;
        osc.connect(g); ov.connect(g2).connect(g);
        g.connect(a.out(o));
        osc.start(t); ov.start(t); osc.stop(t + 1); ov.stop(t + 1);
      });
    });

    R('dial', (a, o) => {
      const ctx = a.ctx, t = ctx.currentTime;
      const src = a.noiseSource();
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3200; f.Q.value = 3;
      const g = ctx.createGain(); a.env(g, t, 0.002, 0.25, 0.04);
      src.connect(f).connect(g).connect(a.out(o)); src.start(t); src.stop(t + 0.06);
    });

    R('reveal', (a, o) => { // riddle appears: reversed swell + low bell
      const ctx = a.ctx, t = ctx.currentTime;
      const src = a.noiseSource();
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(2400, t + 2.2); f.Q.value = 3;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 2.1); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.3);
      src.connect(f).connect(g).connect(a.master); src.start(t); src.stop(t + 2.4);
      [146.8, 155.6, 220].forEach((fr) => {
        const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = fr;
        const og = ctx.createGain(); a.env(og, t + 2.2, 0.01, 0.22, 4);
        osc.connect(og).connect(a.master); osc.start(t + 2.2); osc.stop(t + 6.5);
      });
    });

    R('impact', (a, o) => { // sudden boom / stinger
      const ctx = a.ctx, t = ctx.currentTime;
      const out = a.out(o);
      const osc = ctx.createOscillator(); osc.type = 'sine';
      osc.frequency.setValueAtTime(70, t); osc.frequency.exponentialRampToValueAtTime(28, t + 0.6);
      const g = ctx.createGain(); a.env(g, t, 0.004, 0.9 * (o.volume ?? 1), 0.9);
      osc.connect(g).connect(out); osc.start(t); osc.stop(t + 1);
      const src = a.noiseSource();
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
      const ng = ctx.createGain(); a.env(ng, t, 0.003, 0.5 * (o.volume ?? 1), 0.35);
      src.connect(f).connect(ng).connect(out); src.start(t); src.stop(t + 0.5);
      // dissonant cluster
      [233, 246.9, 466].forEach((fr) => {
        const s = ctx.createOscillator(); s.type = 'sawtooth'; s.frequency.value = fr;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400;
        const sg = ctx.createGain(); a.env(sg, t, 0.01, 0.08 * (o.volume ?? 1), 1.2);
        s.connect(lp).connect(sg).connect(out); s.start(t); s.stop(t + 1.4);
      });
    });

    R('knock', (a, o) => {
      const ctx = a.ctx;
      const n = o.count ?? 3;
      for (let i = 0; i < n; i++) {
        const t = ctx.currentTime + i * 0.38;
        const osc = ctx.createOscillator(); osc.type = 'sine';
        osc.frequency.setValueAtTime(140, t); osc.frequency.exponentialRampToValueAtTime(70, t + 0.12);
        const g = ctx.createGain(); a.env(g, t, 0.003, 0.7, 0.16);
        osc.connect(g).connect(a.out(o)); osc.start(t); osc.stop(t + 0.2);
        const src = a.noiseSource();
        const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 500;
        const ng = ctx.createGain(); a.env(ng, t, 0.002, 0.3, 0.08);
        src.connect(f).connect(ng).connect(a.out(o)); src.start(t); src.stop(t + 0.1);
      }
    });

    R('whisper', (a, o) => {
      const ctx = a.ctx, t = ctx.currentTime;
      const dur = o.duration ?? 2.2;
      const src = a.noiseSource();
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 6;
      f.frequency.setValueAtTime(1400, t);
      for (let i = 0; i < 10; i++) f.frequency.linearRampToValueAtTime(900 + Math.random() * 1800, t + (i / 10) * dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      for (let i = 1; i < 12; i++) g.gain.linearRampToValueAtTime(Math.random() * 0.22 * (o.volume ?? 1) + 0.01, t + (i / 12) * dur);
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      src.connect(f).connect(g).connect(a.out(o)); src.start(t); src.stop(t + dur + 0.05);
    });

    R('steps_behind', (a, o) => { // footsteps approaching from a position
      const n = o.count ?? 4;
      const gen = a.stepGeneration;
      for (let i = 0; i < n; i++) {
        const id = setTimeout(() => {
          a.pendingSteps.delete(id);
          if (a.stepGeneration !== gen) return;
          a.play('footstep', { ...o, volume: 0.8 + i * 0.2 });
        }, i * 420);
        a.pendingSteps.add(id);
      }
    });

    R('breath', (a, o) => {
      const ctx = a.ctx, t = ctx.currentTime;
      const src = a.noiseSource();
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 1.5;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.3 * (o.volume ?? 1), t + 0.7); g.gain.linearRampToValueAtTime(0.0001, t + 1.6);
      src.connect(f).connect(g).connect(a.out(o)); src.start(t); src.stop(t + 1.7);
    });

    R('scream', (a, o) => { // distorted vocal-ish shriek
      const ctx = a.ctx, t = ctx.currentTime;
      const dur = o.duration ?? 1.6;
      const out = a.out(o);
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 6); }
      shaper.curve = curve;
      shaper.connect(out);
      [520, 780, 1040].forEach((fr, i) => {
        const osc = ctx.createOscillator(); osc.type = i === 2 ? 'sawtooth' : 'square';
        osc.frequency.setValueAtTime(fr * 0.8, t);
        osc.frequency.exponentialRampToValueAtTime(fr * 1.25, t + dur * 0.3);
        osc.frequency.exponentialRampToValueAtTime(fr * 0.7, t + dur);
        const vib = ctx.createOscillator(); vib.frequency.value = 6 + i;
        const vg = ctx.createGain(); vg.gain.value = 30; vib.connect(vg).connect(osc.frequency); vib.start(t); vib.stop(t + dur + 0.1);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12 * (o.volume ?? 1), t + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        osc.connect(g).connect(shaper); osc.start(t); osc.stop(t + dur + 0.1);
      });
      const src = a.noiseSource(true);
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2200; f.Q.value = 1;
      const ng = ctx.createGain(); a.env(ng, t, 0.05, 0.25 * (o.volume ?? 1), dur);
      src.connect(f).connect(ng).connect(shaper); src.start(t); src.stop(t + dur + 0.1);
    });

    R('scrape', (a, o) => { // furniture / metal drag
      const ctx = a.ctx, t = ctx.currentTime;
      const dur = o.duration ?? 1.4;
      const src = a.noiseSource();
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 8;
      f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(900, t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.3, t + 0.2); g.gain.linearRampToValueAtTime(0.0001, t + dur);
      src.connect(f).connect(g).connect(a.out(o)); src.start(t); src.stop(t + dur + 0.05);
    });

    R('warning', (a, o) => { // low horn-like swell for warning stages
      const ctx = a.ctx, t = ctx.currentTime;
      const stage = o.stage ?? 1;
      [55, 58.3, 82.5].forEach((fr, i) => {
        const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = fr * (1 + stage * 0.0);
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(200, t); f.frequency.linearRampToValueAtTime(500 + stage * 300, t + 2);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 1.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.5 + stage * 0.5);
        osc.connect(f).connect(g).connect(a.master); osc.start(t); osc.stop(t + 4 + stage);
      });
    });

    R('unlock', (a, o) => {
      const ctx = a.ctx, t = ctx.currentTime;
      for (let i = 0; i < 2; i++) {
        const tt = t + i * 0.15;
        const src = a.noiseSource();
        const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2500 - i * 800; f.Q.value = 3;
        const g = ctx.createGain(); a.env(g, tt, 0.002, 0.35, 0.08);
        src.connect(f).connect(g).connect(a.out(o)); src.start(tt); src.stop(tt + 0.1);
      }
      a.generators.get('door')(a, { ...o, delay: 0 });
    });

    R('possession', (a, o) => {
      const ctx = a.ctx, t = ctx.currentTime;
      a.silenceDrop(0.6);
      a.play('scream', { volume: 1.2, duration: 3.5 });
      const src = a.noiseSource(true);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(200, t); f.frequency.exponentialRampToValueAtTime(3000, t + 4);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t + 0.5); g.gain.exponentialRampToValueAtTime(0.6, t + 4); g.gain.exponentialRampToValueAtTime(0.0001, t + 6.5);
      src.connect(f).connect(g).connect(a.master); src.start(t); src.stop(t + 6.6);
      const osc = ctx.createOscillator(); osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(40, t); osc.frequency.linearRampToValueAtTime(30, t + 6);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.0001, t); og.gain.linearRampToValueAtTime(0.5, t + 1); og.gain.linearRampToValueAtTime(0.0001, t + 6.5);
      osc.connect(og).connect(a.master); osc.start(t); osc.stop(t + 6.6);
    });

    R('escape', (a, o) => {
      const ctx = a.ctx, t = ctx.currentTime;
      [220, 277.2, 329.6, 440].forEach((fr, i) => {
        const osc = ctx.createOscillator(); osc.type = 'triangle'; osc.frequency.value = fr;
        const g = ctx.createGain(); a.env(g, t + i * 0.05, 0.4, 0.12, 4);
        osc.connect(g).connect(a.master); osc.start(t); osc.stop(t + 5);
      });
    });
  }
}
