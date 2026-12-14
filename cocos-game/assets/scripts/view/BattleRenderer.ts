import { HeroRig, HeroRigPart } from './HeroRig';
import {
  Color,
  Graphics,
  Label,
  Node,
  Sprite,
  SpriteFrame,
  UITransform,
} from 'cc';
import { ConfigStore } from '../config/ConfigStore';
import {
  BurstStyle,
  HeroId,
  InputMode,
  Point2D,
  TowerInstance,
  VfxEvent,
} from '../config/GameTypes';
import { GameState } from '../core/GameState';
import { AnimClipSpec, AnimManifest, SpriteAnimDriver } from './SpriteAnimPlayer';
import { createUINode } from './UiNodeUtils';

export interface AssetBundle {
  play:(key:string,volume:number)=>void;
  mapSprite: SpriteFrame;
  meadow:SpriteFrame;
  art:Map<string,SpriteFrame>;
  heroSprites: Map<string, SpriteFrame>;
  enemySprites: Map<string, SpriteFrame>;
  weaponSprites: Map<string, SpriteFrame>;
  facilitySprites: Map<string, SpriteFrame>;
  heroRigParts: Map<HeroId, Map<HeroRigPart, SpriteFrame>>;
  heroAnims: AnimManifest;
  enemyAnims: AnimManifest;
}

interface TransientEffect {
  style?: BurstStyle;
  kind: 'laser' | 'chain' | 'ring' | 'nuke' | 'mind_control' | 'disassemble';
  remaining: number;
  duration: number;
  color: Color;
  points?: Point2D[];
  x?: number;
  y?: number;
  radius?: number;
  feeders?: Point2D[];
  power?: number;
}

interface FloatingLabel {
  node: Node;
  label: Label;
  vy: number;
  remaining: number;
  duration: number;
}

interface TowerView extends UnitView {
  facilitySprite: Sprite;
}

interface UnitView {
  root: Node;
  spriteNode: Node;
  sprite: Sprite;
  driver: SpriteAnimDriver;
  rig?: HeroRig;
  hpBg: Graphics;
  badgeLabel: Label;
}

export function hexToColor(hex: string, alpha: number = 255): Color {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 255;
  const g = parseInt(clean.slice(2, 4), 16) || 255;
  const b = parseInt(clean.slice(4, 6), 16) || 255;
  return new Color(r, g, b, alpha);
}

export class BattleRenderer {
  public readonly root: Node;
  public readonly mapScale: number;
  public readonly mapCenterY: number = 36;

  private readonly mapW: number;
  private readonly mapH: number;

  private readonly worldNode: Node;
  private readonly floorGfx: Graphics;
  private readonly shotGfx: Graphics;
  private readonly linkGfx: Graphics;
  private readonly unitLayer: Node;
  private readonly vfxGfx: Graphics;
  private readonly textLayer: Node;
  private readonly flashOverlay: Graphics;

  private commanderView: UnitView | null = null;
  private towerViews = new Map<string, TowerView>();
  private enemyViews = new Map<number, UnitView>();
  private allyViews = new Map<number, UnitView>();
  private transientEffects: TransientEffect[] = [];
  private floatingLabels: FloatingLabel[] = [];

  private shakeTimer = 0;
  private shakeIntensity = 0;
  private flashTimer = 0;
  private pulseClock = 0;

  private readonly heroClipsMap = new Map<string, Record<string, AnimClipSpec>>();
  private readonly enemyClipsMap = new Map<string, Record<string, AnimClipSpec>>();

  constructor(
    parent: Node,
    private readonly assets: AssetBundle,
    mapW: number,
    mapH: number,
  ) {
    this.mapW = mapW;
    this.mapH = mapH;
    this.mapScale = Math.min(716 / mapW, 952 / mapH);

    for (const h of assets.heroAnims.heroes ?? []) {
      this.heroClipsMap.set(h.id, h.clips);
    }
    for (const e of assets.enemyAnims.enemies ?? []) {
      this.enemyClipsMap.set(e.id, e.clips);
    }

    this.root = createUINode('BattleRoot', 720, 1280);
    parent.addChild(this.root);

    this.worldNode = createUINode('WorldShakeNode', 720, 1280);
    this.root.addChild(this.worldNode);

    const mapNode = createUINode(
      'MapSprite',
      mapW * this.mapScale,
      mapH * this.mapScale,
    );
    const mapSp = mapNode.addComponent(Sprite);
    mapSp.sizeMode = Sprite.SizeMode.CUSTOM;
    mapSp.spriteFrame = assets.mapSprite;
    mapNode.setPosition(0, this.mapCenterY, 0);
    this.worldNode.addChild(mapNode);

    this.background=mapSp;
    this.roads=this.createGfxLayer('CampaignRoads',this.worldNode);
    this.scenery=createUINode('ForestScenery',720,980);
    this.worldNode.addChild(this.scenery);
    this.floorGfx = this.createGfxLayer('FloorGfx', this.worldNode);
    this.linkGfx = this.createGfxLayer('LinkGfx', this.worldNode);

    this.unitLayer = createUINode('UnitLayer', 720, 1280);
    this.worldNode.addChild(this.unitLayer);

    this.shotGfx=this.createGfxLayer('Flights',this.worldNode);
    this.vfxGfx = this.createGfxLayer('VfxGfx', this.worldNode);

    this.textLayer = createUINode('FloatingTextLayer', 720, 1280);
    this.worldNode.addChild(this.textLayer);

    this.flashOverlay = this.createGfxLayer('FlashOverlay', this.root);
  }

  private createGfxLayer(name: string, parent: Node): Graphics {
    const n = createUINode(name, 720, 1280);
    const gfx = n.addComponent(Graphics);
    parent.addChild(n);
    return gfx;
  }

  public mapToScreen(mx: number, my: number): Point2D {
    return {
      x: (mx - this.mapW * 0.5) * this.mapScale,
      y: this.mapCenterY + (this.mapH * 0.5 - my) * this.mapScale,
    };
  }

  public screenToMap(sx: number, sy: number): Point2D | null {
    const mx = sx / this.mapScale + this.mapW * 0.5;
    const my = this.mapH * 0.5 - (sy - this.mapCenterY) / this.mapScale;
    if (mx < 0 || mx > this.mapW || my < 0 || my > this.mapH) {
      return null;
    }
    return { x: mx, y: my };
  }

  public reset(): void {
    this.commanderView?.root.destroy();
    this.commanderView = null;
    for (const v of this.towerViews.values()) v.root.destroy();
    this.towerViews.clear();
    for (const v of this.enemyViews.values()) v.root.destroy();
    this.enemyViews.clear();
    for (const v of this.allyViews.values()) v.root.destroy();
    this.allyViews.clear();
    for (const f of this.floatingLabels) f.node.destroy();
    this.floatingLabels = [];
    this.transientEffects = [];
    this.shakeTimer = 0;
    this.flashTimer = 0;
    this.worldNode.setPosition(0, 0, 0);
  }

