import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const projectRoot = path.resolve('E:/Study/MLQ/塔防/cocos-game');
const outDir = path.join(projectRoot, 'temp-test-build');
const tscPath =
  'C:/ProgramData/cocos/editors/Creator/3.8.8/resources/app.asar.unpacked/node_modules/typescript/bin/tsc';

fs.rmSync(outDir, { recursive: true, force: true });
execFileSync(
  'node',
  [
    tscPath,
    '--outDir',
    outDir,
    '--module',
    'commonjs',
    '--target',
    'ES2020',
    '--moduleResolution',
    'node',
    '--esModuleInterop',
    '--skipLibCheck',
    path.join(projectRoot, 'assets/scripts/config/GameTypes.ts'),
    path.join(projectRoot, 'assets/scripts/config/ConfigStore.ts'),
    path.join(projectRoot, 'assets/scripts/config/HeroConfigs.ts'),
    path.join(projectRoot, 'assets/scripts/config/EnemyConfigs.ts'),
    path.join(projectRoot, 'assets/scripts/config/FacilityConfigs.ts'),
    path.join(projectRoot, 'assets/scripts/config/LevelConfigs.ts'),
    path.join(projectRoot, 'assets/scripts/core/MathUtils.ts'),
    path.join(projectRoot, 'assets/scripts/core/CombatRules.ts'),
    path.join(projectRoot, 'assets/scripts/core/GameState.ts'),
  ],
  { stdio: 'inherit' },
);

const { ConfigStore } = require(path.join(outDir, 'config/ConfigStore.js'));
const { isPointWalkable, clampToWalkable } = require(path.join(
  outDir,
  'core/MathUtils.js',
));
const {
  calculateDamageDetailed,
  computePrismLinks,
  computeMindControlStats,
  computeDisassembleGiantStats,
  xpRequiredForLevel,
} = require(path.join(outDir, 'core/CombatRules.js'));
const { GameState } = require(path.join(outDir, 'core/GameState.js'));

function readJson(relPath) {
  return JSON.parse(
    fs.readFileSync(path.join(projectRoot, 'assets/resources', relPath), 'utf8'),
  );
}

function loadDefaultBundle() {
  return {
    balance: readJson('configs/balance.json'),
    heroes: readJson('configs/heroes.json'),
    enemies: readJson('configs/enemies.json'),
    facilities: readJson('configs/facilities.json'),
    levels: readJson('configs/levels.json'),
    mapData: readJson('maps/twin-fork-bridges/map.json'),
  };
}

ConfigStore.apply(loadDefaultBundle());

assert.equal(ConfigStore.heroIds.length, 5);
assert.equal(Object.keys(ConfigStore.enemies).length, 5);
assert.equal(Object.keys(ConfigStore.facilities).length, 4);
assert.equal(ConfigStore.levels.length, 5);
assert.equal(ConfigStore.mapData.towerSlots.length, 8);

const riverTap = clampToWalkable(
  520,
  330,
  ConfigStore.mapData.commander.navigation.walkablePolygons,
);
assert.ok(
  isPointWalkable(
    riverTap.x,
    riverTap.y,
    ConfigStore.mapData.commander.navigation.walkablePolygons,
  ),
);

{
  const state = new GameState(ConfigStore.levels[0], ConfigStore.mapData, 'deepseek');
  const avail = state.getAvailableBarracksHeroes();
  assert.equal(avail.length, 4);
  assert.ok(!avail.includes('deepseek'));
  assert.equal(state.buildTower('T2', 'barracks', 'deepseek'), false);
  assert.equal(state.buildTower('T2', 'barracks', 'claude'), true);
}

