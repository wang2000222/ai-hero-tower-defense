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
  ElementType,
  EnemyMoveState,
  HeroId,
  InputMode,
  Point2D,
  TowerInstance,
  VfxEvent,
} from '../config/GameTypes';
import { getTowerVisualConfig } from '../config/TowerVisualConfig';
import {
  LEVEL_EVOLUTION_CONFIG,
  resolveTowerRenderSpec,
} from '../config/TowerRenderSpec';
import { MOVEMENT_CONFIG } from '../core/EnemyMovementSystem';
import { GameState } from '../core/GameState';
import { getTowerScreenLinks } from '../core/PrismNetworkManager';
import { AnimClipSpec, AnimManifest, SpriteAnimDriver, WalkGait } from './SpriteAnimPlayer';
import { createUINode } from './UiNodeUtils';
import { ParticleSystem2D, QualityTier } from './effects/ParticleSystem2D';
import { GroundEffectSystem } from './effects/GroundEffectSystem';
import { StatusEffectSystem } from './effects/StatusEffectSystem';
import { CameraFeedback } from './effects/CameraFeedback';
import { ProjectileEffectSystem } from './effects/ProjectileEffectSystem';
import { TowerAnimationController, TowerTransformOut } from './animation/TowerAnimationController';
import { TowerVisualComposer } from './TowerVisualComposer';
import { UnitAnimationController } from './animation/UnitAnimationController';
import { EnvironmentReaction } from './environment/EnvironmentReaction';
import { HitFlashMaterialPool } from './effects/HitFlashMaterialPool';
import { GROUND_PERSPECTIVE_Y, VfxManager } from './effects/VfxManager';
import { MatrixEffectSystem } from './effects/MatrixEffectSystem';
import { OffsetGraphicsProxy } from './effects/OffsetGraphicsProxy';
import { UiSpriteCache } from './ui/UiSpriteCache';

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
  ensureArtLoaded?: (key: string) => Promise<SpriteFrame | null>;
  ensureWeaponLoaded?: (path: string) => Promise<SpriteFrame | null>;
  releaseWorldCovers?: (includeForestWorld?: boolean) => void;
  ensureEnemyPreview?: (roleId: number) => Promise<string | null>;
  releaseEnemyPreviews?: () => void;
}

interface TransientEffect {
  style?: BurstStyle;
  kind: 'laser' | 'chain' | 'ring' | 'nuke' | 'mind_control' | 'disassemble' | 'wave_call' | 'slash' | 'afterimage' | 'rune_stamp';
  remaining: number;
  duration: number;
  color: Color;
  points?: Point2D[];
  x?: number;
  y?: number;
  radius?: number;
  feeders?: Point2D[];
  power?: number;
  level?: number;
  element?: ElementType;
  angle?: number;
  layers?: number;
}

interface FloatingLabel {
  node: Node;
  label: Label;
  vx: number;
  vy: number;
  gravity: number;
  baseScale: number;
  isBig: boolean;
  remaining: number;
  duration: number;
}

interface TowerView extends UnitView {
  facilitySprite: Sprite;
  partPivot?: Node;
  partSprite?: Sprite;
  appearance?:string;
}

interface UnitView {
  root: Node;
  shadowNode?: Node;
  animPivot: Node;
  spriteNode: Node;
  sprite: Sprite;
  outlineNode?: Node;
  outlineSprite?: Sprite;
  flashNode?: Node;
  flashSprite?: Sprite;
  driver: SpriteAnimDriver;
  rig?: HeroRig;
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
  // Strict 2.5D shared Graphics layers (total 3 in BattleRenderer + 2 in LandscapeLife = 5 GPU Graphics buffers)
  private readonly shadowLayer: Node;
  private readonly groundBatchHolder: Node;
  private groundBatchGfx: Graphics;
  private readonly unitLayer: Node;
  private readonly fxFrontHolder: Node;
  private fxFrontGfx: Graphics;
  private readonly unitHpHolder: Node;
  private unitHpGfx: Graphics;
  private readonly badgeLayer: Node;
  private readonly textLayer: Node;
  private readonly flashSprite: Sprite;
  private readonly edgeDimSprites: Sprite[] = [];
  private readonly backGfxProxy = new OffsetGraphicsProxy();
  private readonly frontGfxProxy = new OffsetGraphicsProxy();
  private readonly spawnArrows: Array<{ tip: Point2D; tailL: Point2D; tailR: Point2D }> = [];

  public readonly particles = new ParticleSystem2D();
  public readonly groundEffects = new GroundEffectSystem();
  public readonly statusEffects = new StatusEffectSystem();
  public readonly cameraFeedback = new CameraFeedback();
  public readonly projectileEffects = new ProjectileEffectSystem();
  public readonly towerAnim = new TowerAnimationController();
  public readonly towerComposer = new TowerVisualComposer();
  public readonly unitAnim = new UnitAnimationController();
  public readonly hitFlashPool = new HitFlashMaterialPool();
  public readonly vfxManager = new VfxManager();
  public readonly matrixFx = new MatrixEffectSystem();
  private zoneEmitAcc = 0;
  private envReaction!: EnvironmentReaction;
  private readonly towerTx: TowerTransformOut = {
    dx: 0, dy: 0, scaleX: 1, scaleY: 1, flashAlpha: 0,
    justLanded: false, preCharge: 0, recoilAmount: 0, recoilDirX: 0, recoilDirY: 1,
  };

  private commanderView: UnitView | null = null;
  private towerViews = new Map<string, TowerView>();
  private enemyViews = new Map<number, UnitView>();
  private allyViews = new Map<number, UnitView>();
  private allyVisualState = new Map<number, { x: number; y: number; hp: number; wasAttacking: boolean; ghostCd: number }>();
  private transientEffects: TransientEffect[] = [];
  private dustPuffs: Array<{ x: number; y: number; age: number; maxAge: number; size: number }> = [];
  private depthScratch: Node[] = [];
  private textPool:Node[]=[];
  private floatingLabels: FloatingLabel[] = [];

  private flashTimer = 0;
  private edgeDimTimer = 0;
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
    const halfMapW = mapW * this.mapScale * 0.5;
    const halfMapH = mapH * this.mapScale * 0.5 + 16;
    for (const side of [-1, 1]) {
      const vig = createUINode('EdgeVignette_' + (side < 0 ? 'L' : 'R'), 24, halfMapH * 2);
      vig.setPosition(side * halfMapW, this.mapCenterY, 0);
      UiSpriteCache.attachSolid(vig, new Color(22, 30, 18, 130));
      this.worldNode.addChild(vig);
    }

    // Strict 2.5D stacking order:
    // Map -> LivingLandscape (ground) -> ForestScenery -> ShadowLayer (batched ground shadows) -> groundBatchGfx (decals/pads/ranges/zones/backModules) -> UnitLayer (Y-sorted Sprites) -> fxFrontGfx (frontModules/shots/status/particles) -> unitHpGfx -> ForegroundAtmosphere -> FloatingTextLayer -> FlashOverlay
    const living=createUINode('LivingLandscape',1052,1494);
    this.worldNode.addChild(living);
    this.scenery=createUINode('ForestScenery',720,980);
    this.worldNode.addChild(this.scenery);
    this.shadowLayer = createUINode('ShadowLayer', 720, 1280);
    this.worldNode.addChild(this.shadowLayer);
    this.groundBatchHolder = createUINode('GroundBatchHolder', 720, 1280);
    this.worldNode.addChild(this.groundBatchHolder);
    this.groundBatchGfx = this.createGfxLayer('GroundBatchGfx', this.groundBatchHolder);

    this.unitLayer = createUINode('UnitLayer', 720, 1280);
    this.worldNode.addChild(this.unitLayer);

    this.fxFrontHolder = createUINode('FxFrontHolder', 720, 1280);
    this.worldNode.addChild(this.fxFrontHolder);
    this.fxFrontGfx = this.createGfxLayer('FxFrontBatchGfx', this.fxFrontHolder);
    this.unitHpHolder = createUINode('UnitHpHolder', 720, 1280);
    this.worldNode.addChild(this.unitHpHolder);
    this.unitHpGfx = this.createGfxLayer('UnitHpBatchGfx', this.unitHpHolder);

    // Layer 11: Foreground swaying canopy foliage, sunbeams, birds, butterflies, leaves, mist & fireflies
    const fgLiving=createUINode('ForegroundAtmosphere',1052,1494);
    this.worldNode.addChild(fgLiving);
    this.life=new LandscapeLife(living,fgLiving,assets.art,this.mapScale,this.mapCenterY);
    this.envReaction = new EnvironmentReaction(this.life, (mx, my) => this.mapToScreen(mx, my));

    this.badgeLayer = createUINode('UnitBadgeLayer', 720, 1280);
    this.worldNode.addChild(this.badgeLayer);

    this.textLayer = createUINode('FloatingTextLayer', 720, 1280);
    this.worldNode.addChild(this.textLayer);

