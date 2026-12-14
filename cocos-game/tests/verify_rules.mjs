import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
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

// Exercise the production frame driver without launching Creator.
{
  const ts = require(path.resolve(tscPath, '../..'));
  const source = fs.readFileSync(path.join(projectRoot, 'assets/scripts/view/SpriteAnimPlayer.ts'), 'utf8');
  const exports = {};
  class Vec3 {
    constructor(x, y, z) { Object.assign(this, { x, y, z }); }
  }
  runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, { exports, require: name => {
    assert.equal(name, 'cc');
    return { Vec3 };
  } });
  const enemies = readJson('enemies/animations.json').enemies;
  assert.ok(enemies.length);
  for (const { id, clips } of enemies) {
    const frames = new Map();
    for (const clip of Object.values(clips)) {
      for (const { sprite } of clip.frames) {
        assert.ok(fs.existsSync(path.join(projectRoot, 'assets/resources', sprite)), sprite);
        frames.set(sprite.replace(/\.png$/, ''), sprite);
      }
    }
    const node = {
      setScale(v) { this.scale = v; },
      setPosition(v) { this.position = v; },
    };
    const sprite = {};
    const driver = new exports.SpriteAnimDriver(node, sprite, clips, frames, true, 1, 0);
    const play = (action, dt, x = 0) => driver.play(action, true, dt, { x, y: 0 });
    const contact = clips.attack.frames.find(f => ['impact', 'cast'].includes(f.event));
    play('attack', 0.016);
    assert.equal(sprite.spriteFrame, contact.sprite, id);
    play('attack', contact.ms / 1000 + 0.001);
    assert.equal(sprite.spriteFrame, clips.attack.frames.at(-1).sprite, id);
    play('move', 0.016, -23);
    assert.ok(node.scale.x < 0, id);
    const frozen = JSON.stringify([node, sprite]);
    play('move', 0, -23);
    assert.equal(JSON.stringify([node, sprite]), frozen, id);
    play('move', 0.016, -46);
    assert.equal(sprite.spriteFrame, clips.move.frames[Math.floor(clips.move.frames.length / 2)].sprite, id);
    play('move', 0.016, -46);
    assert.equal(sprite.spriteFrame, clips.idle.frames[0].sprite, id);
  }
  console.log('Animation checks passed for', enemies.length, 'enemy types');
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

