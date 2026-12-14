import { ConfigStore } from '../config/ConfigStore';
import {
  AllyUnitInstance,
  BalanceConfig,
  BreachInfo,
  CommanderState,
  DamageType,
  ElementType,
  EnemyId,
  EnemyInstance,
  FacilityType,
  GameSettings,
  HeroId,
  LaneId,
  LevelConfig,
  MapData,
  Point2D,
  Projectile,
  SuperweaponType,
  TowerInstance,
  VfxEvent,
  WaveWarning,
  ZoneEffect,
} from '../config/GameTypes';
import {
  calculateDamage,
  calculateDamageDetailed,
  computeDisassembleGiantStats,
  computeMindControlStats,
  computePrismLinks,
  xpRequiredForLevel,
} from './CombatRules';
import { clamp, clampToWalkable, dist, distToSegment, isPointWalkable } from './MathUtils';

import { rank, Campaign, chapters, profile, Profile, roles, soldiers, population, skin, Spawn } from "./Campaign";
interface ScheduledSpawn extends Partial<Spawn> {
  hpScale: number;
  spawnTime: number;
  lane: LaneId;
  enemy: EnemyId;
  wave: number;
}

export class GameState {
  public readonly level: LevelConfig;
  public readonly mapData: MapData;
  public readonly balance: BalanceConfig;
  public readonly settings: GameSettings;

  public gold: number;
  public baseHp: number;
  public baseMaxHp: number;
  public elapsedTime = 0;
  public currentWave = 0;
  public readonly totalWaves: number;
  public phase: 'playing' | 'victory' | 'defeat' = 'playing';
  public firstBreach: BreachInfo | null = null;

  public readonly activeElement: ElementType;
  public readonly activeSuperweapon: SuperweaponType;
  public superweaponCooldown = 0;
  public nukeRadiationTimer = 0;
  private nukeRadiationTickTimer = 0;

  public commander: CommanderState;
  public towers: TowerInstance[] = [];
  public enemies: EnemyInstance[] = [];
  public allies: AllyUnitInstance[] = [];
  public zones: ZoneEffect[] = [];
  // Short-lived attacks are cleared between waves. Only stable simulation data is saved.
  public flights: Array<{
    from:Point2D; to:Point2D; age:number; duration:number; color:string;
    arc:number; beam:boolean; impact:()=>void;
  }>=[];
  private launch(origin:Point2D,to:Point2D,color:string,impact:()=>void,speed=670,arc=14,beam=false,lift=28){
    const from={x:origin.x,y:origin.y-lift};
    const duration=clamp(dist(from.x,from.y,to.x,to.y)/speed,.12,.85);
    this.flights.push({from,to,age:0,duration,color,arc,beam,impact});
  }

  private advanceFlights(dt:number){
    const active=this.flights;
    this.flights=[];
    for(const f of active){
      f.age+=dt;
      if(f.age<f.duration){this.flights.push(f);continue;}
      f.impact();
      this.vfxQueue.push({type:'ring_burst',x:f.to.x,y:f.to.y,radius:f.beam?24:16,colorHex:f.color});
    }
  }

  public projectiles: Projectile[] = [];
  public waveWarnings: WaveWarning[] = [];
  public vfxQueue: VfxEvent[] = [];

  private nextUid = 1;
  private spawnQueue: ScheduledSpawn[] = [];
  private rng: () => number;


  private waveKills=0;
  private charged=false;
  private hotUntil=0;
  private chainDepth=0;
  private fireKills=0;
  private lightningHits=0;
  private frameStep=0;
  public soundOn=true;
  private cue(key:string,priority=1){
    if(this.soundOn)this.vfxQueue.push({type:'sound',key,priority});
  }
  public run?: Campaign;
  public progress=profile();
  public persist:(p:Profile)=>void=()=>{};
  public readyAt=0;
  private fogUntil=0;
  private wounded=false;
  private pending:Spawn[]=[];

  private checkpoint(){
    const r=this.run!;
    if(r.endless&&r.mode!=='done'){
      const {progress,persist,level,mapData,balance,vfxQueue,run,rng,flights,...data}=this;
      progress.checkpoint=JSON.stringify({data,run:r});
    }
    this.persist(this.progress);
  }

  public resume(snapshot:string){
    const {data,run}=JSON.parse(snapshot);
    if(!run.endless||run.stage!==15||!this.run?.endless)throw Error('无尽存档不匹配');
    Object.assign(this,data);
    Object.assign(this.run,run,{total:Infinity});
  }

  private openDraft(){
    const r=this.run!;
    r.blocked=[];
    const exclude=(flag:boolean,...ids:number[])=>{if(flag)r.blocked.push(...ids);};
    exclude(!this.progress.tech[0],32,132,224);
    exclude(!this.progress.tech[1],33,133,225);
    exclude(!this.progress.tech[2],34,35,134,226);
    exclude(!this.progress.tech.some(Boolean),4,135,136);
    exclude(this.activeSuperweapon!=='nuke',125);
    exclude(this.activeSuperweapon!=='mind_control',126);
    exclude(this.activeSuperweapon!=='disassemble',127);
    exclude(this.towers.filter(t=>t.level<3).length<2,206);
    exclude(r.next===r.total,9,107,108);
    r.draft();
  }
  public price(f:FacilityType,rank=0){
    const cfg=ConfigStore.facilities[f];
    const base=rank?cfg.upgradeCosts[rank-1]:cfg.buildCost;
    return Math.round(base*(rank?(this.run?.has(106)?.8:1):(this.run?.has(7)?.9:1))*(f==='superweapon'&&this.run?.has(26)?.8:1));
  }
  public capacity(t:TowerInstance){
    return Math.ceil(([4,6,9,12,16][t.level-1]+(this.run?.has(11)?2:0))*(this.run?.has(208)?1.75:1));
  }
  public choose(id:number,replace=-1){
    const r=this.run!;
    if(r.mode!=='draft'||id!==-1&&!r.choices.includes(id))return;
    if(id===-1)this.gold+=40;
    else {
      if(id===0||id===100)this.gold+=id===0?100:220;
      else if(id===206){for(const t of this.towers.filter(t=>t.level<3).slice(0,2))t.level++;}
      else if(id===6){this.baseMaxHp+=5;this.baseHp+=5;}
      else if(id===203)r.insurance=true;
      else {
        if(r.relics.length>=12||id>=200&&r.relics.filter(k=>k>=200).length>=4){
          if(!r.relics.includes(replace)||id>=200&&r.relics.filter(k=>k>=200).length>=4&&replace<200)return;
          if([11,208].includes(replace)){
            const cap=(t:TowerInstance)=>Math.ceil(([4,6,9][t.level-1]+(r.has(11)&&replace!==11?2:0))*(r.has(208)&&replace!==208?1.75:1));
            if(this.towers.some(t=>t.squad&&t.squad.reduce((v,m)=>v+population[m.role],0)>cap(t)))return;
          }
          if(replace===29){this.commander.maxHp=Math.round(this.commander.maxHp/1.3);this.commander.hp=Math.min(this.commander.hp,this.commander.maxHp);}
          if(replace===222)this.allies=this.allies.filter(a=>a.name!=='副官');
          r.relics.splice(r.relics.indexOf(replace),1);
          r.used=r.used.filter(k=>k!==replace);
        }
        if(replace===202){this.commander.maxHp=Math.round(this.commander.maxHp/1.6);this.commander.hp=Math.min(this.commander.hp,this.commander.maxHp);}
        if(id===202){this.commander.maxHp=Math.round(this.commander.maxHp*1.6);this.commander.hp=Math.round(this.commander.hp*1.6);}
        if(id===29){this.commander.maxHp=Math.round(this.commander.maxHp*1.3);this.commander.hp=Math.round(this.commander.hp*1.3);}
        r.relics.push(id);
      }
      r.used.push(id);
    }
    this.refreshPrismLinks();this.schedule();
  }
  public redraw(){
    const a=this.run;
    if(!a||a.mode!=='draft'||!a.freeRedraw)return;
    a.freeRedraw=false;
    a.refreshed=[];
    for(let i=0;i<3;i++)a.draw(i);
    a.refreshed=[];this.checkpoint();
  }
  public refresh(i:number){if(this.run?.mode==='draft'){this.run.draw(i);this.checkpoint();}}
  public supply(i:number){
    const r=this.run!;
    if(r.mode!=='supply')return;
    if(i===0)this.baseHp=Math.min(this.baseMaxHp,this.baseHp+3);
    if(i===1)this.gold+=100;
    if(i===2)r.bonusRefresh=true;
    this.schedule();
  }
  public withdraw(){
    if(this.run?.endless&&this.phase==='playing'){
      this.run.settle(this.progress,this.level,this.baseHp,!this.wounded,true);
      this.phase='defeat';this.persist(this.progress);
    }
  }
  private schedule(){
    const r=this.run!;
    if(r.has(107))this.gold+=Math.min(60,Math.floor(this.gold/10));
    if(r.has(9))this.gold+=20;
    this.waveKills=0;this.charged=false;
    if(r.has(222)&&!this.allies.some(a=>a.name==='副官'))this.companion('副官');
    if(r.has(211))for(const t of this.towers)if(t.squad&&!this.allies.some(a=>a.name==='禁卫'+t.slotId))this.companion('禁卫'+t.slotId);
    r.mode='ready';
    this.readyAt=this.elapsedTime+(r.endless?(r.slot===1&&r.completed?20:r.slot===6?15:8):[12,9,6][r.difficulty]);
    this.spawnQueue=r.wave().map((a,i)=>({...a,spawnTime:this.readyAt+a.time,enemy:skin(a.role),
      lane:this.mapData.enemyRoutes.center&&(a.boss||i%3===2)?'center':a.right&&r.stage>3?'right':'left',wave:r.next,hpScale:1}));
    r.eventAt=this.readyAt+6;r.pulseAt=this.readyAt+10;
    this.checkpoint();
  }
  public startEarly(){
    if(this.run?.mode!=='ready')return;
    const skip=this.readyAt-this.elapsedTime;
    this.spawnQueue.forEach(s=>s.spawnTime-=skip);
    this.run.eventAt-=skip;this.run.pulseAt-=skip;this.readyAt=this.elapsedTime;
  }
  private finishWave(){
    const r=this.run!;
    if(r.mode!=='fight'||this.spawnQueue.length||this.pending.length||this.enemies.some(e=>!e.dead))return;
    r.completed=r.next;
    if(r.completed===r.total){
      this.phase='victory';
      r.settle(this.progress,this.level,this.baseHp,!this.wounded,true);
      this.persist(this.progress);return;
    }
    const draft=r.isDraft(),supply=r.endless&&r.slot===10;
    r.settle(this.progress,this.level,this.baseHp,!this.wounded,false);
    if(r.boss)r.active=r.active.filter(x=>x!==35);
    r.next++;r.prepare();
    this.enemies=[];this.projectiles=[];this.flights=[];this.waveWarnings=[];
    if(supply){r.mode='supply';r.bought=false;}
    else if(draft)this.openDraft();
    else {this.schedule();return;}
    this.checkpoint();
  }
  private configure(e:EnemyInstance,a:Spawn){
    const r=this.run!,d=r.difficulty,n=r.round;
    const segment=Math.ceil(r.next/r.total*5)-1;
    const ramp=Math.min(1,(r.next-1)/3);
    const hp=r.endless?1+.18*n+.01*n*n:[1,1.2,1.5,1.9,2.4][segment]*(1+[0,.4,.9][d]*ramp);
    const atk=r.endless?1+.1*n:[1,1.1,1.2,1.35,1.5][segment]*[1,1.25,1.5][d];
    const i=r.serial++;
    const role=a.role;
    e.role=role;e.elite=a.elite;e.isBoss=!!a.boss;e.summoned=a.extra;
    e.name=a.boss?'哥布林暴君':a.elite?chapters[role][1].split('·')[0]:roles[role];
    if(r.war(33)&&i<6)e.link=Math.floor(i/3);
    const giant=r.war(25)&&i%10===3;
    const health=a.boss?13500*(r.endless?1+.30*n+.015*n*n:[1,1.6,2.4][d]):
      a.elite?(550+65*r.stage)*(r.endless?1+.2*n:[1,1.4,1.9][d])*(r.war(7)?1.3:1)*(r.war(27)?.7:1):
      [55,39,155,62,92,480,58,135,56,95,65,62,150,320,180,13500,150][role]*hp*(r.war(0)?1.2:1)*(giant?2:1);
    e.hp=e.maxHp=Math.round(health);
    e.baseAttack=Math.round((a.boss?60:a.elite?28:role===5?24:9)*(a.boss&&r.endless?1+.08*n:atk)*(r.war(2)?1.15:1)*(giant?1.3:1));
    e.baseSpeed=(a.boss?29:role===7?150:e.baseSpeed)*(r.endless?Math.min(1.2,1+.025*n):[1,1.08,1.15][d])*(r.war(1)?1.1:1);
    e.baseDamage=a.boss?10:a.elite?3:[2,5,13,14].includes(role)?2:1;
    e.renderScale*=a.boss?1.55:a.elite||giant?1.3:.83;
    if(role===16){e.baseSpeed=0;const lane=this.mapData.enemyRoutes[e.lane]!;
        const [px,py]=lane[Math.floor(lane.length*.55)];e.x=px;e.y=py;e.baseDamage=0;}
    e.armor+=r.war(3)?.08:0;e.magicResist+=r.war(4)?.08:0;
    e.skillAt=this.elapsedTime+3;
    e.xpReward=a.extra?0:a.elite?60:4;
    e.rewardGold=a.extra?0:a.boss?45:a.elite?15:0;
    if(!a.extra&&!a.elite&&!a.boss){
      r.bounty+=r.budget;
      e.rewardGold=Math.floor(r.bounty/r.regular);
      r.bounty%=r.regular;
    }
    if(r.war(13)&&i%4===0)e.hp+=Math.round(e.maxHp*.2);
    if(a.boss||a.elite)this.vfxQueue.push({type:'floating_text',x:e.x,y:e.y+75,text:e.name+' 登场',colorHex:'#FFCD62',important:true});
  }

