// Procedural canvas textures. No image assets are loaded.
import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

// Small deterministic PRNG so textures look the same every run.
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function toTexture(canvas, repeatX = 1, repeatY = 1, srgb = true) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 2;
  return t;
}

function noise(ctx, w, h, amount, alpha, seed = 7) {
  const r = rng(seed);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * amount;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
    if (alpha !== undefined) d[i + 3] = alpha;
  }
  ctx.putImageData(img, 0, 0);
}

export function woodFloor(base = '#4a3322', plank = '#2a1b10', seed = 3) {
  const [c, ctx] = makeCanvas(256, 256);
  const r = rng(seed);
  ctx.fillStyle = base; ctx.fillRect(0, 0, 256, 256);
  const rows = 8, ph = 256 / rows;
  for (let y = 0; y < rows; y++) {
    let x = -r() * 80;
    while (x < 256) {
      const len = 60 + r() * 90;
      const shade = 0.82 + r() * 0.36;
      ctx.fillStyle = shadeColor(base, shade);
      ctx.fillRect(x + 1, y * ph + 1, len - 2, ph - 2);
      // grain
      ctx.strokeStyle = 'rgba(0,0,0,0.12)';
      for (let g = 0; g < 3; g++) {
        const gy = y * ph + 4 + r() * (ph - 8);
        ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x + len, gy + (r() - 0.5) * 3); ctx.stroke();
      }
      x += len;
    }
    ctx.fillStyle = plank; ctx.fillRect(0, y * ph, 256, 1.5);
  }
  noise(ctx, 256, 256, 22, undefined, seed + 1);
  return toTexture(c);
}

function shadeColor(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) * f), g = Math.min(255, ((n >> 8) & 255) * f), b = Math.min(255, (n & 255) * f);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