// Validate progression with deterministic waves. Forced clears test scheduling, not balance.
{
  const {scenario,battlefield,profile,unlocked,Campaign}=require(path.join(outDir,'core/Campaign.js'));
  const {branches,cards,research,rank,wars}=require(path.join(outDir,'core/Campaign.js'));
  assert.equal(wars.length,36);
  assert.deepEqual(cards.map(pool=>pool.length/2),[39,40,29]);
  assert.deepEqual(branches.map(x=>x.length),[11,11,13]);
  const science=profile();science.scrolls=90000;
  assert.equal(research(science,0,0),false);
  for(let s=1;s<=15;s++)science.stars[scenario(s,0).id]=3;
  assert.equal(research(science,0,4),false);
  for(const [index,branch] of branches.entries()){
    for(const [i,[,max,,gate]] of branch.entries()){
      for(let n=0;n<max;n++)assert.equal(research(science,index,i),gate<=15);
      assert.equal(rank(science,index,i),gate<=15?max:0);
      assert.equal(research(science,index,i),false);
    }
  }
  const layouts=new Set();
  for(let i=1;i<=15;i++){
    const m=battlefield(ConfigStore.mapData,i);
    layouts.add(JSON.stringify(m.enemyRoutes));
    assert.equal(m.towerSlots.length,[6,7,7,8,8,9,9,10,10,10,11,11,12,12,14][i-1]);
    for(const route of Object.values(m.enemyRoutes).filter(Boolean)){
      assert.deepEqual(route.at(-1),[m.base.x,m.base.y]);
      for(const [x,y] of route)assert.ok(x>=0&&x<=1052&&y>=0&&y<=1494);
    }
  }
  assert.equal(layouts.size,15);
  const p=profile();
  assert.ok(unlocked(p,1,0)&&!unlocked(p,1,1)&&!unlocked(p,15,3));
  for(let s=1;s<=15;s++)for(let d=0;d<3;d++){
    const level=scenario(s,d);
    assert.ok(unlocked(p,s,d));
    const a=new Campaign(level,311);
    for(let w=1;w<=a.total;w++){
      a.next=w;a.prepare();
      const wave=a.wave();
      assert.ok(wave.length>0);
      assert.equal(wave.some(x=>x.boss),w===a.total&&s===15);
    }
    a.completed=a.total;a.settle(p,level,20,true,true);
    assert.equal(p.stars[level.id],3);
  }
  assert.equal(p.scrolls,3380);
  assert.ok(unlocked(p,15,3));
  const level=scenario(15,3),map=battlefield(ConfigStore.mapData,15);
  const make=(resume)=>new GameState(level,map,'deepseek',{seed:111,profile:p,resume});
  let game=make();
  let bosses=0;
  for(let w=1;w<=100;w++){
    const r=game.run;
    assert.equal(r.next,w);
    if(r.mode==='draft')game.choose(-1);
    if(r.mode==='supply')game.supply(1);
    assert.equal(r.mode,'ready');
    game.startEarly();
    for(let i=0;i<900&&r.completed<w;i++){
      game.update(.1);
      for(const e of game.enemies)if(!e.dead){
        if(e.isBoss)bosses++;
        game.applyDamageToEnemy(e,99999999,true,false);
      }
      game.vfxQueue.length=0;
    }
    assert.equal(r.completed,w);
    if(w===23){
      assert.equal(r.earned,140);
      const restored=make(p.checkpoint);
      assert.deepEqual(restored.run,game.run);
      game=restored;
    }
    assert.ok(r.active.length<=5&&r.active.filter(x=>x>=24).length<=1);
  }
  assert.equal(bosses,10);assert.equal(p.best,100);
  assert.equal(game.run.earned,500);
  const before=p.scrolls;game.withdraw();game.withdraw();
  assert.equal(p.scrolls,before);assert.equal(p.checkpoint,undefined);
  if(process.argv.includes('--forest')){
    for(const d of [0,1,2,3]){
      const stats=[];
      for(const stage of d===3?[15]:[1,3,5,8,10,12,15]){
        const world=new GameState(scenario(stage,d),battlefield(ConfigStore.mapData,stage),'deepseek',{seed:3});
        const a=world.run;
        for(let frame=0;frame<15000&&world.phase==='playing'&&a.completed<20;frame++){
          if(a.mode==='draft')world.choose(a.choices[0]??-1);
          if(a.mode==='supply')world.supply(0);
          if(a.mode==='ready')world.startEarly();
          if(frame%10===0){
            for(const i of [6,7,8,4,5,2,3,9,10,1,11,12,13,14]){
              if(!world.mapData.towerSlots.some(t=>t.id==='T'+i))continue;
              const id='T'+i;
              if(!world.getTowerAtSlot(id)){
                world.buildTower(id,i%2?'matrix':'prism');
              }else world.upgradeTower(id);
            }
            const e=world.enemies.find(e=>!e.dead&&e.routeProgress>.7);
            if(e)world.castCommanderSkill(e.x,e.y);
          }
          world.update(.1);world.vfxQueue.length=0;
        }
        stats.push([stage,world.phase,a.completed,world.baseHp].join('/'));
      }
      console.log(d,stats.join(' '));
    }
  }
  // March through all turns with combat disabled. A passing group must stay on its own road.
  let deviation=0;
  for(let stage=1;stage<=15;stage++){
    const levelMap=battlefield(ConfigStore.mapData,stage);
    for(const lane of Object.keys(levelMap.enemyRoutes)){
      const path=levelMap.enemyRoutes[lane];
      if(!path)continue;
      const sim=new GameState(scenario(stage,0),levelMap,'deepseek',{seed:7});
      sim.commander.respawnTimer=9999;
      for(let n=0;n<5;n++)sim.spawnEnemy('goblin-grunt',lane);
      for(let k=0;k<1400&&sim.enemies.some(e=>!e.dead);k++){
        sim.updateEnemies(.1);
        for(const e of sim.enemies){
          if(e.dead)continue;
          const [x,y]=path[e.waypointIndex-1],[a,b]=path[e.waypointIndex];
          const u=Math.min(1,Math.max(0,((e.x-x)*(a-x)+(e.y-y)*(b-y))/Math.max(1,(a-x)**2+(b-y)**2)));
          deviation=Math.max(deviation,Math.hypot(e.x-x-u*(a-x),e.y-y-u*(b-y)));
        }
      }
      assert.equal(sim.enemies.some(e=>!e.dead),false,'Stuck on stage '+stage+' '+lane);
    }
  }
  assert.ok(deviation<=36,'Outside road: '+deviation);
  console.log('All campaign paths passed, maximum offset',deviation);
  // Test the live coordinates, not a renderer-only formation.
  const rangeTest=new GameState(scenario(15,0),map,'deepseek',{seed:22});
  rangeTest.choose(-1);
  for(let i=0;i<3;i++)rangeTest.spawnEnemy('goblin-grunt','center');
  const group=rangeTest.enemies;
  assert.ok(Math.max(...group.map(e=>e.x))-Math.min(...group.map(e=>e.x))>45);
  for(let i=0;i<10;i++)rangeTest.updateEnemies(.05);
  assert.ok(Math.max(...group.map(e=>e.x))-Math.min(...group.map(e=>e.x))>40);
  for(const type of ['prism','matrix']){
    const sim=new GameState(scenario(15,0),map,'deepseek',{seed:31});
    sim.choose(-1);sim.gold=5000;
    assert.ok(sim.buildTower('T2',type));
    const tower=sim.towers[0];
    tower.attackTimer=0;
    sim.spawnEnemy('goblin-grunt','left');
    const target=sim.enemies[0];
    target.x=tower.x+145;target.y=tower.y;
    const hp=target.hp;
    sim.updateTowers(.01);
    assert.ok(sim.flights.length);
    sim.advanceFlights(.05);
    assert.equal(target.hp,hp);
    sim.advanceFlights(1);
    assert.ok(target.hp<hp||target.poisonStacks>0||target.darkMarkTimer>0);
  }
  const techBattle=new GameState(scenario(15,0),map,'claude',{profile:science,seed:22});
  techBattle.choose(-1);techBattle.startEarly();techBattle.update(.05);
  const spot={x:techBattle.enemies[0].x,y:techBattle.enemies[0].y};
  const initialHp=techBattle.enemies[0].hp;
  assert.equal(techBattle.castTech(1,spot),true);
  assert.equal(techBattle.enemies[0].hp,initialHp);
  assert.ok(techBattle.flights.length>0);
  assert.equal(techBattle.castTech(1,spot),false);
  assert.equal(techBattle.castTech(2,{x:520,y:710}),true);
  assert.ok(techBattle.allies.length>=13);
  assert.equal(techBattle.castTech(0,spot),true);
  const first=scenario(1,0);
  const live=new GameState(first,battlefield(ConfigStore.mapData,1),'deepseek',{seed:1});
  live.choose(-1);
  assert.ok(live.buildTower('T2','barracks','claude'));
  assert.equal(live.allies.length,3);
  for(let stage=1;stage<=15;stage++){
    const map=battlefield(ConfigStore.mapData,stage);
    const sim=new GameState(scenario(stage,0),map,'deepseek',{seed:1});
    sim.choose(-1);sim.gold=999999;
    for(const pad of map.towerSlots){
      assert.ok(sim.buildTower(pad.id,'barracks','claude'));
      const camp=sim.towers[0],post=camp.rally;
      assert.ok(Math.hypot(post.x-pad.x,post.y-pad.y)>=48,'No road '+stage+' '+pad.id);
      assert.ok(sim.setRally(pad.id,post.x,post.y),'Invalid road '+stage+' '+pad.id);
      assert.equal(new Set(sim.allies.map(a=>a.job)).size,3);
      assert.ok(sim.allies.every(a=>Math.hypot(a.post.x-pad.x,a.post.y-pad.y)<=sim.towerStats(camp).deployment));
      sim.sellTower(pad.id);assert.equal(sim.allies.length,0);
    }
  }
  const origin=live.towers[0].x;
  assert.ok(live.setRally('T2',origin+80,live.towers[0].y));
  assert.ok(!live.setRally('T2',888,920));
  live.update(.1);assert.equal(live.towers[0].animState,'move');
  for(let i=0;i<25;i++) live.update(.05);
  assert.equal(live.towers[0].guard.x,origin+80);
  assert.ok(live.allies.every(a=>Math.hypot(a.x-a.post.x,a.y-a.post.y)<=3));
  assert.ok(live.allies.every(a=>Math.hypot(a.x-origin-80,a.y-live.towers[0].guard.y)<44));
  assert.equal(live.towers[0].x,origin);
  for(let t=0;t<6000&&live.phase==='playing';t++){
    if(live.run.mode==='draft')live.choose(-1);
    if(live.run.mode==='ready')live.startEarly();
    for(const i of [4,6,1,5,3]){
      if(!live.getTowerAtSlot('T'+i))live.buildTower('T'+i,'matrix');
      else live.upgradeTower('T'+i);
    }
    live.update(.05);live.vfxQueue.length=0;
  }
  assert.equal(live.phase,'victory');
  assert.ok(live.towers.every(t=>t.level<=3));
  console.log('Forest progression, 100 endless waves, resume, settlement, rally and first battle passed');
}
if (process.argv.includes('--balance')) {
  const plans = { empty: '', opening: 'bb', barracks: 'bbbbbbbb', prism: 'pppppppp', matrix: 'mmmmmmmm', mixed: 'bmbppbmb', active: 'bmbsppbm' };
  for (const level of ConfigStore.levels) {
    const results = {};
    for (const [name, plan] of Object.entries(plans)) {
      const hp = [];
      const sweep = process.argv.includes('--sweep') && name === 'active' && level.id === 'furnace-pass';
      for (let seed = 0; seed < (sweep ? 75 : 5); seed++) {
        const hero = sweep ? ['deepseek','claude','chatgpt','gemini','doubao'][Math.floor(seed / 15)] : 'deepseek';
        let n = 73 + seed;
        const state = new GameState(level, ConfigStore.mapData, hero, {
          rng: () => ((n = Math.imul(n, 1664525) + 1013904223 >>> 0) / 4294967296),
          forcedElement: ConfigStore.elementTypes[seed % 5],
          forcedSuperweapon: ConfigStore.superweaponTypes[seed % 3],
        });
        const slots = [6,7,8,1,4,5,2,3].map(i => 'T' + i);
        let built = 0;
        for (let t = 0; t < 6000 && state.phase === 'playing'; t++) {
          if (t % 10 === 0) {
            while (built < plan.length && state.buildTower(slots[built],
              ({b:'barracks',m:'matrix',p:'prism',s:'superweapon'})[plan[built]], hero === 'claude' ? 'deepseek' : 'claude')) built++;
            if (built === 8) for (const slot of slots) state.upgradeTower(slot);
            if (name === 'active') {
              if (state.enemies.filter(e => !e.dead).length >= 8) state.castSuperweapon();
              const target = state.enemies.find(e => !e.dead && e.routeProgress > .72);
              if (target) state.castCommanderSkill(target.x, target.y);
            }
          }
          state.update(.05);
          state.vfxQueue.length = 0;
        }
        assert.notEqual(state.phase, 'playing');
        hp.push(state.baseHp);
      }
      if (name === 'empty') assert.ok(hp.every(h => h === 0));
      if (name === 'mixed') assert.ok(hp.some(h => h > 0));
      results[name] = hp.join('/');
    }
    console.log(level.id, JSON.stringify(results));
  }
}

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
  const beforeGold = state.gold;
  const beforeCount = state.enemies.length;
  assert.equal(state.castSuperweapon(), true);
  assert.equal(state.allies.length, 3);
  assert.equal(state.gold, beforeGold + 3 * gruntCfg.rewardGold);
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