    const flashRoot = createUINode('FlashOverlay', 720, 1280);
    this.root.addChild(flashRoot);
    for (const [nx, ny, nw, nh] of [
      [-305, 0, 110, 1280],
      [305, 0, 110, 1280],
      [0, 560, 500, 160],
      [0, -560, 500, 160],
    ] as const) {
      const edgeNode = createUINode('EdgeDim', nw, nh);
      edgeNode.setPosition(nx, ny, 0);
      edgeNode.active = false;
      this.edgeDimSprites.push(UiSpriteCache.attachSolid(edgeNode, new Color(10, 12, 18, 0)));
      flashRoot.addChild(edgeNode);
    }
    const flashNode = createUINode('FullFlash', 720, 1280);
    flashNode.active = false;
    this.flashSprite = UiSpriteCache.attachSolid(flashNode, new Color(255, 220, 170, 0));
    flashRoot.addChild(flashNode);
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
    this.commanderView?.shadowNode?.destroy();
    this.commanderView?.badgeLabel.node.destroy();
    this.commanderView?.root.destroy();
    this.commanderView = null;
    for (const v of this.towerViews.values()) {
      v.shadowNode?.destroy();
      v.badgeLabel.node.destroy();
      v.root.destroy();
    }
    this.towerViews.clear();
    for (const v of this.enemyViews.values()) {
      v.shadowNode?.destroy();
      v.badgeLabel.node.destroy();
      v.root.destroy();
    }
    this.enemyViews.clear();
    for (const v of this.allyViews.values()) {
      v.shadowNode?.destroy();
      v.badgeLabel.node.destroy();
      v.root.destroy();
    }
    this.allyViews.clear();
    this.hitFlashPool.clearWhiteCache();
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
    this.vfxManager.reset();
    this.matrixFx.reset();
    this.zoneEmitAcc = 0;
    this.cameraFeedback.reset();
    this.towerAnim.reset();
    this.unitAnim.reset();
    this.envReaction.reset();
    this.flashTimer = 0;
    this.edgeDimTimer = 0;
    this.allyVisualState.clear();
    this.lastBaseHp = -1;
    this.baseHitFlash = 0;
    this.drawnMap = '';
    if (this.background?.isValid) this.background.spriteFrame = null;
    if (this.backdropFill?.isValid) this.backdropFill.spriteFrame = null;
    for (const pad of this.pads.values()) {
      if (pad.isValid) pad.destroy();
    }
    this.pads.clear();
    this.groundBatchGfx.clear();
    this.fxFrontGfx.clear();
    this.unitHpGfx.clear();
    this.flashSprite.node.active = false;
    for (const s of this.edgeDimSprites) s.node.active = false;
    this.worldNode.setPosition(0, 0, 0);
  }

  public releaseGpuBuffers(): void {
    const swap = (cur: Graphics, holder: Node, name: string): Graphics => {
      if (cur?.node?.isValid) {
        cur.clear();
        cur.node.destroy();
      }
      return this.createGfxLayer(name, holder);
    };
    this.groundBatchGfx = swap(this.groundBatchGfx, this.groundBatchHolder, 'GroundBatchGfx');
    this.fxFrontGfx = swap(this.fxFrontGfx, this.fxFrontHolder, 'FxFrontBatchGfx');
    this.unitHpGfx = swap(this.unitHpGfx, this.unitHpHolder, 'UnitHpBatchGfx');
    this.life.releaseGpuBuffers();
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
    const tier = this.vfxManager.beginFrame(dt, this.getQualityTier(state));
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

    // Clear all 3 shared battlefield Graphics layers once per frame (strict 2.5D stacking order)
    this.groundBatchGfx.clear();
    this.fxFrontGfx.clear();
    this.unitHpGfx.clear();

    // 1. Ground batch (below UnitLayer): spawn arrows -> decals/zones -> tower pads/ranges -> prism links -> tower back modules
    for (const arrow of this.spawnArrows) {
      this.groundBatchGfx.strokeColor = new Color(72, 22, 12, 210);
      this.groundBatchGfx.lineWidth = 7.5;
      this.groundBatchGfx.moveTo(arrow.tailL.x, arrow.tailL.y);
      this.groundBatchGfx.lineTo(arrow.tip.x, arrow.tip.y);
      this.groundBatchGfx.lineTo(arrow.tailR.x, arrow.tailR.y);
      this.groundBatchGfx.stroke();
      this.groundBatchGfx.strokeColor = new Color(224, 68, 38, 245);
      this.groundBatchGfx.lineWidth = 4.2;
      this.groundBatchGfx.moveTo(arrow.tailL.x, arrow.tailL.y);
      this.groundBatchGfx.lineTo(arrow.tip.x, arrow.tip.y);
      this.groundBatchGfx.lineTo(arrow.tailR.x, arrow.tailR.y);
      this.groundBatchGfx.stroke();
    }
    this.groundEffects.updateAndDraw(this.groundBatchGfx, dt);
    this.vfxManager.updateAndDrawGround(this.groundBatchGfx, dt);
    this.matrixFx.updateAndDrawGround(
      this.groundBatchGfx,
      dt,
      state.enemies,
      (mx, my) => this.mapToScreen(mx, my),
      tier,
    );
    this.towerAnim.updateAndDrawSellGhosts(this.groundBatchGfx, dt);
    this.drawFloorAndSlots(state, inputMode, selectedSlotId);
    this.drawPrismLinksAndZones(state, dt);

    // 2. Sync Y-sorted UnitLayer Sprites + append tower back/front modules & unified HP bars
    this.syncCommander(state, dt);
    this.syncTowers(state, dt, tier);
    this.syncAllies(state, dt);
    this.syncEnemies(state, dt, tier);
    this.drawDustPuffs(dt);
    this.sortBattleDepth();

    // 3. Foreground batch (above UnitLayer, below unitHpGfx): shots -> status overlays -> transient VFX -> particles
    this.drawShots(state);
    this.statusEffects.drawStatuses(
      this.fxFrontGfx,
      state.enemies,
      (mx, my) => this.mapToScreen(mx, my),
      this.pulseClock,
      this.vfxManager.getShockedEnemiesMap(),
    );
    if (state.phase !== 'playing') {
      this.transientEffects = [];
      for (const fl of this.floatingLabels) {
        fl.node.active = false;
        this.textPool.push(fl.node);
      }
      this.floatingLabels = [];
    }
    this.drawTransientEffects(dt);
    this.particles.updateAndDraw(this.fxFrontGfx, dt);
    this.vfxManager.updateAndDrawForeground(this.fxFrontGfx, dt);
    this.matrixFx.updateAndDrawForeground(this.fxFrontGfx, dt, tier);
    this.unitAnim.updateAndDrawDeathGhosts(this.fxFrontGfx, dt);
    this.envReaction.updateAndDraw(this.fxFrontGfx, dt);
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
          level: ev.level ?? 1,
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
      case 'ring_burst': {
        const mCfg = ev.element ? getTowerVisualConfig('matrix', ev.level ?? 1) : null;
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
        if (mCfg && ev.element) {
          const elCol = hexToColor(ev.colorHex);
          const p = this.mapToScreen(ev.x, ev.y);
          const lv = ev.level ?? 1;
          this.matrixFx.emitMatrixImpact(
            p.x,
            p.y,
            ev.x,
            ev.y,
            ev.element,
            lv,
            ev.radius * this.mapScale,
            ev.radius,
            tier,
          );
          if (lv >= 5) {
            this.cameraFeedback.addShake(2.4, 0.1);
          }
          if (mCfg.attack.runeStampRadius > 0) {
            this.transientEffects.push({
              kind: 'rune_stamp',
              duration: 0.45,
              remaining: 0.45,
              color: elCol,
              x: ev.x,
              y: ev.y,
              radius: mCfg.attack.runeStampRadius,
              level: ev.level,
            });
          }
          if (mCfg.attack.novaBurst) {
            this.transientEffects.push({
              kind: 'ring',
              style: ev.element === 'electric' ? 'sigil' : ev.element,
              duration: 0.56,
              remaining: 0.56,
              color: elCol,
              x: ev.x,
              y: ev.y,
              radius: Math.max(ev.radius * 2.2, 68),
            });
          }
        } else if (ev.label === '极寒铃域') {
          const p = this.mapToScreen(ev.x, ev.y);
          this.vfxManager.emitDoubaoFrostBurst(p.x, p.y, ev.radius * this.mapScale);
          this.groundEffects.addDecal('frost', p.x, p.y - 2, ev.radius * this.mapScale * 0.72, 3.0, tier);
        } else if (ev.label === '炽纹火域') {
          const p = this.mapToScreen(ev.x, ev.y);
          this.vfxManager.emitElementImpact(p.x, p.y, 'fire', 4, ev.radius * this.mapScale);
          this.groundEffects.addDecal('scorch', p.x, p.y - 2, ev.radius * this.mapScale * 0.75, 4.5, tier);
        }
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
      }
      case 'nuke': {
        const swLv = state.towers.find((t) => t.facility === 'superweapon')?.level ?? 1;
        const swCfg = getTowerVisualConfig('superweapon', swLv);
        this.transientEffects.push({
          kind: 'nuke',
          duration: 0.85,
          remaining: 0.85,
          color: new Color(255, 110, 40, 255),
          x: ev.x,
          y: ev.y,
          radius: 750,
          layers: swCfg.superweapon.shockwaveLayers,
        });
        if (state.settings.strongFlash) {
          this.flashTimer = 0.28;
        }
        if (swCfg.superweapon.edgeDimDuration > 0) {
          this.edgeDimTimer = swCfg.superweapon.edgeDimDuration;
        }
        {
          const p = this.mapToScreen(ev.x, ev.y);
          this.vfxManager.emitSuperweaponRelease('nuke', p.x, p.y, swLv);
          this.groundEffects.addDecal('scorch', p.x, p.y, 72, 4.2, tier);
          const bursts = Math.round(swCfg.superweapon.particleMultiplier);
          for (let i = 0; i < bursts; i++) this.particles.emitElementBurst(p.x, p.y, 'fire', tier);
          this.envReaction.triggerImpact(ev.x, ev.y, 260, 'fire', true);
          this.cameraFeedback.addShake(swCfg.superweapon.shakeIntensity, swCfg.superweapon.shakeDuration);
        }
        this.spawnFloatingText(ev.x, ev.y - 60, '战术核弹打击!', '#FF7043', true);
        break;
      }
      case 'mind_control': {
        const swLv = state.towers.find((t) => t.facility === 'superweapon')?.level ?? 1;
        const swCfg = getTowerVisualConfig('superweapon', swLv);
        const swTower = state.towers.find((t) => t.facility === 'superweapon');
        const centerPt = ev.targets[0] ?? (swTower ? { x: swTower.x, y: swTower.y } : { x: this.mapW * 0.5, y: this.mapH * 0.5 });
        const cp = this.mapToScreen(centerPt.x, centerPt.y);
        this.vfxManager.emitSuperweaponRelease(
          'mind_control',
          cp.x,
          cp.y,
          swLv,
          ev.targets.map((pt) => this.mapToScreen(pt.x, pt.y)),
        );
        this.transientEffects.push({
          kind: 'mind_control',
          duration: 0.65,
          remaining: 0.65,
          color: new Color(224, 64, 251, 255),
          points: ev.targets,
          layers: swCfg.superweapon.shockwaveLayers,
        });
        if (swCfg.superweapon.edgeDimDuration > 0) {
          this.edgeDimTimer = swCfg.superweapon.edgeDimDuration;
        }
        this.cameraFeedback.addShake(swCfg.superweapon.shakeIntensity * 0.85, swCfg.superweapon.shakeDuration);
        for (const p of ev.targets) {
          this.spawnFloatingText(p.x, p.y - 45, '心灵转化!', '#EA80FC', true);
        }
        break;
      }
      case 'disassemble': {
        const swLv = state.towers.find((t) => t.facility === 'superweapon')?.level ?? 1;
        const swCfg = getTowerVisualConfig('superweapon', swLv);
        const dp = this.mapToScreen(ev.destX, ev.destY);
        this.vfxManager.emitSuperweaponRelease('disassemble', dp.x, dp.y, swLv);
        this.transientEffects.push({
          kind: 'disassemble',
          duration: 0.7,
          remaining: 0.7,
          color: new Color(255, 202, 40, 255),
          points: ev.sources,
          x: ev.destX,
          y: ev.destY,
          layers: swCfg.superweapon.shockwaveLayers,
        });
        if (swCfg.superweapon.edgeDimDuration > 0) {
          this.edgeDimTimer = swCfg.superweapon.edgeDimDuration;
        }
        this.cameraFeedback.addShake(swCfg.superweapon.shakeIntensity * 0.8, swCfg.superweapon.shakeDuration);
        this.spawnFloatingText(
          ev.destX,
          ev.destY - 60,
          '拆解重组 · 超级巨人!',
          '#FFD54F',
          true,
        );
        break;
      }
      case 'tower_build': {
        // Dust & landing ground ring emit strictly at build landing (0.28s) in syncTowers.
        this.towerAnim.onBuild(ev.slotId);
        break;
      }
      case 'tower_upgrade': {
        this.towerAnim.onUpgrade(ev.slotId, ev.level);
        const p = this.mapToScreen(ev.x, ev.y);
        const uCfg = getTowerVisualConfig(ev.facility, ev.level);
        this.particles.emitBuildDust(p.x, p.y, 10 + ev.level * 2, tier);
        if (uCfg.upgrade.shakeIntensity > 0) {
          this.cameraFeedback.addShake(uCfg.upgrade.shakeIntensity, uCfg.upgrade.shakeDuration);
          this.transientEffects.push({
            kind: 'ring',
            style: 'ascend',
            duration: 0.75,
            remaining: 0.75,
            color: new Color(255, 230, 108, 255),
            x: ev.x,
            y: ev.y,
            radius: 78,
          });
        }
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
        if (ev.element === 'electric') {
          this.vfxManager.markEnemyShocked(ev.uid, 1.25);
        }
        this.vfxManager.emitUnitHit(p.x, p.y, {
          isCrit: ev.isCrit,
          blocked: !!ev.blocked,
          element: ev.element,
          armorShred: !!ev.armorShred,
        });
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
        } else if (ev.element === 'dark') {
          this.groundEffects.addDecal('dark_rift', p.x, p.y - 2, 18, 2.0, tier);
        } else if (ev.element === 'electric') {
          this.groundEffects.addDecal('electric_scorch', p.x, p.y - 2, 16, 1.8, tier);
        }
        break;
      }
      case 'hero_dash': {
        const p0 = this.mapToScreen(ev.fromX, ev.fromY);
        const p1 = this.mapToScreen(ev.toX, ev.toY);
        this.vfxManager.emitDeepSeekDash(p0, p1, ev.radius * this.mapScale);
        this.cameraFeedback.addShake(2.6, 0.11);
        break;
      }
      case 'shield_deflect': {
        const p = this.mapToScreen(ev.x, ev.y);
        this.vfxManager.emitShieldWallDeflect(p.x, p.y, !!ev.armorShred);
        break;
      }
      case 'boss_skill': {
        const p = this.mapToScreen(ev.x, ev.y);
        this.vfxManager.emitBossTelegraph(p.x, p.y, ev.radius * this.mapScale, !!ev.isSlam);
        if (ev.isSlam) {
          this.cameraFeedback.addShake(5.2, 0.2);
          this.groundEffects.addDecal('crack', p.x, p.y, 40, 3.0, tier);
        }
        break;
      }
      case 'unit_death': {
        const p = this.mapToScreen(ev.x, ev.y);
        this.unitAnim.spawnDeathGhost(p, ev.role, !!ev.isBoss, !!ev.elite, ev.element, tier);
        this.particles.emitDeathBurst(p.x, p.y + 8, ev.role, ev.element, !!ev.isBoss, tier);
        this.vfxManager.emitUnitDeath(p.x, p.y, {
          isBoss: !!ev.isBoss,
          elite: !!ev.elite,
          element: ev.element,
          gold: ev.gold,
        });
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
      case 'boss_enter': {
        this.onBossEnter?.(ev.name, ev.isBoss);
        const bp = this.mapToScreen(ev.x, ev.y);
        this.vfxManager.emitBossTelegraph(bp.x, bp.y, (ev.isBoss ? 155 : 95) * this.mapScale, true);
        if (ev.isBoss) {
          this.cameraFeedback.addShake(4.2, 0.16);
          this.groundEffects.addDecal('crack', bp.x, bp.y, 38, 3.2, tier);
        }
        break;
      }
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

    if (this.edgeDimTimer > 0) {
      this.edgeDimTimer = Math.max(0, this.edgeDimTimer - dt);
      const dimAlpha = Math.round((this.edgeDimTimer / 0.15) * 145);
      const show = dimAlpha > 0;
      for (const s of this.edgeDimSprites) {
        s.node.active = show;
        if (show) s.color = new Color(10, 12, 18, dimAlpha);
      }
    } else {
      for (const s of this.edgeDimSprites) {
        if (s.node.active) s.node.active = false;
      }
    }
    if (this.flashTimer > 0 && state.settings.strongFlash) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      const alpha = Math.round((this.flashTimer / 0.28) * 160);
      this.flashSprite.node.active = alpha > 0;
      if (alpha > 0) this.flashSprite.color = new Color(255, 220, 170, alpha);
    } else if (this.flashSprite.node.active) {
      this.flashSprite.node.active = false;
    }
  }

  private backdropFill!: Sprite;
  private background!:Sprite;
  private scenery!:Node;
  private pads=new Map<string,Node>();
  private life:LandscapeLife;
  private drawnMap='';
  private paintMap(state:GameState){
    const map=state.mapData;
    if(map.id===this.drawnMap)return;
    this.drawnMap=map.id;
    this.spawnArrows.length = 0;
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
        this.spawnArrows.push({ tip, tailL, tailR });
      }
    }
  }

  private drawFloorAndSlots(
    state: GameState,
    inputMode: InputMode,
    selectedSlotId: string | null,
  ): void {
    const g = this.groundBatchGfx;

    const minFacilityCost = Math.min(
      ...ConfigStore.facilityOrder.map(
        (fac) => state.price(fac),
      ),
    );

    for (const slot of state.mapData.towerSlots) {
      const p = this.mapToScreen(slot.x, slot.y);
      const tower = state.getTowerAtSlot(slot.id);
      const pad = this.pads.get(slot.id);
      if (pad) {
        pad.active = true;
        pad.setScale(tower ? 1.14 : 1, tower ? 1.08 : 1, 1);
        const padSp = pad.getComponent(Sprite);
        if (padSp) {
          padSp.color = tower ? new Color(216, 204, 174, 255) : Color.WHITE;
        }
      }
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
        const spec = resolveTowerRenderSpec(tower, state.activeElement, state.activeSuperweapon);
        this.towerComposer.renderBaseShadow(g, g, p, r);
        this.towerComposer.renderFoundationAndRank(
          g,
          spec,
          tower,
          state,
          p,
          r,
          isSelected,
          this.pulseClock,
          true,
        );
        if (tower.rally && (isSelected || inputMode.type === 'rally')) {
          const flag = (point: Point2D, color: Color) => {
            const dest = this.mapToScreen(point.x, point.y);
            const x = dest.x + 14;
            const y = dest.y - 2;
            g.strokeColor = new Color(65, 37, 19, 235);
            g.lineWidth = 3.5;
            g.moveTo(x, y);
            g.lineTo(x, y + 32);
            g.stroke();
            g.strokeColor = new Color(255, 220, 125, 240);
            g.lineWidth = 1.6;
            g.moveTo(x, y);
            g.lineTo(x, y + 32);
            g.stroke();
            g.fillColor = color;
            g.moveTo(x, y + 31);
            g.lineTo(x + 18, y + 28);
            g.lineTo(x + 14, y + 22);
            g.lineTo(x + 18, y + 17);
            g.lineTo(x, y + 19);
            g.close();
            g.fill();
            g.fillColor = new Color(255, 228, 122, 245);
            g.circle(x, y + 33, 2.2);
            g.fill();
          };
          flag(tower.rally, new Color(16, 118, 243, 240));
          if (
            tower.second &&
            tower.squad?.some((m) => m.group === 1) &&
            (tower.second.x !== tower.rally.x || tower.second.y !== tower.rally.y)
          ) {
            flag(tower.second, new Color(171, 78, 255, 240));
          }
        }
        if (isSelected) {
          const range = this.getTowerRange(state, tower);
          if (range > 0) {
            const groundRatio = 0.76;
            const rr = range * this.mapScale;
            const isRallyAim = inputMode.type === 'rally';
            // Kingdom Rush translucent emerald range fill + glowing green-white perimeter ellipse
            g.fillColor = isRallyAim ? new Color(69, 242, 141, 44) : new Color(82, 236, 126, 38);
            g.ellipse(p.x, p.y, rr, rr * groundRatio);
            g.fill();
            g.lineWidth = isRallyAim ? 3.2 : 3;
            g.strokeColor = isRallyAim
              ? new Color(185, 255, 200, 235)
              : new Color(172, 255, 186, 205);
            g.ellipse(p.x, p.y, rr, rr * groundRatio);
            g.stroke();
            if (tower.rally) {
              const flag = isRallyAim && inputMode.group ? tower.second! : tower.rally;
              const dest = this.mapToScreen(flag.x, flag.y);
              g.lineWidth = 2.5;
              g.strokeColor = new Color(99, 255, 185, 230);
              g.moveTo(p.x, p.y);
              g.lineTo(dest.x, dest.y);
              g.stroke();
              g.ellipse(dest.x, dest.y, 10, 10 * groundRatio);
              g.stroke();
              if (isRallyAim) {
                const depR = state.towerStats(tower).deployment * this.mapScale;
                if (Math.abs(depR - rr) > 1) {
                  g.fillColor = new Color(69, 242, 141, 32);
                  g.ellipse(p.x, p.y, depR, depR * groundRatio);
                  g.fill();
                  g.lineWidth = 3.2;
                  g.strokeColor = new Color(185, 255, 200, 235);
                  g.ellipse(p.x, p.y, depR, depR * groundRatio);
                  g.stroke();
                }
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

    // Castle edge red glow feedback on enemy leak (floating castle HP bar removed; top 20/20 shows base HP)
    if (this.baseHitFlash > 0) {
      const basePos = this.mapToScreen(state.mapData.base.x, state.mapData.base.y);
      const u = Math.min(1, this.baseHitFlash / 0.45);
      const pulse = 0.55 + 0.45 * Math.sin(this.baseHitFlash * 28);
      const alphaOuter = Math.round(135 * u * pulse);
      const alphaRim = Math.round(215 * u * pulse);
      g.fillColor = new Color(255, 52, 52, Math.round(48 * u * pulse));
      g.roundRect(basePos.x - 54, basePos.y - 26, 108, 62, 16);
      g.fill();
      g.lineWidth = 4.5;
      g.strokeColor = new Color(255, 68, 68, alphaOuter);
      g.roundRect(basePos.x - 52, basePos.y - 24, 104, 58, 14);
      g.stroke();
      g.lineWidth = 2.0;
      g.strokeColor = new Color(255, 165, 150, alphaRim);
      g.roundRect(basePos.x - 48, basePos.y - 20, 96, 50, 12);
      g.stroke();
    }

    const cmdPos = this.mapToScreen(state.commander.x, state.commander.y);
    const cmdCfg = ConfigStore.getHero(state.commander.heroId);
    // Feathered olive-brown ground shadow under commander's feet
    g.fillColor = new Color(26, 36, 18, 52);
    g.ellipse(cmdPos.x + 2, cmdPos.y - 5, 22, 8.5);
    g.fill();
    g.fillColor = new Color(22, 30, 14, 92);
    g.ellipse(cmdPos.x + 2, cmdPos.y - 5, 15, 5.5);
    g.fill();

    if (
      state.commander.respawnTimer <= 0 &&
      (state.commander.moving ||
        inputMode.type === 'aim_commander_skill' ||
        state.commander.animState === 'cast')
    ) {
      g.lineWidth = 2.2;
      g.strokeColor = hexToColor(cmdCfg.colorHex, 200);
      g.ellipse(cmdPos.x, cmdPos.y - 4, 24, 10);
      g.stroke();
    }

    if (
      state.commander.respawnTimer <= 0 &&
      (state.commander.moving || inputMode.type === 'aim_commander_skill')
    ) {
      const cmdR = state.commander.range * this.mapScale;
      g.lineWidth = 1.6;
      g.strokeColor = new Color(120, 220, 255, 80);
      g.ellipse(cmdPos.x, cmdPos.y, cmdR, cmdR * 0.76);
      g.stroke();
    }

    if (inputMode.type === 'aim_commander_skill') {
      const skillR = cmdCfg.commanderStats.skillRange * this.mapScale;
      g.lineWidth = 2.5;
      g.strokeColor = new Color(255, 220, 80, 200);
      g.ellipse(cmdPos.x, cmdPos.y, skillR, skillR * 0.76);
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
      g.ellipse(dest.x, dest.y, 10, 7.6);
      g.stroke();
    }
  }

  private getTowerRange(state: GameState, tower: TowerInstance): number {
    if (tower.facility === 'barracks') {
      return state.towerStats(tower).deployment;
    }
    if (tower.facility === 'prism') {
      return state.towerStats(tower).range;
    }
    if (tower.facility === 'matrix') {
      return state.towerStats(tower).range;
    }
    return 0;
  }

  private drawPrismLinksAndZones(state: GameState, dt: number): void {
    const g = this.groundBatchGfx;
    if (dt > 0) this.zoneEmitAcc += dt;
    const emitZoneTick = this.zoneEmitAcc >= 0.14;
    if (emitZoneTick) this.zoneEmitAcc = 0;

    const crownY = 55;
    const { supportBeams, idleEdges } = getTowerScreenLinks(state.prismNetwork.getSnapshots());
    // 1. 待机态（K=0）：展示同联动网络光棱塔之间的微弱共振细线（晶体冠部直连）
    for (const edge of idleEdges) {
      const p0 = this.mapToScreen(edge.from.x, edge.from.y);
      const p1 = this.mapToScreen(edge.to.x, edge.to.y);
      p0.y += crownY;
      p1.y += crownY;
      g.lineWidth = 2.0;
      g.strokeColor = new Color(90, 224, 255, 72);
      g.moveTo(p0.x, p0.y);
      g.lineTo(p1.x, p1.y);
      g.stroke();
    }

    // 2. 活跃态（K>=1）：按塔等级增强能量球脉冲与 Lv.4+ 螺旋光纹
    for (const beam of supportBeams) {
      const fp = this.mapToScreen(beam.from.x, beam.from.y);
      const mp = this.mapToScreen(beam.to.x, beam.to.y);
      fp.y += crownY;
      mp.y += crownY;
      const fromTower = state.towers.find(
        (t) => t.facility === 'prism' && Math.abs(t.x - beam.from.x) < 4 && Math.abs(t.y - beam.from.y) < 4,
      );
      const toTower = state.towers.find(
        (t) => t.facility === 'prism' && Math.abs(t.x - beam.to.x) < 4 && Math.abs(t.y - beam.to.y) < 4,
      );
      const linkLv = Math.max(fromTower?.level ?? 1, toTower?.level ?? 1);
      const pCfg = getTowerVisualConfig('prism', linkLv);

      g.lineWidth = 4.5 + pCfg.attack.beamWidthBonus * 0.35;
      g.strokeColor = new Color(0, 229, 255, 128);
      g.moveTo(fp.x, fp.y);
      g.lineTo(mp.x, mp.y);
      g.stroke();
      g.lineWidth = 1.6;
      g.strokeColor = new Color(215, 254, 255, 235);
      g.moveTo(fp.x, fp.y);
      g.lineTo(mp.x, mp.y);
      g.stroke();

      // Lv.4+: helical light ribbon winding along the support beam
      if (pCfg.attack.linkSpiral) {
        const len = Math.max(1, Math.hypot(mp.x - fp.x, mp.y - fp.y));
        const nx = -(mp.y - fp.y) / len;
        const ny = (mp.x - fp.x) / len;
        g.strokeColor = new Color(185, 250, 255, 175);
        g.lineWidth = 1.3;
        const steps = 16;
        for (let sIdx = 0; sIdx <= steps; sIdx++) {
          const u = sIdx / steps;
          const wave = Math.sin(u * 16 - this.pulseClock * 10) * 5.2;
          const sx = fp.x + (mp.x - fp.x) * u + nx * wave;
          const sy = fp.y + (mp.y - fp.y) * u + ny * wave;
          if (sIdx === 0) g.moveTo(sx, sy);
          else g.lineTo(sx, sy);
        }
        g.stroke();
      }

      const pulseCount = Math.max(1, pCfg.attack.linkPulseCount);
      for (let pIdx = 0; pIdx < pulseCount; pIdx++) {
        const t = (this.pulseClock * 2.1 + pIdx / pulseCount) % 1;
        const dotX = fp.x + (mp.x - fp.x) * t;
        const dotY = fp.y + (mp.y - fp.y) * t;
        g.fillColor = new Color(235, 255, 255, 255);
        g.circle(dotX, dotY, 3.2 + linkLv * 0.25);
        g.fill();
      }
      g.strokeColor = new Color(165, 250, 255, 180);
      g.lineWidth = 1.6;
      g.circle(mp.x, mp.y, 7 + Math.sin(this.pulseClock * 8) * 1.5);
      g.stroke();
    }

    // 3. Matrix Lv.2+ faint ground connection lines between nearby elemental matrix towers
    const matrixTowers = state.towers.filter((t) => t.facility === 'matrix' && t.level >= 2);
    for (let i = 0; i < matrixTowers.length; i++) {
      for (let j = i + 1; j < matrixTowers.length; j++) {
        const a = matrixTowers[i];
        const b = matrixTowers[j];
        if (Math.hypot(a.x - b.x, a.y - b.y) > 260) continue;
        const pa = this.mapToScreen(a.x, a.y);
        const pb = this.mapToScreen(b.x, b.y);
        const elCol = hexToColor(ConfigStore.elements[a.element ?? state.activeElement].colorHex, 72);
        g.strokeColor = elCol;
        g.lineWidth = 1.6;
        g.moveTo(pa.x, pa.y - 4);
        g.lineTo(pb.x, pb.y - 4);
        g.stroke();
      }
    }

    for (const z of state.zones) {
      const p = this.mapToScreen(z.x, z.y);
      const r = z.radius * this.mapScale;
      const ry = r * GROUND_PERSPECTIVE_Y;
      const lifeFade = Math.min(1, z.remaining / Math.min(0.6, Math.max(0.1, z.duration)));
      const pulse = 0.5 + 0.5 * Math.sin(this.pulseClock * 7.5 + z.uid);

      if (z.kind === 'star_lane' && z.endX !== undefined && z.endY !== undefined) {
        // Gemini 【双星火力廊】: 4.5s directional piercing star-track laser corridor
        const ep = this.mapToScreen(z.endX, z.endY);
        const dx = ep.x - p.x;
        const dy = ep.y - p.y;
        const len = Math.max(1, Math.hypot(dx, dy));
        const ux = dx / len;
        const uy = dy / len;
        const nx = -uy;
        const ny = ux;
        const halfW = r * 0.56;

        // 1. Deep translucent astral-violet corridor floor glow
        g.lineWidth = halfW * 2;
        g.strokeColor = new Color(76, 34, 152, Math.round(78 * lifeFade));
        g.moveTo(p.x, p.y);
        g.lineTo(ep.x, ep.y);
        g.stroke();

        // 2. Dual parallel star-rail flanking beams
        for (const side of [-1, 1]) {
          const ox = nx * halfW * 0.72 * side;
          const oy = ny * halfW * 0.72 * side;
          g.lineWidth = 4.6;
          g.strokeColor = new Color(168, 114, 255, Math.round(165 * lifeFade));
          g.moveTo(p.x + ox, p.y + oy);
          g.lineTo(ep.x + ox, ep.y + oy);
          g.stroke();
          g.lineWidth = 1.8;
          g.strokeColor = new Color(246, 232, 255, Math.round(235 * lifeFade));
          g.moveTo(p.x + ox, p.y + oy);
          g.lineTo(ep.x + ox, ep.y + oy);
          g.stroke();
        }

        // 3. Central incandescent piercing laser core
        g.lineWidth = 7.5 + pulse * 3.0;
        g.strokeColor = new Color(196, 148, 255, Math.round(145 * lifeFade));
        g.moveTo(p.x, p.y);
        g.lineTo(ep.x, ep.y);
        g.stroke();
        g.lineWidth = 3.2;
        g.strokeColor = new Color(255, 248, 255, Math.round(245 * lifeFade));
        g.moveTo(p.x, p.y);
        g.lineTo(ep.x, ep.y);
        g.stroke();

        // 4. Sweeping energy chevron pulses racing along the corridor
        for (let k = 0; k < 4; k++) {
          const u = (this.pulseClock * 1.8 + k * 0.25) % 1;
          const cx = p.x + dx * u;
          const cy = p.y + dy * u;
          const cw = halfW * 0.65;
          g.lineWidth = 2.2;
          g.strokeColor = new Color(255, 240, 210, Math.round(220 * lifeFade * Math.sin(u * Math.PI)));
          g.moveTo(cx - ux * 10 + nx * cw, cy - uy * 10 + ny * cw);
          g.lineTo(cx + ux * 8, cy + uy * 8);
          g.lineTo(cx - ux * 10 - nx * cw, cy - uy * 10 - ny * cw);
          g.stroke();
        }

        // 5. Muzzle & terminal star flares
        for (const pt of [p, ep]) {
          const fr = 12 + pulse * 5;
          g.strokeColor = new Color(248, 236, 255, Math.round(230 * lifeFade));
          g.lineWidth = 2.0;
          g.moveTo(pt.x - fr, pt.y);
          g.lineTo(pt.x + fr, pt.y);
          g.moveTo(pt.x, pt.y - fr);
          g.lineTo(pt.x, pt.y + fr);
          g.stroke();
        }
        if (emitZoneTick) {
          this.vfxManager.emitStarLaneTick(p.x, p.y, ep.x, ep.y, halfW);
        }
      } else if (z.kind === 'burn') {
        // Claude 【炽纹火域】: 5s grounded 2.5D burning rune ring with rising embers
        const rot = this.pulseClock * 1.15;
        g.fillColor = new Color(118, 26, 12, Math.round(68 * lifeFade));
        g.ellipse(p.x, p.y, r, ry);
        g.fill();
        g.fillColor = new Color(242, 92, 32, Math.round((46 + pulse * 24) * lifeFade));
        g.ellipse(p.x, p.y, r * 0.78, ry * 0.78);
        g.fill();
        // Dark outer rim + blazing orange-gold rune ring
        g.lineWidth = 5.0;
        g.strokeColor = new Color(98, 22, 10, Math.round(185 * lifeFade));
        g.ellipse(p.x, p.y, r, ry);
        g.stroke();
        g.lineWidth = 2.4;
        g.strokeColor = new Color(255, 188, 64, Math.round(240 * lifeFade));
        g.ellipse(p.x, p.y, r, ry);
        g.stroke();
        // Inscribed rotating 6-point fire rune star
        g.lineWidth = 1.6;
        g.strokeColor = new Color(255, 226, 118, Math.round(195 * lifeFade));
        for (let k = 0; k < 6; k++) {
          const a0 = rot + (k * Math.PI) / 3;
          const a1 = a0 + (Math.PI * 2) / 3;
          g.moveTo(p.x + Math.cos(a0) * r * 0.9, p.y + Math.sin(a0) * ry * 0.9);
          g.lineTo(p.x + Math.cos(a1) * r * 0.9, p.y + Math.sin(a1) * ry * 0.9);
        }
        g.stroke();
        // Perimeter flickering flame tongues
        for (let k = 0; k < 8; k++) {
          const a = -rot * 0.6 + (k * Math.PI) / 4;
          const fx = p.x + Math.cos(a) * r * 0.94;
          const fy = p.y + Math.sin(a) * ry * 0.94;
          const fh = 8 + 4 * Math.sin(this.pulseClock * 12 + k * 1.7);
          g.fillColor = new Color(255, 134, 38, Math.round(215 * lifeFade));
          g.moveTo(fx - 4, fy);
          g.lineTo(fx, fy + fh);
          g.lineTo(fx + 4, fy);
          g.close();
          g.fill();
        }
        if (emitZoneTick) {
          this.vfxManager.emitBurnZoneTick(p.x, p.y, r);
        }
      } else if (z.kind === 'shield_wall') {
        // ChatGPT 【龙鳞盾墙】: 5s rising emerald-gold 2.5D curved energy shield wall
        const wallH = 38 * Math.min(1, (z.duration - z.remaining) / 0.18 + 0.15);
        // 1. Grounded 2.5D emerald-gold footprint ellipse
        g.fillColor = new Color(26, 128, 92, Math.round(62 * lifeFade));
        g.ellipse(p.x, p.y, r, ry);
        g.fill();
        g.lineWidth = 3.6;
        g.strokeColor = new Color(18, 86, 62, Math.round(190 * lifeFade));
        g.ellipse(p.x, p.y, r, ry);
        g.stroke();
        g.lineWidth = 2.0;
        g.strokeColor = new Color(242, 218, 118, Math.round(230 * lifeFade));
        g.ellipse(p.x, p.y, r, ry);
        g.stroke();
        // 2. Rising 2.5D translucent energy wall panels along the curved front arc
        const segs = 6;
        for (let s = 0; s < segs; s++) {
          const a0 = Math.PI * 0.1 + (s / segs) * Math.PI * 0.8;
          const a1 = Math.PI * 0.1 + ((s + 1) / segs) * Math.PI * 0.8;
          const x0 = p.x + Math.cos(a0) * r * 0.92;
          const y0 = p.y - Math.sin(a0) * ry * 0.55;
          const x1 = p.x + Math.cos(a1) * r * 0.92;
          const y1 = p.y - Math.sin(a1) * ry * 0.55;
          g.fillColor = new Color(56, 214, 152, Math.round((86 + pulse * 26) * lifeFade));
          g.moveTo(x0, y0);
          g.lineTo(x1, y1);
          g.lineTo(x1, y1 + wallH);
          g.lineTo(x0, y0 + wallH);
          g.close();
          g.fill();
          // Gilded dragon-scale diagonal lattice + golden top rail
          g.strokeColor = new Color(252, 230, 126, Math.round(220 * lifeFade));
          g.lineWidth = 1.6;
          g.moveTo(x0, y0 + wallH);
          g.lineTo(x1, y1 + wallH);
          g.moveTo(x0, y0);
          g.lineTo(x0, y0 + wallH);
          g.stroke();
          g.strokeColor = new Color(180, 255, 224, Math.round(165 * lifeFade));
          g.lineWidth = 1.1;
          g.moveTo(x0, y0 + wallH * 0.5);
          g.lineTo((x0 + x1) * 0.5, (y0 + y1) * 0.5 + wallH * 0.85);
          g.lineTo(x1, y1 + wallH * 0.5);
          g.stroke();
        }
      } else {
        // Doubao 【极寒铃域】: 3s 2.5D frost rune field with crystalline spokes
        const rot = -this.pulseClock * 0.9;
        g.fillColor = new Color(64, 182, 245, Math.round(62 * lifeFade));
        g.ellipse(p.x, p.y, r, ry);
        g.fill();
        g.lineWidth = 4.2;
        g.strokeColor = new Color(28, 92, 148, Math.round(180 * lifeFade));
        g.ellipse(p.x, p.y, r, ry);
        g.stroke();
        g.lineWidth = 2.2;
        g.strokeColor = new Color(195, 246, 255, Math.round(238 * lifeFade));
        g.ellipse(p.x, p.y, r, ry);
        g.stroke();
        // 6 rotating ice crystal spokes
        g.lineWidth = 1.6;
        g.strokeColor = new Color(235, 252, 255, Math.round(210 * lifeFade));
        for (let k = 0; k < 6; k++) {
          const a = rot + (k * Math.PI) / 3;
          g.moveTo(p.x + Math.cos(a) * r * 0.22, p.y + Math.sin(a) * ry * 0.22);
          g.lineTo(p.x + Math.cos(a) * r * 0.92, p.y + Math.sin(a) * ry * 0.92);
        }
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
  }

  private drawShots(state: GameState) {
    this.projectileEffects.drawShots(
      this.fxFrontGfx,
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
      const width = (isEnemy ? 84 : 79) * renderScale;
      const shadow = createUINode('GroundContact', width * 2, width * 0.72);
      UiSpriteCache.attachSoftShadow(shadow, new Color(10, 14, 10, isEnemy ? 168 : 96));
      this.shadowLayer.addChild(shadow);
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

    const badgeNode = createUINode('Badge', 110, 24);
    badgeNode.setPosition(0, -34, 0);
    badgeNode.active = false;
    const badgeLabel = badgeNode.addComponent(Label);
    badgeLabel.fontSize = 14;
    badgeLabel.lineHeight = 16;
    badgeLabel.cacheMode = Label.CacheMode.CHAR;
    badgeLabel.enableOutline = true;
    badgeLabel.outlineWidth = 2;
    this.badgeLayer.addChild(badgeNode);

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

    return { root, shadowNode, animPivot, spriteNode, sprite, outlineNode, outlineSprite, flashNode, flashSprite, driver, badgeLabel };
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
    this.commanderView.shadowNode?.setPosition(pos.x, pos.y, 0);
    this.commanderView.badgeLabel.node.setPosition(pos.x, pos.y - 34, 0);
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

    if (!downed) {
      this.drawHeroBars(
        pos.x,
        pos.y + 42,
        cmd.hp / Math.max(1, cmd.maxHp),
        cmd.mp / Math.max(1, cmd.maxMp),
        38,
        true,
      );
    }

    if (downed) {
      this.commanderView.badgeLabel.string = `复活 ${Math.ceil(cmd.respawnTimer)}s`;
      this.commanderView.badgeLabel.color = new Color(255, 130, 130, 255);
    } else {
      this.commanderView.badgeLabel.string = '';
      this.commanderView.badgeLabel.color = new Color(255, 230, 110, 255);
    }
    this.commanderView.badgeLabel.node.active = this.commanderView.badgeLabel.string.length > 0;
  }

  private syncTowers(state: GameState, dt: number, tier: QualityTier = 'high'): void {
    const activeIds = new Set(state.towers.map((t) => t.slotId));
    this.towerAnim.removeMissing(activeIds);
    for (const [slotId, view] of this.towerViews) {
      if (!activeIds.has(slotId)) {
        view.shadowNode?.destroy();
        view.badgeLabel.node.destroy();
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
        building.setPosition(0, 27, 0);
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
        const partPivot = createUINode('AttackPartPivot', 74, 89);
        const partSprite = partPivot.addComponent(Sprite);
        partSprite.sizeMode = Sprite.SizeMode.CUSTOM;
        partSprite.trim = false;
        partPivot.active = false;
        building.addChild(partPivot);
        view = {
          ...unit,
          facilitySprite,
          partPivot,
          partSprite,
        };
        this.towerViews.set(tower.slotId, view);
      }

      const base = this.mapToScreen(tower.x, tower.y);
      const pos = tower.guard && tower.heroId ? this.mapToScreen(tower.guard.x, tower.guard.y) : base;
      const spec = resolveTowerRenderSpec(tower, state.activeElement, state.activeSuperweapon);
      const baseScale = LEVEL_EVOLUTION_CONFIG[spec.level].scale;
      const preCharge = this.computeTowerPreCharge(state, tower);
      this.towerAnim.computeTransform(tower.slotId, baseScale, dt, this.towerTx, preCharge);
      if (this.towerTx.justLanded) {
        this.particles.emitBuildDust(base.x, base.y, 12, tier);
        this.groundEffects.addDecal('dust_ring', base.x, base.y - 6, 30, 1.4, tier);
      }
      view.badgeLabel.node.setPosition(base.x, base.y - 34, 0);
      view.facilitySprite.node.setPosition(base.x - pos.x + this.towerTx.dx, 27 + base.y - pos.y + this.towerTx.dy, 0);
      view.root.getChildByName('GarrisonStand')?.setPosition(Math.abs(base.x - pos.x) + Math.abs(base.y - pos.y) < 5 ? 25 : 0, 13, 0);
      view.facilitySprite.node.setScale(this.towerTx.scaleX, this.towerTx.scaleY, 1);
      view.root.setPosition(pos.x, pos.y + 8, 0);

      const stage = state.run?.stage ?? 5;
      const ambientTint = this.getStageAmbientTint(stage);
      view.appearance = `${spec.baseType}:${spec.themeId}:${spec.subClass}:${spec.level}`;
      const animState = this.towerAnim.getOrCreateState(tower.slotId);
      const hasLayeredArt = this.towerComposer.applyThemedBody(
        view,
        spec,
        this.assets.facilitySprites,
        ambientTint,
        this.towerTx,
        animState,
        state,
        stage,
        this.pulseClock,
      );
      // Shared tower vector proxy aligned to facilitySprite's world position & scale
      const wx = base.x + this.towerTx.dx;
      const wy = base.y + 35 + this.towerTx.dy;
      const backProxy = this.backGfxProxy.bind(this.groundBatchGfx, wx, wy, this.towerTx.scaleX, this.towerTx.scaleY) as unknown as Graphics;
      const frontProxy = this.frontGfxProxy.bind(this.fxFrontGfx, wx, wy, this.towerTx.scaleX, this.towerTx.scaleY) as unknown as Graphics;
      this.towerComposer.renderSubClassModules(
        backProxy,
        frontProxy,
        spec,
        animState,
        this.pulseClock,
        hasLayeredArt,
      );
      this.towerComposer.renderLevelEvolutionFx(
        frontProxy,
        spec,
        tower,
        state,
        animState,
        this.pulseClock,
        hasLayeredArt,
        true,
      );
      if (tower.facility === 'matrix') {
        const elType = tower.element ?? state.activeElement;
        this.matrixFx.syncMatrixTower(
          tower.slotId,
          view.facilitySprite.node,
          this.groundBatchGfx,
          frontProxy,
          base,
          elType,
          tower.level,
          this.towerTx.preCharge,
          animState?.attackAge ?? 1,
          this.pulseClock,
          dt,
          hasLayeredArt,
          tier,
        );
      }
      if (tower.facility === 'superweapon') {
        this.vfxManager.checkSuperweaponReadyBurst(
          tower.slotId,
          state.superweaponCooldown <= 0,
          base.x,
          base.y,
          state.activeSuperweapon,
          tower.level,
        );
      }

      view.badgeLabel.string = '';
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
        if (!downed) {
          this.drawHeroBars(
            pos.x,
            pos.y + 42,
            (tower.heroHp ?? maxHp) / Math.max(1, maxHp),
            (tower.heroMp ?? 0) / Math.max(1, maxMp),
            34,
            false,
          );
        }
        if (downed) {
          view.badgeLabel.node.setPosition(pos.x, pos.y - 34, 0);
          view.badgeLabel.string = `复活 ${Math.ceil(tower.heroRespawnTimer ?? 0)}s`;
          view.badgeLabel.color = new Color(255, 130, 130, 255);
        }
      }
      view.badgeLabel.node.active = view.badgeLabel.string.length > 0;
    }
  }

  private getStageAmbientTint(stage: number): Color {
    if (stage === 15) return new Color(240, 212, 182, 255);
    if (stage === 12) return new Color(206, 214, 238, 255);
    if (stage === 7) return new Color(226, 236, 244, 255);
    if (stage === 2 || stage === 9) return new Color(222, 230, 204, 255);
    return new Color(235, 222, 188, 255);
  }

  /**
   * Computes passive 0..1 pre-charge anticipation right BEFORE a tower's next shot fires,
   * without touching attackTimer, range, targeting, or damage rules.
   */
  private computeTowerPreCharge(state: GameState, tower: TowerInstance): number {
    if (tower.facility !== 'prism' && tower.facility !== 'matrix') return 0;
    if (tower.facility === 'prism' && tower.prismRole !== 'active' && !tower.isPrismMain) return 0;
    const preWindow = getTowerVisualConfig(tower.facility, tower.level).preChargeSec;
    if (preWindow <= 0 || tower.attackTimer <= 0 || tower.attackTimer > preWindow) return 0;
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
      particles: this.particles.getActiveCount() + this.vfxManager.getStats().particles + this.matrixFx.getStats().particles,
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
        view.shadowNode?.destroy();
        view.badgeLabel.node.destroy();
        view.root.destroy();
        this.allyViews.delete(uid);
        this.allyVisualState.delete(uid);
      }
    }

    for (const ally of state.allies) {
      let view = this.allyViews.get(ally.uid);
      const homeTower = ally.slot ? state.getTowerAtSlot(ally.slot) : undefined;
      const bCfg = getTowerVisualConfig('barracks', homeTower?.level ?? 1);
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
            : new Color(218, 236, 198, 255);
        this.allyViews.set(ally.uid, view);
        if (bCfg.attack.summonGoldFlash && homeTower) {
          this.transientEffects.push({
            kind: 'ring',
            style: 'summon',
            duration: 0.45,
            remaining: 0.45,
            color: new Color(255, 224, 118, 255),
            x: homeTower.x,
            y: homeTower.y,
            radius: 42,
          });
        }
      }

      const pos = this.mapToScreen(ally.x, ally.y);
      view.root.setPosition(pos.x, pos.y, 0);
      view.shadowNode?.setPosition(pos.x, pos.y, 0);
      if (ally.slot) {
        const sh = this.groundBatchGfx;
        sh.fillColor = new Color(24, 34, 18, 66);
        sh.ellipse(pos.x + 1, pos.y - 6, 11, 4.5);
        sh.fill();
        sh.fillColor = new Color(18, 26, 14, 102);
        sh.ellipse(pos.x + 1, pos.y - 6, 7.5, 3.0);
        sh.fill();
      }
      const prev = this.allyVisualState.get(ally.uid);
      const isAttacking = ally.animState === 'attack';
      if (prev) {
        // Lv.3+ melee blade slash arc & Lv.5 elite shockwave
        if (isAttacking && !prev.wasAttacking && bCfg.attack.meleeSlash) {
          this.transientEffects.push({
            kind: 'slash',
            duration: 0.22,
            remaining: 0.22,
            color: new Color(240, 248, 255, 255),
            x: ally.x + (ally.facingRight ? 16 : -16),
            y: ally.y - 8,
            radius: 20,
            angle: ally.facingRight ? 0 : Math.PI,
          });
          if (bCfg.attack.eliteShockwave) {
            this.transientEffects.push({
              kind: 'ring',
              duration: 0.28,
              remaining: 0.28,
              color: new Color(255, 224, 118, 255),
              x: ally.x,
              y: ally.y,
              radius: 28,
            });
          }
        }
        // Lv.4+ charge afterimage ghosts
        prev.ghostCd = Math.max(0, prev.ghostCd - dt);
        if (bCfg.attack.chargeGhost && ally.animState === 'move' && prev.ghostCd <= 0 && Math.hypot(ally.x - prev.x, ally.y - prev.y) > 1.5) {
          prev.ghostCd = 0.09;
          this.transientEffects.push({
            kind: 'afterimage',
            duration: 0.2,
            remaining: 0.2,
            color: new Color(210, 236, 200, 150),
            x: ally.x,
            y: ally.y,
            radius: 12,
          });
        }
        // Lv.4+ metallic block sparks when taking damage
        if (bCfg.attack.blockSparks && ally.hp < prev.hp) {
          this.particles.emitHitBurst(pos.x, pos.y + 8, 'armor', false, 'high');
        }
        prev.x = ally.x;
        prev.y = ally.y;
        prev.hp = ally.hp;
        prev.wasAttacking = isAttacking;
      } else {
        this.allyVisualState.set(ally.uid, {
          x: ally.x,
          y: ally.y,
          hp: ally.hp,
          wasAttacking: isAttacking,
          ghostCd: 0,
        });
      }
      view.driver.play(ally.animState, ally.facingRight, dt, pos);
      if (ally.hp < ally.maxHp) {
        const allyBarW =
          ally.kind === 'super_giant'
            ? 38
            : Math.round(Math.max(20, Math.min(28, 24 * (ally.renderScale || 1))));
        this.drawUnitHpBarAt(
          pos.x,
          pos.y,
          ally.hp / Math.max(1, ally.maxHp),
          new Color(98, 214, 136, 242),
          allyBarW,
        );
      }
      view.badgeLabel.node.setPosition(pos.x, pos.y - 34, 0);
      view.badgeLabel.string =
        ally.slot?'':ally.kind === 'super_giant'
          ? `超级巨人 ${Math.ceil(ally.lifeTimer)}s`
          : `友军 ${Math.ceil(ally.lifeTimer)}s`;
      view.badgeLabel.color = new Color(140, 255, 180, 255);
      view.badgeLabel.node.active = view.badgeLabel.string.length > 0;
    }
  }

  private syncEnemies(state: GameState, dt: number, _tier: QualityTier = 'high'): void {
    const activeIds = new Set(state.enemies.map((e) => e.uid));
    this.unitAnim.removeMissing(activeIds);
    for (const [uid, view] of this.enemyViews) {
      if (!activeIds.has(uid)) {
        view.shadowNode?.destroy();
        view.badgeLabel.node.destroy();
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
      view.shadowNode?.setPosition(pos.x, pos.y, 0);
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
      view.badgeLabel.node.setPosition(pos.x, pos.y - 34 + flyLift, 0);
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

      if (e.dead) {
        view.badgeLabel.string = '';
      } else if (e.hp < e.maxHp) {
        const enemyBarW = e.isBoss
          ? 44
          : Math.round(Math.max(22, Math.min(36, 26 * (e.renderScale || 1) + (e.elite ? 4 : 0))));
        this.drawUnitHpBarAt(
          pos.x,
          pos.y + flyLift,
          hpRatio,
          e.isBoss
            ? new Color(246, 68, 56, 255)
            : new Color(238, 66, 66, 248),
          enemyBarW,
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
      view.badgeLabel.node.active = view.badgeLabel.string.length > 0;
    }
  }

  private drawDustPuffs(dt: number): void {
    if (this.dustPuffs.length === 0) return;
    const g = this.groundBatchGfx;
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

  private drawUnitHpBarAt(
    screenX: number,
    screenY: number,
    ratio: number,
    fillColor: Color,
    width: number,
    delayedRatio = ratio,
  ): void {
    const g = this.unitHpGfx;
    const clamped = Math.max(0, Math.min(1, ratio));
    const delayed = Math.max(clamped, Math.min(1, delayedRatio));
    const h = 3.5;
    const pad = 0.6;
    const y = screenY + 35;
    g.fillColor = new Color(14, 16, 22, 165);
    g.fillRect(screenX - width * 0.5 - pad, y - pad, width + pad * 2, h + pad * 2);
    if (delayed > clamped) {
      g.fillColor = new Color(255, 236, 185, 195);
      g.fillRect(screenX - width * 0.5, y, width * delayed, h);
    }
    if (clamped > 0) {
      g.fillColor = fillColor;
      g.fillRect(screenX - width * 0.5, y, width * clamped, h);
    }
  }

  private drawHeroBars(
    screenX: number,
    screenY: number,
    hpRatio: number,
    mpRatio: number,
    width: number,
    showCrown: boolean,
  ): void {
    const g = this.unitHpGfx;
    const hpClamped = Math.max(0, Math.min(1, hpRatio));
    const mpClamped = Math.max(0, Math.min(1, mpRatio));
    const left = screenX - width * 0.5;
    const hpH = 4;
    const gap = 0.8;
    const mpH = 2;
    const pad = 0.7;
    const totalH = hpH + gap + mpH;
    const bottomY = screenY - mpH - gap;

    // Unified thin semi-transparent dark backdrop (renders on HeroBarGfx above regular units)
    g.fillColor = new Color(14, 18, 26, 175);
    g.fillRect(left - pad, bottomY - pad, width + pad * 2, totalH + pad * 2);

    // HP bar (soft ally green, 4px)
    if (hpClamped > 0) {
      g.fillColor = new Color(96, 218, 138, 248);
      g.fillRect(left, screenY, width * hpClamped, hpH);
    }

    // MP bar (clear blue, 2px tucked directly under HP bar)
    if (mpClamped > 0) {
      g.fillColor = new Color(74, 176, 255, 245);
      g.fillRect(left, bottomY, width * mpClamped, mpH);
    }

    if (showCrown) {
      const cy = screenY + hpH + 5;
      g.fillColor = new Color(255, 218, 86, 245);
      g.moveTo(screenX, cy + 4);
      g.lineTo(screenX - 4, cy);
      g.lineTo(screenX, cy - 3);
      g.lineTo(screenX + 4, cy);
      g.close();
      g.fill();
    }
  }

  private drawTransientEffects(dt: number): void {
    const g = this.fxFrontGfx;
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
        g.ellipse(x, y, r, r * GROUND_PERSPECTIVE_Y);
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
        a.y += 55;
        const feeders = (eff.feeders ?? []).slice(0, 8).map((f) => {
          const fp = pos(f);
          fp.y += 55;
          return fp;
        });
        this.projectileEffects.drawPrismLaser(g, a, b, feeders, eff.power ?? 1, fade, t, eff.color, eff.level ?? 1);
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
          const layers = Math.max(1, eff.layers ?? 1);
          ring(p.x, p.y, radius, 18, ink(70));
          ring(p.x, p.y, radius, 5, ink(230, white));
          for (let l = 1; l <= layers; l++) {
            ring(p.x, p.y, Math.max(2, radius * (0.88 - l * 0.14)), 3.5, ink(195 - l * 20));
          }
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
          if ((eff.layers ?? 1) >= 3) ring(dest.x, dest.y, 8 + 68 * land, 2.5, ink(175));
        }
      } else if (eff.kind === 'slash' && eff.x !== undefined && eff.y !== undefined) {
        const p = this.mapToScreen(eff.x, eff.y);
        const rad = eff.radius ?? 20;
        const baseA = eff.angle ?? 0;
        g.strokeColor = ink(235, white);
        g.lineWidth = 3.2 * fade + 1;
        for (let k = 0; k <= 6; k++) {
          const ang = baseA - 0.9 + (k / 6) * 1.8;
          const sx = p.x + Math.cos(ang) * rad;
          const sy = p.y + 8 + Math.sin(ang) * rad * 0.7;
          if (k === 0) g.moveTo(sx, sy);
          else g.lineTo(sx, sy);
        }
        g.stroke();
      } else if (eff.kind === 'afterimage' && eff.x !== undefined && eff.y !== undefined) {
        const p = this.mapToScreen(eff.x, eff.y);
        dot(p.x, p.y + 8, (eff.radius ?? 10) * fade, ink(130));
      } else if (eff.kind === 'rune_stamp' && eff.x !== undefined && eff.y !== undefined) {
        const p = this.mapToScreen(eff.x, eff.y);
        const rad = (eff.radius ?? 24) * (0.65 + 0.35 * t);
        g.strokeColor = ink(210);
        g.lineWidth = 1.8;
        g.ellipse(p.x, p.y, rad, rad * 0.68);
        g.stroke();
        for (let k = 0; k < 4; k++) {
          const a0 = k * (Math.PI / 2) + t * 1.4;
          const a1 = a0 + Math.PI / 2;
          line(
            { x: p.x + Math.cos(a0) * rad, y: p.y + Math.sin(a0) * rad * 0.68 },
            { x: p.x + Math.cos(a1) * rad, y: p.y + Math.sin(a1) * rad * 0.68 },
            1.4,
            ink(225, white),
          );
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
    const numMatch = text.match(/^-(\d+)/);
    const dmgVal = numMatch ? Number(numMatch[1]) : 0;
    const isBigDamage = isCrit || dmgVal >= 260;
    const isRegularDmg = Boolean(numMatch) && !important && !isBigDamage;

    let ox = (Math.random() * 2 - 1) * (isRegularDmg ? 22 : 16);
    const oy = (isBigDamage ? 28 : 20) + Math.random() * 10;

    // Extra horizontal nudge if another active label spawned very close to prevent overlap over enemies/HP bars
    const nearbyExisting = this.floatingLabels.find(
      (fl) => Math.abs(fl.node.position.x - (p.x + ox)) < 22 && Math.abs(fl.node.position.y - (p.y + oy)) < 14,
    );
    if (nearbyExisting) {
      ox += ox >= 0 ? 18 : -18;
    }

    const cap = this.quality.reduced ? 4 : 5;
    if (this.floatingLabels.length >= cap) {
      if (!important && !isBigDamage) {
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
    label.cacheMode = Label.CacheMode.CHAR;
    label.string = text;
    if (isBigDamage) {
      label.fontSize = isCrit ? 19 : 17;
      label.lineHeight = isCrit ? 21 : 19;
      label.isBold = true;
      label.outlineWidth = 1.8;
      label.outlineColor = new Color(24, 14, 10, 235);
      label.color = isCrit ? hexToColor(colorHex) : hexToColor('#FFD466');
    } else if (isRegularDmg) {
      label.fontSize = 12;
      label.lineHeight = 14;
      label.isBold = false;
      label.outlineWidth = 1.0;
      label.outlineColor = new Color(18, 14, 12, 195);
      label.color = hexToColor(colorHex);
    } else {
      label.fontSize = important ? 17 : 13;
      label.lineHeight = important ? 19 : 15;
      label.isBold = important;
      label.outlineWidth = important ? 1.6 : 1.1;
      label.outlineColor = new Color(18, 14, 12, 210);
      label.color = hexToColor(colorHex);
    }
    label.enableOutline = true;
    if (!node.parent) this.textLayer.addChild(node);

    const isBig = isBigDamage || important;
    const baseScale = 1;
    node.setScale(isBig ? 1.18 : 1, isBig ? 1.18 : 1, 1);

    const vx = isRegularDmg
      ? (ox >= 0 ? 1 : -1) * (14 + Math.random() * 18)
      : (Math.random() * 2 - 1) * 14;
    const vy = isRegularDmg ? 54 + Math.random() * 16 : 60;
    const gravity = isRegularDmg ? 135 : 70;
    const duration = isRegularDmg ? 0.56 : 0.88;

    this.floatingLabels.push({
      node,
      label,
      vx,
      vy,
      gravity,
      baseScale,
      isBig,
      remaining: duration,
      duration,
    });
  }

  private updateFloatingLabels(dt: number): void {
    for (const fl of this.floatingLabels) {
      fl.remaining -= dt;
      fl.vy -= fl.gravity * dt;
      const pos = fl.node.position;
      fl.node.setPosition(pos.x + fl.vx * dt, pos.y + fl.vy * dt, 0);

      const age = fl.duration - fl.remaining;
      const popFrac = Math.min(1, age / (fl.duration * 0.18));
      const sc = fl.isBig
        ? fl.baseScale * (1.18 - 0.18 * popFrac)
        : fl.baseScale;
      fl.node.setScale(sc, sc, 1);

      const lifeRatio = Math.max(0, Math.min(1, fl.remaining / fl.duration));
      const fadeAlpha = lifeRatio > 0.55 ? 1 : Math.pow(lifeRatio / 0.55, 1.5);
      const a = Math.max(0, Math.min(255, Math.round(fadeAlpha * 255)));
      const c = fl.label.color;
      fl.label.color = new Color(c.r, c.g, c.b, a);
      if (fl.remaining <= 0) {
        fl.node.active = false;
        fl.node.setScale(1, 1, 1);
        this.textPool.push(fl.node);
      }
    }
    this.floatingLabels = this.floatingLabels.filter((fl) => fl.remaining > 0);
  }
}
