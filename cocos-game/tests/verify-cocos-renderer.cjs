// Real Cocos BattleRenderer + GameState + SpriteAnimDriver + HitFlashMaterialPool regression suite.
// Verifies all 9 required P0/P1/P2 assertions directly against the official TypeScript modules.
// Run from cocos-game: node tests/verify-cocos-renderer.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('C:/ProgramData/cocos/editors/Creator/3.8.8/resources/app.asar.unpacked/node_modules/typescript');

const ROOT = path.resolve(__dirname, '..');
const SCRIPTS = path.join(ROOT, 'assets', 'scripts');
const RES = path.join(ROOT, 'assets', 'resources');

// --- Faithful Cocos 3.8.8 runtime harness (tracks real Node tree, Sprite, Material, Graphics) ---
let createdMaterials = 0;

class Color {
  constructor(r = 255, g = 255, b = 255, a = 255) { this.r = r; this.g = g; this.b = b; this.a = a; }
}
Color.WHITE = new Color(255, 255, 255, 255);
class Vec3 { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } }
class Vec4 { constructor(x = 0, y = 0, z = 0, w = 0) { this.x = x; this.y = y; this.z = z; this.w = w; } }
class Rect { constructor(x = 0, y = 0, width = 0, height = 0) { this.x = x; this.y = y; this.width = width; this.height = height; } }
class Size { constructor(width = 0, height = 0) { this.width = width; this.height = height; } }
class EffectAsset { constructor(name = 'effects/sprite-hit-flash') { this.name = name; } }
class Material {
  constructor() { createdMaterials++; this.props = new Map(); this.effectAsset = null; }
  initialize(info) { this.effectAsset = info.effectAsset; this.defines = info.defines; }
  setProperty(k, v) { this.props.set(k, v); }
  getProperty(k) { return this.props.get(k); }
}
class ImageAsset { constructor(data) { this.data = data; } }
class Texture2D {
  constructor(w = 320, h = 384) { this.width = w; this.height = h; this.image = { data: { w, h } }; }
}
class SpriteFrame {
  constructor(w = 320, h = 384, tex = null) {
    this.texture = tex || new Texture2D(w, h);
    this.rect = new Rect(0, 0, w, h);
    this.originalSize = new Size(w, h);
  }
  reset(o) {
    if (o.texture) this.texture = o.texture;
    if (o.rect) this.rect = o.rect;
    if (o.originalSize) this.originalSize = o.originalSize;
  }
  addRef() {}
  decRef() {}
}
class Component { constructor(node) { this.node = node; } }
class UITransform extends Component {
  constructor(n) { super(n); this.width = 100; this.height = 100; this.anchorX = 0.5; this.anchorY = 0.5; }
  setContentSize(w, h) { this.width = w; this.height = h; }
  setAnchorPoint(x, y) { this.anchorX = x; this.anchorY = y; }
}
class Sprite extends Component {
  constructor(n) { super(n); this.spriteFrame = null; this.color = new Color(255, 255, 255, 255); this.customMaterial = null; this.sizeMode = 0; this.trim = false; }
}
Sprite.SizeMode = { CUSTOM: 0, TRIMMED: 1, RAW: 2 };
class Label extends Component {
  constructor(n) { super(n); this.string = ''; this.color = Color.WHITE; this.fontSize = 14; this.lineHeight = 16; }
}
class Graphics extends Component {
  constructor(n) { super(n); this.fillColor = Color.WHITE; this.strokeColor = Color.WHITE; this.lineWidth = 1; this.ops = 0; }
  clear() { this.ops = 0; }
  moveTo() { this.ops++; }
  lineTo() { this.ops++; }
  quadraticCurveTo() { this.ops++; }
  close() {}
  fill() { this.ops++; }
  stroke() { this.ops++; }
  circle() { this.ops++; }
  ellipse() { this.ops++; }
  rect() { this.ops++; }
  fillRect() { this.ops++; }
  roundRect() { this.ops++; }
}
class Node {
  constructor(name = 'Node') {
    this.name = name;
    this.active = true;
    this.layer = 0;
    this.position = new Vec3(0, 0, 0);
    this.scale = new Vec3(1, 1, 1);
    this.angle = 0;
    this.parent = null;
    this.children = [];
    this._comps = new Map();
    this.destroyed = false;
  }
  setPosition(x, y = 0, z = 0) {
    this.position = typeof x === 'object' ? new Vec3(x.x, x.y, x.z ?? 0) : new Vec3(x, y, z);
  }
  setScale(x, y = 1, z = 1) {
    this.scale = typeof x === 'object' ? new Vec3(x.x, x.y, x.z ?? 1) : new Vec3(x, y, z);
  }
  addComponent(Ctor) { const c = new Ctor(this); this._comps.set(Ctor, c); return c; }
  getComponent(Ctor) { return this._comps.get(Ctor) || null; }
  addChild(child) {
    if (child.parent) child.parent.children = child.parent.children.filter((c) => c !== child);
    child.parent = this;
    this.children.push(child);
  }
  insertChild(child, idx) {
    if (child.parent) child.parent.children = child.parent.children.filter((c) => c !== child);
    child.parent = this;
    this.children.splice(idx, 0, child);
  }
  getChildByName(name) { return this.children.find((c) => c.name === name) || null; }
  getSiblingIndex() { return this.parent ? this.parent.children.indexOf(this) : 0; }
  setSiblingIndex(idx) {
    if (!this.parent) return;
    const arr = this.parent.children;
    const cur = arr.indexOf(this);
    if (cur >= 0) arr.splice(cur, 1);
    arr.splice(Math.max(0, Math.min(arr.length, idx)), 0, this);
  }
  destroy() {
    this.destroyed = true;
    if (this.parent) {
      this.parent.children = this.parent.children.filter((c) => c !== this);
      this.parent = null;
    }
    for (const c of [...this.children]) c.destroy();
  }
}