{
  const state = new GameState(ConfigStore.levels[0], ConfigStore.mapData, 'deepseek');
  state.gold = 1000;
  state.update(.05);
  assert.equal(state.waveWarnings[0].count, state.level.waves[0].groups[0].count);
  state.buildTower('T1', 'prism');
  state.buildTower('T4', 'prism');
  state.upgradeTower('T4');
  assert.ok(Math.abs(state.getTowerAtSlot('T1').prismMultiplier - 1.91) < 1e-6);
  state.buildTower('T2', 'superweapon');
  assert.equal(state.canBuildTower('T3', 'superweapon').ok, false);
  state.spawnEnemy('goblin-shaman', 'left');
  state.spawnEnemy('shield-goblin', 'left');
  state.spawnEnemy('swift-spider', 'left');
  const [shaman, shield, spider] = state.enemies;
  spider.routeProgress = .9;
  const pick = mode => state.pickEnemyInRange(shaman.x, shaman.y, 200, true, mode);
  assert.equal(pick('front'), spider);
  assert.equal(pick('support'), shaman);
  assert.equal(pick('heavy'), shield);
  spider.commanderMarkTimer = 1;
  assert.equal(pick('heavy'), spider);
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

  // An available basic attack must wait for the current skill to finish.
  {
    const duel = new GameState(ConfigStore.levels[0], ConfigStore.mapData, 'deepseek');
    for (let i = 0; i < 120 && !duel.enemies.length; i++) duel.update(0.05);
    const hero = duel.commander;
    hero.mp = hero.maxMp;
    assert.ok(duel.castCommanderSkill(hero.x, hero.y));
    const foe = duel.enemies[0];
    foe.x = hero.x + 5;
    foe.y = hero.y;
    foe.attackTimer = 2;
    hero.attackTimer = 0;
    for (let i = 0; i < 5; i++) {
      duel.update(0.1);
      assert.equal(hero.animState, 'cast');
    }
    duel.update(0.1);
    assert.equal(hero.animState, 'attack');
  }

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