  private aura(e:EnemyInstance,range:number,color:string,label:string){
    this.vfxQueue.push({type:'ring_burst',x:e.x,y:e.y,radius:range,colorHex:color,label});
  }
  private enemyAction(e:EnemyInstance){
    const r=this.run!,role=e.role!;
    if(role===16){
      if(this.elapsedTime>=e.skillAt!){
        e.skillAt=this.elapsedTime+3;
        this.aura(e,200,'#F6CE69','战争图腾');
        for(const a of this.enemies)if(!a.dead&&a!==e&&dist(e.x,e.y,a.x,a.y)<200){
          a.hasteTimer=3;a.hasteBonus=.18;
        }
      }
      if(!this.spawnQueue.length&&!this.pending.length&&!this.enemies.some(a=>a.role!==16&&!a.dead))e.dead=true;
      return;
    }
    if(r.war(8)&&e.freezeTimer>0)e.freezeTimer=Math.max(0,e.freezeTimer-this.frameStep*.1765);
    if(r.war(9)&&this.elapsedTime-(e.lastHit??this.elapsedTime)>3)e.hp=Math.min(e.maxHp,e.hp+e.maxHp*.01*this.frameStep);
    if(r.war(10)&&!e.frenzy&&e.hp<.3*e.maxHp){e.frenzy=true;e.baseSpeed*=1.2;}
    if(e.freezeTimer>0)return;
    if((e.isBoss||e.elite)&&this.elapsedTime>=e.skillAt!-1.25&&e.warnAt!==e.skillAt){
      e.warnAt=e.skillAt;this.cue('warning',4);
      this.aura(e,e.isBoss?260:135,'#FF4343','！'+(e.isBoss?'震地':chapters[role][1].split('·')[1]));
    }
    if(this.elapsedTime<e.skillAt!)return;
    if(e.elite||e.isBoss)this.cue('elite'+(e.isBoss?15:role),4);
    if(e.elite||e.isBoss||[3,8,9,10,12].includes(role)){
      e.animState='attack';e.animTimer=.35;
    }
    const phase=e.isBoss?(e.hp/e.maxHp<=.35?3:e.hp/e.maxHp<=.7?2:1):0;
    if(phase&&phase!==e.stagePhase){
      e.stagePhase=phase;
      this.aura(e,190,'#FF8855',['','王权号令','暴君震怒','末日狂暴'][phase]);
      for(let j=0;j<phase*3;j++)this.pending.push({time:0,role:j%2?14:0,right:j%2===1,extra:true});
      if(phase===3){e.baseSpeed*=1.35;e.baseAttack*=1.3;}
    }
    e.skillAt=this.elapsedTime+(e.elite||phase?6:4);
    if((phase||e.elite)&&r.war(35)&&(r.boss||r.next===r.total)&&!e.revived){
      e.revived=true;e.skillAt=this.elapsedTime+2;
    }
    if(!e.summoned&&e.elite&&role===1)for(let j=0;j<3;j++)this.pending.push({time:0,role:1,right:e.lane==='right',extra:true});
    if(role===9||role===13||e.elite&&role===2){
      for(const a of this.enemies)if(!a.dead&&!a.isBoss&&(role!==13||a===e)&&dist(a.x,a.y,e.x,e.y)<165)
        a.hp=Math.min(a.maxHp,a.hp+Math.ceil(a.maxHp*.1));
      this.aura(e,165,'#66E5A5','恢复');
    }
    if([6,7,11].includes(role)||e.elite&&role===0){
      for(const a of this.enemies)if(a===e||e.elite&&dist(a.x,a.y,e.x,e.y)<160){a.hasteTimer=2;a.hasteBonus=.4;}
    }
    if(phase||[3,5,8,10,12].includes(role)||e.elite){
      const range=phase?260:role===12||role===3?220:135;
      let hit=false;
      for(const t of this.towers)if(t.guard&&!t.heroRespawnTimer&&dist(t.guard.x,t.guard.y,e.x,e.y)<range){
        const strike=()=>{
          if(!this.towers.includes(t)||t.heroRespawnTimer)return;
          t.heroHp=Math.max(0,t.heroHp!-e.baseAttack*(role===10?4:1));
          if(!t.heroHp)t.heroRespawnTimer=this.towerStats(t).respawn;
        };
        if(role===3||role===12||role===8)this.launch(e,t.guard,'#FF7040',strike,500,30);else strike();
        hit=true;
      }
      if(hit&&!phase&&!e.elite)this.cue('attack'+role);
      if(hit||phase||e.elite)this.aura(e,range,'#FE8955',phase?'震地':e.elite?chapters[role][1].split('·')[1]:'');
      if(hit&&role===10)this.killEnemy(e);
    }
  }
  private pulses(){
    const r=this.run!;
    if(r.mode!=='fight')return;
    const event=this.elapsedTime>=r.eventAt;
    const pulse=this.elapsedTime>=r.pulseAt;
    if(!event&&!pulse)return;
    if(event){
      r.eventAt=Number.MAX_SAFE_INTEGER;
      if(r.event===2)for(const t of this.towers)if(t.guard&&!t.heroRespawnTimer)t.heroHp=Math.max(1,t.heroHp!*.75);
    }
    if(pulse&&r.war(31)||event&&r.event===6)this.fogUntil=this.elapsedTime+6;
    if(pulse)r.pulseAt+=r.war(32)?30:20;
    for(const e of this.enemies)if(!e.dead){
      if(event&&[3,9].includes(r.event)||pulse&&(r.war(17)||r.war(32))){
        e.hasteTimer=6;e.hasteBonus=.3;
      }

    }
  }
  public castTech(index:number,p:Point2D){
    const r=this.run;
    if(!r||!this.progress.tech[index]||r.techCd[index]>0||r.mode!=='fight')return false;
    const n=(i:number)=>rank(this.progress,index,i);
    const targets=this.enemies.filter(e=>!e.dead).sort((a,b)=>dist(a.x,a.y,p.x,p.y)-dist(b.x,b.y,p.x,p.y));
    if(index===1&&!targets.length)return false;
    r.techCd[index]=[60,45,50][index]*(1-n(index===2?10:8)*.04)*(r.has(4)?.88:1)*(r.has(201)?.8:1);
    if(r.has(136))r.techCd=r.techCd.map((cd,i)=>i===index?cd:Math.max(0,cd-5));
    this.cue(['meteor','chain_lightning','summon'][index],4);
    if(index===2){
      const units:number[]=[];
      const add=(job:number,count:number)=>{for(let i=0;i<count;i++)units.push(job);};
      add(0,2+n(1)+(r.has(34)?2:0));add(3,n(5));add(1,n(6));add(7,n(7));add(8,n(9));
      if(r.has(134)){add(8,2);add(7,1);}
      if(r.has(226))units.push(...units);
      if(r.has(226)||n(12))this.companion('军团长');
      const duration=25+n(4)*3+(r.has(35)?15:0);
      const hp=Math.round(300*(1+n(3)*.15)*(1+n(11)*.3));
      units.forEach((job,i)=>{
        const back=job===3||job===7;
        const target=clampToWalkable(p.x+32*(i%4-1.5),p.y+24*Math.floor(i/4)+(n(8)?back?50:-50:0),this.mapData.commander.navigation.walkablePolygons);
        this.allies.push({uid:this.nextUid++,kind:'mind_control',job,name:soldiers[job],sourceEnemyId:job===1?'shield-goblin':job===7?'goblin-shaman':'goblin-grunt',
          ...target,hp,maxHp:hp,attack:Math.round(38*(1+n(2)*.12)*(1+n(11)*.3)),attackInterval:.9,attackRange:back?195:80,
          moveSpeed:job===8?200:135,armor:job===1?.5:.25,lifeTimer:duration,maxLife:duration,attackTimer:0,renderScale:.23,facingRight:true,animState:'idle',animTimer:0,dead:false});
      });
      this.vfxQueue.push({type:'ring_burst',...p,radius:110,colorHex:'#F6D975',label:'援军'});
    }else if(index===0){
      this.launch({x:p.x-110,y:Math.max(0,p.y-380)},p,'#FF762E',()=>{
        const radius=120*(1+.08*n(2))*(1+n(10));
        const damage=350*(1+.15*n(1))*(1+n(10))*(r.has(32)?1.3:1)*(r.has(132)?1.7:1);
        this.vfxQueue.push({type:'ring_burst',style:'fire',...p,radius,colorHex:'#FE8941',label:'陨石'});
        for(const e of this.enemies){
          if(e.dead)continue;
          const distance=dist(e.x,e.y,p.x,p.y);
          if(distance<=radius){
            if(n(3)){e.burnTimer=Math.max(e.burnTimer,n(3)+2*n(5));e.burnDps=Math.max(e.burnDps,36);}
            this.applyDamageToEnemy(e,damage,true);
          }else if(n(4)&&distance<=radius*1.6)this.applyDamageToEnemy(e,damage*n(4)*.1,true);
        }
        for(const a of targets.slice(0,n(7)))this.blast(a,radius*.7,damage*.6);
        for(const a of targets.slice(0,n(6)*2+n(9)*6+(r.has(224)?8:0)))this.blast(a,55,85);
      },780,28,false,0);
    }else{
      const hits=[targets[0]];
      const count=5+2*n(4)+n(6)+(r.has(33)?5:0);
      while(hits.length<count){
        const prev=hits[hits.length-1];
        const next=targets.find(a=>!hits.includes(a)&&dist(prev.x,prev.y,a.x,a.y)<=160*(1+n(2)*.1));
        if(!next)break;
        hits.push(next);
      }
      const jump=(i:number,from:Point2D)=>{
        const e=hits[i];
        if(!e)return;
        this.launch(from,e,'#8AEAFF',()=>{
          jump(i+1,e);
          if(e.dead)return;

        if(r.has(133)||n(9)){e.burnTimer=4;e.burnDps=36;}
        if(!e.isBoss)e.freezeTimer=Math.max(e.freezeTimer,n(3)*.4);
        e.darkMarkTimer=Math.max(e.darkMarkTimer,n(5));
        this.applyDamageToEnemy(e,220*(1+n(1)*.15),true);
        if(e.dead&&n(7))this.blast(e,85,n(7)*30,'#77BFFF');
        },1450,0,true,0);
      };
      const sky={x:p.x,y:Math.max(0,p.y-300)};
      jump(0,sky);
      if(r.has(225)||n(10))for(const a of targets)this.launch({x:a.x,y:a.y-165},a,'#8AEAFF',()=>{
        if(!a.dead)this.applyDamageToEnemy(a,120,true,false);
      },1200,0,true,0);
    }
    return true;
  }
  private blast(p:Point2D,radius:number,damage:number,color='#FF9B50'){
    if(this.chainDepth>=3)return;
    this.chainDepth++;
    this.vfxQueue.push({type:'ring_burst',x:p.x,y:p.y,radius,colorHex:color});
    for(const a of this.enemies)if(!a.dead&&dist(a.x,a.y,p.x,p.y)<=radius)this.applyDamageToEnemy(a,damage,true,false);
    this.chainDepth--;
  }
  private companion(name:string){
    const c=this.commander;
    this.allies.push({uid:this.nextUid++,name,kind:'mind_control',sourceEnemyId:'shield-goblin',x:c.x,y:c.y,
      hp:520,maxHp:520,attack:52,attackInterval:.85,attackRange:170,moveSpeed:130,armor:.25,lifeTimer:40,maxLife:40,
      attackTimer:.2,renderScale:.28,facingRight:true,animState:'idle',animTimer:0,dead:false});
  }
  private prismStrike(t:TowerInstance,e:EnemyInstance,dmg:number){
    const r=this.run;
    const branches=(t.level===1?0:t.level===2?2:3)+(r?.has(101)?2:0);
    const used=new Set([e.uid]);
    const bounce=(from:EnemyInstance,max:number,depth:number)=>{
      for(const a of this.enemies){
        if(max<=0)break;
        if(a.dead||used.has(a.uid)||dist(a.x,a.y,from.x,from.y)>(r?.has(19)?238:170))continue;
        used.add(a.uid);max--;
        this.launch(from,a,'#72E6FF',()=>{
          if(a.dead)return;
          this.applyDamageToEnemy(a,dmg*(depth?.2:.45),true);
          this.vfxQueue.push({type:'chain_lightning',points:[{x:from.x,y:from.y},{x:a.x,y:a.y}],colorHex:'#72E6FF'});
          if(!depth&&r?.has(200))bounce(a,2,1);
        },1060,0,true,0);
      }
    };
    if(branches)bounce(e,branches,0);
    t.shots=(t.shots||0)+1;
    if(r?.has(117)&&t.shots%3===0)this.applyDamageToEnemy(e,dmg,true);
    if(r?.has(116)){
      const ux=e.x-t.x,uy=e.y-t.y;
      let hits=0;
      for(const a of this.enemies)if(!a.dead&&a!==e&&(a.x-t.x)*ux+(a.y-t.y)*uy>0&&
        distToSegment(a.x,a.y,t.x,t.y,t.x+ux*1.6,t.y+uy*1.6)<38){
        this.applyDamageToEnemy(a,dmg*.65,true,false);if(++hits>=3)break;
      }
    }
    const sweep=r?.has(204)&&t.shots%6===0;
    if(sweep||t.level>=3||r?.has(102)){
      const center=sweep?t:e, radius=sweep?this.towerStats(t).range:65;
      this.vfxQueue.push({type:'ring_burst',x:center.x,y:center.y,radius,colorHex:'#65DBFF'});
      for(const a of this.enemies)if(a!==e&&!a.dead&&dist(a.x,a.y,center.x,center.y)<=radius)this.applyDamageToEnemy(a,dmg*(sweep?1:r?.has(102)?.5:.3),true);
    }
  }

  constructor(
    level: LevelConfig,
    mapData: MapData,
    commanderHeroId: HeroId,
    options?: {
      profile?:Profile;
      seed?:number;
      resume?:string;
      save?:(p:Profile)=>void;
      forcedElement?: ElementType;
      forcedSuperweapon?: SuperweaponType;
      rng?: () => number;
      settings?: Partial<GameSettings>;
      balance?: BalanceConfig;
    },
  ) {
    this.level = level;
    this.mapData = mapData;
    this.balance = options?.balance ?? ConfigStore.balance;
    this.rng = options?.rng ?? Math.random;
    this.settings = {
      screenShake: options?.settings?.screenShake ?? true,
      strongFlash: options?.settings?.strongFlash ?? true,
      speedMultiplier: options?.settings?.speedMultiplier ?? 1,
    };

    this.gold = level.startGold;
    this.baseHp = level.baseMaxHp;
    this.baseMaxHp = level.baseMaxHp;
    this.totalWaves = level.waves.length;

    const elTypes = ConfigStore.elementTypes;
    const swTypes = ConfigStore.superweaponTypes;
    this.activeElement =
      options?.forcedElement ??
      elTypes[Math.floor(this.rng() * elTypes.length)];
    this.activeSuperweapon =
      options?.forcedSuperweapon ??
      swTypes[Math.floor(this.rng() * swTypes.length)];

    const cmdCfg = ConfigStore.getHero(commanderHeroId);
    const cs = cmdCfg.commanderStats;
    const [spawnX, spawnY] = mapData.commander.spawn;
    this.commander = {
      heroId: commanderHeroId,
      level: 1,
      xp: 0,
      xpToNext: xpRequiredForLevel(1, this.balance.heroProgression),
      hp: cs.maxHp,
      maxHp: cs.maxHp,
      mp: cs.maxMp,
      maxMp: cs.maxMp,
      attack: cs.attack,
      armor: cs.armor,
      magicResist: cs.magicResist,
      critRate: cs.critRate,
      critDamage: cs.critDamage,
      range: cs.range,
      respawnTimer: 0,
      x: spawnX,
      y: spawnY,
      targetX: spawnX,
      targetY: spawnY,
      moving: false,
      attackTimer: 0,
      skillCooldownTimer: 0,
      maxSkillCooldown: cs.skillCooldown,
      facingRight: true,
      animState: 'idle',
      animTimer: 0,
      dashTimer: 0,
    };

    if(level.stage){
      this.run=new Campaign(level,options?.seed??Math.floor(Math.random()*0xffffffff));
      this.totalWaves=this.run.total;
      this.progress=options?.profile??profile();
      this.persist=options?.save??this.persist;
      this.rng=()=>this.run!.rand();
      if(options?.resume)this.resume(options.resume);
      else {this.run.prepare();this.openDraft();this.checkpoint();}
    }else this.buildSpawnSchedule();
  }

  private buildSpawnSchedule(): void {
    let waveStart = this.balance.wave.firstWaveDelay;
    const waveGap = this.balance.wave.waveGapSeconds;

    for (const waveDef of this.level.waves) {
      let maxGroupEnd = 0;
      for (const grp of waveDef.groups) {
        for (let i = 0; i < grp.count; i++) {
          const offset = grp.at + i * grp.interval;
          if (offset > maxGroupEnd) {
            maxGroupEnd = offset;
          }
          this.spawnQueue.push({
            hpScale: waveDef.hpScale ?? 1,
            spawnTime: waveStart + offset,
            lane: grp.lane,
            enemy: grp.enemy,
            wave: waveDef.wave,
          });
        }
      }
      waveStart += maxGroupEnd + waveGap;
    }

    this.spawnQueue.sort((a, b) => a.spawnTime - b.spawnTime);
  }

