const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('C:/ProgramData/cocos/editors/Creator/3.8.8/resources/app.asar.unpacked/node_modules/typescript');

const root = path.resolve(__dirname, '..');
const outDir = path.join(root, '.tmp_effects_test');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

// Minimal 'cc' stub for headless verification of pure render/animation logic
class Color {
  constructor(r = 255, g = 255, b = 255, a = 255) {
    this.r = r; this.g = g; this.b = b; this.a = a;
  }
  static WHITE = new Color(255, 255, 255, 255);
}
class Graphics {
  fillColor = new Color();
  strokeColor = new Color();
  lineWidth = 1;
  clear() {}
  moveTo() {}
  lineTo() {}
  close() {}
  fill() {}
  stroke() {}
  circle() {}
  ellipse() {}
  roundRect() {}
  fillRect() {}
  arc() {}
}

function compileFile(relPath) {
  const src = fs.readFileSync(path.join(root, 'assets/scripts', relPath), 'utf8');
  const out = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const dest = path.join(outDir, relPath.replace(/\.ts$/, '.js'));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, out);
}

for (const f of [
  'config/GameTypes.ts',
  'config/ConfigStore.ts',
  'config/TowerVisualConfig.ts',
  'view/effects/ParticleSystem2D.ts',
  'view/effects/VfxManager.ts',
  'view/effects/MatrixEffectSystem.ts',
  'view/effects/GroundEffectSystem.ts',
  'view/effects/StatusEffectSystem.ts',
  'view/effects/CameraFeedback.ts',
  'view/animation/TowerAnimationController.ts',
  'view/animation/UnitAnimationController.ts',
]) {
  compileFile(f);
}

// Stub BattleRenderer hexToColor without needing full Cocos runtime
const brStub = path.join(outDir, 'view/BattleRenderer.js');
fs.writeFileSync(
  brStub,
  `const { Color } = require('cc');
exports.hexToColor = function(hex, alpha = 255) {
  const c = String(hex).replace('#', '');
  return new Color(parseInt(c.slice(0,2),16)||255, parseInt(c.slice(2,4),16)||255, parseInt(c.slice(4,6),16)||255, alpha);
};`,
);

// Wire Node require('cc') to stub
const Module = require('node:module');
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'cc') {
    return { Color, Graphics, Node: class {}, Sprite: class {}, Label: class {}, UITransform: class {} };
  }
  return origLoad.apply(this, arguments);
};

const { ParticleSystem2D, PARTICLE_BUDGET } = require(path.join(outDir, 'view/effects/ParticleSystem2D.js'));
const { VfxManager, VFX_PARTICLE_BUDGET, GROUND_PERSPECTIVE_Y } = require(path.join(outDir, 'view/effects/VfxManager.js'));
const { MatrixEffectSystem, MATRIX_PALETTES, MATRIX_PARTICLE_BUDGET, MATRIX_PERSP_Y } = require(path.join(outDir, 'view/effects/MatrixEffectSystem.js'));
const { GroundEffectSystem, DECAL_BUDGET } = require(path.join(outDir, 'view/effects/GroundEffectSystem.js'));
const { getPrioritizedStatuses } = require(path.join(outDir, 'view/effects/StatusEffectSystem.js'));
const { CameraFeedback } = require(path.join(outDir, 'view/effects/CameraFeedback.js'));
const { TowerAnimationController } = require(path.join(outDir, 'view/animation/TowerAnimationController.js'));
const { UnitAnimationController } = require(path.join(outDir, 'view/animation/UnitAnimationController.js'));

const gfx = new Graphics();

// 1. ParticleSystem2D tiered caps (500 / 250 / 100) + expiry cleanup
{
  const ps = new ParticleSystem2D();
  for (let i = 0; i < 600; i++) {
    ps.spawn(0, 0, 10, 10, { r: 255, g: 200, b: 100, maxAge: 0.3 }, 'low');
  }
  assert.equal(ps.getActiveCount(), PARTICLE_BUDGET.low);
  ps.clear();
  for (let i = 0; i < 600; i++) {
    ps.spawn(0, 0, 10, 10, { r: 255, g: 200, b: 100, maxAge: 0.3 }, 'medium');
  }
  assert.equal(ps.getActiveCount(), PARTICLE_BUDGET.medium);
  ps.clear();
  for (let i = 0; i < 600; i++) {
    ps.spawn(0, 0, 10, 10, { r: 255, g: 200, b: 100, maxAge: 0.25 }, 'high');
  }
  assert.equal(ps.getActiveCount(), PARTICLE_BUDGET.high);
  ps.updateAndDraw(gfx, 0.3);
  assert.equal(ps.getActiveCount(), 0);
}