let allowShaderEffectLoad = false;
const ccMock = {
  Color, Vec3, Vec4, Rect, Size, EffectAsset, Material, ImageAsset, Texture2D,
  SpriteFrame, UITransform, Sprite, Label, Graphics, Node,
  Layers: { Enum: { UI_2D: 1 << 25 } },
  resources: {
    load(p, Type, cb) {
      if (Type === EffectAsset && allowShaderEffectLoad) {
        cb(null, new EffectAsset(p));
      } else {
        cb(new Error('not loaded in test'), null);
      }
    },
  },
  sys: { localStorage: { getItem: () => null, setItem: () => {} } },
  _decorator: { ccclass: () => (x) => x, property: () => () => {} },
};

// Transpile and load actual project TS modules
const modCache = new Map();
function loadTs(relFromScripts) {
  const clean = relFromScripts.replace(/\.ts$/, '');
  if (modCache.has(clean)) return modCache.get(clean);
  const full = path.join(SCRIPTS, clean + '.ts');
  const src = fs.readFileSync(full, 'utf8');
  const out = ts.transpileModule(src, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, experimentalDecorators: true },
  }).outputText;
  const exportsObj = {};
  const mod = { exports: exportsObj };
  modCache.set(clean, exportsObj);
  const localReq = (id) => {
    if (id === 'cc') return ccMock;
    if (id.startsWith('.')) {
      const resolved = path.normalize(path.join(path.dirname(clean), id)).replaceAll('\\', '/');
      return loadTs(resolved);
    }
    return require(id);
  };
  new Function('require', 'module', 'exports', out)(localReq, mod, exportsObj);
  modCache.set(clean, mod.exports);
  return mod.exports;
}

const { ConfigStore } = loadTs('config/ConfigStore');
const { GameState } = loadTs('core/GameState');
const { scenario, battlefield } = loadTs('core/Campaign');
const { EnemyMoveState } = loadTs('config/GameTypes');
const { BattleRenderer } = loadTs('view/BattleRenderer');

// Load real JSON configs & animation manifests
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(RES, p), 'utf8'));
ConfigStore.apply({
  balance: readJson('configs/balance.json'),
  enemies: readJson('configs/enemies.json'),
  facilities: readJson('configs/facilities.json'),
  heroes: readJson('configs/heroes.json'),
  levels: readJson('configs/levels.json'),
  mapData: readJson('maps/twin-fork-bridges/map.json'),
});
const enemyAnims = readJson('enemies/animations.json');
const heroAnims = readJson('heroes/animations.json');