  public readonly escorts: Record<HeroId,number[]> = {
    deepseek:[0,9,3], claude:[2,5,3], chatgpt:[1,0,2], gemini:[0,4,3], doubao:[2,6,3]
  };

  private nearestPost(t:TowerInstance){
    const mask=this.mapData.commander.navigation.walkablePolygons;
    let best=Infinity, post={x:t.x,y:t.y};
    for(const lane of new Set(Object.values(this.mapData.enemyRoutes))){
      if(!lane)continue;
      for(let i=1;i<lane.length;i++){
        const [a,b]=lane[i-1], [c,d]=lane[i];
        const n=Math.max(1,Math.ceil(Math.hypot(c-a,d-b)/6));
        for(let k=0;k<=n;k++){
          const x=a+(c-a)*k/n,y=b+(d-b)*k/n;
          const range=dist(x,y,t.x,t.y);
          if(range>=best||range<48||this.mapData.towerSlots.some(s=>dist(s.x,s.y,x,y)<s.radius+4))continue;
          if(!this.clearMarch(t,{x,y},mask))continue;
          best=range;post={x,y};
        }
      }
    }
    t.roadRadius=Math.max(175,Math.ceil(dist(t.x,t.y,post.x,post.y))+55);
    return post;
  }

  private clearMarch(from:Point2D,to:Point2D,mask:MapData['commander']['navigation']['walkablePolygons']){
    const steps=Math.max(1,Math.ceil(dist(from.x,from.y,to.x,to.y)/6));
    for(let i=1;mask.length&&i<=steps;i++){
      if(!isPointWalkable(from.x+(to.x-from.x)*i/steps,from.y+(to.y-from.y)*i/steps,mask))return false;
    }
    return true;
  }

  public getAvailableBarracksHeroes(): HeroId[] {
    return ConfigStore.heroIds.filter((id) => id !== this.commander.heroId && (!this.run||!this.towers.some(t=>t.heroId===id)));
  }

  public getTowerAtSlot(slotId: string): TowerInstance | undefined {
    return this.towers.find((t) => t.slotId === slotId);
  }

  public hasSuperweaponFacility(): boolean {
    return this.towers.some((t) => t.facility === 'superweapon');
  }

  public getSuperweaponLevel(): number {
    let maxLv = 0;
    for (const t of this.towers) {
      if (t.facility === 'superweapon' && t.level > maxLv) {
        maxLv = t.level;
      }
    }
    return maxLv;
  }

  public canBuildTower(
    slotId: string,
    facility: FacilityType,
    heroId?: HeroId,
  ): { ok: boolean; reason?: string } {
    const slot = this.mapData.towerSlots.find((s) => s.id === slotId);
    if (!slot) {
      return { ok: false, reason: '无效据点' };
    }
    if (this.getTowerAtSlot(slotId)) {
      return { ok: false, reason: '该据点已建造设施' };
    }
    if (facility === 'superweapon' && this.hasSuperweaponFacility()) {
      return { ok: false, reason: '全场共用一次释放，请升级已有超武' };
    }
    const cost = this.price(facility);
    if (this.gold < cost) {
      return { ok: false, reason: `金币不足（需要 ${cost}）` };
    }
    if (facility === 'barracks') {
      const chosen = heroId ?? this.getAvailableBarracksHeroes()[0];
      if ((!chosen&&!this.run) || chosen&&!this.getAvailableBarracksHeroes().includes(chosen)) {
        return { ok: false, reason: '该英雄已担任大统领' };
      }
    }
    return { ok: true };
  }

  public buildTower(
    slotId: string,
    facility: FacilityType,
    heroId?: HeroId,
  ): boolean {
    const check = this.canBuildTower(slotId, facility, heroId);
    if (!check.ok) {
      return false;
    }
    const slot = this.mapData.towerSlots.find((s) => s.id === slotId)!;
    const facCfg = ConfigStore.facilities[facility];
    this.gold -= this.price(facility);
    if(this.run?.has(108)&&!this.run.built.includes(slotId)){
      this.run.built.push(slotId);
      if(this.run.built.length%3===0)this.gold+=80;
    }

    const assignedHero =
      facility === 'barracks'
        ? heroId ?? this.getAvailableBarracksHeroes()[0]
        : undefined;
    const heroStats = assignedHero
      ? ConfigStore.getHero(assignedHero).garrisonStats
      : undefined;

    const existingPrisms = this.towers.filter((t) => t.facility === 'prism');
    const isPrismMain = facility === 'prism' && existingPrisms.length === 0;

    const tower: TowerInstance = {
      slotId: slot.id,
      x: slot.x,
      y: slot.y,
      facility,
      level: 1,
      totalSpent: this.price(facility),
      attackTimer: 0.2,
      chargeTimer: 0,
      heroId: assignedHero,
      squad: facility==='barracks'?(assignedHero?this.escorts[assignedHero].map(role=>({role,group:0,wait:0})):[]):undefined,
      second:{x:slot.x,y:slot.y},
      guard: facility==='barracks' ? { x: slot.x, y: slot.y } : undefined,
      rally: facility==='barracks' ? { x: slot.x, y: slot.y } : undefined,
      heroLevel: heroStats ? 1 : undefined,
      heroXp: heroStats ? 0 : undefined,
      heroXpToNext: heroStats
        ? xpRequiredForLevel(1, this.balance.heroProgression)
        : undefined,
      heroHp: heroStats?.maxHp,
      heroMaxHp: heroStats?.maxHp,
      heroMp: heroStats ? 0 : undefined,
      heroMaxMp: heroStats?.maxMp,
      heroAttack: heroStats?.attack,
      heroArmor: heroStats?.armor,
      heroMagicResist: heroStats?.magicResist,
      heroCritRate: heroStats?.critRate,
      heroCritDamage: heroStats?.critDamage,
      heroRange: heroStats?.range,
      heroRespawnTimer: heroStats ? 0 : undefined,
      isPrismMain,
      linkedFeeders: [],
      prismMultiplier: 1,
      fireFlashTimer: 0,
      animState: 'idle',
      animTimer: 0,
      facingRight: slot.x < this.mapData.coordinateSpace.width * 0.5,
    };

    if(tower.squad){
      tower.rally=this.nearestPost(tower);
      tower.second={...tower.rally};
      this.reinforce(tower,0);
    }
    this.towers.push(tower);this.cue('tower',2);
    this.refreshPrismLinks();

    let label = facCfg.name;
    if (facility === 'matrix') {
      label = `${ConfigStore.elements[this.activeElement].name}矩阵`;
    } else if (facility === 'superweapon') {
      label = ConfigStore.superweapons[this.activeSuperweapon].name;
    } else if (facility === 'barracks' && assignedHero) {
      label = `召唤 ${ConfigStore.getHero(assignedHero).title}`;
    }

    this.vfxQueue.push({
      type: 'ring_burst',
      style: facility === 'barracks' ? 'summon' : undefined,
      x: slot.x,
      y: slot.y,
      radius: 68,
      colorHex: facCfg.colorHex,
      label,
    });
    return true;
  }

  public towerStats(t: TowerInstance, level = t.level) {
    const rank = level - 1;
    const el = ConfigStore.elements[t.element??this.activeElement];
    const sw = ConfigStore.superweapons[this.activeSuperweapon];
    const b = this.balance;
    const damage = 1 + rank * b.economy.towerLevelDamageBonus;
    const power = (1 + rank * b.economy.superweaponLevelBonus)*(this.run?.has(27)?1.25:1);
    const effect = b.elements[t.element??this.activeElement];
    const conversion = this.activeSuperweapon === 'nuke' ? null : b.superweapons[this.activeSuperweapon];
    return {
      deployment: ((t.roadRadius??175) + rank * 35)*(this.run?.has(15)?1.3:1),
      respawn: Math.max(2, b.heroProgression.garrisonRespawnSeconds - rank),
      range: (this.run?.has(37)?1.12:1)*(this.fogUntil>this.elapsedTime&&t.x<530?.8:1)*(t.facility === 'prism' ? (b.prism.attackRange + rank * 15)*(this.run?.has(16)?1.2:1) :
        t.facility === 'matrix' ? el.range + rank * 10 : t.heroRange ?? 0),
      damage,
      radius: 'radius' in effect ? (effect.radius + rank * 8)*(this.run?.has(3)?1.2:1) : 0,
      jumps: b.elements.electric.maxJumps + Math.floor(rank / 2)+(this.run?.has(22)?2:0)+(this.run?.has(121)?3:0),
      jumpRange: b.elements.electric.jumpRange + rank * 12,
      cooldown: Math.round(sw.cooldown * (1 - rank * .05)*(this.run?.has(25)?.85:1) * 10) / 10,
      power,
      nuke: Math.round(b.superweapons.nuke.initialDamage * power),
      radiation: b.superweapons.nuke.radiationDuration + rank,
      count: conversion ? conversion.count + (level >= 3 ? conversion.bonusCountAtLv3 : 0) + (level === 5 ? 1 : 0) : 0,
    };
  }

  public recruit(t:TowerInstance,job:number,group:number,remove=false){
    const team=t.squad;
    if(!team||group>0&&t.level<3||!population[job])return;
    if(remove){
      const i=team.findIndex(m=>m.role===job&&m.group===group);
      if(i<0)return;
      const [member]=team.splice(i,1);
      this.allies=this.allies.filter(a=>a.uid!==member.uid);
    }else if(team.reduce((v,m)=>v+population[m.role],0)+population[job]<=this.capacity(t)){
      team.push({role:job,group,wait:2});
    }
  }

  private reinforce(t:TowerInstance,dt:number){
    const limit=this.towerStats(t).deployment;
    t.squad!.forEach((m,i)=>{
      const post=m.group?t.second!:t.rally!;
      const job=m.role;
      let unit=m.uid?this.allies.find(a=>a.uid===m.uid&&!a.dead):undefined;
      if(!unit){
        if(m.uid){m.uid=undefined;m.wait=this.run?.has(209)?2:(14-2*t.level)*(this.run?.has(12)?.75:1);}
        m.wait-=dt;
        if(m.wait>0)return;
        const hp=[125,290,100,70,90,75,75,85,235,85,170,240][job];
        unit={uid:this.nextUid++,kind:'soldier',slot:t.slotId,job,name:soldiers[job],
          sourceEnemyId:job===1||job===11?'shield-goblin':job>=5&&job<=7?'goblin-shaman':'goblin-grunt',
          x:t.x,y:t.y,hp,maxHp:hp,attack:0,attackInterval:[.9,1.3,1,.85,1.4,1.5,1.25,1.5,1,.65,.8,1.35][job],
          attackRange:[62,60,95,210,235,190,185,170,75,60,65,70][job],
          moveSpeed:(job===8?205:140)*(this.run?.has(14)?1.35:1),armor:job===1&&this.run?.has(111)?.55:job===1||job===11?.38:.08,lifeTimer:0,maxLife:0,attackTimer:.3,
          renderScale:.17,facingRight:true,animState:'idle',animTimer:0,dead:false};
        this.allies.push(unit);m.uid=unit.uid;
      }
      const scale=[1,1.15,1.35,1.6,2][t.level-1];
      const cap=Math.round([125,290,100,70,90,75,75,85,235,85,170,240][job]*scale*(job===1&&this.run?.has(111)?1.3:1)*(this.run?.has(1)?1.25:1)*(1+.05*(this.run?.trained||0)));
      unit.hp=Math.min(cap,unit.hp+Math.max(0,cap-unit.maxHp));unit.maxHp=cap;
      unit.attack=Math.round([12,8,14,10,23,14,11,15,21,14,17,18][job]*scale*(this.run?.has(13)?1.18:1));
      if(this.run?.has(112))unit.hp=Math.min(unit.maxHp,unit.hp+dt*6);
      const angle=i*2.4+.45, spread=i<3?39:52;
      const x=post.x+Math.cos(angle)*spread,y=post.y+Math.sin(angle)*spread;
      const mask=this.mapData.commander.navigation.walkablePolygons;
      const scaleIn=Math.min(1,limit/Math.max(1,dist(x,y,t.x,t.y)));
      const dest={x:t.x+(x-t.x)*scaleIn,y:t.y+(y-t.y)*scaleIn};
      unit.post=(!mask.length||isPointWalkable(dest.x,dest.y,mask))?dest:post;
    });
  }

  public setRally(slotId: string, x: number, y: number,group?:number): boolean {
    const t = this.getTowerAtSlot(slotId);
    if (!t?.guard || this.phase !== 'playing' || !Number.isFinite(x) || !Number.isFinite(y)) return false;
    const mask = this.mapData.commander.navigation.walkablePolygons;
    const home = dist(t.x, t.y, x, y) < 42;
    if (home) { x = t.x; y = t.y; }
    if (dist(t.x, t.y, x, y) > this.towerStats(t).deployment) return false;
    if (!home && this.mapData.towerSlots.some(s => dist(x, y, s.x, s.y) < s.radius)) return false;
    const steps = Math.max(1, Math.ceil(dist(t.guard.x, t.guard.y, x, y) / 6));
    for (let i = 1; mask.length && i <= steps; i++) {
      if (!isPointWalkable(t.guard.x + (x - t.guard.x) * i / steps,
        t.guard.y + (y - t.guard.y) * i / steps, mask)) return false;
    }
    if(group&&t.level<3)return false;
    if(group!==1)t.rally={x,y};
    if(group!==0)t.second={x,y};
    if(t.squad)this.reinforce(t,0);
    this.vfxQueue.push({ type: 'ring_burst', x, y, radius: 32, colorHex: '#67FFB3', label: home ? '召回' : '驻守' });
    return true;
  }

  public upgradeTower(slotId: string): boolean {
    const tower = this.getTowerAtSlot(slotId);
    if (!tower) {
      return false;
    }
    const cfg = ConfigStore.facilities[tower.facility];
    if ((this.run && tower.level>=3)||tower.level > cfg.upgradeCosts.length) {
      return false;
    }
    const cost = this.price(tower.facility,tower.level);
    if (this.gold < cost) {
      return false;
    }
    this.gold -= cost;
    tower.totalSpent += cost;
    tower.level += 1;this.cue('upgrade',3);
    this.refreshPrismLinks();

    this.vfxQueue.push({
      type: 'floating_text',
      x: tower.x,
      y: tower.y - 36,
      text: `Lv.${tower.level}`,
      colorHex: '#FFE066',
      important: true,
    });
    return true;
  }

  public sellTower(slotId: string): number {
    const idx = this.towers.findIndex((t) => t.slotId === slotId);
    if (idx < 0) {
      return 0;
    }
    const tower = this.towers[idx];
    const refund = Math.round(
      tower.totalSpent * (this.run?.has(8)?.9:this.balance.economy.sellRefundRatio),
    );
    this.gold += refund;
    this.towers.splice(idx, 1);
    this.allies=this.allies.filter(a=>a.slot!==slotId);
    this.refreshPrismLinks();

    this.vfxQueue.push({
      type: 'floating_text',
      x: tower.x,
      y: tower.y - 24,
      text: `+${refund}G`,
      colorHex: '#FFD54F',
    });
    return refund;
  }

