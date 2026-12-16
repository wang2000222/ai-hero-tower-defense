/**
 * Generates the standalone PixelFX Combat Showcase & Test Bench at:
 *   build/battle-effects-preview/index.html
 * Covers all 4 upgraded combat VFX modules inspired by patch-gg/pixelfx:
 *   1. Element Matrix (5 elements x Lv1~5 progressive idle, pillar arcs, attack & 2.5D decals)
 *   2. Superweapons (3 types x Lv1~5 Charging / Ready + Lv4~5 Beacon / Release 0.2s collapse + Lv5 dim)
 *   3. 5 Heroes (Basic attack + Signature Active Skill)
 *   4. Enemy Hit / Shield-Goblin Parry / HP-Bar-Safe Statuses / Pixel Death / Boss Telegraph & Slam
 */
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const resDir = path.join(root, 'assets/resources');
const outDir = path.join(root, 'build/battle-effects-preview');
fs.mkdirSync(outDir, { recursive: true });

function readPngBase64(rel) {
  const full = path.join(resDir, rel);
  if (!fs.existsSync(full)) return '';
  return 'data:image/png;base64,' + fs.readFileSync(full).toString('base64');
}

const facilities = {
  'matrix-fire': readPngBase64('facilities/matrix-fire.png'),
  'matrix-ice': readPngBase64('facilities/matrix-ice.png'),
  'matrix-electric': readPngBase64('facilities/matrix-electric.png'),
  'matrix-poison': readPngBase64('facilities/matrix-poison.png'),
  'matrix-dark': readPngBase64('facilities/matrix-dark.png'),
  'superweapon-nuke': readPngBase64('facilities/superweapon-nuke.png'),
  'superweapon-mind_control': readPngBase64('facilities/superweapon-mind_control.png'),
  'superweapon-disassemble': readPngBase64('facilities/superweapon-disassemble.png'),
};

const heroes = {
  deepseek: { name: '奔雷斥候 (DeepSeek)', skill: '鲸跃追猎', color: '#44C8FF', img: readPngBase64('heroes/deepseek/idle.png') },
  claude: { name: '燧火工匠 (Claude)', skill: '炽纹火域', color: '#FF8C42', img: readPngBase64('heroes/claude/idle.png') },
  chatgpt: { name: '铁角卫士 (ChatGPT)', skill: '龙鳞盾墙', color: '#3ED698', img: readPngBase64('heroes/chatgpt/idle.png') },
  gemini: { name: '星轨技师 (Gemini)', skill: '双星火力廊', color: '#B37BFF', img: readPngBase64('heroes/gemini/idle.png') },
  doubao: { name: '霜铃术士 (豆包)', skill: '极寒铃域', color: '#7BE8FF', img: readPngBase64('heroes/doubao/idle.png') },
};

