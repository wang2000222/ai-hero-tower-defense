/**
 * Generates the standalone battle-effects acceptance & stress-test page at:
 *   build/battle-effects-preview/index.html
 * Reuses real game facility sprites, enemy sprites (roles 0..16), and the
 * modular VFX / particle / decal / hit-feel visual rules.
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
  barracks: readPngBase64('facilities/barracks.png'),
  prism: readPngBase64('facilities/prism.png'),
  'matrix-fire': readPngBase64('facilities/matrix-fire.png'),
  'matrix-ice': readPngBase64('facilities/matrix-ice.png'),
  'matrix-electric': readPngBase64('facilities/matrix-electric.png'),
  'matrix-poison': readPngBase64('facilities/matrix-poison.png'),
  'matrix-dark': readPngBase64('facilities/matrix-dark.png'),
  'superweapon-nuke': readPngBase64('facilities/superweapon-nuke.png'),
  'superweapon-mind_control': readPngBase64('facilities/superweapon-mind_control.png'),
  'superweapon-disassemble': readPngBase64('facilities/superweapon-disassemble.png'),
};

const enemyNames = [
  '哥布林杂兵', '幽谷毒蛛', '铁盾步兵', '林地弓手', '荒原萨满',
  '石甲巨人', '狂野奔狼', '狼骑斥候', '突袭夜蛛', '部落祭司',
  '爆破自爆兵', '暗影刺客', '重矛投石手', '嗜血巨魔', '王城禁卫',
  '哥布林暴君', '战争图腾',
];

const enemies = enemyNames.map((name, idx) => ({
  id: idx,
  name,
  idle: readPngBase64(`enemies/forest/forest-${idx}.png`),
  strike: readPngBase64(`enemies/forest/forest-${idx}-strike.png`) || readPngBase64(`enemies/forest/forest-${idx}.png`),
}));

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>战斗表现与打击感独立验收台 · Battle Effects Preview</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; font-family: "Microsoft YaHei", "PingFang SC", system-ui, sans-serif; }
  body { margin: 0; background: #0e131c; color: #eef2f8; display: flex; min-height: 100vh; }
  #sidebar { width: 390px; padding: 14px; background: #141c28; border-right: 1px solid #2b384e; overflow-y: auto; max-height: 100vh; }
  #stage-wrap { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 14px; gap: 10px; }
  h1 { font-size: 16px; margin: 0 0 10px; color: #ffe07a; }
  h2 { font-size: 13px; margin: 12px 0 6px; color: #8fd2ff; border-bottom: 1px solid #243044; padding-bottom: 3px; }
  .row { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 6px; align-items: center; }
  button, select { background: #202c3e; color: #e8eef8; border: 1px solid #3a4c68; border-radius: 6px; padding: 5px 9px; font-size: 12px; cursor: pointer; }
  button:hover { background: #2b3b54; border-color: #6ea8fe; }
  button.active { background: #9b6a18; border-color: #ffe066; color: #fff8df; font-weight: 600; }
  label.chk { font-size: 12px; display: inline-flex; align-items: center; gap: 4px; cursor: pointer; }
  #metrics { display: flex; flex-wrap: wrap; gap: 12px; font-size: 12px; background: #141c28; padding: 8px 14px; border-radius: 8px; border: 1px solid #2b384e; }
  #metrics span b { color: #ffe066; }
  canvas { background: linear-gradient(180deg, #273b22 0%, #314b27 45%, #46612e 100%); border: 2px solid #485e7e; border-radius: 12px; box-shadow: 0 12px 36px rgba(0,0,0,0.55); max-width: 100%; }
</style>
</head>
<body>
<div id="sidebar">
  <h1>⚔ 塔防全局动态表现 & 打击感验收台</h1>

  <h2>1. 防御设施测试 (Idle / Attack / Build / Upgrade / Sell)</h2>
  <div class="row">
    <select id="towerSel">
      <option value="barracks">兵营 Barracks</option>
      <option value="prism" selected>光绫塔 Prism</option>
      <option value="matrix-fire">矩阵 · 火焰</option>
      <option value="matrix-ice">矩阵 · 冰霜</option>
      <option value="matrix-electric">矩阵 · 雷电</option>
      <option value="matrix-poison">矩阵 · 毒素</option>
      <option value="matrix-dark">矩阵 · 暗影</option>
      <option value="superweapon-nuke">超武 · 战术核弹</option>
      <option value="superweapon-mind_control">超武 · 心灵控制</option>
      <option value="superweapon-disassemble">超武 · 拆解重组</option>
    </select>
    <button id="lv1Btn" class="active" onclick="setTowerLevel(1)">Lv1</button>
    <button id="lv2Btn" onclick="setTowerLevel(2)">Lv2</button>
    <button id="lv3Btn" onclick="setTowerLevel(3)">Lv3</button>
  </div>
  <div class="row">
    <button onclick="triggerTowerAction('build')">建造入场</button>
    <button onclick="triggerTowerAction('upgrade')">升级光柱</button>
    <button onclick="triggerTowerAction('fire')">单次攻击</button>
    <button id="autoFireBtn" onclick="toggleAutoFire()">持续开火: 开</button>
    <button onclick="triggerTowerAction('sell')">出售金币</button>
  </div>

  <h2>2. 17种怪物动作 · 受击 · 状态 · 差异化死亡</h2>
  <div class="row">
    <select id="enemySel"></select>
    <button onclick="spawnShowcaseEnemy()">重刷目标</button>
  </div>
  <div class="row">
    <button onclick="hitEnemy('normal')">轻击</button>
    <button onclick="hitEnemy('heavy')">重击</button>
    <button onclick="hitEnemy('crit')">暴击!</button>
    <button onclick="triggerEnemyAttack()">怪物攻击</button>
    <button onclick="killShowcaseEnemy(null)">常规死亡</button>
  </div>
  <div class="row">
    <button onclick="toggleStatus('freeze')">冰冻</button>
    <button onclick="toggleStatus('slow')">减速</button>
    <button onclick="toggleStatus('poison')">中毒</button>
    <button onclick="toggleStatus('burn')">灼烧</button>
    <button onclick="toggleStatus('stun')">眩晕</button>
    <button onclick="toggleStatus('darkMark')">暗影印</button>
    <button onclick="toggleStatus('frenzy')">狂暴</button>
  </div>
  <div class="row">
    <button onclick="killShowcaseEnemy('fire')">火伤击杀</button>
    <button onclick="killShowcaseEnemy('ice')">冰碎击杀</button>
    <button onclick="killShowcaseEnemy('electric')">雷击击杀</button>
    <button onclick="killShowcaseEnemy('poison')">毒雾击杀</button>
    <button onclick="killShowcaseEnemy('dark')">暗影击杀</button>
  </div>

  <h2>3. 元素反应 · 超级武器 · 表现开关</h2>
  <div class="row">
    <button onclick="triggerReaction('steam')">火+冰 蒸汽</button>
    <button onclick="triggerReaction('electro_frost')">雷+冰 感电碎晶</button>
    <button onclick="triggerReaction('toxic_fire')">火+毒 毒爆</button>
    <button onclick="triggerReaction('dark_devour')">暗影吞噬</button>
  </div>
  <div class="row">
    <button onclick="triggerSuper('nuke')">核弹震波</button>
    <button onclick="triggerSuper('mind_control')">心灵控制</button>
    <button onclick="triggerSuper('disassemble')">拆解重组</button>
  </div>
  <div class="row">
    <label class="chk"><input type="checkbox" id="chkShake" checked> 镜头震动</label>
    <label class="chk"><input type="checkbox" id="chkParticles" checked> 粒子特效</label>
    <label class="chk"><input type="checkbox" id="chkFlash" checked> 受击闪白</label>
  </div>

  <h2>4. 播放速度与逐帧调试</h2>
  <div class="row">
    <button onclick="setSpeed(0.25)">0.25x</button>
    <button onclick="setSpeed(0.5)">0.5x</button>
    <button id="spd1" class="active" onclick="setSpeed(1)">1x</button>
    <button onclick="setSpeed(2)">2x</button>
    <button id="pauseBtn" onclick="togglePause()">暂停</button>
    <button onclick="stepFrame()">逐帧 +1</button>
    <button onclick="resetStage()">重播</button>
  </div>

  <h2>5. 性能与同屏压测</h2>
  <div class="row">
    <button onclick="setCrowd(10)">10怪</button>
    <button onclick="setCrowd(50)">50怪</button>
    <button onclick="setCrowd(100)">100怪</button>
    <button onclick="setCrowd(160)">160怪</button>
    <button onclick="stressAll()">全塔齐射+反应</button>
    <button onclick="massKill()">群体暴毙测试</button>
  </div>
</div>

<div id="stage-wrap">
  <div id="metrics">
    <span>FPS: <b id="mFps">60</b></span>
    <span>单位数: <b id="mUnits">1</b></span>
    <span>粒子/池上限: <b id="mParticles">0 / 500</b></span>
    <span>地面残留: <b id="mDecals">0 / 25</b></span>
    <span>画质档位: <b id="mQuality">高画质</b></span>
    <span>倍速: <b id="mSpeed">1x</b></span>
  </div>
  <canvas id="cv" width="700" height="720"></canvas>
</div>

<script>
const FACILITIES = ${JSON.stringify(facilities)};
const ENEMIES = ${JSON.stringify(enemies)};
const images = {};
for (const [k, src] of Object.entries(FACILITIES)) { if (src) { const img = new Image(); img.src = src; images['fac:' + k] = img; } }
for (const e of ENEMIES) {
  if (e.idle) { const i = new Image(); i.src = e.idle; images['e:' + e.id + ':idle'] = i; }
  if (e.strike) { const i = new Image(); i.src = e.strike; images['e:' + e.id + ':strike'] = i; }
}

const enemySel = document.getElementById('enemySel');
ENEMIES.forEach(e => {
  const o = document.createElement('option');
  o.value = e.id;
  o.textContent = e.id + ' · ' + e.name;
  enemySel.appendChild(o);
});
enemySel.value = '5';

const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');

let timeScale = 1, paused = false, towerLevel = 1, autoFire = true;
let tower = { kind: 'prism', x: 200, y: 380, buildAge: 1, upgradeAge: 1, attackAge: 1, recoilX: 0, recoilY: 0 };
let units = [], particles = [], decals = [], beams = [], floaters = [];
let shakeTimer = 0, shakeAmp = 0, clock = 0, fireTimer = 0;

function spawnShowcaseEnemy() {
  const id = Number(enemySel.value);
  units = [{
    id, name: ENEMIES[id].name, x: 500, y: 390, hp: 1000, maxHp: 1000, delayedHp: 1000,
    flash: 0, hitStop: 0, sx: 1, sy: 1, attackAge: 1, dead: false, deathAge: 0, deathElem: null,
    statuses: {}, isBoss: id === 15
  }];
}
spawnShowcaseEnemy();

function setTowerLevel(lv) {
  towerLevel = lv;
  ['lv1Btn','lv2Btn','lv3Btn'].forEach((id,i) => document.getElementById(id).classList.toggle('active', i+1===lv));
}
function toggleAutoFire() {
  autoFire = !autoFire;
  document.getElementById('autoFireBtn').textContent = '持续开火: ' + (autoFire ? '开' : '关');
}
function setSpeed(s) { timeScale = s; document.getElementById('mSpeed').textContent = s + 'x'; }
function togglePause() { paused = !paused; document.getElementById('pauseBtn').textContent = paused ? '继续' : '暂停'; }
function stepFrame() { paused = true; document.getElementById('pauseBtn').textContent = '继续'; tick(1/60); draw(); }
function resetStage() { particles=[]; decals=[]; beams=[]; floaters=[]; spawnShowcaseEnemy(); triggerTowerAction('build'); }

function addParticles(x, y, count, color, grav = -80, speed = 95, shape = 'dot') {
  if (!document.getElementById('chkParticles').checked) return;
  for (let i = 0; i < count && particles.length < 500; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = speed * (0.4 + Math.random() * 0.8);
    particles.push({ x, y, vx: Math.cos(a)*sp, vy: Math.sin(a)*sp, grav, size: 3.5 + Math.random()*3, age: 0, maxAge: 0.35 + Math.random()*0.25, color, shape });
  }
}

function triggerTowerAction(act) {
  tower.kind = document.getElementById('towerSel').value;
  if (act === 'build') {
    tower.buildAge = 0;
    addParticles(tower.x, tower.y + 18, 14, '#e2c48c', 20, 60);
    decals.push({ kind: 'dust', x: tower.x, y: tower.y + 18, r: 36, age: 0, dur: 1.5 });
  } else if (act === 'upgrade') {
    tower.upgradeAge = 0;
    addParticles(tower.x, tower.y, 16, '#ffe066', -30, 80);
  } else if (act === 'sell') {
    addParticles(tower.x, tower.y, 14, '#d79e54', 240, 100);
    for (let i=0;i<5;i++) floaters.push({ x: tower.x + (i-2)*12, y: tower.y - 20, text: '+80G', color: '#ffd54f', age: 0, dur: 0.9 });
  } else if (act === 'fire') {
    tower.attackAge = 0;
    const tgt = units.find(u => !u.dead) || { x: 500, y: 390 };
    const col = tower.kind.includes('fire') ? '#ff7043' : tower.kind.includes('ice') ? '#80e5ff' : tower.kind.includes('electric') ? '#a7bfff' : tower.kind.includes('poison') ? '#74e86c' : tower.kind.includes('dark') ? '#c478ff' : '#70f6ff';
    beams.push({ x0: tower.x, y0: tower.y - 24, x1: tgt.x, y1: tgt.y - 16, color: col, age: 0, dur: 0.28, isPrism: tower.kind === 'prism' });
    hitEnemy(Math.random() < 0.3 ? 'crit' : 'normal', tgt);
  }
}

function hitEnemy(mode, target = units[0]) {
  if (!target || target.dead) return;
  if (document.getElementById('chkFlash').checked) target.flash = mode === 'normal' ? 0.06 : 0.11;
  if (mode === 'crit') { target.sx = 1.12; target.sy = 0.88; target.hitStop = 0.032; target.hp = Math.max(20, target.hp - 180); shake(2.5, 0.09); }
  else if (mode === 'heavy') { target.sx = 1.09; target.sy = 0.91; target.hitStop = 0.045; target.hp = Math.max(20, target.hp - 140); shake(3.5, 0.1); }
  else { target.sx = 1.04; target.sy = 0.96; target.hp = Math.max(20, target.hp - 60); }
  addParticles(target.x, target.y - 12, mode === 'normal' ? 6 : 12, mode === 'crit' ? '#ffd54f' : '#ffffff', 120, 120);
  floaters.push({ x: target.x + (Math.random()-0.5)*26, y: target.y - 48, text: mode === 'crit' ? '暴击 -180!' : mode === 'heavy' ? '重击 -140' : '-60', color: mode === 'crit' ? '#ffb300' : '#ffffff', age: 0, dur: 0.85 });
}

function triggerEnemyAttack() { if (units[0]) units[0].attackAge = 0; }
function toggleStatus(st) { if (units[0]) units[0].statuses[st] = !units[0].statuses[st]; }
function killShowcaseEnemy(elem) {
  const u = units[0]; if (!u) return;
  u.dead = true; u.deathAge = 0; u.deathElem = elem;
  addParticles(u.x, u.y - 12, u.isBoss ? 26 : 12, elem === 'ice' ? '#9eeeff' : elem === 'fire' ? '#ff7043' : elem === 'electric' ? '#9cd8ff' : elem === 'poison' ? '#6fe06a' : elem === 'dark' ? '#c87aff' : '#d2c2aa', elem === 'fire' ? -45 : 160, 120);
  if (u.isBoss) shake(7, 0.25);
}

function triggerReaction(kind) {
  const cx = 420, cy = 360;
  const cols = { steam: '#e6f3ff', electro_frost: '#99e6ff', toxic_fire: '#78ff6a', dark_devour: '#c47aff' };
  addParticles(cx, cy, 22, cols[kind], -35, 130);
  decals.push({ kind: kind === 'electro_frost' ? 'frost' : 'scorch', x: cx, y: cy + 16, r: 42, age: 0, dur: 2.6 });
  floaters.push({ x: cx, y: cy - 40, text: '元素反应: ' + kind, color: cols[kind], age: 0, dur: 1.1 });
  shake(4, 0.14);
}

function triggerSuper(kind) {
  const cx = 460, cy = 380;
  shake(6.5, 0.24);
  if (kind === 'nuke') {
    decals.push({ kind: 'scorch', x: cx, y: cy + 12, r: 78, age: 0, dur: 3.6 });
    addParticles(cx, cy, 36, '#ff7043', -25, 190);
    floaters.push({ x: cx, y: cy - 60, text: '战术核弹打击!', color: '#ff7043', age: 0, dur: 1.2 });
  } else if (kind === 'mind_control') {
    addParticles(cx, cy, 24, '#e040fb', -15, 120);
    floaters.push({ x: cx, y: cy - 60, text: '心灵转化!', color: '#ea80fc', age: 0, dur: 1.1 });
  } else {
    addParticles(cx, cy, 28, '#ffd54f', -20, 140);
    floaters.push({ x: cx, y: cy - 60, text: '拆解重组 · 超级巨人!', color: '#ffd54f', age: 0, dur: 1.2 });
  }
}

function shake(amp, dur) {
  if (!document.getElementById('chkShake').checked) return;
  shakeAmp = Math.min(8, Math.max(shakeAmp, amp));
  shakeTimer = Math.max(shakeTimer, dur);
}

function setCrowd(n) {
  units = [];
  for (let i = 0; i < n; i++) {
    const id = i % 16;
    units.push({
      id, name: ENEMIES[id].name, x: 350 + (i % 10) * 32, y: 180 + Math.floor(i / 10) * 32,
      hp: 400, maxHp: 400, delayedHp: 400, flash: 0, hitStop: 0, sx: 1, sy: 1, attackAge: 1,
      dead: false, deathAge: 0, deathElem: null, statuses: i % 5 === 0 ? { burn: true } : {}, isBoss: false
    });
  }
}
function stressAll() { triggerTowerAction('fire'); triggerReaction('electro_frost'); triggerReaction('toxic_fire'); triggerSuper('nuke'); }
function massKill() { units.forEach((u, i) => { u.dead = true; u.deathAge = 0; u.deathElem = ['fire','ice','electric','poison','dark'][i%5]; }); addParticles(480, 360, 120, '#ffd54f', 60, 180); shake(7, 0.25); }

function tick(dt) {
  clock += dt;
  tower.kind = document.getElementById('towerSel').value;
  tower.buildAge = Math.min(1, tower.buildAge + dt);
  tower.upgradeAge = Math.min(1, tower.upgradeAge + dt);
  tower.attackAge = Math.min(1, tower.attackAge + dt);
  if (autoFire) { fireTimer += dt; if (fireTimer >= 1.15) { fireTimer = 0; triggerTowerAction('fire'); } }
  if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);

  units.forEach(u => {
    if (u.hitStop > 0) { u.hitStop = Math.max(0, u.hitStop - dt); return; }
    if (u.flash > 0) u.flash = Math.max(0, u.flash - dt);
    u.sx += (1 - u.sx) * Math.min(1, dt * 14);
    u.sy += (1 - u.sy) * Math.min(1, dt * 14);
    u.delayedHp += (u.hp - u.delayedHp) * Math.min(1, dt * 3);
    if (u.attackAge < 1) u.attackAge = Math.min(1, u.attackAge + dt * 2.2);
    if (u.dead) u.deathAge += dt;
  });

  particles.forEach(p => { p.age += dt; p.vy += p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; });
  particles = particles.filter(p => p.age < p.maxAge);
  decals.forEach(d => { d.age += dt; });
  decals = decals.filter(d => d.age < d.dur).slice(-25);
  beams.forEach(b => { b.age += dt; });
  beams = beams.filter(b => b.age < b.dur);
  floaters.forEach(f => { f.age += dt; f.y -= 36 * dt; });
  floaters = floaters.filter(f => f.age < f.dur);
}

function draw() {
  ctx.save();
  ctx.clearRect(0, 0, cv.width, cv.height);
  if (shakeTimer > 0) {
    ctx.translate((Math.random()-0.5)*2*shakeAmp, (Math.random()-0.5)*2*shakeAmp);
  }
  // Road lane backdrop
  ctx.fillStyle = '#c9a66b';
  ctx.beginPath(); ctx.roundRect(260, 0, 400, 720, 0); ctx.fill();
  ctx.strokeStyle = '#6f522a'; ctx.lineWidth = 4; ctx.strokeRect(260, -2, 400, 724);

  // Decals
  decals.forEach(d => {
    const a = 1 - d.age / d.dur;
    ctx.fillStyle = d.kind === 'frost' ? 'rgba(155,228,255,' + (0.38*a) + ')' : 'rgba(28,18,12,' + (0.42*a) + ')';
    ctx.beginPath(); ctx.ellipse(d.x, d.y, d.r, d.r*0.58, 0, 0, Math.PI*2); ctx.fill();
  });

  // Tower + independent idle/attack animation
  const facImg = images['fac:' + tower.kind];
  let bDy = 0, bSx = 1 + (towerLevel-1)*0.07, bSy = bSx;
  if (tower.buildAge < 0.65) {
    const t = tower.buildAge;
    if (t < 0.28) bDy = -Math.pow(1 - t/0.28, 2) * 52;
    else if (t < 0.38) { bSx *= 1.09; bSy *= 0.89; }
    else if (t < 0.52) { bSx *= 0.97; bSy *= 1.05; }
  }
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(tower.x, tower.y + 26, 46, 20, 0, 0, Math.PI*2); ctx.fill();
  if (facImg) {
    ctx.save();
    ctx.translate(tower.x, tower.y + bDy);
    ctx.scale(bSx, bSy);
    ctx.drawImage(facImg, -46, -55, 92, 110);
    ctx.restore();
  }
  // Levitating core overlay for prism/matrix
  if (tower.kind === 'prism' || tower.kind.startsWith('matrix')) {
    const bob = Math.sin(clock * 3.2) * 4;
    ctx.fillStyle = tower.kind === 'prism' ? 'rgba(130,248,255,0.85)' : 'rgba(255,220,120,0.85)';
    ctx.beginPath(); ctx.arc(tower.x, tower.y - 44 + bob, 9, 0, Math.PI*2); ctx.fill();
  }

  // Units
  units.forEach(u => {
    if (u.dead && u.deathAge > 0.6) return;
    const img = images['e:' + u.id + (u.attackAge < 0.6 ? ':strike' : ':idle')];
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath(); ctx.ellipse(u.x, u.y + 6, 22, 9, 0, 0, Math.PI*2); ctx.fill();
    if (img) {
      ctx.save();
      ctx.translate(u.x, u.y);
      const fade = u.dead ? Math.max(0, 1 - u.deathAge / 0.6) : 1;
      ctx.globalAlpha = fade;
      ctx.scale(u.sx * (u.dead ? 1 + u.deathAge * 0.2 : 1), u.sy * (u.dead ? 1 - u.deathAge * 0.5 : 1));
      ctx.drawImage(img, -36, -68, 72, 76);
      if (u.flash > 0) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(img, -36, -68, 72, 76);
      }
      ctx.restore();
    }
    if (!u.dead && u.hp < u.maxHp) {
      ctx.fillStyle = 'rgba(15,15,22,0.85)'; ctx.fillRect(u.x - 20, u.y - 72, 40, 6);
      ctx.fillStyle = 'rgba(255,230,165,0.85)'; ctx.fillRect(u.x - 19, u.y - 71, 38 * (u.delayedHp/u.maxHp), 4);
      ctx.fillStyle = '#f54b4b'; ctx.fillRect(u.x - 19, u.y - 71, 38 * (u.hp/u.maxHp), 4);
    }
    // Status indicators (capped at 3)
    let stShown = 0;
    if (u.statuses.freeze && stShown++ < 3) { ctx.fillStyle = 'rgba(130,224,255,0.38)'; ctx.fillRect(u.x-22, u.y-64, 44, 62); }
    if (u.statuses.stun && stShown++ < 3) { ctx.fillStyle = '#ffe85c'; ctx.beginPath(); ctx.arc(u.x + Math.cos(clock*6)*14, u.y - 74, 3.5, 0, Math.PI*2); ctx.fill(); }
    if (u.statuses.burn && stShown++ < 3) { ctx.fillStyle = 'rgba(255,118,42,0.75)'; ctx.beginPath(); ctx.arc(u.x, u.y - 24, 9, 0, Math.PI*2); ctx.fill(); }
    if (u.statuses.poison && stShown++ < 3) { ctx.strokeStyle = '#70f260'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(u.x+12, u.y-30-((clock*20)%20), 4, 0, Math.PI*2); ctx.stroke(); }
  });

  // Beams
  beams.forEach(b => {
    const a = 1 - b.age / b.dur;
    ctx.strokeStyle = b.color; ctx.globalAlpha = a * 0.45; ctx.lineWidth = b.isPrism ? 18 : 12;
    ctx.beginPath(); ctx.moveTo(b.x0, b.y0); ctx.lineTo(b.x1, b.y1); ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = a; ctx.lineWidth = b.isPrism ? 4 : 2.5;
    ctx.beginPath(); ctx.moveTo(b.x0, b.y0); ctx.lineTo(b.x1, b.y1); ctx.stroke();
    ctx.globalAlpha = 1;
  });

  // Particles
  particles.forEach(p => {
    const a = 1 - p.age / p.maxAge;
    ctx.globalAlpha = a; ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size * a, 0, Math.PI*2); ctx.fill();
  });
  ctx.globalAlpha = 1;

  // Floaters
  floaters.forEach(f => {
    ctx.globalAlpha = 1 - f.age / f.dur;
    ctx.font = 'bold 16px sans-serif'; ctx.fillStyle = f.color; ctx.textAlign = 'center';
    ctx.fillText(f.text, f.x, f.y);
  });
  ctx.globalAlpha = 1;
  ctx.restore();
}

let lastTs = performance.now(), fpsFrames = 0, fpsClock = 0;
function loop(now) {
  const rawDt = Math.min(0.05, (now - lastTs) / 1000);
  lastTs = now;
  fpsFrames++; fpsClock += rawDt;
  if (fpsClock >= 0.4) {
    const fps = Math.round(fpsFrames / fpsClock);
    document.getElementById('mFps').textContent = fps;
    document.getElementById('mQuality').textContent = fps < 35 ? '降档中' : '高画质';
    fpsFrames = 0; fpsClock = 0;
  }
  if (!paused) tick(rawDt * timeScale);
  draw();
  document.getElementById('mUnits').textContent = units.filter(u => !u.dead).length;
  document.getElementById('mParticles').textContent = particles.length + ' / 500';
  document.getElementById('mDecals').textContent = decals.length + ' / 25';
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
</script>
</body>
</html>
`;

fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8');
console.log(path.join(outDir, 'index.html'));