  public setPrismMain(slotId: string): boolean {
    const target = this.getTowerAtSlot(slotId);
    if (!target || target.facility !== 'prism') {
      return false;
    }
    for (const t of this.towers) {
      if (t.facility === 'prism') {
        t.isPrismMain = t.slotId === slotId;
      }
    }
    this.refreshPrismLinks();
    return true;
  }

  public refreshPrismLinks(): void {
    const prismCfg = this.balance.prism;
    const links = computePrismLinks(
      this.towers,
      prismCfg.linkRange*(this.run?.has(18)?1.35:1),
      prismCfg.feederBonus*(this.run?.has(118)?1.4:1),
      prismCfg.maxFeeders,
    );
    for (const t of this.towers) {
      if (t.facility === 'prism') {
        t.linkedFeeders = links.mainToFeeders[t.slotId] ?? [];
        t.prismMultiplier = links.multipliers[t.slotId] ?? 1;
      }
    }
  }

  public moveCommanderTo(rawX: number, rawY: number): Point2D {
    if (this.commander.respawnTimer > 0) {
      return { x: this.commander.x, y: this.commander.y };
    }
    const dest = clampToWalkable(
      rawX,
      rawY,
      this.mapData.commander.navigation.walkablePolygons,
    );
    this.commander.targetX = dest.x;
    this.commander.targetY = dest.y;
    this.commander.moving =
      dist(this.commander.x, this.commander.y, dest.x, dest.y) > 4;
    if (this.commander.animState !== 'cast' && Math.abs(dest.x - this.commander.x) > 4) {
      this.commander.facingRight = dest.x >= this.commander.x;
    }
    return dest;
  }

  public castCommanderSkill(aimX?: number, aimY?: number): boolean {
    if (
      this.phase !== 'playing' ||
      this.commander.respawnTimer > 0 ||
      this.commander.skillCooldownTimer > 0
    ) {
      return false;
    }
    const heroCfg = ConfigStore.getHero(this.commander.heroId);
    const mpCost = heroCfg.commanderStats.skillMpCost;
    if (this.commander.mp < mpCost) {
      this.vfxQueue.push({
        type: 'floating_text',
        x: this.commander.x,
        y: this.commander.y - 42,
        text: `蓝量不足 (需${mpCost})`,
        colorHex: '#64B5F6',
        important: true,
      });
      return false;
    }
    this.commander.mp -= mpCost;
    const sp = heroCfg.commanderSkillParams;
    const tx = aimX ?? this.commander.x;
    const ty = aimY ?? this.commander.y;

    if(this.run?.has(223))this.launch(this.commander,{x:tx,y:ty},'#88C4FF',()=>this.blast({x:tx,y:ty},125,this.commander.attack*2,'#88C4FF'));
    this.commander.skillCooldownTimer = heroCfg.commanderStats.skillCooldown*(this.run?.has(103)?.75:1);
    this.commander.animState = 'cast';
    this.commander.animTimer = 0.55;
    if (Math.abs(tx - this.commander.x) > 4) {
      this.commander.facingRight = tx >= this.commander.x;
    }

    switch (this.commander.heroId) {
      case 'deepseek': {
        const d = dist(this.commander.x, this.commander.y, tx, ty);
        const maxDash = sp.maxDashDistance ?? 220;
        const ratio = d > maxDash && d > 1 ? maxDash / d : 1;
        const dashDest = clampToWalkable(
          this.commander.x + (tx - this.commander.x) * ratio,
          this.commander.y + (ty - this.commander.y) * ratio,
          this.mapData.commander.navigation.walkablePolygons,
        );
        this.commander.x = dashDest.x;
        this.commander.y = dashDest.y;
        this.commander.targetX = dashDest.x;
        this.commander.targetY = dashDest.y;
        this.commander.moving = false;
        this.commander.dashTimer = 0.35;

        const markRadius = sp.markRadius ?? 170;
        const markDuration = sp.markDuration ?? 6.0;
        const skillDmg = sp.damage ?? 75;
        const targets = this.enemies.filter(
          (e) => !e.dead && dist(e.x, e.y, dashDest.x, dashDest.y) <= markRadius,
        );
        for (const e of targets) {
          e.commanderMarkTimer = Math.max(e.commanderMarkTimer, markDuration);
          this.applyDamageToEnemy(e, skillDmg, true);
        }
        this.vfxQueue.push({
          type: 'ring_burst',
          x: dashDest.x,
          y: dashDest.y,
          radius: markRadius,
          colorHex: heroCfg.colorHex,
          label: heroCfg.commanderSkillName,
        });
        break;
      }
      case 'claude': {
        this.launch(this.commander,{x:tx,y:ty},heroCfg.colorHex,()=>{
          const radius = sp.zoneRadius ?? 118;
          const duration = sp.zoneDuration ?? 5.0;
          this.zones.push({
            uid: this.nextUid++,
            kind: 'burn',
            x: tx,
            y: ty,
            radius,
            duration,
            remaining: duration,
            dps: sp.zoneDps ?? 52,
            tickTimer: 0,
          });
          this.vfxQueue.push({
            type: 'ring_burst',
            x: tx,
            y: ty,
            radius,
            colorHex: heroCfg.colorHex,
            label: heroCfg.commanderSkillName,
          });
        },740,52);
        break;
      }
      case 'chatgpt': {
        const wallPos = clampToWalkable(
          tx,
          ty,
          this.mapData.commander.navigation.walkablePolygons,
        );
        const radius = sp.zoneRadius ?? 95;
        const duration = sp.zoneDuration ?? 5.0;
        this.zones.push({
          uid: this.nextUid++,
          kind: 'shield_wall',
          x: wallPos.x,
          y: wallPos.y,
          radius,
          duration,
          remaining: duration,
          dps: sp.zoneDps ?? 22,
          tickTimer: 0,
        });
        this.vfxQueue.push({
          type: 'ring_burst',
          x: wallPos.x,
          y: wallPos.y,
          radius,
          colorHex: heroCfg.colorHex,
          label: heroCfg.commanderSkillName,
        });
        break;
      }
      case 'gemini': {
        const dx = tx - this.commander.x;
        const dy = ty - this.commander.y;
        const len = Math.max(1, Math.sqrt(dx * dx + dy * dy));
        const laneLength = sp.laneLength ?? 340;
        const duration = sp.zoneDuration ?? 4.5;
        const endX = this.commander.x + (dx / len) * laneLength;
        const endY = this.commander.y + (dy / len) * laneLength;
        const start={x:this.commander.x,y:this.commander.y};
        this.launch(start,{x:endX,y:endY},heroCfg.colorHex,()=>{
          this.zones.push({
            uid: this.nextUid++,
            kind: 'star_lane',
            x: start.x,
            y: start.y,
            endX,
            endY,
            radius: sp.laneWidthRadius ?? 75,
            duration,
            remaining: duration,
            dps: sp.zoneDps ?? 66,
            tickTimer: 0,
          });
          this.vfxQueue.push({
            type: 'floating_text',
            x: this.commander.x,
            y: this.commander.y - 40,
            text: `${heroCfg.commanderSkillName}!`,
            colorHex: heroCfg.colorHex,
            important: true,
          });
        },1060,0,true);
        break;
      }
      case 'doubao': {
        this.launch(this.commander,{x:tx,y:ty},heroCfg.colorHex,()=>{
          const radius = sp.zoneRadius ?? 125;
          const freezeDur = sp.freezeDuration ?? 3.0;
          const zoneDur = sp.zoneDuration ?? 3.0;
          const skillDmg = sp.damage ?? 55;
          for (const e of [...this.enemies]) {
            if (!e.dead && dist(e.x, e.y, tx, ty) <= radius) {
              e.freezeTimer = Math.max(e.freezeTimer, freezeDur);
              this.applyDamageToEnemy(e, skillDmg, true);
            }
          }
          this.zones.push({
            uid: this.nextUid++,
            kind: 'freeze',
            x: tx,
            y: ty,
            radius,
            duration: zoneDur,
            remaining: zoneDur,
            dps: sp.zoneDps ?? 18,
            tickTimer: 0,
          });
          this.vfxQueue.push({
            type: 'ring_burst',
            x: tx,
            y: ty,
            radius,
            colorHex: heroCfg.colorHex,
            label: heroCfg.commanderSkillName,
          });
        },740,52);
        break;
      }
    }

    this.vfxQueue.push({ type: 'screen_shake', intensity: 6, duration: 0.22 });
    return true;
  }

  public canCastSuperweapon(): boolean {
    return (
      this.phase === 'playing' &&
      this.hasSuperweaponFacility() &&
      this.superweaponCooldown <= 0
    );
  }

  public castSuperweapon(): boolean {
    if (!this.canCastSuperweapon()) {
      return false;
    }

    const stats = this.towerStats(this.towers.find(t => t.facility === 'superweapon')!);
    const levelScale = stats.power;
    const swBal = this.balance.superweapons;
    this.superweaponCooldown = stats.cooldown;
    if(this.run?.has(220)&&!this.charged){this.superweaponCooldown=0;this.charged=true;}
    if(this.run?.has(221))this.companion('盟军');
    const center=this.enemies.find(e=>!e.dead);
    if(center&&this.run?.has(219))this.launch({x:center.x,y:center.y-320},center,'#FFA747',()=>this.blast(center,190,155));

    if (this.activeSuperweapon === 'nuke') {
      const strike={x:this.mapData.coordinateSpace.width*.5,y:this.mapData.coordinateSpace.height*.45};
      this.launch({x:strike.x,y:24},strike,'#FFBE62',()=>{
        const nukeCfg = swBal.nuke;
        const dmg = stats.nuke*(this.run?.has(125)?1.6:1);
        for (const e of [...this.enemies]) {
          if (!e.dead) {
            this.applyDamageToEnemy(e, dmg, true);
          }
        }
        this.nukeRadiationTimer = stats.radiation;
        this.nukeRadiationTickTimer = nukeCfg.radiationTickInterval;
        this.vfxQueue.push({
          type: 'nuke',
          x: this.mapData.coordinateSpace.width * 0.5,
          y: this.mapData.coordinateSpace.height * 0.45,
        });
        this.vfxQueue.push({
          type: 'screen_shake',
          intensity: 14,
          duration: 0.45,
        });
      },950,0,false,0);
      return true;
    }

    if (this.activeSuperweapon === 'mind_control') {
      const mcCfg = swBal.mind_control;
      const eligible = this.enemies.filter((e) => !e.dead && !e.isBoss);
      const count = stats.count+(this.run?.has(126)?3:0);
      const picked = this.pickRandomDistinct(eligible, count);
      if (picked.length === 0) {
        this.superweaponCooldown = mcCfg.emptyRetryCooldown;
        this.vfxQueue.push({
          type: 'floating_text',
          x: this.commander.x,
          y: this.commander.y - 40,
          text: '无有效转化目标',
          colorHex: '#FFAB91',
        });
        return false;
      }

      const targets: Point2D[] = [];
      for (const e of picked) {
        const enemyCfg = ConfigStore.getEnemy(e.configId);
        const stats = computeMindControlStats({ ...enemyCfg, maxHp: e.maxHp }, this.balance);
        this.allies.push({
          uid: this.nextUid++,
          sourceEnemyId: e.configId,
          name: `转化·${enemyCfg.name}`,
          kind: 'mind_control',
          x: e.x,
          y: e.y,
          hp: stats.hp,
          maxHp: stats.maxHp,
          attack: Math.round(stats.attack * levelScale),
          attackInterval: stats.attackInterval,
          attackRange: Math.max(60, enemyCfg.attackRange),
          moveSpeed: stats.moveSpeed,
          armor: stats.armor,
          lifeTimer: mcCfg.duration,
          maxLife: mcCfg.duration,
          attackTimer: 0.2,
          renderScale: enemyCfg.renderScale,
          facingRight: !e.facingRight,
          animState: 'idle',
          animTimer: 0,
          dead: false,
        });
        targets.push({ x: e.x, y: e.y });
        this.killEnemy(e);
        e.deathFadeTimer = 0;
      }
      this.enemies = this.enemies.filter((e) => !e.dead);
      this.vfxQueue.push({ type: 'mind_control', targets });
      this.vfxQueue.push({
        type: 'screen_shake',
        intensity: 8,
        duration: 0.25,
      });
      return true;
    }

    const disCfg = swBal.disassemble;
    const eligible = this.enemies.filter((e) => !e.dead && !e.isBoss);
    const count = stats.count;
    const picked = this.pickRandomDistinct(eligible, count);
    if (picked.length === 0) {
      this.superweaponCooldown = disCfg.emptyRetryCooldown;
      this.vfxQueue.push({
        type: 'floating_text',
        x: this.commander.x,
        y: this.commander.y - 40,
        text: '无有效吸收目标',
        colorHex: '#FFAB91',
      });
      return false;
    }

    const absorbedConfigs = picked.map(e => ({ ...ConfigStore.getEnemy(e.configId), maxHp: e.maxHp }));
    const giantStats = computeDisassembleGiantStats(
      absorbedConfigs,
      this.balance,
    );
    let sumX = 0;
    let sumY = 0;
    const sources: Point2D[] = [];

    for (const e of picked) {
      sumX += e.x;
      sumY += e.y;
      sources.push({ x: e.x, y: e.y });
      this.killEnemy(e);
      e.deathFadeTimer = 0;
    }
    this.enemies = this.enemies.filter((e) => !e.dead);

    const spawnX = sumX / picked.length;
    const spawnY = sumY / picked.length;
    this.allies.push({
      uid: this.nextUid++,
      sourceEnemyId: 'super-giant',
      name: '重组超级巨人',
      kind: 'super_giant',
      x: spawnX,
      y: spawnY,
      hp: giantStats.hp*(this.run?.has(127)?1.3:1),
      maxHp: giantStats.maxHp*(this.run?.has(127)?1.3:1),
      attack: Math.round(giantStats.attack * levelScale),
      attackInterval: giantStats.attackInterval,
      attackRange: disCfg.giantAttackRange,
      moveSpeed: giantStats.moveSpeed,
      armor: giantStats.armor,
      lifeTimer: disCfg.duration,
      maxLife: disCfg.duration,
      attackTimer: 0.2,
      renderScale: disCfg.giantRenderScale,
      facingRight: true,
      animState: 'idle',
      animTimer: 0,
      dead: false,
    });

    this.vfxQueue.push({
      type: 'disassemble',
      sources,
      destX: spawnX,
      destY: spawnY,
    });
    this.vfxQueue.push({
      type: 'screen_shake',
      intensity: 11,
      duration: 0.35,
    });
    return true;
  }

  private pickRandomDistinct<T>(items: T[], count: number): T[] {
    const pool = [...items];
    const result: T[] = [];
    while (pool.length > 0 && result.length < count) {
      const idx = Math.floor(this.rng() * pool.length);
      result.push(pool[idx]);
      pool.splice(idx, 1);
    }
    return result;
  }