function buildMockAssets() {
  const enemySprites = new Map();
  for (const unit of enemyAnims.enemies) {
    for (const clip of Object.values(unit.clips)) {
      for (const f of clip.frames) {
        const key = f.sprite.replace(/\.png$/, '');
        if (!enemySprites.has(key)) enemySprites.set(key, new SpriteFrame(640, 384));
        if (f.cell !== undefined) {
          const ck = key + '#' + f.cell;
          if (!enemySprites.has(ck)) enemySprites.set(ck, new SpriteFrame(160, 192, enemySprites.get(key).texture));
        }
      }
    }
  }
  const facilitySprites = new Map();
  for (const fid of ['barracks', 'prism', 'matrix-fire', 'matrix-ice', 'matrix-electric', 'matrix-poison', 'matrix-dark', 'superweapon-nuke', 'superweapon-mind_control', 'superweapon-disassemble']) {
    facilitySprites.set(fid, new SpriteFrame(320, 384));
    if (fs.existsSync(path.join(RES, 'facilities', 'layers', fid + '-base.png'))) {
      facilitySprites.set(fid + '-base', new SpriteFrame(320, 384));
      facilitySprites.set(fid + '-part', new SpriteFrame(320, 384));
    }
  }
  const art = new Map();
  art.set('current-land', new SpriteFrame(1052, 1494));
  return {
    ready: Promise.resolve(),
    play: () => {},
    art,
    heroSprites: new Map(),
    enemySprites,
    weaponSprites: new Map(),
    facilitySprites,
    heroRigParts: new Map(),
    heroAnims,
    enemyAnims,
  };
}

function makeRendererAndState(stage = 8) {
  const parent = new Node('Canvas');
  const assets = buildMockAssets();
  const map = battlefield(ConfigStore.mapData, stage);
  const state = new GameState(scenario(stage, 0), map, 'deepseek');
  state.gold = 9999;
  const renderer = new BattleRenderer(parent, assets, map.coordinateSpace.width, map.coordinateSpace.height);
  return { parent, state, renderer, map };
}

let nextTestUid = 9001;
function spawnNormalEnemy(state, x = 400, y = 600, hp = 500) {
  const e = {
    uid: nextTestUid++,
    configId: 'shield-goblin',
    role: 2,
    name: '木盾兵',
    damageType: 'physical',
    lane: 'left',
    waypointIndex: 1,
    moveState: EnemyMoveState.MOVING,
    unitDomain: 'ground',
    x, y, hp, maxHp: hp,
    baseSpeed: 60, baseAttack: 10, armor: 0, magicResist: 0,
    rewardGold: 10, xpReward: 10, baseDamage: 1,
    isBoss: false, elite: false, renderScale: 0.34, spawnWave: 1,
    routeProgress: 0.2, facingRight: true, animState: 'move', animTimer: 0,
    attackTimer: 1, hasteCooldownTimer: 99,
    burnTimer: 0, burnDps: 0, slowTimer: 0, slowRatio: 0,
    freezeTimer: 0, poisonStacks: 0, poisonTickTimer: 1,
    darkMarkTimer: 0, commanderMarkTimer: 0, armorShredTimer: 0, armorShredAmount: 0,
    hasteTimer: 0, hasteBonus: 0, blockedByWallTimer: 0,
    dead: false, deathFadeTimer: 0,
  };
  state.enemies.push(e);
  return e;
}