const enemies = [
  { id: 0, name: '哥布林杂兵', img: readPngBase64('enemies/goblin-grunt/idle.png') || readPngBase64('enemies/forest/forest-3.png'), isShield: false, isBoss: false },
  { id: 2, name: '铁盾步兵 (盾兵)', img: readPngBase64('enemies/shield-goblin/idle.png') || readPngBase64('enemies/forest/forest-14.png'), isShield: true, isBoss: false },
  { id: 5, name: '石甲巨人', img: readPngBase64('enemies/goblin-giant/idle.png') || readPngBase64('enemies/forest/forest-13.png'), isShield: false, isBoss: false },
  { id: 15, name: '哥布林暴君 (Boss)', img: readPngBase64('enemies/forest/forest-15.png'), isShield: false, isBoss: true },
];

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>PixelFX 战斗特效独立验收台 · 4大模块预览</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; font-family: "Microsoft YaHei", "PingFang SC", system-ui, sans-serif; }
  body { margin: 0; background: #14100d; color: #f4ead8; display: flex; min-height: 100vh; }
  #sidebar { width: 410px; padding: 14px; background: #211812; border-right: 2px solid #6b4e2b; overflow-y: auto; max-height: 100vh; }
  #stage-wrap { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 12px; gap: 10px; }
  h1 { font-size: 16px; margin: 0 0 8px; color: #ffd978; letter-spacing: 0.5px; }
  h2 { font-size: 13px; margin: 11px 0 6px; color: #f0c26b; border-bottom: 1px solid #4a3723; padding-bottom: 3px; }
  .row { display: flex; flex-wrap: wrap; gap: 5px; margin-bottom: 6px; align-items: center; }
  button, select { background: #31241a; color: #f6ecd9; border: 1px solid #755632; border-radius: 6px; padding: 5px 8px; font-size: 12px; cursor: pointer; }
  button:hover { background: #463324; border-color: #ffd470; }
  button.active { background: #9b6a1c; border-color: #ffe27a; color: #fffaf0; font-weight: 700; }
  button.primary { background: linear-gradient(180deg, #cf7a1f, #9c4f12); border-color: #ffd97a; color: #fff9e8; font-weight: 700; }
  #metrics { display: flex; flex-wrap: wrap; gap: 12px; font-size: 12px; background: #211812; padding: 8px 14px; border-radius: 8px; border: 1px solid #6b4e2b; }
  #metrics span b { color: #ffd978; }
  canvas { border: 2px solid #8a6437; border-radius: 12px; box-shadow: 0 12px 38px rgba(0,0,0,0.65); max-width: 100%; }
</style>
</head>
<body>
<div id="sidebar">
  <h1>⚔ PixelFX 四大模块战斗特效验收台</h1>
  <div class="row">
    <button class="primary" onclick="triggerPanorama()">✨ 一键全景演武 (四大模块同屏)</button>
    <button onclick="resetStage()">重置舞台</button>
  </div>

  <h2>1. 元素矩阵 (5元素 × Lv1~5 递增 + 2.5D地面残留)</h2>
  <div class="row" id="elemRow">
    <button data-el="fire" class="active" onclick="setElement('fire')">🔥 火焰</button>
    <button data-el="ice" onclick="setElement('ice')">❄ 冰霜</button>
    <button data-el="electric" onclick="setElement('electric')">⚡ 雷电</button>
    <button data-el="poison" onclick="setElement('poison')">☠ 毒素</button>
    <button data-el="dark" onclick="setElement('dark')">🌑 暗影</button>
  </div>
  <div class="row" id="lvRow">
    <span>等级:</span>
    <button data-lv="1" onclick="setMatrixLv(1)">Lv1</button>
    <button data-lv="2" onclick="setMatrixLv(2)">Lv2</button>
    <button data-lv="3" onclick="setMatrixLv(3)">Lv3</button>
    <button data-lv="4" onclick="setMatrixLv(4)">Lv4</button>
    <button data-lv="5" class="active" onclick="setMatrixLv(5)">Lv5</button>
    <button onclick="fireMatrix()">发射矩阵攻击</button>
  </div>

  <h2>2. 超级武器 (蓄能 / 就绪+Lv4~5信标 / 0.2s坍缩爆发+Lv5压暗)</h2>
  <div class="row" id="swRow">
    <button data-sw="nuke" class="active" onclick="setSw('nuke')">☢ 核弹打击</button>
    <button data-sw="mind_control" onclick="setSw('mind_control')">🔮 心灵控制</button>
    <button data-sw="disassemble" onclick="setSw('disassemble')">⚙ 拆解重组</button>
  </div>
  <div class="row">
    <button onclick="setSwState('charging')">蓄能态 (65%)</button>
    <button onclick="setSwState('ready')">就绪态+信标</button>
    <button class="primary" onclick="triggerSuperweapon()">触发释放爆发 (Lv5)</button>
  </div>

  <h2>3. 五位英雄 (普攻弹道 + 专属主动技)</h2>
  <div class="row" id="heroRow">
    <button data-hero="deepseek" class="active" onclick="setHero('deepseek')">奔雷斥候</button>
    <button data-hero="claude" onclick="setHero('claude')">燧火工匠</button>
    <button data-hero="chatgpt" onclick="setHero('chatgpt')">铁角卫士</button>
    <button data-hero="gemini" onclick="setHero('gemini')">星轨技师</button>
    <button data-hero="doubao" onclick="setHero('doubao')">霜铃术士</button>
  </div>
  <div class="row">
    <button onclick="fireHeroBasic()">普攻特效</button>
    <button class="primary" onclick="castHeroSkill()">释放当前英雄主动技</button>
    <button onclick="castAllHeroSkills()">五英雄齐放演武</button>
  </div>

  <h2>4. 敌人受击 · 盾兵格挡 · 状态(不遮血条) · 死亡 · Boss</h2>
  <div class="row">
    <button onclick="triggerEnemyHit('normal')">普攻0.08s闪白</button>
    <button onclick="triggerEnemyHit('crit')">暴击星爆</button>
    <button onclick="triggerEnemyHit('parry')">🛡 盾兵正面格挡弹反</button>
    <button onclick="triggerEnemyDeath()">像素消散+金币</button>
  </div>
  <div class="row">
    <button onclick="toggleStatus('burn')">🔥 灼烧</button>
    <button onclick="toggleStatus('slow')">❄ 减速</button>
    <button onclick="toggleStatus('freeze')">🧊 3秒冰壳</button>
    <button onclick="toggleStatus('shock')">⚡ 感电电丝</button>
    <button onclick="toggleStatus('poison')">☠ 中毒气泡</button>
    <button onclick="toggleStatus('armorShred')">🛡 破甲</button>
    <button onclick="toggleStatus('commanderMark')">🎯 集火标</button>
  </div>
  <div class="row">
    <button class="primary" onclick="triggerBossEvent()">👹 Boss登场预警+震荡波</button>
    <span>画质上限:</span>
    <button id="qHigh" class="active" onclick="setTier('high')">高(280)</button>
    <button id="qMed" onclick="setTier('medium')">中(180)</button>
    <button id="qLow" onclick="setTier('low')">低(100)</button>
  </div>
</div>

<div id="stage-wrap">
  <div id="metrics">
    <span>FPS: <b id="mFps">60</b></span>
    <span>对象池粒子: <b id="mParticles">0 / 280</b></span>
    <span>2.5D地面环: <b id="mRings">0</b></span>
    <span>命中/格挡星爆: <b id="mClashes">0</b></span>
    <span>2.5D透视比: <b>0.76</b></span>
    <span>画质档位: <b id="mTier">高画质</b></span>
  </div>
  <canvas id="cv" width="760" height="720"></canvas>
</div>

<script>
const FACILITIES = ${JSON.stringify(facilities)};
const HEROES = ${JSON.stringify(heroes)};
const ENEMIES = ${JSON.stringify(enemies)};
const PERSP_Y = 0.76;
const BUDGETS = { high: 280, medium: 180, low: 100 };

const RAMPS = {
  fire:     { dark: '#6c180c', mid: '#f25c20', bright: '#ffc244', hot: '#fffbe0' },
  ice:      { dark: '#1a4e80', mid: '#52c6f8', bright: '#bcf4ff', hot: '#ffffff' },
  electric: { dark: '#2c2a8e', mid: '#58a8ff', bright: '#b0ecff', hot: '#ffffff' },
  poison:   { dark: '#184e1a', mid: '#4ecc48', bright: '#a8fa76', hot: '#ecffd0' },
  dark:     { dark: '#240c3e', mid: '#9442e4', bright: '#d494ff', hot: '#f8e8ff' },
  gold:     { dark: '#7a420e', mid: '#f2b22a', bright: '#ffea76', hot: '#fffce8' },
  parry:    { dark: '#226684', mid: '#7ce8ff', bright: '#dcfaff', hot: '#ffffff' },
  boss:     { dark: '#700e12', mid: '#ec362e', bright: '#ffa244', hot: '#fff4c8' },
  shield:   { dark: '#10563e', mid: '#3ed698', bright: '#f2de80', hot: '#fffce2' },
  star:     { dark: '#441e7e', mid: '#a66eff', bright: '#e0c0ff', hot: '#fff8ff' },
};

const imgs = {};
for (const [k, s] of Object.entries(FACILITIES)) { if (s) { const i = new Image(); i.src = s; imgs['fac:' + k] = i; } }
for (const [k, h] of Object.entries(HEROES)) { if (h.img) { const i = new Image(); i.src = h.img; imgs['hero:' + k] = i; } }
for (const e of ENEMIES) { if (e.img) { const i = new Image(); i.src = e.img; imgs['enemy:' + e.id] = i; } }

const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');

let clock = 0, tier = 'high', elem = 'fire', matrixLv = 5, swType = 'nuke', swState = 'ready', heroId = 'deepseek';
let edgeDimTimer = 0, shakeTimer = 0, shakeAmp = 0;

// Strictly pre-allocated object pools (zero per-frame allocations)
const POOL_P = Array.from({ length: 280 }, () => ({ active: false }));
const POOL_R = Array.from({ length: 64 }, () => ({ active: false }));
const POOL_C = Array.from({ length: 44 }, () => ({ active: false }));
const POOL_B = Array.from({ length: 36 }, () => ({ active: false }));
let zones = [], decals = [], projectiles = [];

const MATRIX_POS = { x: 145, y: 245 };
const SW_POS = { x: 145, y: 520 };
const HERO_POS = { x: 350, y: 540 };
let enemies = [];

function spawnDefaultEnemies() {
  enemies = [
    { uid: 1, id: 2, name: '铁盾步兵', x: 560, y: 240, hp: 520, maxHp: 700, flash: 0, isShield: true, isBoss: false, statuses: { burn: true, commanderMark: true } },
    { uid: 2, id: 0, name: '哥布林杂兵', x: 635, y: 345, hp: 280, maxHp: 420, flash: 0, isShield: false, isBoss: false, statuses: { freeze: true, armorShred: true } },
    { uid: 3, id: 5, name: '石甲巨人', x: 535, y: 445, hp: 640, maxHp: 900, flash: 0, isShield: false, isBoss: false, statuses: { shock: true, poison: true } },
    { uid: 4, id: 15, name: '哥布林暴君', x: 625, y: 565, hp: 1400, maxHp: 2000, flash: 0, isShield: false, isBoss: true, statuses: { slow: true } },
  ];
}
spawnDefaultEnemies();

function activeCount(pool) { let n = 0; for (let i = 0; i < pool.length; i++) if (pool[i].active) n++; return n; }
function spawnP(x, y, vx, vy, kind, ramp, opts = {}) {
  const cap = BUDGETS[tier];
  if (activeCount(POOL_P) >= cap) return;
  for (let i = 0; i < POOL_P.length; i++) {
    const p = POOL_P[i];
    if (!p.active) {
      p.active = true; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.kind = kind; p.ramp = ramp;
      p.g = opts.g ?? 0; p.drag = opts.drag ?? 0.93; p.sz = opts.sz ?? 4.2; p.endSz = opts.endSz ?? 0.8;
      p.age = 0; p.maxAge = opts.maxAge ?? 0.45; p.bounceY = opts.bounceY ?? NaN;
      return;
    }
  }
}
function spawnR(kind, x, y, r0, r1, dur, lw, segs, rot, ramp) {
  let slot = POOL_R.find(r => !r.active) || POOL_R[0];
  Object.assign(slot, { active: true, kind, x, y, r0, r1, dur, lw, segs, rot, ramp, age: 0 });
}
function spawnC(kind, x, y, ang, sz, dur, ramp) {
  let slot = POOL_C.find(c => !c.active) || POOL_C[0];
  Object.assign(slot, { active: true, kind, x, y, ang, sz, dur, ramp, age: 0 });
}
function spawnB(kind, x0, y0, x1, y1, w, dur, ramp) {
  let slot = POOL_B.find(b => !b.active) || POOL_B[0];
  Object.assign(slot, { active: true, kind, x0, y0, x1, y1, w, dur, ramp, age: 0, seed: Math.random() * 999 });
}

function setElement(e) {
  elem = e;
  document.querySelectorAll('#elemRow button').forEach(b => b.classList.toggle('active', b.dataset.el === e));
  fireMatrix();
}
function setMatrixLv(lv) {
  matrixLv = lv;
  document.querySelectorAll('#lvRow button[data-lv]').forEach(b => b.classList.toggle('active', Number(b.dataset.lv) === lv));
  fireMatrix();
}
function setSw(s) {
  swType = s;
  document.querySelectorAll('#swRow button').forEach(b => b.classList.toggle('active', b.dataset.sw === s));
}
function setSwState(st) {
  swState = st;
  if (st === 'ready') {
    const r = swType === 'nuke' ? RAMPS.fire : swType === 'mind_control' ? RAMPS.dark : RAMPS.parry;
    spawnR('broken', SW_POS.x, SW_POS.y + 16, 12, 62, 0.48, 3, 6, 2.2, r);
    spawnC('star', SW_POS.x, SW_POS.y - 14, 0, 26, 0.3, r);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      spawnP(SW_POS.x, SW_POS.y, Math.cos(a) * 90, Math.sin(a) * 65 - 45, 'spark', r, { g: 120, maxAge: 0.44 });
    }
  }
}
function setHero(h) {
  heroId = h;
  document.querySelectorAll('#heroRow button').forEach(b => b.classList.toggle('active', b.dataset.hero === h));
}
function setTier(t) {
  tier = t;
  document.getElementById('qHigh').classList.toggle('active', t === 'high');
  document.getElementById('qMed').classList.toggle('active', t === 'medium');
  document.getElementById('qLow').classList.toggle('active', t === 'low');
  document.getElementById('mTier').textContent = t === 'high' ? '高画质' : t === 'medium' ? '中画质' : '低画质';
}

function fireMatrix() {
  const tgt = enemies[0];
  const ramp = RAMPS[elem];
  if (elem === 'electric') {
    spawnB('lightning', MATRIX_POS.x, MATRIX_POS.y - 24, tgt.x, tgt.y - 12, 4.2, 0.28, ramp);
    spawnB('lightning', tgt.x, tgt.y - 12, enemies[2].x, enemies[2].y - 12, 3.2, 0.28, ramp);
    emitElementHit(tgt.x, tgt.y, elem, matrixLv);
    enemies[0].flash = 0.08; enemies[2].statuses.shock = true;
  } else {
    projectiles.push({ kind: elem, x0: MATRIX_POS.x, y0: MATRIX_POS.y - 24, x1: tgt.x, y1: tgt.y - 10, age: 0, dur: 0.32, lv: matrixLv });
  }
}

function emitElementHit(x, y, el, lv) {
  const ramp = RAMPS[el];
  const r = 42 + lv * 7;
  if (el === 'dark') spawnR('implosion', x, y, r * 1.15, 6, 0.4, 3.2, 6, -3.2, ramp);
  else if (el === 'ice') spawnR('frost', x, y, 12, r, 0.45, 2.8, 6, 0.4, ramp);
  else spawnR('broken', x, y, 12, r, 0.4, 3.0, 6, 1.8, ramp);
  spawnC('star', x, y - 10, 0.2, 16 + lv * 2.2, 0.2, ramp);
  decals.push({ kind: el, x, y: y + 4, r: 28 + lv * 4, age: 0, dur: 3.2 });
  const n = 8 + lv * 2;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
    const spd = 65 + Math.random() * 90;
    if (el === 'dark') {
      const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r * PERSP_Y;
      spawnP(px, py, (x - px) * 2.6, (y - py) * 2.6, 'shard', ramp, { maxAge: 0.36, sz: 4.5 });
    } else if (el === 'poison') {
      spawnP(x + (Math.random() - 0.5) * 34, y, (Math.random() - 0.5) * 18, -40 - Math.random() * 40, 'bubble', ramp, { g: -20, sz: 3.5, endSz: 6.5, maxAge: 0.58 });
    } else {
      spawnP(x, y - 8, Math.cos(a) * spd, Math.sin(a) * spd * 0.65 - 45, el === 'ice' ? 'ice' : 'ember', ramp, { g: el === 'fire' ? -45 : 190, maxAge: 0.45, bounceY: y + 8 });
    }
  }
}

function triggerSuperweapon() {
  const cx = 480, cy = 365;
  const ramp = swType === 'nuke' ? RAMPS.fire : swType === 'mind_control' ? RAMPS.dark : RAMPS.gold;
  // 0.2s inward collapse anticipation
  spawnR('implosion', cx, cy, 118, 6, 0.2, 4.0, 8, 5.5, ramp);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const sx = cx + Math.cos(a) * 104, sy = cy + Math.sin(a) * 104 * PERSP_Y;
    spawnP(sx, sy, (cx - sx) * 4.8, (cy - sy) * 4.8, 'spark', ramp, { maxAge: 0.2, sz: 4.8 });
  }
  edgeDimTimer = 0.18;
  shakeTimer = 0.26; shakeAmp = 6.5;
  if (swType === 'nuke') {
    spawnB('sw_beam', cx, 0, cx, cy, 46, 0.72, ramp);
    for (let l = 0; l < 3; l++) spawnR('broken', cx, cy, 14, 155 + l * 48, 0.65 + l * 0.12, 4.5 - l * 0.8, 8, l % 2 ? -1.4 : 1.5, l === 0 ? RAMPS.gold : ramp);
    spawnC('crit', cx, cy - 12, 0, 44, 0.34, RAMPS.gold);
    decals.push({ kind: 'fire', x: cx, y: cy + 4, r: 78, age: 0, dur: 4.0 });
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2, spd = 85 + Math.random() * 145;
      spawnP(cx, cy - 8, Math.cos(a) * spd, Math.sin(a) * spd * 0.6 - 70, 'ember', ramp, { g: 150, maxAge: 0.65, bounceY: cy + 16 });
    }
  } else if (swType === 'mind_control') {
    spawnB('sw_scan', cx, cy, cx, cy, 130, 0.76, ramp);
    spawnR('rune', cx, cy, 24, 145, 0.72, 3.2, 6, 2.4, ramp);
    enemies.forEach(e => { spawnR('rune', e.x, e.y, 10, 36, 0.6, 2.2, 6, -3.2, ramp); spawnC('star', e.x, e.y - 16, 0.4, 18, 0.26, ramp); });
  } else {
    spawnB('sw_beam', cx, 40, cx, cy, 38, 0.76, RAMPS.gold);
    spawnR('broken', cx, cy, 16, 130, 0.68, 3.8, 6, 2.0, RAMPS.gold);
    spawnR('rune', cx, cy, 14, 86, 0.6, 2.4, 6, -2.5, RAMPS.parry);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      spawnP(cx, cy - 10, Math.cos(a) * 115, Math.sin(a) * 70 - 65, 'shard', i % 2 ? RAMPS.parry : RAMPS.gold, { g: 185, maxAge: 0.56, bounceY: cy + 10 });
    }
  }
}

function fireHeroBasic() {
  const tgt = enemies[1];
  const mapKind = { deepseek: 'electric', claude: 'fire', chatgpt: 'shield', gemini: 'star', doubao: 'ice' }[heroId];
  projectiles.push({ kind: mapKind, x0: HERO_POS.x, y0: HERO_POS.y - 26, x1: tgt.x, y1: tgt.y - 12, age: 0, dur: 0.26, lv: 3 });
}

function castHeroSkill(forcedId) {
  const id = forcedId || heroId;
  if (id === 'deepseek') {
    const dest = { x: 470, y: 255 };
    spawnB('dash', HERO_POS.x, HERO_POS.y, dest.x, dest.y, 24, 0.42, RAMPS.electric);
    spawnB('lightning', HERO_POS.x, HERO_POS.y - 16, dest.x, dest.y - 16, 4.0, 0.28, RAMPS.electric);
    spawnR('broken', dest.x, dest.y, 16, 98, 0.5, 3.4, 8, 3.4, RAMPS.electric);
    spawnC('crit', dest.x, dest.y - 12, 0, 28, 0.26, RAMPS.parry);
    enemies[0].statuses.commanderMark = true;
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; spawnP(dest.x, dest.y - 8, Math.cos(a) * 115, Math.sin(a) * 80, 'spark', RAMPS.electric, { maxAge: 0.34 }); }
  } else if (id === 'claude') {
    zones = zones.filter(z => z.kind !== 'burn');
    zones.push({ kind: 'burn', x: 430, y: 315, r: 74, rem: 5.0, dur: 5.0 });
    emitElementHit(430, 315, 'fire', 4);
  } else if (id === 'chatgpt') {
    zones = zones.filter(z => z.kind !== 'shield_wall');
    zones.push({ kind: 'shield_wall', x: 515, y: 410, r: 68, rem: 5.0, dur: 5.0 });
    spawnC('parry', 535, 398, 0.15, 22, 0.26, RAMPS.shield);
    for (let i = 0; i < 10; i++) { const a = Math.random() * Math.PI * 2; spawnP(535, 398, Math.cos(a) * 85, Math.sin(a) * 55 - 40, 'ice', RAMPS.shield, { g: 185, maxAge: 0.4, bounceY: 420 }); }
  } else if (id === 'gemini') {
    zones = zones.filter(z => z.kind !== 'star_lane');
    zones.push({ kind: 'star_lane', x: 350, y: 525, ex: 660, ey: 205, r: 46, rem: 4.5, dur: 4.5 });
  } else if (id === 'doubao') {
    zones = zones.filter(z => z.kind !== 'freeze');
    zones.push({ kind: 'freeze', x: 605, y: 355, r: 76, rem: 3.2, dur: 3.2 });
    spawnR('frost', 605, 355, 14, 96, 0.56, 3.2, 6, 0.6, RAMPS.ice);
    spawnC('crit', 605, 345, 0.4, 28, 0.28, RAMPS.ice);
    enemies[1].statuses.freeze = true;
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; spawnP(605, 345, Math.cos(a) * 95, Math.sin(a) * 68 - 35, 'ice', RAMPS.ice, { g: 170, maxAge: 0.48, bounceY: 368 }); }
  }
}

function castAllHeroSkills() {
  ['deepseek', 'claude', 'chatgpt', 'gemini', 'doubao'].forEach(castHeroSkill);
}

function triggerEnemyHit(mode) {
  const tgt = mode === 'parry' ? enemies[0] : enemies[2];
  tgt.flash = mode === 'normal' ? 0.08 : 0.11;
  if (mode === 'parry') {
    spawnC('parry', tgt.x - 10, tgt.y - 16, -0.2, 24, 0.26, RAMPS.parry);
    spawnR('broken', tgt.x, tgt.y - 6, 6, 28, 0.24, 2.2, 4, 2.2, RAMPS.parry);
    for (let i = 0; i < 10; i++) {
      const a = Math.PI + (Math.random() - 0.5) * 1.4;
      spawnP(tgt.x - 10, tgt.y - 16, Math.cos(a) * 110, Math.sin(a) * 75 - 40, 'spark', RAMPS.parry, { g: 220, maxAge: 0.34, bounceY: tgt.y + 4 });
    }
  } else {
    spawnC(mode === 'crit' ? 'crit' : 'star', tgt.x, tgt.y - 14, Math.random(), mode === 'crit' ? 22 : 13, 0.2, mode === 'crit' ? RAMPS.gold : RAMPS.parry);
    for (let i = 0; i < (mode === 'crit' ? 10 : 5); i++) {
      const a = Math.random() * Math.PI * 2;
      spawnP(tgt.x, tgt.y - 14, Math.cos(a) * 95, Math.sin(a) * 65 - 30, 'spark', mode === 'crit' ? RAMPS.gold : RAMPS.fire, { g: 160, maxAge: 0.3 });
    }
  }
}

function toggleStatus(st) {
  enemies.forEach(e => { e.statuses[st] = !e.statuses[st]; });
}

function triggerEnemyDeath() {
  const e = enemies[1];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    spawnP(e.x, e.y - 14, Math.cos(a) * 70, Math.sin(a) * 48 - 52, 'shard', RAMPS.gold, { g: 210, maxAge: 0.5, bounceY: e.y + 4 });
  }
  for (let i = 0; i < 5; i++) {
    spawnP(e.x + (Math.random() - 0.5) * 18, e.y - 16, (Math.random() - 0.5) * 35, -75 - Math.random() * 40, 'coin', RAMPS.gold, { g: 130, sz: 4.5, maxAge: 0.62 });
  }
}

function triggerBossEvent() {
  const b = enemies[3];
  spawnR('boss_warn', b.x, b.y + 4, 42, 112, 1.0, 3.6, 8, 1.8, RAMPS.boss);
  spawnR('broken', b.x, b.y + 4, 16, 128, 0.6, 4.2, 6, -2.2, RAMPS.gold);
  spawnC('crit', b.x, b.y - 16, 0, 34, 0.32, RAMPS.boss);
  shakeTimer = 0.22; shakeAmp = 5.5;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    spawnP(b.x, b.y - 6, Math.cos(a) * 105, Math.sin(a) * 65 - 55, 'shard', RAMPS.boss, { g: 210, maxAge: 0.52, bounceY: b.y + 8 });
  }
}