  public update(rawDt: number): void {
    if (this.phase !== 'playing') {
      return;
    }
    const dt = Math.min(rawDt, 0.1) * this.settings.speedMultiplier;
    const r=this.run;
    if(r){
      if(r.mode!=='fight'&&r.mode!=='ready')return;
      if(this.elapsedTime+dt>=this.readyAt)r.mode='fight';
      r.techCd=r.techCd.map(v=>Math.max(0,v-dt));
      this.pulses();
    }
    this.frameStep=dt;
    this.elapsedTime += dt;

    if (this.superweaponCooldown > 0) {
      this.superweaponCooldown = Math.max(0, this.superweaponCooldown - dt);
    }
    if (this.commander.skillCooldownTimer > 0) {
      this.commander.skillCooldownTimer = Math.max(
        0,
        this.commander.skillCooldownTimer - dt,
      );
    }

    this.advanceFlights(dt);
    this.processWaveSpawns();
    if(r?.mode==='fight'){
      const tick=(sec:number)=>Math.floor(this.elapsedTime/sec)!==Math.floor((this.elapsedTime-dt)/sec);
      if(r.has(215)&&tick(12))for(const a of this.enemies)if(!a.dead&&!a.isBoss&&!a.elite)a.freezeTimer=2;
      if(r.has(213)&&tick(.5))for(const t of this.towers)for(const id of t.linkedFeeders){
        const f=this.getTowerAtSlot(id);
        if(f)for(const a of this.enemies)if(!a.dead&&distToSegment(a.x,a.y,t.x,t.y,f.x,f.y)<36)this.applyDamageToEnemy(a,32,true,false);
      }
    }
    this.updateWaveWarnings();
    this.updateNukeRadiation(dt);
    this.updateZones(dt);
    this.updateProjectiles(dt);
    this.updateCommander(dt);
    this.updateTowers(dt);
    this.updateAllies(dt);
    this.updateEnemies(dt);
    this.checkEndConditions();
  }

  private processWaveSpawns(): void {
    while(this.pending.length&&this.enemies.length<160){
      const a=this.pending.shift()!;
      this.spawnEnemy(skin(a.role),a.right?'right':'left',1,this.currentWave);
      this.configure(this.enemies[this.enemies.length-1],a);
    }
    while (
      this.spawnQueue.length > 0 &&
      this.enemies.length<160 && this.spawnQueue[0].spawnTime <= this.elapsedTime
    ) {
      const item = this.spawnQueue.shift()!;
      if (item.wave > this.currentWave) {
        if (this.currentWave > 0) {
          const grant = this.balance.economy.waveGrant;
          this.gold += grant;
          this.vfxQueue.push({ type: 'floating_text', x: this.mapData.base.x,
            y: this.mapData.base.y - 60, text: '增援 +' + grant + 'G', colorHex: '#FFE082' });
        }
        this.currentWave = item.wave;
      }
      this.spawnEnemy(item.enemy, item.lane, item.hpScale, item.wave);
      if(this.run)this.configure(this.enemies[this.enemies.length-1],item as Spawn);
    }
  }

  private updateWaveWarnings(): void {
    const windowSec = this.balance.wave.warningLeadSeconds;
    const grouped = new Map<string, WaveWarning>();

    for (const item of this.spawnQueue) {
      const delta = item.spawnTime - this.elapsedTime;
      if (delta>windowSec&&this.run)break;
      if (delta < 0) {
        continue;
      }
      const key = `${item.lane}:${item.boss?"boss":item.role??item.enemy}:${item.wave}`;
      const existing = grouped.get(key);
      if (!existing && delta > windowSec) continue;
      if (existing) {
        existing.count += 1;
        if (delta < existing.secondsLeft) {
          existing.secondsLeft = delta;
        }
      } else {
        grouped.set(key, {
          lane: item.lane,
          enemyId: item.enemy,
          enemyName: item.boss?"暴君":item.role!==undefined?roles[item.role]:ConfigStore.getEnemy(item.enemy).name,
          secondsLeft: delta,
          count: 1,
        });
      }
    }
    this.waveWarnings = Array.from(grouped.values());
  }

  // Keep offsets in simulation coordinates so towers, splash and blocking use the visible positions.
  private roadPoint(path:[number,number][],i:number,offset:number):[number,number]{
    const [x,y]=path[i];
    if(i===path.length-1||!offset)return [x,y];
    const [px,py]=path[Math.max(0,i-1)], [nx,ny]=path[i+1];
    const a=Math.max(1,Math.hypot(x-px,y-py)),b=Math.max(1,Math.hypot(nx-x,ny-y));
    const dx=(x-px)/a+(nx-x)/b,dy=(y-py)/a+(ny-y)/b;
    const k=offset/Math.max(1,Math.hypot(dx,dy));
    return [x-dy*k,y+dx*k];
  }

  private spawnEnemy(enemyId: EnemyId, lane: LaneId, hpScale = 1, spawnWave = 1): void {
    const cfg = ConfigStore.getEnemy(enemyId);
    const route = this.mapData.enemyRoutes[lane]??this.mapData.enemyRoutes.left;
    const width=this.mapData.id.startsWith('keep-')?31:28;
    const options=[0,-width,width];
    const scores=[0,0,0];
    for(const other of this.enemies){
      if(other.dead||other.lane!==lane||other.waypointIndex>2)continue;
      const d=Math.sqrt(Math.max(0,(other.x-route[0][0])**2+(other.y-route[0][1])**2-(other.roadOffset??0)**2));
      if(d>105)continue;
      for(let i=0;i<3;i++)scores[i]+=Math.max(0,29-Math.abs((other.roadOffset??0)-options[i]))*(106-d);
    }
    const roadOffset=options[scores.indexOf(Math.min(...scores))]+(this.nextUid*17%9)-4;
    const [sx, sy] = this.roadPoint(route,0,roadOffset);

    this.enemies.push({
      uid: this.nextUid++,
      configId: enemyId,
      name: cfg.name,
      lane,
      waypointIndex: 1,roadOffset,
      x: sx,
      y: sy,
      spawnWave,
      hp: Math.round(cfg.maxHp * hpScale),
      maxHp: Math.round(cfg.maxHp * hpScale),
      baseSpeed: cfg.moveSpeed,
      baseAttack: cfg.attack,
      armor: cfg.armor,
      damageType: cfg.damageType,
      magicResist: cfg.magicResist,
      xpReward: cfg.xpReward,
      rewardGold: cfg.rewardGold,
      baseDamage: cfg.baseDamage,
      isBoss: cfg.isBoss,
      renderScale: cfg.renderScale,
      routeProgress: 0,
      facingRight: lane === 'left',
      animState: 'move',
      animTimer: 0,
      attackTimer: 0,
      hasteCooldownTimer: cfg.hasteCooldown ? 1.5 : 0,
      burnTimer: 0,
      burnDps: 0,
      slowTimer: 0,
      slowRatio: 0,
      freezeTimer: 0,
      poisonStacks: 0,
      poisonTickTimer: 0.5,
      darkMarkTimer: 0,
      commanderMarkTimer: 0,
      armorShredTimer: 0,
      armorShredAmount: 0,
      hasteTimer: 0,
      hasteBonus: 0,
      blockedByWallTimer: 0,
      dead: false,
      deathFadeTimer: 0,
    });
  }

  private updateNukeRadiation(dt: number): void {
    if (this.nukeRadiationTimer <= 0) {
      return;
    }
    const nukeCfg = this.balance.superweapons.nuke;
    this.nukeRadiationTimer = Math.max(0, this.nukeRadiationTimer - dt);
    this.nukeRadiationTickTimer -= dt;
    if (this.nukeRadiationTickTimer <= 0) {
      this.nukeRadiationTickTimer += nukeCfg.radiationTickInterval;
      const tickDmg = Math.round(
        nukeCfg.radiationDps * nukeCfg.radiationTickInterval,
      );
      for (const e of [...this.enemies]) {
        if (!e.dead) {
          this.applyDamageToEnemy(e, tickDmg, true, false);
        }
      }
    }
  }

  private updateZones(dt: number): void {
    const chatgptParams = ConfigStore.getHero('chatgpt').commanderSkillParams;
    const wallShred = chatgptParams.wallArmorShred ?? 0.25;
    const wallShredDur = chatgptParams.wallArmorShredDuration ?? 1.0;

    for (const z of this.zones) {
      z.remaining -= dt;
      z.tickTimer -= dt;
      const shouldTick = z.tickTimer <= 0;
      if (shouldTick) {
        z.tickTimer += 0.5;
      }

      for (const e of [...this.enemies]) {
        if (e.dead) {
          continue;
        }
        const inside =
          z.kind === 'star_lane' &&
          z.endX !== undefined &&
          z.endY !== undefined
            ? distToSegment(e.x, e.y, z.x, z.y, z.endX, z.endY) <= z.radius
            : dist(e.x, e.y, z.x, z.y) <= z.radius;

        if (!inside) {
          continue;
        }

        if (z.kind === 'shield_wall') {
          e.blockedByWallTimer = 0.2;
          e.armorShredTimer = Math.max(e.armorShredTimer, wallShredDur);
          e.armorShredAmount = Math.max(e.armorShredAmount, wallShred);
        }

        if (shouldTick && z.dps > 0) {
          this.applyDamageToEnemy(e, Math.round(z.dps * 0.5), true, false);
        }
      }
    }
    this.zones = this.zones.filter((z) => z.remaining > 0);
  }

  private updateCommander(dt: number): void {
    const cmd = this.commander;
    const cfg = ConfigStore.getHero(cmd.heroId);

    if (cmd.respawnTimer > 0) {
      cmd.respawnTimer = Math.max(0, cmd.respawnTimer - dt);
      cmd.moving = false;
      cmd.animState = 'idle';
      if (cmd.respawnTimer <= 0) {
        cmd.hp = cmd.maxHp;
        cmd.mp = cmd.maxMp;
        cmd.animState = 'idle';
        this.vfxQueue.push({
          type: 'floating_text',
          x: cmd.x,
          y: cmd.y - 46,
          text: '统领复活!',
          colorHex: '#81C784',
          important: true,
        });
      }
      return;
    }

    cmd.hp = Math.min(cmd.maxHp, cmd.hp + cfg.commanderStats.hpRegen * dt);
    const disrupted=this.run?.war(23)&&this.enemies.some(e=>e.uid%6===0&&!e.dead&&dist(e.x,e.y,cmd.x,cmd.y)<160);
    cmd.mp = Math.min(cmd.maxMp, cmd.mp + cfg.commanderStats.mpRegen * dt*(this.run?.has(30)?1.5:1)*(disrupted?.7:1));

    if (cmd.dashTimer > 0) {
      cmd.dashTimer = Math.max(0, cmd.dashTimer - dt);
    }
    if (cmd.animTimer > 0) {
      cmd.animTimer -= dt;
      if (cmd.animTimer <= 0) {
        cmd.animState = 'idle';
      }
    }

    if (cmd.moving) {
      const dx = cmd.targetX - cmd.x;
      const dy = cmd.targetY - cmd.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      const step = cfg.commanderStats.moveSpeed * dt*(this.run?.has(31)?1.35:1);
      if (d <= step) {
        cmd.x = cmd.targetX;
        cmd.y = cmd.targetY;
        cmd.moving = false;
      } else {
        cmd.x += (dx / d) * step;
        cmd.y += (dy / d) * step;
        if (cmd.animState !== 'cast' && Math.abs(dx) > Math.abs(dy) * 0.2) cmd.facingRight = dx >= 0;
      }
      return;
    }

    cmd.attackTimer -= dt;
    if (cmd.animState !== 'cast' && cmd.attackTimer <= 0) {
      const target = this.pickEnemyInRange(
        cmd.x,
        cmd.y,
        cmd.range,
        cmd.heroId === 'deepseek',
      );
      if (target) {
        cmd.attackTimer = cfg.commanderStats.attackInterval;
        cmd.facingRight = target.x >= cmd.x;
        cmd.animState = 'attack';
        cmd.animTimer = 0.32;
        cmd.mp = Math.min(cmd.maxMp, cmd.mp + cfg.commanderStats.mpGainOnAttack);
        this.performHeroAttack(
          cmd.x,
          cmd.y,
          target,
          Math.round(cmd.attack*(this.run?.has(202)?1.8:1)),
          cmd.heroId,
          1,
          {
            damageType: cfg.damageType,
            critRate: cmd.critRate+(this.run?.has(129)?.2:0),
            critDamage: cmd.critDamage+(this.run?.has(129)?.4:0),
          },
        );
      } else {
        cmd.attackTimer = 0.1;
      }
    }
  }

