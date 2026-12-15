import { LandscapeLife } from './LandscapeLife';
import { QualityController } from '../core/BattlePerformance';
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
  EnemyMoveState,
  HeroId,
  InputMode,
  Point2D,
  TowerInstance,
  VfxEvent,
} from '../config/GameTypes';
import { MOVEMENT_CONFIG } from '../core/EnemyMovementSystem';
import { GameState } from '../core/GameState';
import { getPrismRoleLabel, getTowerScreenLinks } from '../core/PrismNetworkManager';
import { AnimClipSpec, AnimManifest, SpriteAnimDriver, WalkGait } from './SpriteAnimPlayer';
import { createUINode } from './UiNodeUtils';
import { ParticleSystem2D, QualityTier } from './effects/ParticleSystem2D';
import { GroundEffectSystem } from './effects/GroundEffectSystem';
import { StatusEffectSystem } from './effects/StatusEffectSystem';
import { CameraFeedback } from './effects/CameraFeedback';
import { ProjectileEffectSystem } from './effects/ProjectileEffectSystem';
import { TowerAnimationController, TowerTransformOut } from './animation/TowerAnimationController';
import { UnitAnimationController } from './animation/UnitAnimationController';
import { EnvironmentReaction } from './environment/EnvironmentReaction';
import { HitFlashMaterialPool } from './effects/HitFlashMaterialPool';

export interface AssetBundle {
  ready:Promise<void>;
  play:(key:string,volume:number)=>void;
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
  kind: 'laser' | 'chain' | 'ring' | 'nuke' | 'mind_control' | 'disassemble' | 'wave_call';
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
  partPivot?: Node;
  partSprite?: Sprite;
  ornament: Graphics;
  overlayGfx: Graphics;
  appearance?:string;
}

interface UnitView {
  root: Node;
  animPivot: Node;
  spriteNode: Node;
  sprite: Sprite;
  outlineNode?: Node;
  outlineSprite?: Sprite;
  flashNode?: Node;
  flashSprite?: Sprite;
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
  readonly quality=new QualityController();
  public onComboBanner?: (text: string) => void;
  public onBossEnter?: (name: string, isBoss: boolean) => void;
  public onGoldCoins?: (screenX: number, screenY: number, count: number) => void;
  public readonly root: Node;
  public readonly mapScale: number;
  public readonly mapCenterY: number = 36;

  private readonly mapW: number;
  private readonly mapH: number;

  private readonly worldNode: Node;
  private readonly floorGfx: Graphics;
  private readonly decalGfx: Graphics;
  private readonly shotGfx: Graphics;
  private readonly linkGfx: Graphics;
  private readonly unitLayer: Node;
  private readonly statusGfx: Graphics;
  private readonly vfxGfx: Graphics;
  private readonly particleGfx: Graphics;
  private readonly textLayer: Node;
  private readonly flashOverlay: Graphics;

  public readonly particles = new ParticleSystem2D();
  public readonly groundEffects = new GroundEffectSystem();
  public readonly statusEffects = new StatusEffectSystem();
  public readonly cameraFeedback = new CameraFeedback();
  public readonly projectileEffects = new ProjectileEffectSystem();
  public readonly towerAnim = new TowerAnimationController();
  public readonly unitAnim = new UnitAnimationController();
  public readonly hitFlashPool = new HitFlashMaterialPool();
  private envReaction!: EnvironmentReaction;
  private readonly towerTx: TowerTransformOut = {
    dx: 0, dy: 0, scaleX: 1, scaleY: 1, flashAlpha: 0,
    justLanded: false, preCharge: 0, recoilAmount: 0, recoilDirX: 0, recoilDirY: 1,
  };

  private commanderView: UnitView | null = null;
  private towerViews = new Map<string, TowerView>();
  private enemyViews = new Map<number, UnitView>();
  private allyViews = new Map<number, UnitView>();
  private transientEffects: TransientEffect[] = [];
  private dustPuffs: Array<{ x: number; y: number; age: number; maxAge: number; size: number }> = [];
  private depthScratch: Node[] = [];
  private textPool:Node[]=[];
  private floatingLabels: FloatingLabel[] = [];

  private flashTimer = 0;
  private pulseClock = 0;
  private lastBaseHp = -1;
  private baseHitFlash = 0;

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

    // P1-9: Darkened cover-scaled backdrop sprite to eliminate black letterbox sidebars on wide/tall screens
    const coverScale = Math.max(920 / mapW, 1340 / mapH);
    const fillNode = createUINode('MapBackdropFill', mapW * coverScale, mapH * coverScale);
    const fillSp = fillNode.addComponent(Sprite);
    fillSp.sizeMode = Sprite.SizeMode.CUSTOM;
    fillSp.color = new Color(72, 82, 66, 255);
    fillNode.setPosition(0, this.mapCenterY, 0);
    this.worldNode.addChild(fillNode);
    this.backdropFill = fillSp;

    const mapNode = createUINode(
      'MapSprite',
      mapW * this.mapScale,
      mapH * this.mapScale,
    );
    const mapSp = mapNode.addComponent(Sprite);
    mapSp.sizeMode = Sprite.SizeMode.CUSTOM;
    mapNode.setPosition(0, this.mapCenterY, 0);
    this.worldNode.addChild(mapNode);

    this.background=mapSp;
    this.roads=this.createGfxLayer('CampaignRoads',this.worldNode);
    const living=createUINode('LivingLandscape',1052,1494);
    this.worldNode.addChild(living);
    this.scenery=createUINode('ForestScenery',720,980);
    this.worldNode.addChild(this.scenery);
    this.decalGfx = this.createGfxLayer('GroundDecalGfx', this.worldNode);
    this.floorGfx = this.createGfxLayer('FloorGfx', this.worldNode);
    this.linkGfx = this.createGfxLayer('LinkGfx', this.worldNode);

    this.unitLayer = createUINode('UnitLayer', 720, 1280);
    this.worldNode.addChild(this.unitLayer);

    this.statusGfx = this.createGfxLayer('StatusOverlayGfx', this.worldNode);
    this.shotGfx=this.createGfxLayer('Flights',this.worldNode);
    this.vfxGfx = this.createGfxLayer('VfxGfx', this.worldNode);
    this.particleGfx = this.createGfxLayer('ParticleBatchGfx', this.worldNode);

    // Layer 11: Foreground swaying canopy foliage, sunbeams, birds, butterflies, leaves, mist & fireflies
    const fgLiving=createUINode('ForegroundAtmosphere',1052,1494);
    this.worldNode.addChild(fgLiving);
    this.life=new LandscapeLife(living,fgLiving,assets.art,this.mapScale,this.mapCenterY);
    this.envReaction = new EnvironmentReaction(this.life, (mx, my) => this.mapToScreen(mx, my));

    this.textLayer = createUINode('FloatingTextLayer', 720, 1280);
    this.worldNode.addChild(this.textLayer);