{
  const state = new GameState(ConfigStore.levels[0], ConfigStore.mapData, 'deepseek');
  state.gold = 1000;
  assert.equal(state.buildTower('T4', 'prism'), true);
  assert.equal(state.getTowerAtSlot('T4').prismMultiplier, 1.0);
  assert.equal(state.buildTower('T1', 'prism'), true);
  assert.equal(state.getTowerAtSlot('T4').prismMultiplier, 1.65);
  assert.equal(state.getTowerAtSlot('T1').prismMultiplier, 0);
  assert.equal(state.buildTower('T5', 'prism'), true);
  assert.equal(state.getTowerAtSlot('T4').prismMultiplier, 2.3);
  state.sellTower('T1');
  state.sellTower('T5');
  assert.equal(state.getTowerAtSlot('T4').prismMultiplier, 1.0);

  const dummyLinks = computePrismLinks([
    {
      slotId: 'A', x: 100, y: 100, facility: 'prism', level: 1, totalSpent: 100,
      attackTimer: 0, chargeTimer: 0, isPrismMain: true, linkedFeeders: [],
      prismMultiplier: 1, fireFlashTimer: 0, animState: 'idle', animTimer: 0, facingRight: true,
    },
    {
      slotId: 'B', x: 200, y: 100, facility: 'prism', level: 1, totalSpent: 100,
      attackTimer: 0, chargeTimer: 0, isPrismMain: false, linkedFeeders: [],
      prismMultiplier: 1, fireFlashTimer: 0, animState: 'idle', animTimer: 0, facingRight: true,
    },
  ]);
  assert.deepEqual(dummyLinks.mainToFeeders.A, ['B']);
  assert.equal(dummyLinks.feederToMain.B, 'A');
  assert.equal(dummyLinks.multipliers.A, 1.65);
  assert.equal(dummyLinks.multipliers.B, 0);
}

for (const el of ConfigStore.elementTypes) {
  const state = new GameState(ConfigStore.levels[0], ConfigStore.mapData, 'claude', {
    forcedElement: el,
  });
  state.gold = 500;
  state.buildTower('T4', 'matrix');
  for (let i = 0; i < 240; i++) state.update(0.05);
  assert.ok(state.enemies.length > 0 || state.gold > 390);
}

{
  const gruntCfg = ConfigStore.getEnemy('goblin-grunt');
  const mcStats = computeMindControlStats(gruntCfg);
  assert.equal(mcStats.maxHp, Math.round(gruntCfg.maxHp * 1.5));
  const state = new GameState(ConfigStore.levels[0], ConfigStore.mapData, 'deepseek', {
    forcedSuperweapon: 'mind_control',
  });
  state.gold = 500;
  state.buildTower('T1', 'superweapon');
  for (let i = 0; i < 160; i++) state.update(0.05);
  const beforeCount = state.enemies.length;
  assert.equal(state.castSuperweapon(), true);
  assert.equal(state.allies.length, 3);
  assert.equal(state.enemies.length, beforeCount - 3);
}

{
  const absorbed = [
    ConfigStore.getEnemy('goblin-grunt'),
    ConfigStore.getEnemy('shield-goblin'),
    ConfigStore.getEnemy('swift-spider'),
    ConfigStore.getEnemy('goblin-shaman'),
  ];
  const giantStats = computeDisassembleGiantStats(absorbed);
  assert.equal(giantStats.maxHp, 130 + 340 + 85 + 240);
  const state = new GameState(ConfigStore.levels[0], ConfigStore.mapData, 'deepseek', {
    forcedSuperweapon: 'disassemble',
  });
  state.gold = 500;
  state.buildTower('T1', 'superweapon');
  for (let i = 0; i < 200; i++) state.update(0.05);
  const before = state.enemies.length;
  assert.equal(state.castSuperweapon(), true);
  assert.equal(state.enemies.length, before - 4);
  assert.equal(state.allies.length, 1);
  assert.equal(state.allies[0].kind, 'super_giant');
}

{
  const state = new GameState(ConfigStore.levels[0], ConfigStore.mapData, 'claude');
  state.moveCommanderTo(900, 500);
  for (let i = 0; i < 1200 && state.phase === 'playing'; i++) state.update(0.05);
  assert.equal(state.firstBreach.wave, 1);
  assert.equal(state.firstBreach.lane, 'left');
  assert.equal(state.firstBreach.enemyId, 'goblin-grunt');
}