  public render(
    state: GameState,
    inputMode: InputMode,
    selectedSlotId: string | null,
    dt: number,
  ): void {
    this.pulseClock += dt;
    this.consumeVfxEvents(state);
    if (dt > 0) this.updateCameraShakeAndFlash(state, dt);

    this.paintMap(state);
    this.drawFloorAndSlots(state, inputMode, selectedSlotId);
    this.drawPrismLinksAndZones(state);
    this.syncCommander(state, dt);
    this.syncTowers(state, dt);
    this.syncAllies(state, dt);
    this.syncEnemies(state, dt);
    this.sortBattleDepth();
    this.drawTransientEffects(dt);
    this.updateFloatingLabels(dt);
  }

  private lastSound=new Map<string,number>();
  private voices:number[]=[];
  private consumeVfxEvents(state: GameState): void {
    const cues=new Map<string,number>();
    for(const ev of state.vfxQueue){
      if(ev.type==='sound')cues.set(ev.key,ev.priority);
      else if(ev.type==='ring_burst'&&ev.style)cues.set(ev.style,2);
      else if(ev.type==='laser'||ev.type==='chain_lightning')cues.set(ev.type,2);
      else if(ev.type==='nuke'||ev.type==='mind_control'||ev.type==='disassemble')cues.set(ev.type,4);
    }
    const now=Date.now();
    this.voices=this.voices.filter(until=>until>now);
    if(state.soundOn)for(const [key,priority] of [...cues].sort((a,b)=>b[1]-a[1])){
      if(this.voices.length>=(priority>=3?16:9)||now-(this.lastSound.get(key)??0)<(priority>=3?240:130))continue;
      this.lastSound.set(key,now);
      this.voices.push(now+(priority>=3?1000:450));
      this.assets.play(key,priority>=3?.65:priority===2?.35:.2);
    }
    while (state.vfxQueue.length > 0) {
      const ev = state.vfxQueue.shift()!;
      this.handleVfxEvent(state, ev);
    }
  }

  private handleVfxEvent(state: GameState, ev: VfxEvent): void {
    switch (ev.type) {
      case 'laser':
        this.transientEffects.push({
          kind: 'laser',
          duration: 0.28,
          remaining: 0.28,
          color: new Color(255, 193, 69, 255),
          points: [
            { x: ev.fromX, y: ev.fromY },
            { x: ev.toX, y: ev.toY },
          ],
          feeders: ev.feeders,
          power: ev.power,
        });
        break;
      case 'chain_lightning':
        this.transientEffects.push({
          kind: 'chain',
          duration: 0.24,
          remaining: 0.24,
          color: hexToColor(ev.colorHex),
          points: ev.points,
        });
        break;
      case 'ring_burst':
        this.transientEffects.push({
          kind: 'ring',
          style: ev.style,
          duration: ev.style === 'summon' ? 0.65 : 0.48,
          remaining: ev.style === 'summon' ? 0.65 : 0.48,
          color: hexToColor(ev.colorHex),
          x: ev.x,
          y: ev.y,
          radius: ev.radius,
        });
        if (ev.label) {
          this.spawnFloatingText(ev.x, ev.y - 30, ev.label, ev.colorHex, true);
        }
        break;
      case 'nuke':
        this.transientEffects.push({
          kind: 'nuke',
          duration: 0.85,
          remaining: 0.85,
          color: new Color(255, 110, 40, 255),
          x: ev.x,
          y: ev.y,
          radius: 750,
        });
        if (state.settings.strongFlash) {
          this.flashTimer = 0.28;
        }
        this.spawnFloatingText(ev.x, ev.y - 60, '战术核弹打击!', '#FF7043', true);
        break;
      case 'mind_control':
        this.transientEffects.push({
          kind: 'mind_control',
          duration: 0.65,
          remaining: 0.65,
          color: new Color(224, 64, 251, 255),
          points: ev.targets,
        });
        for (const p of ev.targets) {
          this.spawnFloatingText(p.x, p.y - 45, '心灵转化!', '#EA80FC', true);
        }
        break;
      case 'disassemble':
        this.transientEffects.push({
          kind: 'disassemble',
          duration: 0.7,
          remaining: 0.7,
          color: new Color(255, 202, 40, 255),
          points: ev.sources,
          x: ev.destX,
          y: ev.destY,
        });
        this.spawnFloatingText(
          ev.destX,
          ev.destY - 60,
          '拆解重组 · 超级巨人!',
          '#FFD54F',
          true,
        );
        break;
      case 'floating_text':
        this.spawnFloatingText(
          ev.x,
          ev.y,
          ev.text,
          ev.colorHex,
          Boolean(ev.important),
        );
        break;
      case 'screen_shake':
        if (state.settings.screenShake) {
          this.shakeIntensity = Math.max(this.shakeIntensity, ev.intensity);
          this.shakeTimer = Math.max(this.shakeTimer, ev.duration);
        }
        break;
    }
  }

  private updateCameraShakeAndFlash(state: GameState, dt: number): void {
    if (this.shakeTimer > 0 && state.settings.screenShake) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const ox = (Math.random() * 2 - 1) * this.shakeIntensity;
      const oy = (Math.random() * 2 - 1) * this.shakeIntensity;
      this.worldNode.setPosition(ox, oy, 0);
      if (this.shakeTimer === 0) {
        this.shakeIntensity = 0;
        this.worldNode.setPosition(0, 0, 0);
      }
    } else {
      this.worldNode.setPosition(0, 0, 0);
    }