export function wallpaper(base = '#3b3a33', stripe = '#2c2b26', seed = 11) {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = base; ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = stripe;
  for (let x = 0; x < 256; x += 32) ctx.fillRect(x, 0, 10, 256);
  // faded damask dots
  ctx.fillStyle = 'rgba(120,100,70,0.18)';
  for (let y = 16; y < 256; y += 32) for (let x = 16; x < 256; x += 32) {
    ctx.beginPath(); ctx.ellipse(x + 5, y, 5, 9, 0, 0, Math.PI * 2); ctx.fill();
  }
  // damp stains
  const r = rng(seed);
  for (let i = 0; i < 6; i++) {
    const x = r() * 256, y = r() * 256, rad = 15 + r() * 40;
    const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
    g.addColorStop(0, 'rgba(10,8,5,0.35)'); g.addColorStop(1, 'rgba(10,8,5,0)');
    ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  noise(ctx, 256, 256, 18, undefined, seed);
  return toTexture(c);
}

export function plain(color, amount = 16, seed = 5) {
  const [c, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = color; ctx.fillRect(0, 0, 128, 128);
  noise(ctx, 128, 128, amount, undefined, seed);
  return toTexture(c);
}

export function tiles(base = '#8d9490', grout = '#3a3d3b') {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = grout; ctx.fillRect(0, 0, 256, 256);
  const r = rng(9);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    ctx.fillStyle = shadeColor(base, 0.85 + r() * 0.25);
    ctx.fillRect(x * 64 + 3, y * 64 + 3, 58, 58);
  }
  noise(ctx, 256, 256, 14, undefined, 4);
  return toTexture(c);
}

export function brick(base = '#4a2a22', mortar = '#2a2420') {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = mortar; ctx.fillRect(0, 0, 256, 256);
  const r = rng(21);
  for (let y = 0; y < 8; y++) {
    const off = (y % 2) * 32;
    for (let x = -1; x < 5; x++) {
      ctx.fillStyle = shadeColor(base, 0.75 + r() * 0.5);
      ctx.fillRect(x * 64 + off + 2, y * 32 + 2, 60, 28);
    }
  }
  noise(ctx, 256, 256, 20, undefined, 8);
  return toTexture(c);
}

export function grass() {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#1c2416'; ctx.fillRect(0, 0, 256, 256);
  const r = rng(31);
  for (let i = 0; i < 2500; i++) {
    ctx.fillStyle = `rgba(${30 + r() * 30 | 0},${45 + r() * 40 | 0},${20 + r() * 20 | 0},0.7)`;
    ctx.fillRect(r() * 256, r() * 256, 1.5, 2 + r() * 3);
  }
  return toTexture(c);
}

export function stone() {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#2e2c2a'; ctx.fillRect(0, 0, 256, 256);
  const r = rng(41);
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = shadeColor('#4a4742', 0.7 + r() * 0.5);
    ctx.beginPath();
    ctx.ellipse(r() * 256, r() * 256, 10 + r() * 22, 8 + r() * 16, r() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  noise(ctx, 256, 256, 18, undefined, 2);
  return toTexture(c);
}

// Blood splatter / smear with transparent background.
export function bloodSplat(seed = 1, drip = false) {
  const [c, ctx] = makeCanvas(256, 256);
  const r = rng(seed);
  ctx.clearRect(0, 0, 256, 256);
  const cx = 128, cy = drip ? 60 : 128;
  for (let i = 0; i < 26; i++) {
    const a = r() * Math.PI * 2, d = r() * 60;
    const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d * 0.8;
    const rad = 6 + r() * 34 * (1 - d / 90);
    const g = ctx.createRadialGradient(x, y, 1, x, y, rad);
    g.addColorStop(0, 'rgba(90,4,4,0.95)'); g.addColorStop(0.7, 'rgba(60,2,2,0.85)'); g.addColorStop(1, 'rgba(40,0,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
  }
  for (let i = 0; i < 40; i++) {
    const a = r() * Math.PI * 2, d = 50 + r() * 75;
    ctx.fillStyle = 'rgba(70,3,3,0.8)';
    ctx.beginPath(); ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1 + r() * 4, 0, Math.PI * 2); ctx.fill();
  }
  if (drip) {
    for (let i = 0; i < 7; i++) {
      const x = 70 + r() * 116, len = 60 + r() * 130, w = 3 + r() * 6;
      const g = ctx.createLinearGradient(0, cy, 0, cy + len);
      g.addColorStop(0, 'rgba(80,3,3,0.9)'); g.addColorStop(1, 'rgba(50,0,0,0.2)');
      ctx.fillStyle = g; ctx.fillRect(x, cy, w, len);
      ctx.beginPath(); ctx.arc(x + w / 2, cy + len, w * 0.8, 0, Math.PI * 2); ctx.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Flowing blood sheet for stairs: vertical streaks, scrollable.
export function bloodFlow() {
  const [c, ctx] = makeCanvas(128, 256);
  const r = rng(77);
  ctx.clearRect(0, 0, 128, 256);
  ctx.fillStyle = 'rgba(55,0,0,0.55)'; ctx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 18; i++) {
    const x = r() * 128, w = 3 + r() * 10;
    ctx.fillStyle = `rgba(${80 + r() * 50 | 0},2,2,${0.5 + r() * 0.4})`;
    ctx.fillRect(x, 0, w, 256);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// A pale, ruined face used for gore flashes and the possession sequence.
export function goreFace(seed = 5) {
  const [c, ctx] = makeCanvas(256, 256);
  const r = rng(seed);
  ctx.clearRect(0, 0, 256, 256);
  const g = ctx.createRadialGradient(128, 120, 20, 128, 130, 125);
  g.addColorStop(0, 'rgba(150,140,130,1)'); g.addColorStop(0.75, 'rgba(70,60,58,0.95)'); g.addColorStop(1, 'rgba(20,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(128, 128, 95, 122, 0, 0, Math.PI * 2); ctx.fill();
  // eye sockets
  for (const ex of [88, 168]) {
    const eg = ctx.createRadialGradient(ex, 105, 4, ex, 105, 34);
    eg.addColorStop(0, 'rgba(0,0,0,1)'); eg.addColorStop(0.7, 'rgba(25,0,0,0.95)'); eg.addColorStop(1, 'rgba(60,0,0,0)');
    ctx.fillStyle = eg; ctx.beginPath(); ctx.ellipse(ex, 105, 32, 26, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(200,200,190,0.85)'; ctx.beginPath(); ctx.arc(ex + 3, 107, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(ex + 3, 107, 3, 0, Math.PI * 2); ctx.fill();
  }
  // nose
  ctx.fillStyle = 'rgba(10,0,0,0.8)';
  ctx.beginPath(); ctx.moveTo(128, 130); ctx.lineTo(116, 160); ctx.lineTo(140, 160); ctx.fill();
  // screaming mouth
  ctx.fillStyle = 'rgba(5,0,0,0.95)';
  ctx.beginPath(); ctx.ellipse(128, 196, 34, 40, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(170,160,140,0.9)';
  for (let i = 0; i < 7; i++) { ctx.fillRect(100 + i * 9, 160, 5, 9); ctx.fillRect(100 + i * 9, 226, 5, 8); }
  // blood runs
  for (let i = 0; i < 9; i++) {
    const x = 50 + r() * 156;
    ctx.fillStyle = 'rgba(110,4,4,0.8)';
    ctx.fillRect(x, 20 + r() * 60, 2 + r() * 5, 40 + r() * 120);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function moonGlow() {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 64);
  g.addColorStop(0, 'rgba(220,225,235,1)'); g.addColorStop(0.35, 'rgba(170,180,210,0.55)'); g.addColorStop(1, 'rgba(120,130,170,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function flashlightCookie() {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 20, 64, 64, 64);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.6, '#bbbbbb'); g.addColorStop(1, '#000000');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(64, 64, 64, 0, Math.PI * 2); ctx.fill();
  return new THREE.CanvasTexture(c);
}

// ---------- Text panels (notes, riddle, journal, signs) ----------

function wrapText(ctx, text, maxWidth) {
  const out = [];
  for (const para of text.split('\n')) {
    if (para === '') { out.push(''); continue; }
    const words = para.split(' ');
    let line = '';
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width > maxWidth && line) { out.push(line); line = w; }
      else line = test;
    }
    out.push(line);
  }
  return out;
}

/**
 * Draw a sheet of paper / sign. Returns { texture, redraw(text, opts) }.
 * style: 'paper' | 'dark' | 'blood'
 */
export function textPanel(text, opts = {}) {
  const w = opts.w || 512, h = opts.h || 384;
  const [c, ctx] = makeCanvas(w, h);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const api = {
    texture,
    canvas: c,
    redraw(newText, o = {}) {
      const style = o.style || opts.style || 'paper';
      ctx.clearRect(0, 0, w, h);
      if (style === 'paper') {
        ctx.fillStyle = '#d8ccb0'; ctx.fillRect(0, 0, w, h);
        noise(ctx, w, h, 16, undefined, 3);
        ctx.strokeStyle = '#6b5a3e'; ctx.lineWidth = 6; ctx.strokeRect(8, 8, w - 16, h - 16);
        ctx.fillStyle = '#2a1d12';
      } else if (style === 'blood') {
        ctx.fillStyle = '#cdbfa4'; ctx.fillRect(0, 0, w, h);
        noise(ctx, w, h, 16, undefined, 5);
        ctx.fillStyle = 'rgba(110,5,5,0.35)';
        ctx.beginPath(); ctx.ellipse(w * 0.8, h * 0.2, 70, 50, 0.4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#3a0505';
      } else {
        ctx.fillStyle = 'rgba(8,6,8,0.92)'; ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#5a1010'; ctx.lineWidth = 6; ctx.strokeRect(6, 6, w - 12, h - 12);
        ctx.fillStyle = '#e6d8c8';
      }
      const title = o.title !== undefined ? o.title : opts.title;
      let y = 34;
      const pad = 34;
      ctx.textBaseline = 'top';
      let titleSize = o.titleSize || opts.titleSize || 40;
      if (title) {
        ctx.font = `bold ${titleSize}px Georgia, serif`;
        while (titleSize > 16 && ctx.measureText(title).width > w - pad * 2) {
          titleSize -= 1;
          ctx.font = `bold ${titleSize}px Georgia, serif`;
        }
        ctx.textAlign = 'center';
        ctx.fillText(title, w / 2, y);
        y += titleSize + 18;
        ctx.beginPath(); ctx.moveTo(pad, y - 8); ctx.lineTo(w - pad, y - 8);
        ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 2; ctx.stroke();
      }
      let size = o.fontSize || opts.fontSize || 32;
      const align = o.align || opts.align || 'left';
      ctx.textAlign = align;
      let lines = [];
      let lh = size * 1.28;
      for (let guard = 0; guard < 24; guard++) {
        ctx.font = `${o.italic ? 'italic ' : ''}${size}px Georgia, serif`;
        lines = wrapText(ctx, newText, w - pad * 2);
        lh = size * 1.28;
        if (lines.length * lh <= h - y - 24 || size <= 14) break;
        size -= 1;
      }
      api.fittedFontSize = size;
      api.overflow = lines.length * lh > h - y - 18;
      // vertically centre remaining space if short
      const total = lines.length * lh;
      const avail = h - y - 24;
      if (total < avail) y += (avail - total) * 0.35;
      for (const line of lines) {
        ctx.fillText(line, align === 'center' ? w / 2 : pad, y);
        y += lh;
      }
      texture.needsUpdate = true;
    },
  };
  api.redraw(text, opts);
  return api;
}