function triggerPanorama() {
  resetStage();
  setElement('fire'); setMatrixLv(5);
  setSw('nuke'); setSwState('ready');
  castHeroSkill('claude');
  castHeroSkill('chatgpt');
  castHeroSkill('gemini');
  castHeroSkill('doubao');
  castHeroSkill('deepseek');
  triggerEnemyHit('parry');
  triggerBossEvent();
}

function resetStage() {
  POOL_P.forEach(p => p.active = false);
  POOL_R.forEach(r => r.active = false);
  POOL_C.forEach(c => c.active = false);
  POOL_B.forEach(b => b.active = false);
  zones = []; decals = []; projectiles = [];
  spawnDefaultEnemies();
}

function drawBrokenEllipse(x, y, rx, ry, segs, rot, lw, color) {
  const step = (Math.PI * 2) / segs, span = step * 0.64;
  ctx.strokeStyle = color; ctx.lineWidth = lw;
  for (let s = 0; s < segs; s++) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, rot + s * step, rot + s * step + span);
    ctx.stroke();
  }
}

function drawStar4(x, y, sz, ang, color) {
  ctx.fillStyle = color; ctx.beginPath();
  for (let k = 0; k < 8; k++) {
    const a = ang + k * Math.PI / 4, d = k % 2 === 0 ? sz : sz * 0.24;
    const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d;
    k === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fill();
}

function drawTowerSection() {
  // 1. Element Matrix Lv1~5
  const mp = MATRIX_POS, ramp = RAMPS[elem];
  const rx = 44 + (matrixLv - 1) * 4, ry = rx * PERSP_Y;
  // 2.5D ground rune array
  ctx.strokeStyle = ramp.dark; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.ellipse(mp.x, mp.y + 22, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = ramp.mid; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(mp.x, mp.y + 22, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
  if (matrixLv >= 2) {
    ctx.strokeStyle = ramp.bright; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.ellipse(mp.x, mp.y + 22, rx * 0.78, ry * 0.78, 0, 0, Math.PI * 2); ctx.stroke();
  }
  if (matrixLv >= 4) drawBrokenEllipse(mp.x, mp.y + 22, rx * 1.15, ry * 1.15, matrixLv >= 5 ? 6 : 4, -clock * 1.3, 1.8, ramp.bright);

  const mImg = imgs['fac:matrix-' + elem];
  if (mImg && mImg.complete) ctx.drawImage(mImg, mp.x - 42, mp.y - 54, 84, 96);
  // Pillar-to-core arcs + rising motes + Lv5 micro-climate
  const cy = mp.y - 24 + Math.sin(clock * 2.8) * 3;
  const conduits = matrixLv >= 4 ? 4 : matrixLv >= 2 ? 2 : 0;
  const anchors = [[-22, -4], [22, -4], [-17, -28], [17, -28]];
  for (let i = 0; i < conduits; i++) {
    const [ax, ay] = anchors[i];
    ctx.strokeStyle = ramp.bright; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(mp.x + ax, mp.y + ay);
    ctx.lineTo(mp.x + ax * 0.5 + Math.sin(Math.floor(clock * 10) + i * 2) * 5, (mp.y + ay + cy) * 0.5);
    ctx.lineTo(mp.x, cy); ctx.stroke();
  }
  drawStar4(mp.x, cy, 7 + matrixLv * 1.5, clock * 0.7, ramp.hot);
  for (let m = 0; m < matrixLv + 1; m++) {
    const u = (clock * 0.65 + m / (matrixLv + 1)) % 1;
    ctx.globalAlpha = Math.sin(u * Math.PI);
    ctx.fillStyle = ramp.bright;
    ctx.fillRect(mp.x + Math.sin(clock * 2.5 + m * 2) * 18 - 2, mp.y + 4 - u * 48, 4, 4);
    ctx.globalAlpha = 1;
  }

  // 2. Superweapon Charging / Ready + Lv4~5 Beacon
  const sp = SW_POS, swR = swType === 'nuke' ? RAMPS.fire : swType === 'mind_control' ? RAMPS.dark : RAMPS.parry;
  const prog = swState === 'ready' ? 1 : 0.65;
  ctx.strokeStyle = '#1d140f'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.ellipse(sp.x, sp.y + 24, 48, 48 * PERSP_Y, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = swState === 'ready' ? RAMPS.gold.bright : swR.mid; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(sp.x, sp.y + 24, 48, 48 * PERSP_Y, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog); ctx.stroke();
  const sImg = imgs['fac:superweapon-' + swType];
  if (sImg && sImg.complete) ctx.drawImage(sImg, sp.x - 42, sp.y - 52, 84, 96);
  if (swState === 'ready') {
    const pulse = 0.5 + 0.5 * Math.sin(clock * 5);
    ctx.fillStyle = swR.mid; ctx.globalAlpha = 0.25 + pulse * 0.16;
    ctx.fillRect(sp.x - 8, sp.y - 160, 16, 140);
    ctx.fillStyle = RAMPS.gold.hot; ctx.globalAlpha = 0.65 + pulse * 0.25;
    ctx.fillRect(sp.x - 2.5, sp.y - 165, 5, 145);
    ctx.globalAlpha = 1;
    drawStar4(sp.x, sp.y - 22, 11 + pulse * 3, clock, RAMPS.gold.hot);
  }

  // 3. Active Hero Showcase Anchor
  const hp = HERO_POS;
  ctx.fillStyle = 'rgba(18,28,14,0.45)';
  ctx.beginPath(); ctx.ellipse(hp.x, hp.y + 18, 28, 12, 0, 0, Math.PI * 2); ctx.fill();
  const hImg = imgs['hero:' + heroId];
  if (hImg && hImg.complete) ctx.drawImage(hImg, hp.x - 38, hp.y - 68, 76, 86);
}

function drawZones() {
  for (const z of zones) {
    const ry = z.r * PERSP_Y, fade = Math.min(1, z.rem / 0.6), pulse = 0.5 + 0.5 * Math.sin(clock * 7);
    ctx.save(); ctx.globalAlpha = fade;
    if (z.kind === 'burn') {
      ctx.fillStyle = 'rgba(242,92,32,0.28)'; ctx.beginPath(); ctx.ellipse(z.x, z.y, z.r, ry, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = RAMPS.fire.dark; ctx.lineWidth = 5; ctx.stroke();
      ctx.strokeStyle = RAMPS.fire.bright; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.strokeStyle = RAMPS.fire.hot; ctx.lineWidth = 1.4;
      for (let k = 0; k < 6; k++) {
        const a0 = clock * 1.1 + k * Math.PI / 3, a1 = a0 + Math.PI * 2 / 3;
        ctx.beginPath(); ctx.moveTo(z.x + Math.cos(a0) * z.r * 0.88, z.y + Math.sin(a0) * ry * 0.88);
        ctx.lineTo(z.x + Math.cos(a1) * z.r * 0.88, z.y + Math.sin(a1) * ry * 0.88); ctx.stroke();
      }
    } else if (z.kind === 'shield_wall') {
      ctx.fillStyle = 'rgba(40,165,118,0.24)'; ctx.beginPath(); ctx.ellipse(z.x, z.y, z.r, ry, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = RAMPS.shield.bright; ctx.lineWidth = 2.4; ctx.stroke();
      for (let s = 0; s < 6; s++) {
        const a0 = Math.PI * 0.1 + (s / 6) * Math.PI * 0.8, a1 = Math.PI * 0.1 + ((s + 1) / 6) * Math.PI * 0.8;
        const x0 = z.x + Math.cos(a0) * z.r * 0.9, y0 = z.y + Math.sin(a0) * ry * 0.55;
        const x1 = z.x + Math.cos(a1) * z.r * 0.9, y1 = z.y + Math.sin(a1) * ry * 0.55;
        ctx.fillStyle = 'rgba(62,214,152,0.42)';
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x1, y1 - 40); ctx.lineTo(x0, y0 - 40); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = RAMPS.gold.bright; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.moveTo(x0, y0 - 40); ctx.lineTo(x1, y1 - 40); ctx.moveTo(x0, y0); ctx.lineTo(x0, y0 - 40); ctx.stroke();
      }
    } else if (z.kind === 'star_lane') {
      const dx = z.ex - z.x, dy = z.ey - z.y, len = Math.hypot(dx, dy), nx = -dy / len, ny = dx / len;
      ctx.strokeStyle = 'rgba(92,42,175,0.34)'; ctx.lineWidth = z.r * 1.1; ctx.beginPath(); ctx.moveTo(z.x, z.y); ctx.lineTo(z.ex, z.ey); ctx.stroke();
      for (const s of [-1, 1]) {
        ctx.strokeStyle = RAMPS.star.bright; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.moveTo(z.x + nx * z.r * 0.4 * s, z.y + ny * z.r * 0.4 * s);
        ctx.lineTo(z.ex + nx * z.r * 0.4 * s, z.ey + ny * z.r * 0.4 * s); ctx.stroke();
      }
      ctx.strokeStyle = RAMPS.star.hot; ctx.lineWidth = 3.5 + pulse * 1.6;
      ctx.beginPath(); ctx.moveTo(z.x, z.y); ctx.lineTo(z.ex, z.ey); ctx.stroke();
      drawStar4(z.ex, z.ey, 15 + pulse * 4, clock * 2, RAMPS.star.hot);
    } else if (z.kind === 'freeze') {
      ctx.fillStyle = 'rgba(82,198,248,0.28)'; ctx.beginPath(); ctx.ellipse(z.x, z.y, z.r, ry, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = RAMPS.ice.bright; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.strokeStyle = RAMPS.ice.hot; ctx.lineWidth = 1.5;
      for (let k = 0; k < 6; k++) {
        const a = -clock * 0.9 + k * Math.PI / 3;
        ctx.beginPath(); ctx.moveTo(z.x + Math.cos(a) * z.r * 0.2, z.y + Math.sin(a) * ry * 0.2);
        ctx.lineTo(z.x + Math.cos(a) * z.r * 0.92, z.y + Math.sin(a) * ry * 0.92); ctx.stroke();
      }
    }
    ctx.restore();
  }
}

function drawEnemiesAndStatuses() {
  for (const e of enemies) {
    const scale = e.isBoss ? 1.25 : 0.95;
    // Ground contact shadow
    ctx.fillStyle = 'rgba(14,20,10,0.52)';
    ctx.beginPath(); ctx.ellipse(e.x, e.y + 6, 20 * scale, 9 * scale, 0, 0, Math.PI * 2); ctx.fill();
    // Enemy sprite (with 0.08s hit flash)
    const img = imgs['enemy:' + e.id];
    const w = 64 * scale, h = 76 * scale;
    if (img && img.complete) {
      ctx.save();
      if (e.flash > 0) ctx.filter = 'brightness(3.2) contrast(1.2)';
      ctx.drawImage(img, e.x - w * 0.5, e.y - h + 10, w, h);
      ctx.restore();
    }
    // HP Bar strictly at y - 48
    const bw = e.isBoss ? 52 : 34, by = e.y - 52;
    ctx.fillStyle = 'rgba(14,16,22,0.78)'; ctx.fillRect(e.x - bw / 2 - 1, by - 1, bw + 2, 6);
    ctx.fillStyle = '#ee4242'; ctx.fillRect(e.x - bw / 2, by, bw * (e.hp / e.maxHp), 4);

    // HP-bar-safe statuses: foot/body strictly BELOW y - 42, overhead marks ABOVE y - 62
    const st = e.statuses;
    if (st.slow) {
      ctx.strokeStyle = RAMPS.ice.bright; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(e.x, e.y + 6, 20, 12, 0, 0, Math.PI * 2); ctx.stroke();
    }
    if (st.freeze) {
      // Faceted crystal ice-block strictly below HP bar
      ctx.fillStyle = 'rgba(108,214,255,0.46)';
      ctx.beginPath(); ctx.moveTo(e.x - 16, e.y + 6); ctx.lineTo(e.x - 14, e.y - 28); ctx.lineTo(e.x - 4, e.y - 36);
      ctx.lineTo(e.x + 8, e.y - 34); ctx.lineTo(e.x + 16, e.y - 22); ctx.lineTo(e.x + 15, e.y + 6); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = RAMPS.ice.dark; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = RAMPS.ice.hot; ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(e.x - 4, e.y - 34); ctx.lineTo(e.x + 3, e.y - 16); ctx.lineTo(e.x + 12, e.y - 10); ctx.stroke();
    }
    if (st.burn) {
      const fl = Math.sin(clock * 14 + e.uid) * 3;
      ctx.fillStyle = RAMPS.fire.mid;
      ctx.beginPath(); ctx.moveTo(e.x - 9, e.y + 4); ctx.lineTo(e.x - 2, e.y - 18 - fl); ctx.lineTo(e.x + 8, e.y + 4); ctx.closePath(); ctx.fill();
      ctx.fillStyle = RAMPS.fire.hot; ctx.fillRect(e.x - 2, e.y - 10, 4, 4);
    }
    if (st.shock) {
      const s = Math.floor(clock * 10) + e.uid;
      ctx.strokeStyle = RAMPS.electric.dark; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(e.x - 14, e.y - 8); ctx.lineTo(e.x + (s % 2 ? 5 : -5), e.y - 20); ctx.lineTo(e.x + 14, e.y - 28); ctx.stroke();
      ctx.strokeStyle = RAMPS.electric.hot; ctx.lineWidth = 1.5; ctx.stroke();
    }
    if (st.poison) {
      const bu = (clock * 1.4 + e.uid * 0.2) % 1;
      ctx.strokeStyle = RAMPS.poison.bright; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(e.x + 12, e.y - 4 - bu * 26, 2.5 + bu * 2, 0, Math.PI * 2); ctx.stroke();
    }
    if (st.armorShred) {
      // Left flank cracked shield
      const ax = e.x - 22, ay = e.y - 22;
      ctx.fillStyle = RAMPS.gold.dark; ctx.beginPath(); ctx.arc(ax, ay, 6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = RAMPS.gold.bright; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(ax - 2, ay - 4); ctx.lineTo(ax + 2, ay); ctx.lineTo(ax - 1, ay + 4); ctx.stroke();
    }
    if (st.commanderMark) {
      // Overhead focus-fire reticle strictly ABOVE HP bar (y - 66)
      const my = e.y - 66;
      ctx.strokeStyle = RAMPS.gold.bright; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(e.x, my, 6.5, 0, Math.PI * 2);
      ctx.moveTo(e.x - 10, my); ctx.lineTo(e.x - 4, my); ctx.moveTo(e.x + 4, my); ctx.lineTo(e.x + 10, my);
      ctx.moveTo(e.x, my - 10); ctx.lineTo(e.x, my - 4); ctx.moveTo(e.x, my + 4); ctx.lineTo(e.x, my + 10);
      ctx.stroke();
    }
  }
}

let lastT = performance.now(), fpsSmooth = 60, zoneEmit = 0;
function loop(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now; clock += dt;
  fpsSmooth = fpsSmooth * 0.9 + (1 / Math.max(0.008, dt)) * 0.1;
  if (edgeDimTimer > 0) edgeDimTimer = Math.max(0, edgeDimTimer - dt);
  if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);
  enemies.forEach(e => { if (e.flash > 0) e.flash = Math.max(0, e.flash - dt); });

  zoneEmit += dt;
  if (zoneEmit >= 0.16) {
    zoneEmit = 0;
    zones.forEach(z => {
      if (z.kind === 'burn') spawnP(z.x + (Math.random() - 0.5) * z.r, z.y + (Math.random() - 0.5) * z.r * PERSP_Y, (Math.random() - 0.5) * 16, -45 - Math.random() * 35, 'ember', RAMPS.fire, { g: -30, maxAge: 0.48 });
      if (z.kind === 'star_lane') { const u = Math.random(); spawnP(z.x + (z.ex - z.x) * u, z.y + (z.ey - z.y) * u, (z.ex - z.x) * 0.5, (z.ey - z.y) * 0.5, 'coin', RAMPS.star, { maxAge: 0.3 }); }
    });
  }
  zones.forEach(z => z.rem -= dt); zones = zones.filter(z => z.rem > 0);
  decals.forEach(d => d.age += dt); decals = decals.filter(d => d.age < d.dur).slice(-25);
  projectiles.forEach(p => {
    p.age += dt;
    if (p.age >= p.dur) {
      if (RAMPS[p.kind] && ['fire', 'ice', 'poison', 'dark'].includes(p.kind)) emitElementHit(p.x1, p.y1, p.kind, p.lv);
      else spawnC('star', p.x1, p.y1, 0.3, 18, 0.2, RAMPS[p.kind] || RAMPS.gold);
    }
  });
  projectiles = projectiles.filter(p => p.age < p.dur);

  ctx.save();
  if (shakeTimer > 0) ctx.translate((Math.random() - 0.5) * shakeAmp * 2, (Math.random() - 0.5) * shakeAmp * 2);
  // Hand-painted meadow & dirt road backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, cv.height);
  bg.addColorStop(0, '#365225'); bg.addColorStop(0.5, '#46692d'); bg.addColorStop(1, '#314a22');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#c89b62'; ctx.beginPath(); ctx.roundRect(455, 0, 220, cv.height, 26); ctx.fill();
  ctx.strokeStyle = '#6f4f2b'; ctx.lineWidth = 5; ctx.stroke();

  // 2.5D Decals
  for (const d of decals) {
    const a = Math.max(0, 1 - d.age / d.dur), ramp = RAMPS[d.kind] || RAMPS.fire;
    ctx.save(); ctx.globalAlpha = a * 0.65; ctx.fillStyle = ramp.dark;
    ctx.beginPath(); ctx.ellipse(d.x, d.y, d.r, d.r * PERSP_Y, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = ramp.mid; ctx.lineWidth = 1.6; ctx.stroke(); ctx.restore();
  }

  // Ground 2.5D Rings
  let ringsAlive = 0;
  for (const r of POOL_R) {
    if (!r.active) continue;
    r.age += dt; if (r.age >= r.dur) { r.active = false; continue; }
    ringsAlive++;
    const u = r.age / r.dur, ease = r.kind === 'implosion' ? u * u : 1 - (1 - u) * (1 - u);
    const rad = r.r0 + (r.r1 - r.r0) * ease, ry = rad * PERSP_Y, fade = 1 - u;
    ctx.save(); ctx.globalAlpha = r.kind === 'implosion' ? Math.sin(u * Math.PI) : fade;
    if (r.kind === 'boss_warn') {
      ctx.fillStyle = 'rgba(236,54,46,0.22)'; ctx.beginPath(); ctx.ellipse(r.x, r.y, rad, ry, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = r.ramp.bright; ctx.lineWidth = r.lw; ctx.stroke();
    } else if (r.kind === 'frost') {
      drawBrokenEllipse(r.x, r.y, rad, ry, 6, r.age * r.rot, r.lw, r.ramp.bright);
      ctx.strokeStyle = r.ramp.hot; ctx.lineWidth = 1.8;
      for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; ctx.beginPath(); ctx.moveTo(r.x + Math.cos(a) * rad * 0.2, r.y + Math.sin(a) * ry * 0.2); ctx.lineTo(r.x + Math.cos(a) * rad, r.y + Math.sin(a) * ry); ctx.stroke(); }
    } else {
      drawBrokenEllipse(r.x, r.y, rad, ry, r.segs, r.age * r.rot, r.lw + 2, r.ramp.dark);
      drawBrokenEllipse(r.x, r.y, rad, ry, r.segs, r.age * r.rot, r.lw, r.ramp.bright);
    }
    ctx.restore();
  }

  drawZones();
  drawTowerSection();
  drawEnemiesAndStatuses();

  // Projectiles
  for (const p of projectiles) {
    const u = p.age / p.dur, x = p.x0 + (p.x1 - p.x0) * u, y = p.y0 + (p.y1 - p.y0) * u - Math.sin(u * Math.PI) * 32;
    const ramp = RAMPS[p.kind] || RAMPS.gold;
    ctx.strokeStyle = ramp.mid; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(p.x0 + (p.x1 - p.x0) * Math.max(0, u - 0.22), p.y0 + (p.y1 - p.y0) * Math.max(0, u - 0.22) - Math.sin(Math.max(0, u - 0.22) * Math.PI) * 32); ctx.lineTo(x, y); ctx.stroke();
    drawStar4(x, y, 10, clock * 8, ramp.hot);
  }

  // Foreground Beams, Dash Afterimages & Superweapon Strikes
  for (const b of POOL_B) {
    if (!b.active) continue;
    b.age += dt; if (b.age >= b.dur) { b.active = false; continue; }
    const u = b.age / b.dur, fade = 1 - u;
    ctx.save(); ctx.globalAlpha = fade;
    if (b.kind === 'lightning') {
      const dx = b.x1 - b.x0, dy = b.y1 - b.y0, len = Math.hypot(dx, dy), nx = -dy / len, ny = dx / len;
      for (const [lw, col] of [[b.w + 5, b.ramp.dark], [b.w + 1.5, b.ramp.mid], [1.8, b.ramp.hot]]) {
        ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(b.x0, b.y0);
        for (let i = 1; i < 5; i++) { const t = i / 5, j = Math.sin(b.seed + Math.floor(clock * 12) * 5 + i * 3) * 14; ctx.lineTo(b.x0 + dx * t + nx * j, b.y0 + dy * t + ny * j); }
        ctx.lineTo(b.x1, b.y1); ctx.stroke();
      }
    } else if (b.kind === 'dash') {
      for (let k = 0; k < 4; k++) {
        const f = k / 4; ctx.fillStyle = b.ramp.bright; ctx.globalAlpha = fade * (0.25 + f * 0.55);
        ctx.beginPath(); ctx.ellipse(b.x0 + (b.x1 - b.x0) * f, b.y0 + (b.y1 - b.y0) * f - 18, 12, 22, 0, 0, Math.PI * 2); ctx.fill();
      }
    } else if (b.kind === 'sw_beam' && b.age >= 0.18) {
      const bf = 1 - (b.age - 0.18) / (b.dur - 0.18), w = b.w * (0.4 + 0.6 * bf);
      ctx.globalAlpha = bf;
      ctx.fillStyle = b.ramp.mid; ctx.fillRect(b.x1 - w * 0.7, b.y0, w * 1.4, b.y1 - b.y0);
      ctx.fillStyle = b.ramp.hot; ctx.fillRect(b.x1 - w * 0.25, b.y0, w * 0.5, b.y1 - b.y0);
    } else if (b.kind === 'sw_scan' && b.age >= 0.16) {
      const bu = (b.age - 0.16) / (b.dur - 0.16), rad = b.w * (0.35 + 0.75 * bu), ry = rad * PERSP_Y;
      ctx.strokeStyle = b.ramp.hot; ctx.lineWidth = 3;
      const sy = b.y1 - ry + bu * ry * 2;
      ctx.beginPath(); ctx.moveTo(b.x1 - rad * 0.85, sy); ctx.lineTo(b.x1 + rad * 0.85, sy); ctx.stroke();
    }
    ctx.restore();
  }

  // Impact Stars & Parry X-Clashes
  let clashesAlive = 0;
  for (const c of POOL_C) {
    if (!c.active) continue;
    c.age += dt; if (c.age >= c.dur) { c.active = false; continue; }
    clashesAlive++;
    const u = c.age / c.dur, fade = 1 - u, sz = c.sz * (0.65 + 0.5 * u);
    ctx.save(); ctx.globalAlpha = fade;
    if (c.kind === 'parry') {
      for (const d of [-0.68, 0.68]) {
        const a = c.ang + d;
        ctx.strokeStyle = c.ramp.dark; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(c.x - Math.cos(a) * sz, c.y - Math.sin(a) * sz); ctx.lineTo(c.x + Math.cos(a) * sz, c.y + Math.sin(a) * sz); ctx.stroke();
        ctx.strokeStyle = c.ramp.hot; ctx.lineWidth = 2.2; ctx.stroke();
      }
    }
    drawStar4(c.x, c.y, sz, c.ang, c.ramp.dark);
    drawStar4(c.x, c.y, sz * 0.78, c.ang, c.ramp.mid);
    drawStar4(c.x, c.y, sz * 0.45, c.ang, c.ramp.hot);
    ctx.restore();
  }

  // Pooled Pixel Particles (<= 280)
  let pAlive = 0;
  for (const p of POOL_P) {
    if (!p.active) continue;
    p.age += dt; if (p.age >= p.maxAge) { p.active = false; continue; }
    pAlive++;
    const dp = Math.pow(p.drag, dt * 60); p.vx *= dp; p.vy = p.vy * dp + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (!Number.isNaN(p.bounceY) && p.y > p.bounceY && p.vy > 0) { p.y = p.bounceY; p.vy = -p.vy * 0.4; }
    const u = p.age / p.maxAge, sz = p.sz + (p.endSz - p.sz) * u;
    ctx.save(); ctx.globalAlpha = 1 - u;
    if (p.kind === 'spark') {
      ctx.strokeStyle = p.ramp.dark; ctx.lineWidth = sz * 0.9; ctx.beginPath(); ctx.moveTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045); ctx.lineTo(p.x, p.y); ctx.stroke();
      ctx.strokeStyle = p.ramp.hot; ctx.lineWidth = sz * 0.42; ctx.stroke();
    } else if (p.kind === 'bubble') {
      ctx.strokeStyle = p.ramp.bright; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(p.x, p.y, sz * 0.55, 0, Math.PI * 2); ctx.stroke();
    } else if (p.kind === 'coin') {
      drawStar4(p.x, p.y, sz * 1.4, 0, p.ramp.hot);
    } else {
      ctx.fillStyle = p.ramp.dark; ctx.fillRect(p.x - sz * 0.65, p.y - sz * 0.65, sz * 1.3, sz * 1.3);
      ctx.fillStyle = p.ramp.bright; ctx.fillRect(p.x - sz * 0.35, p.y - sz * 0.35, sz * 0.7, sz * 0.7);
    }
    ctx.restore();
  }

  // Lv5 Superweapon brief 0.15s edge vignette dim
  if (edgeDimTimer > 0) {
    const a = (edgeDimTimer / 0.18) * 0.55;
    ctx.fillStyle = 'rgba(10,12,18,' + a.toFixed(2) + ')';
    ctx.fillRect(0, 0, 95, cv.height); ctx.fillRect(cv.width - 95, 0, 95, cv.height);
    ctx.fillRect(95, 0, cv.width - 190, 85); ctx.fillRect(95, cv.height - 85, cv.width - 190, 85);
  }
  ctx.restore();

  document.getElementById('mFps').textContent = Math.round(fpsSmooth);
  document.getElementById('mParticles').textContent = pAlive + ' / ' + BUDGETS[tier];
  document.getElementById('mRings').textContent = ringsAlive;
  document.getElementById('mClashes').textContent = clashesAlive;
  requestAnimationFrame(loop);
}

// Start with a rich panorama demo immediately visible!
triggerPanorama();
requestAnimationFrame(loop);
</script>
</body>
</html>`;

const outFile = path.join(outDir, 'index.html');
fs.writeFileSync(outFile, html, 'utf8');
console.log('Generated PixelFX showcase preview:', outFile);