    this.flashOverlay.clear();
    if (this.flashTimer > 0 && state.settings.strongFlash) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      const alpha = Math.round((this.flashTimer / 0.28) * 160);
      this.flashOverlay.fillColor = new Color(255, 220, 170, alpha);
      this.flashOverlay.fillRect(-360, -640, 720, 1280);
    }
  }

  private background!:Sprite;
  private roads!:Graphics;
  private scenery!:Node;
  private pads=new Map<string,Node>();
  private drawnMap='';
  private paintMap(state:GameState){
    const map=state.mapData;
    if(map.id===this.drawnMap)return;
    this.drawnMap=map.id;
    const g=this.roads;
    g.clear();
    const stage=state.run?.stage??5;
    for(const node of this.scenery.children.slice())node.destroy();
    this.pads.clear();
    const keep=map.id.startsWith('keep-');
    this.background.spriteFrame=keep?this.assets.art.get('forest')!:stage===5?this.assets.mapSprite:this.assets.meadow;
    const prop=(index:number,x:number,y:number,size:number)=>{
      const spot=this.mapToScreen(x,y);
      const node=createUINode('Detail'+index,size,size);
      node.setPosition(spot.x,spot.y,0);
      this.scenery.addChild(node);
      const sp=node.addComponent(Sprite);sp.sizeMode=Sprite.SizeMode.CUSTOM;
      sp.spriteFrame=this.assets.art.get('props-'+index)!;
      return node;
    };
    if(!keep&&stage!==5){
      const decor=[[0,1,2,3],[6,7,1,11],[4,8,9,10]][stage<7?0:stage<10?1:2];
      const lanes=Object.values(map.enemyRoutes).filter(Boolean);
      const placed:Point2D[]=[];
      const scatter=(x:number,y:number,size:number,index:number)=>{
        if(map.towerSlots.some(t=>Math.hypot(t.x-x,t.y-y)<size+42))return;
        if(lanes.some(route=>route.some(([a,b])=>Math.hypot(a-x,b-y)<size+38)))return;
        if(placed.some(p=>Math.hypot(p.x-x,p.y-y)<size*1.3))return;
        if([4,9].includes(stage)&&Math.abs(y-590)<130)return;
        placed.push({x,y});prop(index,x,y,size);
      };
      for(let i=0;i<58;i++){
        const x=84+((i*317+stage*67)%881),y=115+((i*409+stage*31)%1000);
        scatter(x,y,56+(i%3)*9,decor[(i+stage)%4]);
      }
      for(let side=0;side<2;side++)for(let i=0;i<12;i++)scatter(side?974:78,102+i*115,80,i%4===2?7:0);
      prop(12,map.base.x,map.base.y+40,126);
      prop(7,235,1340,127);prop(0,801,1350,135);
      prop(0,121,1356,113);prop(2,349,1390,70);prop(7,940,1382,102);
    }
    for(const t of map.towerSlots)this.pads.set(t.id,prop(14,t.x,t.y,64));
    if(keep){
      if(stage>1){prop(stage%6,114,1220,84);prop(stage%5+5,897,1240,88);}
      if(stage>=13){prop(8+stage%4,125,300,90);prop(8+(stage+1)%4,903,302,90);}
      return;
    }
    if(stage===5)return;
    const paths=Array.from(new Set(Object.values(map.enemyRoutes).filter(Boolean)));
    const W=this.mapW*this.mapScale,H=this.mapH*this.mapScale;
    g.fillColor=stage>=13?new Color(80,36,28,100):stage>=7?new Color(11,29,75,100):new Color(25,53,31,45);
    g.fillRect(-W/2,this.mapCenterY-H/2,W,H);
    if(stage===4||stage===9){
      for(const w of [128,107,83]){
        g.lineWidth=w*this.mapScale;
        g.strokeColor=w===128?new Color(66,88,63,255):w===107?new Color(94,189,180,255):new Color(48,126,141,255);
        for(let x=0;x<=1060;x+=20){
          const p=this.mapToScreen(x,590+Math.sin(x/90)*15);
          if(!x)g.moveTo(p.x,p.y);else g.lineTo(p.x,p.y);
        }
        g.stroke();
      }
    }
    const stone=stage>=13;
    const layers:[number,Color][]=[
      [108,new Color(31,40,24,85)],[96,new Color(86,61,35,240)],
      [88,stone?new Color(168,144,120):new Color(226,183,114)],
      [72,stone?new Color(123,112,101):new Color(228,159,79)],
      [59,stone?new Color(151,131,112):new Color(245,183,98)]
    ];
    for(const [width,color] of layers){
      g.lineWidth=width*this.mapScale;g.strokeColor=color;
      for(const route of paths){
        route.forEach(([x,y],i)=>{
          const pt=this.mapToScreen(x,y);
          if(i===0)g.moveTo(pt.x,pt.y);else g.lineTo(pt.x,pt.y);
        });
        g.stroke();
      }
    }
    for(const route of paths){
      route.forEach(([x,y],i)=>{
        const p=this.mapToScreen(x,y);
        if((stage===4||stage===9)&&Math.abs(y-590)<90){
          g.fillColor=new Color(100,63,39);g.fillRect(p.x-37,p.y-10,74,20);
          g.fillColor=new Color(183,117,64);g.fillRect(p.x-34,p.y-8,68,15);
          g.fillColor=new Color(247,193,116);g.fillRect(p.x-34,p.y+5,68,2);
        }else{
          g.fillColor=new Color(99,68,39,65);
          g.ellipse(p.x+Math.sin(i*29)*20,p.y,2+i%4,1.5);g.fill();
          g.fillColor=new Color(255,238,196,85);
          g.ellipse(p.x+Math.cos(i*19)*16,p.y+3,2,1.3);g.fill();
        }
      });
      const entry=this.mapToScreen(route[0][0],105);
      g.strokeColor=new Color(166,53,24);g.lineWidth=5;
      g.moveTo(entry.x-10,entry.y+8);g.lineTo(entry.x,entry.y-2);g.lineTo(entry.x+10,entry.y+8);g.stroke();
    }
  }

  private drawFloorAndSlots(
    state: GameState,
    inputMode: InputMode,
    selectedSlotId: string | null,
  ): void {
    const g = this.floorGfx;
    g.clear();

    const minFacilityCost = Math.min(
      ...ConfigStore.facilityOrder.map(
        (fac) => ConfigStore.facilities[fac].buildCost,
      ),
    );

    for (const slot of state.mapData.towerSlots) {
      const p = this.mapToScreen(slot.x, slot.y);
      const tower = state.getTowerAtSlot(slot.id);
      const pad=this.pads.get(slot.id);if(pad)pad.active=!tower;
      const r = slot.radius * this.mapScale;

      if (!tower) {
        const isSelected = selectedSlotId === slot.id;
        const canAffordAny = state.gold >= minFacilityCost;
        const pulse = 0.5 + 0.5 * Math.sin(this.pulseClock * 4);

        if(isSelected){
          g.strokeColor=hexToColor('#FFF0A6');g.lineWidth=2;
          g.ellipse(p.x,p.y,r*1.2,r*.87);g.stroke();
        }
        const arm=r*.29;
        for(const offset of [-2,0]){
          g.lineWidth=offset?5:3.5;
          g.strokeColor=offset?hexToColor('#543520'):canAffordAny?new Color(255,251,186,205+45*pulse):hexToColor('#B9A78B');
          g.moveTo(p.x-arm,p.y+offset);g.lineTo(p.x+arm,p.y+offset);
          g.moveTo(p.x,p.y-arm+offset);g.lineTo(p.x,p.y+arm+offset);g.stroke();
        }
      } else {
        const isSelected = selectedSlotId === slot.id;
        const facColor = hexToColor(ConfigStore.facilities[tower.facility].colorHex, 200);
        g.fillColor = new Color(20, 28, 42, 165);
        g.ellipse(p.x, p.y, r * 0.92, r * 0.63);
        g.fill();

        g.lineWidth = isSelected ? 4 : 2.5;
        g.strokeColor = isSelected ? new Color(255, 230, 90, 255) : facColor;
        g.ellipse(p.x, p.y, r * 0.94, r * 0.65);
        g.stroke();

        if(tower.rally){
          const flag=(point:Point2D,color:Color)=>{
            const dest=this.mapToScreen(point.x,point.y);
            const x=dest.x+13,y=dest.y+3;
            g.strokeColor=new Color(65,37,19,255);g.lineWidth=5;
            g.moveTo(x,y);g.lineTo(x,y+51);g.stroke();
            g.strokeColor=new Color(255,220,125,255);g.lineWidth=2;
            g.moveTo(x,y);g.lineTo(x,y+51);g.stroke();
            g.fillColor=color;
            g.moveTo(x,y+49);g.lineTo(x+26,y+46);g.lineTo(x+20,y+37);
            g.lineTo(x+26,y+30);g.lineTo(x,y+33);g.close();g.fill();g.stroke();
            g.fillColor=new Color(255,228,122,255);g.circle(x,y+52,3);g.fill();
          };
          flag(tower.rally,new Color(16,118,243,255));
          if(tower.second&&tower.squad?.some(m=>m.group===1)&&
             (tower.second.x!==tower.rally.x||tower.second.y!==tower.rally.y))
            flag(tower.second,new Color(171,78,255,255));
        }
        if (isSelected) {
          const range = this.getTowerRange(state, tower);
          if (range > 0) {
            g.lineWidth = 2;
            g.strokeColor = new Color(255, 230, 100, 130);
            const origin=tower.guard?this.mapToScreen(tower.guard.x,tower.guard.y):p;
            g.circle(origin.x, origin.y, range * this.mapScale);
            if(tower.rally){
              g.stroke();
              const flag=inputMode.type==='rally'&&inputMode.group?tower.second!:tower.rally;
              const dest=this.mapToScreen(flag.x,flag.y);
              g.strokeColor=new Color(99,255,185,230);
              g.moveTo(p.x,p.y);g.lineTo(dest.x,dest.y);g.stroke();
              g.circle(dest.x,dest.y,10);g.stroke();
              if(inputMode.type==='rally'){
                g.fillColor=new Color(69,242,141,37);
                g.circle(p.x,p.y,state.towerStats(tower).deployment*this.mapScale);g.fill();
                g.lineWidth=3;g.circle(p.x,p.y,state.towerStats(tower).deployment*this.mapScale);
              }
            }
            g.stroke();
          }
        }
      }
    }

    const cmdPos = this.mapToScreen(state.commander.x, state.commander.y);
    const cmdCfg = ConfigStore.getHero(state.commander.heroId);
    g.lineWidth = 3;
    g.strokeColor =
      state.commander.respawnTimer > 0
        ? new Color(150, 150, 165, 150)
        : hexToColor(cmdCfg.colorHex, 235);
    g.circle(cmdPos.x, cmdPos.y, 26);
    g.stroke();

    if (
      state.commander.respawnTimer <= 0 &&
      (state.commander.moving || inputMode.type === 'aim_commander_skill')
    ) {
      g.lineWidth = 1.6;
      g.strokeColor = new Color(120, 220, 255, 80);
      g.circle(cmdPos.x, cmdPos.y, state.commander.range * this.mapScale);
      g.stroke();
    }

    if (inputMode.type === 'aim_commander_skill') {
      g.lineWidth = 2.5;
      g.strokeColor = new Color(255, 220, 80, 200);
      g.circle(
        cmdPos.x,
        cmdPos.y,
        cmdCfg.commanderStats.skillRange * this.mapScale,
      );
      g.stroke();
    }

    if (state.commander.moving) {
      const dest = this.mapToScreen(
        state.commander.targetX,
        state.commander.targetY,
      );
      g.lineWidth = 2;
      g.strokeColor = new Color(120, 240, 255, 190);
      g.moveTo(cmdPos.x, cmdPos.y);
      g.lineTo(dest.x, dest.y);
      g.stroke();
      g.circle(dest.x, dest.y, 10);
      g.stroke();
    }
  }

  private getTowerRange(state: GameState, tower: TowerInstance): number {
    if (tower.facility === 'barracks' && tower.heroId) {
      return (
        tower.heroRange ??
        ConfigStore.getHero(tower.heroId).garrisonStats.range
      );
    }
    if (tower.facility === 'prism') {
      return state.towerStats(tower).range;
    }
    if (tower.facility === 'matrix') {
      return state.towerStats(tower).range;
    }
    return 0;
  }

  private drawPrismLinksAndZones(state: GameState): void {
    const g = this.linkGfx;
    g.clear();

    for (const main of state.towers) {
      if (main.facility !== 'prism' || main.linkedFeeders.length === 0) {
        continue;
      }
      const mp = this.mapToScreen(main.x, main.y);
      for (const fid of main.linkedFeeders) {
        const feeder = state.getTowerAtSlot(fid);
        if (!feeder) continue;
        const fp = this.mapToScreen(feeder.x, feeder.y);
        g.lineWidth = 5;
        g.strokeColor = new Color(0, 229, 255, 140);
        g.moveTo(fp.x, fp.y);
        g.lineTo(mp.x, mp.y);
        g.stroke();

        const t = (this.pulseClock * 1.4) % 1;
        const dotX = fp.x + (mp.x - fp.x) * t;
        const dotY = fp.y + (mp.y - fp.y) * t;
        g.fillColor = new Color(210, 255, 255, 255);
        g.circle(dotX, dotY, 4.5);
        g.fill();
      }
    }

    for (const z of state.zones) {
      const p = this.mapToScreen(z.x, z.y);
      const r = z.radius * this.mapScale;
      if (z.kind === 'star_lane' && z.endX !== undefined && z.endY !== undefined) {
        const ep = this.mapToScreen(z.endX, z.endY);
        g.lineWidth = r * 1.1;
        g.strokeColor = new Color(156, 107, 255, 90);
        g.moveTo(p.x, p.y);
        g.lineTo(ep.x, ep.y);
        g.stroke();
        g.lineWidth = 4;
        g.strokeColor = new Color(220, 190, 255, 220);
        g.moveTo(p.x, p.y);
        g.lineTo(ep.x, ep.y);
        g.stroke();
      } else {
        const col =
          z.kind === 'burn'
            ? new Color(255, 110, 45, 70)
            : z.kind === 'freeze'
              ? new Color(80, 215, 255, 75)
              : new Color(62, 209, 158, 80);
        g.fillColor = col;
        g.circle(p.x, p.y, r);
        g.fill();
        g.lineWidth = 3;
        g.strokeColor = new Color(col.r, col.g, col.b, 220);
        g.circle(p.x, p.y, r);
        g.stroke();
      }
    }

    if (state.nukeRadiationTimer > 0) {
      const alpha = Math.round(36 + 16 * Math.sin(this.pulseClock * 6));
      g.fillColor = new Color(255, 115, 43, alpha);
      let highlights = 0;
      for (const enemy of state.enemies) {
        if (enemy.dead) continue;
        const p = this.mapToScreen(enemy.x, enemy.y);
        g.ellipse(p.x, p.y, 18, 9);
        if (++highlights === 24) break;
      }
      g.fill();
    }

    this.drawShots(state);
  }

  private drawShots(state:GameState){
    const g=this.shotGfx;
    g.clear();
    const trail=(x:number,y:number,tx:number,ty:number,color:string,size:number)=>{
      g.lineWidth=size*1.55;g.strokeColor=hexToColor(color,100);
      g.moveTo(x,y);g.lineTo(tx,ty);g.stroke();
      g.lineWidth=size*.55;g.strokeColor=hexToColor(color,255);
      g.moveTo(x,y);g.lineTo(tx,ty);g.stroke();
      g.fillColor=hexToColor(color,148);g.circle(tx,ty,size*1.45);g.fill();
      g.fillColor=new Color(255,255,232,255);g.circle(tx,ty,size*.69);g.fill();
    };
    for(const f of state.flights){
      const a=this.mapToScreen(f.from.x,f.from.y),b=this.mapToScreen(f.to.x,f.to.y-13);
      const u=f.age/f.duration, v=f.beam?0:Math.max(0,u-.23);
      const y=(s:number)=>a.y+(b.y-a.y)*s+4*f.arc*s*(1-s)*this.mapScale;
      trail(a.x+(b.x-a.x)*v,y(v),a.x+(b.x-a.x)*u,y(u),f.color,f.beam?5:4);
      if(u<.4){
        g.strokeColor=hexToColor(f.color,210);g.lineWidth=2;
        g.circle(a.x,a.y,4+u*17);g.stroke();
      }
    }
    for(const p of state.projectiles){
      const a=this.mapToScreen(p.x,p.y-15),b=this.mapToScreen(p.targetX,p.targetY-15);
      const dx=b.x-a.x,dy=b.y-a.y,k=15/Math.max(1,Math.hypot(dx,dy));
      trail(a.x-dx*k,a.y-dy*k,a.x,a.y,p.colorHex,p.kind==='cannon'?6:4);
    }
  }

  private sortBattleDepth(): void {
    const order = this.unitLayer.children.slice().sort((a, b) =>
      b.position.y - a.position.y || a.position.x - b.position.x,
    );
    for (let i = 0; i < order.length; i++) {
      if (this.unitLayer.children[i] !== order[i]) order[i].setSiblingIndex(i);
    }
  }

  private createUnitView(
    name: string,
    clips: Record<string, AnimClipSpec>,
    spriteMap: Map<string, SpriteFrame>,
    defaultFacingRight: boolean,
    renderScale: number,
  ): UnitView {
    const root = createUINode(name, 80, 80);
    this.unitLayer.addChild(root);

    if (Object.keys(clips).length > 0 && !name.startsWith('Tower_')) {
      const shadow = createUINode('GroundContact', 80, 28);
      const ink = shadow.addComponent(Graphics);
      const width = 79 * renderScale;
      ink.fillColor = new Color(22, 28, 21, 56);
      ink.ellipse(0, 0, width, width * 0.36);
      ink.fill();
      ink.fillColor = new Color(19, 23, 18, 85);
      ink.ellipse(0, 0, width * 0.74, width * 0.22);
      ink.fill();
      root.addChild(shadow);
    }

    const spriteNode = createUINode('Sprite', 320, 384);
    const pivot = defaultFacingRight ? this.assets.heroAnims.frame : this.assets.enemyAnims.frame;
    spriteNode.getComponent(UITransform)!.setAnchorPoint(pivot.pivotX, 1 - pivot.pivotY);
    const sprite = spriteNode.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.RAW;
    sprite.trim = false;
    root.addChild(spriteNode);

    const hpNode = createUINode('HpBar', 80, 20);
    const hpBg = hpNode.addComponent(Graphics);
    root.addChild(hpNode);

    const badgeNode = createUINode('Badge', 110, 24);
    badgeNode.setPosition(0, -34, 0);
    const badgeLabel = badgeNode.addComponent(Label);
    badgeLabel.fontSize = 14;
    badgeLabel.lineHeight = 16;
    badgeLabel.enableOutline = true;
    badgeLabel.outlineWidth = 2;
    root.addChild(badgeNode);

    const driver = new SpriteAnimDriver(
      spriteNode,
      sprite,
      clips,
      spriteMap,
      defaultFacingRight,
      renderScale,
      [...name].reduce((seed, letter) => (seed * 31 + letter.charCodeAt(0)) >>> 0, 11) % 1024 / 163,
    );

    return { root, spriteNode, sprite, driver, hpBg, badgeLabel };
  }

  private playHeroPose(view: UnitView, action: string, facing: boolean, dt: number, position: Point2D, moving = false, castTime = 0): void {
    const rig = view.rig;
    const useRig = Boolean(rig) && (action === 'idle' || action === 'move' || action === 'attack' || action === 'cast');
    rig?.animate(useRig, moving || action === 'move', facing, dt, position, action === 'attack', castTime);
    view.spriteNode.active = !useRig;
    if (!useRig) view.driver.play(action, facing, dt, position);
  }

  private syncCommander(state: GameState, dt: number): void {
    const cmd = state.commander;
    if (!this.commanderView) {
      const clips = this.heroClipsMap.get(cmd.heroId) ?? {};
      this.commanderView = this.createUnitView(
        `Commander_${cmd.heroId}`,
        clips,
        this.assets.heroSprites,
        true,
        0.24,
      );
      const rigParts = this.assets.heroRigParts.get(cmd.heroId);
      if (rigParts && rigParts.size > 0) {
        const unit = this.commanderView;
        unit.rig = new HeroRig(unit.root, cmd.heroId, rigParts, 0.24);
        unit.rig.root.setSiblingIndex(unit.spriteNode.getSiblingIndex() + 1);
      }
    }

    const pos = this.mapToScreen(cmd.x, cmd.y);
    this.commanderView.root.setPosition(pos.x, pos.y, 0);
    const downed = cmd.respawnTimer > 0;
    const action = downed
      ? 'idle'
      : cmd.moving && cmd.animState !== 'cast'
        ? 'move'
        : cmd.animState;
    this.playHeroPose(this.commanderView, action, cmd.facingRight, dt, pos,
      !downed && cmd.moving, action === 'cast' ? cmd.animTimer : 0);
    this.commanderView.sprite.color = downed
      ? new Color(130, 130, 145, 140)
      : Color.WHITE;

    const xpRatio =
      cmd.xpToNext > 0 ? cmd.xp / Math.max(1, cmd.xpToNext) : 1;
    this.drawHeroBars(
      this.commanderView.hpBg,
      cmd.hp / Math.max(1, cmd.maxHp),
      cmd.mp / Math.max(1, cmd.maxMp),
      xpRatio,
      46,
      !downed,
    );

    if (downed) {
      this.commanderView.badgeLabel.string = `复活 ${Math.ceil(cmd.respawnTimer)}s`;
      this.commanderView.badgeLabel.color = new Color(255, 130, 130, 255);
    } else {
      this.commanderView.badgeLabel.string = '';
      this.commanderView.badgeLabel.color = new Color(255, 230, 110, 255);
    }
  }

  private syncTowers(state: GameState, dt: number): void {
    const activeIds = new Set(state.towers.map((t) => t.slotId));
    for (const [slotId, view] of this.towerViews) {
      if (!activeIds.has(slotId)) {
        view.root.destroy();
        this.towerViews.delete(slotId);
      }
    }

    for (const tower of state.towers) {
      let view = this.towerViews.get(tower.slotId);
      if (!view) {
        const heroId = tower.heroId;
        const unit = this.createUnitView(
          'Tower_' + tower.slotId,
          heroId ? this.heroClipsMap.get(heroId) ?? {} : {},
          this.assets.heroSprites,
          true,
          0.16,
        );
        const building = createUINode('FacilitySprite', 74, 89);
        building.setPosition(0, 30, 0);
        const facilitySprite = building.addComponent(Sprite);
        facilitySprite.sizeMode = Sprite.SizeMode.CUSTOM;
        facilitySprite.trim = false;
        unit.root.insertChild(building, 0);
        unit.spriteNode.active = Boolean(heroId);
        if (heroId) {
          const stand = createUINode('GarrisonStand', 80, 80);
          stand.setPosition(25, 13, 0);
          unit.root.addChild(stand);
          stand.addChild(unit.spriteNode);
          const rigParts = this.assets.heroRigParts.get(heroId);
          if (rigParts && rigParts.size > 0) {
            unit.rig = new HeroRig(stand, heroId, rigParts, 0.16);
          }
          stand.setSiblingIndex(1);
        }
        view = { ...unit, facilitySprite };
        this.towerViews.set(tower.slotId, view);
      }

      const base=this.mapToScreen(tower.x,tower.y);
      const pos=tower.guard&&tower.heroId?this.mapToScreen(tower.guard.x,tower.guard.y):base;
      view.badgeLabel.node.setPosition(base.x-pos.x,base.y-pos.y-34,0);
      view.facilitySprite.node.setPosition(base.x-pos.x,30+base.y-pos.y,0);
      view.root.getChildByName('GarrisonStand')?.setPosition(Math.abs(base.x-pos.x)+Math.abs(base.y-pos.y)<5?25:0,13,0);
      view.facilitySprite.node.setScale(1+.07*(tower.level-1),1+.07*(tower.level-1),1);
      view.root.setPosition(pos.x, pos.y + 8, 0);

      const facilityId = tower.facility === 'matrix'
        ? 'matrix-' + (tower.element??state.activeElement)
        : tower.facility === 'superweapon'
          ? 'superweapon-' + state.activeSuperweapon
          : tower.facility;
      const frame = this.assets.facilitySprites.get(facilityId);
      if (frame && view.facilitySprite.spriteFrame !== frame) {
        view.facilitySprite.spriteFrame = frame;
      }

      if (tower.facility !== 'barracks') {
        view.hpBg.clear();
      }
      if (tower.facility === 'barracks' && tower.heroId) {
        const heroCfg = ConfigStore.getHero(tower.heroId);
        const downed = (tower.heroRespawnTimer ?? 0) > 0;
        this.playHeroPose(
          view,
          downed ? 'idle' : tower.animState,
          tower.facingRight,
          dt,
          pos,
        );
        view.sprite.color = downed
          ? new Color(130, 130, 145, 140)
          : Color.WHITE;
        const maxHp = tower.heroMaxHp ?? heroCfg.garrisonStats.maxHp;
        const maxMp = tower.heroMaxMp ?? heroCfg.garrisonStats.maxMp;
        const xpToNext = tower.heroXpToNext ?? 0;
        const xpRatio = xpToNext > 0 ? (tower.heroXp ?? 0) / xpToNext : 1;
        this.drawHeroBars(
          view.hpBg,
          (tower.heroHp ?? maxHp) / Math.max(1, maxHp),
          (tower.heroMp ?? 0) / Math.max(1, maxMp),
          xpRatio,
          42,
          false,
        );
        if (downed) {
          view.badgeLabel.string = `复活 ${Math.ceil(tower.heroRespawnTimer ?? 0)}s`;
          view.badgeLabel.color = new Color(255, 130, 130, 255);
        } else {
          view.badgeLabel.string = `兵营 Lv${tower.level}`;
          view.badgeLabel.color = new Color(170, 235, 255, 255);
        }
      } else if (tower.facility === 'prism') {
        view.facilitySprite.node.setScale(tower.fireFlashTimer > 0 ? 1.08 : 1, tower.fireFlashTimer > 0 ? 1.08 : 1, 1);
        const roleTag = tower.isPrismMain
          ? `主塔x${tower.prismMultiplier.toFixed(2)}`
          : tower.prismMultiplier === 0
            ? '供能中'
            : '光绫塔';
        view.badgeLabel.string = `${roleTag} Lv${tower.level}`;
        view.badgeLabel.color = new Color(130, 245, 255, 255);
      } else if (tower.facility === 'matrix') {
        const elCfg = ConfigStore.elements[tower.element??state.activeElement];
        const col = hexToColor(elCfg.colorHex);
        view.badgeLabel.string = `${elCfg.name} Lv${tower.level}`;
        view.badgeLabel.color = col;
      } else if (tower.facility === 'superweapon') {
        const swCfg = ConfigStore.superweapons[state.activeSuperweapon];
        view.badgeLabel.string = `${swCfg.name} Lv${tower.level}`;
        view.badgeLabel.color = new Color(255, 210, 130, 255);
      }
    }
  }

  private syncAllies(state: GameState, dt: number): void {
    const activeIds = new Set(state.allies.map((a) => a.uid));
    for (const [uid, view] of this.allyViews) {
      if (!activeIds.has(uid)) {
        view.root.destroy();
        this.allyViews.delete(uid);
      }
    }

    for (const ally of state.allies) {
      let view = this.allyViews.get(ally.uid);
      if (!view) {
        const clipKey =
          ally.sourceEnemyId === 'super-giant'
            ? 'goblin-giant'
            : ally.sourceEnemyId;
        const clips = this.enemyClipsMap.get(clipKey) ?? {};
        view = this.createUnitView(
          `Ally_${ally.uid}`,
          clips,
          this.assets.enemySprites,
          false,
          ally.renderScale * 0.85,
        );
        view.sprite.color =
          ally.kind === 'super_giant'
            ? new Color(255, 235, 130, 255)
            : new Color(175, 255, 210, 255);
        this.allyViews.set(ally.uid, view);
      }

      const pos = this.mapToScreen(ally.x, ally.y);
      view.root.setPosition(pos.x, pos.y, 0);
      if(ally.slot){
        const ring=this.floorGfx;
        ring.strokeColor=new Color(79,245,236,245);ring.lineWidth=2;
        ring.ellipse(pos.x,pos.y-6,10,4);ring.stroke();
      }
      view.driver.play(ally.animState, ally.facingRight, dt, pos);
      if(ally.hp>=ally.maxHp)view.hpBg.clear();else this.drawHpBar(
        view.hpBg,
        ally.hp / Math.max(1, ally.maxHp),
        new Color(70, 240, 150, 255),
        ally.kind === 'super_giant' ? 48 : 34,
      );
      view.badgeLabel.string =
        ally.slot?'':ally.kind === 'super_giant'
          ? `超级巨人 ${Math.ceil(ally.lifeTimer)}s`
          : `友军 ${Math.ceil(ally.lifeTimer)}s`;
      view.badgeLabel.color = new Color(140, 255, 180, 255);
    }
  }

  private syncEnemies(state: GameState, dt: number): void {
    const activeIds = new Set(state.enemies.map((e) => e.uid));
    for (const [uid, view] of this.enemyViews) {
      if (!activeIds.has(uid)) {
        view.root.destroy();
        this.enemyViews.delete(uid);
      }
    }

    for (const e of state.enemies) {
      let view = this.enemyViews.get(e.uid);
      if (!view) {
        const spriteId=e.isBoss&&state.run?'forest-15':e.role===undefined?'':('forest-'+e.role);
        const clips = this.enemyClipsMap.get(spriteId)??this.enemyClipsMap.get(e.configId) ?? {};
        view = this.createUnitView(
          `Enemy_${e.uid}`,
          clips,
          this.assets.enemySprites,
          false,
          e.renderScale * 0.85,
        );
        this.enemyViews.set(e.uid, view);
      }

      const pos = this.mapToScreen(e.x, e.y);
      view.root.setPosition(pos.x, pos.y, 0);
      view.driver.play(e.animState, e.facingRight, e.freezeTimer > 0 && !e.dead ? 0 : dt, pos);

      if (e.freezeTimer > 0) {
        view.sprite.color = new Color(130, 225, 255, 255);
      } else if (e.burnTimer > 0) {
        view.sprite.color = new Color(255, 175, 120, 255);
      } else if (e.darkMarkTimer > 0) {
        view.sprite.color = new Color(210, 155, 255, 255);
      } else {
        view.sprite.color = e.elite?new Color(255,195,86,255):e.isBoss?new Color(255,127,95,255):Color.WHITE;
      }

      if (e.dead) {
        view.hpBg.clear();
        view.badgeLabel.string = '';
      } else {
        if(!e.isBoss&&!e.elite&&e.hp>=e.maxHp)view.hpBg.clear();else this.drawHpBar(
          view.hpBg,
          e.hp / Math.max(1, e.maxHp),
          e.isBoss
            ? new Color(255, 165, 40, 255)
            : new Color(245, 75, 75, 255),
          e.isBoss ? 52 : 32,
        );
        const tags: string[] = [];
        if (e.isBoss) tags.push('暴君');else if(e.elite)tags.push('★'+e.name);
        if (e.commanderMarkTimer > 0) tags.push('集火');
        if ((e.isBoss||e.elite)&&e.poisonStacks > 0) tags.push(`毒${e.poisonStacks}`);
        if ((e.isBoss||e.elite)&&e.hasteTimer > 0) tags.push('加速');
        view.badgeLabel.string = tags.join(' ');
        view.badgeLabel.color = e.isBoss
          ? new Color(255, 210, 80, 255)
          : new Color(255, 230, 150, 255);
      }
    }
  }

  private drawHpBar(
    g: Graphics,
    ratio: number,
    fillColor: Color,
    width: number,
  ): void {
    g.clear();
    const clamped = Math.max(0, Math.min(1, ratio));
    const y = 38;
    g.fillColor = new Color(15, 15, 22, 200);
    g.fillRect(-width * 0.5 - 1, y - 1, width + 2, 7);
    g.fillColor = fillColor;
    g.fillRect(-width * 0.5, y, width * clamped, 5);
  }

  private drawHeroBars(
    g: Graphics,
    hpRatio: number,
    mpRatio: number,
    xpRatio: number,
    width: number,
    showCrown: boolean,
  ): void {
    g.clear();
    const hpClamped = Math.max(0, Math.min(1, hpRatio));
    const mpClamped = Math.max(0, Math.min(1, mpRatio));
    const xpClamped = Math.max(0, Math.min(1, xpRatio));

    // HP bar (green)
    const hpY = 40;
    g.fillColor = new Color(15, 15, 22, 210);
    g.fillRect(-width * 0.5 - 1, hpY - 1, width + 2, 7);
    g.fillColor = new Color(80, 235, 130, 255);
    g.fillRect(-width * 0.5, hpY, width * hpClamped, 5);

    // MP bar (blue)
    const mpY = 34;
    g.fillColor = new Color(15, 15, 22, 210);
    g.fillRect(-width * 0.5 - 1, mpY - 1, width + 2, 5);
    g.fillColor = new Color(80, 175, 255, 255);
    g.fillRect(-width * 0.5, mpY, width * mpClamped, 3.5);

    // XP bar (gold)
    const xpY = 30;
    g.fillColor = new Color(15, 15, 22, 200);
    g.fillRect(-width * 0.5 - 1, xpY - 1, width + 2, 4);
    g.fillColor = new Color(255, 210, 70, 255);
    g.fillRect(-width * 0.5, xpY, width * xpClamped, 2.5);

    if (showCrown) {
      g.fillColor = new Color(255, 215, 64, 255);
      g.moveTo(0, 62);
      g.lineTo(-7, 52);
      g.lineTo(0, 48);
      g.lineTo(7, 52);
      g.close();
      g.fill();
    }
  }

  private drawTransientEffects(dt: number): void {
    const g = this.vfxGfx;
    g.clear();
    const pos = (p: Point2D) => this.mapToScreen(p.x, p.y);
    const white = new Color(255, 250, 240, 255);

    for (const eff of this.transientEffects) {
      eff.remaining -= dt;
      if (eff.remaining <= 0) continue;
      const fade = Math.min(1, eff.remaining / eff.duration);
      const t = 1 - fade;
      const ink = (a: number, color = eff.color) =>
        new Color(color.r, color.g, color.b, Math.round(a * fade));
      const ring = (x: number, y: number, r: number, width: number, color: Color) => {
        g.strokeColor = color;
        g.lineWidth = width;
        g.circle(x, y, r);
        g.stroke();
      };
      const line = (a: Point2D, b: Point2D, width: number, color: Color) => {
        g.strokeColor = color;
        g.lineWidth = width;
        g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
        g.stroke();
      };
      const dot = (x: number, y: number, r: number, color: Color) => {
        g.fillColor = color;
        g.circle(x, y, r);
        g.fill();
      };
      const shard = (x: number, y: number, angle: number, size: number, color: Color) => {
        const dx = Math.cos(angle) * size;
        const dy = Math.sin(angle) * size;
        g.fillColor = color;
        g.moveTo(x + dx, y + dy);
        g.lineTo(x - dy * 0.35, y + dx * 0.35);
        g.lineTo(x - dx * 0.55, y - dy * 0.55);
        g.lineTo(x + dy * 0.35, y - dx * 0.35);
        g.close();
        g.fill();
      };

      if (eff.kind === 'laser' && eff.points && eff.points.length >= 2) {
        const a = pos(eff.points[0]);
        const b = pos(eff.points[1]);
        a.y += 20;
        for (const feeder of (eff.feeders ?? []).slice(0, 8)) {
          const f = pos(feeder);
          f.y += 20;
          line(f, a, 4, ink(140));
          const p = Math.min(1, t * 2.6);
          dot(f.x + (a.x - f.x) * p, f.y + (a.y - f.y) * p, 3, ink(240, white));
        }
        const width = 7 + Math.min(4, eff.power ?? 1) * 2;
        line(a, b, width + 8, ink(65));
        line(a, b, width, ink(240));
        line(a, b, width * 0.35, ink(255, white));
        ring(a.x, a.y, 6 + 12 * t, 2, ink(215));
        for (let i = 0; i < 6; i++) {
          const angle = i * Math.PI / 3;
          shard(b.x + Math.cos(angle) * 25 * t, b.y + Math.sin(angle) * 25 * t, angle, 5, ink(225, white));
        }
      } else if (eff.kind === 'chain' && eff.points) {
        for (let i = 1; i < Math.min(eff.points.length, 12); i++) {
          const a = pos(eff.points[i - 1]);
          const b = pos(eff.points[i]);
          const len = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
          const nx = -(b.y - a.y) / len;
          const ny = (b.x - a.x) / len;
          let prev = a;
          for (let j = 1; j <= 4; j++) {
            const u = j / 4;
            const off = j === 4 ? 0 : (j % 2 ? 1 : -1) * Math.min(12, len * .18);
            const next = { x: a.x + (b.x - a.x) * u + nx * off, y: a.y + (b.y - a.y) * u + ny * off };
            line(prev, next, 6, ink(145));
            line(prev, next, 2, ink(250, white));
            prev = next;
          }
          dot(b.x, b.y, 5 * fade + 1, ink(220));
        }
      } else if ((eff.kind === 'ring' || eff.kind === 'nuke') && eff.x !== undefined && eff.y !== undefined) {
        const p = this.mapToScreen(eff.x, eff.y);
        const range = eff.kind === 'nuke'
          ? Math.hypot(this.mapW, this.mapH) * this.mapScale
          : (eff.radius ?? 80) * this.mapScale;
        const radius = range * (.22 + .78 * t);
        if (eff.kind === 'nuke') {
          ring(p.x, p.y, radius, 18, ink(70));
          ring(p.x, p.y, radius, 5, ink(230, white));
          ring(p.x, p.y, Math.max(2, radius * .79), 4, ink(195));
        } else if (eff.style === 'summon') {
          g.fillColor = ink(105);
          g.fillRect(p.x - 13 * fade, p.y, 26 * fade, 77 * fade);
          ring(p.x, p.y, radius, 3, ink(230));
          for (let i = 0; i < 6; i++) {
            const x = p.x + Math.cos(i * Math.PI / 3) * (12 + 15 * t);
            dot(x, p.y + 12 + 63 * t + i * 3, 2.5, ink(240, white));
          }
        } else if (eff.style === 'poison') {
          for (let i = 0; i < 8; i++) {
            const a = i * Math.PI / 4 + t * .35;
            const x = p.x + Math.cos(a) * radius * .76;
            const y = p.y + Math.sin(a) * radius * .63;
            dot(x, y, 8 + radius * .16, ink(88));
            ring(x, y + 16 * t, 2 + 5 * t, 2, ink(170, white));
          }
        } else {
          const dark = eff.style === 'dark';
          const spread = dark ? range * (1 - .82 * t) : radius;
          ring(p.x, p.y, spread, 4, ink(225));
          ring(p.x, p.y, Math.max(2, spread * .7), 2, ink(110, white));
          for (let i = 0; i < 8; i++) {
            const a = i * Math.PI / 4 + (dark ? t : 0);
            const x = p.x + Math.cos(a) * spread;
            const y = p.y + Math.sin(a) * spread;
            if (eff.style === 'fire') {
              shard(x, y + 4 * t, Math.PI / 2, 11 * fade + 3, ink(230));
              shard(x, y, Math.PI / 2, 5 * fade + 2, ink(220, white));
            } else if (eff.style === 'ice' || dark) {
              shard(x, y, a, 8 * fade + 3, ink(230));
              dot(x, y, 2, ink(220, white));
            }
          }
        }
      } else if (eff.kind === 'mind_control' && eff.points) {
        for (const target of eff.points.slice(0, 16)) {
          const p = pos(target);
          ring(p.x, p.y, 12 + 21 * t, 3, ink(220));
          for (let i = 0; i < 3; i++) {
            const a = i * Math.PI * 2 / 3 + t * Math.PI * 3;
            shard(p.x + Math.cos(a) * 16, p.y + 30 + Math.sin(a) * 7, a, 5, ink(245, white));
          }
        }
      } else if (eff.kind === 'disassemble' && eff.points && eff.x !== undefined && eff.y !== undefined) {
        const dest = this.mapToScreen(eff.x, eff.y);
        if (t < .72) {
          for (const origin of eff.points.slice(0, 14)) {
            const p = pos(origin);
            for (let i = 0; i < 4; i++) {
              const u = Math.max(0, Math.min(1, (t - i * .04) / .56));
              const arc = Math.sin(Math.PI * u) * (16 + i * 7);
              shard(p.x + (dest.x - p.x) * u, p.y + (dest.y - p.y) * u + arc,
                u * 5 + i, 5 - i * .5, ink(230, i % 2 ? white : eff.color));
            }
          }
          ring(dest.x, dest.y, 30 - 35 * t, 3, ink(210));
        } else {
          const land = (t - .72) / .28;
          ring(dest.x, dest.y, 10 + 51 * land, 7, ink(250, white));
          ring(dest.x, dest.y, 4 + 34 * land, 4, ink(220));
        }
      }
    }
    this.transientEffects = this.transientEffects.filter((e) => e.remaining > 0);
  }

  private spawnFloatingText(
    mx: number,
    my: number,
    text: string,
    colorHex: string,
    important: boolean,
  ): void {
    const p = this.mapToScreen(mx, my);
    const node = createUINode('FloatText', 180, 32);
    node.setPosition(p.x, p.y, 0);
    const label = node.addComponent(Label);
    label.string = text;
    label.fontSize = important ? 22 : 16;
    label.lineHeight = important ? 24 : 18;
    label.isBold = important;
    label.color = hexToColor(colorHex);
    label.enableOutline = true;
    label.outlineWidth = 2;
    this.textLayer.addChild(node);

    this.floatingLabels.push({
      node,
      label,
      vy: important ? 46 : 36,
      remaining: important ? 1.15 : 0.75,
      duration: important ? 1.15 : 0.75,
    });
  }

  private updateFloatingLabels(dt: number): void {
    for (const fl of this.floatingLabels) {
      fl.remaining -= dt;
      const pos = fl.node.position;
      fl.node.setPosition(pos.x, pos.y + fl.vy * dt, 0);
      const a = Math.max(0, Math.min(255, Math.round((fl.remaining / fl.duration) * 255)));
      const c = fl.label.color;
      fl.label.color = new Color(c.r, c.g, c.b, a);
      if (fl.remaining <= 0) {
        fl.node.destroy();
      }
    }
    this.floatingLabels = this.floatingLabels.filter((fl) => fl.remaining > 0);
  }
}