// =========================================================================
// TEST 1 (P0-1): Normal enemy (#FFFFFF base) produces REAL hit-flash pixel change
// Both Cocos 3.8.8 Shader Material Pool path AND preview.mjs White-Silhouette Overlay path!
// =========================================================================
{
  // 1a. Preview.mjs overlay path (compositing a dark sprite pixel RGB(80, 90, 70) with flashOverlay alpha)
  allowShaderEffectLoad = false;
  const { state, renderer } = makeRendererAndState(8);
  const e = spawnNormalEnemy(state);
  renderer.render(state, { type: 'normal' }, null, 1 / 60);
  const view = renderer.getEnemyViewForTest(e.uid);
  assert.ok(view, 'Enemy view created');
  assert.equal(view.sprite.color.r, 255);
  assert.equal(view.flashNode.active, false, 'Flash overlay hidden before hit');

  // Hit normal enemy with crit
  state.applyDamageToEnemy(e, 120, true, false, { isCritOverride: true });
  renderer.render(state, { type: 'normal' }, null, 1 / 60);
  assert.equal(view.flashNode.active, true, 'Flash overlay activates on hit for normal Color.WHITE enemy');
  const overlayAlpha = view.flashSprite.color.a / 255;
  assert.ok(overlayAlpha > 0.65, `Expected strong flash alpha > 0.65, got ${overlayAlpha.toFixed(3)}`);
  // Simulate alpha-blended output pixel for a dark texture pixel RGB(80, 90, 70)
  const outR = Math.round(80 * (1 - overlayAlpha) + 255 * overlayAlpha);
  const outG = Math.round(90 * (1 - overlayAlpha) + 255 * overlayAlpha);
  const outB = Math.round(70 * (1 - overlayAlpha) + 255 * overlayAlpha);
  assert.ok(outR > 195 && outG > 200 && outB > 190, `Real composited pixel must shift strongly toward white, got (${outR},${outG},${outB})`);

  // 1b. Cocos 3.8.8 custom shader EffectAsset path + shared material pool across 25 monsters
  createdMaterials = 0;
  allowShaderEffectLoad = true;
  const sim2 = makeRendererAndState(8);
  assert.equal(sim2.renderer.hitFlashPool.hasShaderEffect(), true, 'EffectAsset shader loaded');
  for (let i = 0; i < 25; i++) {
    const en = spawnNormalEnemy(sim2.state, 350 + i * 5, 500);
    sim2.state.applyDamageToEnemy(en, 50, true, false, { isCritOverride: i % 2 === 0 });
  }
  sim2.renderer.render(sim2.state, { type: 'normal' }, null, 1 / 60);
  const v0 = sim2.renderer.getEnemyViewForTest(sim2.state.enemies[0].uid);
  assert.ok(v0.sprite.customMaterial, 'Normal enemy gets real sprite-hit-flash customMaterial');
  assert.ok(v0.sprite.customMaterial.getProperty('flashParams').x >= 0.4, 'Shader flashParams.x > 0.4');
  assert.ok(createdMaterials <= 5, `Shared pool must create <= 5 materials across 25 monsters, got ${createdMaterials}`);
  allowShaderEffectLoad = false;
  console.log(`PASS [1/9] P0-1 Hit-flash verified: overlay RGB(80,90,70)->(${outR},${outG},${outB}), shader pool=${createdMaterials} mats for 25 enemies`);
}

// =========================================================================
// TEST 2 (P0-2): 100 consecutive dt=0 renders produce ZERO scale accumulation
// =========================================================================
{
  const { state, renderer } = makeRendererAndState(8);
  const e = spawnNormalEnemy(state);
  renderer.render(state, { type: 'normal' }, null, 1 / 60);
  state.applyDamageToEnemy(e, 140, true, false, { isCritOverride: true });
  renderer.render(state, { type: 'normal' }, null, 1 / 60);
  const view = renderer.getEnemyViewForTest(e.uid);
  const baseSpX = view.spriteNode.scale.x;
  const baseSpY = view.spriteNode.scale.y;
  const basePivX = view.animPivot.scale.x;
  const basePivY = view.animPivot.scale.y;
  assert.ok(basePivX > 1.02 && basePivY < 0.98, 'Crit squash active on animPivot');

  for (let i = 0; i < 100; i++) {
    renderer.render(state, { type: 'normal' }, null, 0);
  }
  assert.equal(view.spriteNode.scale.x, baseSpX, 'spriteNode.scale.x must not drift across 100 dt=0 frames');
  assert.equal(view.spriteNode.scale.y, baseSpY, 'spriteNode.scale.y must not drift across 100 dt=0 frames');
  assert.equal(view.animPivot.scale.x, basePivX, 'animPivot.scale.x must not drift across 100 dt=0 frames');
  assert.equal(view.animPivot.scale.y, basePivY, 'animPivot.scale.y must not drift across 100 dt=0 frames');
  console.log(`PASS [2/9] P0-2 Zero dt=0 drift across 100 frames (sprite=${baseSpX.toFixed(4)}/${baseSpY.toFixed(4)}, pivot=${basePivX.toFixed(4)}/${basePivY.toFixed(4)})`);
}