{
  const state = new GameState(ConfigStore.levels[0], ConfigStore.mapData, 'gemini', {
    forcedElement: 'ice',
    forcedSuperweapon: 'nuke',
  });
  state.gold = 900;
  state.buildTower('T2', 'barracks', 'claude');
  state.buildTower('T3', 'barracks', 'deepseek');
  state.buildTower('T4', 'prism');
  state.buildTower('T5', 'prism');
  state.buildTower('T8', 'matrix');
  state.buildTower('T1', 'superweapon');
  state.moveCommanderTo(520, 960);
  for (let i = 0; i < 3600 && state.phase === 'playing'; i++) {
    if (state.canCastSuperweapon() && state.enemies.length >= 6) state.castSuperweapon();
    if (state.commander.skillCooldownTimer <= 0 && state.enemies.length > 0) {
      state.castCommanderSkill(state.enemies[0].x, state.enemies[0].y);
    }
    state.update(0.05);
  }
  assert.equal(state.phase, 'victory');
}

{
  const tunedBundle = loadDefaultBundle();
  tunedBundle.balance.prism.feederBonus = 1.25;
  tunedBundle.balance.economy.sellRefundRatio = 0.5;
  tunedBundle.facilities.facilities.prism.buildCost = 50;
  tunedBundle.heroes.heroes.deepseek.commanderSkillParams.damage = 999;
  ConfigStore.apply(tunedBundle);

  const state = new GameState(ConfigStore.levels[0], ConfigStore.mapData, 'deepseek');
  state.gold = 500;
  assert.equal(state.buildTower('T4', 'prism'), true);
  assert.equal(state.gold, 450);
  assert.equal(state.buildTower('T1', 'prism'), true);
  assert.equal(state.getTowerAtSlot('T4').prismMultiplier, 2.25);
  assert.equal(state.sellTower('T1'), 25);
  for (let i = 0; i < 140; i++) state.update(0.05);
  const target = state.enemies[0];
  state.commander.x = target.x;
  state.commander.y = target.y;
  state.castCommanderSkill(target.x, target.y);
  assert.equal(target.dead, true);
  ConfigStore.apply(loadDefaultBundle());
}