    this.flashOverlay = this.createGfxLayer('FlashOverlay', this.root);
    this.hitFlashPool.preload();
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
    for (const n of this.textPool) n.destroy();
    this.textPool = [];
    this.lastSound.clear();
    this.voices = [];
    this.transientEffects = [];
    this.dustPuffs = [];
    this.particles.clear();
    this.groundEffects.clear();
    this.cameraFeedback.reset();
    this.towerAnim.reset();
    this.unitAnim.reset();
    this.envReaction.reset();
    this.flashTimer = 0;
    this.lastBaseHp = -1;
    this.baseHitFlash = 0;
    this.worldNode.setPosition(0, 0, 0);
  }

  private getQualityTier(state: GameState): QualityTier {
    if (state.progress?.quality === 'low') return 'low';
    if (this.quality.reduced) return 'medium';
    return 'high';
  }

  public render(
    state: GameState,
    inputMode: InputMode,
    selectedSlotId: string | null,
    dt: number,
  ): void {
    this.pulseClock += dt;
    const tier = this.getQualityTier(state);
    if (this.lastBaseHp >= 0 && state.baseHp < this.lastBaseHp) {
      this.baseHitFlash = 0.45;
      this.cameraFeedback.addShake(5.5, 0.22);
    }
    this.lastBaseHp = state.baseHp;
    if (this.baseHitFlash > 0 && dt > 0) {
      this.baseHitFlash = Math.max(0, this.baseHitFlash - dt);
    }
    this.consumeVfxEvents(state, tier);
    if (dt > 0) this.updateCameraShakeAndFlash(state, dt);

    this.paintMap(state);
    this.envReaction.setStageContext(
      state.run?.stage ?? 1,
      Object.values(state.mapData.enemyRoutes).filter((r): r is [number, number][] => Array.isArray(r)),
    );
    this.life.update(dt, this.quality.reduced, state.enemies);
    this.decalGfx.clear();
    this.groundEffects.updateAndDraw(this.decalGfx, dt);
    this.towerAnim.updateAndDrawSellGhosts(this.decalGfx, dt);
    this.drawFloorAndSlots(state, inputMode, selectedSlotId);
    this.drawPrismLinksAndZones(state);
    this.syncCommander(state, dt);
    this.syncTowers(state, dt, tier);
    this.syncAllies(state, dt);
    this.syncEnemies(state, dt, tier);
    this.drawDustPuffs(dt);
    this.sortBattleDepth();
    this.statusEffects.drawStatuses(
      this.statusGfx,
      state.enemies,
      (mx, my) => this.mapToScreen(mx, my),
      this.pulseClock,
    );
    this.drawTransientEffects(dt);
    this.particleGfx.clear();
    this.particles.updateAndDraw(this.particleGfx, dt);
    this.unitAnim.updateAndDrawDeathGhosts(this.particleGfx, dt);
    this.envReaction.updateAndDraw(this.particleGfx, dt);
    this.updateFloatingLabels(dt);
  }

  private lastSound=new Map<string,number>();
  private voices:number[]=[];
  private consumeVfxEvents(state: GameState, tier: QualityTier): void {
    const cues=new Map<string,number>();
    for(const ev of state.vfxQueue){
      if(ev.type==='sound')cues.set(ev.key,ev.priority);
      else if(ev.type==='ring_burst'&&ev.style&&ev.style!=='ascend'&&ev.style!=='sigil')cues.set(ev.style,2);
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
    const limit=this.quality.reduced?24:80;
    for(const ev of state.vfxQueue){
      if(this.transientEffects.length>=limit&&(
        ev.type==='ring_burst'&&!ev.label&&!ev.style||ev.type==='laser'||ev.type==='chain_lightning'))continue;
      if(this.quality.reduced&&ev.type==='floating_text'&&!ev.important)continue;
      this.handleVfxEvent(state,ev,tier);
    }
    state.vfxQueue.length=0;
  }

  private handleVfxEvent(state: GameState, ev: VfxEvent, tier: QualityTier): void {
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
          duration: ev.style==='ascend'||ev.style==='sigil'?.8:ev.style==='summon'?.65:.48,
          remaining: ev.style==='ascend'||ev.style==='sigil'?.8:ev.style==='summon'?.65:.48,
          color: hexToColor(ev.colorHex),
          x: ev.x,
          y: ev.y,
          radius: ev.radius,
        });
        if (ev.radius >= 55 && ev.style !== 'ascend' && ev.style !== 'sigil') {
          const el =
            ev.style === 'fire' || ev.style === 'ice' || ev.style === 'poison' || ev.style === 'dark'
              ? ev.style
              : undefined;
          this.envReaction.triggerImpact(ev.x, ev.y, ev.radius, el, ev.radius >= 95);
        }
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
        {
          const p = this.mapToScreen(ev.x, ev.y);
          this.groundEffects.addDecal('scorch', p.x, p.y, 72, 4.2, tier);
          this.particles.emitElementBurst(p.x, p.y, 'fire', tier);
          this.envReaction.triggerImpact(ev.x, ev.y, 260, 'fire', true);
          this.cameraFeedback.addShake(7, 0.24);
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
      case 'tower_build': {
        // Dust & landing ground ring emit strictly at build landing (0.28s) in syncTowers.
        this.towerAnim.onBuild(ev.slotId);
        break;
      }
      case 'tower_upgrade': {
        this.towerAnim.onUpgrade(ev.slotId, ev.level);
        const p = this.mapToScreen(ev.x, ev.y);
        this.particles.emitBuildDust(p.x, p.y, 10, tier);
        break;
      }
      case 'tower_sell': {
        const p = this.mapToScreen(ev.x, ev.y);
        this.towerAnim.onSell('', p.x, p.y + 8, ev.facility);
        this.particles.emitSellDebris(p.x, p.y, tier);
        if (ev.refund > 0) {
          this.onGoldCoins?.(p.x, p.y + 12, Math.min(5, Math.max(1, Math.ceil(ev.refund / 25))));
        }
        break;
      }
      case 'tower_fire': {
        this.towerAnim.onFire(ev.slotId, ev.targetX - ev.x, ev.targetY - ev.y);
        break;
      }
      case 'unit_hit': {
        const target = state.enemies.find((e) => e.uid === ev.uid);
        this.unitAnim.onHit(ev.uid, ev.isCrit, ev.heavy, !!target?.isBoss, !!ev.isDot);
        const p = this.mapToScreen(ev.x, ev.y);
        const mat = ev.frozen
          ? 'ice'
          : ev.armor > 0.25
            ? 'armor'
            : ev.element
              ? 'magic'
              : 'normal';
        this.particles.emitHitBurst(p.x, p.y + 10, mat, ev.isCrit, tier);
        if (ev.heavy && !ev.isCrit) {
          this.cameraFeedback.addShake(1.6, 0.08);
        }
        if (ev.element === 'fire') {
          this.groundEffects.addDecal('scorch', p.x, p.y - 2, 18, 2.0, tier);
        } else if (ev.element === 'ice' && ev.frozen) {
          this.groundEffects.addDecal('frost', p.x, p.y - 2, 20, 2.2, tier);
        } else if (ev.element === 'poison') {
          this.groundEffects.addDecal('poison_stain', p.x, p.y - 2, 18, 2.4, tier);
        }
        break;
      }
      case 'unit_death': {
        const p = this.mapToScreen(ev.x, ev.y);
        this.unitAnim.spawnDeathGhost(p, ev.role, !!ev.isBoss, !!ev.elite, ev.element, tier);
        this.particles.emitDeathBurst(p.x, p.y + 8, ev.role, ev.element, !!ev.isBoss, tier);
        if (ev.isBoss) {
          this.cameraFeedback.addShake(6.5, 0.24);
          this.groundEffects.addDecal('crack', p.x, p.y, 44, 3.8, tier);
          this.envReaction.triggerImpact(ev.x, ev.y, 200, ev.element === 'prism' ? undefined : ev.element, true);
        } else if (ev.role === 5 || ev.role === 13) {
          this.cameraFeedback.addShake(2.2, 0.12);
          this.groundEffects.addDecal('crack', p.x, p.y, 26, 2.2, tier);
        }
        if (ev.gold > 0) {
          this.onGoldCoins?.(p.x, p.y + 10, ev.isBoss ? 6 : ev.elite ? 4 : 1);
        }
        break;
      }
      case 'element_reaction': {
        const p = this.mapToScreen(ev.x, ev.y);
        this.particles.emitReactionBurst(p.x, p.y + 8, ev.kind, tier);
        if (ev.kind === 'electro_frost') {
          this.groundEffects.addDecal('frost', p.x, p.y, 34, 2.8, tier);
        } else if (ev.kind === 'toxic_fire') {
          this.groundEffects.addDecal('scorch', p.x, p.y, 34, 2.8, tier);
        }
        this.envReaction.triggerImpact(ev.x, ev.y, 130, undefined, true);
        break;
      }
      case 'boss_enter':
        this.onBossEnter?.(ev.name, ev.isBoss);
        if (ev.isBoss) {
          this.cameraFeedback.addShake(4.2, 0.16);
        }
        break;
      case 'floating_text':
        if (ev.text.includes('连杀') && this.onComboBanner) {
          this.onComboBanner(ev.text);
          break;
        }
        this.spawnFloatingText(
          ev.x,
          ev.y,
          ev.text,
          ev.colorHex,
          Boolean(ev.important),
        );
        break;
      case 'wave_call':
        this.transientEffects.push({
          kind: 'wave_call',
          duration: 1.05,
          remaining: 1.05,
          color: new Color(255, 224, 96, 255),
          x: ev.x,
          y: ev.y,
          radius: 78,
        });
        break;
      case 'screen_shake':
        this.cameraFeedback.addShake(ev.intensity, ev.duration);
        break;
    }
  }

  private updateCameraShakeAndFlash(state: GameState, dt: number): void {
    const shake = this.cameraFeedback.step(dt, state.settings.screenShake);
    this.worldNode.setPosition(shake.ox, shake.oy, 0);

    this.flashOverlay.clear();
    if (this.flashTimer > 0 && state.settings.strongFlash) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      const alpha = Math.round((this.flashTimer / 0.28) * 160);
      this.flashOverlay.fillColor = new Color(255, 220, 170, alpha);
      this.flashOverlay.fillRect(-360, -640, 720, 1280);
    }
  }

  private backdropFill!: Sprite;
  private background!:Sprite;
  private roads!:Graphics;
  private scenery!:Node;
  private pads=new Map<string,Node>();
  private life:LandscapeLife;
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
    const background=this.assets.art.get('current-land');
    this.backdropFill.spriteFrame=background??null;
    this.background.spriteFrame=background??null;
    if(background)this.life.open(stage);
    for(const slot of map.towerSlots){
      if(stage===5)continue; // The original twin bridge map includes these pads.
      const p=this.mapToScreen(slot.x,slot.y);
      const node=createUINode('Pad-'+slot.id,64,64);
      node.setPosition(p.x,p.y,0);this.scenery.addChild(node);
      const sp=node.addComponent(Sprite);sp.sizeMode=Sprite.SizeMode.CUSTOM;
      sp.spriteFrame=this.assets.art.get('props-14')!;
      this.pads.set(slot.id,node);
    }
    if(stage!==5){
      for(const route of new Set(Object.values(map.enemyRoutes).filter(Boolean))){
        if(!route||route.length<2)continue;
        const [x0,y0]=route[0];
        const nextPt=route[Math.min(3,route.length-1)];
        const ddx=nextPt[0]-x0,ddy=nextPt[1]-y0;
        const len=Math.max(1,Math.hypot(ddx,ddy));
        const ux=ddx/len,uy=ddy/len;
        // Place directional spawn arrow ~68px inward from the edge along the entry vector
        const ax=Math.min(1002,Math.max(50,x0+ux*68));
        const ay=Math.min(1360,Math.max(82,y0+uy*68));
        const tip=this.mapToScreen(ax+ux*14,ay+uy*14);
        const tailL=this.mapToScreen(ax-ux*12-uy*14,ay-uy*12+ux*14);
        const tailR=this.mapToScreen(ax-ux*12+uy*14,ay-uy*12-ux*14);
        g.strokeColor=new Color(72,22,12,210);g.lineWidth=7.5;
        g.moveTo(tailL.x,tailL.y);g.lineTo(tip.x,tip.y);g.lineTo(tailR.x,tailR.y);g.stroke();
        g.strokeColor=new Color(224,68,38,245);g.lineWidth=4.2;
        g.moveTo(tailL.x,tailL.y);g.lineTo(tip.x,tip.y);g.lineTo(tailR.x,tailR.y);g.stroke();
      }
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
        (fac) => state.price(fac),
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
        const pulse = 0.5 + 0.5 * Math.sin(this.pulseClock * 4.4);

        if (canAffordAny && !isSelected) {
          g.strokeColor = new Color(255, 224, 96, Math.round(115 + 115 * pulse));
          g.lineWidth = 2.4;
          g.ellipse(p.x, p.y, r * (1.06 + 0.14 * pulse), r * (0.76 + 0.1 * pulse));
          g.stroke();
        }
        if(isSelected){
          g.strokeColor=hexToColor('#FFF0A6');g.lineWidth=2.6;
          g.ellipse(p.x,p.y,r*1.2,r*.87);g.stroke();
        }
        const arm=r*.33;
        for(const offset of [-2,0]){
          g.lineWidth=offset?5.5:3.8;
          g.strokeColor=offset?hexToColor('#4A2D18'):canAffordAny?new Color(255,244,148,Math.round(215+40*pulse)):hexToColor('#B9A78B');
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

        // Bronze, silver and gold pips remain legible above the forest floor.
        const rank=Math.min(tower.level,3);
        for(let j=0;j<rank;j++){
          const x=p.x+(j-(rank-1)/2)*12,y=p.y-r*.65;
          g.fillColor=new Color(45,30,19);g.circle(x,y,5.5);g.fill();
          g.fillColor=rank===3?new Color(255,211,75):rank===2?new Color(211,237,255):new Color(216,144,85);
          g.moveTo(x,y+4);g.lineTo(x+4,y);g.lineTo(x,y-4);g.lineTo(x-4,y);g.close();g.fill();
        }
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
            const origin=tower.guard?this.mapToScreen(tower.guard.x,tower.guard.y):p;
            const rr = range * this.mapScale;
            // Kingdom Rush translucent emerald range fill + glowing green-white perimeter ring
            g.fillColor = new Color(82, 236, 126, 38);
            g.circle(origin.x, origin.y, rr);
            g.fill();
            g.lineWidth = 3;
            g.strokeColor = new Color(172, 255, 186, 205);
            g.circle(origin.x, origin.y, rr);
            g.stroke();
            if(tower.rally){
              const flag=inputMode.type==='rally'&&inputMode.group?tower.second!:tower.rally;
              const dest=this.mapToScreen(flag.x,flag.y);
              g.lineWidth = 2.5;
              g.strokeColor=new Color(99,255,185,230);
              g.moveTo(p.x,p.y);g.lineTo(dest.x,dest.y);g.stroke();
              g.circle(dest.x,dest.y,10);g.stroke();
              if(inputMode.type==='rally'){
                g.fillColor=new Color(69,242,141,37);
                g.circle(p.x,p.y,state.towerStats(tower).deployment*this.mapScale);g.fill();
                g.lineWidth=3;g.circle(p.x,p.y,state.towerStats(tower).deployment*this.mapScale);g.stroke();
              }
            }
          }
        }
      }
    }

    if (
      state.run &&
      state.run.stage <= 2 &&
      state.run.next === 1 &&
      state.towers.length === 0 &&
      !selectedSlotId &&
      state.gold >= minFacilityCost &&
      state.mapData.towerSlots.length > 0
    ) {
      const first = state.mapData.towerSlots[0];
      const fp = this.mapToScreen(first.x, first.y);
      const bob = Math.sin(this.pulseClock * 5.2) * 7;
      const ay = fp.y + 34 + bob;
      g.fillColor = new Color(36, 20, 8, 225);
      g.moveTo(fp.x, ay - 2);
      g.lineTo(fp.x - 13, ay + 16);
      g.lineTo(fp.x - 5, ay + 16);
      g.lineTo(fp.x - 5, ay + 30);
      g.lineTo(fp.x + 5, ay + 30);
      g.lineTo(fp.x + 5, ay + 16);
      g.lineTo(fp.x + 13, ay + 16);
      g.close();
      g.fill();
      g.fillColor = hexToColor('#FFE46B');
      g.moveTo(fp.x, ay + 1);
      g.lineTo(fp.x - 10, ay + 14);
      g.lineTo(fp.x - 3, ay + 14);
      g.lineTo(fp.x - 3, ay + 28);
      g.lineTo(fp.x + 3, ay + 28);
      g.lineTo(fp.x + 3, ay + 14);
      g.lineTo(fp.x + 10, ay + 14);
      g.close();
      g.fill();
    }

    // P1-10: Castle / Base HP bar above the gatehouse, flashing red on hit
    const basePos = this.mapToScreen(state.mapData.base.x, state.mapData.base.y);
    const barW = 74;
    const barH = 8;
    const by = basePos.y + 38;
    const hpFrac = Math.max(0, Math.min(1, state.baseHp / Math.max(1, state.baseMaxHp)));
    const flash = this.baseHitFlash > 0 && Math.floor(this.baseHitFlash * 16) % 2 === 0;
    g.fillColor = flash ? new Color(255, 65, 65, 240) : new Color(18, 16, 14, 225);
    g.roundRect(basePos.x - barW * 0.5 - 2, by - 2, barW + 4, barH + 4, 4);
    g.fill();
    g.fillColor = new Color(36, 20, 22, 235);
    g.roundRect(basePos.x - barW * 0.5, by, barW, barH, 3);
    g.fill();
    g.fillColor = flash
      ? new Color(255, 110, 110, 255)
      : hpFrac > 0.5
        ? new Color(76, 226, 134, 255)
        : hpFrac > 0.25
          ? new Color(255, 198, 72, 255)
          : new Color(245, 76, 76, 255);
    if (hpFrac > 0) {
      g.roundRect(basePos.x - barW * 0.5, by, Math.max(4, barW * hpFrac), barH, 3);
      g.fill();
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

    const { supportBeams, idleEdges } = getTowerScreenLinks(state.prismNetwork.getSnapshots());
    // 1. 待机态（K=0）：展示同联动网络光棱塔之间的微弱共振细线
    for (const edge of idleEdges) {
      const p0 = this.mapToScreen(edge.from.x, edge.from.y);
      const p1 = this.mapToScreen(edge.to.x, edge.to.y);
      g.lineWidth = 2.0;
      g.strokeColor = new Color(90, 224, 255, 58);
      g.moveTo(p0.x, p0.y);
      g.lineTo(p1.x, p1.y);
      g.stroke();
    }

    // 2. 活跃态（K>=1）：每座空闲充能塔（N-K）向距离最近的攻击主体发射细充能光束与流动能量点
    for (const beam of supportBeams) {
      const fp = this.mapToScreen(beam.from.x, beam.from.y);
      const mp = this.mapToScreen(beam.to.x, beam.to.y);
      g.lineWidth = 4.2;
      g.strokeColor = new Color(0, 229, 255, 118);
      g.moveTo(fp.x, fp.y);
      g.lineTo(mp.x, mp.y);
      g.stroke();
      g.lineWidth = 1.6;
      g.strokeColor = new Color(210, 252, 255, 225);
      g.moveTo(fp.x, fp.y);
      g.lineTo(mp.x, mp.y);
      g.stroke();

      const t = (this.pulseClock * 1.8) % 1;
      const dotX = fp.x + (mp.x - fp.x) * t;
      const dotY = fp.y + (mp.y - fp.y) * t;
      g.fillColor = new Color(235, 255, 255, 255);
      g.circle(dotX, dotY, 3.6);
      g.fill();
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

  private drawShots(state: GameState) {
    this.projectileEffects.drawShots(
      this.shotGfx,
      state,
      (mx, my) => this.mapToScreen(mx, my),
      this.mapScale,
    );
  }

  private sortBattleDepth(): void {
    const children = this.unitLayer.children;
    const n = children.length;
    const order = this.depthScratch;
    order.length = n;
    for (let i = 0; i < n; i++) order[i] = children[i];
    order.sort((a, b) => b.position.y - a.position.y || a.position.x - b.position.x);
    for (let i = 0; i < n; i++) {
      if (children[i] !== order[i]) order[i].setSiblingIndex(i);
    }
    order.length = 0;
  }

  private createUnitView(
    name: string,
    clips: Record<string, AnimClipSpec>,
    spriteMap: Map<string, SpriteFrame>,
    defaultFacingRight: boolean,
    renderScale: number,
    gait: WalkGait = 'nimble',
  ): UnitView {
    const root = createUINode(name, 80, 80);
    this.unitLayer.addChild(root);

    let shadowNode: Node | undefined;
    const isEnemy = name.startsWith('Enemy_');
    if (Object.keys(clips).length > 0 && !name.startsWith('Tower_')) {
      const shadow = createUINode('GroundContact', 80, 28);
      const ink = shadow.addComponent(Graphics);
      const width = (isEnemy ? 84 : 79) * renderScale;
      ink.fillColor = new Color(14, 18, 12, isEnemy ? 102 : 56);
      ink.ellipse(0, 0, width, width * 0.36);
      ink.fill();
      ink.fillColor = new Color(10, 14, 10, isEnemy ? 148 : 85);
      ink.ellipse(0, 0, width * 0.74, width * 0.24);
      ink.fill();
      root.addChild(shadow);
      shadowNode = shadow;
    }

    // Dedicated AnimPivot isolates hit-squash / attack-lunge / fly-lift (set absolutely)
    // from SpriteAnimDriver's gait & base scale on spriteNode, preventing any dt=0 drift.
    const animPivot = createUINode('AnimPivot', 80, 80);
    root.addChild(animPivot);

    let outlineNode: Node | undefined;
    let outlineSprite: Sprite | undefined;
    const pivot = defaultFacingRight ? this.assets.heroAnims.frame : this.assets.enemyAnims.frame;
    if (isEnemy) {
      outlineNode = createUINode('OutlineSprite', 320, 384);
      outlineNode.getComponent(UITransform)!.setAnchorPoint(pivot.pivotX, 1 - pivot.pivotY);
      outlineSprite = outlineNode.addComponent(Sprite);
      outlineSprite.sizeMode = Sprite.SizeMode.RAW;
      outlineSprite.trim = false;
      outlineSprite.color = new Color(255, 244, 200, 175);
      animPivot.addChild(outlineNode);
    }

    const spriteNode = createUINode('Sprite', 320, 384);
    spriteNode.getComponent(UITransform)!.setAnchorPoint(pivot.pivotX, 1 - pivot.pivotY);
    const sprite = spriteNode.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.RAW;
    sprite.trim = false;
    animPivot.addChild(spriteNode);

    let flashNode: Node | undefined;
    let flashSprite: Sprite | undefined;
    if (isEnemy) {
      flashNode = createUINode('HitFlashOverlay', 320, 384);
      flashNode.getComponent(UITransform)!.setAnchorPoint(pivot.pivotX, 1 - pivot.pivotY);
      flashSprite = flashNode.addComponent(Sprite);
      flashSprite.sizeMode = Sprite.SizeMode.RAW;
      flashSprite.trim = false;
      flashSprite.color = new Color(255, 255, 255, 0);
      flashNode.active = false;
      animPivot.addChild(flashNode);
    }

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
      shadowNode,
      gait,
    );

    return { root, animPivot, spriteNode, sprite, outlineNode, outlineSprite, flashNode, flashSprite, driver, hpBg, badgeLabel };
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
        unit.rig.root.setSiblingIndex(unit.animPivot.getSiblingIndex() + 1);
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

  // Local coordinates of the 74 x 89 building sprite. Draw once per upgrade.
  private paintUpgrade(g:Graphics,t:TowerInstance){
    g.clear();
    if(t.level<2)return;
    const gold=t.level>=3;
    const trim=hexToColor(gold?'#FFDC79':'#C1DBE9');
    const ink=hexToColor('#392635');
    const accent=hexToColor(t.element?ConfigStore.elements[t.element].colorHex:ConfigStore.facilities[t.facility].colorHex);
    const shape=(color:Color,points:number[])=>{
      g.fillColor=color;g.strokeColor=ink;g.lineWidth=1.6;
      g.moveTo(points[0],points[1]);
      for(let i=2;i<points.length;i+=2)g.lineTo(points[i],points[i+1]);
      g.close();g.fill();g.stroke();
    };
    const gem=(x:number,y:number,r:number)=>{
      shape(accent,[x,y+r*1.55,x+r,y,x,y-r*1.55,x-r,y]);
      g.fillColor=Color.WHITE;g.circle(x-1,y+2,1.4);g.fill();
    };
    for(const d of [-1,1]){
      const x=d*32;
      shape(trim,[d*18,-34,d*37,-26,d*39,-14,d*32,-19,d*29,-25,d*18,-29]);
      if(t.facility==='barracks'){
        g.fillColor=trim;g.fillRect(x-1.5,-22,3,gold?54:40);
        const y=gold?31:17;
        shape(hexToColor(gold?'#CB3430':'#326AAF'),[x,y,x+16*d,y-5,x+12*d,y-10,x+17*d,y-15,x,y-12]);
        if(gold)gem(x,y+3,3);
      }else if(t.facility==='prism'){
        shape(trim,[x,-18,d*44,-2,d*41,gold?28:14,d*34,2,d*27,-5]);
        gem(d*39,gold?20:9,gold?5:3);
      }else if(t.facility==='matrix'){
        g.strokeColor=trim;g.lineWidth=2;
        g.moveTo(x,-15);g.lineTo(d*43,4);g.lineTo(x,25);g.stroke();
        gem(d*43,4,5);if(gold)gem(x,25,4);
      }else{
        shape(trim,[d*23,-24,d*40,-16,d*43,9,d*34,19,d*24,8]);
        for(let i=0;i<(gold?3:2);i++){
          g.fillColor=ink;g.fillRect(x-4,i*7-12,9,5);
          g.fillColor=accent;g.fillRect(x-3,i*7-11,7,3);
        }
      }
    }
    if(gold){
      shape(trim,[-15,33,-19,46,-7,40,0,52,7,40,19,46,15,33]);
      gem(0,41,5);
    }
  }

  private syncTowers(state: GameState, dt: number, tier: QualityTier = 'high'): void {
    const activeIds = new Set(state.towers.map((t) => t.slotId));
    this.towerAnim.removeMissing(activeIds);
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
          stand.addChild(unit.animPivot);
          const rigParts = this.assets.heroRigParts.get(heroId);
          if (rigParts && rigParts.size > 0) {
            unit.rig = new HeroRig(stand, heroId, rigParts, 0.16);
          }
          stand.setSiblingIndex(1);
        }
        const trim=createUINode('RankOrnaments',120,116);
        building.addChild(trim);
        const partPivot = createUINode('AttackPartPivot', 74, 89);
        const partSprite = partPivot.addComponent(Sprite);
        partSprite.sizeMode = Sprite.SizeMode.CUSTOM;
        partSprite.trim = false;
        partPivot.active = false;
        building.addChild(partPivot);
        const overlayNode = createUINode('FacilityAnimOverlay', 120, 130);
        building.addChild(overlayNode);
        view = {
          ...unit,
          facilitySprite,
          partPivot,
          partSprite,
          ornament: trim.addComponent(Graphics),
          overlayGfx: overlayNode.addComponent(Graphics),
        };
        this.towerViews.set(tower.slotId, view);
      }

      const base=this.mapToScreen(tower.x,tower.y);
      const pos=tower.guard&&tower.heroId?this.mapToScreen(tower.guard.x,tower.guard.y):base;
      const baseScale = 1 + 0.07 * (tower.level - 1);
      const preCharge = this.computeTowerPreCharge(state, tower);
      this.towerAnim.computeTransform(tower.slotId, baseScale, dt, this.towerTx, preCharge);
      if (this.towerTx.justLanded) {
        this.particles.emitBuildDust(base.x, base.y, 12, tier);
        this.groundEffects.addDecal('dust_ring', base.x, base.y - 6, 30, 1.4, tier);
      }
      view.badgeLabel.node.setPosition(base.x-pos.x,base.y-pos.y-34,0);
      view.facilitySprite.node.setPosition(base.x-pos.x+this.towerTx.dx,30+base.y-pos.y+this.towerTx.dy,0);
      view.root.getChildByName('GarrisonStand')?.setPosition(Math.abs(base.x-pos.x)+Math.abs(base.y-pos.y)<5?25:0,13,0);
      view.facilitySprite.node.setScale(this.towerTx.scaleX,this.towerTx.scaleY,1);
      view.root.setPosition(pos.x, pos.y + 8, 0);

      const facilityId = tower.facility === 'matrix'
        ? 'matrix-' + (tower.element??state.activeElement)
        : tower.facility === 'superweapon'
          ? 'superweapon-' + state.activeSuperweapon
          : tower.facility;
      const appearance=facilityId+'-'+tower.level;
      if(view.appearance!==appearance){
        view.appearance=appearance;
        this.paintUpgrade(view.ornament,tower);
      }
      const layeredBase = this.assets.facilitySprites.get(facilityId + '-base');
      const layeredPart = this.assets.facilitySprites.get(facilityId + '-part');
      const hasLayeredArt = Boolean(layeredBase && layeredPart);
      const frame = hasLayeredArt ? layeredBase : this.assets.facilitySprites.get(facilityId);
      if (frame && view.facilitySprite.spriteFrame !== frame) {
        view.facilitySprite.spriteFrame = frame;
      }
      if (view.partPivot && view.partSprite) {
        if (hasLayeredArt && layeredPart) {
          view.partPivot.active = true;
          if (view.partSprite.spriteFrame !== layeredPart) {
            view.partSprite.spriteFrame = layeredPart;
          }
          this.animateLayeredTowerPart(view.partPivot, tower, state);
        } else {
          view.partPivot.active = false;
        }
      }
      this.towerAnim.drawFacilityOverlay(view.overlayGfx, tower, state, this.pulseClock, hasLayeredArt);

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
        // Unified transform lives in towerAnim.computeTransform (never overwrite scale here).
        const roleTag = getPrismRoleLabel(
          tower.prismRole,
          tower.prismNetworkSize ?? 1,
          tower.prismActiveCount ?? 0,
          tower.prismMultiplier,
        );
        view.badgeLabel.string = `${roleTag} Lv${tower.level}`;
        view.badgeLabel.color =
          tower.prismRole === 'active' && tower.prismMultiplier >= 2
            ? new Color(255, 228, 120, 255)
            : tower.prismRole === 'support'
              ? new Color(110, 212, 245, 235)
              : new Color(130, 245, 255, 255);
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

  /**
   * Computes passive 0..1 pre-charge anticipation right BEFORE a tower's next shot fires,
   * without touching attackTimer, range, targeting, or damage rules.
   */
  private computeTowerPreCharge(state: GameState, tower: TowerInstance): number {
    if (tower.facility !== 'prism' && tower.facility !== 'matrix') return 0;
    if (tower.facility === 'prism' && tower.prismRole !== 'active' && !tower.isPrismMain) return 0;
    const preWindow = 0.18;
    if (tower.attackTimer <= 0 || tower.attackTimer > preWindow) return 0;
    const range = state.towerStats(tower).range;
    const rangeSq = range * range;
    for (const e of state.enemies) {
      if (e.dead) continue;
      const dx = e.x - tower.x;
      const dy = e.y - tower.y;
      if (dx * dx + dy * dy <= rangeSq) {
        return Math.max(0, Math.min(1, 1 - tower.attackTimer / preWindow));
      }
    }
    return 0;
  }

  /**
   * Drives the independent moving painted layer (`*-part.png`) on top of the static base (`*-base.png`).
   * Keeps the building foundation grounded while crystals float, flags sway, cores pulse, and gears turn.
   */
  private animateLayeredTowerPart(partPivot: Node, tower: TowerInstance, state: GameState): void {
    const st = this.towerAnim.getState(tower.slotId);
    const t = this.pulseClock + (st?.idlePhase ?? 0);
    const pre = this.towerTx.preCharge;
    const rec = this.towerTx.recoilAmount;
    let px = 0;
    let py = 0;
    let sx = 1;
    let sy = 1;
    let angle = 0;

    if (tower.facility === 'prism') {
      // Floating crystal prism bobs smoothly, contracts during pre-charge, kicks back on laser fire
      py = Math.sin(t * 2.8) * 3.4 - pre * 2.8 + rec * this.towerTx.recoilDirY * 3.2;
      px = -rec * this.towerTx.recoilDirX * 3.2;
      sx = 1 - pre * 0.1 + rec * 0.08;
      sy = 1 - pre * 0.08 + rec * 0.1;
      angle = Math.sin(t * 1.6) * 2.4;
    } else if (tower.facility === 'matrix') {
      const el = tower.element ?? state.activeElement;
      if (el === 'ice') {
        py = Math.sin(t * 2.5) * 3.2 - pre * 2.2;
        sx = 1 + pre * 0.06;
        sy = 1 + pre * 0.06;
      } else if (el === 'fire') {
        py = Math.sin(t * 6.0) * 1.4 + rec * 2.4;
        sx = 1 + Math.sin(t * 9.5) * 0.035 + pre * 0.08;
        sy = 1 + Math.cos(t * 8.2) * 0.045 + pre * 0.08;
      } else if (el === 'electric') {
        py = Math.sin(t * 3.4) * 2.2 - pre * 2.0;
        angle = Math.sin(t * 5.2) * 3.0;
        sx = 1 + pre * 0.07;
        sy = 1 + pre * 0.07;
      } else if (el === 'poison') {
        py = Math.sin(t * 2.2) * 1.8;
        sx = 1 + Math.sin(t * 3.2) * 0.04 + pre * 0.05;
        sy = 1 - Math.sin(t * 3.2) * 0.04 - pre * 0.05;
      } else {
        // dark matrix slow vortex breathe
        py = Math.sin(t * 2.0) * 2.6;
        sx = 1 - pre * 0.12 + rec * 0.1;
        sy = 1 - pre * 0.12 + rec * 0.1;
        angle = Math.sin(t * 1.5) * 4.5;
      }
      px -= rec * this.towerTx.recoilDirX * 2.8;
      py += rec * this.towerTx.recoilDirY * 2.4;
    } else if (tower.facility === 'barracks') {
      // Pennant banner flutters gently in the wind while remaining attached to the flagpole
      px = Math.sin(t * 3.8) * 0.6;
      py = Math.sin(t * 4.4) * 0.7;
      angle = Math.sin(t * 4.2) * 3.6;
      sx = 1 + Math.sin(t * 5.2) * 0.035;
    } else if (tower.facility === 'superweapon') {
      // Circular reactor iris rotates continuously inside its golden bezel cavity
      const ready = state.superweaponCooldown <= 0;
      angle = -((t * (ready ? 52 : 18)) % 360);
      sx = ready ? 1 + 0.035 * (0.5 + 0.5 * Math.sin(t * 5.5)) : 1;
      sy = sx;
    }

    partPivot.setPosition(px, py, 0);
    partPivot.setScale(sx, sy, 1);
    partPivot.angle = angle;
  }

  public getEnemyViewForTest(uid: number): UnitView | undefined {
    return this.enemyViews.get(uid);
  }

  public getTowerViewForTest(slotId: string): TowerView | undefined {
    return this.towerViews.get(slotId);
  }

  public getEnvReactionForTest(): EnvironmentReaction {
    return this.envReaction;
  }

  public getDebugStats(): {
    enemies: number;
    towers: number;
    allies: number;
    particles: number;
    decals: number;
    deathGhosts: number;
    transientEffects: number;
    floatingLabels: number;
  } {
    return {
      enemies: this.enemyViews.size,
      towers: this.towerViews.size,
      allies: this.allyViews.size,
      particles: this.particles.getActiveCount(),
      decals: this.groundEffects.getActiveCount(),
      deathGhosts: this.unitAnim.getActiveDeathGhostCount(),
      transientEffects: this.transientEffects.length,
      floatingLabels: this.floatingLabels.length,
    };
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

  private syncEnemies(state: GameState, dt: number, _tier: QualityTier = 'high'): void {
    const activeIds = new Set(state.enemies.map((e) => e.uid));
    this.unitAnim.removeMissing(activeIds);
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
        const gait: WalkGait =
          e.isBoss || e.configId === 'goblin-giant' || e.role === 5 || e.role === 13 || e.role === 15
            ? 'heavy'
            : e.configId === 'swift-spider' || e.role === 1 || e.role === 6 || e.role === 7 || e.role === 8
              ? 'scurry'
              : e.configId === 'shield-goblin' || e.role === 2 || e.role === 12 || e.role === 14
                ? 'march'
                : 'nimble';
        view = this.createUnitView(
          `Enemy_${e.uid}`,
          clips,
          this.assets.enemySprites,
          false,
          e.renderScale * 0.85 * 1.18,
          gait,
        );
        this.enemyViews.set(e.uid, view);
      }

      const pos = this.mapToScreen(e.x, e.y);
      view.root.setPosition(pos.x, pos.y, 0);
      const stunned = !e.dead && (e.freezeTimer > 0 || e.moveState === EnemyMoveState.STUNNED);
      const hpRatio = e.hp / Math.max(1, e.maxHp);
      const uStep = this.unitAnim.stepUnit(e.uid, dt, hpRatio, e.animState === 'attack');
      const slowStrideMult = e.slowTimer > 0 ? Math.max(0.4, 1 - e.slowRatio) : 1;
      // A hit while advancing should not keep restarting a stationary recoil clip.
      const movingHit=view.driver.articulated && e.animState==='hit' &&
        e.moveState===EnemyMoveState.MOVING && Math.hypot(e.vx??0,e.vy??0)>0.1;
      const planted = view.driver.play(
        movingHit?'move':e.animState,
        e.facingRight,
        stunned ? 0 : uStep.effectiveAnimDt * slowStrideMult,
        pos,
      );
      const flyLift =
        e.unitDomain === 'flying' && !e.dead
          ? (e.flyHeight ?? MOVEMENT_CONFIG.defaultFlyHeight) * this.mapScale
          : 0;
      // Set animPivot transform ABSOLUTELY every frame so dt=0 / pause / freeze / stun
      // can NEVER multiply or accumulate squash/scale onto spriteNode.
      view.animPivot.setScale(uStep.scaleX, uStep.scaleY, 1);
      view.animPivot.setPosition(0, flyLift, 0);

      if (view.outlineNode && view.outlineSprite) {
        view.outlineNode.active = view.spriteNode.active && !e.dead;
        if (view.outlineNode.active) {
          view.outlineSprite.spriteFrame = view.sprite.spriteFrame;
          const sp = view.spriteNode.position;
          const sc = view.spriteNode.scale;
          view.outlineNode.setPosition(sp.x, sp.y - 1.5, 0);
          view.outlineNode.setScale(sc.x * 1.09, sc.y * 1.09, 1);
        }
      }
      view.hpBg.node.setPosition(0, flyLift, 0);
      view.badgeLabel.node.setPosition(0, -34 + flyLift, 0);
      if (planted && !e.dead && e.unitDomain !== 'flying' && !this.quality.reduced && this.dustPuffs.length < 40) {
        const heavy = e.isBoss || e.configId === 'goblin-giant' || e.role === 5 || e.role === 13;
        this.dustPuffs.push({
          x: pos.x + (e.facingRight ? -4 : 4),
          y: pos.y - 2,
          age: 0,
          maxAge: heavy ? 0.42 : 0.3,
          size: heavy ? 6.5 : 3.8,
        });
      }

      let baseColor = Color.WHITE;
      if (e.freezeTimer > 0) {
        baseColor = new Color(130, 225, 255, 255);
      } else if (e.burnTimer > 0) {
        baseColor = new Color(255, 175, 120, 255);
      } else if (e.darkMarkTimer > 0) {
        baseColor = new Color(210, 155, 255, 255);
      } else if (e.elite) {
        baseColor = new Color(255, 195, 86, 255);
      } else if (e.isBoss) {
        baseColor = new Color(255, 127, 95, 255);
      }
      view.sprite.color = baseColor;
      this.hitFlashPool.applyToUnit(view.sprite, view.flashSprite, e.dead ? 0 : uStep.flashRatio);
      if (view.flashNode && view.flashNode.active) {
        const sp = view.spriteNode.position;
        const sc = view.spriteNode.scale;
        view.flashNode.setPosition(sp.x, sp.y, 0);
        view.flashNode.setScale(sc.x, sc.y, 1);
        view.flashNode.angle = view.spriteNode.angle;
      }

      if (e.dead || e.hp >= e.maxHp) {
        view.hpBg.clear();
        if (e.dead) view.badgeLabel.string = '';
      } else {
        this.drawHpBar(
          view.hpBg,
          hpRatio,
          e.isBoss
            ? new Color(255, 165, 40, 255)
            : new Color(245, 75, 75, 255),
          e.isBoss ? 52 : 34,
          uStep.delayedHpRatio,
        );
      }
      if (!e.dead) {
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

  private drawDustPuffs(dt: number): void {
    if (this.dustPuffs.length === 0) return;
    const g = this.floorGfx;
    const alive: typeof this.dustPuffs = [];
    for (const p of this.dustPuffs) {
      p.age += dt;
      if (p.age >= p.maxAge) continue;
      alive.push(p);
      const u = p.age / p.maxAge;
      const r = p.size * (0.65 + u * 0.95);
      const alpha = Math.round(118 * (1 - u));
      g.fillColor = new Color(216, 186, 134, alpha);
      g.ellipse(p.x, p.y + u * 5.5, r, r * 0.62);
      g.fill();
    }
    this.dustPuffs = alive;
  }

  private drawHpBar(
    g: Graphics,
    ratio: number,
    fillColor: Color,
    width: number,
    delayedRatio = ratio,
  ): void {
    g.clear();
    const clamped = Math.max(0, Math.min(1, ratio));
    const delayed = Math.max(clamped, Math.min(1, delayedRatio));
    const y = 38;
    g.fillColor = new Color(15, 15, 22, 200);
    g.fillRect(-width * 0.5 - 1, y - 1, width + 2, 7);
    if (delayed > clamped) {
      g.fillColor = new Color(255, 232, 165, 215);
      g.fillRect(-width * 0.5, y, width * delayed, 5);
    }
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
        const feeders = (eff.feeders ?? []).slice(0, 8).map((f) => {
          const fp = pos(f);
          fp.y += 20;
          return fp;
        });
        this.projectileEffects.drawPrismLaser(g, a, b, feeders, eff.power ?? 1, fade, t, eff.color);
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
        } else if(eff.style==='ascend'||eff.style==='sigil'){
          const up=eff.style==='ascend';
          const size=range*(.55+.36*Math.sin(Math.PI*t));
          const count=this.quality.reduced?6:12;
          const at=(i:number,r:number)=>{
            const a=i*2*Math.PI/count+t*(up?1:-1.8);
            return {x:p.x+Math.cos(a)*r,y:p.y+Math.sin(a)*r*.55};
          };
          for(let i=0;i<count;i++){
            const v=at(i,size);
            line(v,at(i+1,size),2,ink(220));
            if(up){
              const h=(t*105+i%3*14);
              const y=v.y+h;
              line({x:v.x,y:v.y},{x:v.x,y},2,ink(88));
              shard(v.x,y,Math.PI/2,6+6*fade,ink(240,i%2?white:eff.color));
            }else{
              line(v,at(i+count/3,size),1.6,ink(160));
              shard(v.x,v.y,Math.PI/2,5,ink(245,white));
            }
          }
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
          if(!this.quality.reduced&&eff.style==='ice'){
            for(let i=0;i<6;i++){
              const a=i*Math.PI/3,dx=Math.cos(a)*radius,dy=Math.sin(a)*radius;
              const stem={x:p.x+dx*.64,y:p.y+dy*.64};
              line(p,{x:p.x+dx,y:p.y+dy},2,ink(224,white));
              for(const side of [-1,1])line(stem,{x:p.x+dx*.78-side*dy*.16,y:p.y+dy*.78+side*dx*.16},2,ink(185));
            }
          }
          if(!this.quality.reduced&&eff.style==='fire'){
            for(let i=0;i<10;i++){
              const a=i*2.4,dist=range*(.2+.07*i);
              const x=p.x+Math.cos(a)*dist*t,y=p.y+Math.sin(a)*dist*t+95*t-62*t*t;
              dot(x,y,2+4*fade,ink(230));
              dot(x,y+2,2,ink(225,white));
            }
          }
          const spread = dark ? range * (1 - .82 * t) : radius;
          ring(p.x, p.y, spread, 4, ink(225));
          ring(p.x, p.y, Math.max(2, spread * .7), 2, ink(110, white));
          for (let i = 0; i < 8; i+=this.quality.reduced?2:1) {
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
      } else if (eff.kind === 'wave_call' && eff.x !== undefined && eff.y !== undefined) {
        const p = this.mapToScreen(eff.x, eff.y);
        const rad = (eff.radius ?? 72) * this.mapScale;
        ring(p.x, p.y, rad * (0.28 + 0.85 * t), 3.2, ink(235));
        if (t > 0.14) {
          const u2 = Math.min(1, (t - 0.14) / 0.86);
          ring(p.x, p.y, rad * (0.22 + 0.88 * u2), 2.2, ink(190, white));
        }
        // Raised heraldic war banner waving at spawn point
        const bob = Math.sin(t * 14) * 3;
        const poleTop = p.y + 34 + bob * 0.2;
        line({ x: p.x - 4, y: p.y }, { x: p.x - 4, y: poleTop }, 2.6, ink(240, white));
        g.fillColor = ink(235, new Color(235, 58, 42, 255));
        g.moveTo(p.x - 3, poleTop);
        g.lineTo(p.x + 19, poleTop - 5 + bob);
        g.lineTo(p.x + 14, poleTop - 10 + bob * 0.6);
        g.lineTo(p.x + 19, poleTop - 15);
        g.lineTo(p.x - 3, poleTop - 16);
        g.close();
        g.fill();
        dot(p.x - 4, poleTop + 2, 3, ink(245));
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
    const isCrit = text.includes('暴击');
    const ox = isCrit ? (Math.random() * 2 - 1) * 18 : (Math.random() * 2 - 1) * 8;
    const oy = isCrit ? 26 : 16;

    // P2-13: Cap concurrent floating texts (~14 max) and merge/coalesce nearby hits
    const cap = this.quality.reduced ? 10 : 14;
    if (this.floatingLabels.length >= cap) {
      if (!important) {
        const nearby = this.floatingLabels.find(
          (fl) => Math.abs(fl.node.position.x - (p.x + ox)) < 44 && Math.abs(fl.node.position.y - (p.y + oy)) < 36,
        );
        if (nearby) {
          nearby.remaining = nearby.duration;
          if (!nearby.label.string.includes('×')) {
            nearby.label.string = text;
          }
          return;
        }
        return;
      }
      // Important text recycles oldest non-expired label when at cap
      const oldest = this.floatingLabels.shift();
      if (oldest) {
        oldest.node.active = false;
        this.textPool.push(oldest.node);
      }
    }

    const node = this.textPool.pop() ?? createUINode('FloatText', 180, 32);
    node.active = true;
    node.setPosition(p.x + ox, p.y + oy, 0);
    const label = node.getComponent(Label) ?? node.addComponent(Label);
    label.string = text;
    label.fontSize = isCrit ? 17 : important ? 20 : 15;
    label.lineHeight = isCrit ? 19 : important ? 22 : 17;
    label.isBold = important || isCrit;
    label.color = hexToColor(colorHex);
    label.enableOutline = true;
    label.outlineWidth = 2;
    if (!node.parent) this.textLayer.addChild(node);

    this.floatingLabels.push({
      node,
      label,
      vy: important ? 46 : 36,
      remaining: important ? 1.05 : 0.72,
      duration: important ? 1.05 : 0.72,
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
        fl.node.active=false;
        this.textPool.push(fl.node);
      }
    }
    this.floatingLabels = this.floatingLabels.filter((fl) => fl.remaining > 0);
  }
}