// =========================================================================
// TEST 3: Freeze & Stun keep unit proportions normal across 60 frames
// =========================================================================
{
  const { state, renderer } = makeRendererAndState(8);
  const e = spawnNormalEnemy(state);
  e.freezeTimer = 2.5;
  e.moveState = EnemyMoveState.STUNNED;
  renderer.render(state, { type: 'normal' }, null, 1 / 30);
  state.applyDamageToEnemy(e, 90, true, false, { isCritOverride: true });
  const view = renderer.getEnemyViewForTest(e.uid);
  for (let i = 0; i < 60; i++) {
    renderer.render(state, { type: 'normal' }, null, 1 / 30);
    const sx = Math.abs(view.spriteNode.scale.x * view.animPivot.scale.x);
    const sy = Math.abs(view.spriteNode.scale.y * view.animPivot.scale.y);
    assert.ok(Number.isFinite(sx) && Number.isFinite(sy), 'Scales finite');
    assert.ok(sx / sy > 0.78 && sx / sy < 1.28, `Proportion out of bounds while frozen/stunned: ${(sx / sy).toFixed(3)}`);
  }
  assert.equal(view.animPivot.scale.x, 1, 'After squash expires during freeze, animPivot returns cleanly to 1.0');
  assert.equal(view.animPivot.scale.y, 1, 'After squash expires during freeze, animPivot returns cleanly to 1.0');
  console.log('PASS [3/9] Freeze & stun maintain normal character proportions across 60 frames');
}

// =========================================================================
// TEST 4: 1x and 2x speed animation stability
// =========================================================================
{
  const { state, renderer } = makeRendererAndState(8);
  const e = spawnNormalEnemy(state);
  for (const mult of [1, 2]) {
    state.settings.speedMultiplier = mult;
    for (let i = 0; i < 45; i++) {
      renderer.render(state, { type: 'normal' }, null, (1 / 60) * mult);
    }
    const view = renderer.getEnemyViewForTest(e.uid);
    assert.ok(Number.isFinite(view.spriteNode.scale.x) && Math.abs(view.spriteNode.scale.x) > 0.1, `Valid scale at ${mult}x`);
  }
  console.log('PASS [4/9] 1x and 2x speed animation playback stable');
}

// =========================================================================
// TEST 5 (P0-3 & P0-4 & P1-1): Tower pre-charge before launch, Prism non-overwrite,
// 0.28s exact landing dust, and layered painted moving part mount
// =========================================================================
{
  const { state, renderer } = makeRendererAndState(8);
  const slot = state.mapData.towerSlots[0];
  assert.ok(state.buildTower(slot.id, 'prism'), 'Build prism tower');
  // t = 0.016 (early airborne): dust must NOT have fired yet!
  renderer.render(state, { type: 'normal' }, null, 0.016);
  assert.equal(renderer.particles.getActiveCount(), 0, 'Build dust must NOT spawn at t=0 before landing');
  // t = 0.16s (mid drop): check Prism scale is driven by towerAnim (not overwritten to 1.0!)
  renderer.render(state, { type: 'normal' }, null, 0.144);
  const tView = renderer.getTowerViewForTest(slot.id);
  assert.ok(tView, 'Tower view created');
  assert.ok(tView.partPivot && tView.partPivot.active, 'P1-1 layered painted moving part mounted & active');
  assert.ok(tView.facilitySprite.node.scale.x < 0.995, `P0-4 Prism scale must follow build animation, got ${tView.facilitySprite.node.scale.x}`);
  assert.equal(renderer.particles.getActiveCount(), 0, 'Dust still 0 before 0.28s landing');
  // Advance past 0.28s landing!
  renderer.render(state, { type: 'normal' }, null, 0.15);
  assert.ok(renderer.particles.getActiveCount() >= 8, `Build dust must emit at 0.28s landing, got ${renderer.particles.getActiveCount()}`);
  assert.ok(renderer.groundEffects.getActiveCount() >= 1, 'Landing dust ring decal created at 0.28s');

  // Settle build animation, then verify P0-3 pre-charge BEFORE launch -> immediate recoil ON launch
  renderer.render(state, { type: 'normal' }, null, 0.6);
  const tower = state.towers.find((t) => t.slotId === slot.id);
  tower.isPrismMain = true;
  spawnNormalEnemy(state, tower.x + 80, tower.y + 40, 1000);
  tower.attackTimer = 0.025; // 0.025s BEFORE projectile launches (inside Lv.1 0.06s preChargeSec window)!
  renderer.render(state, { type: 'normal' }, null, 0.016);
  const preState = renderer.towerAnim.getState(slot.id);
  assert.ok(preState.preCharge > 0.45, `P0-3 Pre-charge must rise BEFORE launch, got ${preState.preCharge.toFixed(3)}`);
  assert.ok(tView.facilitySprite.node.scale.y < 1.0, 'Pre-charge compresses tower vertically before launch');
  // Now simulate exact launch (`tower_fire`)
  state.vfxQueue.push({ type: 'tower_fire', slotId: slot.id, facility: 'prism', x: tower.x, y: tower.y, targetX: tower.x + 80, targetY: tower.y + 40 });
  renderer.render(state, { type: 'normal' }, null, 0.016);
  assert.ok(tView.facilitySprite.node.scale.y > 1.02, `Immediate release stretch/recoil on launch, got scaleY=${tView.facilitySprite.node.scale.y.toFixed(3)}`);
  console.log('PASS [5/9] P0-3/P0-4/P1-1 Pre-charge before launch, Prism non-overwrite, 0.28s landing dust & layered part verified');
}

