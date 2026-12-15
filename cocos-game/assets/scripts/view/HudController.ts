import {
  Color,
  Graphics, UITransform,
  Label,
  Node,
  Sprite,
  SpriteFrame,
} from 'cc';
import { ConfigStore } from '../config/ConfigStore';
import {
  FacilityType,
  HeroId,
  InputMode,
  LaneId,
  LevelConfig,
  Point2D,
} from '../config/GameTypes';
import {skin,counters,achievements,claim,dailyLevel,dailyRules,today,roles,workshop,family,familyCount,familyBonus,familyEffects,researchStatus,research,branches,soldiers,cards,grades,profile,scenario,unlocked,wars,difficulties} from '../core/Campaign';
import { GameState } from '../core/GameState';
import { DouyinPlatform } from '../platform/DouyinPlatform';
import { AmbientLifeLayer } from './AmbientLifeLayer';
import { AssetBundle, hexToColor } from './BattleRenderer';
import { HomeLobbyController } from './HomeLobbyController';
import { createUINode } from './UiNodeUtils';
import { UIFeedbackController } from './ui/UIFeedbackController';

export interface HudCallbacks {
  aim:(mode:InputMode)=>void;
  onStartMatch: (level: LevelConfig, commander: HeroId) => void;
  onConfirmBuildFacility: (slotId: string, facility: FacilityType) => void;
  onToggleSkillAim: () => void;
  onCastSuperweapon: () => void;
  onToggleSpeed: () => void;
  onToggleShake: () => void;
  onToggleFlash: () => void;
  onConfirmBarracksHero: (slotId: string, heroId: HeroId) => void;
  onUpgradeTower: (slotId: string) => void;
  onSetPrismMain: (slotId: string) => void;
  onSellTower: (slotId: string) => void;
  onCancelMode: () => void;
  onRetrySameCommander: () => void;
  onOpenMenu: () => void;
}

interface ButtonParts {
  node: Node;
  bg: Graphics;
  label: Label;
  subLabel?: Label;
  sprite?: Sprite;
}

export class HudController {
  public readonly root: Node;
  private readonly topSafeOffset: number;

  private topInfoLabel!: Label;
  private topHpCapsuleGfx!: Graphics;
  private topHeartNode!: Node;
  private lastHudBaseHp = -1;
  private heartShakeTimer = 0;
  private topHpLabel!: Label;
  private topGoldLabel!: Label;
  private topWaveLabel!: Label;
  private elementBadgeLabel!: Label;
  private pauseBtn!: ButtonParts;
  private speedBtn!: ButtonParts;
  private paused = false;
  private pauseOverlay!: Node;
  private comboRoot!: Node;
  private comboGfx!: Graphics;
  private comboLabel!: Label;
  private comboTimer = 0;
  private uiFeedback!: UIFeedbackController;
  private leftWarnBanner!: ButtonParts;
  private rightWarnBanner!: ButtonParts;
  private centerWarn!:ButtonParts;
  private westWarnBanner!: ButtonParts;
  private eastWarnBanner!: ButtonParts;
  private northWarnBanner!: ButtonParts;
  private modeBanner!: ButtonParts;

  private cmdAvatarSprite!: Sprite;
  private cmdLvLabel!: Label;
  private cmdTitleLabel!: Label;
  private cmdBarGfx!: Graphics;
  private cmdHpLabel!: Label;
  private cmdMpLabel!: Label;
  private cmdStatsHintLabel!: Label;
  private skillBtn!: ButtonParts;
  private superweaponBtn!: ButtonParts;

  private statsBtn!: ButtonParts;
  private lanePreviewRoot: Node;
  private previewLane: LaneId | null = null;
  private techRailRoot: Node;
  private techRailSlots: {
    node: Node;
    bg: Graphics;
    icon: Sprite;
    label: Label;
    cdLabel: Label;
    lockGfx: Graphics;
  }[] = [];
  private techRailSig = '';
  private toastRoot: Node;
  private activeToasts: {
    node: Node;
    bg: Graphics;
    label: Label;
    w: number;
    h: number;
    r: number;
    g: number;
    b: number;
    age: number;
    duration: number;
  }[] = [];

  private draftBubbleRoot: Node;
  private draftBubbleMode: 'none' | 'bubble' | 'peek' = 'none';
  private draftBubbleGfx: Graphics | null = null;
  private draftBubbleAnimTime = 0;
  private draftPeek = false;
  private draftOpenedAt = 0;
  private draftGlowGfx: Graphics | null = null;
  private draftGlowYs: number[] = [];

  private radialRoot: Node;
  private radialState: {
    kind: 'build' | 'barracks' | 'matrix' | 'tower';
    slotId: string;
    anchor: Point2D;
    lastGold: number;
  } | null = null;
  private modalRoot: Node;
  private resultStarAnims: { node: Node; delay: number; elapsed: number; vibrated: boolean }[] = [];
  private activeModalKind:
    | 'none'
    | 'menu'
    | 'build'
    | 'barracks'
    | 'tower'
    | 'stats'
    | 'settings'
    | 'result' = 'none';

  private selectedMenuLevel: LevelConfig = ConfigStore.levels[0];
  private selectedMenuHero: HeroId;
  private latestState: GameState | null = null;
  private lobby!: HomeLobbyController;
  private returnToHomeOnBack = false;
  private mapPulseGfx: Graphics | null = null;
  private mapPulseCenter: { x: number; y: number } | null = null;
  private mapMarkerNode: Node | null = null;
  private mapAmbientLife: AmbientLifeLayer | null = null;
  private mapAnimTime = 0;