  private updateTowers(dt: number): void {
    const prismCfg = this.balance.prism;


    for (const tower of this.towers) {
      if(tower.squad)this.reinforce(tower,dt);
      if (tower.fireFlashTimer > 0) {
        tower.fireFlashTimer = Math.max(0, tower.fireFlashTimer - dt);
      }
      if (tower.animTimer > 0) {
        tower.animTimer -= dt;
        if (tower.animTimer <= 0) {
          tower.animState = 'idle';
        }
      }

      if (tower.facility === 'superweapon') {
        continue;
      }

      if (tower.facility === 'barracks' && tower.heroId) {
        const heroCfg = ConfigStore.getHero(tower.heroId);
        if ((tower.heroRespawnTimer ?? 0) > 0) {
          tower.heroRespawnTimer = Math.max(
            0,
            (tower.heroRespawnTimer ?? 0) - dt,
          );
          tower.animState = 'idle';
          if (tower.heroRespawnTimer <= 0) {
            tower.heroHp = tower.heroMaxHp ?? heroCfg.garrisonStats.maxHp;
            tower.heroMp = tower.heroMaxMp ?? heroCfg.garrisonStats.maxMp;
            tower.animState = 'idle';
            this.vfxQueue.push({
              type: 'floating_text',
              x: tower.guard!.x,
              y: tower.guard!.y - 46,
              text: '英雄复活!',
              colorHex: '#81C784',
              important: true,
            });
          }
          continue;
        }
        const maxHp = tower.heroMaxHp ?? heroCfg.garrisonStats.maxHp;
        const maxMp = tower.heroMaxMp ?? heroCfg.garrisonStats.maxMp;
        tower.heroHp = Math.min(
          maxHp,
          (tower.heroHp ?? maxHp) + heroCfg.garrisonStats.hpRegen * dt,
        );
        tower.heroMp = Math.min(
          maxMp,
          (tower.heroMp ?? 0) + heroCfg.garrisonStats.mpRegen * dt,
        );
      }

      tower.attackTimer = Math.max(0, tower.attackTimer - dt*(this.run?.has(36)?1.12:1)*(this.elapsedTime<this.hotUntil?1.3:1)*(this.run?.has(201)?1.45:1)*(this.run?.has(105)?1.25:1));
      if (tower.guard && tower.rally) {
        const g = tower.guard;
        const d = dist(g.x, g.y, tower.rally.x, tower.rally.y);
        if (d > 0) {
          const step = Math.min(1, 190 * dt / d);
          tower.facingRight = tower.rally.x >= g.x;
          g.x += (tower.rally.x - g.x) * step;
          g.y += (tower.rally.y - g.y) * step;
          tower.animState = 'move';
          tower.animTimer = 0;
          if (step < 1) continue;
          Object.assign(g, tower.rally);
        }
        if (tower.animState === 'move') tower.animState = 'idle';
      }
      if (tower.attackTimer > 0) continue;
      const stats = this.towerStats(tower);
      const levelMult = stats.damage;

      if (tower.facility === 'barracks' && tower.heroId) {
        const heroCfg = ConfigStore.getHero(tower.heroId);
        const range = stats.range;
        const target = this.pickEnemyInRange(
          tower.guard!.x,
          tower.guard!.y,
          range,
          Boolean(heroCfg.garrisonStats.prioritizeClosestToBase),
          tower.priority,
        );
        if (!target) {
          tower.attackTimer = 0.15;
          continue;
        }
        const maxMp = tower.heroMaxMp ?? heroCfg.garrisonStats.maxMp;
        const isEmpowered = (tower.heroMp ?? 0) >= maxMp && maxMp > 0;
        const empowerMult = isEmpowered
          ? this.balance.heroProgression.garrisonEmpoweredMultiplier
          : 1;
        if (isEmpowered) {
          tower.heroMp = 0;
          this.vfxQueue.push({
            type: 'floating_text',
            x: tower.guard!.x,
            y: tower.guard!.y - 48,
            text: '满蓝强击!',
            colorHex: '#64B5F6',
            important: true,
          });
        } else {
          tower.heroMp = Math.min(
            maxMp,
            (tower.heroMp ?? 0) + heroCfg.garrisonStats.mpGainOnAttack,
          );
        }

        tower.attackTimer = heroCfg.garrisonStats.attackInterval;
        tower.facingRight = target.x >= tower.guard!.x;
        tower.animState = 'attack';
        tower.animTimer = 0.32;
        tower.fireFlashTimer = 0.18;
        const baseAtk = tower.heroAttack ?? heroCfg.garrisonStats.attack;
        this.performHeroAttack(
          tower.guard!.x,
          tower.guard!.y,
          target,
          Math.round(baseAtk * levelMult * empowerMult),
          tower.heroId,
          tower.level,
          {
            damageType: heroCfg.damageType,
            critRate: tower.heroCritRate ?? heroCfg.garrisonStats.critRate,
            critDamage:
              tower.heroCritDamage ?? heroCfg.garrisonStats.critDamage,
            isEmpowered,
          },
        );
      } else if (tower.facility === 'prism') {
        const main=tower.prismMultiplier<=0?this.towers.find(t=>t.linkedFeeders.includes(tower.slotId)):undefined;
        if (main&&this.pickEnemyInRange(main.x,main.y,this.towerStats(main).range,true)) {
          tower.attackTimer = 0.25;
          continue;
        }
        const target = this.pickEnemyInRange(
          tower.x,
          tower.y,
          stats.range,
          true,
          tower.priority,
        );
        if (!target) {
          tower.attackTimer = 0.15;
          continue;
        }
        tower.lockCount=tower.locked===target.uid?Math.min(6,tower.lockCount!+1):0;
        tower.locked=target.uid;
        tower.attackTimer = prismCfg.attackInterval*(this.run?.has(17)?.85:1);
        tower.fireFlashTimer = 0.35;
        tower.lastTargetPos = { x: target.x, y: target.y };

        const dmg = Math.round(
          prismCfg.baseDamage*(this.run?.has(212)?1+tower.lockCount*.2:1) * (this.run?.has(2)?1.2:1) * levelMult * (tower.prismMultiplier||1) * (1 + target.armor * prismCfg.armorBonus),
        );
        this.launch(tower,target,'#70F6FF',()=>{
          const victim=target.dead?this.pickEnemyInRange(target.x,target.y,42,true):target;
          if(!victim)return;
          this.applyDamageToEnemy(victim, dmg, true);
          this.prismStrike(tower,victim,dmg);
          if(this.run?.has(228)&&this.towers.find(t=>t.facility==='prism'||t.facility==='matrix')===tower)this.blast(victim,82,dmg*.7);
  
          const feederPoints: Point2D[] = [];
          for (const fid of tower.linkedFeeders) {
            const feeder = this.getTowerAtSlot(fid);
            if (feeder) {
              feeder.fireFlashTimer = 0.35;
              feederPoints.push({ x: feeder.x, y: feeder.y });
            }
          }
          this.vfxQueue.push({
            type: 'laser',
            fromX: tower.x,
            fromY: tower.y,
            toX: victim.x,
            toY: victim.y,
            feeders: feederPoints,
            power: tower.prismMultiplier,
          });
        },1150,0,true,70);
      } else if (tower.facility === 'matrix') {
        const elCfg = ConfigStore.elements[tower.element??this.activeElement];
        const target = this.pickEnemyInRange(
          tower.x,
          tower.y,
          stats.range,
          true,
          tower.priority,
        );
        if (!target) {
          tower.attackTimer = 0.15;
          continue;
        }
        tower.attackTimer = elCfg.attackInterval;
        tower.fireFlashTimer = 0.28;
        this.launch(tower,target,elCfg.colorHex,()=>{
          const victim=target.dead?this.pickEnemyInRange(target.x,target.y,42,true):target;
          if(!victim)return;
          if(this.run?.has(228)&&this.towers.find(t=>t.facility==='prism'||t.facility==='matrix')===tower)this.blast(victim,82,elCfg.baseDamage*levelMult*.7);
          this.triggerElementMatrixAttack(
            tower.x,
            tower.y,
            victim,
            Math.round(elCfg.baseDamage * levelMult*(this.run?.has(205)?1.8:1)),
            stats,tower,
          );
        },690,30,false,65);
      }
    }
  }

  private performHeroAttack(
    originX: number,
    originY: number,
    target: EnemyInstance,
    damage: number,
    heroId: HeroId,
    level: number,
    combatOpts?: {
      damageType: DamageType;
      critRate: number;
      critDamage: number;
      isEmpowered?: boolean;
    },
  ): void {
    const cfg = ConfigStore.getHero(heroId);
    const g = cfg.garrisonStats;
    const damageType = combatOpts?.damageType ?? cfg.damageType;
    const critRate = combatOpts?.critRate ?? g.critRate;
    const critDamage = combatOpts?.critDamage ?? g.critDamage;

    if (heroId === 'chatgpt') {
      this.launch({x:originX,y:originY},target,cfg.colorHex,()=>{
        if(target.dead)return;
        target.armorShredTimer = Math.max(
          target.armorShredTimer,
          g.armorShredDuration ?? 4.0,
        );
        target.armorShredAmount = Math.max(
          target.armorShredAmount,
          g.armorShred ?? 0.3,
        );
        this.applyDamageToEnemy(target, damage, false, true, {
          damageType,
          critRate,
          critDamage,
        });
        this.vfxQueue.push({
          type: 'ring_burst',
          x: target.x,
          y: target.y,
          radius: 42,
          colorHex: cfg.colorHex,
        });
      },630,12);
      return;
    }

    if (heroId === 'gemini') {
      const dx = target.x - originX;
      const dy = target.y - originY;
      const len = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      const beamLen = g.range + (g.beamExtraRange ?? 40);
      const hitRadius = g.beamHitRadius ?? 36;
      const ex = originX + (dx / len) * beamLen;
      const ey = originY + (dy / len) * beamLen;

      this.launch({x:originX,y:originY},{x:ex,y:ey},cfg.colorHex,()=>{
        let hits = 0;
        for (const e of [...this.enemies]) {
          if (
            !e.dead &&
            distToSegment(e.x, e.y, originX, originY, ex, ey) <= hitRadius
          ) {
            this.applyDamageToEnemy(e, damage, true, true, {
              damageType,
              critRate,
              critDamage,
            });
            hits++;
            if (hits >= (g.pierceCount ?? 4) + level - 1) {
              break;
            }
          }
        }
        this.vfxQueue.push({
          type: 'chain_lightning',
          points: [
            { x: originX, y: originY },
            { x: ex, y: ey },
          ],
          colorHex: cfg.colorHex,
        });
      },1150,0,true);
      return;
    }

    const kind =
      heroId === 'claude' ? 'cannon' : heroId === 'doubao' ? 'frost' : 'bolt';
    const isCrit = critRate > 0 && this.rng() < critRate;
    const finalRawDamage = isCrit ? Math.round(damage * critDamage) : damage;
    this.projectiles.push({
      uid: this.nextUid++,
      kind,
      x: originX,
      y: originY,
      targetX: target.x,
      targetY: target.y,
      targetUid: target.uid,
      speed: g.projectileSpeed ?? 520,
      damage: finalRawDamage,
      damageType,
      isCrit,
      splashRadius: g.splashRadius,
      slowRatio: g.slowRatio,
      slowDuration: g.slowDuration,
      colorHex: cfg.colorHex,
      done: false,
    });
  }

  private triggerElementMatrixAttack(
    originX: number,
    originY: number,
    primary: EnemyInstance,
    damage: number,
    stats: ReturnType<GameState['towerStats']>,tower:TowerInstance,
  ): void {
    const el = tower.element??this.activeElement;
    const r=this.run;
    tower.shots=(tower.shots||0)+1;
    if(r?.has(218)){
      if(el!=='poison')primary.poisonStacks++;else primary.darkMarkTimer=4;
    }
    if(el==='dark'&&r?.has(123)&&tower.shots%5===0){
      for(const a of this.enemies)if(!a.dead&&!a.isBoss&&dist(a.x,a.y,primary.x,primary.y)<135&&a.lane===primary.lane){
        a.x=primary.x;a.y=primary.y;a.waypointIndex=primary.waypointIndex;
      }
    }
    if(tower.level>=3&&primary.element&&primary.element!==el&&(primary.reactionAt??0)<=this.elapsedTime){
      primary.reactionAt=this.elapsedTime+(r?.has(124)?1.5:2);
      const pair=[el,primary.element];
      this.aura(primary,105,'#FBD784','元素反应');
      for(const a of this.enemies)if(!a.dead&&dist(a.x,a.y,primary.x,primary.y)<105){
        if(pair.includes('ice')&&!a.isBoss)a.freezeTimer=.65;
        if(pair.includes('dark'))a.darkMarkTimer=3;
        if(pair.includes('poison'))a.poisonStacks++;
        this.applyDamageToEnemy(a,damage*(r?.has(124)?1.6:1)*(pair.includes('fire')?1:.5),true,false);
      }
    }
    primary.element=el;
    const elCfg = ConfigStore.elements[el];
    const elBal = this.balance.elements;

    switch (el) {
      case 'fire': {
        const p = elBal.fire;
        for (const e of [...this.enemies]) {
          if (!e.dead && dist(e.x, e.y, primary.x, primary.y) <= stats.radius) {
            e.burnTimer = Math.max(e.burnTimer, p.burnDuration);
            e.burnDps = Math.max(e.burnDps, p.burnDps*(r?.has(20)?1.4:1));
            this.applyDamageToEnemy(e, damage, true);
          }
        }
        this.vfxQueue.push({
          type: 'ring_burst',
          style: el,
          x: primary.x,
          y: primary.y,
          radius: stats.radius,
          colorHex: elCfg.colorHex,
        });
        break;
      }
      case 'ice': {
        const p = elBal.ice;
        for (const e of [...this.enemies]) {
          if (!e.dead && dist(e.x, e.y, primary.x, primary.y) <= stats.radius) {
            e.slowTimer = Math.max(e.slowTimer, p.slowDuration*(r?.has(21)?1.4:1));
            e.slowRatio = Math.max(e.slowRatio, p.slowRatio);
            e.burnTimer = Math.max(e.burnTimer, p.frostDotDuration);
            e.burnDps = Math.max(e.burnDps, p.frostDotDps);
            this.applyDamageToEnemy(e, damage, true);
          }
        }
        this.vfxQueue.push({
          type: 'ring_burst',
          style: el,
          x: primary.x,
          y: primary.y,
          radius: stats.radius,
          colorHex: elCfg.colorHex,
        });
        break;
      }
      case 'electric': {
        const p = elBal.electric;
        const seen=new Set<number>();
        const arc=(curr:EnemyInstance,power:number,hop:number)=>{
          if(curr.dead)return;
          seen.add(curr.uid);
          if(r?.has(216)&&++this.lightningHits%20===0)this.blast(curr,120,120,'#6BDFFF');
          this.applyDamageToEnemy(curr,power,true);
          if(hop+1>=stats.jumps)return;
          let next:EnemyInstance|undefined,best=stats.jumpRange;
          for(const a of this.enemies){
            if(a.dead||seen.has(a.uid))continue;
            const d=dist(curr.x,curr.y,a.x,a.y);
            if(d<best){best=d;next=a;}
          }
          const dest=next;
          if(dest)this.launch(curr,dest,elCfg.colorHex,()=>arc(dest,Math.max(p.minJumpDamage,Math.round(power*p.damageDecay)),hop+1),1350,0,true,0);
        };
        arc(primary,damage,0);
        break;
      }
      case 'poison': {
        const p = elBal.poison;
        for (const e of [...this.enemies]) {
          if (!e.dead && dist(e.x, e.y, primary.x, primary.y) <= stats.radius) {
            e.poisonStacks += 1;
            this.applyDamageToEnemy(e, damage, true);
          }
        }
        this.vfxQueue.push({
          type: 'ring_burst',
          style: el,
          x: primary.x,
          y: primary.y,
          radius: stats.radius,
          colorHex: elCfg.colorHex,
        });
        break;
      }
      case 'dark': {
        const p = elBal.dark;
        for (const e of [...this.enemies]) {
          if (!e.dead && dist(e.x, e.y, primary.x, primary.y) <= stats.radius) {
            e.darkMarkTimer = Math.max(e.darkMarkTimer, p.markDuration);
            this.applyDamageToEnemy(e, damage, true);
          }
        }
        this.vfxQueue.push({
          type: 'ring_burst',
          style: el,
          x: primary.x,
          y: primary.y,
          radius: stats.radius,
          colorHex: elCfg.colorHex,
        });
        break;
      }
    }
  }

  private updateProjectiles(dt: number): void {
    for (const p of this.projectiles) {
      if (p.done) {
        continue;
      }
      if (p.targetUid !== undefined) {
        const target = this.enemies.find(
          (e) => e.uid === p.targetUid && !e.dead,
        );
        if (target) {
          p.targetX = target.x;
          p.targetY = target.y;
        }
      }

      const dx = p.targetX - p.x;
      const dy = p.targetY - p.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      const step = p.speed * dt;

      if (d <= step + 8) {
        p.x = p.targetX;
        p.y = p.targetY;
        p.done = true;
        this.vfxQueue.push({type:'ring_burst',x:p.x,y:p.y,radius:19,colorHex:p.colorHex});

        if (p.splashRadius && p.splashRadius > 0) {
          for (const e of [...this.enemies]) {
            if (!e.dead && dist(e.x, e.y, p.x, p.y) <= p.splashRadius) {
              if (p.slowRatio && p.slowDuration) {
                e.slowTimer = Math.max(e.slowTimer, p.slowDuration);
                e.slowRatio = Math.max(e.slowRatio, p.slowRatio);
              }
              this.applyDamageToEnemy(e, p.damage, false, true, {
                damageType: p.damageType,
                isCritOverride: p.isCrit,
              });
            }
          }
          this.vfxQueue.push({
            type: 'ring_burst',
            x: p.x,
            y: p.y,
            radius: p.splashRadius,
            colorHex: p.colorHex,
          });
        } else {
          const hit =
            this.enemies.find((e) => e.uid === p.targetUid && !e.dead) ??
            this.pickEnemyInRange(p.x, p.y, 48, true);
          if (hit) {
            this.applyDamageToEnemy(hit, p.damage, false, true, {
              damageType: p.damageType,
              isCritOverride: p.isCrit,
            });
          }
        }
      } else {
        p.x += (dx / d) * step;
        p.y += (dy / d) * step;
      }
    }
    this.projectiles = this.projectiles.filter((p) => !p.done);
  }