// 2. GroundEffectSystem budget (25 / 12 / 5) + smooth expiry
{
  const ge = new GroundEffectSystem();
  for (let i = 0; i < 30; i++) ge.addDecal('scorch', i * 10, 0, 24, 1.5, 'low');
  assert.equal(ge.getActiveCount(), DECAL_BUDGET.low);
  ge.clear();
  for (let i = 0; i < 30; i++) ge.addDecal('frost', i * 10, 0, 24, 1.2, 'high');
  assert.equal(ge.getActiveCount(), DECAL_BUDGET.high);
  ge.updateAndDraw(gfx, 1.5);
  assert.equal(ge.getActiveCount(), 0);
}

// 3. TowerAnimationController build drop/squash, upgrade pop, recoil, sell ghost
{
  const ta = new TowerAnimationController();
  const out = { dx: 0, dy: 0, scaleX: 1, scaleY: 1, flashAlpha: 0 };
  ta.onBuild('T1');
  ta.computeTransform('T1', 1, 0.14, out);
  assert.ok(out.dy > 20, 'Tower must still be dropping at 0.14s');
  ta.computeTransform('T1', 1, 0.22, out); // ~0.36s landing squash
  assert.ok(out.scaleX > 1.02 && out.scaleY < 0.96, 'Tower must squash horizontally on landing');
  ta.computeTransform('T1', 1, 0.4, out);
  assert.equal(out.scaleX, 1);
  assert.equal(out.scaleY, 1);

  ta.computeTransform('T1', 1, 0.016, out, 0.85);
  assert.ok(out.scaleY < 0.99 && out.preCharge > 0.8, 'Tower must pre-charge compress BEFORE launch');

  ta.onFire('T1', 1, 0);
  ta.computeTransform('T1', 1, 0.04, out);
  assert.ok(out.dx < -1, 'Tower recoil must immediately oppose firing direction on launch');

  ta.onSell('T1', 100, 200, 'prism');
  ta.updateAndDrawSellGhosts(gfx, 0.2);
  assert.equal(ta.getState('T1'), undefined);
}

// 4. UnitAnimationController hit-flash coalescing, local hit-stop, death priority budget
{
  const ua = new UnitAnimationController();
  ua.onHit(1, false, false, false);
  ua.onHit(1, false, false, false);
  ua.onHit(1, false, false, false);
  const st = ua.getUnitState(1);
  assert.ok(st.hitFlashTimer <= 0.1, 'Repeated hits must coalesce rather than stacking duration');

  ua.onHit(2, true, true, false);
  const step = ua.stepUnit(2, 0.016, 0.5, false);
  assert.equal(step.effectiveAnimDt, 0, 'Crit hit-stop pauses unit local gait playback briefly');
  assert.ok(step.scaleX > 1.02 && step.scaleY < 0.98, 'Crit must induce visible squash/stretch');

  for (let i = 0; i < 12; i++) {
    ua.spawnDeathGhost({ x: i * 10, y: 0 }, 0, false, false, undefined, 'low');
  }
  assert.equal(ua.getActiveDeathGhostCount(), 8, 'Low quality caps death ghosts at 8');
  ua.spawnDeathGhost({ x: 99, y: 0 }, 15, true, false, 'fire', 'low');
  assert.equal(ua.getActiveDeathGhostCount(), 8, 'Boss death ghost replaces non-priority slot cleanly');
}

// 5. CameraFeedback capping (<= 8px) and disabled zeroing
{
  const cf = new CameraFeedback();
  cf.addShake(25, 0.5);
  const s = cf.step(0.016, true);
  assert.ok(Math.abs(s.ox) <= 8 && Math.abs(s.oy) <= 8, 'Camera shake clamped to max 8px');
  const disabled = cf.step(0.016, false);
  assert.equal(disabled.ox, 0);
  assert.equal(disabled.oy, 0);
}

// 6. StatusEffectSystem priority ordering & cap <= 3
{
  const tags = getPrioritizedStatuses({
    freezeTimer: 1,
    stunTimer: 0.5,
    slowTimer: 2,
    burnTimer: 2,
    poisonStacks: 3,
    darkMarkTimer: 2,
    armorShredTimer: 1,
    commanderMarkTimer: 1,
    hasteTimer: 1,
    frenzy: true,
  });
  assert.deepEqual(tags, ['freeze', 'stun', 'slow']);
}