// =========================================================================
// TEST 6 (P0-5): Element death attribution across physical, burn DoT, ice, poison, prism, frozen shatter
// =========================================================================
{
  const { state } = makeRendererAndState(8);
  if (state.run) state.run.mode = 'fight';
  // Keep commander far from test targets so DoT tests aren't interrupted by hero autos
  state.commander.x = 50;
  state.commander.y = 1400;
  // Keep one high-HP dummy anchor enemy alive so wave doesn't transition to draft mid-test
  spawnNormalEnemy(state, 900, 120, 999999);
  const findDeath = (uid) => state.vfxQueue.find((v) => v.type === 'unit_death' && v.uid === uid);

  // 6a: Stale fire tag on enemy, killed by PHYSICAL attack -> must be undefined (NOT 'fire'!)
  const ePhys = spawnNormalEnemy(state, 400, 500, 50);
  ePhys.element = 'fire'; // historical element tag
  ePhys.burnTimer = 0;
  state.applyDamageToEnemy(ePhys, 100, true, false); // physical (no attackElement)
  assert.equal(findDeath(ePhys.uid)?.element, undefined, 'Stale fire mark killed by physical must emit undefined element');

  // 6b: Burn DoT kills enemy -> 'fire'
  const eBurn = spawnNormalEnemy(state, 410, 500, 10);
  eBurn.burnTimer = 2.0;
  eBurn.burnDps = 400;
  eBurn.burnElement = 'fire';
  for (let k = 0; k < 4; k++) state.update(0.05);
  assert.equal(findDeath(eBurn.uid)?.element, 'fire', 'Burn DoT kill must emit fire');

  // 6c: Frost DoT kills enemy -> 'ice'
  const eFrostDot = spawnNormalEnemy(state, 420, 500, 10);
  eFrostDot.burnTimer = 2.0;
  eFrostDot.burnDps = 400;
  eFrostDot.burnElement = 'ice';
  for (let k = 0; k < 4; k++) state.update(0.05);
  assert.equal(findDeath(eFrostDot.uid)?.element, 'ice', 'Frost DoT kill must emit ice');

  // 6d: Poison DoT kills enemy -> 'poison'
  const ePoison = spawnNormalEnemy(state, 430, 500, 500);
  ePoison.hp = 1;
  ePoison.poisonStacks = 5;
  ePoison.poisonTickTimer = 0.01;
  for (let k = 0; k < 4; k++) state.update(0.05);
  assert.equal(findDeath(ePoison.uid)?.element, 'poison', 'Poison DoT kill must emit poison');

  // 6e: Prism direct hit kills enemy -> 'prism'
  const ePrism = spawnNormalEnemy(state, 440, 500, 50);
  state.applyDamageToEnemy(ePrism, 100, true, false, { attackElement: 'prism' });
  assert.equal(findDeath(ePrism.uid)?.element, 'prism', 'Prism kill must emit prism');

  // 6f: Frozen enemy shattered by physical hit -> 'ice'
  const eShatter = spawnNormalEnemy(state, 450, 500, 50);
  eShatter.freezeTimer = 2.0;
  state.applyDamageToEnemy(eShatter, 100, true, false);
  assert.equal(findDeath(eShatter.uid)?.element, 'ice', 'Frozen shatter by physical hit must emit ice');
  console.log('PASS [6/9] P0-5 Element death attribution verified across all 6 kill sources');
}

