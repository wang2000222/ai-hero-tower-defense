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
  mapSprite: SpriteFrame;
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

    this.floorGfx = this.createGfxLayer('FloorGfx', this.worldNode);
    this.linkGfx = this.createGfxLayer('LinkGfx', this.worldNode);

    this.unitLayer = createUINode('UnitLayer', 720, 1280);
    this.worldNode.addChild(this.unitLayer);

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
    this.updateCameraShakeAndFlash(state, dt);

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

  private consumeVfxEvents(state: GameState): void {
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
      const r = slot.radius * this.mapScale;

      if (!tower) {
        const isSelected = selectedSlotId === slot.id;
        const canAffordAny = state.gold >= minFacilityCost;
        const pulse = 0.5 + 0.5 * Math.sin(this.pulseClock * 4);

        g.fillColor = isSelected
          ? new Color(255, 225, 90, 55)
          : canAffordAny
            ? new Color(80, 235, 165, Math.round(24 + 22 * pulse))
            : new Color(20, 26, 38, 60);
        g.ellipse(p.x, p.y, r, r * 0.69);
        g.fill();

        g.lineWidth = isSelected ? 3.5 : canAffordAny ? 2.8 : 2;
        g.strokeColor = isSelected
          ? new Color(255, 230, 90, 255)
          : canAffordAny
            ? new Color(110, 248, 178, Math.round(165 + 70 * pulse))
            : new Color(220, 225, 235, 115);
        g.ellipse(p.x, p.y, r, r * 0.69);
        g.stroke();

        // Draw subtle "+" build icon inside empty slot
        const arm = r * 0.36;
        g.lineWidth = 2.5;
        g.strokeColor = isSelected
          ? new Color(255, 235, 120, 255)
          : canAffordAny
            ? new Color(170, 255, 210, 225)
            : new Color(220, 225, 235, 120);
        g.moveTo(p.x - arm, p.y);
        g.lineTo(p.x + arm, p.y);
        g.moveTo(p.x, p.y - arm);
        g.lineTo(p.x, p.y + arm);
        g.stroke();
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

        if (isSelected) {
          const range = this.getTowerRange(state, tower);
          if (range > 0) {
            g.lineWidth = 2;
            g.strokeColor = new Color(255, 230, 100, 130);
            g.circle(p.x, p.y, range * this.mapScale);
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
      return ConfigStore.balance.prism.attackRange;
    }
    if (tower.facility === 'matrix') {
      return ConfigStore.elements[state.activeElement].range;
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

    for (const proj of state.projectiles) {
      const pp = this.mapToScreen(proj.x, proj.y);
      g.fillColor = hexToColor(proj.colorHex, 255);
      g.circle(pp.x, pp.y, proj.kind === 'cannon' ? 6.5 : 4.5);
      g.fill();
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

  private playHeroPose(view: UnitView, action: string, facing: boolean, dt: number, position: Point2D): void {
    const rig = view.rig;
    const useRig = Boolean(rig) && (action === 'idle' || action === 'move' || action === 'attack');
    rig?.animate(useRig, action === 'move', facing, dt, position, action === 'attack');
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
    this.playHeroPose(this.commanderView, action, cmd.facingRight, dt, pos);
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
      this.commanderView.badgeLabel.string = `Lv.${cmd.level} 统领·${ConfigStore.getHero(cmd.heroId).title}`;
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

      const pos = this.mapToScreen(tower.x, tower.y);
      view.root.setPosition(pos.x, pos.y + 8, 0);

      const facilityId = tower.facility === 'matrix'
        ? 'matrix-' + state.activeElement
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
          view.badgeLabel.string = `Lv.${tower.heroLevel ?? 1} ${heroCfg.title} (塔Lv${tower.level})`;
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
        const elCfg = ConfigStore.elements[state.activeElement];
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
      view.driver.play(ally.animState, ally.facingRight, dt, pos);
      this.drawHpBar(
        view.hpBg,
        ally.hp / Math.max(1, ally.maxHp),
        new Color(70, 240, 150, 255),
        ally.kind === 'super_giant' ? 48 : 34,
      );
      view.badgeLabel.string =
        ally.kind === 'super_giant'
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
        const clips = this.enemyClipsMap.get(e.configId) ?? {};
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
      view.driver.play(e.animState, e.facingRight, dt, pos);

      if (e.freezeTimer > 0) {
        view.sprite.color = new Color(130, 225, 255, 255);
      } else if (e.burnTimer > 0) {
        view.sprite.color = new Color(255, 175, 120, 255);
      } else if (e.darkMarkTimer > 0) {
        view.sprite.color = new Color(210, 155, 255, 255);
      } else {
        view.sprite.color = Color.WHITE;
      }

      if (e.dead) {
        view.hpBg.clear();
        view.badgeLabel.string = '';
      } else {
        this.drawHpBar(
          view.hpBg,
          e.hp / Math.max(1, e.maxHp),
          e.isBoss
            ? new Color(255, 165, 40, 255)
            : new Color(245, 75, 75, 255),
          e.isBoss ? 52 : 32,
        );
        const tags: string[] = [];
        if (e.isBoss) tags.push('BOSS');
        if (e.commanderMarkTimer > 0) tags.push('集火');
        if (e.poisonStacks > 0) tags.push(`毒${e.poisonStacks}`);
        if (e.hasteTimer > 0) tags.push('加速');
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