// 7. VfxManager mobile particle cap (<= 280), 2.5D ground perspective, core-priority reclamation & auto FPS degrade
{
  const vm = new VfxManager();
  assert.ok(GROUND_PERSPECTIVE_Y >= 0.74 && GROUND_PERSPECTIVE_Y <= 0.80, '2.5D ground ellipse ratio must be 0.75~0.80');
  assert.ok(VFX_PARTICLE_BUDGET.high <= 300 && VFX_PARTICLE_BUDGET.high >= 250, 'High mobile budget capped in 250~300');
  vm.beginFrame(1 / 60, 'high');
  for (let i = 0; i < 400; i++) {
    vm.emitElementImpact(100, 100, 'fire', 5, 60);
  }
  const st = vm.getStats();
  assert.ok(st.particles <= VFX_PARTICLE_BUDGET.high, 'Active particles must never exceed mobile budget');
  // Core parry clash, DeepSeek dash, Doubao frost, Superweapon release, Boss telegraph
  vm.emitUnitHit(200, 200, { isCrit: false, blocked: true });
  vm.emitDeepSeekDash({ x: 100, y: 100 }, { x: 240, y: 180 }, 90);
  vm.emitDoubaoFrostBurst(220, 220, 80);
  vm.emitSuperweaponRelease('nuke', 300, 300, 5);
  vm.emitBossTelegraph(320, 320, 120, true);
  vm.updateAndDrawGround(gfx, 0.016);
  vm.updateAndDrawForeground(gfx, 0.016);
  assert.ok(vm.getStats().rings > 0 && vm.getStats().clashes > 0, 'Pooled rings and parry clashes active');
  // Simulate FPS drop (< 30 FPS) -> auto-degrades to low tier
  for (let f = 0; f < 40; f++) vm.beginFrame(0.05, 'high');
  assert.equal(vm.getEffectiveTier(), 'low', 'Low FPS must auto-degrade VFX quality tier');
  vm.reset();
  assert.equal(vm.getStats().particles, 0);
}

// 8. MatrixEffectSystem: 3-layer dark inversion, 5-element physics pools, 1.0~3.5s persistent fields & forked lightning 0.08s afterimage
{
  const ms = new MatrixEffectSystem();
  assert.ok(MATRIX_PERSP_Y >= 0.72 && MATRIX_PERSP_Y <= 0.78, 'Matrix ritual array 2.5D perspective must be 0.72~0.78');
  assert.equal(MATRIX_PALETTES.dark.invertCore, true, 'Dark matrix must use inverted pitch-black void core');
  assert.ok(MATRIX_PALETTES.dark.coreRgb[0] < 20 && MATRIX_PALETTES.dark.brightRgb[0] > 230, 'Dark core black + bright magenta rim');
  assert.equal(MATRIX_PALETTES.fire.invertCore, false);

  for (const el of ['fire', 'ice', 'electric', 'poison', 'dark']) {
    ms.emitMatrixImpact(120, 200, 300, 400, el, 5, 65, 95, 'high');
  }
  const st0 = ms.getStats();
  assert.equal(st0.fields, 5, 'All 5 element impacts spawn distinct persistent fields');
  assert.ok(st0.particles <= MATRIX_PARTICLE_BUDGET.high, 'Matrix particles respect mobile high budget');
  assert.ok(st0.waves >= 5, 'Dual staggered shockwaves active');

  // Verify 1.0s (Lv1) expires before 2.0s while Lv5 (3.5s) persists through 2.0s!
  ms.reset();
  ms.emitMatrixImpact(100, 100, 200, 200, 'fire', 1, 50, 75, 'high');
  ms.emitMatrixImpact(300, 300, 500, 500, 'ice', 5, 70, 105, 'high');
  ms.spawnForkedLightning(100, 100, 240, 220, 'electric', 3.5, 0.2);
  ms.updateAndDrawGround(gfx, 1.25, [], (x, y) => ({ x, y }), 'high');
  ms.updateAndDrawForeground(gfx, 0.24, 'high'); // 0.24s < 0.20 + 0.08 afterimage -> still in 0.08s afterimage!
  assert.equal(ms.getStats().fields, 1, 'Lv1 1.0s field expired at 1.25s while Lv5 3.5s field persists');
  assert.equal(ms.getStats().bolts, 1, 'Electric bolt stays visible during 0.08s afterimage decay');
  ms.updateAndDrawForeground(gfx, 0.08, 'high');
  assert.equal(ms.getStats().bolts, 0, 'Electric bolt clears cleanly after 0.08s afterimage ends');
  ms.reset();
}

fs.rmSync(outDir, { recursive: true, force: true });
console.log('Battle effects, pool budgets, animation state machines, and priority checks passed!');