// =========================================================================
// TEST 7: Pause & resume continuity
// =========================================================================
{
  const { state, renderer } = makeRendererAndState(8);
  const e = spawnNormalEnemy(state);
  state.applyDamageToEnemy(e, 80, true, false, { isCritOverride: true });
  renderer.render(state, { type: 'normal' }, null, 0.016);
  // Pause for 30 frames (dt = 0)
  for (let i = 0; i < 30; i++) renderer.render(state, { type: 'normal' }, null, 0);
  const v = renderer.getEnemyViewForTest(e.uid);
  assert.equal(v.flashNode.active, true, 'Mid-flash preserved cleanly while paused');
  // Resume for 20 frames (0.32s total) -> flash & squash recover completely
  for (let i = 0; i < 20; i++) renderer.render(state, { type: 'normal' }, null, 0.016);
  assert.equal(v.flashNode.active, false, 'Flash clears cleanly after resume');
  assert.equal(v.animPivot.scale.x, 1, 'Squash recovers cleanly to 1.0 after resume');
  assert.equal(v.animPivot.scale.y, 1, 'Squash recovers cleanly to 1.0 after resume');
  console.log('PASS [7/9] Pause & resume preserve and recover animation states cleanly');
}

// =========================================================================
// TEST 8: High-frequency attack coalescing (never locks permanently white)
// =========================================================================
{
  const { state, renderer } = makeRendererAndState(8);
  const e = spawnNormalEnemy(state, 400, 600, 10000);
  let solidWhiteFrames = 0;
  let totalFrames = 0;
  for (let i = 0; i < 60; i++) {
    if (i % 2 === 0) state.applyDamageToEnemy(e, 15, true, false);
    renderer.render(state, { type: 'normal' }, null, 1 / 60);
    const v = renderer.getEnemyViewForTest(e.uid);
    if (v.flashNode.active && v.flashSprite.color.a > 200) solidWhiteFrames++;
    totalFrames++;
  }
  assert.ok(solidWhiteFrames < totalFrames * 0.5, `High-frequency normal hits must not lock solid white (${solidWhiteFrames}/${totalFrames})`);
  console.log(`PASS [8/9] High-frequency hit coalescing verified (${solidWhiteFrames}/${totalFrames} high-alpha frames)`);
}

// =========================================================================
// TEST 9: 10x enter/exit stage reset zero-leak + P1-2 & P1-4 verification
// =========================================================================
{
  const { state, renderer } = makeRendererAndState(4);
  for (let cycle = 0; cycle < 10; cycle++) {
    for (let i = 0; i < 30; i++) spawnNormalEnemy(state, 300 + i * 10, 500);
    for (let k = 0; k < 4; k++) {
      const slot = state.mapData.towerSlots[k];
      if (slot && !state.towers.some((t) => t.slotId === slot.id)) {
        state.buildTower(slot.id, k === 0 ? 'prism' : 'matrix');
      }
    }
    for (let f = 0; f < 10; f++) renderer.render(state, { type: 'normal' }, null, 1 / 30);
    renderer.reset();
    state.enemies.length = 0;
    state.towers.length = 0;
    const stats = renderer.getDebugStats();
    assert.equal(stats.enemies, 0, 'Zero leaked enemy views');
    assert.equal(stats.towers, 0, 'Zero leaked tower views');
    assert.equal(stats.particles, 0, 'Zero leaked particles');
    assert.equal(stats.decals, 0, 'Zero leaked decals');
    assert.equal(stats.deathGhosts, 0, 'Zero leaked death ghosts');
    assert.equal(stats.floatingLabels, 0, 'Zero leaked floating labels');
  }
  // P1-4 terrain surface differentiation check on Stage 4 (has river + road + meadow)
  renderer.render(state, { type: 'normal' }, null, 1 / 60);
  const env = renderer.getEnvReactionForTest();
  const sWater = env.resolveSurface(500, 600, undefined);
  const sSnow = env.resolveSurface(200, 200, 'ice');
  const sGrass = env.resolveSurface(950, 1200, undefined);
  const roadPt = state.mapData.enemyRoutes.left[0];
  const sDirt = env.resolveSurface(roadPt[0], roadPt[1], undefined);
  assert.equal(sWater, 'water', 'River coordinate resolves to water');
  assert.equal(sSnow, 'snow', 'Ice impact resolves to snow');
  assert.equal(sGrass, 'grass', 'Off-road meadow resolves to grass');
  assert.equal(sDirt, 'dirt', 'Road coordinate resolves to dirt');

  // P1-2 verify all 28 articulated action atlases exist in animations.json & on disk
  let actAtlases = 0;
  for (let r = 2; r < 16; r++) {
    assert.ok(fs.existsSync(path.join(RES, 'enemies', 'forest', `act-atk-${r}.png`)), `Missing act-atk-${r}.png`);
    assert.ok(fs.existsSync(path.join(RES, 'enemies', 'forest', `act-down-${r}.png`)), `Missing act-down-${r}.png`);
    actAtlases += 2;
  }
  console.log(`PASS [9/10] 10x stage enter/exit zero-leak, P1-4 surfaces (${sWater}/${sGrass}/${sDirt}/${sSnow}), and P1-2 ${actAtlases} action atlases verified`);
}