  private updateAllies(dt: number): void {
    for (const ally of this.allies) {
      if (ally.dead) {
        continue;
      }
      if(ally.post){
        const d=dist(ally.x,ally.y,ally.post.x,ally.post.y);
        if(d>3){
          const f=Math.min(1,ally.moveSpeed*dt/d);
          ally.facingRight=ally.post.x>=ally.x;ally.x+=(ally.post.x-ally.x)*f;ally.y+=(ally.post.y-ally.y)*f;
          ally.animState='move';continue;
        }
        if(ally.animState==='move')ally.animState='idle';
      }else ally.lifeTimer-=dt;
      if (!ally.post&&ally.lifeTimer <= 0) {
        ally.dead = true;
        continue;
      }
      if (ally.animTimer > 0) {
        ally.animTimer -= dt;
        if (ally.animTimer <= 0) {
          ally.animState = 'idle';
        }
      }
      if (ally.attackTimer > 0) {
        ally.attackTimer -= dt;
      }

      if(ally.job===7){
        if(ally.attackTimer<=0){
          const patient=this.allies.find(a=>!a.dead&&a.hp<a.maxHp&&dist(a.x,a.y,ally.x,ally.y)<170);
          if(patient){patient.hp=Math.min(patient.maxHp,patient.hp+ally.attack);ally.attackTimer=1.5;}
        }
        continue;
      }
      const target = ally.post?this.pickEnemyInRange(ally.x,ally.y,ally.attackRange,false,this.getTowerAtSlot(ally.slot!)?.priority):this.pickNearestEnemy(ally.x, ally.y);
      if (!target) {
        ally.animState = 'idle';
        continue;
      }

      const d = dist(ally.x, ally.y, target.x, target.y);
      ally.facingRight = target.x >= ally.x;

      if (d <= ally.attackRange) {
        if (ally.attackTimer <= 0) {
          const r=this.run;
          const low=r?.has(113)&&ally.hp<ally.maxHp*.4;
          const near=r?.has(131)&&dist(ally.x,ally.y,this.commander.x,this.commander.y)<260;
          ally.attackTimer = ally.attackInterval/(r?.has(36)?1.12:1)/(near?1.3:1)/(low?1.5:1)/(r?.has(115)&&this.elapsedTime-this.readyAt<12?1.3:1);
          if(low)ally.hp=Math.min(ally.maxHp,ally.hp+ally.attack*.2);
          ally.strikes=(ally.strikes||0)+1;
          ally.animState='attack';ally.animTimer=.3;
          const strike=()=>{
            if(target.dead)return;
            if(ally.job===3&&r?.has(110))this.applyDamageToEnemy(target,ally.attack*.65,false);
            if(ally.job===3&&r?.has(210)&&ally.strikes%5===0)this.blast(target,115,ally.attack*2);
            if((ally.job===5||ally.job===6)&&r?.has(114)&&ally.strikes%4===0)this.applyDamageToEnemy(target,ally.attack,true);
            if(ally.kind==='super_giant'&&r?.has(127))this.blast(target,95,ally.attack*.45);
  
            if(this.run?.war(20)&&ally.attackRange<100&&target.uid%3===0&&this.elapsedTime>=(target.reflectAt??0)){
              target.reflectAt=this.elapsedTime+2;ally.hp-=target.baseAttack;
              if(ally.hp<=0)ally.dead=true;
            }
            if(ally.job===6){target.slowTimer=1;target.slowRatio=Math.max(.35,target.slowRatio);}
            if(ally.job===5)for(const e of this.enemies)if(e!==target&&!e.dead&&dist(target.x,target.y,e.x,e.y)<60)this.applyDamageToEnemy(e,ally.attack*.6,true,false);
            this.applyDamageToEnemy(target, ally.attack, ally.job===4||ally.job===5||ally.job===6);
          };
          const tint=ally.job===5?'#FF832B':ally.job===6?'#60DBFF':ally.job===7?'#65FFAE':'#FFDA7A';
          if(ally.attackRange>=100)this.launch(ally,target,tint,strike,ally.job===4?800:590,ally.job===3?23:9);
          else strike();
        }
      } else {
        const dx = target.x - ally.x;
        const dy = target.y - ally.y;
        const travel = Math.min(d - ally.attackRange, ally.moveSpeed * dt);
        ally.x += (dx / d) * travel;
        ally.y += (dy / d) * travel;
        ally.animState = 'move';
      }
    }
    this.allies = this.allies.filter((a) => !a.dead);
  }

  private updateEnemies(dt: number): void {
    let blocks = this.commander.heroId === 'chatgpt' ? 5 : 3;
    const poisonPct = this.balance.elements.poison.percentMaxHpPerSecPerStack*(this.run?.has(23)?1.35:1);
    const minSpd = this.balance.combat.minEnemySpeedMultiplier;
    const maxSpd = this.balance.combat.maxEnemySpeedMultiplier;

    for (const e of [...this.enemies]) {
      if (e.dead) {
        e.deathFadeTimer -= dt;
        continue;
      }

      if (e.animTimer > 0) {
        e.animTimer -= dt;
        if (e.animTimer <= 0) {
          e.animState = 'move';
        }
      }
      if (e.slowTimer > 0) {
        e.slowTimer = Math.max(0, e.slowTimer - dt);
        if (e.slowTimer === 0) e.slowRatio = 0;
      }
      if (e.freezeTimer > 0) {
        e.freezeTimer = Math.max(0, e.freezeTimer - dt);
      }
      if (e.darkMarkTimer > 0) {
        e.darkMarkTimer = Math.max(0, e.darkMarkTimer - dt);
      }
      if (e.commanderMarkTimer > 0) {
        e.commanderMarkTimer = Math.max(0, e.commanderMarkTimer - dt);
      }
      if (e.armorShredTimer > 0) {
        e.armorShredTimer = Math.max(0, e.armorShredTimer - dt);
        if (e.armorShredTimer === 0) e.armorShredAmount = 0;
      }
      if (e.hasteTimer > 0) {
        e.hasteTimer = Math.max(0, e.hasteTimer - dt);
        if (e.hasteTimer === 0) e.hasteBonus = 0;
      }
      if (e.blockedByWallTimer > 0) {
        e.blockedByWallTimer = Math.max(0, e.blockedByWallTimer - dt);
      }

      if (e.burnTimer > 0) {
        e.burnTimer = Math.max(0, e.burnTimer - dt);
        e.hp -= e.burnDps * dt;
        if (e.hp <= 0) {
          this.killEnemy(e);
          continue;
        }
      }

      if (e.poisonStacks > 0) {
        e.poisonTickTimer -= dt;
        if (e.poisonTickTimer <= 0) {
          e.poisonTickTimer += 1.0;
          const poisonDmg = Math.max(
            1,
            Math.round(e.maxHp * poisonPct * e.poisonStacks),
          );
          this.applyDamageToEnemy(e, poisonDmg, true, false);
          if (e.dead) {
            continue;
          }
        }
      }

      if(this.run){this.enemyAction(e);if(e.dead)continue;}
      const cfg = ConfigStore.getEnemy(e.configId);
      if (cfg.hasteCooldown && (!this.run||e.role===4) && e.freezeTimer <= 0) {
        e.hasteCooldownTimer -= dt;
        if (e.hasteCooldownTimer <= 0) {
          e.hasteCooldownTimer = cfg.hasteCooldown;
          e.animState = 'attack';
          e.animTimer = 0.45;
          const r = cfg.hasteRadius ?? 170;
          for (const allyEnemy of this.enemies) {
            if (!allyEnemy.dead && dist(e.x, e.y, allyEnemy.x, allyEnemy.y) <= r) {
              allyEnemy.hasteTimer = Math.max(
                allyEnemy.hasteTimer,
                cfg.hasteDuration ?? 3.5,
              );
              allyEnemy.hasteBonus = Math.max(
                allyEnemy.hasteBonus,
                cfg.hasteBonus ?? 0.35,
              );
            }
          }
          this.vfxQueue.push({
            type: 'ring_burst',
            x: e.x,
            y: e.y,
            radius: r,
            colorHex: '#CE93D8',
            label: '萨满急行',
          });
        }
      }

      if (e.freezeTimer > 0) {
        continue;
      }

      if (e.attackTimer > 0) {
        e.attackTimer -= dt;
      }
      const ranged=e.role===3||e.role===12||cfg.attackRange>=100;
      const reach=e.role===3?190:e.role===12?215:cfg.attackRange;
      const blockingAlly = this.allies.find(
        (a) => !a.dead && dist(e.x, e.y, a.x, a.y) <= reach,
      );
      if (blockingAlly) {
        e.facingRight = blockingAlly.x >= e.x;
        if (e.attackTimer <= 0) {
          this.cue('attack'+(e.isBoss?15:e.role??0));
          e.attackTimer = cfg.attackInterval/(this.run?.war(5)?1.15:1);
          e.animState = 'attack';
          e.animTimer = 0.35;
          const dmg = calculateDamage(
            e.baseAttack,
            {
              damageType: e.damageType,
              armor: blockingAlly.armor,
              armorShred: 0,
              magicResist: 0,
              darkMarked: false,
              commanderMarked: false,
            },
            this.balance,
          );
          const hit=()=>{
            if(blockingAlly.dead||!this.allies.includes(blockingAlly))return;
            blockingAlly.hp -= dmg;
            if (blockingAlly.hp <= 0) {
              blockingAlly.dead = true;
            }
          };
          if(ranged)this.launch(e,blockingAlly,'#FF7961',hit,485,18);else hit();
        }
        continue;
      }

      if (
        blocks > 0 && this.commander.respawnTimer <= 0 &&
        dist(e.x, e.y, this.commander.x, this.commander.y) <=
          reach + 14
      ) {
        blocks--;
        e.facingRight = this.commander.x >= e.x;
        if (e.attackTimer <= 0) {
          this.cue('attack'+(e.isBoss?15:e.role??0));
          e.attackTimer = cfg.attackInterval/(this.run?.war(5)?1.15:1);
          e.animState = 'attack';
          e.animTimer = 0.35;
          const dmgRes = calculateDamageDetailed(
            e.baseAttack,
            {
              damageType: e.damageType,
              armor: this.commander.armor,
              armorShred: 0,
              magicResist: this.commander.magicResist,
              darkMarked: false,
              commanderMarked: false,
            },
            this.balance,
            this.rng,
          );
          const hit=()=>{
            if(this.commander.respawnTimer>0)return;
            this.commander.hp = Math.max(0, this.commander.hp - dmgRes.damage);
            this.vfxQueue.push({
              type: 'floating_text',
              x: this.commander.x,
              y: this.commander.y - 34,
              text: `-${dmgRes.damage}`,
              colorHex: '#EF5350',
            });
            if (this.commander.hp <= 0) {
              this.commander.hp = 0;
              this.commander.moving = false;
              this.commander.animState = 'idle';
              this.commander.respawnTimer =
                this.balance.heroProgression.commanderRespawnSeconds;
              this.vfxQueue.push({
                type: 'floating_text',
                x: this.commander.x,
                y: this.commander.y - 48,
                text: '统领阵亡!',
                colorHex: '#FF5252',
                important: true,
              });
            }
          };
          if(ranged)this.launch(e,this.commander,'#FF7961',hit,485,18);else hit();
        }
        continue;
      }

      if (e.attackTimer <= 0) {
        const targetBarracks = this.towers.find(
          (t) =>
            t.facility === 'barracks' &&
            t.heroId &&
            (t.heroRespawnTimer ?? 0) <= 0 &&
            (t.heroHp ?? 0) > 0 &&
            dist(e.x, e.y, t.guard!.x, t.guard!.y) <= reach + 18,
        );
        if (targetBarracks) {
          this.cue('attack'+(e.isBoss?15:e.role??0));
          e.attackTimer = cfg.attackInterval/(this.run?.war(5)?1.15:1);
          e.animState = 'attack';
          e.animTimer = 0.35;
          const dmgRes = calculateDamageDetailed(
            e.baseAttack,
            {
              damageType: e.damageType,
              armor: targetBarracks.heroArmor ?? 0,
              armorShred: 0,
              magicResist: targetBarracks.heroMagicResist ?? 0,
              darkMarked: false,
              commanderMarked: false,
            },
            this.balance,
            this.rng,
          );
          const hit=()=>{
            if(!this.towers.includes(targetBarracks)||targetBarracks.heroRespawnTimer)return;
            targetBarracks.heroHp = Math.max(
              0,
              (targetBarracks.heroHp ?? 0) - dmgRes.damage,
            );
            this.vfxQueue.push({
              type: 'floating_text',
              x: targetBarracks.guard!.x,
              y: targetBarracks.guard!.y - 34,
              text: `-${dmgRes.damage}`,
              colorHex: '#EF5350',
            });
            if (targetBarracks.heroHp <= 0) {
              targetBarracks.heroHp = 0;
              targetBarracks.animState = 'idle';
              targetBarracks.heroRespawnTimer =
                this.towerStats(targetBarracks).respawn;
              this.vfxQueue.push({
                type: 'floating_text',
                x: targetBarracks.guard!.x,
                y: targetBarracks.guard!.y - 48,
                text: '英雄阵亡!',
                colorHex: '#FF5252',
                important: true,
              });
            }
          };
          if(ranged)this.launch(e,targetBarracks.guard!,'#FF7961',hit,485,18);else hit();
        }
      }

      if (e.blockedByWallTimer > 0) {
        continue;
      }

      const route = this.mapData.enemyRoutes[e.lane]??this.mapData.enemyRoutes.left;
      // Re-evaluate nearby traffic at low frequency. Sidestep slower or blocked units.
      const index=e.waypointIndex;
      if(index<route.length&&e.baseSpeed>0&&this.elapsedTime>=(e.shiftAt??0)){
        e.shiftAt=this.elapsedTime+.19+(e.uid%7)*.018;
        const [ax,ay]=route[index-1],[bx,by]=route[index];
        const len=Math.max(1,Math.hypot(bx-ax,by-ay)),ux=(bx-ax)/len,uy=(by-ay)/len;
        const width=this.mapData.id.startsWith('keep-')?31:28;
        const current=e.roadOffset??0;
        const choices=[current,-width,0,width],cost=[0,8,5,8];
        for(const a of this.enemies){
          if(a===e||a.dead||Math.abs(a.x-e.x)>75||Math.abs(a.y-e.y)>75)continue;
          const dx=a.x-e.x,dy=a.y-e.y,front=dx*ux+dy*uy;
          if(front>52||front< -12||front<2&&a.uid>e.uid)continue;
          const lateral=(a.y-ay)*ux-(a.x-ax)*uy;
          for(let n=0;n<4;n++)cost[n]+=Math.max(0,30-Math.abs(lateral-choices[n]))*(1-front/60);
        }
        const aim=choices[cost.indexOf(Math.min(...cost))];
        const delta=clamp(aim-current,-12,12);
        e.roadOffset=current+delta;
      }
      const speedMult = clamp(1 - e.slowRatio + e.hasteBonus, minSpd, maxSpd);
      let remainingMove = e.baseSpeed * speedMult * dt;

      while (remainingMove > 0 && e.waypointIndex < route.length) {
        const [wx, wy] = this.roadPoint(route,e.waypointIndex,e.roadOffset??0);
        // On long straights steer toward the desired lateral position without snapping.
        const [px,py]=route[e.waypointIndex-1], [qx,qy]=route[e.waypointIndex];
        const len=Math.max(1,Math.hypot(qx-px,qy-py));
        if(len>100&&dist(e.x,e.y,wx,wy)>55){
          const ux=(qx-px)/len,uy=(qy-py)/len;
          const side=(e.y-py)*ux-(e.x-px)*uy;
          const drift=clamp((e.roadOffset??0)-side,-remainingMove*.7,remainingMove*.7);
          e.x-=uy*drift;e.y+=ux*drift;
        }
        const dx = wx - e.x;
        const dy = wy - e.y;
        const segDist = Math.sqrt(dx * dx + dy * dy);
        if (Math.abs(dx) > 1) {
          e.facingRight = dx >= 0;
        }
        if (segDist <= remainingMove) {
          e.x = wx;
          e.y = wy;
          remainingMove -= segDist;
          e.waypointIndex += 1;
        } else {
          e.x += (dx / segDist) * remainingMove;
          e.y += (dy / segDist) * remainingMove;
          remainingMove = 0;
        }
      }

      const i = e.waypointIndex;
      if (i >= route.length) {
        e.routeProgress = 1;
      } else {
        const [ax, ay] = this.roadPoint(route,i-1,e.roadOffset??0);
        const [bx, by] = this.roadPoint(route,i,e.roadOffset??0);
        const fraction = 1 - dist(e.x, e.y, bx, by) / Math.max(1, dist(ax, ay, bx, by));
        e.routeProgress = (i - 1 + fraction) / (route.length - 1);
      }

      if (
        e.waypointIndex >= route.length ||
        dist(e.x, e.y, this.mapData.base.x, this.mapData.base.y) <=
          this.mapData.base.radius * 0.65
      ) {
        this.wounded=true;this.cue('base',4);
        this.baseHp = Math.max(0, this.baseHp - e.baseDamage);
        if(!this.baseHp&&this.run?.insurance){
          this.run.insurance=false;this.baseHp=Math.ceil(this.baseMaxHp/2);
          this.enemies.forEach(a=>{if(!a.elite&&!a.isBoss)a.freezeTimer=5;});
        }
        if (!this.firstBreach) {
          this.firstBreach = {
            wave: e.spawnWave,
            lane: e.lane,
            enemyId: e.configId,
            enemyName: e.name,
          };
        }
        this.vfxQueue.push({
          type: 'floating_text',
          x: this.mapData.base.x,
          y: this.mapData.base.y - 30,
          text: `基地 -${e.baseDamage}`,
          colorHex: '#FF5252',
          important: true,
        });
        e.dead = true;
        e.deathFadeTimer = 0;
      }
    }

    this.enemies = this.enemies.filter(
      (e) => !e.dead || e.deathFadeTimer > 0,
    );
  }

