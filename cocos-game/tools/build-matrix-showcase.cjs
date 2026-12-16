/**
 * Generates the dedicated 5-Element x Lv.1 / Lv.3 / Lv.5 Matrix VFX Showcase at:
 *   build/matrix-showcase/index.html
 * Demonstrates:
 *   - 3-layer contrast compositing (dark backing -> 'lighter' additive -> pure white / pitch-black+magenta core)
 *   - OffscreenCanvas cached 2.5D elliptical ritual arrays (notched outer ring, counter-rotating tri/hex/oct stars)
 *   - Dynamic curved pillar-to-core conduits + gliding orbs (+ jagged arcs for electric)
 *   - 5 distinct element physics & color-over-lifetime curves
 *   - 3-stage attack choreography (0.10~0.14s suction -> 0.15s burst + stretched sparks -> 1.0~3.5s persistent fields)
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const resDir = path.join(root, 'assets/resources');
const outDir = path.join(root, 'build/matrix-showcase');
fs.mkdirSync(outDir, { recursive: true });

function readPngBase64(rel) {
  const full = path.join(resDir, rel);
  if (!fs.existsSync(full)) return '';
  return 'data:image/png;base64,' + fs.readFileSync(full).toString('base64');
}

const facilities = {
  fire: readPngBase64('facilities/matrix-fire.png'),
  ice: readPngBase64('facilities/matrix-ice.png'),
  electric: readPngBase64('facilities/matrix-electric.png'),
  poison: readPngBase64('facilities/matrix-poison.png'),
  dark: readPngBase64('facilities/matrix-dark.png'),
};
const enemySprite = readPngBase64('enemies/goblin-grunt/idle.png') || readPngBase64('enemies/forest/forest-3.png');

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>元素矩阵 Lv.1 / Lv.3 / Lv.5 奇观特效独立展示台</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; font-family: "Microsoft YaHei", "PingFang SC", system-ui, sans-serif; }
  body { margin: 0; background: #120d0a; color: #f6ebd6; display: flex; flex-direction: column; align-items: center; padding: 12px; gap: 10px; }
  #bar { width: 100%; max-width: 1180px; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: space-between;
         background: #221912; border: 1.5px solid #755632; border-radius: 10px; padding: 8px 14px; }
  .group { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  h1 { margin: 0; font-size: 16px; color: #ffd978; }
  button { background: #33251a; color: #f6ead6; border: 1px solid #7a5934; border-radius: 6px; padding: 5px 10px; font-size: 12px; cursor: pointer; }
  button:hover { background: #4a3525; border-color: #ffd670; }
  button.active { background: linear-gradient(180deg, #cf7a1f, #9c4f12); border-color: #ffe388; color: #fffaf0; font-weight: 700; }
  .stats { font-size: 12px; color: #d8c7ab; display: flex; gap: 12px; }
  .stats b { color: #ffd978; }
  canvas { border: 2px solid #7f5d36; border-radius: 12px; box-shadow: 0 14px 40px rgba(0,0,0,0.65); max-width: 100%; }
</style>
</head>
<body>
<div id="bar">
  <div class="group">
    <h1>✦ 元素矩阵 Lv.1 / Lv.3 / Lv.5 五元素特效对比台</h1>
    <button id="mIdle" class="active" onclick="setMode('idle')">待机奇观态</button>
    <button id="mAttack" onclick="setMode('attack')">攻击爆发 + 持续场域演武</button>
    <button onclick="fireAllNow()">立即齐射一轮</button>
  </div>
  <div class="stats">
    <span>FPS: <b id="sFps">60</b></span>
    <span>离屏法阵缓存: <b id="sCache">0 张</b></span>
    <span>对象池粒子: <b id="sPart">0 / 220</b></span>
    <span>持续场域: <b id="sField">0</b></span>
    <span>2.5D透视: <b>0.75</b></span>
  </div>
</div>
<canvas id="cv" width="1160" height="860"></canvas>

<script>
const FAC_SRC = ${JSON.stringify(facilities)};
const ENEMY_SRC = ${JSON.stringify(enemySprite)};
const PERSP_Y = 0.75;
const ELEMENTS = [
  { id: 'fire', name: '🔥 火焰矩阵', dark: [138,28,10], mid: [255,108,28], bright: [255,214,72], core: [255,252,232], invert: false,
    stops: [[255,250,224],[255,220,78],[255,112,32],[148,22,18]] },
  { id: 'ice', name: '❄ 冰霜矩阵', dark: [24,92,152], mid: [72,204,255], bright: [188,246,255], core: [255,255,255], invert: false,
    stops: [[255,255,255],[196,248,255],[78,204,255],[34,108,178]] },
  { id: 'electric', name: '⚡ 雷电矩阵', dark: [46,52,176], mid: [76,178,255], bright: [182,242,255], core: [255,255,255], invert: false,
    stops: [[255,255,255],[192,244,255],[82,174,255],[74,62,198]] },
  { id: 'poison', name: '☠ 毒素矩阵', dark: [22,92,28], mid: [88,222,76], bright: [186,255,118], core: [244,255,214], invert: false,
    stops: [[238,255,196],[144,248,92],[66,196,68],[26,98,38]] },
  { id: 'dark', name: '🌑 暗影矩阵', dark: [76,14,128], mid: [168,44,232], bright: [255,78,222], core: [8,3,14], invert: true,
    stops: [[255,120,238],[182,62,245],[92,24,152],[14,6,24]] },
];
const LEVELS = [1, 3, 5];

const imgs = {};
for (const [k, s] of Object.entries(FAC_SRC)) { if (s) { const i = new Image(); i.src = s; imgs[k] = i; } }
const eImg = new Image(); if (ENEMY_SRC) eImg.src = ENEMY_SRC;

// OffscreenCanvas ritual cache (pre-rendered once per layer+element!)
const sigilCache = new Map();
function rgb(c, a = 1) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a.toFixed(3) + ')'; }
function getSigil(kind, el) {
  const key = kind + ':' + (el ? el.id : 'base');
  if (sigilCache.has(key)) return sigilCache.get(key);
  const c = document.createElement('canvas');
  c.width = 192; c.height = 192;
  const g = c.getContext('2d');
  const cx = 96, cy = 96;
  if (kind === 'backing') {
    const gr = g.createRadialGradient(cx, cy, 12, cx, cy, 90);
    gr.addColorStop(0, 'rgba(8,12,10,0.62)');
    gr.addColorStop(0.58, 'rgba(8,12,10,0.34)');
    gr.addColorStop(1, 'rgba(8,12,10,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 192, 192);
  } else if (kind === 'outer') {
    const r = 74, segs = 6, step = Math.PI * 2 / segs;
    g.lineCap = 'round';
    g.strokeStyle = rgb(el.dark, 0.78); g.lineWidth = 7;
    for (let s = 0; s < segs; s++) { g.beginPath(); g.arc(cx, cy, r, s * step + 0.1, s * step + step * 0.68); g.stroke(); }
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = rgb(el.mid, 0.94); g.lineWidth = 3.2;
    for (let s = 0; s < segs; s++) { g.beginPath(); g.arc(cx, cy, r, s * step + 0.1, s * step + step * 0.68); g.stroke(); }
    g.strokeStyle = el.invert ? rgb(el.bright, 0.98) : rgb(el.core, 0.94); g.lineWidth = 1.6;
    for (let k = 0; k < 24; k++) {
      const a = k * Math.PI * 2 / 24, inner = k % 4 === 0 ? r - 9 : r - 5;
      g.beginPath(); g.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      g.lineTo(cx + Math.cos(a) * (r + 3), cy + Math.sin(a) * (r + 3)); g.stroke();
    }
  } else if (kind.startsWith('star_')) {
    const r = kind === 'star_tri' ? 54 : kind === 'star_hex' ? 60 : 64;
    const drawSet = (lw, col) => {
      g.strokeStyle = col; g.lineWidth = lw;
      const poly = (n, off) => {
        g.beginPath();
        for (let i = 0; i <= n; i++) {
          const a = off + i * Math.PI * 2 / n, px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
          i === 0 ? g.moveTo(px, py) : g.lineTo(px, py);
        }
        g.stroke();
      };
      if (kind === 'star_tri') { poly(3, 0); g.beginPath(); g.arc(cx, cy, r * 0.56, 0, Math.PI * 2); g.stroke(); }
      else if (kind === 'star_hex') { poly(3, 0); poly(3, Math.PI); g.beginPath(); g.arc(cx, cy, r * 0.66, 0, Math.PI * 2); g.stroke(); }
      else { poly(4, 0); poly(4, Math.PI / 4); g.beginPath(); g.arc(cx, cy, r * 0.72, 0, Math.PI * 2); g.stroke(); }
    };
    drawSet(5.5, rgb(el.dark, 0.75));
    g.globalCompositeOperation = 'lighter';
    drawSet(2.8, rgb(el.bright, 0.92));
    drawSet(1.2, el.invert ? rgb(el.bright, 1) : rgb(el.core, 0.98));
  } else if (kind === 'grand') {
    const r = 84, segs = 8, step = Math.PI * 2 / segs;
    g.strokeStyle = rgb(el.dark, 0.8); g.lineWidth = 6.5;
    for (let s = 0; s < segs; s++) { g.beginPath(); g.arc(cx, cy, r, s * step + 0.08, s * step + step * 0.62); g.stroke(); }
    g.globalCompositeOperation = 'lighter';
    g.strokeStyle = rgb(el.bright, 0.94); g.lineWidth = 2.6;
    for (let s = 0; s < segs; s++) { g.beginPath(); g.arc(cx, cy, r, s * step + 0.08, s * step + step * 0.62); g.stroke(); }
    g.fillStyle = el.invert ? rgb(el.bright, 1) : rgb(el.core, 0.98);
    for (let s = 0; s < segs; s++) { const a = s * step; g.fillRect(cx + Math.cos(a) * r - 2.6, cy + Math.sin(a) * r - 2.6, 5.2, 5.2); }
  }
  sigilCache.set(key, c);
  return c;
}
// Warm up cache immediately
getSigil('backing', null);
ELEMENTS.forEach(el => ['outer','star_tri','star_hex','star_oct','grand'].forEach(k => getSigil(k, el)));

const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');
let mode = 'idle', clock = 0, autoTimer = 0;

// Pooled arrays (<= 220 particles)
const POOL_P = Array.from({ length: 220 }, () => ({ active: false }));
const POOL_F = Array.from({ length: 24 }, () => ({ active: false }));
const POOL_B = Array.from({ length: 36 }, () => ({ active: false }));
const POOL_W = Array.from({ length: 28 }, () => ({ active: false }));
const POOL_T = Array.from({ length: 24 }, () => ({ active: false }));
const CELLS = [];

for (let row = 0; row < ELEMENTS.length; row++) {
  for (let col = 0; col < LEVELS.length; col++) {
    const x0 = col * 384 + 16, y0 = row * 170 + 8;
    CELLS.push({
      el: ELEMENTS[row], lv: LEVELS[col], x0, y0, w: 368, h: 158,
      tx: x0 + 96, ty: y0 + 92, hitX: x0 + 286, hitY: y0 + 96,
      cycle: 0, shotPhase: 'idle', fireTimer: (row * 0.14 + col * 0.09), tideAcc: 0, proj: null,
      enemyX: x0 + 286, enemyY: y0 + 92, enemyDir: 1,
    });
  }
}

function sampleLife(el, u, a) {
  const s = el.stops, p = Math.max(0, Math.min(1, u)) * 3, i = Math.min(2, Math.floor(p)), f = p - i;
  const r = Math.round(s[i][0] + (s[i+1][0] - s[i][0]) * f);
  const g = Math.round(s[i][1] + (s[i+1][1] - s[i][1]) * f);
  const b = Math.round(s[i][2] + (s[i+1][2] - s[i][2]) * f);
  return 'rgba(' + r + ',' + g + ',' + b + ',' + a.toFixed(3) + ')';
}

function spawnP(el, kind, x, y, vx, vy, opts = {}) {
  let active = 0; for (let i = 0; i < POOL_P.length; i++) if (POOL_P[i].active) active++;
  if (active >= 220) return;
  const s = POOL_P.find(p => !p.active); if (!s) return;
  Object.assign(s, {
    active: true, el, kind, x, y, vx, vy, tx: opts.tx ?? x, ty: opts.ty ?? y,
    g: opts.g ?? 0, drag: opts.drag ?? 0.93, sz: opts.sz ?? 3.8, endSz: opts.endSz ?? 0.8,
    age: 0, maxAge: opts.maxAge ?? 0.45, phase: Math.random() * Math.PI * 2, popped: false,
  });
}
function spawnW(el, x, y, r0, r1, dur, lw, delay = 0) {
  const s = POOL_W.find(w => !w.active) || POOL_W[0];
  Object.assign(s, { active: true, el, x, y, r0, r1, dur, lw, delay, age: 0 });
}
function spawnB(el, x0, y0, x1, y1, lw, dur) {
  const s = POOL_B.find(b => !b.active) || POOL_B[0];
  const dx = x1 - x0, dy = y1 - y0, len = Math.max(1, Math.hypot(dx, dy)), nx = -dy / len, ny = dx / len;
  const amp = Math.min(16, len * 0.16), pts = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6, off = (i === 0 || i === 6) ? 0 : (Math.random() - 0.5) * 2 * amp;
    pts.push({ x: x0 + dx * t + nx * off, y: y0 + dy * t + ny * off });
  }
  const mid = pts[3], sign = Math.random() < 0.5 ? 1 : -1;
  Object.assign(s, {
    active: true, el, pts, lw, dur, age: 0, after: 0.08,
    br: len > 26 ? [mid, { x: mid.x + dx * 0.18 + nx * sign * 12, y: mid.y + dy * 0.18 + ny * sign * 12 }] : null,
  });
}
function spawnT(el, x, y, ang, len, dur) {
  const s = POOL_T.find(t => !t.active) || POOL_T[0];
  Object.assign(s, { active: true, el, x, y, ang, len, dur, age: 0 });
}

function triggerCellAttack(cell) {
  cell.cycle = 0;
  cell.shotPhase = 'pre';
  // Stage 1: 0.10~0.14s suction from stone pillars into core
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + 0.4, px = cell.tx + Math.cos(a) * 22, py = cell.ty - 12 + Math.sin(a) * 10;
    spawnP(cell.el, 'suck', px, py, (cell.tx - px) * 5.2, (cell.ty - 20 - py) * 5.2, { sz: 3.4, endSz: 0.8, maxAge: 0.13 });
  }
}

function triggerCellImpact(cell) {
  const el = cell.el, lv = cell.lv, x = cell.hitX, y = cell.hitY;
  const r = 32 + lv * 5;
  // Stage 2: 0.15s burst + dual staggered 2.5D shockwaves + velocity-stretched sharp sparks
  spawnW(el, x, y, 8, r * 0.95, 0.34, 2.8 + lv * 0.3, 0);
  if (lv >= 2) spawnW(el, x, y, 12, r * 1.18, 0.42, 2.0 + lv * 0.2, 0.06);
  const spN = 5 + lv * 2;
  for (let i = 0; i < spN; i++) {
    const a = (i / spN) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
    const spd = 85 + Math.random() * (65 + lv * 18);
    spawnP(el, 'stretch', x, y - 6, Math.cos(a) * spd, Math.sin(a) * spd * 0.7 - 20, { drag: 0.9, sz: 3.2 + lv * 0.25, maxAge: 0.24 });
  }
  if (el.id === 'fire') {
    for (let i = 0; i < 5 + lv; i++) spawnP(el, 'fire', x + (Math.random()-0.5)*20, y, (Math.random()-0.5)*36, -55 - Math.random()*45, { g: -32, sz: 4.2 + lv*0.3, maxAge: 0.48 });
  } else if (el.id === 'ice') {
    for (let i = 0; i < 3 + lv; i++) spawnT(el, x, y - 4, (i / (3 + lv)) * Math.PI * 2, 16 + lv * 3.5, 0.24);
    for (let i = 0; i < 5 + lv; i++) { const a = Math.random()*Math.PI*2; spawnP(el, 'ice', x, y - 6, Math.cos(a)*75, Math.sin(a)*50 - 20, { g: 130, sz: 4.2, maxAge: 0.5 }); }
  } else if (el.id === 'electric') {
    for (let i = 0; i < 1 + Math.ceil(lv * 0.6); i++) {
      const a = Math.random() * Math.PI * 2;
      spawnB(el, x, y - 8, x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9 * PERSP_Y, 2.5 + lv * 0.3, 0.18);
    }
  } else if (el.id === 'poison') {
    for (let i = 0; i < 4 + lv; i++) spawnP(el, i % 2 ? 'mist' : 'bubble', x + (Math.random()-0.5)*30, y, (Math.random()-0.5)*16, -20 - Math.random()*20, { sz: 3.5, endSz: 7 + lv*0.4, maxAge: 0.56 });
  } else {
    for (let i = 0; i < 1 + Math.ceil(lv * 0.5); i++) spawnT(el, x + (Math.random()-0.5)*10, y - 8, (Math.random()-0.5)*2.2, 22 + lv * 4, 0.24);
    for (let i = 0; i < 5 + lv; i++) {
      const a = (i / (5 + lv)) * Math.PI * 2, d = r * 0.85, px = x + Math.cos(a)*d, py = y + Math.sin(a)*d*PERSP_Y;
      spawnP(el, 'dark', px, py, (x - px)*2.2 - Math.sin(a)*45, (y - py)*2.2 + Math.cos(a)*45, { tx: x, ty: y, drag: 0.96, sz: 4.2, maxAge: 0.4 });
    }
  }
  // Stage 3: Persistent road element field (1.0s Lv.1 -> 3.5s Lv.5)
  const dur = 1.0 + (lv - 1) * 0.625;
  let f = POOL_F.find(s => s.active && s.cell === cell);
  if (!f) f = POOL_F.find(s => !s.active) || POOL_F[0];
  Object.assign(f, { active: true, cell, el, lv, x, y, r: r * 0.85, age: 0, dur, emitAcc: 0 });
}

function fireAllNow() { CELLS.forEach(c => triggerCellAttack(c)); }
function setMode(m) {
  mode = m;
  document.getElementById('mIdle').classList.toggle('active', m === 'idle');
  document.getElementById('mAttack').classList.toggle('active', m === 'attack');
  if (m === 'attack') fireAllNow();
}

let lastT = performance.now(), fpsSmooth = 60;
function loop(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now; clock += dt;
  fpsSmooth = fpsSmooth * 0.9 + (1 / Math.max(0.008, dt)) * 0.1;

  if (mode === 'attack') {
    for (const c of CELLS) {
      c.fireTimer += dt;
      if (c.fireTimer >= 1.35) { c.fireTimer = 0; triggerCellAttack(c); }
    }
  }

  for (const c of CELLS) {
    c.enemyX += c.enemyDir * 24 * dt;
    if (c.enemyX > c.hitX + 24) c.enemyDir = -1;
    if (c.enemyX < c.hitX - 24) c.enemyDir = 1;

    if (c.lv >= 5) {
      c.tideAcc += dt;
      if (c.tideAcc >= 2.1) { c.tideAcc = 0; spawnW(c.el, c.tx, c.ty + 18, 12, 54, 0.72, 2.2, 0); }
    }
    if (c.shotPhase === 'pre') {
      c.cycle += dt;
      const preW = 0.1 + (c.lv - 1) * 0.01;
      if (c.cycle >= preW) {
        c.shotPhase = 'idle';
        if (c.el.id === 'electric') {
          spawnB(c.el, c.tx, c.ty - 20, c.hitX, c.hitY - 8, 3.2 + c.lv * 0.35, 0.2);
          triggerCellImpact(c);
        } else {
          c.proj = { age: 0, dur: 0.22 };
        }
      }
    }
    if (c.proj) {
      c.proj.age += dt;
      if (c.proj.age >= c.proj.dur) { c.proj = null; triggerCellImpact(c); }
    }
  }

  // Draw 5x3 grid backdrop (grass left + dirt road right)
  ctx.fillStyle = '#18110c'; ctx.fillRect(0, 0, cv.width, cv.height);
  for (const c of CELLS) {
    ctx.save();
    ctx.beginPath(); ctx.roundRect(c.x0, c.y0, c.w, c.h, 8); ctx.clip();
    ctx.fillStyle = '#385426'; ctx.fillRect(c.x0, c.y0, c.w, c.h);
    ctx.fillStyle = '#bd925d'; ctx.fillRect(c.x0 + 210, c.y0, 158, c.h);
    ctx.strokeStyle = '#6f4e2a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(c.x0 + 210, c.y0); ctx.lineTo(c.x0 + 210, c.y0 + c.h); ctx.stroke();
    ctx.fillStyle = 'rgba(18,14,10,0.68)'; ctx.fillRect(c.x0 + 6, c.y0 + 5, 134, 20);
    ctx.fillStyle = '#ffe182'; ctx.font = 'bold 11px Microsoft YaHei';
    ctx.fillText(c.el.name + ' · Lv.' + c.lv, c.x0 + 12, c.y0 + 19);
    ctx.restore();
    ctx.strokeStyle = '#4e3922'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(c.x0, c.y0, c.w, c.h, 8); ctx.stroke();
  }

  // Ground Pass: OffscreenCanvas cached 2.5D sigils + Persistent Road Fields + Shockwaves
  let fAlive = 0;
  for (const f of POOL_F) {
    if (!f.active) continue;
    f.age += dt; if (f.age >= f.dur) { f.active = false; continue; }
    fAlive++;
    const rem = 1 - f.age / f.dur, a = Math.min(1, rem * 1.8) * Math.min(1, f.age / 0.12 + 0.2), el = f.el;
    const rx = f.r, ry = rx * PERSP_Y, pulse = 0.5 + 0.5 * Math.sin(f.age * 7.5);
    ctx.save();
    // Layer 1: dark translucent contrast bed (no solid white-out pancake!)
    ctx.fillStyle = 'rgba(12,10,14,' + (0.48 * a).toFixed(2) + ')';
    ctx.beginPath(); ctx.ellipse(f.x, f.y, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = rgb(el.dark, 0.42 * a);
    ctx.beginPath(); ctx.ellipse(f.x, f.y, rx * 0.78, ry * 0.78, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = rgb(el.dark, 0.85 * a); ctx.lineWidth = 4.2; ctx.stroke();
    // Layer 2: lighter additive glowing rim + crisp fissures/web/grid/void
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgb(el.bright, 0.92 * a); ctx.lineWidth = 1.8; ctx.stroke();
    if (el.id === 'fire') {
      ctx.strokeStyle = rgb(el.mid, 0.95 * a); ctx.lineWidth = 3.2;
      for (let k = 0; k < 5; k++) { const ang = k * 1.25 + 0.3; ctx.beginPath(); ctx.moveTo(f.x + Math.cos(ang)*rx*0.14, f.y + Math.sin(ang)*ry*0.14); ctx.lineTo(f.x + Math.cos(ang+0.25)*rx*0.5, f.y + Math.sin(ang+0.25)*ry*0.5); ctx.lineTo(f.x + Math.cos(ang-0.15)*rx*0.86, f.y + Math.sin(ang-0.15)*ry*0.86); ctx.stroke(); }
      ctx.strokeStyle = rgb(el.core, 0.92 * a); ctx.lineWidth = 1.3; ctx.stroke();
    } else if (el.id === 'ice') {
      ctx.strokeStyle = rgb(el.bright, 0.95 * a); ctx.lineWidth = 1.6;
      for (let k = 0; k < 6; k++) { const ang = k * Math.PI / 3 + 0.15, aN = (k+1)*Math.PI/3 + 0.15; ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x + Math.cos(ang)*rx*0.88, f.y + Math.sin(ang)*ry*0.88); ctx.moveTo(f.x + Math.cos(ang)*rx*0.52, f.y + Math.sin(ang)*ry*0.52); ctx.lineTo(f.x + Math.cos(aN)*rx*0.52, f.y + Math.sin(aN)*ry*0.52); ctx.stroke(); }
    } else if (el.id === 'electric') {
      const tk = Math.floor(f.age * 12);
      ctx.strokeStyle = rgb(el.core, (0.65 + pulse*0.35)*a); ctx.lineWidth = 1.7;
      for (let k = 0; k < 4; k++) { const ang = (tk%5)*0.3 + k*Math.PI/2; ctx.beginPath(); ctx.moveTo(f.x + Math.cos(ang)*rx*0.15, f.y + Math.sin(ang)*ry*0.15); ctx.lineTo(f.x + Math.cos(ang+0.2)*rx*0.48, f.y + Math.sin(ang+0.2)*ry*0.48); ctx.lineTo(f.x + Math.cos(ang)*rx*0.9, f.y + Math.sin(ang)*ry*0.9); ctx.stroke(); }
    } else if (el.id === 'poison') {
      const bu = (f.age * 1.6) % 1;
      ctx.strokeStyle = rgb(el.bright, 0.9 * a); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(f.x - rx*0.28, f.y, 2.5 + bu*4.5, 0, Math.PI*2); ctx.stroke();
      ctx.beginPath(); ctx.arc(f.x + rx*0.26, f.y - 3, 2 + ((bu+0.5)%1)*4.2, 0, Math.PI*2); ctx.stroke();
    } else {
      ctx.strokeStyle = rgb(el.bright, 0.95 * a); ctx.lineWidth = 2.0;
      for (let k = 0; k < 4; k++) { const ang = -f.age*3.4 + k*Math.PI/2; ctx.beginPath(); ctx.moveTo(f.x + Math.cos(ang)*rx*0.36, f.y + Math.sin(ang)*ry*0.36); ctx.lineTo(f.x + Math.cos(ang+0.7)*rx*0.88, f.y + Math.sin(ang+0.7)*ry*0.88); ctx.stroke(); }
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = rgb(el.core, 0.98 * a);
      ctx.beginPath(); ctx.ellipse(f.x, f.y, rx * 0.36, ry * 0.36, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = rgb(el.bright, 0.96 * a); ctx.lineWidth = 1.8; ctx.stroke();
    }
    ctx.restore();

    f.emitAcc += dt;
    if (f.emitAcc >= 0.16) {
      f.emitAcc = 0;
      const ang = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * rx * 0.75;
      const px = f.x + Math.cos(ang)*d, py = f.y + Math.sin(ang)*d*PERSP_Y;
      if (el.id === 'fire') spawnP(el, 'fire', px, py, (Math.random()-0.5)*18, -36 - Math.random()*28, { g: -25, sz: 3.4, maxAge: 0.45 });
      else if (el.id === 'ice') spawnP(el, 'ice', px, py - 10, (Math.random()-0.5)*12, 16, { g: 18, sz: 3.2, maxAge: 0.5 });
      else if (el.id === 'electric') spawnP(el, 'stretch', px, py, (Math.random()-0.5)*75, (Math.random()-0.5)*55, { sz: 2.8, maxAge: 0.16 });
      else if (el.id === 'poison') spawnP(el, 'bubble', px, py, 0, -18, { sz: 3.0, endSz: 6.0, maxAge: 0.54 });
      else spawnP(el, 'dark', px, py, (f.x - px)*2.4, (f.y - py)*2.4, { tx: f.x, ty: f.y, drag: 0.96, sz: 3.4, maxAge: 0.35 });
    }
  }

  // Tower Cached Sigil Sprites + Facility PNG + Curved Conduits + Lv3~5 Tiers
  for (const c of CELLS) {
    const el = c.el, lv = c.lv, pre = c.shotPhase === 'pre' ? Math.min(1, c.cycle / 0.12) : 0;
    const speed = (0.38 + lv * 0.18) * (1 + pre * 2.8);
    const scale = 0.44 + lv * 0.04;
    const drawCached = (kind, ang, additive, alpha) => {
      const tex = getSigil(kind, el);
      ctx.save();
      ctx.translate(c.tx, c.ty + 18);
      ctx.scale(scale, scale * PERSP_Y);
      ctx.rotate(ang);
      if (additive) ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha;
      ctx.drawImage(tex, -96, -96);
      ctx.restore();
    };
    drawCached('backing', 0, false, 0.72);
    drawCached('outer', clock * speed, true, 0.76 + lv * 0.04);
    if (lv >= 2) drawCached(lv >= 4 ? 'star_oct' : 'star_hex', -clock * speed * 1.38, true, 0.8 + lv * 0.03);
    if (lv >= 5) drawCached('grand', clock * speed * 1.75, true, 0.92);

    // Painted matrix tower sprite
    const fImg = imgs[el.id];
    const tSc = 0.86 + lv * 0.03;
    if (fImg && fImg.complete) ctx.drawImage(fImg, c.tx - 34 * tSc, c.ty - 50 * tSc, 68 * tSc, 82 * tSc);

    // Dynamic curved pillar-to-core conduits + gliding orbs + 3-layer core + Lv3~5 wonders
    const cy = c.ty - 20 + Math.sin(clock * 2.7) * 2.2;
    const pillars = [[-16, -2], [16, -2], [-12, -16], [12, -16]];
    const condN = lv >= 3 ? 4 : 0;
    for (let i = 0; i < condN; i++) {
      const [px, py] = pillars[i];
      const cx1 = c.tx + px * 0.45 + Math.sin(clock * 3.2 + i * 1.8) * 4;
      const cy1 = c.ty + py - 12 + Math.cos(clock * 2.8 + i) * 3;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = rgb(el.bright, 0.75 + pre * 0.25); ctx.lineWidth = 1.4 + pre * 0.8;
      ctx.beginPath(); ctx.moveTo(c.tx + px, c.ty + py);
      if (el.id === 'electric') {
        const jx = (c.tx + px + c.tx) * 0.5 + Math.sin(Math.floor(clock * 14) + i * 3) * 5;
        ctx.lineTo(jx, (c.ty + py + cy) * 0.5);
      } else {
        ctx.quadraticCurveTo(cx1, cy1, c.tx, cy);
      }
      ctx.lineTo(c.tx, cy); ctx.stroke();
      const u = (clock * (0.95 + lv * 0.18) + i * 0.25) % 1, inv = 1 - u;
      const ox = inv*inv*(c.tx + px) + 2*inv*u*cx1 + u*u*c.tx;
      const oy = inv*inv*(c.ty + py) + 2*inv*u*cy1 + u*u*cy;
      ctx.fillStyle = el.invert ? rgb(el.bright, 1) : rgb(el.core, 1);
      ctx.beginPath(); ctx.arc(ox, oy, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    // 3-Layer Core (or inverted pitch-black + magenta core for dark)
    const coreR = 7 + lv * 0.8;
    ctx.fillStyle = rgb(el.dark, 0.65); ctx.beginPath(); ctx.arc(c.tx, cy, coreR * 1.4, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = rgb(el.mid, 0.85); ctx.beginPath(); ctx.arc(c.tx, cy, coreR, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    if (el.invert) {
      ctx.strokeStyle = rgb(el.bright, 1); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(c.tx, cy, coreR * 0.65, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = rgb(el.core, 1); ctx.fill();
    } else {
      ctx.fillStyle = rgb(el.core, 1); ctx.beginPath(); ctx.arc(c.tx, cy, coreR * 0.48, 0, Math.PI * 2); ctx.fill();
    }
    // Lv.3+ orbiting pixel runes
    if (lv >= 3) {
      const rn = lv >= 5 ? 6 : 4;
      for (let i = 0; i < rn; i++) {
        const a = clock * (1.8 + lv * 0.2) + i * Math.PI * 2 / rn;
        ctx.fillStyle = rgb(el.bright, 0.95);
        ctx.fillRect(c.tx + Math.cos(a) * 18 - 1.5, cy + Math.sin(a) * 7 - 1.5, 3, 3);
      }
    }
    // Lv.5 continuous tower-top weather eye / singularity
    if (lv >= 5) {
      const eyeY = cy - 22;
      ctx.strokeStyle = rgb(el.bright, 0.9); ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.ellipse(c.tx, eyeY, 14, 6, 0, 0, Math.PI * 2); ctx.stroke();
      if (el.id === 'dark') {
        ctx.fillStyle = rgb(el.core, 1); ctx.beginPath(); ctx.arc(c.tx, eyeY, 4.5, 0, Math.PI * 2); ctx.fill();
      } else {
        for (let k = 0; k < 4; k++) {
          const u = (clock * 0.9 + k * 0.25) % 1, a = clock * 3.2 + k * Math.PI / 2;
          ctx.fillStyle = sampleLife(el, u, Math.sin(u * Math.PI));
          ctx.fillRect(c.tx + Math.cos(a) * 11 - 1.5, eyeY - u * 12, 3, 3);
        }
      }
    }

    // Passing enemy sprite on road
    if (eImg.complete) ctx.drawImage(eImg, c.enemyX - 20, c.enemyY - 40, 40, 46);

    // Projectile in flight
    if (c.proj) {
      const u = c.proj.age / c.proj.dur, px = c.tx + (c.hitX - c.tx) * u, py = (c.ty - 20) + (c.hitY - 6 - (c.ty - 20)) * u - Math.sin(u * Math.PI) * 18;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = rgb(el.mid, 0.9); ctx.beginPath(); ctx.arc(px, py, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = el.invert ? rgb(el.core, 1) : rgb(el.core, 1); ctx.beginPath(); ctx.arc(px, py, 3.5, 0, Math.PI * 2); ctx.fill();
      if (el.invert) { ctx.strokeStyle = rgb(el.bright, 1); ctx.lineWidth = 1.8; ctx.stroke(); }
      ctx.restore();
    }
  }

  // Staggered 2.5D Shockwaves & Lv.5 Tide Waves
  for (const w of POOL_W) {
    if (!w.active) continue;
    if (w.delay > 0) { w.delay = Math.max(0, w.delay - dt); continue; }
    w.age += dt; if (w.age >= w.dur) { w.active = false; continue; }
    const u = w.age / w.dur, r = w.r0 + (w.r1 - w.r0) * (1 - (1 - u)*(1 - u)), fade = 1 - u;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = fade;
    ctx.strokeStyle = rgb(w.el.bright, 0.9); ctx.lineWidth = w.lw;
    ctx.beginPath(); ctx.ellipse(w.x, w.y, r, r * PERSP_Y, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  // Forked Lightning + 0.08s afterimage
  for (const b of POOL_B) {
    if (!b.active) continue;
    b.age += dt; if (b.age >= b.dur + b.after) { b.active = false; continue; }
    const inAfter = b.age > b.dur, fade = inAfter ? (1 - (b.age - b.dur) / b.after) * 0.45 : 1 - (b.age / b.dur) * 0.5;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = fade;
    const strokeP = (lw, col) => {
      ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath();
      b.pts.forEach((p, idx) => idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)); ctx.stroke();
      if (b.br) { ctx.beginPath(); ctx.moveTo(b.br[0].x, b.br[0].y); ctx.lineTo(b.br[1].x, b.br[1].y); ctx.stroke(); }
    };
    strokeP(b.lw + 3, rgb(b.el.mid, 0.85));
    if (!inAfter) strokeP(1.5, rgb(b.el.core, 1));
    ctx.restore();
  }

  // Space-tear slashes & Ice-spikes
  for (const t of POOL_T) {
    if (!t.active) continue;
    t.age += dt; if (t.age >= t.dur) { t.active = false; continue; }
    const fade = 1 - t.age / t.dur, ux = Math.cos(t.ang), uy = Math.sin(t.ang), nx = -uy, ny = ux, w = 3.5 * fade;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = fade;
    ctx.fillStyle = rgb(t.el.bright, 0.95);
    ctx.beginPath(); ctx.moveTo(t.x - ux*t.len, t.y - uy*t.len); ctx.lineTo(t.x + nx*w, t.y + ny*w);
    ctx.lineTo(t.x + ux*t.len, t.y + uy*t.len); ctx.lineTo(t.x - nx*w, t.y - ny*w); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // Pooled 5-element physics particles
  let pAlive = 0;
  for (const p of POOL_P) {
    if (!p.active) continue;
    p.age += dt; if (p.age >= p.maxAge) { p.active = false; continue; }
    const dp = Math.pow(p.drag, dt * 60);
    if (p.kind === 'fire') p.vx += Math.sin(p.age * 16 + p.phase) * 140 * dt;
    if (p.kind === 'dark') { const dx = p.tx - p.x, dy = p.ty - p.y; p.vx += (dx * 11 - dy * 3.5) * dt; p.vy += (dy * 11 + dx * 3.5) * dt; }
    p.vx *= dp; p.vy = p.vy * dp + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.kind === 'bubble' && !p.popped && p.age / p.maxAge >= 0.76) {
      p.popped = true;
      for (let d = 0; d < 3; d++) { const a = d * Math.PI * 2 / 3; spawnP(p.el, 'drop', p.x, p.y, Math.cos(a)*45, Math.sin(a)*30 - 30, { g: 160, sz: 2.2, maxAge: 0.24 }); }
      p.active = false; continue;
    }
    pAlive++;
    const u = p.age / p.maxAge, sz = p.sz + (p.endSz - p.sz) * u, a = 1 - u * 0.85;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    if (p.kind === 'stretch') {
      ctx.strokeStyle = sampleLife(p.el, u, a); ctx.lineWidth = Math.max(1.5, sz * 0.55);
      ctx.beginPath(); ctx.moveTo(p.x - p.vx * 0.055, p.y - p.vy * 0.055); ctx.lineTo(p.x, p.y); ctx.stroke();
    } else if (p.kind === 'bubble') {
      ctx.strokeStyle = rgb(p.el.bright, a); ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(p.x, p.y, sz * 0.55, 0, Math.PI * 2); ctx.stroke();
    } else {
      ctx.fillStyle = sampleLife(p.el, u, a); ctx.fillRect(p.x - sz * 0.5, p.y - sz * 0.5, sz, sz);
    }
    ctx.restore();
  }

  document.getElementById('sFps').textContent = Math.round(fpsSmooth);
  document.getElementById('sCache').textContent = sigilCache.size + ' 张';
  document.getElementById('sPart').textContent = pAlive + ' / 220';
  document.getElementById('sField').textContent = fAlive;
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
</script>
</body>
</html>`;

const outFile = path.join(outDir, 'index.html');
fs.writeFileSync(outFile, html, 'utf8');
console.log('Generated 5x3 Matrix VFX Showcase:', outFile);