  constructor(
    parent: Node,
    private readonly assets: AssetBundle,
    private readonly cb: HudCallbacks,
  ) {
    this.topSafeOffset = DouyinPlatform.getSafeTopDesignOffset();
    this.selectedMenuHero = DouyinPlatform.getStorage<HeroId>(
      'last_commander',
      'deepseek',
    );
    if (!ConfigStore.heroes[this.selectedMenuHero]) {
      this.selectedMenuHero = 'deepseek';
    }

    this.root = createUINode('HudRoot', 720, 1280);
    parent.addChild(this.root);

    this.buildTopBar();
    this.buildLaneWarnings();
    this.buildBottomDeck();
    this.action = this.createActionButton(
      this.root,
      'Tactics',
      -40,
      572 - this.topSafeOffset,
      122,
      34,
      '▶ 开波',
      new Color(34, 118, 86, 255),
      () => {
        const s = this.latestState;
        if (!s?.run) return;
        if (s.run.mode === 'draft') {
          this.draft(s);
          return;
        }
        if (s.run.mode === 'ready') {
          this.triggerEarlyWave(s, -40, 526 - this.topSafeOffset);
        }
      },
    );
    this.action.label.fontSize = 15;

    this.lanePreviewRoot = createUINode('LanePreviewRoot', 720, 1280);
    this.root.addChild(this.lanePreviewRoot);

    this.comboRoot = createUINode('ComboBannerRoot', 380, 44);
    this.comboRoot.setPosition(0, 448 - this.topSafeOffset, 0);
    this.comboRoot.active = false;
    this.comboGfx = this.comboRoot.addComponent(Graphics);
    this.comboLabel = this.createLabel(this.comboRoot, 'ComboTxt', 0, 0, 360, 36, 20, true);
    this.comboLabel.color = hexToColor('#FFE982');
    this.comboLabel.enableOutline = true;
    this.comboLabel.outlineColor = new Color(36, 12, 4, 255);
    this.comboLabel.outlineWidth = 3;
    this.root.addChild(this.comboRoot);

    this.pauseOverlay = createUINode('PauseOverlay', 720, 1280);
    this.pauseOverlay.active = false;
    const poGfx = this.pauseOverlay.addComponent(Graphics);
    poGfx.fillColor = new Color(8, 12, 20, 132);
    poGfx.fillRect(-360, -640, 720, 1280);
    poGfx.fillColor = new Color(24, 28, 42, 240);
    poGfx.roundRect(-168, -36, 336, 72, 36);
    poGfx.fill();
    poGfx.lineWidth = 3;
    poGfx.strokeColor = hexToColor('#FFE066');
    poGfx.roundRect(-168, -36, 336, 72, 36);
    poGfx.stroke();
    const poLbl = this.createLabel(this.pauseOverlay, 'PauseTxt', 0, 0, 310, 40, 22, true);
    poLbl.string = '⏸ 已暂停 · 点击继续';
    poLbl.color = hexToColor('#FFF3BE');
    this.pauseOverlay.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
      this.setPaused(false);
    });
    this.root.addChild(this.pauseOverlay);

    this.draftBubbleRoot = createUINode('DraftBubbleRoot', 720, 1280);
    this.root.addChild(this.draftBubbleRoot);

    this.toastRoot = createUINode('HudToastRoot', 720, 1280);
    this.root.addChild(this.toastRoot);

    this.uiFeedback = new UIFeedbackController(this.root, this.topSafeOffset);

    this.radialRoot = createUINode('RadialRingRoot', 720, 1280);
    this.root.addChild(this.radialRoot);

    this.modalRoot = createUINode('ModalRoot', 720, 1280);
    this.root.addChild(this.modalRoot);

    this.lobby = new HomeLobbyController(
      this.modalRoot,
      this.assets,
      this.topSafeOffset,
      {
        getProgress: () => this.progress,
        getSelectedHero: () => this.selectedMenuHero,
        setSelectedHero: (heroId) => {
          this.selectedMenuHero = heroId;
          DouyinPlatform.setStorage('last_commander', heroId);
        },
        getRecoveryNotice: () => this.recoveryNotice,
        onOpenWorldMap: () => {
          this.showMenuModal();
        },
        onQuickPlayStage: (level) => {
          this.returnToHomeOnBack = true;
          this.selectedMenuLevel = level;
          this.selectHero();
        },
        onStartEndless: () => {
          this.selectedMenuLevel = scenario(15, 3);
          if (this.progress.checkpoint) {
            this.clearModal();
            this.cb.onStartMatch(this.selectedMenuLevel, this.selectedMenuHero);
          } else {
            this.returnToHomeOnBack = true;
            this.selectHero();
          }
        },
        onOpenResearch: () => {
          this.returnToHomeOnBack = true;
          this.research(0);
        },
        onOpenArchive: (tab) => {
          this.returnToHomeOnBack = true;
          this.archive(tab, 0);
        },
        onBeginScreen: () => {
          this.clearModal();
          this.activeModalKind = 'menu';
        },
      },
    );
  }

  private buildTopBar(): void {
    const barH = 92;
    const barY = 640 - this.topSafeOffset - barH * 0.5;

    const bar = createUINode('TopBar', 704, barH);
    bar.setPosition(0, barY, 0);
    const g = bar.addComponent(Graphics);
    this.drawRoundedPanel(g, 704, barH, new Color(16, 22, 34, 228), new Color(75, 115, 175, 200));
    this.root.addChild(bar);

    // Row 1 (y = +20): Unified dark translucent rounded capsules for HP, Gold, Wave
    const rowY = 20;
    const drawTopCapsule = (g: Graphics, w: number, h: number, strokeCol: Color, lineW = 1.2) => {
      g.clear();
      g.fillColor = new Color(14, 16, 22, 188);
      g.roundRect(-w * 0.5, -h * 0.5, w, h, h * 0.5);
      g.fill();
      g.lineWidth = lineW;
      g.strokeColor = strokeCol;
      g.roundRect(-w * 0.5, -h * 0.5, w, h, h * 0.5);
      g.stroke();
    };
    const defaultCapStroke = new Color(190, 160, 108, 120);

    // 1) Base HP capsule (w=110, center x=-281)
    const hpCap = createUINode('TopHpCapsule', 110, 30);
    hpCap.setPosition(-281, rowY, 0);
    this.topHpCapsuleGfx = hpCap.addComponent(Graphics);
    drawTopCapsule(this.topHpCapsuleGfx, 110, 30, defaultCapStroke);
    bar.addChild(hpCap);

    this.topHeartNode = createUINode('TopHeartIcon', 24, 24);
    this.topHeartNode.setPosition(-35, 0, 0);
    const hg = this.topHeartNode.addComponent(Graphics);
    hg.fillColor = new Color(242, 64, 78, 255);
    hg.circle(-4, 2.5, 4.8);
    hg.circle(4, 2.5, 4.8);
    hg.moveTo(-8.8, 0.5);
    hg.lineTo(0, -8.5);
    hg.lineTo(8.8, 0.5);
    hg.close();
    hg.fill();
    hpCap.addChild(this.topHeartNode);

    this.topInfoLabel = this.createLabel(bar, 'TopInfo', -160, rowY, 20, 20, 12, false);
    this.topInfoLabel.node.active = false;
    this.topHpLabel = this.createLabel(hpCap, 'TopHp', 12, 0, 74, 28, 18, true);
    this.topHpLabel.horizontalAlign = Label.HorizontalAlign.CENTER;
    this.topHpLabel.color = new Color(255, 174, 182, 255);

    // 2) Gold capsule (w=106, center x=-165)
    const goldCap = createUINode('TopGoldCapsule', 106, 30);
    goldCap.setPosition(-165, rowY, 0);
    const goldCapGfx = goldCap.addComponent(Graphics);
    drawTopCapsule(goldCapGfx, 106, 30, defaultCapStroke);
    goldCapGfx.fillColor = new Color(245, 186, 44, 255);
    goldCapGfx.circle(-33, 0, 8);
    goldCapGfx.fill();
    goldCapGfx.lineWidth = 1.5;
    goldCapGfx.strokeColor = hexToColor('#FFF3B0');
    goldCapGfx.circle(-33, 0, 5.5);
    goldCapGfx.stroke();
    bar.addChild(goldCap);

    this.topGoldLabel = this.createLabel(goldCap, 'TopGold', 12, 0, 68, 28, 18, true);
    this.topGoldLabel.horizontalAlign = Label.HorizontalAlign.CENTER;
    this.topGoldLabel.color = hexToColor('#FFE066');

    // 3) Wave capsule (w=124, center x=-42)
    const waveCap = createUINode('TopWaveCapsule', 124, 30);
    waveCap.setPosition(-42, rowY, 0);
    const waveCapGfx = waveCap.addComponent(Graphics);
    drawTopCapsule(waveCapGfx, 124, 30, defaultCapStroke);
    waveCapGfx.fillColor = new Color(224, 92, 74, 255);
    waveCapGfx.circle(-42, 1.8, 6.5);
    waveCapGfx.fill();
    waveCapGfx.fillRect(-46.2, -6.5, 8.4, 4.5);
    waveCapGfx.fillColor = new Color(22, 16, 14, 240);
    waveCapGfx.circle(-44.3, 1.8, 1.6);
    waveCapGfx.circle(-39.7, 1.8, 1.6);
    waveCapGfx.fill();
    bar.addChild(waveCap);

    this.topWaveLabel = this.createLabel(waveCap, 'TopWave', 12, 0, 86, 28, 16, true);
    this.topWaveLabel.horizontalAlign = Label.HorizontalAlign.CENTER;
    this.topWaveLabel.color = hexToColor('#F4ECDC');

    // Row 2 (y = -20): Highlighted next-wave pill
    const pill = createUINode('NextWavePill', 222, 28);
    pill.setPosition(-220, -20, 0);
    const pg = pill.addComponent(Graphics);
    pg.fillColor = new Color(36, 30, 22, 215);
    pg.roundRect(-111, -14, 222, 28, 14);
    pg.fill();
    pg.lineWidth = 1.4;
    pg.strokeColor = new Color(235, 184, 86, 170);
    pg.roundRect(-111, -14, 222, 28, 14);
    pg.stroke();
    bar.addChild(pill);

    this.elementBadgeLabel = this.createLabel(pill, 'ElBadge', 0, 0, 208, 26, 14, true);
    this.elementBadgeLabel.string = '';

    // Compact 5 right-side control buttons: 战况 | 暂停 | 倍速 | 设置 | 选关
    this.statsBtn = this.createActionButton(
      bar,
      'StatsBtn',
      58,
      0,
      56,
      54,
      '战况',
      new Color(34, 84, 96, 255),
      () => {
        if (this.latestState?.run) {
          this.showBattleStats(this.latestState);
        }
      },
    );
    this.statsBtn.label.fontSize = 14;
    this.statsBtn.label.node.setPosition(0, -11, 0);
    const barGlyph = createUINode('ChartGlyph', 30, 18);
    barGlyph.setPosition(0, 12, 0);
    const cg = barGlyph.addComponent(Graphics);
    cg.fillColor = hexToColor('#9BE8FF');
    cg.roundRect(-10, -7, 4.5, 9, 1.5);
    cg.fill();
    cg.fillColor = hexToColor('#FFE07A');
    cg.roundRect(-2.2, -7, 4.5, 14, 1.5);
    cg.fill();
    cg.fillColor = hexToColor('#7CE8A4');
    cg.roundRect(5.5, -7, 4.5, 11, 1.5);
    cg.fill();
    this.statsBtn.node.addChild(barGlyph);

    this.pauseBtn = this.createActionButton(
      bar,
      'PauseBtn',
      120,
      0,
      54,
      54,
      '⏸',
      new Color(48, 58, 80, 255),
      () => this.togglePause(),
    );
    this.pauseBtn.label.fontSize = 18;

    this.speedBtn = this.createActionButton(
      bar,
      'SpeedBtn',
      180,
      0,
      54,
      54,
      '1x',
      new Color(42, 74, 120, 255),
      () => this.cb.onToggleSpeed(),
    );
    this.speedBtn.label.fontSize = 17;
    this.createActionButton(
      bar,
      'SettingsBtn',
      242,
      0,
      58,
      54,
      '设置',
      new Color(52, 62, 82, 255),
      () => this.showSettingsModal(),
    ).label.fontSize = 15;
    this.createActionButton(
      bar,
      'MenuBtn',
      306,
      0,
      58,
      54,
      '选关',
      new Color(66, 52, 92, 255),
      () => this.cb.onOpenMenu(),
    ).label.fontSize = 15;
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public setPaused(next: boolean): void {
    if (this.paused === next) return;
    this.paused = next;
    this.syncPauseVisual();
  }

  public togglePause(): void {
    if (this.isModalOpen()) return;
    this.setPaused(!this.paused);
  }

  private syncPauseVisual(): void {
    this.pauseOverlay.active = this.paused && !this.isModalOpen();
    this.pauseBtn.label.string = this.paused ? '▶' : '⏸';
    this.drawRoundedPanel(
      this.pauseBtn.bg,
      54,
      54,
      this.paused ? new Color(172, 114, 24, 255) : new Color(48, 58, 80, 255),
      this.paused ? hexToColor('#FFE066') : new Color(180, 210, 255, 160),
    );
  }

  public showComboBanner(text: string): void {
    this.comboLabel.string = `🔥 ${text}`;
    this.comboTimer = 1.6;
    this.comboRoot.active = !this.isModalOpen();
    this.comboRoot.setPosition(0, 452 - this.topSafeOffset, 0);
  }

  private static readonly LANE_PREFIX: Record<LaneId, string> = {
    left: '左 ',
    right: '右 ',
    center: '中 ',
    west: '西 ',
    east: '东 ',
    north: '暗 ',
  };

  private static readonly LANE_NAME: Record<LaneId, string> = {
    left: '左路',
    right: '右路',
    center: '中路',
    west: '西侧路',
    east: '东侧路',
    north: '暗道',
  };

  private triggerEarlyWave(state: GameState, toastX: number, toastY: number): void {
    if (state.run?.mode !== 'ready') return;
    this.closeLanePreview();
    const bonus = state.startEarly();
    this.showHudToast(
      bonus > 0 ? `提前开波  +${bonus} 金币` : '立即开波！',
      toastX,
      toastY,
      '#FFE47A',
    );
  }

  private showHudToast(text: string, x: number, y: number, hexColor = '#FFE47A'): void {
    const w = Math.max(156, text.length * 15 + 34);
    const h = 34;
    const node = createUINode('HudToast', w, h);
    const clampedX = Math.max(-340 + w * 0.5, Math.min(340 - w * 0.5, x));
    node.setPosition(clampedX, y, 0);
    const bg = node.addComponent(Graphics);
    const c = hexToColor(hexColor);
    bg.fillColor = new Color(18, 16, 12, 224);
    bg.roundRect(-w * 0.5, -h * 0.5, w, h, h * 0.5);
    bg.fill();
    bg.lineWidth = 2;
    bg.strokeColor = new Color(c.r, c.g, c.b, 240);
    bg.roundRect(-w * 0.5, -h * 0.5, w, h, h * 0.5);
    bg.stroke();

    const label = this.createLabel(node, 'Txt', 0, 0, w - 16, h - 4, 16, true);
    label.string = text;
    label.color = new Color(c.r, c.g, c.b, 255);
    label.enableOutline = true;
    label.outlineColor = new Color(16, 10, 4, 255);
    label.outlineWidth = 2;

    this.toastRoot.addChild(node);
    this.activeToasts.push({
      node,
      bg,
      label,
      w,
      h,
      r: c.r,
      g: c.g,
      b: c.b,
      age: 0,
      duration: 1.35,
    });
  }

  public closeLanePreview(): void {
    this.lanePreviewRoot.destroyAllChildren();
    this.previewLane = null;
  }

  private onLaneBannerTap(lane: LaneId, banner: ButtonParts): void {
    const state = this.latestState;
    if (!state) return;
    if (this.previewLane === lane) {
      // Second tap on same lane banner -> immediately launch wave (Kingdom Rush 2-tap flow!)
      if (state.run?.mode === 'ready') {
        const pos = banner.node.position;
        this.triggerEarlyWave(state, pos.x, pos.y - 26);
      } else {
        this.closeLanePreview();
      }
      return;
    }
    this.openLanePreview(state, lane, banner);
  }

  private openLanePreview(state: GameState, lane: LaneId, banner: ButtonParts): void {
    this.closeLanePreview();
    const groups = state.waveWarnings.filter((w) => w.lane === lane);
    if (!groups.length) return;
    this.previewLane = lane;

    const names = {
      'goblin-grunt': '杂兵',
      'swift-spider': '蜘蛛',
      'shield-goblin': '盾兵',
      'goblin-shaman': '萨满',
      'goblin-giant': '巨人',
    };
    const detail = groups
      .map((w) => `${state.run ? w.enemyName : names[w.enemyId]} ×${w.count}`)
      .join('  ·  ');
    const forecast = state.run?.forecast ? `\n${state.run.forecast}` : '';
    const isReady = state.run?.mode === 'ready';
    const estBonus = isReady ? state.previewEarlyBonus() : 0;
    const footer = isReady
      ? `再点一次提示条 · 立刻开波${estBonus > 0 ? ` (+${estBonus}金)` : ''}`
      : '敌军即将进入战场（点击关闭）';

    const w = 292;
    const h = forecast ? 122 : 102;
    const bx = Math.max(-198, Math.min(198, banner.node.position.x));
    const by = banner.node.position.y - 24 - h * 0.5;

    const card = createUINode('LanePreviewCard', w, h);
    card.setPosition(bx, by, 0);
    const g = card.addComponent(Graphics);
    g.fillColor = new Color(10, 12, 18, 150);
    g.roundRect(-w * 0.5, -h * 0.5 - 4, w, h, 14);
    g.fill();
    g.fillColor = new Color(24, 28, 42, 238);
    g.roundRect(-w * 0.5, -h * 0.5, w, h, 14);
    g.fill();
    g.lineWidth = 2.2;
    g.strokeColor = isReady ? hexToColor('#FFD866') : hexToColor('#E57373');
    g.roundRect(-w * 0.5, -h * 0.5, w, h, 14);
    g.stroke();
    // Little pointer triangle toward banner
    const tipX = Math.max(-w * 0.5 + 24, Math.min(w * 0.5 - 24, banner.node.position.x - bx));
    g.fillColor = new Color(24, 28, 42, 238);
    g.moveTo(tipX - 8, h * 0.5);
    g.lineTo(tipX, h * 0.5 + 9);
    g.lineTo(tipX + 8, h * 0.5);
    g.close();
    g.fill();
    this.lanePreviewRoot.addChild(card);

    const hdr = this.createLabel(card, 'Hdr', 0, h * 0.5 - 20, w - 24, 24, 16, true);
    hdr.string = `${HudController.LANE_NAME[lane]} · 下波来袭 (${Math.ceil(groups[0].secondsLeft)}秒)`;
    hdr.color = hexToColor('#FFE285');

    const body = this.createLabel(card, 'Body', 0, 2, w - 24, forecast ? 44 : 26, 15, false);
    body.string = detail + forecast;
    body.color = hexToColor('#F6EFE2');

    const foot = this.createLabel(card, 'Foot', 0, -h * 0.5 + 19, w - 20, 24, 14, true);
    foot.string = footer;
    foot.color = isReady ? hexToColor('#7CEB9E') : hexToColor('#B8C2D4');

    card.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
      if (isReady && this.latestState?.run?.mode === 'ready') {
        this.triggerEarlyWave(this.latestState, bx, by + h * 0.5);
      } else {
        this.closeLanePreview();
      }
    });
  }

  private buildTechRail(parent: Node): void {
    this.techRailRoot.destroyAllChildren();
    this.techRailSlots = [];
    const names = ['陨石', '闪电', '援军'];
    const icons = ['icons3-0', 'icons3-11', 'icons3-22'];
    const xs = [-62, 0, 62];

    for (let i = 0; i < 3; i++) {
      const node = createUINode('TechSlot' + i, 58, 86);
      node.setPosition(xs[i], 0, 0);
      const bg = node.addComponent(Graphics);

      const iconNode = createUINode('Icon', 32, 32);
      iconNode.setPosition(0, 10, 0);
      const icon = iconNode.addComponent(Sprite);
      icon.sizeMode = Sprite.SizeMode.CUSTOM;
      const sf = this.assets.art.get(icons[i]);
      if (sf) icon.spriteFrame = sf;
      node.addChild(iconNode);

      const cdLabel = this.createLabel(node, 'Cd', 0, 10, 48, 24, 15, true);
      cdLabel.string = '';
      cdLabel.color = hexToColor('#FFF8DF');
      cdLabel.enableOutline = true;
      cdLabel.outlineColor = new Color(10, 10, 14, 255);
      cdLabel.outlineWidth = 3;

      const label = this.createLabel(node, 'Name', 0, -28, 56, 20, 12, true);
      label.string = names[i];
      label.color = hexToColor('#F4E8CC');
      label.enableOutline = true;
      label.outlineColor = new Color(16, 12, 8, 255);
      label.outlineWidth = 2;

      const lockNode = createUINode('Lock', 18, 18);
      lockNode.setPosition(17, 26, 0);
      const lockGfx = lockNode.addComponent(Graphics);
      node.addChild(lockNode);

      node.on(Node.EventType.TOUCH_START, (ev: { propagationStopped?: boolean }) => {
        ev.propagationStopped = true;
        node.setScale(0.92, 0.92, 1);
      });
      node.on(Node.EventType.TOUCH_CANCEL, (ev: { propagationStopped?: boolean }) => {
        ev.propagationStopped = true;
        node.setScale(1, 1, 1);
      });
      node.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
        ev.propagationStopped = true;
        node.setScale(1, 1, 1);
        const s = this.latestState;
        if (!s?.run) return;
        const unlockedTech = !!s.progress.tech[i];
        if (!unlockedTech) {
          this.showHudToast(`【${names[i]}】需在科技研究院解锁`, 80, -455, '#CBD5E1');
          return;
        }
        const cd = Math.ceil(s.run.techCd[i]);
        if (cd > 0) {
          this.showHudToast(`【${names[i]}】冷却中 (${cd}秒)`, 80, -455, '#FBBF24');
          return;
        }
        if (s.run.mode !== 'fight') {
          this.showHudToast('开波后即可在战场释放技能', 80, -455, '#93C5FD');
          return;
        }
        DouyinPlatform.vibrateShort('light');
        this.cb.aim({ type: 'tech', index: i });
      });

      this.techRailRoot.addChild(node);
      this.techRailSlots.push({ node, bg, icon, label, cdLabel, lockGfx });
    }
    parent.addChild(this.techRailRoot);
  }

  private syncTechRail(state: GameState | null, inputMode: InputMode): void {
    const visible = !!state?.run && !this.isModalOpen();
    this.techRailRoot.active = visible;
    if (!visible || !state?.run) return;

    const a = state.run;
    const names = ['陨石', '闪电', '援军'];
    const rims = ['#FF9D54', '#6CE0FF', '#74E89B'];
    const aimIdx = inputMode.type === 'tech' ? inputMode.index : -1;
    const sig = [
      a.mode,
      aimIdx,
      ...names.map((_, i) => `${state.progress.tech[i] ? 1 : 0}:${Math.ceil(a.techCd[i])}`),
    ].join('|');
    if (sig === this.techRailSig) return;
    this.techRailSig = sig;

    for (let i = 0; i < 3; i++) {
      const slot = this.techRailSlots[i];
      const unlockedTech = !!state.progress.tech[i];
      const cd = Math.ceil(a.techCd[i]);
      const ready = unlockedTech && cd <= 0 && a.mode === 'fight';
      const aiming = aimIdx === i;

      const g = slot.bg;
      g.clear();
      // Fill circle (compact 24px radius inside bottom deck)
      g.fillColor = aiming
        ? new Color(46, 114, 156, 240)
        : ready
          ? new Color(34, 42, 62, 232)
          : new Color(24, 28, 38, unlockedTech ? 205 : 155);
      g.circle(0, 10, 24);
      g.fill();
      // Border ring
      g.lineWidth = aiming ? 3 : ready ? 2.4 : 1.4;
      g.strokeColor = aiming
        ? hexToColor('#FFF3A8')
        : ready
          ? hexToColor(rims[i])
          : new Color(130, 138, 152, unlockedTech ? 150 : 100);
      g.circle(0, 10, 24);
      g.stroke();

      slot.icon.color = ready || aiming
        ? new Color(255, 255, 255, 255)
        : unlockedTech
          ? new Color(150, 158, 172, 210)
          : new Color(110, 116, 128, 145);

      slot.cdLabel.string = unlockedTech && cd > 0 ? `${cd}s` : '';
      slot.label.string = aiming ? '点击释放' : names[i];
      slot.label.color = aiming
        ? hexToColor('#FFF29C')
        : ready
          ? hexToColor('#FFF5DC')
          : new Color(160, 168, 182, 200);

      // Tiny padlock badge when locked
      const lg = slot.lockGfx;
      lg.clear();
      if (!unlockedTech) {
        lg.fillColor = new Color(24, 28, 36, 225);
        lg.circle(0, 0, 8);
        lg.fill();
        lg.lineWidth = 1.4;
        lg.strokeColor = new Color(175, 182, 196, 200);
        lg.arc(0, 1.5, 3, 0, Math.PI, false);
        lg.stroke();
        lg.fillColor = new Color(195, 202, 214, 220);
        lg.roundRect(-3.6, -4.5, 7.2, 5.6, 1.2);
        lg.fill();
      }
    }
  }

  private updateLaneWarning(state: GameState, lane: LaneId, banner: ButtonParts): void {
    const groups = state.waveWarnings.filter(w => w.lane === lane);
    banner.node.active = groups.length > 0;
    if (!groups.length) {
      if (this.previewLane === lane) this.closeLanePreview();
      return;
    }
    const names = {
      'goblin-grunt': '杂兵', 'swift-spider': '蜘蛛', 'shield-goblin': '盾兵',
      'goblin-shaman': '萨满', 'goblin-giant': '巨人',
    };
    const units = groups.map(w => (state.run?w.enemyName:names[w.enemyId]) + '×' + w.count).join(' ');
    banner.label.fontSize=15;
    banner.label.string = HudController.LANE_PREFIX[lane] +
      Math.ceil(groups[0].secondsLeft) + '秒 · ' + units;
  }

  private buildLaneWarnings(): void {
    const warnY = 516 - this.topSafeOffset;
    const warnY2 = warnY - 38;
    this.leftWarnBanner = this.createActionButton(
      this.root,
      'LeftWarn',
      -230,
      warnY,
      220,
      34,
      '',
      new Color(175, 38, 38, 230),
      () => this.onLaneBannerTap('left', this.leftWarnBanner),
    );
    this.leftWarnBanner.node.active = false;

    this.rightWarnBanner = this.createActionButton(
      this.root,
      'RightWarn',
      230,
      warnY,
      220,
      34,
      '',
      new Color(175, 38, 38, 230),
      () => this.onLaneBannerTap('right', this.rightWarnBanner),
    );
    this.rightWarnBanner.node.active = false;
    this.centerWarn = this.createActionButton(
      this.root,
      'CenterWarn',
      0,
      warnY,
      220,
      34,
      '',
      new Color(150, 51, 43, 228),
      () => this.onLaneBannerTap('center', this.centerWarn),
    );
    this.centerWarn.node.active=false;

    this.westWarnBanner = this.createActionButton(this.root, 'WestWarn', -230, warnY2, 220, 32, '', new Color(162, 54, 34, 226), () => this.onLaneBannerTap('west', this.westWarnBanner));
    this.westWarnBanner.node.active = false;
    this.northWarnBanner = this.createActionButton(this.root, 'NorthWarn', 0, warnY2, 220, 32, '', new Color(142, 42, 74, 226), () => this.onLaneBannerTap('north', this.northWarnBanner));
    this.northWarnBanner.node.active = false;
    this.eastWarnBanner = this.createActionButton(this.root, 'EastWarn', 230, warnY2, 220, 32, '', new Color(162, 54, 34, 226), () => this.onLaneBannerTap('east', this.eastWarnBanner));
    this.eastWarnBanner.node.active = false;

    this.modeBanner = this.createActionButton(
      this.root,
      'ModeBanner',
      0,
      -425,
      460,
      42,
      '',
      new Color(28, 92, 130, 235),
      () => this.cb.onCancelMode(),
    );
    this.modeBanner.node.active = false;
  }

  private buildBottomDeck(): void {
    const deckH = 148;
    const deckY = -640 + deckH * 0.5 + 8;

    const deck = createUINode('BottomDeck', 708, deckH);
    deck.setPosition(0, deckY, 0);
    const g = deck.addComponent(Graphics);
    this.drawRoundedPanel(g, 708, deckH, new Color(15, 20, 32, 235), new Color(75, 110, 165, 210));
    this.root.addChild(deck);

    // Left (x = -236, w = 216, h = 118): Compact Commander Card
    const cmdCard = createUINode('CmdInfoCard', 216, 118);
    cmdCard.setPosition(-236, 0, 0);
    const cg = cmdCard.addComponent(Graphics);
    this.drawRoundedPanel(cg, 216, 118, new Color(24, 34, 54, 245), new Color(85, 130, 195, 180));
    cmdCard.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
      if (this.latestState) {
        this.showCommanderStatsModal(this.latestState);
      }
    });
    deck.addChild(cmdCard);

    const avatarFrame = createUINode('CmdAvatarFrame', 64, 76);
    avatarFrame.setPosition(-68, 4, 0);
    const afg = avatarFrame.addComponent(Graphics);
    afg.fillColor = new Color(14, 18, 28, 238);
    afg.roundRect(-32, -38, 64, 76, 10);
    afg.fill();
    afg.lineWidth = 1.4;
    afg.strokeColor = new Color(148, 176, 218, 165);
    afg.roundRect(-32, -38, 64, 76, 10);
    afg.stroke();
    cmdCard.addChild(avatarFrame);

    const avatarNode = createUINode('CmdAvatar', 54, 62);
    avatarNode.setPosition(-68, 8, 0);
    this.cmdAvatarSprite = avatarNode.addComponent(Sprite);
    this.cmdAvatarSprite.sizeMode = Sprite.SizeMode.CUSTOM;
    cmdCard.addChild(avatarNode);

    const barNode = createUINode('CmdBars', 216, 118);
    barNode.setPosition(0, 0, 0);
    this.cmdBarGfx = barNode.addComponent(Graphics);
    cmdCard.addChild(barNode);

    const lvBadge = createUINode('CmdLvBadge', 34, 15);
    lvBadge.setPosition(-49, -20, 0);
    const lbg = lvBadge.addComponent(Graphics);
    lbg.fillColor = new Color(18, 16, 14, 240);
    lbg.roundRect(-17, -7.5, 34, 15, 5);
    lbg.fill();
    lbg.lineWidth = 1.1;
    lbg.strokeColor = new Color(238, 194, 86, 225);
    lbg.roundRect(-17, -7.5, 34, 15, 5);
    lbg.stroke();
    cmdCard.addChild(lvBadge);

    this.cmdLvLabel = this.createLabel(lvBadge, 'CmdLv', 0, 0, 32, 14, 10, true);
    this.cmdLvLabel.color = hexToColor('#FFE680');
    this.cmdLvLabel.string = 'Lv.1';

    this.cmdTitleLabel = this.createLabel(cmdCard, 'CmdTitle', 34, 34, 124, 22, 14, true);
    this.cmdTitleLabel.string = '大统领';

    this.cmdHpLabel = this.createLabel(cmdCard, 'CmdHp', 34, 13, 120, 16, 11, true);
    this.cmdHpLabel.color = Color.WHITE;
    this.cmdHpLabel.enableOutline = true;
    this.cmdHpLabel.outlineWidth = 1.4;
    this.cmdHpLabel.outlineColor = new Color(10, 18, 14, 235);
    this.cmdHpLabel.string = '-- / --';

    this.cmdMpLabel = this.createLabel(cmdCard, 'CmdMp', 34, -7, 120, 16, 11, true);
    this.cmdMpLabel.color = Color.WHITE;
    this.cmdMpLabel.enableOutline = true;
    this.cmdMpLabel.outlineWidth = 1.4;
    this.cmdMpLabel.outlineColor = new Color(10, 16, 26, 235);
    this.cmdMpLabel.string = '-- / --';

    this.cmdStatsHintLabel = this.createLabel(cmdCard, 'CmdHint', 34, -33, 124, 18, 11, false);
    this.cmdStatsHintLabel.string = '属性 · 点地移动';
    this.cmdStatsHintLabel.color = new Color(176, 204, 232, 220);

    // Center-Left (x = -54, w = 132, h = 118): Commander Active Skill
    this.skillBtn = this.createActionButton(
      deck,
      'CmdSkillBtn',
      -54,
      0,
      132,
      118,
      '统领技',
      new Color(38, 86, 135, 255),
      () => this.cb.onToggleSkillAim(),
      '就绪',
    );

    // Center-Right (x = 122, w = 198): 3 Round Tech Medallions moved off the road!
    this.techRailRoot = createUINode('TechRailRoot', 198, 118);
    this.techRailRoot.setPosition(122, 0, 0);
    this.buildTechRail(deck);

    // Right (x = 286, w = 116, h = 118): Compact Superweapon (collapses when unbuilt)
    this.superweaponBtn = this.createActionButton(
      deck,
      'SuperBtn',
      286,
      0,
      116,
      118,
      '超武',
      new Color(120, 42, 48, 255),
      () => this.cb.onCastSuperweapon(),
      '未建造',
    );
  }

  private deckArt='';
  private refreshDeckArt(hero:string,weapon:string){
    const key=hero+'/'+weapon;
    if(this.deckArt===key)return;
    this.deckArt=key;
    const skill=hero==='claude'?0:hero==='deepseek'?22:11;
    const special=Object.keys(ConfigStore.superweapons).indexOf(weapon);
    for(const [btn,icon] of [[this.skillBtn,'icons3-'+skill],[this.superweaponBtn,'icons2-'+(24+Math.max(0,special)%12)]] as const){
      btn.node.getChildByName('Gilt')?.destroy();
      this.framed(btn.node,icon,0,22,42);
      btn.label.node.setPosition(0,-15,0);
      btn.label.fontSize=14;
      btn.subLabel!.node.setPosition(0,-38,0);
      btn.subLabel!.fontSize=12;
    }
  }

  public sync(state: GameState | null, inputMode: InputMode): void {
    this.latestState = state;
    if(this.isModalOpen())return;
    if(state?.run){
      const a=state.run;
      if(a.mode==='supply'){this.clearDraftBubble();this.closeLanePreview();this.tactical(state);return;}
      if(a.mode==='draft'){
        this.syncDraftBubble(state);
        this.action.node.active=true;
        this.action.label.string='✦ 战场赐福';
        this.drawRoundedPanel(this.action.bg,122,34,new Color(148,96,24,255),new Color(255,220,118,255));
      }else{
        if(this.draftBubbleMode!=='none'||this.draftPeek){
          this.draftPeek=false;
          this.clearDraftBubble();
        }
        if(a.mode==='ready'){
          this.action.node.active=true;
          this.action.label.string='▶ 开波 '+Math.max(1,Math.ceil(state.readyAt-state.elapsedTime))+'秒';
          this.drawRoundedPanel(this.action.bg,122,34,new Color(32,124,84,255),new Color(132,235,172,255));
        }else{
          this.action.node.active=false;
        }
      }
    }else{
      this.action.node.active=false;
      if(this.draftBubbleMode!=='none'){
        this.draftPeek=false;
        this.clearDraftBubble();
      }
    }
    this.syncTechRail(state, inputMode);
    if (!state) {
      this.lastHudBaseHp = -1;
      this.heartShakeTimer = 0;
      return;
    }

    const swCfg = ConfigStore.superweapons[state.activeSuperweapon];
    const elCfg = ConfigStore.elements[state.activeElement];

    if (this.lastHudBaseHp >= 0 && state.baseHp < this.lastHudBaseHp) {
      this.heartShakeTimer = 0.42;
    }
    this.lastHudBaseHp = state.baseHp;
    this.topHpLabel.string = `${state.baseHp}/${state.baseMaxHp}`;
    const goldState = this.uiFeedback.updateGoldCounter(state.gold, 1 / 30);
    this.topGoldLabel.string = `${goldState.display}`;
    this.topGoldLabel.node.setScale(goldState.scale, goldState.scale, 1);
    this.topWaveLabel.string = `${state.run?.label ?? state.currentWave}`;
    this.elementBadgeLabel.string =
      state.enemyRecovery < 1
        ? `久战疲劳 · 恢复${Math.ceil(state.enemyRecovery * 100)}%`
        : state.run?.forecast || `${state.level.name} · ${elCfg.name}`;
    this.elementBadgeLabel.color = new Color(255, 224, 146, 255);

    const fast = state.settings.speedMultiplier > 1;
    this.speedBtn.label.string = `${state.settings.speedMultiplier}x`;
    this.speedBtn.label.color = fast ? hexToColor('#FFF8DF') : Color.WHITE;
    this.drawRoundedPanel(
      this.speedBtn.bg,
      54,
      54,
      fast ? new Color(176, 118, 22, 255) : new Color(42, 74, 120, 255),
      fast ? hexToColor('#FFE066') : new Color(180, 210, 255, 160),
    );

    this.updateLaneWarning(state, 'left', this.leftWarnBanner);
    this.updateLaneWarning(state, 'right', this.rightWarnBanner);
    this.updateLaneWarning(state,'center',this.centerWarn);
    this.updateLaneWarning(state, 'west', this.westWarnBanner);
    this.updateLaneWarning(state, 'east', this.eastWarnBanner);
    this.updateLaneWarning(state, 'north', this.northWarnBanner);

    if(inputMode.type==='rally'||inputMode.type==='tech'){
      this.modeBanner.node.active=true;
      this.modeBanner.label.string=inputMode.type==='rally'?'绿圈内插旗 · 点兵营召回 · 点此取消':'点战场释放科技 · 点此取消';
    } else if (inputMode.type === 'aim_commander_skill') {
      this.modeBanner.node.active = true;
      this.modeBanner.label.string = `点击战场指定位置释放【${ConfigStore.getHero(state.commander.heroId).commanderSkillName}】（点此取消）`;
    } else {
      this.modeBanner.node.active = false;
    }

    const cmd = state.commander;
    const cmdCfg = ConfigStore.getHero(cmd.heroId);
    this.refreshDeckArt(cmd.heroId,state.activeSuperweapon);
    const cmdSf = this.assets.heroSprites.get(cmdCfg.sprites.idle);
    if (cmdSf && this.cmdAvatarSprite.spriteFrame !== cmdSf) {
      this.cmdAvatarSprite.spriteFrame = cmdSf;
    }
    const downed = cmd.respawnTimer > 0;
    this.cmdLvLabel.string = `Lv.${cmd.level}`;
    this.cmdTitleLabel.string = downed
      ? `复活 ${Math.ceil(cmd.respawnTimer)}s`
      : cmdCfg.title;
    this.cmdTitleLabel.color = downed
      ? new Color(255, 130, 130, 255)
      : hexToColor(cmdCfg.colorHex);

    const hpRatio = Math.max(0, Math.min(1, cmd.hp / Math.max(1, cmd.maxHp)));
    const mpRatio = Math.max(0, Math.min(1, cmd.mp / Math.max(1, cmd.maxMp)));
    const xpRatio =
      cmd.xpToNext > 0
        ? Math.max(0, Math.min(1, cmd.xp / Math.max(1, cmd.xpToNext)))
        : 1;
    const bg = this.cmdBarGfx;
    bg.clear();

    // 1) 3px yellow XP bar flush along the bottom edge of the avatar frame
    const xpX = -97;
    const xpY = -32.5;
    const xpW = 58;
    const xpH = 3;
    bg.fillColor = new Color(12, 16, 24, 235);
    bg.roundRect(xpX, xpY, xpW, xpH, 1.5);
    bg.fill();
    if (xpRatio > 0) {
      const fillW = xpW * xpRatio;
      bg.fillColor = new Color(248, 206, 72, 255);
      bg.roundRect(xpX, xpY, fillW, xpH, Math.min(1.5, fillW * 0.5));
      bg.fill();
    }

    // 2) 13px rounded recessed progress bars (HP & MP) with white centered numbers inside
    const drawEmbeddedBar = (
      x: number,
      y: number,
      w: number,
      h: number,
      ratio: number,
      fillCol: Color,
      hiCol: Color,
    ) => {
      const r = h * 0.5;
      // Recessed dark groove
      bg.fillColor = new Color(11, 15, 22, 242);
      bg.roundRect(x, y, w, h, r);
      bg.fill();
      bg.lineWidth = 1;
      bg.strokeColor = new Color(58, 76, 104, 155);
      bg.roundRect(x, y, w, h, r);
      bg.stroke();
      if (ratio > 0.005) {
        const fw = Math.max(3, w * ratio);
        const fr = Math.min(r, fw * 0.5);
        bg.fillColor = fillCol;
        bg.roundRect(x, y, fw, h, fr);
        bg.fill();
        if (fw > 8) {
          bg.fillColor = hiCol;
          bg.roundRect(x + 2, y + h - 3.5, fw - 4, 2, 1);
          bg.fill();
        }
      }
    };

    const barX = -27;
    const barW = 122;
    const barH = 13;
    // HP bar (center y = +13)
    drawEmbeddedBar(
      barX,
      13 - barH * 0.5,
      barW,
      barH,
      hpRatio,
      new Color(56, 192, 112, 255),
      new Color(140, 238, 178, 95),
    );
    // MP bar (center y = -7)
    drawEmbeddedBar(
      barX,
      -7 - barH * 0.5,
      barW,
      barH,
      mpRatio,
      new Color(48, 138, 228, 255),
      new Color(145, 206, 255, 95),
    );

    this.cmdHpLabel.string = `${Math.ceil(cmd.hp)} / ${Math.round(cmd.maxHp)}`;
    this.cmdMpLabel.string = `${Math.floor(cmd.mp)} / ${Math.round(cmd.maxMp)}`;

    const cd = cmd.skillCooldownTimer;
    const mpCost = cmdCfg.commanderStats.skillMpCost;
    const enoughMp = cmd.mp >= mpCost;
    const canCast = !downed && cd <= 0 && enoughMp;
    const aiming = inputMode.type === 'aim_commander_skill';
    this.skillBtn.label.string = `${cmdCfg.commanderSkillName}`;
    this.skillBtn.subLabel!.string = downed
      ? `复活 ${Math.ceil(cmd.respawnTimer)}s`
      : cd > 0
        ? `冷却 ${cd.toFixed(1)}s`
        : !enoughMp
          ? `需 ${mpCost} 蓝`
          : aiming
            ? '点击瞄准'
            : `${mpCost}蓝 · 可用`;
    this.drawRoundedPanel(
      this.skillBtn.bg,
      132,
      118,
      aiming
        ? new Color(54, 132, 185, 255)
        : !canCast
          ? new Color(34, 42, 56, 230)
          : new Color(36, 90, 148, 255),
      hexToColor(cmdCfg.colorHex, canCast ? 240 : 100),
    );

    const hasSw = state.hasSuperweaponFacility();
    const swCd = state.superweaponCooldown;
    this.superweaponBtn.label.string = hasSw ? swCfg.name : '超级武器';
    this.superweaponBtn.subLabel!.string = !hasSw
      ? '需先建造'
      : swCd > 0
        ? `${swCd.toFixed(1)}s`
        : '点击释放';
    this.superweaponBtn.node.setScale(hasSw ? 1 : 0.88, hasSw ? 1 : 0.88, 1);
    this.drawRoundedPanel(
      this.superweaponBtn.bg,
      116,
      118,
      hasSw && swCd <= 0
        ? new Color(175, 48, 52, 255)
        : new Color(40, 32, 38, hasSw ? 225 : 165),
      hexToColor(swCfg.colorHex, hasSw && swCd <= 0 ? 255 : 85),
    );

    if (state.phase !== 'playing' && this.activeModalKind !== 'result') {
      this.showResultModal(state);
      return;
    }

    // Keep open radial ring affordability & tower state synced live without pausing combat
    if (this.radialState) {
      const rs = this.radialState;
      const hasTower = !!state.getTowerAtSlot(rs.slotId);
      if ((rs.kind === 'tower' && !hasTower) || (rs.kind !== 'tower' && hasTower)) {
        this.closeRadial();
      } else if (state.gold !== rs.lastGold) {
        if (rs.kind === 'tower') this.showTowerActionModal(state, rs.slotId, rs.anchor);
        else if (rs.kind === 'build') this.showSlotBuildModal(state, rs.slotId, rs.anchor);
        else if (rs.kind === 'barracks') this.showBarracksPickerModal(state, rs.slotId, rs.anchor);
        else if (rs.kind === 'matrix') this.showMatrixElementRadial(state, rs.slotId, rs.anchor);
      }
    }
  }

  public isRadialOpen(): boolean {
    return this.radialState !== null;
  }

  public closeRadial(): void {
    this.radialRoot.destroyAllChildren();
    this.radialState = null;
  }

  public clearDraftBubble(): void {
    this.draftBubbleRoot.destroyAllChildren();
    this.draftBubbleMode = 'none';
    this.draftBubbleGfx = null;
  }

  private syncDraftBubble(state: GameState): void {
    const desired: 'bubble' | 'peek' = this.draftPeek ? 'peek' : 'bubble';
    if (this.draftBubbleMode === desired) return;
    this.clearDraftBubble();
    this.draftBubbleMode = desired;
    this.draftBubbleRoot.active = !this.isModalOpen();

    if (desired === 'bubble') {
      const bx = 274;
      const by = 248;

      const pulseNode = createUINode('DraftBubblePulse', 160, 160);
      pulseNode.setPosition(bx, by, 0);
      this.draftBubbleGfx = pulseNode.addComponent(Graphics);
      this.draftBubbleRoot.addChild(pulseNode);

      const btn = createUINode('DraftBubbleBtn', 108, 122);
      btn.setPosition(bx, by, 0);
      const g = btn.addComponent(Graphics);
      // Soft drop shadow
      g.fillColor = new Color(10, 8, 6, 150);
      g.circle(0, 4, 41);
      g.fill();
      // Ornate gold medallion
      g.fillColor = hexToColor('#4B2B10');
      g.circle(0, 8, 40);
      g.fill();
      g.fillColor = new Color(156, 98, 22, 245);
      g.circle(0, 8, 35);
      g.fill();
      g.lineWidth = 3.2;
      g.strokeColor = hexToColor('#FFE066');
      g.circle(0, 8, 38);
      g.stroke();
      g.lineWidth = 1.4;
      g.strokeColor = new Color(255, 248, 200, 180);
      g.circle(0, 8, 33);
      g.stroke();

      // Label pill below icon
      g.fillColor = new Color(22, 18, 14, 232);
      g.roundRect(-49, -54, 98, 27, 13);
      g.fill();
      g.lineWidth = 2;
      g.strokeColor = hexToColor('#FFD75E');
      g.roundRect(-49, -54, 98, 27, 13);
      g.stroke();
      this.draftBubbleRoot.addChild(btn);

      // Center icon sprite
      const iconKey = state.run ? ['icons0-12', 'icons2-28', 'icons2-29'][state.run.grade] ?? 'icons2-28' : 'icons2-28';
      const iconSf = this.assets.art.get(iconKey) ?? this.assets.art.get('icons2-28');
      if (iconSf) {
        const iconNode = createUINode('Icon', 48, 48);
        iconNode.setPosition(0, 8, 0);
        const sp = iconNode.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.spriteFrame = iconSf;
        btn.addChild(iconNode);
      }

      // Red notification dot at top-right
      const dot = createUINode('RedDot', 26, 26);
      dot.setPosition(28, 34, 0);
      const dg = dot.addComponent(Graphics);
      dg.fillColor = new Color(230, 48, 48, 255);
      dg.circle(0, 0, 12);
      dg.fill();
      dg.lineWidth = 2;
      dg.strokeColor = hexToColor('#FFF8DF');
      dg.circle(0, 0, 12);
      dg.stroke();
      btn.addChild(dot);
      const dotLbl = this.createLabel(dot, 'Bang', 0, 0, 20, 20, 15, true);
      dotLbl.string = '!';
      dotLbl.color = hexToColor('#FFFDF0');

      const txt = this.createLabel(btn, 'Label', 0, -40, 92, 24, 15, true);
      txt.string = '战场赐福';
      txt.color = hexToColor('#FFE999');
      txt.enableOutline = true;
      txt.outlineColor = new Color(28, 14, 6, 255);
      txt.outlineWidth = 2;

      btn.on(Node.EventType.TOUCH_START, (ev: { propagationStopped?: boolean }) => {
        ev.propagationStopped = true;
        btn.setScale(0.93, 0.93, 1);
      });
      btn.on(Node.EventType.TOUCH_CANCEL, (ev: { propagationStopped?: boolean }) => {
        ev.propagationStopped = true;
        btn.setScale(1, 1, 1);
      });
      btn.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
        ev.propagationStopped = true;
        btn.setScale(1, 1, 1);
        DouyinPlatform.vibrateShort('light');
        if (this.latestState?.run?.mode === 'draft') {
          this.draft(this.latestState);
        }
      });
      return;
    }

    // Peek mode: sleek floating return bar right below top HUD
    const py = 488 - this.topSafeOffset;
    const pulseNode = createUINode('DraftPeekPulse', 560, 76);
    pulseNode.setPosition(0, py, 0);
    this.draftBubbleGfx = pulseNode.addComponent(Graphics);
    this.draftBubbleRoot.addChild(pulseNode);

    const bar = createUINode('DraftPeekReturn', 516, 48);
    bar.setPosition(0, py, 0);
    const bg = bar.addComponent(Graphics);
    bg.fillColor = new Color(10, 12, 18, 145);
    bg.roundRect(-258, -27, 516, 48, 24);
    bg.fill();
    bg.fillColor = new Color(28, 34, 52, 232);
    bg.roundRect(-258, -24, 516, 48, 24);
    bg.fill();
    bg.lineWidth = 2.6;
    bg.strokeColor = hexToColor('#FFE066');
    bg.roundRect(-258, -24, 516, 48, 24);
    bg.stroke();
    this.draftBubbleRoot.addChild(bar);

    const lbl = this.createLabel(bar, 'PeekTxt', 0, 0, 490, 36, 18, true);
    lbl.string = '✦ 查看战场中 · 点击返回选择战场赐福';
    lbl.color = hexToColor('#FFF1B8');
    lbl.enableOutline = true;
    lbl.outlineColor = new Color(18, 12, 8, 255);
    lbl.outlineWidth = 2;

    bar.on(Node.EventType.TOUCH_START, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
      bar.setScale(0.96, 0.96, 1);
    });
    bar.on(Node.EventType.TOUCH_CANCEL, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
      bar.setScale(1, 1, 1);
    });
    bar.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
      bar.setScale(1, 1, 1);
      DouyinPlatform.vibrateShort('light');
      this.draftPeek = false;
      if (this.latestState?.run?.mode === 'draft') {
        this.draft(this.latestState, -1, true);
      }
    });
  }

  public clearModal(): void {
    this.closeRadial();
    this.closeLanePreview();
    this.modalRoot.destroyAllChildren();
    this.activeModalKind = 'none';
    this.lobby?.resetViewState();
    this.mapPulseGfx = null;
    this.mapPulseCenter = null;
    this.mapMarkerNode = null;
    this.mapAmbientLife = null;
    this.draftGlowGfx = null;
    this.draftGlowYs = [];
    this.resultStarAnims = [];
  }

  public isModalOpen(): boolean {
    return this.activeModalKind !== 'none';
  }

  public showHomeScreen(): void {
    this.setPaused(false);
    this.draftPeek = false;
    this.clearDraftBubble();
    this.closeLanePreview();
    this.lobby.showHome();
  }

  public showWorldSelect(worldIndex?: number): void {
    this.setPaused(false);
    this.draftPeek = false;
    this.clearDraftBubble();
    this.closeLanePreview();
    this.lobby.showWorldSelect(worldIndex);
  }

  public showHeroHall(): void {
    this.setPaused(false);
    this.draftPeek = false;
    this.clearDraftBubble();
    this.closeLanePreview();
    this.lobby.showHeroHall();
  }

  public spawnGoldCoins(sx: number, sy: number, count: number): void {
    const targetY = 640 - this.topSafeOffset - 26;
    this.uiFeedback?.spawnCoins(sx, sy, -172, targetY, count);
  }

  public showBossBanner(name: string, isBoss: boolean): void {
    this.uiFeedback?.showBossBanner(name, isBoss);
  }

  public tickLobby(dt: number): void {
    this.lobby.tick(dt);
    this.mapAmbientLife?.tick(dt);
    const modalOpen = this.isModalOpen();
    this.draftBubbleRoot.active = !modalOpen;
    this.lanePreviewRoot.active = !modalOpen;
    this.techRailRoot.active = !modalOpen && !!this.latestState?.run;
    this.pauseOverlay.active = this.paused && !modalOpen;
    const stepDt = Math.min(0.05, dt);
    this.draftBubbleAnimTime += stepDt;
    this.uiFeedback?.tick(stepDt, modalOpen);

    if (this.activeModalKind === 'result' && this.resultStarAnims.length > 0) {
      for (const anim of this.resultStarAnims) {
        if (!anim.node.isValid) continue;
        anim.elapsed += stepDt;
        if (anim.elapsed < anim.delay) {
          anim.node.setScale(0.001, 0.001, 1);
          continue;
        }
        if (!anim.vibrated) {
          anim.vibrated = true;
          DouyinPlatform.vibrateShort('light');
        }
        const u = Math.min(1, (anim.elapsed - anim.delay) / 0.26);
        let sc: number;
        if (u < 0.6) {
          sc = 0.001 + (u / 0.6) * 1.319;
        } else if (u < 0.82) {
          sc = 1.32 - ((u - 0.6) / 0.22) * 0.39;
        } else {
          sc = 0.93 + ((u - 0.82) / 0.18) * 0.07;
        }
        anim.node.setScale(sc, sc, 1);
      }
    }

    if (this.heartShakeTimer > 0 && this.topHeartNode?.isValid) {
      this.heartShakeTimer = Math.max(0, this.heartShakeTimer - stepDt);
      const p = this.heartShakeTimer / 0.42;
      if (this.heartShakeTimer <= 0) {
        this.topHeartNode.setScale(1, 1, 1);
        this.topHeartNode.setPosition(-35, 0, 0);
        const cg = this.topHpCapsuleGfx;
        cg.clear();
        cg.fillColor = new Color(14, 16, 22, 188);
        cg.roundRect(-55, -15, 110, 30, 15);
        cg.fill();
        cg.lineWidth = 1.2;
        cg.strokeColor = new Color(190, 160, 108, 120);
        cg.roundRect(-55, -15, 110, 30, 15);
        cg.stroke();
      } else {
        const sc = 1 + 0.42 * Math.sin(p * Math.PI) * (0.65 + 0.35 * p);
        const jx = Math.sin(p * Math.PI * 7) * 4.5 * p;
        this.topHeartNode.setScale(sc, sc, 1);
        this.topHeartNode.setPosition(-35 + jx, 0, 0);
        const cg = this.topHpCapsuleGfx;
        cg.clear();
        cg.fillColor = new Color(56, 16, 20, Math.round(188 + 40 * p));
        cg.roundRect(-55, -15, 110, 30, 15);
        cg.fill();
        cg.lineWidth = 1.8;
        cg.strokeColor = new Color(255, 86, 94, Math.round(155 + 100 * p));
        cg.roundRect(-55, -15, 110, 30, 15);
        cg.stroke();
      }
    }

    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - stepDt);
      if (this.comboTimer === 0 || modalOpen) {
        this.comboRoot.active = false;
      } else {
        this.comboRoot.active = true;
        const alpha = this.comboTimer < 0.45 ? this.comboTimer / 0.45 : 1;
        const g = this.comboGfx;
        g.clear();
        g.fillColor = new Color(38, 20, 10, Math.round(alpha * 222));
        g.roundRect(-162, -19, 324, 38, 19);
        g.fill();
        g.lineWidth = 2.2;
        g.strokeColor = new Color(255, 212, 82, Math.round(alpha * 235));
        g.roundRect(-162, -19, 324, 38, 19);
        g.stroke();
        this.comboLabel.color = new Color(255, 233, 130, Math.round(alpha * 255));
      }
    }

    // Animate floating HUD toasts (early-wave bonus gold, tech hints)
    for (let i = this.activeToasts.length - 1; i >= 0; i--) {
      const t = this.activeToasts[i];
      t.age += stepDt;
      if (!t.node.isValid || t.age >= t.duration) {
        if (t.node.isValid) t.node.destroy();
        this.activeToasts.splice(i, 1);
        continue;
      }
      const p = t.age / t.duration;
      t.node.setPosition(t.node.position.x, t.node.position.y + stepDt * 34, 0);
      const alpha = p < 0.65 ? 1 : Math.max(0, 1 - (p - 0.65) / 0.35);
      const aByte = Math.round(alpha * 255);
      t.label.color = new Color(t.r, t.g, t.b, aByte);
      t.bg.clear();
      t.bg.fillColor = new Color(18, 16, 12, Math.round(alpha * 224));
      t.bg.roundRect(-t.w * 0.5, -t.h * 0.5, t.w, t.h, t.h * 0.5);
      t.bg.fill();
      t.bg.lineWidth = 2;
      t.bg.strokeColor = new Color(t.r, t.g, t.b, Math.round(alpha * 240));
      t.bg.roundRect(-t.w * 0.5, -t.h * 0.5, t.w, t.h, t.h * 0.5);
      t.bg.stroke();
    }

    if (this.draftBubbleGfx && this.draftBubbleGfx.isValid && this.draftBubbleRoot.active) {
      const g = this.draftBubbleGfx;
      g.clear();
      if (this.draftBubbleMode === 'bubble') {
        const t1 = (this.draftBubbleAnimTime * 0.95) % 1;
        const t2 = (this.draftBubbleAnimTime * 0.95 + 0.5) % 1;
        g.lineWidth = 3.2;
        g.strokeColor = new Color(255, 224, 96, Math.round((1 - t1) * 205));
        g.circle(0, 8, 39 + t1 * 24);
        g.stroke();
        g.lineWidth = 2.0;
        g.strokeColor = new Color(255, 242, 165, Math.round((1 - t2) * 145));
        g.circle(0, 8, 39 + t2 * 24);
        g.stroke();
      } else if (this.draftBubbleMode === 'peek') {
        const pulse = 0.5 + 0.5 * Math.sin(this.draftBubbleAnimTime * 3.8);
        g.lineWidth = 3 + pulse * 2.4;
        g.strokeColor = new Color(255, 224, 102, Math.round(70 + pulse * 120));
        g.roundRect(-261 - pulse * 2, -27 - pulse * 2, 522 + pulse * 4, 54 + pulse * 4, 27);
        g.stroke();
      }
    }

    if (this.draftGlowGfx && this.draftGlowGfx.isValid && this.draftGlowYs.length > 0) {
      const g = this.draftGlowGfx;
      const pulse = 0.5 + 0.5 * Math.sin(this.draftBubbleAnimTime * 4.2);
      g.clear();
      for (const cy of this.draftGlowYs) {
        g.lineWidth = 5 + pulse * 3;
        g.strokeColor = new Color(255, 214, 72, Math.round(95 + pulse * 115));
        g.roundRect(-315, cy - 80, 630, 160, 18);
        g.stroke();
      }
    }

    if (
      this.mapPulseGfx &&
      this.mapPulseGfx.isValid &&
      this.mapPulseCenter
    ) {
      this.mapAnimTime += Math.min(0.05, dt);
      const t = (this.mapAnimTime * 1.15) % 1;
      const g = this.mapPulseGfx;
      g.clear();
      g.lineWidth = 3.2;
      g.strokeColor = new Color(255, 224, 110, Math.round((1 - t) * 210));
      g.circle(this.mapPulseCenter.x, this.mapPulseCenter.y, 38 + t * 28);
      g.stroke();
      const t2 = (this.mapAnimTime * 1.15 + 0.5) % 1;
      g.lineWidth = 2;
      g.strokeColor = new Color(255, 240, 165, Math.round((1 - t2) * 140));
      g.circle(this.mapPulseCenter.x, this.mapPulseCenter.y, 38 + t2 * 28);
      g.stroke();
      if (this.mapMarkerNode && this.mapMarkerNode.isValid) {
        this.mapMarkerNode.setPosition(
          this.mapPulseCenter.x + 30,
          this.mapPulseCenter.y + 30 + Math.sin(this.mapAnimTime * 4.0) * 4,
          0,
        );
      }
    }
  }


  private recoveryNotice='';
  public progress=this.loadProgress();
  private loadProgress(){
    const saved=DouyinPlatform.getStorage<ReturnType<typeof profile>|null>('forest-v2',null);
    const valid=(p:typeof saved)=>p?.stars && Array.isArray(p.tech)&&p.tech.length===3&&Array.isArray(p.milestones)&&Number.isFinite(p.scrolls)&&Number.isFinite(p.best);
    if(valid(saved)){
      if(!saved!.checkpoint)return saved!;
      try{GameState.readCheckpoint(saved!.checkpoint);return saved!;}catch{}
    }
    const backup=DouyinPlatform.getStorage<typeof saved>('forest-backup',null);
    if(valid(backup)){
      try{
        if(backup!.checkpoint)GameState.readCheckpoint(backup!.checkpoint);
        this.recoveryNotice='存档异常，已恢复备用进度';
        return valid(saved)?{...saved!,checkpoint:backup!.checkpoint}:backup!;
      }catch{}
    }
    if(valid(saved)){
      this.recoveryNotice='无尽断点损坏，已保留章节与科技进度';
      delete saved!.checkpoint;
      return saved!;
    }
    return profile();
  }
  public saveProgress(){
    DouyinPlatform.setStorage('forest-v2',this.progress);
    DouyinPlatform.setStorage('forest-backup',this.progress);
  }
  private action!:ButtonParts;
  private button(p:Node,x:number,y:number,w:number,label:string,fn:()=>void,enabled=true){
    return this.createActionButton(p,'Action',x,y,w,56,label,enabled?new Color(42,95,77,255):new Color(62,54,50,255),()=>{if(enabled)fn();});
  }
  private picture(parent:Node,key:string,x:number,y:number,w:number,h=w){
    const node=createUINode('Art-'+key,w,h);
    node.setPosition(x,y,0);
    const sp=node.addComponent(Sprite);
    sp.sizeMode=Sprite.SizeMode.CUSTOM;
    sp.spriteFrame=this.assets.art.get(key)!;
    parent.addChild(node);
    return node;
  }
  private framed(parent:Node,key:string,x:number,y:number,size:number,edge='#DDB468'){
    const plate=createUINode('Gilt',size+6,size+6);
    parent.addChild(plate);plate.setPosition(x,y,0);
    const g=plate.addComponent(Graphics);
    for(const [pad,color] of [[5,'#140F0C'],[3,edge],[1,'#39261B']] as const){
      g.fillColor=hexToColor(color);
      g.roundRect(-size/2-pad,-size/2-pad,size+2*pad,size+2*pad,5);g.fill();
    }
    this.picture(plate,key,0,0,size);
    return plate;
  }
  private inset(bar:ButtonParts,width:number,key:string,size:number,edge='#DDB468'){
    this.framed(bar.node,key,-width/2+size/2+16,0,size,edge);
    for(const label of [bar.label,bar.subLabel]){
      if(!label)continue;
      label.node.getComponent(UITransform)!.width=width-size-47;
      label.node.setPosition((size+16)/2,label.node.position.y,0);
      label.horizontalAlign=Label.HorizontalAlign.LEFT;
    }
  }
  private buildMapPill(
    parent: Node,
    x: number,
    y: number,
    w: number,
    h: number,
    text: string,
    textHex: string,
    fillColor: Color,
    borderHex: string,
    iconKey?: string,
    onClick?: () => void,
  ): Label {
    const node = createUINode('MapPill', w, h);
    node.setPosition(x, y, 0);
    const g = node.addComponent(Graphics);
    g.fillColor = new Color(16, 10, 8, 130);
    g.roundRect(-w * 0.5, -h * 0.5 - 3, w, h, h * 0.5);
    g.fill();
    g.fillColor = fillColor;
    g.roundRect(-w * 0.5, -h * 0.5, w, h, h * 0.5);
    g.fill();
    g.fillColor = new Color(255, 255, 255, 28);
    g.roundRect(-w * 0.5 + 4, 2, w - 8, h * 0.5 - 4, h * 0.35);
    g.fill();
    g.lineWidth = 2.4;
    g.strokeColor = hexToColor(borderHex);
    g.roundRect(-w * 0.5, -h * 0.5, w, h, h * 0.5);
    g.stroke();
    parent.addChild(node);

    let offsetX = 0;
    if (iconKey && this.assets.art.get(iconKey)) {
      this.framed(node, iconKey, -w * 0.5 + 26, 0, 28, borderHex);
      offsetX = 14;
    }
    const lbl = this.createLabel(node, 'Txt', offsetX, 0, w - 18, h - 8, 18, true);
    lbl.string = text;
    lbl.color = hexToColor(textHex);
    lbl.enableOutline = true;
    lbl.outlineColor = hexToColor('#23140B');
    lbl.outlineWidth = 2;

    if (onClick) {
      node.on(Node.EventType.TOUCH_START, (e: { propagationStopped?: boolean }) => {
        e.propagationStopped = true;
        node.setScale(0.94, 0.94, 1);
      });
      node.on(Node.EventType.TOUCH_CANCEL, (e: { propagationStopped?: boolean }) => {
        e.propagationStopped = true;
        node.setScale(1, 1, 1);
      });
      node.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
        e.propagationStopped = true;
        node.setScale(1, 1, 1);
        onClick();
      });
    }
    return lbl;
  }

  private buildMapMedal(
    parent: Node,
    x: number,
    y: number,
    label: string,
    opts: {
      artKey?: string;
      heroSpritePath?: string;
      rimHex?: string;
      bgHex?: string;
      badge?: string;
      badgeHex?: string;
      onClick: () => void;
    },
  ): Node {
    const rim = opts.rimHex ?? '#F0C56A';
    const bg = opts.bgHex ?? '#2B211A';
    const node = createUINode('Medal_' + label, 96, 98);
    node.setPosition(x, y, 0);
    const g = node.addComponent(Graphics);
    // Drop shadow + circular fantasy medallion
    g.fillColor = new Color(12, 8, 6, 155);
    g.circle(0, 6, 35);
    g.fill();
    g.fillColor = hexToColor('#4B2D16');
    g.circle(0, 10, 34);
    g.fill();
    g.fillColor = hexToColor(rim);
    g.circle(0, 10, 32);
    g.fill();
    g.fillColor = hexToColor(bg);
    g.circle(0, 10, 28);
    g.fill();
    // Subtle top gloss
    g.fillColor = new Color(255, 255, 255, 30);
    g.ellipse(0, 22, 18, 9);
    g.fill();

    // Ribbon nameplate underneath
    g.fillColor = new Color(34, 22, 16, 238);
    g.roundRect(-45, -36, 90, 26, 11);
    g.fill();
    g.lineWidth = 1.8;
    g.strokeColor = hexToColor(rim);
    g.roundRect(-45, -36, 90, 26, 11);
    g.stroke();
    parent.addChild(node);

    // Center icon (either art tile or hero portrait)
    const sf = opts.heroSpritePath
      ? this.assets.heroSprites.get(opts.heroSpritePath)
      : opts.artKey
        ? this.assets.art.get(opts.artKey)
        : undefined;
    if (sf) {
      const iconNode = createUINode('MIcon', opts.heroSpritePath ? 42 : 40, opts.heroSpritePath ? 46 : 40);
      iconNode.setPosition(0, 10, 0);
      const sp = iconNode.addComponent(Sprite);
      sp.sizeMode = Sprite.SizeMode.CUSTOM;
      sp.spriteFrame = sf;
      node.addChild(iconNode);
    }

    const lbl = this.createLabel(node, 'MLbl', 0, -23, 86, 22, 14, true);
    lbl.string = label;
    lbl.color = hexToColor('#FFF1C4');
    lbl.enableOutline = true;
    lbl.outlineColor = hexToColor('#22130A');
    lbl.outlineWidth = 2;

    if (opts.badge) {
      const bw = Math.max(30, Math.min(54, opts.badge.length * 13 + 14));
      const bNode = createUINode('MBadge', bw, 22);
      bNode.setPosition(26, 36, 0);
      const bgfx = bNode.addComponent(Graphics);
      bgfx.fillColor = hexToColor(opts.badgeHex ?? '#E53935');
      bgfx.roundRect(-bw * 0.5, -11, bw, 22, 10);
      bgfx.fill();
      bgfx.lineWidth = 1.6;
      bgfx.strokeColor = hexToColor('#FFF2C8');
      bgfx.roundRect(-bw * 0.5, -11, bw, 22, 10);
      bgfx.stroke();
      const bl = this.createLabel(bNode, 'BTxt', 0, 0, bw - 4, 20, 12, true);
      bl.string = opts.badge;
      bl.color = Color.WHITE;
      node.addChild(bNode);
    }

    node.on(Node.EventType.TOUCH_START, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      node.setScale(0.92, 0.92, 1);
    });
    node.on(Node.EventType.TOUCH_CANCEL, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      node.setScale(1, 1, 1);
    });
    node.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      node.setScale(1, 1, 1);
      opts.onClick();
    });
    return node;
  }

  public showMenuModal(){
    this.draftPeek = false;
    this.clearDraftBubble();
    this.clearModal();this.activeModalKind='menu';
    this.returnToHomeOnBack = false;
    const f=this.progress;
    const p=this.picture(this.modalRoot,'world',0,0,720,1280);
    p.on(Node.EventType.TOUCH_END,(e:{propagationStopped:boolean})=>{e.propagationStopped=true;});
    this.mapAmbientLife = new AmbientLifeLayer(p, 'forest', 'MapAmbientLife');

    // 1. Sleek Floating Top Resource Pills (zero top-edge clipping, lets sky art breathe)
    const topY = 576 - this.topSafeOffset * 0.45;
    const totalStars = Object.values(f.stars).reduce((a, b) => a + b, 0);
    this.buildMapPill(
      p,
      -268,
      topY,
      138,
      48,
      '‹ 世界',
      '#FFF2C6',
      new Color(44, 31, 24, 232),
      '#E8BC68',
      undefined,
      () => this.showWorldSelect(0),
    );
    this.buildMapPill(
      p,
      -96,
      topY,
      188,
      48,
      '哥布林之森',
      '#FFE9A3',
      new Color(28, 58, 42, 228),
      '#7CE2A6',
    );
    this.buildMapPill(
      p,
      92,
      topY,
      166,
      48,
      `★ ${totalStars}/135`,
      '#FFD85C',
      new Color(40, 30, 22, 230),
      '#F2C45E',
    );
    this.buildMapPill(
      p,
      262,
      topY,
      152,
      48,
      String(f.scrolls),
      '#FFF2CC',
      new Color(40, 30, 22, 230),
      '#E8BC68',
      'icons3-35',
    );

    // Coordinates follow the painted trail on the 940 × 1672 chapter illustration.
    const stops=[[579,1420],[636,1335],[472,1295],[299,1215],[345,1120],[526,1053],[487,958],[360,883],[523,799],[683,706],[502,649],[314,561],[542,477],[457,346],[543,205]];
    let current=1;
    for(let i=1;i<=15;i++)if(unlocked(f,i,0))current=i;

    // Subtle golden unlocked trail connecting cleared stages
    const trailNode = createUINode('UnlockedTrail', 720, 1280);
    const tg = trailNode.addComponent(Graphics);
    if (current > 1) {
      tg.lineWidth = 7;
      tg.strokeColor = new Color(255, 224, 115, 130);
      for (let k = 0; k < current - 1; k++) {
        const [x1, y1] = [stops[k][0] * 720 / 940 - 360, 640 - stops[k][1] * 1280 / 1672];
        const [x2, y2] = [stops[k + 1][0] * 720 / 940 - 360, 640 - stops[k + 1][1] * 1280 / 1672];
        tg.moveTo(x1, y1);
        tg.lineTo(x2, y2);
      }
      tg.stroke();
    }
    p.addChild(trailNode);

    // Dynamic golden pulse ring around the active stage
    const pulseNode = createUINode('StagePulse', 720, 1280);
    this.mapPulseGfx = pulseNode.addComponent(Graphics);
    p.addChild(pulseNode);

    // 2. Tactile 3D Fantasy Stage Medallions along the road
    stops.forEach(([px,py],j)=>{
      const i=j+1,level=scenario(i,0),active=i===current,open=i<=current;
      const x=px*720/940-360,y=640-py*1280/1672;
      if (active) {
        this.mapPulseCenter = { x, y };
      }
      const pin=createUINode('Stage'+i,90,90);p.addChild(pin);pin.setPosition(x,y,0);
      const g=pin.addComponent(Graphics);
      const radius=active?36:i===15?33:27;
      const disk=(r:number,dy:number,color:string)=>{g.fillColor=hexToColor(color);g.circle(0,dy,r);g.fill();};
      disk(radius+3,-5,'#1C120D');
      disk(radius+2,0,'#462916');
      disk(radius,0,active?'#FFF2A6':open?'#F5CA5C':'#BFA886');
      disk(radius-4,0,'#5E3618');
      disk(radius-6,0,active?'#C6421C':open?'#26845F':'#4D4236');
      // Glossy top crescent highlight
      g.fillColor = new Color(255, 255, 255, active ? 62 : open ? 44 : 22);
      g.ellipse(0, radius * 0.34, radius * 0.56, radius * 0.28);
      g.fill();

      const number=this.createLabel(pin,'Number',0,1,62,49,active?31:22,true);
      number.string=''+i;number.color=hexToColor(open?'#FFF9D2':'#DED2BB');
      number.enableOutline=true;number.outlineWidth=2;number.outlineColor=hexToColor('#2B170B');

      const n=f.stars[level.id]??0;
      if(n > 0){
        const badge=this.createLabel(pin,'Stars',0,-radius - 6,92,26,17,true);
        badge.string='★'.repeat(n)+'☆'.repeat(Math.max(0, 3 - n));
        badge.color=hexToColor('#FFE054');
        badge.enableOutline=true;badge.outlineWidth=2;badge.outlineColor=hexToColor('#362010');
      }
      pin.on(Node.EventType.TOUCH_START,(e:{propagationStopped:boolean})=>{
        e.propagationStopped=true;pin.setScale(0.92,0.92,1);
      });
      pin.on(Node.EventType.TOUCH_CANCEL,(e:{propagationStopped:boolean})=>{
        e.propagationStopped=true;pin.setScale(1,1,1);
      });
      pin.on(Node.EventType.TOUCH_END,(e:{propagationStopped:boolean})=>{
        e.propagationStopped=true;pin.setScale(1,1,1);
        if(open){this.selectedMenuLevel=level;this.selectHero();}
        else note.string=level.name+' · 先通关 '+scenario(i-1,0).name;
      });
    });

    // Cute framed Commander Avatar Bubble tucked at top-right of active stage pin
    if (this.mapPulseCenter) {
      const cmdCfg = ConfigStore.getHero(this.selectedMenuHero);
      const marker = createUINode('StageCmdMarker', 52, 52);
      marker.setPosition(this.mapPulseCenter.x + 30, this.mapPulseCenter.y + 30, 0);
      const mg = marker.addComponent(Graphics);
      mg.fillColor = new Color(18, 12, 10, 175);
      mg.roundRect(-24, -26, 48, 48, 12);
      mg.fill();
      mg.fillColor = new Color(34, 24, 20, 245);
      mg.roundRect(-23, -23, 46, 46, 11);
      mg.fill();
      mg.lineWidth = 2.4;
      mg.strokeColor = hexToColor('#FFE078');
      mg.roundRect(-23, -23, 46, 46, 11);
      mg.stroke();
      const sf = this.assets.heroSprites.get(cmdCfg.sprites.idle);
      if (sf) {
        const av = createUINode('MImg', 36, 40);
        const sp = av.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.spriteFrame = sf;
        marker.addChild(av);
      }
      p.addChild(marker);
      this.mapMarkerNode = marker;
    }

    // 3. Left & Right Floating Circular Icon Rails (uncluttered, airy, fantasy style)
    const railTop = topY - 102;
    const railStep = 108;
    const pending = achievements(f).filter(a=>a.value>=a.goal&&!f.claimed?.includes(a.id)).length;
    const dailyDone = f.dailyWin === today();
    const endless = unlocked(f, 15, 3);
    const soundOn = DouyinPlatform.getStorage('forest-sound', true);
    const cmdCfg = ConfigStore.getHero(this.selectedMenuHero);

    // Left rail
    this.buildMapMedal(p, -292, railTop, '返回首页', {
      artKey: 'icons0-0',
      rimHex: '#E8BC68',
      onClick: () => this.showHomeScreen(),
    });
    this.buildMapMedal(p, -292, railTop - railStep, '怪物图鉴', {
      artKey: 'icons0-12',
      rimHex: '#7CC6FF',
      badge: `${f.discovered?.length ?? 0}/${roles.length}`,
      badgeHex: '#3A72A8',
      onClick: () => this.archive(0),
    });
    this.buildMapMedal(p, -292, railTop - railStep * 2, '守城成就', {
      artKey: 'icons3-35',
      rimHex: '#FFD56C',
      badge: pending > 0 ? String(pending) : undefined,
      badgeHex: '#E53935',
      onClick: () => this.archive(1),
    });
    this.buildMapMedal(p, -292, railTop - railStep * 3, '每日挑战', {
      artKey: 'icons2-' + (today() % 36),
      rimHex: '#FFB74D',
      badge: dailyDone ? '已胜' : '新',
      badgeHex: dailyDone ? '#2E8B57' : '#E65100',
      onClick: () => this.archive(2),
    });

    // Right rail
    this.buildMapMedal(p, 292, railTop, '英雄殿堂', {
      heroSpritePath: cmdCfg.sprites.idle,
      rimHex: cmdCfg.colorHex,
      onClick: () => this.showHeroHall(),
    });
    this.buildMapMedal(p, 292, railTop - railStep, '研究院', {
      artKey: 'icons1-6',
      rimHex: '#6CE5B1',
      onClick: () => this.research(),
    });
    this.buildMapMedal(p, 292, railTop - railStep * 2, '无尽模式', {
      artKey: 'icons2-29',
      rimHex: endless ? '#CE93D8' : '#8E8494',
      badge: f.checkpoint ? '续玩' : endless ? '开' : '锁',
      badgeHex: f.checkpoint ? '#8E24AA' : endless ? '#5E35B1' : '#5D5660',
      onClick: () => {
        if(!endless){note.string='通关 1-15 暴君王座后开启无尽模式';return;}
        this.selectedMenuLevel=scenario(15,3);
        if(f.checkpoint){this.clearModal();this.cb.onStartMatch(this.selectedMenuLevel,this.selectedMenuHero);}
        else this.selectHero();
      },
    });
    this.buildMapMedal(p, 292, railTop - railStep * 3, '音效', {
      artKey: 'icons3-12',
      rimHex: soundOn ? '#80E2A7' : '#9E9E9E',
      badge: soundOn ? '开' : '关',
      badgeHex: soundOn ? '#2E7D32' : '#616161',
      onClick: () => {
        const next = !DouyinPlatform.getStorage('forest-sound', true);
        DouyinPlatform.setStorage('forest-sound', next);
        this.showMenuModal();
      },
    });

    // 4. Airy Floating Bottom Action Dock (lets castle & golden road shine through)
    const note = this.buildMapPill(
      p,
      0,
      -510,
      430,
      36,
      this.recoveryNotice || '第一章  ◆  1-' + current + '  ' + scenario(current, 0).name,
      '#FFE6A3',
      new Color(32, 22, 18, 224),
      '#DFB05E',
    );

    const startBtn = createUINode('MapStartBtn', 286, 68);
    startBtn.setPosition(0, -578, 0);
    const sg = startBtn.addComponent(Graphics);
    sg.fillColor = new Color(16, 10, 8, 165);
    sg.roundRect(-143, -38, 286, 68, 20);
    sg.fill();
    sg.fillColor = new Color(176, 60, 24, 255);
    sg.roundRect(-143, -34, 286, 68, 20);
    sg.fill();
    sg.fillColor = new Color(255, 255, 255, 36);
    sg.roundRect(-137, 2, 274, 26, 13);
    sg.fill();
    sg.lineWidth = 3;
    sg.strokeColor = hexToColor('#FFE07A');
    sg.roundRect(-143, -34, 286, 68, 20);
    sg.stroke();
    p.addChild(startBtn);

    const startLbl = this.createLabel(startBtn, 'StartTxt', 0, 1, 256, 40, 25, true);
    startLbl.string = '开 始 闯 关';
    startLbl.color = hexToColor('#FFF8DF');
    startLbl.enableOutline = true;
    startLbl.outlineColor = hexToColor('#4A1C0A');
    startLbl.outlineWidth = 3;
    startBtn.on(Node.EventType.TOUCH_START, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      startBtn.setScale(0.94, 0.94, 1);
    });
    startBtn.on(Node.EventType.TOUCH_CANCEL, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      startBtn.setScale(1, 1, 1);
    });
    startBtn.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      startBtn.setScale(1, 1, 1);
      this.selectedMenuLevel = scenario(current, 0);
      this.selectHero();
    });

    this.buildMapMedal(p, -238, -574, '时空世界', {
      artKey: 'icons0-5',
      rimHex: '#FFD56C',
      onClick: () => this.showWorldSelect(0),
    });
    this.buildMapMedal(p, 238, -574, '出战英雄', {
      heroSpritePath: cmdCfg.sprites.idle,
      rimHex: cmdCfg.colorHex,
      onClick: () => this.showHeroHall(),
    });
  }
  private archive(tab:number,page=0){
    this.clearModal();this.activeModalKind='menu';
    const names=['怪物图鉴','守城成就','每日挑战'];
    const p=this.createModalBackdrop(660,1120,names[tab]);
    const f=this.progress;
    names.forEach((name,i)=>this.button(p,(i-1)*197,428,180,(tab===i?'◆ ':'')+name,()=>this.archive(i),i!==tab));
    const text=(key:string,y:number,value:string,size=20)=>{
      const label=this.createLabel(p,key,0,y,580,70,size,true);
      label.string=value;label.color=hexToColor('#FFE4A7');return label;
    };
    if(tab===0){
      text('Count',355,'已发现 '+(f.discovered?.length??0)+' / '+roles.length+'     ·     '+(page+1)+' / 3');
      roles.slice(page*6,page*6+6).forEach((name,i)=>{
        const id=page*6+i,y=267-i*113,seen=f.discovered?.includes(id);
        const row=this.createLabel(p,'Species'+id,46,y,470,96,19,true);
        row.horizontalAlign=Label.HorizontalAlign.LEFT;
        row.string=seen?name+'     ·     击杀 '+(f.records?.[id]||0)+'\n'+counters[id]:'未知敌军    ·    遭遇后解锁';
        row.color=hexToColor(seen?'#FFE6B3':'#AC9E93');
        const defs=this.assets.enemyAnims.enemies||[];
        const unit=defs.find(u=>u.id==='forest-'+id)??defs.find(u=>u.id===skin(id));
        const path=unit?.clips.idle?.frames[0]?.sprite.replace(/\.png$/,'');
        const portrait=createUINode('Portrait'+id,90,90);portrait.setPosition(-238,y,0);p.addChild(portrait);
        const sp=portrait.addComponent(Sprite);sp.sizeMode=Sprite.SizeMode.CUSTOM;
        const fill=()=>{
          if(!portrait.isValid||!path)return;
          sp.spriteFrame=this.assets.enemySprites.get(path)??null;
          if(!seen)sp.color=new Color(32,24,23,235);
        };
        fill();
        if(!sp.spriteFrame)void this.assets.ready.then(fill,()=>{});
      });
      this.button(p,-145,-393,245,'上一页',()=>this.archive(0,page-1),page>0);
      this.button(p,145,-393,245,'下一页',()=>this.archive(0,page+1),page<2);
    }else if(tab===1){
      text('Wallet',351,'当前持有 '+f.scrolls+' 卷轴');
      achievements(f).forEach((a,i)=>{
        const y=254-i*118,done=f.claimed?.includes(a.id),ok=a.value>=a.goal;
        const desc=this.createLabel(p,'Award'+i,-90,y,380,92,20,true);
        desc.string=a.name+'  ·  '+a.reward+' 卷轴\n'+a.hint+'  '+Math.min(a.value,a.goal)+' / '+a.goal;
        this.button(p,195,y,160,done?'已领取':ok?'领取':'进行中',()=>{
          if(claim(f,a.id)){this.saveProgress();this.archive(1);}
        },ok&&!done);
      });
    }else{
      const day=today(),level=dailyLevel(day);
      text('Day',306,new Date(day*86400000).toISOString().slice(0,10)+'  ·  北京时间零点刷新');
      this.framed(p,'icons2-'+day%36,0,140,158);
      text('Name',-10,level.name,28);
      text('Rule',-90,dailyRules[day%3],22);
      text('Reward',-187,f.dailyWin===day?'今日奖励已领取 · 可重复练习':'当日首次通关 +30 卷轴');
      text('RuleNote',-261,'同日敌军种子固定，独立于章节星级与解锁进度',17);
      this.button(p,0,-366,365,'选择统领',()=>{this.selectedMenuLevel=dailyLevel();this.selectHero();});
    }
    this.button(p,0,-490,306,this.returnToHomeOnBack?'返回首页':'返回选关',()=>this.returnToHomeOnBack?this.showHomeScreen():this.showMenuModal());
  }
  private research(tree=0){
    this.clearModal();this.activeModalKind='menu';
    const p=this.createModalBackdrop(675,1190,'科技研究院  ·  '+this.progress.scrolls+' 卷轴');
    ['陨石降临','雷霆召唤','友军支援'].forEach((name,i)=>{
      this.button(p,(i-1)*208,455,196,(tree===i?'◆ ':'')+name,()=>this.research(i));
    });
    branches[tree].forEach(([name,max,, , ,effect],i)=>{
      const {n,cost,allowed,reason}=researchStatus(this.progress,tree,i);
      const col=i===0?0:i%2?-157:157;
      const y=343-125*Math.ceil(i/2);
      const title=name+'  '+n+'/'+max;
      const card=this.createActionButton(p,'Research'+i,col,y,300,110,title,
        allowed?new Color(28,123,105,255):n===max?new Color(104,86,45,255):new Color(46,56,80,255),()=>{
          if(research(this.progress,tree,i)){
            this.saveProgress();this.research(tree);
          }
        },effect+'\n'+(n<max?cost+'卷 · ':'')+reason);
      this.inset(card,300,'icons3-'+([0,11,22][tree]+i),69,allowed?'#FFE09C':'#AB9472');
      card.label.node.setPosition(43,25,0);card.label.color=hexToColor('#FFE0A6');
      card.subLabel!.node.getComponent(UITransform)!.height=51;
      card.subLabel!.node.setPosition(43,-17,0);
    });
    this.button(p,0,-519,300,this.returnToHomeOnBack?'返回首页':'返回选关',()=>this.returnToHomeOnBack?this.showHomeScreen():this.showMenuModal());
  }
  private formatBoardLineup(s: GameState): string {
    if (!s.towers.length) {
      return '场上阵容：暂未建塔  ·  点下方「查看战场」可先观察地形与建塔';
    }
    let barracks = 0;
    let prism = 0;
    let matrix = 0;
    let superweapon = 0;
    const elemCounts: Record<string, number> = {};
    const elemName: Record<string, string> = {
      ice: '冰冻',
      fire: '烈焰',
      poison: '剧毒',
      lightning: '雷霆',
      dark: '暗影',
    };
    for (const t of s.towers) {
      if (t.facility === 'barracks') barracks++;
      else if (t.facility === 'prism') prism++;
      else if (t.facility === 'matrix') {
        matrix++;
        const ek = t.element ?? s.activeElement;
        elemCounts[ek] = (elemCounts[ek] ?? 0) + 1;
      } else if (t.facility === 'superweapon') {
        superweapon++;
      }
    }
    const parts: string[] = [];
    if (barracks > 0) parts.push(`兵营×${barracks}`);
    if (prism > 0) parts.push(`光绫×${prism}`);
    if (matrix > 0) {
      const sub = Object.entries(elemCounts)
        .map(([k, v]) => `${elemName[k] ?? k}${v}`)
        .join(' ');
      parts.push(sub ? `矩阵×${matrix}(${sub})` : `矩阵×${matrix}`);
    }
    if (superweapon > 0) parts.push(`超武×${superweapon}`);
    return `场上阵容：${parts.join('  |  ')}`;
  }

  private drawDraftPillBtn(
    parent: Node,
    name: string,
    x: number,
    y: number,
    w: number,
    h: number,
    text: string,
    fill: Color,
    stroke: Color,
    textColor: Color,
    fontSize: number,
    onClick: () => void,
    withEyeIcon = false,
  ): Node {
    const node = createUINode(name, w, h);
    node.setPosition(x, y, 0);
    const g = node.addComponent(Graphics);
    const r = Math.min(14, h * 0.45);
    g.fillColor = new Color(6, 8, 14, 120);
    g.roundRect(-w * 0.5, -h * 0.5 - 3, w, h, r);
    g.fill();
    g.fillColor = fill;
    g.roundRect(-w * 0.5, -h * 0.5, w, h, r);
    g.fill();
    g.lineWidth = 2;
    g.strokeColor = stroke;
    g.roundRect(-w * 0.5, -h * 0.5, w, h, r);
    g.stroke();

    if (withEyeIcon) {
      const ex = -w * 0.5 + 34;
      g.lineWidth = 2.2;
      g.strokeColor = textColor;
      g.moveTo(ex - 13, 0);
      g.quadraticCurveTo(ex, 10, ex + 13, 0);
      g.quadraticCurveTo(ex, -10, ex - 13, 0);
      g.stroke();
      g.fillColor = textColor;
      g.circle(ex, 0, 3.8);
      g.fill();
    }

    const lbl = this.createLabel(node, 'Txt', withEyeIcon ? 14 : 0, 0, w - (withEyeIcon ? 42 : 16), h - 6, fontSize, true);
    lbl.string = text;
    lbl.color = textColor;

    node.on(Node.EventType.TOUCH_START, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
      node.setScale(0.95, 0.95, 1);
    });
    node.on(Node.EventType.TOUCH_CANCEL, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
      node.setScale(1, 1, 1);
    });
    node.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
      node.setScale(1, 1, 1);
      DouyinPlatform.vibrateShort('light');
      onClick();
    });
    parent.addChild(node);
    return node;
  }

  private draft(s: GameState, replacing = -1, preserveGuard = false) {
    this.clearModal();
    this.activeModalKind = 'stats';
    this.draftPeek = false;
    this.clearDraftBubble();
    if (!preserveGuard) {
      this.draftOpenedAt = Date.now();
    }
    const guardPassed = () => Date.now() - this.draftOpenedAt >= 500;
    const a = s.run!;
    const name = (id: number) => cards[Math.floor(id / 100)][(id % 100) * 2];
    const apply = (id: number, replace = -1) => {
      if (!guardPassed()) return;
      s.choose(id, replace);
      this.clearModal();
      if (a.mode === 'draft') this.draft(s, id, true);
    };

    // 55% dark translucent scrim (no solid opaque brown box so the live battlefield shows through)
    const scrim = createUINode('DraftScrim', 720, 1280);
    const scrimG = scrim.addComponent(Graphics);
    scrimG.fillColor = new Color(8, 12, 22, 142);
    scrimG.fillRect(-360, -640, 720, 1280);
    scrim.on(Node.EventType.TOUCH_START, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
    });
    scrim.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
    });
    this.modalRoot.addChild(scrim);

    if (replacing >= 0) {
      const hdr = this.createLabel(scrim, 'ReplaceTitle', 0, 412, 620, 48, 28, true);
      hdr.string = '选择替换的赐福';
      hdr.color = hexToColor('#FFE694');
      hdr.enableOutline = true;
      hdr.outlineColor = new Color(16, 12, 8, 255);
      hdr.outlineWidth = 3;
      a.relics.forEach((id, i) =>
        this.drawDraftPillBtn(
          scrim,
          'Rep' + i,
          i % 2 ? 152 : -152,
          310 - 92 * Math.floor(i / 2),
          286,
          64,
          name(id),
          new Color(44, 52, 72, 232),
          hexToColor('#DFB66A'),
          hexToColor('#FFF4D6'),
          19,
          () => apply(replacing, id),
        ),
      );
      this.drawDraftPillBtn(
        scrim,
        'RepBack',
        0,
        -350,
        240,
        48,
        '返回选卡',
        new Color(52, 60, 78, 220),
        hexToColor('#B8C4D8'),
        hexToColor('#EEF3FA'),
        18,
        () => this.draft(s, -1, true),
      );
      return;
    }

    // Breathing golden halo layer behind set-activating cards
    const glowLayer = createUINode('DraftGlowLayer', 720, 1280);
    this.draftGlowGfx = glowLayer.addComponent(Graphics);
    this.draftGlowYs = [];
    scrim.addChild(glowLayer);

    // Floating Header + Wave Info
    const gradeColors = ['#DCEEF5', '#FFE17D', '#D2B5FF'];
    const title = this.createLabel(scrim, 'DraftTitle', 0, 452, 640, 44, 28, true);
    title.string = '✦ 战场赐福 · ' + grades[a.grade] + ' ✦';
    title.color = hexToColor(gradeColors[a.grade] ?? '#FFE17D');
    title.enableOutline = true;
    title.outlineColor = new Color(12, 10, 8, 255);
    title.outlineWidth = 3;

    const tips = [
      '点空地建塔，优先覆盖弯道；点已建的塔可升级',
      '点兵营调整集结点，堵住出口',
      '点地面移动统领，留技能打密集敌群',
      '相邻光绫塔可连线，主塔负责集火',
      '点右上「战况」查看实时输出占比与套装加成',
    ];
    const tip =
      a.next === 1 && s.level.daily !== undefined
        ? dailyRules[s.level.daily % 3]
        : a.next === 1 && !a.difficulty
          ? tips[a.stage - 1]
          : '';
    const sub = this.createLabel(scrim, 'DraftSub', 0, 408, 640, 46, 16, true);
    sub.string = a.label + (a.forecast ? '  ·  ' + a.forecast : '') + (tip ? '\n' + tip : '');
    sub.color = hexToColor('#F4ECDA');
    sub.enableOutline = true;
    sub.outlineColor = new Color(10, 12, 18, 240);
    sub.outlineWidth = 2;

    // Live Board Lineup Strip right under wave header
    const lineupBar = createUINode('LineupBar', 628, 38);
    lineupBar.setPosition(0, 354, 0);
    const lbg = lineupBar.addComponent(Graphics);
    lbg.fillColor = new Color(14, 20, 32, 214);
    lbg.roundRect(-314, -19, 628, 38, 19);
    lbg.fill();
    lbg.lineWidth = 1.6;
    lbg.strokeColor = new Color(224, 184, 102, 175);
    lbg.roundRect(-314, -19, 628, 38, 19);
    lbg.stroke();
    scrim.addChild(lineupBar);

    const lineupLbl = this.createLabel(lineupBar, 'LineupTxt', 0, 0, 604, 30, 15, true);
    lineupLbl.string = this.formatBoardLineup(s);
    lineupLbl.color = hexToColor('#F8E7BC');

    // 3 Floating Full-Width Translucent Blessing Cards
    const cardW = 624;
    const cardH = 152;
    const baseFills = [
      new Color(28, 40, 56, 228),
      new Color(54, 34, 18, 228),
      new Color(46, 26, 72, 230),
    ];
    const gradeRims = ['#C6DCE6', '#E8B854', '#C3A2FF'];

    a.choices.forEach((id, i) => {
      const cy = 232 - i * 170;
      const tag = family(id);
      const owned = familyCount(a.used, tag);
      const after = familyBonus(tag, owned + 1);
      const effect = familyEffects[tag];
      const activatesSet = !!effect && (owned === 1 || owned === 3);
      if (activatesSet) {
        this.draftGlowYs.push(cy);
      }

      const cardNode = createUINode('BlessingCard' + i, cardW, cardH);
      cardNode.setPosition(0, cy, 0);
      const cg = cardNode.addComponent(Graphics);
      // Drop shadow
      cg.fillColor = new Color(6, 8, 14, 145);
      cg.roundRect(-cardW * 0.5, -cardH * 0.5 - 5, cardW, cardH, 16);
      cg.fill();
      // Card body
      cg.fillColor = activatesSet ? new Color(76, 46, 14, 236) : baseFills[a.grade];
      cg.roundRect(-cardW * 0.5, -cardH * 0.5, cardW, cardH, 16);
      cg.fill();
      // Subtle top highlight sheen
      cg.fillColor = activatesSet ? new Color(255, 228, 118, 32) : new Color(255, 255, 255, 16);
      cg.roundRect(-cardW * 0.5 + 4, 8, cardW - 8, cardH * 0.5 - 12, 12);
      cg.fill();
      // Outer rim
      const rimHex = activatesSet ? '#FFE366' : gradeRims[a.grade];
      cg.lineWidth = activatesSet ? 3.4 : 2.2;
      cg.strokeColor = hexToColor(rimHex);
      cg.roundRect(-cardW * 0.5, -cardH * 0.5, cardW, cardH, 16);
      cg.stroke();
      // Secondary radiant inner golden hairline for set-activating cards
      if (activatesSet) {
        cg.lineWidth = 1.4;
        cg.strokeColor = new Color(255, 248, 200, 175);
        cg.roundRect(-cardW * 0.5 + 5, -cardH * 0.5 + 5, cardW - 10, cardH - 10, 12);
        cg.stroke();
      }
      scrim.addChild(cardNode);

      // Left Framed Icon
      const index = [0, 39, 79][a.grade] + (id % 100);
      this.framed(cardNode, 'icons' + Math.floor(index / 36) + '-' + (index % 36), -238, 0, 108, rimHex);

      // Card Title (generous width, never collides with top-right corner refresh)
      const titleLbl = this.createLabel(cardNode, 'Title', 18, 44, 372, 32, 21, true);
      titleLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
      titleLbl.string = name(id) + ' · ' + tag + (tag === '通用' ? '' : ' (' + owned + '件)');
      titleLbl.color = hexToColor(activatesSet ? '#FFE97A' : rimHex);

      // Main Effect Copy
      const descLbl = this.createLabel(cardNode, 'Desc', 62, 0, 460, 44, 18, false);
      descLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
      descLbl.string = cards[a.grade][(id % 100) * 2 + 1];
      descLbl.color = hexToColor('#FFF6E2');

      // Set-Bonus Row (Golden pill badge for instant visual scan when set activates!)
      if (activatesSet) {
        const badge = createUINode('ActivateBadge', 132, 26);
        badge.setPosition(-102, -46, 0);
        const bg = badge.addComponent(Graphics);
        bg.fillColor = hexToColor('#F2B622');
        bg.roundRect(-66, -13, 132, 26, 13);
        bg.fill();
        bg.lineWidth = 1.6;
        bg.strokeColor = hexToColor('#FFF6BF');
        bg.roundRect(-66, -13, 132, 26, 13);
        bg.stroke();
        cardNode.addChild(badge);

        const bTxt = this.createLabel(badge, 'Tag', 0, 0, 124, 22, 14, true);
        bTxt.string = '★ 可激活套装';
        bTxt.color = new Color(36, 18, 4, 255);

        const bonusLbl = this.createLabel(cardNode, 'Bonus', 132, -46, 316, 26, 15, true);
        bonusLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
        bonusLbl.string = `${effect} +${after}${tag === '经济' ? '金' : '%'}`;
        bonusLbl.color = hexToColor('#FFE87C');
      } else if (effect) {
        const bonusLbl = this.createLabel(cardNode, 'Bonus', 62, -46, 460, 26, 15, false);
        bonusLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
        bonusLbl.string = `${effect} ${after ? '+' + after + (tag === '经济' ? '金' : '%') : '（2件激活）'}`;
        bonusLbl.color = hexToColor('#D0C4AE');
      }

      // Compact Understated Top-Right Corner Refresh Badge (↻ 1 / 已换)
      const canRefresh = !a.refreshed[i];
      const refBtn = createUINode('RefreshMini' + i, 76, 30);
      refBtn.setPosition(260, 46, 0);
      const rg = refBtn.addComponent(Graphics);
      rg.fillColor = canRefresh ? new Color(36, 46, 66, 220) : new Color(26, 28, 36, 145);
      rg.roundRect(-38, -15, 76, 30, 15);
      rg.fill();
      rg.lineWidth = 1.5;
      rg.strokeColor = canRefresh ? new Color(196, 174, 126, 185) : new Color(102, 108, 120, 95);
      rg.roundRect(-38, -15, 76, 30, 15);
      rg.stroke();
      const refLbl = this.createLabel(refBtn, 'RefTxt', 0, 0, 70, 24, 14, true);
      refLbl.string = canRefresh ? '↻ 1' : '已换';
      refLbl.color = canRefresh ? hexToColor('#F4E5BE') : new Color(138, 144, 156, 180);

      refBtn.on(Node.EventType.TOUCH_START, (ev: { propagationStopped?: boolean }) => {
        ev.propagationStopped = true;
        if (canRefresh) refBtn.setScale(0.92, 0.92, 1);
      });
      refBtn.on(Node.EventType.TOUCH_CANCEL, (ev: { propagationStopped?: boolean }) => {
        ev.propagationStopped = true;
        refBtn.setScale(1, 1, 1);
      });
      refBtn.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
        ev.propagationStopped = true;
        refBtn.setScale(1, 1, 1);
        if (!canRefresh) return;
        DouyinPlatform.vibrateShort('light');
        s.refresh(i);
        this.draft(s, -1, true);
      });
      cardNode.addChild(refBtn);

      // Card tap selects blessing (protected by 0.5s anti-misclick guard)
      cardNode.on(Node.EventType.TOUCH_START, (ev: { propagationStopped?: boolean }) => {
        ev.propagationStopped = true;
        cardNode.setScale(0.97, 0.97, 1);
      });
      cardNode.on(Node.EventType.TOUCH_CANCEL, (ev: { propagationStopped?: boolean }) => {
        ev.propagationStopped = true;
        cardNode.setScale(1, 1, 1);
      });
      cardNode.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
        ev.propagationStopped = true;
        cardNode.setScale(1, 1, 1);
        if (!guardPassed()) return;
        DouyinPlatform.vibrateShort('light');
        apply(id);
      });
    });

    // Compact Owned Relics Strip
    const ownedLbl = this.createLabel(scrim, 'Owned', 0, -224, 620, 42, 15, false);
    ownedLbl.string = '已装备：' + (a.relics.map(name).join(' · ') || '暂无');
    ownedLbl.color = hexToColor('#E0D6C4');
    ownedLbl.enableOutline = true;
    ownedLbl.outlineColor = new Color(10, 12, 18, 220);
    ownedLbl.outlineWidth = 2;

    // Utility Row: Peek Battlefield + Set Info (+ optional Free Redraw)
    const peekAction = () => {
      this.draftPeek = true;
      this.clearModal();
      this.syncDraftBubble(s);
    };
    if (a.freeRedraw) {
      this.drawDraftPillBtn(
        scrim,
        'PeekBtn',
        -204,
        -288,
        196,
        48,
        '查看战场',
        new Color(28, 62, 108, 232),
        hexToColor('#8CC8FF'),
        hexToColor('#EFF7FF'),
        17,
        peekAction,
        true,
      );
      this.drawDraftPillBtn(
        scrim,
        'SetsBtn',
        0,
        -288,
        184,
        48,
        '套装加成',
        new Color(74, 52, 28, 224),
        hexToColor('#D8AF64'),
        hexToColor('#FFE7AD'),
        17,
        () => this.showSets(s, true),
      );
      this.drawDraftPillBtn(
        scrim,
        'RedrawBtn',
        200,
        -288,
        184,
        48,
        '↻ 免费全换',
        new Color(82, 48, 128, 232),
        hexToColor('#D2B4FF'),
        hexToColor('#F6EDFF'),
        17,
        () => {
          s.redraw();
          this.draft(s, -1, true);
        },
      );
    } else {
      this.drawDraftPillBtn(
        scrim,
        'PeekBtn',
        -124,
        -288,
        228,
        48,
        '查看战场',
        new Color(28, 62, 108, 232),
        hexToColor('#8CC8FF'),
        hexToColor('#EFF7FF'),
        18,
        peekAction,
        true,
      );
      this.drawDraftPillBtn(
        scrim,
        'SetsBtn',
        124,
        -288,
        214,
        48,
        '套装加成',
        new Color(74, 52, 28, 224),
        hexToColor('#D8AF64'),
        hexToColor('#FFE7AD'),
        18,
        () => this.showSets(s, true),
      );
    }

    // Bottom De-emphasized Ghost Abandon Button (also protected by 0.5s guard)
    this.drawDraftPillBtn(
      scrim,
      'AbandonBtn',
      0,
      -358,
      246,
      38,
      '放弃 · 获得40金币',
      new Color(22, 26, 36, 138),
      new Color(142, 150, 166, 120),
      new Color(190, 198, 212, 220),
      15,
      () => apply(-1),
    );
  }
  private showSets(s:GameState,draft=false){
    this.clearModal();this.activeModalKind='stats';
    const p=this.createModalBackdrop(646,1050,'赐福套装');
    const a=s.run!;
    this.createLabel(p,'Rules',0,393,590,76,18,false).string='同系 2 件、4 件激活加成，高档覆盖低档。\n一次性赐福计入本局，替换已装备赐福会重算。';
    Object.entries(familyEffects).forEach(([tag,effect],i)=>{
      const n=familyCount(a.used,tag),value=familyBonus(tag,n),suffix=tag==='经济'?' 金':'%';
      const row=this.createLabel(p,'Set'+i,0,289-100*i,576,90,20,true);
      row.string=tag+'  '+n+' 件    ·    '+effect+(value?' +'+value+suffix:'')+
        '\n2 件 +'+familyBonus(tag,2)+suffix+'       4 件 +'+familyBonus(tag,4)+suffix;
      row.color=hexToColor(value?'#FFCD60':'#D2C6B7');
    });
    this.button(p,0,-438,320,draft?'返回选卡':'返回战况',()=>draft?this.draft(s,-1,true):this.showBattleStats(s));
  }
  private workshopPanel(s:GameState){
    this.clearModal();this.activeModalKind='stats';
    const a=s.run!,p=this.createModalBackdrop(644,936,'无尽工坊 · '+s.gold+' 金币');
    this.createLabel(p,'ShopTip',0,329,580,85,19,true).string='只在首领波后的补给期开放，本局持续生效。\n每轮最多购买 3 次，本轮剩余 '+(3-a.purchases)+' 次';
    workshop.forEach(([name,desc],i)=>{
      const y=196-i*180,n=a.upgrades[i],cost=a.workshopCost(i);
      const row=this.createLabel(p,'Upgrade'+i,0,y,550,76,20,true);
      row.string=name+'   '+n+' / 8   ·   当前 +'+n*(i===2?6:4)+'%\n'+desc;
      row.color=hexToColor('#FFE8AF');
      const enabled=n<8&&s.gold>=cost&&a.purchases<3;
      this.button(p,0,y-75,360,n>=8?'已满级':a.purchases>=3?'本轮已购满':(s.gold<cost?'金币不足 · ':'升级 · ')+cost+' 金币',()=>{
        if(s.purchaseUpgrade(i))this.workshopPanel(s);
      },enabled);
    });
    this.button(p,0,-391,320,'返回补给',()=>this.tactical(s));
  }

  private showBattleStats(s: GameState): void {
    this.clearModal();
    this.activeModalKind = 'stats';
    const a = s.run!;
    const { normal, bypass } = s.damage;
    const total = normal + bypass;
    const dps = Math.round(total / Math.max(1, s.combatSeconds));

    // Build sorted DPS breakdown rows (always at least the 4 core categories + any active extra source)
    const colorMap: Record<string, string> = {
      兵营: '#4CD97B',
      矩阵: '#5BB8FF',
      光绫: '#C78BFF',
      统领: '#FFD15C',
      友军: '#FF8A5B',
      超武: '#FF5E7E',
      科技: '#4CE8E0',
      其他: '#94A3B8',
    };
    const merged = new Map<string, number>();
    for (const k of ['兵营', '矩阵', '统领', '友军']) merged.set(k, 0);
    for (const [k, v] of Object.entries(s.outputBySource)) {
      if (v > 0 || merged.has(k)) merged.set(k, (merged.get(k) ?? 0) + v);
    }
    const rows = Array.from(merged.entries())
      .sort((x, y) => y[1] - x[1])
      .slice(0, 5);

    const modLines = a.active.map((i) => `${wars[i][1]} · ${wars[i][2]}`);
    const modH = modLines.length > 0 ? 22 + modLines.length * 22 : 0;
    const barsH = 34 + rows.length * 40;
    const endlessH = a.endless ? 104 : 0;
    const panelW = 626;
    const panelH = Math.min(680, Math.max(468, 64 + 74 + modH + barsH + endlessH + 72 + 28));

    // 55% translucent scrim — tapping outside closes cleanly
    const scrim = createUINode('StatsScrim', 720, 1280);
    const sg = scrim.addComponent(Graphics);
    sg.fillColor = new Color(8, 12, 22, 140);
    sg.fillRect(-360, -640, 720, 1280);
    scrim.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
      this.clearModal();
    });
    this.modalRoot.addChild(scrim);

    // Compact adaptive card centered on screen (40%~50% height, zero dead space)
    const panel = createUINode('BattleStatsPanel', panelW, panelH);
    const pg = panel.addComponent(Graphics);
    this.drawRoundedPanel(
      pg,
      panelW,
      panelH,
      new Color(28, 30, 42, 240),
      hexToColor('#DFB567'),
    );
    panel.on(Node.EventType.TOUCH_START, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
    });
    panel.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
    });
    scrim.addChild(panel);

    let cursorY = panelH * 0.5 - 32;
    const title = this.createLabel(panel, 'StatsTitle', 0, cursorY, panelW - 48, 36, 24, true);
    title.string = `战况总览 · ${a.label}`;
    title.color = hexToColor('#FFE38A');
    cursorY -= 54;

    // Compact 2-row KPI summary strip
    const kpiBox = createUINode('KpiBox', 572, 64);
    kpiBox.setPosition(0, cursorY, 0);
    const kg = kpiBox.addComponent(Graphics);
    kg.fillColor = new Color(16, 20, 32, 205);
    kg.roundRect(-286, -32, 572, 64, 12);
    kg.fill();
    kg.lineWidth = 1.4;
    kg.strokeColor = new Color(214, 178, 102, 120);
    kg.roundRect(-286, -32, 572, 64, 12);
    kg.stroke();
    panel.addChild(kpiBox);

    const kpi1 = this.createLabel(kpiBox, 'Kpi1', 0, 13, 550, 26, 17, true);
    kpi1.string = `有效伤害 ${Math.round(total)}   ·   秒伤 ${dps}   ·   最高连杀 ${s.bestCombo}`;
    kpi1.color = hexToColor('#FFF5DC');

    const kpi2 = this.createLabel(kpiBox, 'Kpi2', 0, -14, 550, 24, 15, false);
    kpi2.string = `本局击杀 ${a.kills}   ·   已获卷轴 +${a.earned}${a.forecast ? '   ·   ' + a.forecast : ''}`;
    kpi2.color = hexToColor('#D2C8B6');
    cursorY -= 44;

    // Optional active wave modifiers (only takes space when active!)
    if (modLines.length > 0) {
      cursorY -= modH * 0.5;
      const modLbl = this.createLabel(panel, 'Mods', 0, cursorY, 566, modH, 14, false);
      modLbl.string = modLines.join('\n');
      modLbl.color = hexToColor('#FFB98A');
      cursorY -= modH * 0.5 + 8;
    } else {
      cursorY -= 10;
    }

    // Horizontal Colored DPS Progress Bars Section
    const secLbl = this.createLabel(panel, 'DpsHdr', 0, cursorY, 566, 24, 15, true);
    secLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
    secLbl.string = '输出构成占比';
    secLbl.color = hexToColor('#E9D5A1');
    cursorY -= 30;

    const trackW = 344;
    const trackX = -194;
    for (const [src, val] of rows) {
      const pct = total > 0 ? Math.round((100 * val) / total) : 0;
      const hex = colorMap[src] ?? '#94A3B8';
      const c = hexToColor(hex);

      const row = createUINode('DpsRow_' + src, 572, 34);
      row.setPosition(0, cursorY, 0);
      const rg = row.addComponent(Graphics);
      // Colored dot
      rg.fillColor = c;
      rg.circle(-274, 0, 5.5);
      rg.fill();
      // Track
      rg.fillColor = new Color(14, 18, 28, 224);
      rg.roundRect(trackX, -8, trackW, 16, 8);
      rg.fill();
      rg.lineWidth = 1.2;
      rg.strokeColor = new Color(110, 122, 146, 90);
      rg.roundRect(trackX, -8, trackW, 16, 8);
      rg.stroke();
      // Filled colored progress bar
      const fillW = val > 0 ? Math.max(12, Math.round((trackW * Math.min(100, pct)) / 100)) : 0;
      if (fillW > 0) {
        rg.fillColor = c;
        rg.roundRect(trackX, -8, fillW, 16, 8);
        rg.fill();
        rg.fillColor = new Color(255, 255, 255, 68);
        rg.roundRect(trackX + 2, 1, Math.max(4, fillW - 4), 5, 3);
        rg.fill();
      }
      panel.addChild(row);

      const nameLbl = this.createLabel(row, 'Src', -232, 0, 68, 26, 16, true);
      nameLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
      nameLbl.string = src;
      nameLbl.color = hexToColor('#F6F0E2');

      const pctLbl = this.createLabel(row, 'Pct', 184, 0, 52, 26, 16, true);
      pctLbl.horizontalAlign = Label.HorizontalAlign.RIGHT;
      pctLbl.string = `${pct}%`;
      pctLbl.color = c;

      const valLbl = this.createLabel(row, 'Val', 248, 0, 72, 24, 14, false);
      valLbl.horizontalAlign = Label.HorizontalAlign.RIGHT;
      valLbl.string = val >= 10000 ? `${(val / 1000).toFixed(1)}k` : `${Math.round(val)}`;
      valLbl.color = hexToColor('#AEB8CA');

      cursorY -= 40;
    }

    // Endless mode extra compact controls
    if (a.endless) {
      cursorY -= 12;
      const canTrain = a.trained < 10 && !a.bought && s.gold >= 100;
      this.drawDraftPillBtn(
        panel,
        'TrainBtn',
        0,
        cursorY,
        460,
        42,
        `全军训练 ${a.trained}/10 · 100金币`,
        canTrain ? new Color(40, 102, 78, 236) : new Color(46, 48, 58, 200),
        canTrain ? hexToColor('#7BE6AA') : new Color(115, 122, 134, 140),
        canTrain ? hexToColor('#EEFFF4') : new Color(160, 166, 178, 200),
        16,
        () => {
          if (canTrain && s.trainArmy()) this.showBattleStats(s);
        },
      );
      cursorY -= 50;
      this.drawDraftPillBtn(
        panel,
        'WithdrawBtn',
        0,
        cursorY,
        460,
        38,
        '撤离并结算 · 清除当前无尽存档',
        new Color(98, 36, 38, 220),
        hexToColor('#E58B8B'),
        hexToColor('#FFE2E2'),
        15,
        () => {
          s.withdraw();
          this.clearModal();
        },
      );
    }

    // Compact bottom action row: 套装加成 + 关闭
    const btnY = -panelH * 0.5 + 42;
    this.drawDraftPillBtn(
      panel,
      'SetsBtn',
      -132,
      btnY,
      232,
      46,
      '套装加成',
      new Color(74, 52, 28, 232),
      hexToColor('#DFB567'),
      hexToColor('#FFE8B0'),
      17,
      () => this.showSets(s, false),
    );
    this.drawDraftPillBtn(
      panel,
      'CloseBtn',
      132,
      btnY,
      232,
      46,
      '返回战斗',
      new Color(38, 86, 74, 236),
      hexToColor('#7CE0B8'),
      hexToColor('#EEFFF8'),
      17,
      () => this.clearModal(),
    );
  }

  private tactical(s: GameState) {
    const a = s.run!;
    if (a.mode !== 'supply') {
      this.showBattleStats(s);
      return;
    }
    this.clearModal();
    this.activeModalKind = 'stats';
    const panelH = a.endless ? 660 : 480;
    const p = this.createModalBackdrop(600, panelH, '首领已击败 · 选择补给');
    this.createLabel(p, 'War', 0, panelH * 0.5 - 92, 540, 48, 17, false).string =
      `本局击杀 ${a.kills}   ·   已获卷轴 +${a.earned}${a.forecast ? '\n' + a.forecast : ''}`;
    const startY = panelH * 0.5 - 166;
    ['修复基地 3 点', '获得100金币', '下轮免费换牌'].forEach((name, i) =>
      this.button(
        p,
        0,
        startY - i * 76,
        420,
        name,
        () => {
          s.supply(i);
          this.clearModal();
        },
        i !== 0 || s.baseHp < s.baseMaxHp,
      ),
    );
    if (a.endless) {
      this.button(p, 0, -panelH * 0.5 + 188, 420, '无尽工坊 · ' + s.gold + ' 金币', () =>
        this.workshopPanel(s),
      );
      this.button(
        p,
        0,
        -panelH * 0.5 + 116,
        420,
        '全军训练 ' + a.trained + '/10 · 100金币',
        () => {
          s.trainArmy();
          this.tactical(s);
        },
        a.trained < 10 && !a.bought && s.gold >= 100,
      );
      this.button(p, 0, -panelH * 0.5 + 48, 420, '撤离并结算 · 清除当前无尽存档', () => {
        s.withdraw();
        this.clearModal();
      });
    }
  }

  private selectHero(): void {
    this.clearModal();
    this.activeModalKind = 'menu';

    const panel = this.createModalBackdrop(684, 1140, this.selectedMenuLevel.name+' · 选择统领');

    this.button(panel,-235,418,150,this.returnToHomeOnBack?'返回首页':'返回选关',()=>this.returnToHomeOnBack?this.showHomeScreen():this.showMenuModal());
    const s=this.selectedMenuLevel.stage!;
    if(this.selectedMenuLevel.difficulty!==3&&this.selectedMenuLevel.daily===undefined){
      for(let d=0;d<3;d++){
        const open=unlocked(this.progress,s,d);
        this.button(panel,-76+d*153,418,144,(this.selectedMenuLevel.difficulty===d?'◆ ':'')+difficulties[d]+(open?'':' 锁'),()=>{
          this.selectedMenuLevel=scenario(s,d);this.selectHero();
        },open);
      }
    }
    const lvlTip = this.createLabel(
      panel,
      'LvlTip',
      0,
      332,
      620,
      54,
      16,
      false,
    );
    lvlTip.string = `${this.selectedMenuLevel.subtitle}\n${this.selectedMenuLevel.focusTip}`;
    lvlTip.color = new Color(195, 225, 255, 255);

    this.createLabel(panel, 'HeroHdr', 0, 268, 620, 32, 20, true).string = '2. 选择本局大统领（全图走位救场，其余英雄可由兵营召唤）';

    let y = 186;
    for (const hid of ConfigStore.heroIds) {
      const cfg = ConfigStore.getHero(hid);
      const selected = hid === this.selectedMenuHero;
      const card = this.createActionButton(
        panel,
        `MenuHero_${hid}`,
        0,
        y,
        626,
        106,
        '',
        selected ? new Color(32, 78, 116, 255) : new Color(26, 33, 50, 245),
        () => {
          this.selectedMenuHero = hid;
          DouyinPlatform.setStorage('last_commander', hid);
          this.selectHero();
        },
      );
      if (selected) {
        this.drawRoundedPanel(
          card.bg,
          626,
          106,
          new Color(32, 78, 116, 255),
          hexToColor(cfg.colorHex, 255),
        );
      }

      const heroSf = this.assets.heroSprites.get(cfg.sprites.idle);
      if (heroSf) {
        const spNode = createUINode('Avatar', 74, 88);
        spNode.setPosition(-262, 0, 0);
        const sp = spNode.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.spriteFrame = heroSf;
        card.node.addChild(spNode);
      }

      const wSf = this.assets.weaponSprites.get(cfg.weaponPath);
      if (wSf) {
        const wNode = createUINode('Weapon', 56, 56);
        wNode.setPosition(265, 0, 0);
        const wsp = wNode.addComponent(Sprite);
        wsp.sizeMode = Sprite.SizeMode.CUSTOM;
        wsp.spriteFrame = wSf;
        card.node.addChild(wNode);
      }

      const titleLbl = this.createLabel(card.node, 'HTitle', 12, 26, 420, 28, 19, true);
      titleLbl.string = `${cfg.title} (${cfg.aiName}) · 拦截${cfg.id === 'chatgpt' ? 5 : 3}人${selected ? '  [已选]' : ''}`;
      titleLbl.color = hexToColor(cfg.colorHex);

      const c = cfg.commanderStats;
      const dmgLbl = cfg.damageType === 'magic' ? '法伤' : '物伤';
      const descLbl = this.createLabel(card.node, 'HDesc', 12, -16, 424, 52, 13, false);
      descLbl.string = `【${cfg.commanderSkillName}】(${c.skillMpCost}蓝)：${cfg.commanderSkillDesc}\n血${c.maxHp} 蓝${c.maxMp} 攻${c.attack}(${dmgLbl}) 射程${c.range} 暴${Math.round(c.critRate * 100)}% 护甲${Math.round(c.armor * 100)}% 魔抗${Math.round(c.magicResist * 100)}%`;
      descLbl.color = new Color(220, 232, 245, 255);

      y -= 116;
    }

    this.createActionButton(
      panel,
      'StartBtn',
      0,
      -468,
      340,
      78,
      '开始防守!',
      new Color(42, 150, 96, 255),
      () => {
        const chosenHero = this.selectedMenuHero;
        const chosenLvl = this.selectedMenuLevel;
        if(chosenLvl.daily!==undefined&&chosenLvl.daily!==today()){this.archive(2);return;}
        DouyinPlatform.setStorage('last_commander', chosenHero);
        this.clearModal();
        this.cb.onStartMatch(chosenLvl, chosenHero);
      },
    );
  }

  private buildRadialFrame(anchor: Point2D, ringRadius = 70): { host: Node; cx: number; cy: number } {
    this.radialRoot.destroyAllChildren();
    // Clamp ring center cleanly inside portrait battlefield safe bounds so no medallion clips off screen
    const cx = Math.max(-248, Math.min(248, anchor.x));
    const cy = Math.max(-330, Math.min(375 - this.topSafeOffset, anchor.y));
    const host = createUINode('RadialRing', 260, 260);
    host.setPosition(cx, cy, 0);
    this.radialRoot.addChild(host);

    const g = host.addComponent(Graphics);
    // Soft translucent warm spotlight inside the ring
    g.fillColor = new Color(26, 22, 16, 46);
    g.circle(0, 0, ringRadius);
    g.fill();

    // Kingdom Rush iconic bronze/wood outer ring with crisp dark comic outline & sunlit highlight
    g.lineWidth = 10.5;
    g.strokeColor = new Color(46, 28, 16, 240);
    g.circle(0, 0, ringRadius);
    g.stroke();

    g.lineWidth = 6;
    g.strokeColor = new Color(194, 152, 98, 248);
    g.circle(0, 0, ringRadius);
    g.stroke();

    g.lineWidth = 1.6;
    g.strokeColor = new Color(248, 222, 160, 210);
    g.circle(0, 0, ringRadius - 2);
    g.stroke();

    // Subtle golden selection halo right around the tower base
    g.lineWidth = 2.2;
    g.strokeColor = new Color(255, 228, 108, 215);
    g.circle(0, 0, 29);
    g.stroke();

    return { host, cx, cy };
  }

  private createRingMedallion(
    host: Node,
    name: string,
    angleDeg: number,
    ringRadius: number,
    opts: {
      discColor: Color;
      enabled?: boolean;
      sprite?: SpriteFrame | null;
      spriteSize?: number;
      vectorIcon?: 'upgrade' | 'max' | 'sell' | 'rally' | 'squad' | 'target' | 'main' | 'back' | 'element';
      elementColor?: Color;
      badgeText: string;
      badgeCoin?: boolean;
      badgeColor?: Color;
      subTag?: string;
      onClick: () => void;
    },
  ): Node {
    const rad = (angleDeg * Math.PI) / 180;
    const x = Math.cos(rad) * ringRadius;
    const y = Math.sin(rad) * ringRadius;
    const enabled = opts.enabled ?? true;
    const btn = createUINode(name, 60, 70);
    btn.setPosition(x, y, 0);
    host.addChild(btn);

    const g = btn.addComponent(Graphics);
    // Drop shadow
    g.fillColor = new Color(18, 12, 8, 125);
    g.circle(1.6, -2.4, 27);
    g.fill();
    // Dark comic outline + antique bronze outer rim
    g.fillColor = new Color(48, 28, 16, 250);
    g.circle(0, 0, 27);
    g.fill();
    g.fillColor = enabled ? new Color(214, 174, 108, 255) : new Color(118, 112, 106, 235);
    g.circle(0, 0, 24.2);
    g.fill();
    // Colored inner medallion face
    g.fillColor = enabled ? opts.discColor : new Color(56, 58, 66, 235);
    g.circle(0, 0, 20.8);
    g.fill();
    // Soft upper highlight crescent
    g.fillColor = new Color(255, 252, 236, enabled ? 42 : 18);
    g.ellipse(0, 9, 14, 7);
    g.fill();

    if (opts.sprite) {
      const sz = opts.spriteSize ?? 35;
      const spNode = createUINode('Icon', sz, sz);
      spNode.setPosition(0, 1.5, 0);
      const sp = spNode.addComponent(Sprite);
      sp.sizeMode = Sprite.SizeMode.CUSTOM;
      sp.spriteFrame = opts.sprite;
      if (!enabled) sp.color = new Color(135, 135, 145, 215);
      btn.addChild(spNode);
    } else if (opts.vectorIcon) {
      const ig = createUINode('VecIcon', 54, 54).addComponent(Graphics);
      ig.node.setScale(0.78, 0.78, 1);
      btn.addChild(ig.node);
      const ink = new Color(42, 26, 14, 245);
      switch (opts.vectorIcon) {
        case 'upgrade': {
          // Iconic Kingdom Rush emerald green upward arrow
          const fill = enabled ? new Color(116, 224, 68, 255) : new Color(132, 140, 134, 220);
          ig.fillColor = fill;
          ig.strokeColor = ink;
          ig.lineWidth = 2.6;
          ig.moveTo(0, 18);
          ig.lineTo(15, 3);
          ig.lineTo(7, 3);
          ig.lineTo(7, -14);
          ig.lineTo(-7, -14);
          ig.lineTo(-7, 3);
          ig.lineTo(-15, 3);
          ig.close();
          ig.fill();
          ig.stroke();
          break;
        }
        case 'max': {
          // Golden star crown for max-level tower
          ig.fillColor = new Color(255, 218, 82, 255);
          ig.strokeColor = ink;
          ig.lineWidth = 2.2;
          ig.moveTo(-14, -10);
          ig.lineTo(-16, 8);
          ig.lineTo(-6, 1);
          ig.lineTo(0, 14);
          ig.lineTo(6, 1);
          ig.lineTo(16, 8);
          ig.lineTo(14, -10);
          ig.close();
          ig.fill();
          ig.stroke();
          break;
        }
        case 'sell': {
          // Iconic stacked gold coins
          const drawCoin = (cx: number, cy: number) => {
            ig.fillColor = new Color(246, 198, 56, 255);
            ig.strokeColor = ink;
            ig.lineWidth = 2;
            ig.ellipse(cx, cy, 10, 6);
            ig.fill();
            ig.stroke();
            ig.fillColor = new Color(255, 236, 134, 220);
            ig.ellipse(cx - 2, cy + 1, 5, 2.5);
            ig.fill();
          };
          drawCoin(-6, -8);
          drawCoin(-6, -2);
          drawCoin(-6, 4);
          drawCoin(7, -6);
          drawCoin(7, 0);
          break;
        }
        case 'rally': {
          // Blue/white waving rally flag on wooden pole
          ig.strokeColor = ink;
          ig.lineWidth = 4.5;
          ig.moveTo(-8, -14);
          ig.lineTo(-8, 15);
          ig.stroke();
          ig.strokeColor = new Color(238, 196, 118, 255);
          ig.lineWidth = 2;
          ig.moveTo(-8, -14);
          ig.lineTo(-8, 15);
          ig.stroke();
          ig.fillColor = new Color(72, 178, 255, 255);
          ig.strokeColor = ink;
          ig.lineWidth = 2;
          ig.moveTo(-6, 14);
          ig.lineTo(15, 10);
          ig.lineTo(10, 4);
          ig.lineTo(15, -2);
          ig.lineTo(-6, 0);
          ig.close();
          ig.fill();
          ig.stroke();
          break;
        }
        case 'squad': {
          // Knight crest shield
          ig.fillColor = new Color(86, 198, 168, 255);
          ig.strokeColor = ink;
          ig.lineWidth = 2.4;
          ig.moveTo(0, 15);
          ig.lineTo(13, 9);
          ig.lineTo(11, -5);
          ig.lineTo(0, -15);
          ig.lineTo(-11, -5);
          ig.lineTo(-13, 9);
          ig.close();
          ig.fill();
          ig.stroke();
          ig.fillColor = new Color(255, 224, 102, 240);
          ig.rect(-2, -8, 4, 17);
          ig.rect(-7, 0, 14, 4);
          ig.fill();
          break;
        }
        case 'target': {
          // Crisp targeting reticle
          ig.strokeColor = new Color(255, 232, 134, 255);
          ig.lineWidth = 2.6;
          ig.circle(0, 0, 12);
          ig.stroke();
          ig.moveTo(-17, 0);
          ig.lineTo(-7, 0);
          ig.moveTo(7, 0);
          ig.lineTo(17, 0);
          ig.moveTo(0, -17);
          ig.lineTo(0, -7);
          ig.moveTo(0, 7);
          ig.lineTo(0, 17);
          ig.stroke();
          ig.fillColor = new Color(255, 104, 86, 255);
          ig.circle(0, 0, 3.5);
          ig.fill();
          break;
        }
        case 'main': {
          // Glowing cyan prism crystal
          ig.fillColor = new Color(96, 238, 255, 255);
          ig.strokeColor = ink;
          ig.lineWidth = 2.2;
          ig.moveTo(0, 16);
          ig.lineTo(12, 0);
          ig.lineTo(0, -15);
          ig.lineTo(-12, 0);
          ig.close();
          ig.fill();
          ig.stroke();
          ig.fillColor = new Color(224, 255, 255, 220);
          ig.moveTo(0, 11);
          ig.lineTo(5, 1);
          ig.lineTo(0, -5);
          ig.lineTo(-5, 1);
          ig.close();
          ig.fill();
          break;
        }
        case 'element': {
          ig.fillColor = opts.elementColor ?? new Color(255, 160, 72, 255);
          ig.strokeColor = ink;
          ig.lineWidth = 2.4;
          ig.circle(0, 1, 15);
          ig.fill();
          ig.stroke();
          ig.fillColor = new Color(255, 255, 255, 145);
          ig.circle(-4, 6, 5);
          ig.fill();
          break;
        }
        case 'back': {
          ig.strokeColor = new Color(248, 232, 198, 255);
          ig.lineWidth = 3.2;
          ig.moveTo(8, 0);
          ig.lineTo(-9, 0);
          ig.moveTo(-2, 8);
          ig.lineTo(-10, 0);
          ig.lineTo(-2, -8);
          ig.stroke();
          break;
        }
      }
    }

    // Optional tiny short label above icon (e.g. "兵营")
    if (opts.subTag) {
      const tag = this.createLabel(btn, 'Sub', 0, 22, 60, 18, 11, true);
      tag.string = opts.subTag;
      tag.color = new Color(255, 246, 218, 255);
    }

    // Compact dark-bronze bottom price / action pill
    const pillW = Math.max(46, Math.min(62, opts.badgeText.length * 9 + (opts.badgeCoin ? 20 : 12)));
    const pillG = createUINode('Pill', pillW, 19).addComponent(Graphics);
    pillG.node.setPosition(0, -23, 0);
    pillG.fillColor = opts.badgeColor ?? new Color(56, 36, 22, 248);
    pillG.strokeColor = new Color(216, 174, 102, 235);
    pillG.lineWidth = 1.5;
    pillG.roundRect(-pillW / 2, -9.5, pillW, 19, 7);
    pillG.fill();
    pillG.stroke();
    if (opts.badgeCoin) {
      pillG.fillColor = new Color(255, 212, 68, 255);
      pillG.circle(-pillW / 2 + 8.5, 0, 4.2);
      pillG.fill();
    }
    btn.addChild(pillG.node);

    const lbl = this.createLabel(pillG.node, 'Lbl', opts.badgeCoin ? 5 : 0, 0, pillW - 6, 18, 11, true);
    lbl.string = opts.badgeText;
    lbl.color = enabled ? new Color(255, 236, 148, 255) : new Color(220, 128, 122, 235);

    btn.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
      if (enabled) opts.onClick();
    });
    return btn;
  }

  private createParchmentNote(
    title: string,
    line1: string,
    line2?: string,
  ): void {
    // Dock compact dark-bronze info bar directly above BottomDeck so it never blocks tower pads or roads
    const w = 688;
    const h = 50;
    const note = createUINode('ParchmentNote', w, h);
    note.setPosition(0, -459, 0);
    this.radialRoot.addChild(note);

    const g = note.addComponent(Graphics);
    // Drop shadow
    g.fillColor = new Color(18, 12, 8, 125);
    g.roundRect(-w / 2 + 2, -h / 2 - 3, w, h, 12);
    g.fill();
    // Dark comic outline
    g.fillColor = new Color(48, 28, 16, 250);
    g.roundRect(-w / 2, -h / 2, w, h, 12);
    g.fill();
    // Antique bronze rim
    g.fillColor = new Color(194, 152, 98, 248);
    g.roundRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6, 10);
    g.fill();
    // Dark warm inner face + subtle sunlit highlight
    g.fillColor = new Color(36, 24, 16, 246);
    g.roundRect(-w / 2 + 6, -h / 2 + 6, w - 12, h - 12, 8);
    g.fill();
    g.strokeColor = new Color(248, 222, 160, 150);
    g.lineWidth = 1.2;
    g.roundRect(-w / 2 + 6, -h / 2 + 6, w - 12, h - 12, 8);
    g.stroke();

    if (line2) {
      g.strokeColor = new Color(194, 152, 98, 120);
      g.lineWidth = 1.4;
      g.moveTo(-90, -14);
      g.lineTo(-90, 14);
      g.stroke();

      const tl = this.createLabel(note, 'NT', -215, 0, 236, 34, 16, true);
      tl.string = title;
      tl.color = hexToColor('#FFE699');
      tl.enableOutline = true;
      tl.outlineColor = new Color(28, 14, 6, 255);
      tl.outlineWidth = 2;
      tl.horizontalAlign = Label.HorizontalAlign.LEFT;

      const l1 = this.createLabel(note, 'N1', 122, 10, 420, 20, 13, false);
      l1.string = line1;
      l1.color = new Color(240, 224, 190, 255);
      l1.enableOutline = false;
      l1.horizontalAlign = Label.HorizontalAlign.RIGHT;

      const l2 = this.createLabel(note, 'N2', 122, -10, 420, 20, 13, true);
      l2.string = line2;
      l2.color = new Color(132, 232, 150, 255);
      l2.enableOutline = false;
      l2.horizontalAlign = Label.HorizontalAlign.RIGHT;
    } else {
      const tl = this.createLabel(note, 'NT', 0, 10, 640, 22, 16, true);
      tl.string = title;
      tl.color = hexToColor('#FFE699');
      tl.enableOutline = true;
      tl.outlineColor = new Color(28, 14, 6, 255);
      tl.outlineWidth = 2;

      const l1 = this.createLabel(note, 'N1', 0, -10, 640, 20, 13, false);
      l1.string = line1;
      l1.color = new Color(240, 224, 190, 255);
      l1.enableOutline = false;
    }

    note.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
    });
  }

  public showSlotBuildModal(state: GameState, slotId: string, anchor?: Point2D): void {
    const pos = anchor ?? this.radialState?.anchor ?? { x: 0, y: 0 };
    this.radialState = { kind: 'build', slotId, anchor: pos, lastGold: state.gold };
    const { host } = this.buildRadialFrame(pos, 68);

    const angles = [135, 45, -135, -45];
    const shortNames: Record<FacilityType, string> = {
      barracks: '兵营',
      prism: '光绫',
      matrix: '矩阵',
      superweapon: '超武',
    };
    const discColors: Record<FacilityType, Color> = {
      barracks: new Color(46, 98, 68, 255),
      prism: new Color(38, 92, 128, 255),
      matrix: new Color(94, 62, 132, 255),
      superweapon: new Color(138, 58, 46, 255),
    };

    ConfigStore.facilityOrder.forEach((fac, idx) => {
      const check = state.canBuildTower(slotId, fac);
      const canBuild = check.ok;
      const cost = state.price(fac);
      const facSf = this.assets.art.get('troops-' + (12 + idx)) ?? null;
      this.createRingMedallion(host, `Build_${fac}`, angles[idx], 68, {
        discColor: discColors[fac],
        enabled: canBuild,
        sprite: facSf,
        subTag: shortNames[fac],
        badgeText: `${cost}`,
        badgeCoin: true,
        onClick: () => {
          if (fac === 'matrix' && state.run) {
            this.showMatrixElementRadial(state, slotId, pos);
            return;
          }
          this.cb.onConfirmBuildFacility(slotId, fac);
        },
      });
    });
  }

  private showMatrixElementRadial(state: GameState, slotId: string, anchor: Point2D): void {
    if (!state.run) return;
    this.radialState = { kind: 'matrix', slotId, anchor, lastGold: state.gold };
    const { host } = this.buildRadialFrame(anchor, 68);
    const start = Math.floor(state.run.roll(state.run.next, Number(slotId.slice(1)) + 31) * 5);
    const angles = [140, 90, 40];
    const shortEl: Record<string, string> = {
      fire: '烈焰',
      ice: '极寒',
      electric: '雷电',
      poison: '剧毒',
      dark: '暗影',
    };
    for (let k = 0; k < 3; k++) {
      const el = ConfigStore.elementTypes[(start + k) % 5];
      const cfg = ConfigStore.elements[el];
      this.createRingMedallion(host, `El_${el}`, angles[k], 68, {
        discColor: new Color(46, 52, 74, 255),
        sprite: this.assets.art.get('element-' + el) ?? null,
        spriteSize: 40,
        vectorIcon: 'element',
        elementColor: hexToColor(cfg.colorHex),
        badgeText: shortEl[el] ?? cfg.name,
        onClick: () => {
          if (state.buildTower(slotId, 'matrix')) {
            state.getTowerAtSlot(slotId)!.element = el;
          }
          this.closeRadial();
          this.cb.onCancelMode();
        },
      });
    }
    this.createRingMedallion(host, 'BackBuild', -90, 68, {
      discColor: new Color(76, 56, 48, 255),
      vectorIcon: 'back',
      badgeText: '返回',
      onClick: () => this.showSlotBuildModal(state, slotId, anchor),
    });
    this.createParchmentNote('选择矩阵元素', '三选一 · 无暂停');
  }

  public showBarracksPickerModal(state: GameState, slotId: string, anchor?: Point2D): void {
    const pos = anchor ?? this.radialState?.anchor ?? { x: 0, y: 0 };
    this.radialState = { kind: 'barracks', slotId, anchor: pos, lastGold: state.gold };
    const { host } = this.buildRadialFrame(pos, 72);
    const available = state.getAvailableBarracksHeroes();

    if (!available.length) {
      this.createRingMedallion(host, 'PlainBarracks', 90, 72, {
        discColor: new Color(48, 102, 70, 255),
        vectorIcon: 'squad',
        badgeText: '无英雄营',
        onClick: () => {
          this.closeRadial();
          state.buildTower(slotId, 'barracks');
          this.cb.onCancelMode();
        },
      });
    } else {
      const heroAngles = available.length <= 2 ? [135, 45] : available.length === 3 ? [150, 90, 30] : [165, 115, 65, 15];
      available.forEach((hid, idx) => {
        const cfg = ConfigStore.getHero(hid);
        const sf = this.assets.heroSprites.get(cfg.sprites.idle) ?? null;
        this.createRingMedallion(host, `Hero_${hid}`, heroAngles[idx] ?? 90, 72, {
          discColor: new Color(34, 52, 82, 255),
          sprite: sf,
          badgeText: cfg.title.slice(0, 4),
          onClick: () => {
            this.closeRadial();
            this.cb.onConfirmBarracksHero(slotId, hid);
          },
        });
      });
    }

    this.createRingMedallion(host, 'BackBuild', -90, 72, {
      discColor: new Color(76, 56, 48, 255),
      vectorIcon: 'back',
      badgeText: '返回',
      onClick: () => this.showSlotBuildModal(state, slotId, pos),
    });
    this.createParchmentNote('选择驻守英雄', `费用 ${state.price('barracks')}G · 英雄自带专属士兵`);
  }

  public showTowerActionModal(state: GameState, slotId: string, anchor?: Point2D): void {
    const tower = state.getTowerAtSlot(slotId);
    if (!tower) {
      this.closeRadial();
      return;
    }
    const pos = anchor ?? this.radialState?.anchor ?? { x: 0, y: 0 };
    this.radialState = { kind: 'tower', slotId, anchor: pos, lastGold: state.gold };
    const { host } = this.buildRadialFrame(pos, 70);

    const maxLv = state.run ? 3 : 5;
    const isMax = tower.level >= maxLv;
    const upCost = isMax ? 0 : state.price(tower.facility, tower.level);
    const canUp = !isMax && state.gold >= upCost;

    // TOP (90°): Upgrade (iconic green arrow + gold price pill) or MAX crown
    this.createRingMedallion(host, 'UpgradeRing', 90, 70, {
      discColor: isMax ? new Color(118, 86, 36, 255) : new Color(46, 108, 62, 255),
      enabled: isMax ? false : canUp,
      vectorIcon: isMax ? 'max' : 'upgrade',
      badgeText: isMax ? 'MAX' : `${upCost}`,
      badgeCoin: !isMax,
      onClick: () => {
        if (!isMax && canUp) {
          this.cb.onUpgradeTower(slotId);
        }
      },
    });

    // BOTTOM (-90°): Sell (6 o'clock placement prevents accidental misclicks)
    const refund = Math.round(
      tower.totalSpent * (state.run?.has(8) ? 0.9 : state.balance.economy.sellRefundRatio),
    );
    this.createRingMedallion(host, 'SellRing', -90, 70, {
      discColor: new Color(128, 48, 44, 255),
      vectorIcon: 'sell',
      badgeText: `+${refund}`,
      badgeColor: new Color(128, 42, 34, 248),
      onClick: () => {
        this.cb.onSellTower(slotId);
      },
    });

    if (tower.guard) {
      // LEFT (180°): Rally flag (barracks) — built-in hero soldiers deploy automatically
      this.createRingMedallion(host, 'RallyRing', 180, 70, {
        discColor: new Color(36, 98, 118, 255),
        vectorIcon: 'rally',
        badgeText: '插旗',
        onClick: () => {
          this.closeRadial();
          this.cb.aim({ type: 'rally', slotId });
        },
      });
    } else if (tower.facility !== 'superweapon') {
      // RIGHT (0°): Target Priority (1-tap live cycle for prism / matrix)
      const modes = ['auto', 'front', 'heavy', 'support'] as const;
      const shortLabels = ['自动', '最前', '高血', '萨满'];
      const index = Math.max(0, modes.indexOf(tower.priority ?? 'auto'));
      this.createRingMedallion(host, 'TargetRing', 0, 70, {
        discColor: new Color(42, 78, 128, 255),
        vectorIcon: 'target',
        badgeText: shortLabels[index],
        onClick: () => {
          tower.priority = modes[(index + 1) % modes.length];
          this.showTowerActionModal(state, slotId, pos);
        },
      });
    }

    // Compact bottom-docked tower info bar
    const stat = state.towerStats(tower);
    const next = state.towerStats(tower, Math.min(maxLv, tower.level + 1));
    const nextCap = state.capacity({ ...tower, level: Math.min(maxLv, tower.level + 1) });
    const formatSquad = (squad?: typeof tower.squad): string => {
      if (!squad?.length) return '无';
      const counts = new Map<number, number>();
      for (const m of squad) counts.set(m.role, (counts.get(m.role) ?? 0) + 1);
      return Array.from(counts.entries())
        .map(([role, count]) => `${soldiers[role]}×${count}`)
        .join('·');
    };
    let title = `${ConfigStore.facilities[tower.facility].name} Lv.${tower.level}`;
    let line1 = `射程 ${Math.round(stat.range)}`;
    let line2 = isMax ? '已满级' : `升级 → 射程 ${Math.round(next.range)}`;

    if (tower.facility === 'barracks' && tower.heroId) {
      const h = ConfigStore.getHero(tower.heroId);
      const atk = Math.round(
        (tower.heroAttack ?? h.garrisonStats.attack) *
          (1 + (tower.level - 1) * state.balance.economy.towerLevelDamageBonus),
      );
      const nextAtk = Math.round(
        (tower.heroAttack ?? h.garrisonStats.attack) *
          (1 + tower.level * state.balance.economy.towerLevelDamageBonus),
      );
      title = `兵营 Lv.${tower.level} · ${h.title}`;
      line1 = `攻 ${atk} · 血 ${Math.ceil(tower.heroHp ?? h.garrisonStats.maxHp)} · 自带 ${formatSquad(tower.squad)}`;
      line2 = isMax ? '已满级' : `升级 → 攻${nextAtk} · 自动增兵(${nextCap}人口) · 范围${Math.round(next.deployment)}`;
    } else if (tower.facility === 'barracks') {
      title = `兵营 Lv.${tower.level}`;
      line1 = `自带 ${formatSquad(tower.squad)} · 驻守范围 ${Math.round(stat.deployment)}`;
      line2 = isMax ? '已满级' : `升级 → 自动增兵(${nextCap}人口) · 范围${Math.round(next.deployment)}`;
    } else if (tower.facility === 'prism') {
      const netN = tower.prismNetworkSize ?? 1;
      const actK = tower.prismActiveCount ?? 0;
      const role = tower.prismRole ?? 'idle';
      title = `光棱塔 Lv.${tower.level}`;
      line1 =
        role === 'active'
          ? `主体 ${actK}/${netN} · 倍率 x${tower.prismMultiplier.toFixed(2)}`
          : role === 'support'
            ? `充能中 · ${netN}塔联动`
            : `待机 · ${netN}塔联动`;
      line2 = isMax ? '已满级' : `升级 → 倍率 x${next.damage.toFixed(2)}`;
    } else if (tower.facility === 'matrix') {
      const el = ConfigStore.elements[tower.element ?? state.activeElement];
      const dmg = Math.round(el.baseDamage * (1 + (tower.level - 1) * state.balance.economy.towerLevelDamageBonus));
      title = `矩阵塔 Lv.${tower.level} · ${el.name}`;
      line1 = `伤害 ${dmg} · 射程 ${Math.round(stat.range)}`;
      line2 = isMax ? '已满级' : `升级 → 伤害 x${next.damage.toFixed(2)}`;
    } else if (tower.facility === 'superweapon') {
      const sw = ConfigStore.superweapons[state.activeSuperweapon];
      title = `${sw.name} Lv.${tower.level}`;
      line1 = `冷却 ${Math.round(stat.cooldown)}秒`;
      line2 = isMax ? '已满级' : `升级 → 冷却 ${Math.round(next.cooldown)}秒`;
    }

    this.createParchmentNote(title, line1, line2);
  }

  public showSettingsModal(state?: GameState): void {
    const activeState = state ?? this.latestState;
    this.clearModal();
    this.activeModalKind = 'settings';
    const panel = this.createModalBackdrop(520, 680, '画面与声音');
    const mode=this.progress.quality??'auto';
    this.button(panel,0,232,360,'特效画质 · '+({auto:'自动',high:'高',low:'精简'})[mode],()=>{
      this.progress.quality=mode==='auto'?'high':mode==='high'?'low':'auto';
      this.saveProgress();this.showSettingsModal(activeState);
    });
    if(activeState)this.button(panel,0,152,360,'战斗音效 · '+(activeState.soundOn?'开启':'关闭'),()=>{
      activeState.soundOn=!activeState.soundOn;
      DouyinPlatform.setStorage('forest-sound',activeState.soundOn);
      this.showSettingsModal(activeState);
    });

    this.createLabel(panel,'QualityHint',0,-221,454,68,16,false).string=
      '自动模式会在低帧率时精简特效与飘字。\n伤害、攻击速度与技能范围保持不变。';
    const shakeOn = activeState ? activeState.settings.screenShake : true;
    const flashOn = activeState ? activeState.settings.strongFlash : true;

    this.createActionButton(
      panel,
      'ShakeBtn',
      0,
      62,
      360,
      64,
      `镜头震动：${shakeOn ? '开启' : '关闭'}`,
      shakeOn ? new Color(42, 115, 92, 255) : new Color(64, 68, 82, 255),
      () => {
        this.cb.onToggleShake();
        this.clearModal();
      },
    );
    this.createActionButton(
      panel,
      'FlashBtn',
      0,
      -18,
      360,
      64,
      `强闪光特效：${flashOn ? '开启' : '关闭'}`,
      flashOn ? new Color(42, 115, 92, 255) : new Color(64, 68, 82, 255),
      () => {
        this.cb.onToggleFlash();
        this.clearModal();
      },
    );
    this.createActionButton(
      panel,
      'CloseBtn',
      0,
      -128,
      240,
      58,
      '返回战斗',
      new Color(55, 72, 108, 255),
      () => this.clearModal(),
    );
  }

  public showCommanderStatsModal(state: GameState): void {
    this.clearModal();
    this.activeModalKind = 'stats';

    const cmd = state.commander;
    const cfg = ConfigStore.getHero(cmd.heroId);
    const c = cfg.commanderStats;
    const prog = state.balance.heroProgression;
    const dmgLabel = cfg.damageType === 'magic' ? '法术伤害' : '物理伤害';
    const xpText =
      cmd.xpToNext > 0
        ? `${Math.floor(cmd.xp)} / ${cmd.xpToNext}`
        : '已满级';
    const statusText =
      cmd.respawnTimer > 0
        ? `复活倒计时 ${cmd.respawnTimer.toFixed(1)}s`
        : '战斗中';

    const panel = this.createModalBackdrop(
      600,
      620,
      `大统领 · ${cfg.title} (${cfg.aiName})`,
    );

    const lines = [
      `等级与经验：Lv.${cmd.level} / ${prog.maxLevel}   经验 ${xpText}   状态：${statusText}`,
      `生命值：${Math.ceil(cmd.hp)} / ${Math.round(cmd.maxHp)}   (+${c.hpRegen.toFixed(1)}/秒)`,
      `蓝量值：${Math.floor(cmd.mp)} / ${Math.round(cmd.maxMp)}   (+${c.mpRegen.toFixed(1)}/秒, 普攻+${c.mpGainOnAttack})`,
      `攻击属性：攻击力 ${Math.round(cmd.attack)} (${dmgLabel})   攻速 ${c.attackInterval.toFixed(2)}s   射程 ${Math.round(cmd.range)}`,
      `暴击属性：暴击率 ${Math.round(cmd.critRate * 100)}%   暴击伤害 ${Math.round(cmd.critDamage * 100)}%`,
      `防御与机动：物理护甲 ${Math.round(cmd.armor * 100)}%   魔法抗性 ${Math.round(cmd.magicResist * 100)}%   移速 ${c.moveSpeed}`,
      `统领主动技【${cfg.commanderSkillName}】(消耗${c.skillMpCost}蓝 / 冷却${c.skillCooldown}s / 范围${c.skillRange})：\n${cfg.commanderSkillDesc}`,
    ];

    const body = this.createLabel(panel, 'StatsBody', 0, 28, 536, 390, 17, false);
    body.string = lines.join('\n\n');
    body.color = new Color(220, 236, 255, 255);

    this.createActionButton(
      panel,
      'CloseBtn',
      0,
      -238,
      240,
      58,
      '返回战斗',
      new Color(55, 72, 108, 255),
      () => this.clearModal(),
    );
  }

  public showResultModal(state: GameState): void {
    this.clearModal();
    this.activeModalKind = 'result';

    const win = state.phase === 'victory';
    const isEndless = Boolean(state.run?.endless);
    const heroTitle = ConfigStore.getHero(state.commander.heroId).title;
    const w = 600;
    const h = win && !isEndless ? 404 : 444;
    const panel = this.createModalBackdrop(w, h, '');

    // Tier 1: Protruding ribbon banner + concise subtitle
    const bannerNode = createUINode('ResultBanner', 430, 62);
    bannerNode.setPosition(0, h * 0.5 - 8, 0);
    const bg = bannerNode.addComponent(Graphics);
    const bannerInk = new Color(46, 26, 12, 255);
    const tailCol = win && !isEndless
      ? hexToColor('#9B6416')
      : isEndless
        ? new Color(34, 68, 108, 255)
        : new Color(102, 34, 30, 255);
    const bodyCol = win && !isEndless
      ? hexToColor('#C98924')
      : isEndless
        ? new Color(52, 98, 152, 255)
        : new Color(148, 46, 40, 255);
    const trimCol = win && !isEndless
      ? hexToColor('#FFE278')
      : isEndless
        ? new Color(156, 212, 255, 255)
        : new Color(245, 168, 122, 255);
    // Forked left & right ribbon tails
    for (const d of [-1, 1]) {
      bg.fillColor = tailCol;
      bg.strokeColor = bannerInk;
      bg.lineWidth = 2.4;
      bg.moveTo(d * 145, 18);
      bg.lineTo(d * 204, 18);
      bg.lineTo(d * 188, 0);
      bg.lineTo(d * 204, -18);
      bg.lineTo(d * 145, -18);
      bg.close();
      bg.fill();
      bg.stroke();
    }
    bg.fillColor = bodyCol;
    bg.strokeColor = bannerInk;
    bg.lineWidth = 2.8;
    bg.roundRect(-162, -26, 324, 52, 12);
    bg.fill();
    bg.stroke();
    bg.strokeColor = trimCol;
    bg.lineWidth = 1.8;
    bg.roundRect(-157, -21, 314, 42, 9);
    bg.stroke();
    panel.addChild(bannerNode);

    const bannerLbl = this.createLabel(bannerNode, 'BannerTitle', 0, 1, 300, 42, 28, true);
    bannerLbl.string = isEndless ? '无尽守城 · 结算' : win ? '守卫成功！' : '防线失守';
    bannerLbl.color = hexToColor('#FFF8DC');
    bannerLbl.enableOutline = true;
    bannerLbl.outlineColor = new Color(56, 28, 8, 255);
    bannerLbl.outlineWidth = 3;

    let subText = `${state.level.name}  ·  大统领：${heroTitle}`;
    if (isEndless && state.run) {
      subText = `守住 ${state.run.completed} 波 · 历史最佳 ${state.progress.best} 波${state.baseHp <= 0 ? '' : ' · 主动撤离'}`;
    } else if (state.level.daily !== undefined && win && state.run) {
      subText += state.run.earned
        ? ' · 今日首胜'
        : state.level.daily === today()
          ? ' · 今日已领'
          : ' · 已跨日';
    }
    const subLbl = this.createLabel(panel, 'ResultSub', 0, h * 0.5 - 58, 540, 26, 15, false);
    subLbl.string = subText;
    subLbl.color = new Color(225, 212, 186, 235);

    if (win && !isEndless && state.run) {
      // 3 big golden stars with staggered smash-in pop animation
      const drawStar = (g: Graphics, outerR: number, fillCol: Color, strokeCol: Color) => {
        const innerR = outerR * 0.44;
        g.fillColor = fillCol;
        g.strokeColor = strokeCol;
        g.lineWidth = 2.4;
        for (let k = 0; k < 10; k++) {
          const ang = Math.PI * 0.5 + (k * Math.PI) / 5;
          const rad = k % 2 === 0 ? outerR : innerR;
          const sx = Math.cos(ang) * rad;
          const sy = Math.sin(ang) * rad;
          if (k === 0) g.moveTo(sx, sy);
          else g.lineTo(sx, sy);
        }
        g.close();
        g.fill();
        g.stroke();
      };
      const starSpecs: Array<[number, number, number, number]> = [
        [-82, 82, 25, 10],
        [0, 92, 31, 0],
        [82, 82, 25, -10],
      ];
      starSpecs.forEach(([sx, sy, sr, ang], idx) => {
        const earned = idx < state.run!.stars;
        const holder = createUINode(`StarSlot_${idx}`, sr * 2.5, sr * 2.5);
        holder.setPosition(sx, sy, 0);
        panel.addChild(holder);

        // Recessed socket
        const socketG = holder.addComponent(Graphics);
        drawStar(socketG, sr, new Color(54, 42, 34, 225), new Color(32, 22, 16, 240));

        if (earned) {
          const starNode = createUINode(`StarPop_${idx}`, sr * 2.6, sr * 2.6);
          starNode.angle = ang;
          starNode.setScale(0.001, 0.001, 1);
          holder.addChild(starNode);

          const sg = starNode.addComponent(Graphics);
          sg.fillColor = new Color(255, 216, 84, 58);
          sg.circle(0, 0, sr * 1.28);
          sg.fill();
          drawStar(sg, sr, hexToColor('#FFD644'), new Color(92, 50, 12, 255));
          // Sunlit inner highlight
          sg.fillColor = hexToColor('#FFF6B0');
          sg.circle(-sr * 0.14, sr * 0.14, sr * 0.24);
          sg.fill();

          this.resultStarAnims.push({
            node: starNode,
            delay: 0.14 + idx * 0.22,
            elapsed: 0,
            vibrated: false,
          });
        }
      });
    } else if (!win && !isEndless) {
      // Compact tactical breach tip box on defeat
      const tipBox = createUINode('BreachBox', 532, 76);
      tipBox.setPosition(0, 82, 0);
      const tg = tipBox.addComponent(Graphics);
      this.drawRoundedPanel(tg, 532, 76, new Color(68, 30, 28, 220), new Color(195, 96, 86, 185));
      panel.addChild(tipBox);

      const b = state.firstBreach;
      const breachText = b
        ? `首次失守：第 ${b.wave} 波 · ${HudController.LANE_NAME[b.lane] ?? b.lane} · ${b.enemyName}`
        : '基地生命归零';
      const hint =
        b?.role !== undefined
          ? counters[b.role] || '在出口补防'
          : b
            ? ({
                'swift-spider': '在漏怪路后段补群攻，切到最前排。',
                'shield-goblin': '用光绫塔打重甲，兵营留给快怪。',
                'goblin-shaman': '前段塔改为萨满优先，减少后续加速。',
                'goblin-giant': '连线光绫塔锁定高血量，留技能清护卫。',
                'goblin-grunt': '在密集路段补矩阵，统领守汇流口。',
              })[b.enemyId]
            : '';
      const effects = b?.wars?.map((i) => wars[i]?.[1]).filter(Boolean).join(' · ');
      const tipLbl = this.createLabel(tipBox, 'BreachTip', 0, 0, 504, 64, 15, false);
      tipLbl.string = [breachText, effects ? '当时强化：' + effects : '', hint].filter(Boolean).join('\n');
      tipLbl.color = new Color(255, 198, 186, 255);
    }

    // Tier 2: Prominent luminous scroll reward bar
    const rewardY = win && !isEndless ? 12 : 4;
    const rewardBar = createUINode('RewardStrip', 528, 58);
    rewardBar.setPosition(0, rewardY, 0);
    const rg = rewardBar.addComponent(Graphics);
    this.drawRoundedPanel(rg, 528, 58, new Color(72, 52, 26, 240), new Color(246, 204, 96, 240));
    // Rolled parchment scroll icon with gold end-knobs & crimson seal
    const sx = -155;
    rg.fillColor = new Color(255, 224, 108, 45);
    rg.circle(sx, 0, 24);
    rg.fill();
    rg.fillColor = hexToColor('#F4E2B6');
    rg.strokeColor = new Color(78, 46, 18, 255);
    rg.lineWidth = 2;
    rg.roundRect(sx - 15, -11, 30, 22, 4);
    rg.fill();
    rg.stroke();
    rg.fillColor = hexToColor('#E4BA58');
    rg.roundRect(sx - 18, -14, 7, 28, 3);
    rg.roundRect(sx + 11, -14, 7, 28, 3);
    rg.fill();
    rg.stroke();
    rg.fillColor = new Color(196, 48, 42, 255);
    rg.fillRect(sx - 3, -11, 6, 22);
    rg.circle(sx, 0, 4.5);
    rg.fill();
    panel.addChild(rewardBar);

    const earned = state.run?.earned ?? 0;
    const rewardTag = this.createLabel(rewardBar, 'RewardTag', -58, 0, 120, 32, 16, true);
    rewardTag.string = '本局奖励';
    rewardTag.color = hexToColor('#E6CB88');

    const rewardVal = this.createLabel(rewardBar, 'RewardVal', 92, 0, 230, 38, 24, true);
    rewardVal.string = `卷轴 +${earned}${win && state.level.daily !== undefined && earned === 0 ? '（练习）' : ''}`;
    rewardVal.color = hexToColor('#FFE26A');
    rewardVal.enableOutline = true;
    rewardVal.outlineColor = new Color(56, 30, 10, 255);
    rewardVal.outlineWidth = 2;

    // Tier 3: Compact 1x3 stat grid
    const statsY = -66;
    const statItems: Array<{ label: string; val: string; color: Color }> = [
      {
        label: isEndless ? '防守波次' : '基地生命',
        val: isEndless ? `${state.run?.completed ?? 0} 波` : `${state.baseHp}/${state.baseMaxHp}`,
        color: !isEndless && state.baseHp >= state.baseMaxHp ? hexToColor('#92F0A8') : hexToColor('#F7EFE0'),
      },
      {
        label: '消灭敌军',
        val: `${state.run?.kills ?? 0}`,
        color: hexToColor('#F7EFE0'),
      },
      {
        label: '最高连杀',
        val: `${state.bestCombo}`,
        color: hexToColor('#FFD875'),
      },
    ];
    statItems.forEach((item, idx) => {
      const card = createUINode(`StatCard_${idx}`, 166, 62);
      card.setPosition((idx - 1) * 180, statsY, 0);
      const cg = card.addComponent(Graphics);
      this.drawRoundedPanel(cg, 166, 62, new Color(26, 20, 17, 232), new Color(168, 128, 72, 135));
      panel.addChild(card);

      const kl = this.createLabel(card, 'K', 0, 14, 150, 20, 13, false);
      kl.string = item.label;
      kl.color = new Color(196, 182, 158, 230);

      const vl = this.createLabel(card, 'V', 0, -11, 150, 28, 21, true);
      vl.string = item.val;
      vl.color = item.color;
    });

    // Tier 4: Intuitive bottom action buttons
    const btnY = win && !isEndless ? -148 : -158;
    const stage = state.run?.stage ?? state.level.stage;
    const diff = state.run?.difficulty ?? state.level.difficulty ?? 0;
    const isCampaign = Boolean(
      state.run && !isEndless && state.level.daily === undefined && stage !== undefined,
    );
    const hasNextStage = win && isCampaign && stage! < 15;

    if (win) {
      this.createActionButton(
        panel,
        'NextOrMapBtn',
        -124,
        btnY,
        240,
        58,
        hasNextStage ? '下一关 ▶' : '返回大地图',
        new Color(40, 146, 88, 255),
        () => {
          this.clearModal();
          if (hasNextStage) {
            const nextStage = stage! + 1;
            const nextDiff = unlocked(this.progress, nextStage, diff) ? diff : 0;
            const nextLevel = scenario(nextStage, nextDiff);
            this.selectedMenuLevel = nextLevel;
            this.selectedMenuHero = state.commander.heroId;
            this.cb.onStartMatch(nextLevel, state.commander.heroId);
          } else {
            this.cb.onOpenMenu();
          }
        },
      );
      this.createActionButton(
        panel,
        'MenuBtn',
        102,
        btnY,
        186,
        58,
        '选关 / 换统领',
        new Color(58, 72, 108, 255),
        () => {
          this.clearModal();
          this.cb.onOpenMenu();
        },
      );
      this.createActionButton(
        panel,
        'RetryMiniBtn',
        236,
        btnY,
        54,
        58,
        '↻',
        new Color(74, 58, 46, 245),
        () => {
          this.clearModal();
          this.cb.onRetrySameCommander();
        },
      );
    } else {
      this.createActionButton(
        panel,
        'RetryBtn',
        -124,
        btnY,
        236,
        60,
        '立即重试',
        new Color(40, 146, 88, 255),
        () => {
          this.clearModal();
          this.cb.onRetrySameCommander();
        },
      );
      this.createActionButton(
        panel,
        'MenuBtn',
        124,
        btnY,
        236,
        60,
        '选关 / 换统领',
        new Color(58, 72, 108, 255),
        () => {
          this.clearModal();
          this.cb.onOpenMenu();
        },
      );
    }
  }

  private createModalBackdrop(w: number, h: number, title: string): Node {
    const dim = createUINode('ModalDim', 720, 1280);
    const dimG = dim.addComponent(Graphics);
    if(this.activeModalKind==='menu')this.picture(this.modalRoot,'world',0,0,720,1280);
    dimG.fillColor = new Color(
      15,
      12,
      8,
      this.activeModalKind === 'menu' ? 92 : this.activeModalKind === 'result' ? 208 : 155,
    );
    dimG.fillRect(-360, -640, 720, 1280);
    dim.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
    });
    this.modalRoot.addChild(dim);

    const panel = createUINode('ModalPanel', w, h);
    const pg = panel.addComponent(Graphics);
    this.drawRoundedPanel(
      pg,
      w,
      h,
      new Color(38, 30, 26, 247),
      new Color(213, 159, 80, 255),
    );
    panel.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
    });
    dim.addChild(panel);

    if (title) {
      const hdr = this.createLabel(panel, 'ModalTitle', 0, h * 0.5 - 42, w - 40, 44, 26, true);
      hdr.string = title;
      hdr.color = new Color(255, 235, 155, 255);
    }
    return panel;
  }

  private createActionButton(
    parent: Node,
    name: string,
    x: number,
    y: number,
    w: number,
    h: number,
    title: string,
    fillColor: Color,
    onClick: () => void,
    subTitle?: string,
  ): ButtonParts {
    const node = createUINode(name, w, h);
    node.setPosition(x, y, 0);
    const bg = node.addComponent(Graphics);
    this.drawRoundedPanel(
      bg,
      w,
      h,
      fillColor,
      new Color(180, 210, 255, 160),
    );
    parent.addChild(node);

    const label = this.createLabel(
      node,
      'Title',
      0,
      subTitle !== undefined ? 14 : 0,
      w - 10,
      h * 0.55,
      18,
      true,
    );
    label.string = title;

    let subLabel: Label | undefined;
    if (subTitle !== undefined) {
      subLabel = this.createLabel(
        node,
        'Sub',
        0,
        -22,
        w - 10,
        28,
        14,
        false,
      );
      subLabel.string = subTitle;
      subLabel.color = new Color(220, 235, 255, 255);
    }

    node.on(Node.EventType.TOUCH_START, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
      node.setScale(0.95, 0.95, 1);
    });
    node.on(Node.EventType.TOUCH_CANCEL, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
      node.setScale(1, 1, 1);
    });
    node.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
      node.setScale(1, 1, 1);
      DouyinPlatform.vibrateShort('light');
      onClick();
    });

    return { node, bg, label, subLabel };
  }

  private createLabel(
    parent: Node,
    name: string,
    x: number,
    y: number,
    w: number,
    h: number,
    fontSize: number,
    bold: boolean,
  ): Label {
    const node = createUINode(name, w, h);
    node.setPosition(x, y, 0);
    const lbl = node.addComponent(Label);
    lbl.fontSize = fontSize;
    lbl.lineHeight = fontSize + 5;
    lbl.isBold = bold;
    lbl.overflow = Label.Overflow.SHRINK;
    lbl.horizontalAlign = Label.HorizontalAlign.CENTER;
    lbl.verticalAlign = Label.VerticalAlign.CENTER;
    lbl.color = Color.WHITE;
    parent.addChild(node);
    return lbl;
  }

  private drawRoundedPanel(
    g: Graphics,
    w: number,
    h: number,
    fill: Color,
    stroke: Color,
  ): void {
    g.clear();
    const x=-w/2,y=-h/2;
    const box=(d:number,dy:number,color:Color)=>{
      g.fillColor=color;g.roundRect(x+d,y+d+dy,w-2*d,h-2*d,Math.min(12,h*.16));g.fill();
    };
    const bronze=stroke.r===180||stroke.r===75?new Color(191,145,77,255):stroke;
    box(0,-3,new Color(17,12,11,235));
    box(0,0,bronze);
    box(2,0,new Color(67,42,23,255));
    const night=fill.b>fill.r&&fill.r<38;
    box(4,0,night?new Color(49,42,35,fill.a):fill);
    g.lineWidth=1;g.strokeColor=new Color(255,229,166,95);
    g.roundRect(x+6,y+6,w-12,h-12,7);g.stroke();
    if(w>450&&h>300){
      for(const sx of [-1,1])for(const sy of [-1,1]){
        const a=sx*(w/2-13),b=sy*(h/2-13);
        g.fillColor=hexToColor('#EBC37B');g.moveTo(a-6,b);g.lineTo(a,b+6);g.lineTo(a+6,b);g.lineTo(a,b-6);g.close();g.fill();
      }
    }
  }
}