// Verify RPG attributes, config completeness, damage mitigation, XP/leveling, MP gating & respawn
{
  const bal = ConfigStore.balance;
  assert.ok(bal.combat.maxEffectiveMagicResist > 0);
  assert.ok(bal.heroProgression.maxLevel >= 2);
  assert.ok(bal.heroProgression.commanderRespawnSeconds > 0);

  for (const hid of ConfigStore.heroIds) {
    const h = ConfigStore.getHero(hid);
    assert.ok(h.damageType === 'physical' || h.damageType === 'magic');
    for (const s of [h.garrisonStats, h.commanderStats]) {
      assert.ok(s.maxHp > 0 && s.maxMp > 0 && s.range > 0);
      assert.ok(s.armor >= 0 && s.magicResist >= 0);
      assert.ok(s.critRate >= 0 && s.critDamage >= 1);
    }
    assert.ok(h.growthPerLevel.maxHp > 0 && h.growthPerLevel.attack > 0);
  }
  for (const ecfg of Object.values(ConfigStore.enemies)) {
    assert.ok(ecfg.damageType === 'physical' || ecfg.damageType === 'magic');
    assert.ok(ecfg.magicResist >= 0 && ecfg.xpReward > 0);
  }

  const physHit = calculateDamageDetailed(
    100,
    {
      damageType: 'physical',
      armor: 0.5,
      armorShred: 0,
      magicResist: 0.1,
      darkMarked: false,
      commanderMarked: false,
      critRate: 0,
      critDamage: 2.0,
    },
    bal,
    () => 0.99,
  );
  assert.equal(physHit.damage, 50);
  assert.equal(physHit.isCrit, false);

  const magicCrit = calculateDamageDetailed(
    100,
    {
      damageType: 'magic',
      armor: 0.8,
      armorShred: 0,
      magicResist: 0.25,
      darkMarked: false,
      commanderMarked: false,
      critRate: 1.0,
      critDamage: 2.0,
    },
    bal,
    () => 0.01,
  );
  assert.equal(magicCrit.damage, 150);
  assert.equal(magicCrit.isCrit, true);

  assert.ok(xpRequiredForLevel(1, bal.heroProgression) === bal.heroProgression.baseXpToNext);
  assert.equal(xpRequiredForLevel(bal.heroProgression.maxLevel, bal.heroProgression), 0);

  const state = new GameState(ConfigStore.levels[0], ConfigStore.mapData, 'deepseek');
  const cmdCfg = ConfigStore.getHero('deepseek');
  const mpCost = cmdCfg.commanderStats.skillMpCost;
  state.gold = 500;
  state.buildTower('T2', 'barracks', 'gemini');
  const barracks = state.getTowerAtSlot('T2');

  state.commander.mp = Math.max(0, mpCost - 1);
  assert.equal(state.castCommanderSkill(state.commander.x, state.commander.y), false);
  state.commander.mp = cmdCfg.commanderStats.maxMp;
  assert.equal(state.castCommanderSkill(state.commander.x, state.commander.y), true);
  assert.equal(state.commander.mp, cmdCfg.commanderStats.maxMp - mpCost);

  // Kill an enemy next to both Commander and Barracks -> both gain XP and level up
  for (let i = 0; i < 120; i++) state.update(0.05);
  assert.ok(state.enemies.length > 0);
  const foe = state.enemies[0];
  foe.x = barracks.x + 20;
  foe.y = barracks.y;
  foe.xpReward = bal.heroProgression.baseXpToNext + 20;
  state.commander.x = foe.x + 20;
  state.commander.y = foe.y;
  const initMaxHp = state.commander.maxHp;
  const initRange = state.commander.range;
  const initTowerAtk = barracks.heroAttack;
  state.applyDamageToEnemy(foe, 99999, true);
  assert.equal(foe.dead, true);
  assert.ok(state.commander.level >= 2);
  assert.ok(state.commander.maxHp > initMaxHp);
  assert.ok(state.commander.range > initRange);
  assert.ok(barracks.heroLevel >= 2);
  assert.ok(barracks.heroAttack > initTowerAtk);

  // Commander lethal hit triggers respawn timer and revives at full HP/MP
  state.commander.hp = 1;
  state.commander.armor = 0;
  state.commander.magicResist = 0;
  state.commander.x = 500;
  state.commander.y = 500;
  state.enemies = [];
  for (let i = 0; i < 120 && state.enemies.length === 0; i++) state.update(0.05);
  const attacker = state.enemies[0];
  attacker.x = state.commander.x + 5;
  attacker.y = state.commander.y;
  attacker.attackTimer = 0;
  state.update(0.05);
  assert.ok(state.commander.respawnTimer > 0);
  const totalWait = Math.ceil(bal.heroProgression.commanderRespawnSeconds / 0.1) + 5;
  for (let i = 0; i < totalWait; i++) state.update(0.1);
  assert.equal(state.commander.respawnTimer, 0);
  assert.equal(state.commander.hp, state.commander.maxHp);
  assert.equal(state.commander.mp, state.commander.maxMp);
}

const resRoot = path.join(projectRoot, 'assets/resources');
const expectedPaths = [
  'configs/balance.json', 'configs/heroes.json', 'configs/enemies.json',
  'configs/facilities.json', 'configs/levels.json',
  'maps/twin-fork-bridges/map.png', 'maps/twin-fork-bridges/map.json',
  'heroes/animations.json', 'enemies/animations.json',
];
for (const hid of ConfigStore.heroIds) {
  const cfg = ConfigStore.getHero(hid);
  expectedPaths.push(`${cfg.weaponPath}.png`, `${cfg.sprites.idle}.png`, `${cfg.sprites.attack}.png`, `${cfg.sprites.cast}.png`);
  for (const part of ['head', 'torso', 'thigh', 'shin', 'boot', 'weapon', 'skirt', 'hair-tip', 'cloth-tab']) {
    const fileName = hid === 'deepseek' && part === 'weapon' ? 'crossbow' : part;
    expectedPaths.push(`heroes/${hid}/rig/${fileName}.png`);
  }
}
for (const ecfg of Object.values(ConfigStore.enemies)) {
  expectedPaths.push(`${ecfg.sprites.idle}.png`, `${ecfg.sprites.move}.png`, `${ecfg.sprites.attack}.png`, `${ecfg.sprites.hit}.png`, `${ecfg.sprites.down}.png`);
}
for (const rel of expectedPaths) {
  assert.ok(fs.existsSync(path.join(resRoot, rel)), `Missing asset: ${rel}`);
}

fs.rmSync(outDir, { recursive: true, force: true });
console.log(`ALL VERIFICATION CHECKS PASSED! (${expectedPaths.length} resources verified)`);