  public applyDamageToEnemy(
    enemy: EnemyInstance,
    rawDamage: number,
    ignoreArmor: boolean,
    showText: boolean = true,
    opts?: {
      damageType?: DamageType;
      critRate?: number;
      critDamage?: number;
      isCritOverride?: boolean;
    },
  ): number {
    if (enemy.dead) {
      return 0;
    }
    const useOverride = opts?.isCritOverride !== undefined;
    const result = calculateDamageDetailed(
      rawDamage,
      {
        damageType: opts?.damageType ?? 'physical',
        armor: enemy.armor,
        armorShred: enemy.armorShredAmount,
        magicResist: enemy.magicResist,
        darkMarked: enemy.darkMarkTimer > 0,
        commanderMarked: enemy.commanderMarkTimer > 0,
        ignoreArmor,
        critRate: useOverride ? 0 : opts?.critRate,
        critDamage: opts?.critDamage,
      },
      this.balance,
      this.rng,
    );
    const r=this.run;
    const protectedAlly=r?.war(15)&&!enemy.elite&&this.enemies.some(a=>a.elite&&!a.dead&&dist(enemy.x,enemy.y,a.x,a.y)<150);
    let finalDmg = Math.round(result.damage*(r?.war(22)&&enemy.role===2?.8:1)*(r?.has(5)?1.12:1)*(r?.has(104)&&(enemy.elite||enemy.isBoss)?1.25:1)*
      (protectedAlly?.85:1)*(1+(r?.trained??0)*.05));
    if(r?.war(33)&&enemy.link!==undefined){
      const others=this.enemies.filter(e=>e!==enemy&&!e.dead&&e.link===enemy.link);
      const share=Math.floor(finalDmg*.3/Math.max(1,others.length));
      for(const a of others){
        const amount=Math.min(share,Math.max(0,a.hp-1));
        a.hp-=amount;finalDmg-=amount;
      }
    }
    enemy.lastHit=this.elapsedTime;
    const isCrit = useOverride ? Boolean(opts?.isCritOverride) : result.isCrit;
    if(r?.has(24)&&enemy.darkMarkTimer>0)finalDmg=Math.round(finalDmg*1.1);
    if(r?.has(38)&&enemy.commanderMarkTimer>0)finalDmg=Math.round(finalDmg*1.2);
    enemy.hp -= finalDmg;
    if(r?.has(137)&&!enemy.elite&&!enemy.isBoss&&enemy.hp<enemy.maxHp*.12)enemy.hp=0;
    if(showText)this.cue(enemy.armor>.25?'armor':'impact');
    if (enemy.animState !== 'down' && enemy.animState !== 'attack') {
      enemy.animState = 'hit';
      enemy.animTimer = 0.18;
    }

    const isCritOrKey =
      isCrit ||
      finalDmg >= this.balance.combat.critDamageTextThreshold ||
      enemy.commanderMarkTimer > 0 ||
      enemy.darkMarkTimer > 0 ||
      enemy.isBoss;
    if (showText && (isCritOrKey || enemy.hp <= 0)) {
      this.vfxQueue.push({
        type: 'floating_text',
        x: enemy.x + (this.rng() - 0.5) * 16,
        y: enemy.y - 28,
        text: isCrit ? `暴击 -${finalDmg}!` : `-${finalDmg}`,
        colorHex: isCrit
          ? '#FFB300'
          : enemy.commanderMarkTimer > 0
            ? '#FFD54F'
            : '#FFFFFF',
        important: isCritOrKey,
      });
    }

    if (enemy.hp <= 0) {
      this.killEnemy(enemy);
    }
    return finalDmg;
  }

  private killEnemy(enemy: EnemyInstance): void {
    if (enemy.dead) {
      return;
    }
    enemy.hp = 0;
    enemy.dead = true;
    enemy.animState = 'down';
    enemy.deathFadeTimer = 0.45;
    const r=this.run;
    if(r){
      r.kills++;this.cue('death');
      if(!enemy.summoned){
        this.waveKills++;
        if(r.has(207)&&this.waveKills<=120&&this.waveKills%20===0)this.gold+=12;
        if(r.has(130)&&this.commander.respawnTimer<=0)this.commander.hp=Math.min(this.commander.maxHp,this.commander.hp+this.commander.maxHp*.02);
        if(enemy.elite&&r.has(10))enemy.rewardGold=Math.round(enemy.rewardGold*1.6);
        const eliteBonus=enemy.elite&&r.has(109);
        if(eliteBonus){enemy.rewardGold+=40;this.commander.skillCooldownTimer=Math.max(0,this.commander.skillCooldownTimer-2);}
        this.superweaponCooldown=Math.max(0,this.superweaponCooldown-(eliteBonus?2:0)-(r.has(128)&&this.waveKills%30===0?3:0));
        if(eliteBonus||r.has(135)&&this.waveKills%40===0)r.techCd=r.techCd.map(cd=>Math.max(0,cd-(eliteBonus?2:3)));
        if(r.has(139)&&this.waveKills%50===0)this.hotUntil=this.elapsedTime+8;
        if(!enemy.elite&&!enemy.isBoss&&(r.has(227)||r.has(138)&&this.rng()<.25))this.blast(enemy,78,enemy.maxHp*.35);
        if(enemy.burnTimer>0&&r.has(214)&&++this.fireKills%30===0)this.blast(this.enemies.find(a=>!a.dead)??enemy,145,300);
        if(enemy.poisonStacks>=3&&r.has(217))this.blast(enemy,90,130,'#9AED64');
        if(enemy.freezeTimer>0&&r.has(120))this.blast(enemy,90,110,'#72CFFD');
        if(r.has(119)||r.has(122))for(const a of this.enemies)if(!a.dead&&dist(a.x,a.y,enemy.x,enemy.y)<105){
          if(r.has(119)&&enemy.burnTimer>0){a.burnTimer=3;a.burnDps=Math.max(16,a.burnDps);}
          if(r.has(122))a.poisonStacks=Math.min(40,a.poisonStacks+Math.floor(enemy.poisonStacks*.5));
        }
      }
      if(!enemy.summoned&&!enemy.elite&&!enemy.isBoss){
        const copies=r.war(12)&&enemy.uid%7===0?2:r.war(18)&&enemy.uid%7===0||r.war(28)&&enemy.uid%5===0?1:0;
        for(let i=0;i<copies;i++)this.pending.push({role:0,time:0,right:enemy.lane==='right',extra:true});
      }
      if(enemy.elite&&r.war(16))for(const e of this.enemies)if(dist(e.x,e.y,enemy.x,enemy.y)<150){e.hasteTimer=5;e.hasteBonus=.25;}
    }
    if(enemy.summoned)return;
    this.gold += enemy.rewardGold;
    this.vfxQueue.push({
      type: 'floating_text',
      x: enemy.x,
      y: enemy.y - 42,
      text: `+${enemy.rewardGold}G`,
      colorHex: '#FFE082',
    });

    const prog = this.balance.heroProgression;
    const cmdDist = dist(enemy.x, enemy.y, this.commander.x, this.commander.y);
    const cmdXp =
      this.commander.respawnTimer <= 0 && cmdDist <= prog.killXpShareRadius
        ? enemy.xpReward
        : Math.round(enemy.xpReward * prog.commanderGlobalXpShare);
    this.grantCommanderXp(Math.round(cmdXp*(r?.has(28)?1.4:1)));

    for (const tower of this.towers) {
      if (
        tower.facility === 'barracks' &&
        tower.heroId &&
        dist(enemy.x, enemy.y, tower.guard!.x, tower.guard!.y) <= prog.killXpShareRadius
      ) {
        this.grantTowerHeroXp(tower, enemy.xpReward);
      }
    }
  }

  private grantCommanderXp(amount: number): void {
    const prog = this.balance.heroProgression;
    const cmd = this.commander;
    if (amount <= 0 || cmd.level >= prog.maxLevel) {
      return;
    }
    cmd.xp += amount;
    const growth = ConfigStore.getHero(cmd.heroId).growthPerLevel;
    while (
      cmd.level < prog.maxLevel &&
      cmd.xpToNext > 0 &&
      cmd.xp >= cmd.xpToNext
    ) {
      cmd.xp -= cmd.xpToNext;
      cmd.level += 1;
      cmd.xpToNext = xpRequiredForLevel(cmd.level, prog);
      cmd.maxHp += growth.maxHp;
      cmd.hp = Math.min(
        cmd.maxHp,
        cmd.hp + growth.maxHp + Math.round(cmd.maxHp * 0.25),
      );
      cmd.maxMp += growth.maxMp;
      cmd.mp = Math.min(
        cmd.maxMp,
        cmd.mp + growth.maxMp + Math.round(cmd.maxMp * 0.25),
      );
      cmd.attack += growth.attack;
      cmd.armor = Math.min(
        this.balance.combat.maxEffectiveArmor,
        cmd.armor + growth.armor,
      );
      cmd.magicResist = Math.min(
        this.balance.combat.maxEffectiveMagicResist,
        cmd.magicResist + growth.magicResist,
      );
      cmd.critRate = Math.min(1, cmd.critRate + growth.critRate);
      cmd.range += growth.range;
      this.vfxQueue.push({
        type: 'floating_text',
        x: cmd.x,
        y: cmd.y - 54,
        text: `升级 Lv.${cmd.level}!`,
        colorHex: '#FFE082',
        important: true,
      });
    }
    if (cmd.level >= prog.maxLevel) {
      cmd.xp = 0;
      cmd.xpToNext = 0;
    }
  }

  private grantTowerHeroXp(tower: TowerInstance, amount: number): void {
    if (tower.facility !== 'barracks' || !tower.heroId || amount <= 0) {
      return;
    }
    const prog = this.balance.heroProgression;
    const level = tower.heroLevel ?? 1;
    if (level >= prog.maxLevel) {
      return;
    }
    let heroXp = (tower.heroXp ?? 0) + amount;
    let heroLevel = level;
    let xpToNext = tower.heroXpToNext ?? xpRequiredForLevel(heroLevel, prog);
    const growth = ConfigStore.getHero(tower.heroId).growthPerLevel;

    while (heroLevel < prog.maxLevel && xpToNext > 0 && heroXp >= xpToNext) {
      heroXp -= xpToNext;
      heroLevel += 1;
      xpToNext = xpRequiredForLevel(heroLevel, prog);
      const nextMaxHp = (tower.heroMaxHp ?? 0) + growth.maxHp;
      const nextMaxMp = (tower.heroMaxMp ?? 0) + growth.maxMp;
      tower.heroMaxHp = nextMaxHp;
      tower.heroHp = Math.min(
        nextMaxHp,
        (tower.heroHp ?? nextMaxHp) + growth.maxHp + Math.round(nextMaxHp * 0.25),
      );
      tower.heroMaxMp = nextMaxMp;
      tower.heroMp = Math.min(
        nextMaxMp,
        (tower.heroMp ?? 0) + growth.maxMp + Math.round(nextMaxMp * 0.25),
      );
      tower.heroAttack = (tower.heroAttack ?? 0) + growth.attack;
      tower.heroArmor = Math.min(
        this.balance.combat.maxEffectiveArmor,
        (tower.heroArmor ?? 0) + growth.armor,
      );
      tower.heroMagicResist = Math.min(
        this.balance.combat.maxEffectiveMagicResist,
        (tower.heroMagicResist ?? 0) + growth.magicResist,
      );
      tower.heroCritRate = Math.min(1, (tower.heroCritRate ?? 0) + growth.critRate);
      tower.heroRange = (tower.heroRange ?? 0) + growth.range;
      this.vfxQueue.push({
        type: 'floating_text',
        x: tower.guard!.x,
        y: tower.guard!.y - 54,
        text: `升级 Lv.${heroLevel}!`,
        colorHex: '#FFE082',
        important: true,
      });
    }
    tower.heroLevel = heroLevel;
    if (heroLevel >= prog.maxLevel) {
      tower.heroXp = 0;
      tower.heroXpToNext = 0;
    } else {
      tower.heroXp = heroXp;
      tower.heroXpToNext = xpToNext;
    }
  }

  private pickEnemyInRange(
    x: number,
    y: number,
    range: number,
    prioritizeProgress: boolean,
    priority: TowerInstance['priority'] = 'auto',
  ): EnemyInstance | null {
    let best: EnemyInstance | null = null;
    let bestScore = Number.NEGATIVE_INFINITY;

    for (const e of this.enemies) {
      if (e.dead) {
        continue;
      }
      const d = dist(x, y, e.x, e.y);
      if (d > range) {
        continue;
      }
      const markBonus = e.commanderMarkTimer > 0 ? 10 : 0;
      let score = prioritizeProgress ? e.routeProgress : -d * 0.001;
      if (priority === 'front') score = e.routeProgress;
      if (priority === 'heavy') score = e.hp / (1000 + e.hp);
      if (priority === 'support') score = (e.configId === 'goblin-shaman' ? 2 : 0) + e.routeProgress;
      score += markBonus;
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  private pickNearestEnemy(x: number, y: number): EnemyInstance | null {
    let best: EnemyInstance | null = null;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const e of this.enemies) {
      if (e.dead) {
        continue;
      }
      const d = dist(x, y, e.x, e.y);
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }
    return best;
  }

  private checkEndConditions(): void {
    if (this.baseHp <= 0) {
      this.phase = 'defeat';
      if(this.run){this.run.settle(this.progress,this.level,0,false,true);this.persist(this.progress);}
      return;
    }
    if(this.run){this.finishWave();return;}
    const livingEnemies = this.enemies.some((e) => !e.dead);
    if (this.spawnQueue.length === 0 && !livingEnemies) {
      this.phase = 'victory';
    }
  }
}
