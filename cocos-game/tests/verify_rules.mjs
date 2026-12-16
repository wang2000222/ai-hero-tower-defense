import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = fs.mkdtempSync(path.join(projectRoot,'temp-test-build-'));
const tscPath =
  'C:/ProgramData/cocos/editors/Creator/3.8.8/resources/app.asar.unpacked/node_modules/typescript/bin/tsc';

process.on('exit',()=>fs.rmSync(outDir,{recursive:true,force:true}));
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
    path.join(projectRoot, 'assets/scripts/view/SceneData.ts'),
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
      for (const { sprite,cell } of clip.frames) {
        assert.ok(fs.existsSync(path.join(projectRoot, 'assets/resources', sprite)), sprite);
        const suffix=cell===undefined?'':'#'+cell;
        frames.set(sprite.replace(/\.png$/, '')+suffix, sprite+suffix);
      }
    }
    const node = {
      setScale(v) { this.scale = v; },
      setPosition(v) { this.position = v; },
    };
    const sprite = {};
    const driver = new exports.SpriteAnimDriver(node, sprite, clips, frames, true, 1, 0);
    const play = (action, dt, x = 0) => driver.play(action, true, dt, { x, y: 0 });
    const frameKey = f => f.sprite + (f.cell === undefined ? '' : '#' + f.cell);
    const contactIdx = clips.attack.frames.findIndex(f => ['impact', 'cast'].includes(f.event));
    const contact = clips.attack.frames[contactIdx];
    play('attack', 0.016);
    assert.equal(sprite.spriteFrame, frameKey(contact), id);
    play('attack', contact.ms / 1000 + 0.001);
    assert.equal(sprite.spriteFrame, frameKey(clips.attack.frames[Math.min(clips.attack.frames.length - 1, contactIdx + 1)]), id);
    const quarter=(clips.move.stride??92)/4;
    play('move', 0.016, -quarter);
    assert.ok(node.scale.x < 0, id);
    const frozen = JSON.stringify([node, sprite]);
    play('move', 0, -quarter);
    assert.equal(JSON.stringify([node, sprite]), frozen, id);
    play('move', 0.016, -2*quarter);
    const half=clips.move.frames[Math.floor(clips.move.frames.length / 2)];
    assert.equal(sprite.spriteFrame, half.sprite+(half.cell===undefined?'':'#'+half.cell), id);
    if(clips.move.stride){
      const count=clips.move.frames.length;
      const sequence=new Set();
      const pathToAtlas=path.join(projectRoot,'assets/resources',half.sprite);
      const data=fs.readFileSync(pathToAtlas);
      assert.equal(data.readUInt32BE(16),640);
      assert.equal(data.readUInt32BE(20),count/4*192);
      for(let i=0;i<count;i++){
        play('move',.016,-quarter*(2+(i+.125)*4/count));
        sequence.add(sprite.spriteFrame);
        assert.equal(node.angle,0);
        assert.equal(node.position.y,0);
        assert.equal(node.scale.y,2);
      }
      assert.equal(sequence.size,count,id);
      assert.ok(count>=12);
      play('move',.016,-6*quarter);
      assert.equal(sprite.spriteFrame,half.sprite+'#'+half.cell);
    }
    play('move',.016,clips.move.stride?-6*quarter:-2*quarter);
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
  assert.throws(()=>GameState.readCheckpoint('{'));
  assert.throws(()=>GameState.readCheckpoint('{"version":2}'));
  const legacy=JSON.parse(p.checkpoint);
  delete legacy.version;
  delete legacy.run.upgrades;delete legacy.run.purchases;delete legacy.run.bonuses;
  assert.deepEqual(make(JSON.stringify(legacy)).run.upgrades,[0,0,0]);
  assert.throws(()=>GameState.readCheckpoint(JSON.stringify({...legacy,run:{...legacy.run,upgrades:[-1,0,0]}})));
  assert.equal(make(JSON.stringify(legacy)).run.next,1);
  const replay=(fps,speed)=>{
    const g=new GameState(scenario(1,0),battlefield(ConfigStore.mapData,1),'deepseek',
      {seed:8,forcedElement:ConfigStore.elementTypes[0],forcedSuperweapon:ConfigStore.superweaponTypes[0]});
    g.settings.speedMultiplier=speed;
    g.choose(-1);g.buildTower('T2','matrix');g.startEarly();
    for(let i=0;i<24*fps/speed;i++)g.update(1/fps);
    assert.ok(Math.abs(Object.values(g.outputBySource).reduce((a,b)=>a+b,0)-g.damage.normal-g.damage.bypass)<.01);
    return [g.elapsedTime,g.gold,g.baseHp,g.damage,g.run.kills,g.enemies.map(e=>[e.x,e.hp])];
  };
  const reference=replay(60,1);
  assert.ok(reference[3].normal+reference[3].bypass>0);
  for(const fps of [15,30,60,90])for(const speed of [1,2,3]){
    if(24*fps%speed===0)assert.deepEqual(replay(fps,speed),reference);
  }
  if(process.argv.includes('--strategies')){
    const runs=Number(process.env.RUNS||5);
    const stage=Number(process.env.STAGE||15), difficulty=Number(process.env.DIFFICULTY||3);
    for(const plan of (process.env.PLAN?[process.env.PLAN]:['matrix','prism','barracks','mixed'])){
      const rows=[];
      for(let seed=Number(process.env.FIRST_SEED||1);seed<Number(process.env.FIRST_SEED||1)+runs;seed++){
        const g=new GameState(scenario(stage,difficulty),battlefield(ConfigStore.mapData,stage),'deepseek',
          {seed,forcedElement:ConfigStore.elementTypes[seed%5],forcedSuperweapon:ConfigStore.superweaponTypes[seed%3]});
        const a=g.run,slots=g.mapData.towerSlots;
        for(let frame=0;frame<180000&&g.phase==='playing'&&a.completed<100;frame++){
          if(a.mode==='draft'){g.choose(a.choices[0]??-1);if(a.mode==='draft')g.choose(-1);}
          if(a.mode==='supply'){
            g.trainArmy();
            if(!process.env.NO_SHOP){
              const choices=plan==='barracks'||plan==='mixed'?[0,2,1]:[0,1];
              for(let n=0;n<3;n++){
                const i=choices.sort((x,y)=>a.upgrades[x]-a.upgrades[y])[0];
                if(g.gold<a.workshopCost(i)+150||!g.purchaseUpgrade(i))break;
              }
            }
            g.supply(g.baseHp<g.baseMaxHp?0:1);
          }
          if(a.mode==='ready'||frame%10===0){
            slots.forEach(({id},i)=>{
              const type=plan==='mixed'?['matrix','prism','barracks'][i%3]:plan;
              if(!g.getTowerAtSlot(id))g.buildTower(id,type);
              else g.upgradeTower(id);
              const camp=g.getTowerAtSlot(id);
              if(camp?.squad){
                for(const job of [1,3,5,3,4,3,0,0])g.recruit(camp,job,0);
              }
            });
            const target=g.enemies.find(e=>!e.dead&&e.routeProgress>.65);
            if(target)g.castCommanderSkill(target.x,target.y);
            if(a.mode==='ready')g.startEarly();
          }
          g.update(.1);g.vfxQueue.length=0;
          if(g.elapsedTime-g.readyAt>Number(process.env.WAVE_TIMEOUT||480)){
            console.log('Long wave',plan,seed,a.next,a.mode,g.spawnQueue.length,g.pending.length,g.enemies.filter(e=>!e.dead).slice(0,3).map(e=>[e.name,e.hp,e.x,e.y,e.lastHit,g.elapsedTime]));
            break;
          }
        }
        rows.push({seed,waves:a.completed,hp:g.baseHp,gold:g.gold,first:g.firstBreach?.wave,kills:a.kills,training:a.trained,upgrades:a.upgrades,towers:g.towers.length,result:a.completed===100?"limit":g.phase==="playing"?"timeout":g.phase});
      }
      console.log(plan,JSON.stringify(rows));
    }
  }
  const {dailyLevel,today,claim,groups,familyBonus}=require(path.join(outDir,'core/Campaign.js'));
  const {QualityController}=require(path.join(outDir,'core/BattlePerformance.js'));
  const day=today(),challenge=dailyLevel(day),player=profile();
  assert.equal(today(Date.UTC(2026,0,1,16))-today(Date.UTC(2026,0,1,15,59)),1);
  const daily=()=>new GameState(challenge,battlefield(ConfigStore.mapData,challenge.stage),'deepseek',{profile:player});
  const d1=daily(),d2=daily();
  assert.deepEqual([d1.activeElement,d1.activeSuperweapon,d1.run.choices,d1.run.wave()],
    [d2.activeElement,d2.activeSuperweapon,d2.run.choices,d2.run.wave()]);
  for(const g of [d1,d2]){
    g.run.completed=g.run.total;
    g.run.settle(player,challenge,10,true,true);
  }
  assert.equal(player.dailyCount,1);assert.equal(player.scrolls,30);assert.deepEqual(player.stars,{});
  assert.equal(claim(player,'combo'),false);
  player.combo=30;
  assert.equal(claim(player,'combo'),true);assert.equal(claim(player,'combo'),false);
  assert.equal(player.scrolls,45);
  const expired=dailyLevel(day-1),past=new Campaign(expired,1),oldPlayer=profile();
  past.completed=past.total;past.settle(oldPlayer,expired,20,true,true);
  assert.equal(oldPlayer.scrolls,0);
  const kit=make(p.checkpoint);
  kit.progress=structuredClone(p);
  for(const [tag,ids] of Object.entries(groups))for(const n of [4,3,2,1]){
    kit.run.used=ids.slice(0,n);kit.run.refreshSets();
    assert.equal(kit.run.bonuses[tag],familyBonus(tag,n));
  }
  kit.run.used=[2,16,17,18];kit.run.refreshSets();kit.source='光绫';
  kit.spawnEnemy('goblin-grunt','center',1,1);
  const dummy=kit.enemies[0];dummy.hp=dummy.maxHp=10000;dummy.armor=0;
  const boosted=kit.applyDamageToEnemy(dummy,100,true,false,{isCritOverride:false});
  kit.run.used=[];kit.run.refreshSets();
  const plain=kit.applyDamageToEnemy(dummy,100,true,false,{isCritOverride:false});
  assert.equal(boosted,Math.round(plain*1.28));
  for(let i=1;i<160;i++)kit.spawnEnemy('goblin-grunt','center',1,1);
  kit.enemies.forEach((e,i)=>{e.x=i%16*69-23;e.y=Math.floor(i/16)*101;e.routeProgress=i%7;e.hp=i%8+10;});
  for(const priority of ['auto','front','heavy','support'])for(let j=0;j<45;j++){
    const args=[j*27,j*17,60+j*6,j%2===0,priority];
    kit.grid.invalidate();const expected=kit.pickEnemyInRange(...args);
    kit.grid.rebuild(kit.enemies);
    assert.equal(kit.pickEnemyInRange(...args),expected);
  }
  if(process.argv.includes('--bench')){
    const scan=(grid)=>{
      const start=performance.now();let hash=0;
      kit.grid.invalidate();
      for(let tick=0;tick<3000;tick++){
        if(grid)kit.grid.rebuild(kit.enemies);
        for(let j=0;j<36;j++){
          const e=kit.pickEnemyInRange(j*71%1040,j*313%1150,145,true);
          hash+=e?.uid||0;
        }
      }
      return {ms:Math.round(performance.now()-start),hash};
    };
    scan(true);scan(false);
    const linear=scan(false),indexed=scan(true);
    assert.equal(linear.hash,indexed.hash);
    console.log('160 enemies / 108000 queries with rebuilds',linear,indexed);
  }
  const q=new QualityController();
  for(let i=0;i<30;i++)q.sample(1/25);
  assert.ok(!q.reduced);
  for(let i=0;i<60;i++)q.sample(1/25);
  assert.ok(q.reduced);
  for(let i=0;i<320;i++)q.sample(1/60);
  assert.ok(!q.reduced);q.sample(.02,'low');assert.ok(q.reduced);
  q.sample(.02,'high');assert.ok(!q.reduced);
  const shop=make(p.checkpoint);shop.progress=structuredClone(p);shop.gold=1200;
  assert.equal(shop.purchaseUpgrade(1),false);
  shop.run.mode='supply';
  for(const i of [0,1,2])assert.ok(shop.purchaseUpgrade(i));
  assert.equal(shop.gold,750);assert.equal(shop.purchaseUpgrade(0),false);
  const again=make(shop.progress.checkpoint);
  assert.deepEqual(again.run.upgrades,[1,1,1]);assert.equal(again.gold,750);
  assert.equal(again.purchaseUpgrade(0),false);
  console.log('Daily rewards, achievements, set damage, 180 targeting comparisons, quality and workshop passed');
  const savedGame=make(p.checkpoint);
  savedGame.run.mode='supply';savedGame.gold=150;
  savedGame.progress=structuredClone(p);
  assert.ok(savedGame.trainArmy());
  assert.equal(savedGame.gold,50);
  const trained=make(savedGame.progress.checkpoint);
  assert.equal(trained.run.trained,1);
  trained.gold=200;
  assert.equal(trained.trainArmy(),false);
  const fatigue=make(p.checkpoint);
  fatigue.run.mode='fight';fatigue.readyAt=0;
  fatigue.fatigueAt=90;fatigue.elapsedTime=90;assert.equal(fatigue.enemyRecovery,1);
  fatigue.elapsedTime=105;assert.equal(fatigue.enemyRecovery,.5);
  fatigue.elapsedTime=120;assert.equal(fatigue.enemyRecovery,0);
  fatigue.lastKillAt=120;assert.equal(fatigue.enemyRecovery,0);
  fatigue.schedule();assert.equal(fatigue.enemyRecovery,1);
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
  // Dynamic PrismNetworkManager verification:
  // 1) User exact example: N=4, D=100, boostRate=1.0 -> K=1: 400, K=2: 200 each, K=4: 100 each, K=0: idle
  const { PrismNetworkManager } = require(path.join(outDir, 'core/PrismNetworkManager.js'));
  const makePrism = (id, x, y) => ({
    slotId: id, x, y, facility: 'prism', level: 1, totalSpent: 100,
    attackTimer: 0, chargeTimer: 0, isPrismMain: false, linkedFeeders: [],
    prismMultiplier: 1, fireFlashTimer: 0, animState: 'idle', animTimer: 0, facingRight: true,
  });
  const makeDummyEnemy = (uid, x, y) => ({ uid, x, y, dead: false, armor: 0 });
  const mgr = new PrismNetworkManager();
  const prisms4 = [
    makePrism('P1', 100, 100),
    makePrism('P2', 200, 100),
    makePrism('P3', 600, 100),
    makePrism('P4', 700, 100),
  ];
  const globalCfg = { networkMode: 'global', linkRange: 250, baseDamage: 100, attackInterval: 1.0, boostRate: 1.0 };

  // K = 0: all idle
  let fired = [];
  mgr.step(prisms4, globalCfg, 0.1, () => 100, () => null, ({ shot }) => fired.push(shot));
  assert.equal(fired.length, 0);
  assert.ok(prisms4.every((t) => t.prismRole === 'idle'));

  // K = 1: single active tower gets full 400 (4.0x) and all 3 idle towers support it
  const e1 = makeDummyEnemy(1, 105, 100);
  fired = [];
  mgr.step(prisms4, globalCfg, 0.1, () => 100, (t) => (t.slotId === 'P1' ? e1 : null), ({ shot }) => fired.push(shot));
  assert.equal(fired.length, 1);
  assert.equal(Math.round(fired[0].distributedDamage), 400);
  assert.equal(fired[0].damageMultiplier, 4);
  assert.equal(fired[0].supportTowers.length, 3);
  assert.equal(prisms4[0].prismRole, 'active');
  assert.equal(prisms4[1].prismRole, 'support');

  // K = 2: 2 active towers fire synchronously on the same tick for 200 each (2.0x each), nearest supports bind
  const e2 = makeDummyEnemy(2, 605, 100);
  fired = [];
  mgr.step(prisms4, globalCfg, 1.05, () => 100, (t) => (t.slotId === 'P1' ? e1 : t.slotId === 'P3' ? e2 : null), ({ shot }) => fired.push(shot));
  assert.equal(fired.length, 2);
  assert.equal(Math.round(fired[0].distributedDamage), 200);
  assert.equal(Math.round(fired[1].distributedDamage), 200);
  assert.equal(fired[0].damageMultiplier, 2);
  assert.equal(fired[1].damageMultiplier, 2);
  // P2 (x=200) is nearest to P1 (x=100); P4 (x=700) is nearest to P3 (x=600)
  assert.deepEqual(prisms4[0].linkedFeeders, ['P2']);
  assert.deepEqual(prisms4[2].linkedFeeders, ['P4']);

  // K = 4: all 4 active towers fire synchronously for 100 each (1.0x each), 0 support links
  fired = [];
  mgr.step(prisms4, globalCfg, 1.05, () => 100, () => e1, ({ shot }) => fired.push(shot));
  assert.equal(fired.length, 4);
  for (const s of fired) {
    assert.equal(Math.round(s.distributedDamage), 100);
    assert.equal(s.damageMultiplier, 1);
    assert.equal(s.supportTowers.length, 0);
  }

  // Weighted boostRate = 0.65: K=1 -> 100*(1 + 3*0.65) = 295; K=4 -> 100
  const weightedCfg = { ...globalCfg, boostRate: 0.65 };
  fired = [];
  mgr.step(prisms4, weightedCfg, 1.05, () => 100, (t) => (t.slotId === 'P1' ? e1 : null), ({ shot }) => fired.push(shot));
  assert.equal(Math.round(fired[0].distributedDamage), 295);

  // Mode B (proximity BFS): P1+P2 (dist=100 <= 250) and P3+P4 (dist=100 <= 250) form 2 separate networks (gap=400 > 250)
  const proxMgr = new PrismNetworkManager();
  const proxCfg = { ...globalCfg, networkMode: 'proximity', linkRange: 250 };
  prisms4.forEach((p) => { p.attackTimer = 0; });
  fired = [];
  const snaps = proxMgr.step(prisms4, proxCfg, 0.1, () => 100, (t) => (t.slotId === 'P1' ? e1 : null), ({ shot }) => fired.push(shot));
  assert.equal(snaps.length, 2, 'BFS proximity mode splits disconnected clusters into 2 networks');
  assert.equal(fired.length, 1);
  assert.equal(Math.round(fired[0].distributedDamage), 200, 'Cluster 1 (N=2, K=1) deals 200 without pulling from disconnected Cluster 2');

  // GameState live integration: dynamic role switching without fixed main tower
  const state = new GameState(ConfigStore.levels[0], ConfigStore.mapData, 'deepseek');
  state.gold = 2000;
  state.setPrismNetworkMode('global');
  state.setPrismBoostRate(1.0);
  assert.equal(state.buildTower('T1', 'prism'), true);
  assert.equal(state.buildTower('T4', 'prism'), true);
  assert.equal(state.buildTower('T5', 'prism'), true);
  assert.equal(state.buildTower('T8', 'prism'), true);
  state.towers.forEach((t) => { t.attackTimer = 0; });
  state.spawnEnemy('goblin-grunt', 'left', 1, 1);
  const foe = state.enemies[0];
  foe.hp = 5000; foe.maxHp = 5000; foe.armor = 0;
  const t1 = state.getTowerAtSlot('T1');
  foe.x = t1.x + 20; foe.y = t1.y; // strictly inside T1 range; move other 3 far away
  state.getTowerAtSlot('T4').x = 950; state.getTowerAtSlot('T4').y = 1400;
  state.getTowerAtSlot('T5').x = 960; state.getTowerAtSlot('T5').y = 1400;
  state.getTowerAtSlot('T8').x = 970; state.getTowerAtSlot('T8').y = 1400;
  state.updateTowers(0.05);
  assert.equal(t1.prismRole, 'active');
  assert.equal(t1.prismMultiplier, 4);
  assert.equal(t1.linkedFeeders.length, 3);
  state.advanceFlights(1.0);
  const laserEv = state.vfxQueue.find((v) => v.type === 'laser');
  assert.ok(laserEv && laserEv.power === 4 && laserEv.feeders.length === 3, 'Live laser carries 4.0x power and 3 support feeders');
  assert.equal(5000 - foe.hp, state.balance.prism.baseDamage * 4, 'Live damage equals 4 * baseDamage when K=1, N=4');
  console.log('Dynamic PrismNetworkManager (N=4 K=0/1/2/4, boostRate, global/BFS modes) passed');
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
  tunedBundle.balance.prism.boostRate = 1.25;
  tunedBundle.balance.economy.sellRefundRatio = 0.5;
  tunedBundle.facilities.facilities.prism.buildCost = 50;
  tunedBundle.heroes.heroes.deepseek.commanderSkillParams.damage = 999;
  ConfigStore.apply(tunedBundle);

  const state = new GameState(ConfigStore.levels[0], ConfigStore.mapData, 'deepseek');
  state.gold = 500;
  assert.equal(state.buildTower('T4', 'prism'), true);
  assert.equal(state.gold, 450);
  assert.equal(state.buildTower('T1', 'prism'), true);
  // 动态主体：无敌人时双方均为待机 (multiplier = 1)，有敌仅进入 T4 射程时 T4 动态成为唯一主体获得 1 + 1.25 = 2.25x
  assert.equal(state.getTowerAtSlot('T4').prismRole, 'idle');
  const t4 = state.getTowerAtSlot('T4');
  const t1 = state.getTowerAtSlot('T1');
  const dx41 = t4.x - t1.x;
  const dy41 = t4.y - t1.y;
  const len41 = Math.hypot(dx41, dy41) || 1;
  state.spawnEnemy('goblin-grunt', 'left');
  const probe = state.enemies[state.enemies.length - 1];
  probe.x = t4.x + (dx41 / len41) * 180;
  probe.y = t4.y + (dy41 / len41) * 180;
  state.refreshPrismLinks();
  assert.equal(t4.prismRole, 'active');
  assert.equal(t1.prismRole, 'support');
  assert.equal(t4.prismMultiplier, 2.25);
  state.enemies = [];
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
  // 混合等级联动：T1(Lv1, 1.0x) + T4(Lv2, 1.35x)，仅 T1 射程内有怪时 T1 独享 T4 充能 (1 + 1.35 * boostRate = 2.35)
  const t1m = state.getTowerAtSlot('T1');
  const t4m = state.getTowerAtSlot('T4');
  const dx14 = t1m.x - t4m.x;
  const dy14 = t1m.y - t4m.y;
  const len14 = Math.hypot(dx14, dy14) || 1;
  state.spawnEnemy('goblin-grunt', 'left');
  const lvProbe = state.enemies[state.enemies.length - 1];
  lvProbe.x = t1m.x + (dx14 / len14) * 180;
  lvProbe.y = t1m.y + (dy14 / len14) * 180;
  state.refreshPrismLinks();
  assert.equal(t1m.prismRole, 'active');
  assert.equal(t4m.prismRole, 'support');
  assert.ok(Math.abs(t1m.prismMultiplier - 2.35) < 1e-6);
  state.enemies = [];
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
const {scenes}=require(path.join(outDir,'view/SceneData.js'));
const {battlefield:sceneMap}=require(path.join(outDir,'core/Campaign.js'));
const {distToSegment:roadDist}=require(path.join(outDir,'core/MathUtils.js'));
const landscapeIds=new Set();
let prevSources=0;
for(let i=1;i<=15;i++){
  const map=sceneMap(ConfigStore.mapData,i),scene=scenes[i];
  assert.ok(!map.id.startsWith('keep-'),'Disallowed keep layout on stage '+i);
  const meta=JSON.parse(fs.readFileSync(path.join(resRoot,'art/land-'+i+'.jpg.meta'),'utf8'));
  landscapeIds.add(meta.uuid);
  const lanes=[...new Set(Object.values(map.enemyRoutes).filter(Boolean))];
  // Count distinct enemy spawn origins (>= 120px apart) and enforce 1 -> 6 escalating progression
  const origins=[];
  for(const lane of lanes){
    const [sx,sy]=lane[0];
    if(origins.every(([ox,oy])=>Math.hypot(sx-ox,sy-oy)>=120))origins.push([sx,sy]);
  }
  if(i===1)assert.equal(origins.length,1,'Stage 1 should have 1 enemy source');
  else assert.ok(origins.length>=2&&origins.length<=6,'Stage '+i+' sources out of [2,6]: '+origins.length);
  assert.ok(origins.length>=prevSources,'Stage '+i+' source count regressed: '+origins.length+' < '+prevSources);
  prevSources=origins.length;
  for(const [id,x,y,size,range] of scene.animals){
    assert.ok(id>=0&&id<4);
    const radius=size/2+range;
    for(const slot of map.towerSlots)assert.ok(Math.hypot(x-slot.x,y-slot.y)>radius+slot.radius,'Animal too close to tower '+i);
    for(const lane of lanes)for(let j=1;j<lane.length;j++){
      assert.ok(roadDist(x,y,...lane[j-1],...lane[j])>radius+45,'Animal on route '+i);
    }
  }
  if(scene.river)for(const lane of lanes){
    const crossing=lane.findIndex(([x,y])=>y>=scene.river);
    assert.ok(crossing>0);
    const [x0,y0]=lane[crossing-1],[x1,y1]=lane[crossing];
    const x=x0+(x1-x0)*(scene.river-y0)/(y1-y0);
    assert.ok(scene.bridges.some(b=>Math.abs(b-x)<46),'Missing bridge '+i);
  }
}
assert.equal(prevSources,6,'Stage 15 must reach 6 distinct enemy sources');
assert.equal(landscapeIds.size,15);
assert.ok(scenes[8].animals.some(a=>a[0]===0)&&scenes[8].animals.some(a=>a[0]===1));
console.log('15 original landscapes (1->6 sources), bridge crossings and animal clearances passed');
const expectedPaths = [
  'art/pasture.png',...Array.from({length:15},(_,i)=>'art/land-'+(i+1)+'.jpg'),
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

// Verify Kingdom Rush EnemyMovementSystem (FSM, flying bypass, multi-slow, knockback, single blocker)
{
  const { EnemyMoveState } = require(path.join(outDir, 'config/GameTypes.js'));
  const { computeEffectiveSlow } = require(path.join(outDir, 'core/EnemyMovementSystem.js'));
  const sim = new GameState(ConfigStore.levels[0], ConfigStore.mapData, 'deepseek');
  sim.commander.respawnTimer = 9999; // keep commander out of the way initially
  sim.spawnEnemy('goblin-grunt', 'left', 1, 1);
  const foe = sim.enemies[0];
  assert.equal(foe.moveState, EnemyMoveState.MOVING);
  for (let k = 0; k < 40; k++) sim.updateEnemies(0.1);
  const progBeforeKb = foe.pathProgress;
  const wpBeforeKb = foe.waypointIndex;
  assert.ok(progBeforeKb > 0.08, 'Enemy should advance along path');

  // Knockback along path rolls back waypointIndex and pathProgress cleanly
  sim.knockbackEnemy(foe, 140);
  assert.ok(foe.pathProgress < progBeforeKb, 'Knockback must reduce pathProgress');
  assert.ok(foe.waypointIndex <= wpBeforeKb, 'Knockback must reposition waypointIndex');
  const progAfterKb = foe.pathProgress;
  for (let k = 0; k < 10; k++) sim.updateEnemies(0.1);
  assert.ok(foe.pathProgress > progAfterKb, 'Enemy must resume marching after knockback');

  // Multi-slow: stronger slow dominates, expires cleanly back to remaining slow
  sim.applySlowToEnemy(foe, 'ice-tower', 0.5, 0.5);
  sim.applySlowToEnemy(foe, 'tar-trap', 0.25, 2.0);
  assert.equal(computeEffectiveSlow(foe), 0.5);
  for (let k = 0; k < 7; k++) sim.updateEnemies(0.1);
  assert.equal(computeEffectiveSlow(foe), 0.25);

  // STUNNED freezes movement completely then resumes MOVING
  foe.stunTimer = 0.4;
  const sx = foe.x, sy = foe.y;
  sim.updateEnemies(0.1);
  assert.equal(foe.moveState, EnemyMoveState.STUNNED);
  assert.equal(foe.x, sx);
  assert.equal(foe.y, sy);
  for (let k = 0; k < 5; k++) sim.updateEnemies(0.1);
  assert.equal(foe.moveState, EnemyMoveState.MOVING);

  // Ground unit ENGAGING -> BLOCKED -> MOVING on blocker death (and single primary blocker lock)
  sim.allies.push(
    { uid: 901, kind: 'summoned', sourceEnemyId: 'goblin-grunt', name: 'GuardA', x: foe.x + 36, y: foe.y, hp: 500, maxHp: 500, attack: 1, armor: 0, attackInterval: 2, attackTimer: 2, attackRange: 40, moveSpeed: 100, lifeTimer: 30, renderScale: 0.2, facingRight: false, animState: 'idle', animTimer: 0, dead: false },
    { uid: 902, kind: 'summoned', sourceEnemyId: 'goblin-grunt', name: 'GuardB', x: foe.x + 38, y: foe.y + 4, hp: 500, maxHp: 500, attack: 1, armor: 0, attackInterval: 2, attackTimer: 2, attackRange: 40, moveSpeed: 100, lifeTimer: 30, renderScale: 0.2, facingRight: false, animState: 'idle', animTimer: 0, dead: false },
  );
  sim.updateEnemies(0.05);
  assert.equal(foe.blockerId, 'ally:901');
  assert.ok(foe.moveState === EnemyMoveState.ENGAGING || foe.moveState === EnemyMoveState.BLOCKED);
  for (let k = 0; k < 12; k++) sim.updateEnemies(0.1);
  assert.equal(foe.moveState, EnemyMoveState.BLOCKED);
  assert.equal(foe.blockerId, 'ally:901'); // still locked to single primary blocker
  sim.allies[0].dead = true;
  sim.allies[1].dead = true;
  sim.updateEnemies(0.1);
  assert.equal(foe.moveState, EnemyMoveState.MOVING);
  assert.equal(foe.blockerId, undefined);

  // Flying unit completely bypasses ground blockers and shield walls
  sim.spawnEnemy('swift-spider', 'left', 1, 1);
  const flyer = sim.enemies[sim.enemies.length - 1];
  flyer.unitDomain = 'flying';
  flyer.flyHeight = 36;
  flyer.blockedByWallTimer = 3;
  sim.allies.push({ uid: 903, kind: 'summoned', sourceEnemyId: 'goblin-grunt', name: 'GuardC', x: flyer.x, y: flyer.y, hp: 500, maxHp: 500, attack: 1, armor: 0, attackInterval: 2, attackTimer: 2, attackRange: 40, moveSpeed: 100, lifeTimer: 30, renderScale: 0.2, facingRight: false, animState: 'idle', animTimer: 0, dead: false });
  const fy0 = flyer.y;
  for (let k = 0; k < 10; k++) sim.updateEnemies(0.1);
  assert.equal(flyer.moveState, EnemyMoveState.MOVING);
  assert.equal(flyer.blockerId, undefined);
  assert.ok(flyer.y > fy0 + 20, 'Flying unit must keep advancing past ground blockers');
  console.log('Kingdom Rush movement FSM, flying bypass, multi-slow and knockback passed');
}

console.log(`ALL VERIFICATION CHECKS PASSED! (${expectedPaths.length} resources verified)`);