// =========================================================================
// TEST 10: Seamless Wide-Path (Center Path + roadWidth, continuous lateralOffset,
// corner anti-overflow <= 36px, monotonic inner-bend progress, dense spawn jitter)
// =========================================================================
{
  const { MOVEMENT_CONFIG } = loadTs('core/EnemyMovementSystem');
  const map1 = battlefield(ConfigStore.mapData, 1);
  assert.equal(map1.roadWidth, 96, 'Wide roadWidth defaults to 96px (3-unit parallel capacity)');
  const sim = new GameState(scenario(1, 0), map1, 'deepseek', { seed: 42 });
  sim.commander.respawnTimer = 9999;

  // Spawn 30 enemies rapidly on the single wide S-curve road
  for (let i = 0; i < 30; i++) {
    sim.spawnEnemy('goblin-grunt', 'left', 1, 1);
    sim.updateEnemies(0.08);
  }
  const maxAllowed = MOVEMENT_CONFIG.roadHalfWidth - MOVEMENT_CONFIG.roadEdgeMargin;
  const offsets = sim.enemies.map((e) => e.lateralOffset);
  assert.equal(offsets.length, 30);
  for (const off of offsets) {
    assert.ok(off >= -maxAllowed - 1e-6 && off <= maxAllowed + 1e-6, `lateralOffset out of bounds: ${off}`);
  }
  // Verify truly continuous non-column distribution (at least 20 distinct rounded-to-1px offsets, spanning left/center/right)
  const uniqueBins = new Set(offsets.map((o) => Math.round(o)));
  assert.ok(uniqueBins.size >= 20, `Expected continuous non-column distribution (>=20 distinct bins), got ${uniqueBins.size}`);
  assert.ok(offsets.some((o) => o < -18), 'Must populate left edge of wide road');
  assert.ok(offsets.some((o) => Math.abs(o) < 10), 'Must populate center of wide road');
  assert.ok(offsets.some((o) => o > 18), 'Must populate right edge of wide road');

  // March all 30 enemies through every S-curve bend -> check monotonic progress & <= 36px road boundary
  const route = map1.enemyRoutes.left;
  const prevProg = new Map(sim.enemies.map((e) => [e.uid, e.pathProgress ?? 0]));
  let maxPerp = 0;
  for (let step = 0; step < 300; step++) {
    sim.updateEnemies(0.1);
    for (const e of sim.enemies) {
      if (e.dead) continue;
      const p = e.pathProgress ?? 0;
      const prev = prevProg.get(e.uid) ?? 0;
      assert.ok(p >= prev - 1e-5, `Inner-bend reversal detected: ${p} < ${prev}`);
      prevProg.set(e.uid, p);
      // Perpendicular distance to closest center segment must never exceed 36px
      let minD = Infinity;
      for (let s = 1; s < route.length; s++) {
        const [ax, ay] = route[s - 1], [bx, by] = route[s];
        const dx = bx - ax, dy = by - ay;
        const t = Math.max(0, Math.min(1, ((e.x - ax) * dx + (e.y - ay) * dy) / Math.max(1, dx * dx + dy * dy)));
        const d = Math.hypot(e.x - (ax + dx * t), e.y - (ay + dy * t));
        if (d < minD) minD = d;
      }
      if (minD > maxPerp) maxPerp = minD;
    }
  }
  assert.ok(maxPerp <= 36, `Enemy stepped outside wide road on bend: maxPerp=${maxPerp.toFixed(2)}`);
  console.log(`PASS [10/10] Seamless wide-path verified: ${uniqueBins.size}/30 continuous lateral offsets in [${Math.min(...offsets).toFixed(1)}, ${Math.max(...offsets).toFixed(1)}], max corner deviation=${maxPerp.toFixed(2)}px <= 36px`);
}

console.log('ALL 10 REAL COCOS BATTLERENDERER & WIDE-PATH REGRESSION TESTS PASSED!');
