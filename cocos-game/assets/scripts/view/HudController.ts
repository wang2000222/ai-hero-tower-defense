import {
  BlockInputEvents,
  Color,
  EventMouse,
  EventTouch,
  Graphics,
  Label,
  Mask,
  Node,
  Rect,
  resources,
  Sprite,
  SpriteFrame,
  UITransform,
  Vec2,
} from 'cc';
import { ConfigStore } from '../config/ConfigStore';
import {
  ElementType,
  FacilityType,
  HeroId,
  InputMode,
  LaneId,
  LevelConfig,
  Point2D,
} from '../config/GameTypes';
import {chapters,skin,counters,achievements,claim,dailyLevel,dailyRules,dailyPreviewRoles,stageElement,today,roles,workshop,family,familyCount,familyBonus,familyEffects,researchStatus,research,researchSpent,resetResearch,branches,soldiers,cards,grades,profile,scenario,unlocked,wars,difficulties,BESTIARY_MILESTONES,claimBestiaryMilestone} from '../core/Campaign';
import { GameState } from '../core/GameState';
import { DouyinPlatform } from '../platform/DouyinPlatform';
import { AmbientLifeLayer } from './AmbientLifeLayer';
import { AssetBundle, hexToColor } from './BattleRenderer';
import { OffsetGraphicsProxy } from './effects/OffsetGraphicsProxy';
import { getGlobalMaxStars, HomeLobbyController } from './HomeLobbyController';
import { createUINode } from './UiNodeUtils';
import { UIFeedbackController } from './ui/UIFeedbackController';
import {
  ProgressBarParts,
  RoundedBoxParts,
  UiSpriteCache,
} from './ui/UiSpriteCache';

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
  onExitToLobby?: () => void;
  onApplyFps?: (fps: number) => void;
  onResetSave?: () => void;
}

interface ButtonParts {
  node: Node;
  visual: Node;
  box: RoundedBoxParts;
  label: Label;
  subLabel?: Label;
  sprite?: Sprite;
}

export class HudController {
  public readonly root: Node;
  private readonly topSafeOffset: number;
  private readonly bottomSafeOffset: number;

  private topInfoLabel!: Label;
  private topBarNode!: Node;
  private bottomDeckNode!: Node;
  private topHpCapsuleBox!: RoundedBoxParts;
  private topHeartNode!: Node;
  private lastHudBaseHp = -1;
  private heartShakeTimer = 0;
  private topHpLabel!: Label;
  private topGoldLabel!: Label;
  private topWaveLabel!: Label;
  private elementBadgeLabel!: Label;
  private pauseBtn!: ButtonParts;
  private speedBtn!: ButtonParts;
  private lastSpeedFast: boolean | null = null;
  private paused = false;
  private pauseOverlay!: Node;
  private comboRoot!: Node;
  private comboBox!: RoundedBoxParts;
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
  private cmdXpBar!: ProgressBarParts;
  private cmdHpBar!: ProgressBarParts;
  private cmdMpBar!: ProgressBarParts;
  private cmdHpLabel!: Label;
  private cmdMpLabel!: Label;
  private cmdStatsHintLabel!: Label;
  private skillBtn!: ButtonParts;
  private superweaponBtn!: ButtonParts;
  private actionModeSig = '';
  private skillBtnSig = '';
  private swBtnSig = '';

  private statsBtn!: ButtonParts;
  private lanePreviewRoot: Node;
  private previewLane: LaneId | null = null;
  private techRailRoot: Node;
  private techRailSlots: {
    node: Node;
    visual: Node;
    fillSp: Sprite;
    ringSp: Sprite;
    icon: Sprite;
    label: Label;
    cdLabel: Label;
    lockNode: Node;
  }[] = [];
  private techRailSig = '';
  private toastRoot: Node;
  private activeToasts: {
    node: Node;
    box: RoundedBoxParts;
    label: Label;
    r: number;
    g: number;
    b: number;
    age: number;
    duration: number;
  }[] = [];

  private draftBubbleRoot: Node;
  private draftBubbleMode: 'none' | 'bubble' | 'peek' = 'none';
  private draftPulseRing1: Node | null = null;
  private draftPulseRing2: Node | null = null;
  private draftPeekPulseSp: Sprite | null = null;
  private draftBubbleAnimTime = 0;
  private draftPeek = false;
  private draftOpenedAt = 0;
  private draftGlowFrames: Sprite[] = [];

  private radialRoot: Node;
  private radialState: {
    kind: 'build' | 'barracks' | 'matrix' | 'tower';
    slotId: string;
    anchor: Point2D;
    lastGold: number;
    selectedFacility?: FacilityType;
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
  private mapMicroVfxGfx: Graphics | null = null;
  private mapMicroParticles: Array<{
    kind: 'mist' | 'spark' | 'smoke';
    ox: number;
    oy: number;
    x: number;
    y: number;
    vx: number;
    vy: number;
    age: number;
    life: number;
    size: number;
    phase: number;
  }> = [];
  private heroAvatarFrameCache = new Map<HeroId, SpriteFrame>();
  private dailyCountdownLabel: Label | null = null;
  private dailyCountdownAccum = 0;
  private mapAnimTime = 0;
  private bestiaryFilter: 'all' | 'normal' | 'elite' | 'boss' = 'all';

  constructor(
    parent: Node,
    private readonly assets: AssetBundle,
    private readonly cb: HudCallbacks,
  ) {
    this.topSafeOffset = DouyinPlatform.getSafeTopDesignOffset();
    this.bottomSafeOffset = DouyinPlatform.getSafeBottomDesignOffset();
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
    this.enableCharBatch(this.topBarNode);
    this.enableCharBatch(this.bottomDeckNode);
    this.action = this.createActionButton(
      this.root,
      'Tactics',
      -40,
      572 - this.topSafeOffset,
      126,
      34,
      '▶ 开波',
      new Color(34, 118, 86, 255),
      () => {
        const s = this.latestState;
        if (!s?.run) return;
        if (s.run.mode === 'ready') {
          this.triggerEarlyWave(s, -40, 526 - this.topSafeOffset);
          return;
        }
        if (s.run.used.length > 0) {
          this.showOwnedBlessingsModal(s);
        }
      },
    );
    this.action.label.fontSize = 14;

    this.lanePreviewRoot = createUINode('LanePreviewRoot', 720, 1280);
    this.root.addChild(this.lanePreviewRoot);

    this.comboRoot = createUINode('ComboBannerRoot', 380, 44);
    this.comboRoot.setPosition(0, 448 - this.topSafeOffset, 0);
    this.comboRoot.active = false;
    this.comboBox = UiSpriteCache.attachRoundedBox(
      this.comboRoot,
      324,
      38,
      new Color(38, 20, 10, 222),
      new Color(255, 212, 82, 235),
    );
    this.comboLabel = this.createLabel(this.comboRoot, 'ComboTxt', 0, 0, 360, 36, 20, true);
    this.comboLabel.color = hexToColor('#FFE982');
    this.comboLabel.enableOutline = true;
    this.comboLabel.outlineColor = new Color(36, 12, 4, 255);
    this.comboLabel.outlineWidth = 3;
    this.root.addChild(this.comboRoot);

    this.pauseOverlay = createUINode('PauseOverlay', 720, 1280);
    this.pauseOverlay.active = false;
    this.root.addChild(this.pauseOverlay);
    this.rebuildPauseOverlay();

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
        onOpenSettings: () => {
          this.returnToHomeOnBack = true;
          this.showHomeSettingsModal();
        },
        onBeginScreen: () => {
          this.clearModal();
          this.activeModalKind = 'menu';
          this.syncHudBarsVisibility();
        },
      },
    );
  }

  private buildTopBar(): void {
    const barH = 92;
    const barY = 640 - this.topSafeOffset - barH * 0.5;

    const bar = createUINode('TopBar', 704, barH);
    bar.setPosition(0, barY, 0);
    this.topBarNode = bar;
    this.attachRoundedPanel(bar, 704, barH, new Color(16, 22, 34, 228), new Color(75, 115, 175, 200));
    this.root.addChild(bar);

    // Row 1 (y = +20): Unified dark translucent rounded capsules batched in TopCapBoxes before TopCapLabels
    const rowY = 20;
    const defaultCapFill = new Color(14, 16, 22, 188);
    const defaultCapStroke = new Color(190, 160, 108, 120);
    const topCapBoxes = createUINode('TopCapBoxes', 704, barH);
    bar.addChild(topCapBoxes);
    const topCapLabels = createUINode('TopCapLabels', 704, barH);
    bar.addChild(topCapLabels);

    // 1) Base HP capsule (w=110, center x=-281)
    const hpCap = createUINode('TopHpCapsule', 110, 30);
    hpCap.setPosition(-281, rowY, 0);
    this.topHpCapsuleBox = UiSpriteCache.attachRoundedBox(hpCap, 110, 30, defaultCapFill, defaultCapStroke);
    topCapBoxes.addChild(hpCap);

    this.topHeartNode = createUINode('TopHeartIcon', 24, 24);
    this.topHeartNode.setPosition(-35, 0, 0);
    const heartCol = new Color(242, 64, 78, 255);
    const hLeft = createUINode('HL', 10, 10);
    hLeft.setPosition(-3.6, 2.2, 0);
    UiSpriteCache.attachCircle(hLeft, heartCol);
    this.topHeartNode.addChild(hLeft);
    const hRight = createUINode('HR', 10, 10);
    hRight.setPosition(3.6, 2.2, 0);
    UiSpriteCache.attachCircle(hRight, heartCol);
    this.topHeartNode.addChild(hRight);
    const hTip = createUINode('HT', 11.5, 11.5);
    hTip.setPosition(0, -1.6, 0);
    hTip.angle = 45;
    UiSpriteCache.attachSolid(hTip, heartCol);
    this.topHeartNode.addChild(hTip);
    hpCap.addChild(this.topHeartNode);

    this.topInfoLabel = this.createLabel(bar, 'TopInfo', -160, rowY, 20, 20, 12, false);
    this.topInfoLabel.node.active = false;
    this.topHpLabel = this.createLabel(topCapLabels, 'TopHp', -281 + 12, rowY, 74, 28, 18, true);
    this.topHpLabel.horizontalAlign = Label.HorizontalAlign.CENTER;
    this.topHpLabel.color = new Color(255, 174, 182, 255);

    // 2) Gold capsule (w=106, center x=-165)
    const goldCap = createUINode('TopGoldCapsule', 106, 30);
    goldCap.setPosition(-165, rowY, 0);
    UiSpriteCache.attachRoundedBox(goldCap, 106, 30, defaultCapFill, defaultCapStroke);
    const coinDisk = createUINode('CoinDisk', 16, 16);
    coinDisk.setPosition(-33, 0, 0);
    UiSpriteCache.attachCircle(coinDisk, new Color(245, 186, 44, 255));
    goldCap.addChild(coinDisk);
    const coinInner = createUINode('CoinRim', 12, 12);
    coinInner.setPosition(-33, 0, 0);
    const coinRimSp = coinInner.addComponent(Sprite);
    coinRimSp.sizeMode = Sprite.SizeMode.CUSTOM;
    coinRimSp.spriteFrame = UiSpriteCache.ring;
    coinRimSp.color = hexToColor('#FFF3B0');
    goldCap.addChild(coinInner);
    topCapBoxes.addChild(goldCap);

    this.topGoldLabel = this.createLabel(topCapLabels, 'TopGold', -165 + 12, rowY, 68, 28, 18, true);
    this.topGoldLabel.horizontalAlign = Label.HorizontalAlign.CENTER;
    this.topGoldLabel.color = hexToColor('#FFE066');

    // 3) Wave capsule (w=124, center x=-42)
    const waveCap = createUINode('TopWaveCapsule', 124, 30);
    waveCap.setPosition(-42, rowY, 0);
    UiSpriteCache.attachRoundedBox(waveCap, 124, 30, defaultCapFill, defaultCapStroke);
    const skullHead = createUINode('SkullHead', 13, 13);
    skullHead.setPosition(-42, 1.8, 0);
    UiSpriteCache.attachCircle(skullHead, new Color(224, 92, 74, 255));
    waveCap.addChild(skullHead);
    const skullJaw = createUINode('SkullJaw', 8.4, 4.5);
    skullJaw.setPosition(-42, -4.2, 0);
    UiSpriteCache.attachSolid(skullJaw, new Color(224, 92, 74, 255));
    waveCap.addChild(skullJaw);
    for (const ex of [-44.3, -39.7]) {
      const eye = createUINode('Eye', 3.2, 3.2);
      eye.setPosition(ex, 1.8, 0);
      UiSpriteCache.attachCircle(eye, new Color(22, 16, 14, 240));
      waveCap.addChild(eye);
    }
    topCapBoxes.addChild(waveCap);

    this.topWaveLabel = this.createLabel(topCapLabels, 'TopWave', -42 + 12, rowY, 86, 28, 16, true);
    this.topWaveLabel.horizontalAlign = Label.HorizontalAlign.CENTER;
    this.topWaveLabel.color = hexToColor('#F4ECDC');

    // Row 2 (y = -20): Highlighted next-wave pill
    const pill = createUINode('NextWavePill', 222, 28);
    pill.setPosition(-220, -20, 0);
    UiSpriteCache.attachRoundedBox(pill, 222, 28, new Color(36, 30, 22, 215), new Color(235, 184, 86, 170));
    topCapBoxes.addChild(pill);

    this.elementBadgeLabel = this.createLabel(topCapLabels, 'ElBadge', -220, -20, 208, 26, 14, true);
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
    const cgSpecs: Array<[number, number, number, string]> = [
      [-7.75, -2.5, 9, '#9BE8FF'],
      [0, 0, 14, '#FFE07A'],
      [7.75, -1.5, 11, '#7CE8A4'],
    ];
    for (const [bx, by, bh, hex] of cgSpecs) {
      const col = createUINode('BarCol', 4.5, bh);
      col.setPosition(bx, by, 0);
      UiSpriteCache.attachSolid(col, hexToColor(hex));
      barGlyph.addChild(col);
    }
    this.statsBtn.visual.addChild(barGlyph);
    barGlyph.setSiblingIndex(Math.max(0, this.statsBtn.visual.children.length - 2));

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
      () => {
        this.cb.onToggleSpeed();
        this.syncSpeedButtonVisual(this.latestState);
      },
      undefined,
      58,
      68,
    );
    this.speedBtn.label.fontSize = 17;
    const settingsBtn = this.createActionButton(
      bar,
      'SettingsBtn',
      242,
      0,
      58,
      54,
      '设置',
      new Color(52, 62, 82, 255),
      () => this.showSettingsModal(),
    );
    settingsBtn.label.fontSize = 15;
    const menuBtn = this.createActionButton(
      bar,
      'MenuBtn',
      306,
      0,
      58,
      54,
      '选关',
      new Color(66, 52, 92, 255),
      () => this.cb.onOpenMenu(),
    );
    menuBtn.label.fontSize = 15;

    // Group right-side top-bar control labels into one trailing layer so all 5 button boxes batch together
    topCapLabels.setSiblingIndex(bar.children.length - 1);
    for (const [b, bx, by] of [
      [this.statsBtn, 58, -11],
      [this.pauseBtn, 120, 0],
      [this.speedBtn, 180, 0],
      [settingsBtn, 242, 0],
      [menuBtn, 306, 0],
    ] as const) {
      b.label.node.removeFromParent();
      b.label.node.setPosition(bx, by, 0);
      topCapLabels.addChild(b.label.node);
    }
  }

  private syncSpeedButtonVisual(state: GameState | null): void {
    if (!state || !this.speedBtn) return;
    const fast = state.settings.speedMultiplier > 1;
    this.speedBtn.label.string = `${state.settings.speedMultiplier}x`;
    if (this.lastSpeedFast === fast) return;
    this.lastSpeedFast = fast;
    this.speedBtn.label.color = fast ? hexToColor('#FFF8DF') : Color.WHITE;
    this.updateRoundedPanelBox(
      this.speedBtn.box,
      54,
      54,
      fast ? new Color(176, 118, 22, 255) : new Color(42, 74, 120, 255),
      fast ? hexToColor('#FFE066') : new Color(180, 210, 255, 160),
    );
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
    const show = this.paused && !this.isModalOpen();
    if (show) {
      this.rebuildPauseOverlay();
    }
    this.pauseOverlay.active = show;
    this.pauseBtn.label.string = this.paused ? '▶' : '⏸';
    this.updateRoundedPanelBox(
      this.pauseBtn.box,
      54,
      54,
      this.paused ? new Color(172, 114, 24, 255) : new Color(48, 58, 80, 255),
      this.paused ? hexToColor('#FFE066') : new Color(180, 210, 255, 160),
    );
  }

  private rebuildPauseOverlay(): void {
    if (!this.pauseOverlay || !this.pauseOverlay.isValid) return;
    this.pauseOverlay.destroyAllChildren();

    const scrim = createUINode('PauseScrim', 720, 1280);
    scrim.addComponent(BlockInputEvents);
    const dimFill = createUINode('DimFill', 720, 1280);
    UiSpriteCache.attachSolid(dimFill, new Color(8, 12, 20, 158));
    scrim.addChild(dimFill);
    scrim.on(Node.EventType.TOUCH_START, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
    });
    scrim.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
    });
    this.pauseOverlay.addChild(scrim);

    const panelW = 476;
    const panelH = 468;
    const panel = createUINode('PausePanel', panelW, panelH);
    this.attachWarmSubCard(panel, panelW, panelH, new Color(38, 28, 22, 248), hexToColor('#E4B45E'));
    panel.on(Node.EventType.TOUCH_START, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
    });
    panel.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
    });
    scrim.addChild(panel);

    const title = this.createLabel(panel, 'PauseTitle', 0, panelH * 0.5 - 42, 420, 40, 26, true);
    title.string = '游戏已暂停';
    title.color = hexToColor('#FFF0BD');

    const sub = this.createLabel(panel, 'PauseSub', 0, panelH * 0.5 - 76, 420, 24, 15, false);
    const s = this.latestState;
    sub.string = s ? `${s.level.name}  ·  ${s.run?.label ?? `第 ${s.currentWave} 波`}` : '战略休整中';
    sub.color = hexToColor('#D8C29F');

    const soundOn = s ? s.soundOn : DouyinPlatform.getStorage('forest-sound', true);

    this.createActionButton(
      panel,
      'PauseResumeBtn',
      0,
      82,
      344,
      58,
      '▶ 继续战斗',
      new Color(36, 126, 84, 255),
      () => this.setPaused(false),
    );
    this.createActionButton(
      panel,
      'PauseRestartBtn',
      0,
      8,
      344,
      58,
      '↻ 重新开始本关',
      new Color(148, 86, 26, 255),
      () => {
        this.setPaused(false);
        this.clearModal();
        this.cb.onRetrySameCommander();
      },
    );
    this.createActionButton(
      panel,
      'PauseSoundBtn',
      0,
      -66,
      344,
      58,
      `战斗音效：${soundOn ? '开启' : '关闭'}`,
      soundOn ? new Color(36, 88, 114, 255) : new Color(68, 56, 56, 245),
      () => {
        const next = !soundOn;
        DouyinPlatform.setStorage('forest-sound', next);
        if (this.latestState) this.latestState.soundOn = next;
        if (next) this.assets.play('tower', 0.35);
        this.rebuildPauseOverlay();
      },
    );
    this.createActionButton(
      panel,
      'PauseMenuBtn',
      0,
      -140,
      344,
      58,
      '返回选关',
      new Color(74, 54, 96, 255),
      () => {
        this.setPaused(false);
        this.clearModal();
        this.cb.onOpenMenu();
      },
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
    this.toastRoot.active = true;
    for (let i = this.activeToasts.length - 1; i >= 0; i--) {
      const existing = this.activeToasts[i];
      if (!existing.node.isValid || Math.abs(existing.node.position.y - y) < 42) {
        if (existing.node.isValid) existing.node.destroy();
        this.activeToasts.splice(i, 1);
      }
    }
    const w = Math.max(156, text.length * 15 + 34);
    const h = 34;
    const node = createUINode('HudToast', w, h);
    const clampedX = Math.max(-340 + w * 0.5, Math.min(340 - w * 0.5, x));
    node.setPosition(clampedX, y, 0);
    const c = hexToColor(hexColor);
    const box = UiSpriteCache.attachRoundedBox(
      node,
      w,
      h,
      new Color(18, 16, 12, 224),
      new Color(c.r, c.g, c.b, 240),
    );

    const label = this.createLabel(node, 'Txt', 0, 0, w - 16, h - 4, 16, true);
    label.string = text;
    label.color = new Color(c.r, c.g, c.b, 255);
    label.enableOutline = true;
    label.outlineColor = new Color(16, 10, 4, 255);
    label.outlineWidth = 2;

    this.toastRoot.addChild(node);
    this.activeToasts.push({
      node,
      box,
      label,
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
    this.attachWarmSubCard(
      card,
      w,
      h,
      new Color(24, 28, 42, 238),
      isReady ? hexToColor('#FFD866') : hexToColor('#E57373'),
      true,
    );
    // Small diamond pointer toward banner
    const tipX = Math.max(-w * 0.5 + 24, Math.min(w * 0.5 - 24, banner.node.position.x - bx));
    const tip = createUINode('Tip', 10, 10);
    tip.setPosition(tipX, h * 0.5 + 1, 0);
    tip.angle = 45;
    UiSpriteCache.attachSolid(tip, isReady ? hexToColor('#FFD866') : hexToColor('#E57373'));
    card.addChild(tip);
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

    // Batch TechRail strictly by texture: Bg/Rim/Lock (UiSpriteCache) -> Icons (icons3) -> Labels
    const bgLayer = createUINode('TechBgLayer', 198, 118);
    this.techRailRoot.addChild(bgLayer);
    const iconLayer = createUINode('TechIconLayer', 198, 118);
    this.techRailRoot.addChild(iconLayer);
    const lockLayer = createUINode('TechLockLayer', 198, 118);
    this.techRailRoot.addChild(lockLayer);
    const labelLayer = createUINode('TechLabelLayer', 198, 118);
    this.techRailRoot.addChild(labelLayer);

    for (let i = 0; i < 3; i++) {
      const sx = xs[i];
      // Unscaled hit container matches full bottom deck height so edge taps never drop to TOUCH_CANCEL
      const node = createUINode('TechSlot' + i, 62, 114);
      node.setPosition(sx, 0, 0);
      const visual = createUINode('Visual', 62, 114);
      visual.setPosition(sx, 0, 0);
      bgLayer.addChild(visual);

      const bgNode = createUINode('Bg', 48, 48);
      bgNode.setPosition(0, 10, 0);
      const { fill: fillSp } = UiSpriteCache.attachCircle(bgNode, new Color(24, 28, 38, 155));
      visual.addChild(bgNode);

      const rimNode = createUINode('Rim', 50, 50);
      rimNode.setPosition(0, 10, 0);
      const ringSp = rimNode.addComponent(Sprite);
      ringSp.sizeMode = Sprite.SizeMode.CUSTOM;
      ringSp.spriteFrame = UiSpriteCache.ring;
      ringSp.color = new Color(130, 138, 152, 100);
      visual.addChild(rimNode);

      const iconNode = createUINode('Icon_' + i, 32, 32);
      iconNode.setPosition(sx, 10, 0);
      const icon = iconNode.addComponent(Sprite);
      icon.sizeMode = Sprite.SizeMode.CUSTOM;
      const sf = this.assets.art.get(icons[i]);
      if (sf) icon.spriteFrame = sf;
      iconLayer.addChild(iconNode);

      const cdLabel = this.createLabel(labelLayer, 'Cd_' + i, sx, 10, 48, 24, 15, true);
      cdLabel.string = '';
      cdLabel.color = hexToColor('#FFF8DF');
      cdLabel.enableOutline = true;
      cdLabel.outlineColor = new Color(10, 10, 14, 255);
      cdLabel.outlineWidth = 3;

      const label = this.createLabel(labelLayer, 'Name_' + i, sx, -28, 56, 20, 12, true);
      label.string = names[i];
      label.color = hexToColor('#F4E8CC');
      label.enableOutline = true;
      label.outlineColor = new Color(16, 12, 8, 255);
      label.outlineWidth = 2;

      const lockNode = createUINode('Lock_' + i, 16, 16);
      lockNode.setPosition(sx + 17, 26, 0);
      UiSpriteCache.attachCircle(lockNode, new Color(24, 28, 36, 225));
      const lockShackle = createUINode('LS', 8, 8);
      lockShackle.setPosition(0, 2, 0);
      const lss = lockShackle.addComponent(Sprite);
      lss.sizeMode = Sprite.SizeMode.CUSTOM;
      lss.spriteFrame = UiSpriteCache.ring;
      lss.color = new Color(175, 182, 196, 200);
      lockNode.addChild(lockShackle);
      const lockBody = createUINode('LB', 7.2, 5.6);
      lockBody.setPosition(0, -2, 0);
      UiSpriteCache.attachSolid(lockBody, new Color(195, 202, 214, 220));
      lockNode.addChild(lockBody);
      lockLayer.addChild(lockNode);

      node.on(Node.EventType.TOUCH_START, (ev: { propagationStopped?: boolean }) => {
        ev.propagationStopped = true;
        visual.setScale(0.92, 0.92, 1);
        iconNode.setScale(0.92, 0.92, 1);
      });
      node.on(Node.EventType.TOUCH_CANCEL, (ev: { propagationStopped?: boolean }) => {
        ev.propagationStopped = true;
        visual.setScale(1, 1, 1);
        iconNode.setScale(1, 1, 1);
      });
      node.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
        ev.propagationStopped = true;
        visual.setScale(1, 1, 1);
        iconNode.setScale(1, 1, 1);
        const s = this.latestState;
        if (!s) return;
        const unlockedTech = !!s.progress?.tech?.[i];
        if (!unlockedTech) {
          DouyinPlatform.vibrateShort('light');
          if (s.soundOn) this.assets.play('tower', 0.25);
          this.showHudToast(`请先在【科技研究院】解锁「${names[i]}」`, 0, -456, '#FFE49E');
          return;
        }
        if (!s.run) return;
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
      this.techRailSlots.push({ node, visual, fillSp, ringSp, icon, label, cdLabel, lockNode });
    }
    this.enableCharBatch(this.techRailRoot);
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

      slot.fillSp.color = aiming
        ? new Color(46, 114, 156, 240)
        : ready
          ? new Color(34, 42, 62, 232)
          : new Color(24, 28, 38, unlockedTech ? 205 : 155);
      slot.ringSp.color = aiming
        ? hexToColor('#FFF3A8')
        : ready
          ? hexToColor(rims[i])
          : new Color(130, 138, 152, unlockedTech ? 150 : 100);
      slot.ringSp.node.setScale(aiming ? 1.06 : 1, aiming ? 1.06 : 1, 1);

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

      slot.lockNode.active = !unlockedTech;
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
    const deckY = -640 + deckH * 0.5 + 8 + this.bottomSafeOffset * 0.65;

    const deck = createUINode('BottomDeck', 708, deckH);
    deck.setPosition(0, deckY, 0);
    this.bottomDeckNode = deck;
    this.attachRoundedPanel(deck, 708, deckH, new Color(15, 20, 32, 235), new Color(75, 110, 165, 210));
    this.root.addChild(deck);

    // Left (x = -236, w = 216, h = 118): Compact Commander Card
    const cmdCard = createUINode('CmdInfoCard', 216, 118);
    cmdCard.setPosition(-236, 0, 0);
    this.attachRoundedPanel(cmdCard, 216, 118, new Color(24, 34, 54, 245), new Color(85, 130, 195, 180));
    cmdCard.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
      if (this.latestState) {
        this.showCommanderStatsModal(this.latestState);
      }
    });
    deck.addChild(cmdCard);

    const avatarFrame = createUINode('CmdAvatarFrame', 64, 76);
    avatarFrame.setPosition(-68, 4, 0);
    UiSpriteCache.attachRoundedBox(
      avatarFrame,
      64,
      76,
      new Color(14, 18, 28, 238),
      new Color(148, 176, 218, 165),
    );
    cmdCard.addChild(avatarFrame);

    const barNode = createUINode('CmdBars', 216, 118);
    barNode.setPosition(0, 0, 0);
    cmdCard.addChild(barNode);
    this.cmdXpBar = UiSpriteCache.attachProgressBar(
      barNode,
      'CmdXpBar',
      -68,
      -31,
      58,
      3.5,
      new Color(12, 16, 24, 235),
      new Color(248, 206, 72, 255),
    );

    this.cmdHpBar = UiSpriteCache.attachProgressBar(
      barNode,
      'CmdHpBar',
      34,
      13,
      122,
      13,
      new Color(11, 15, 22, 242),
      new Color(56, 192, 112, 255),
      new Color(58, 76, 104, 155),
    );

    this.cmdMpBar = UiSpriteCache.attachProgressBar(
      barNode,
      'CmdMpBar',
      34,
      -7,
      122,
      13,
      new Color(11, 15, 22, 242),
      new Color(48, 138, 228, 255),
      new Color(58, 76, 104, 155),
    );

    const lvBadge = createUINode('CmdLvBadge', 34, 15);
    lvBadge.setPosition(-49, -20, 0);
    UiSpriteCache.attachRoundedBox(
      lvBadge,
      34,
      15,
      new Color(18, 16, 14, 240),
      new Color(238, 194, 86, 225),
    );
    cmdCard.addChild(lvBadge);

    const avatarNode = createUINode('CmdAvatar', 54, 62);
    avatarNode.setPosition(-68, 8, 0);
    this.cmdAvatarSprite = avatarNode.addComponent(Sprite);
    this.cmdAvatarSprite.sizeMode = Sprite.SizeMode.CUSTOM;
    cmdCard.addChild(avatarNode);

    this.cmdLvLabel = this.createLabel(cmdCard, 'CmdLv', -49, -20, 32, 14, 10, true);
    this.cmdLvLabel.color = hexToColor('#FFE680');
    this.cmdLvLabel.string = 'Lv.1';

    this.cmdTitleLabel = this.createLabel(cmdCard, 'CmdTitle', 34, 34, 126, 24, 15, true);
    this.cmdTitleLabel.string = '大统领';
    this.cmdTitleLabel.enableOutline = true;
    this.cmdTitleLabel.outlineColor = new Color(8, 14, 24, 248);
    this.cmdTitleLabel.outlineWidth = 2.2;
    this.cmdTitleLabel.enableShadow = true;
    this.cmdTitleLabel.shadowColor = new Color(4, 8, 16, 225);
    this.cmdTitleLabel.shadowOffset = new Vec2(0, -1.5);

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

    // Right (x = 286, w = 116, h = 118): Compact Superweapon (toast hint when unbuilt or cooling down)
    this.superweaponBtn = this.createActionButton(
      deck,
      'SuperBtn',
      286,
      0,
      116,
      118,
      '超武',
      new Color(120, 42, 48, 255),
      () => {
        const s = this.latestState;
        if (!s) return;
        if (!s.hasSuperweaponFacility()) {
          this.showHudToast('需在场内建造超级武器后激活', 0, -456, '#FFE49E');
          return;
        }
        if (s.superweaponCooldown > 0) {
          this.showHudToast(`超级武器冷却中（剩余 ${Math.ceil(s.superweaponCooldown)}秒）`, 0, -456, '#FBBF24');
          return;
        }
        this.cb.onCastSuperweapon();
      },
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
      btn.visual.getChildByName('Gilt')?.destroy();
      const gilt = this.framed(btn.visual,icon,0,22,42);
      gilt.setSiblingIndex(Math.max(0, btn.visual.children.length - 3));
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
      }else if(this.draftBubbleMode!=='none'||this.draftPeek){
        this.draftPeek=false;
        this.clearDraftBubble();
      }
      if(a.mode==='ready'){
        this.action.node.active=true;
        this.action.label.string='▶ 开波 '+Math.max(1,Math.ceil(state.readyAt-state.elapsedTime))+'秒';
        if (this.actionModeSig !== 'ready') {
          this.actionModeSig = 'ready';
          this.updateRoundedPanelBox(this.action.box,126,34,new Color(32,124,84,255),new Color(132,235,172,255));
        }
      }else if(a.used.length>0){
        // Top entry strictly for reviewing owned blessings (no duplicate unclaimed "+ 战场赐福"!)
        this.action.node.active=true;
        this.action.label.string=`✦ 已选赐福(${a.used.length})`;
        if (this.actionModeSig !== 'used') {
          this.actionModeSig = 'used';
          this.updateRoundedPanelBox(this.action.box,126,34,new Color(68,48,28,242),new Color(224,182,92,240));
        }
      }else{
        this.action.node.active=false;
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

    this.syncSpeedButtonVisual(state);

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
    if (downed) {
      this.cmdTitleLabel.color = new Color(255, 148, 148, 255);
    } else {
      const tc = hexToColor(cmdCfg.colorHex);
      this.cmdTitleLabel.color = new Color(
        Math.round(tc.r * 0.35 + 236 * 0.65),
        Math.round(tc.g * 0.35 + 247 * 0.65),
        Math.round(tc.b * 0.35 + 255 * 0.65),
        255,
      );
    }

    const hpRatio = Math.max(0, Math.min(1, cmd.hp / Math.max(1, cmd.maxHp)));
    const mpRatio = Math.max(0, Math.min(1, cmd.mp / Math.max(1, cmd.maxMp)));
    const xpRatio =
      cmd.xpToNext > 0
        ? Math.max(0, Math.min(1, cmd.xp / Math.max(1, cmd.xpToNext)))
        : 1;
    this.cmdXpBar.setRatio(xpRatio);
    this.cmdHpBar.setRatio(hpRatio);
    this.cmdMpBar.setRatio(mpRatio);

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
    const skillSig = `${cmd.heroId}:${aiming ? 1 : 0}:${canCast ? 1 : 0}`;
    if (this.skillBtnSig !== skillSig) {
      this.skillBtnSig = skillSig;
      this.updateRoundedPanelBox(
        this.skillBtn.box,
        132,
        118,
        aiming
          ? new Color(54, 132, 185, 255)
          : !canCast
            ? new Color(34, 42, 56, 230)
            : new Color(36, 90, 148, 255),
        hexToColor(cmdCfg.colorHex, canCast ? 240 : 100),
      );
    }

    const hasSw = state.hasSuperweaponFacility();
    const swCd = state.superweaponCooldown;
    this.superweaponBtn.label.string = hasSw ? swCfg.name : '超级武器';
    this.superweaponBtn.subLabel!.string = !hasSw
      ? '需先建造'
      : swCd > 0
        ? `${swCd.toFixed(1)}s`
        : '点击释放';
    this.superweaponBtn.visual.setScale(hasSw ? 1 : 0.88, hasSw ? 1 : 0.88, 1);
    const swSig = `${state.activeSuperweapon}:${hasSw ? 1 : 0}:${swCd <= 0 ? 1 : 0}`;
    if (this.swBtnSig !== swSig) {
      this.swBtnSig = swSig;
      this.updateRoundedPanelBox(
        this.superweaponBtn.box,
        116,
        118,
        hasSw && swCd <= 0
          ? new Color(175, 48, 52, 255)
          : new Color(40, 32, 38, hasSw ? 225 : 165),
        hexToColor(swCfg.colorHex, hasSw && swCd <= 0 ? 255 : 85),
      );
    }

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
        else if (rs.kind === 'build') this.showSlotBuildModal(state, rs.slotId, rs.anchor, rs.selectedFacility);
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
    this.draftPulseRing1 = null;
    this.draftPulseRing2 = null;
    this.draftPeekPulseSp = null;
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

      for (const idx of [1, 2] as const) {
        const ringNode = createUINode(`DraftPulse${idx}`, 82, 82);
        ringNode.setPosition(bx, by + 8, 0);
        const rsp = ringNode.addComponent(Sprite);
        rsp.sizeMode = Sprite.SizeMode.CUSTOM;
        rsp.spriteFrame = UiSpriteCache.ring;
        rsp.color = new Color(255, 224, 96, 180);
        this.draftBubbleRoot.addChild(ringNode);
        if (idx === 1) this.draftPulseRing1 = ringNode;
        else this.draftPulseRing2 = ringNode;
      }

      const btn = createUINode('DraftBubbleBtn', 108, 122);
      btn.setPosition(bx, by, 0);
      const shadow = createUINode('Shadow', 86, 86);
      shadow.setPosition(0, 4, 0);
      UiSpriteCache.attachCircle(shadow, new Color(10, 8, 6, 150));
      btn.addChild(shadow);

      const rimDisk = createUINode('RimDisk', 80, 80);
      rimDisk.setPosition(0, 8, 0);
      UiSpriteCache.attachCircle(rimDisk, hexToColor('#4B2B10'));
      btn.addChild(rimDisk);

      const goldFace = createUINode('Face', 70, 70);
      goldFace.setPosition(0, 8, 0);
      UiSpriteCache.attachCircle(goldFace, new Color(156, 98, 22, 245));
      btn.addChild(goldFace);

      const outerRing = createUINode('OuterRing', 78, 78);
      outerRing.setPosition(0, 8, 0);
      const ors = outerRing.addComponent(Sprite);
      ors.sizeMode = Sprite.SizeMode.CUSTOM;
      ors.spriteFrame = UiSpriteCache.ring;
      ors.color = hexToColor('#FFE066');
      btn.addChild(outerRing);

      const pillNode = createUINode('LabelPill', 98, 27);
      pillNode.setPosition(0, -40.5, 0);
      UiSpriteCache.attachRoundedBox(pillNode, 98, 27, new Color(22, 18, 14, 232), hexToColor('#FFD75E'));
      btn.addChild(pillNode);
      this.draftBubbleRoot.addChild(btn);

      // Red notification dot at top-right (placed before Icon so UiSpriteCache sprites batch together)
      const dot = createUINode('RedDot', 26, 26);
      dot.setPosition(28, 34, 0);
      UiSpriteCache.attachCircle(dot, new Color(230, 48, 48, 255));
      const dotRim = createUINode('DotRim', 26, 26);
      const drs = dotRim.addComponent(Sprite);
      drs.sizeMode = Sprite.SizeMode.CUSTOM;
      drs.spriteFrame = UiSpriteCache.ring;
      drs.color = hexToColor('#FFF8DF');
      dot.addChild(dotRim);
      btn.addChild(dot);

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

      const dotLbl = this.createLabel(btn, 'Bang', 28, 34, 20, 20, 15, true);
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
    const pulseNode = createUINode('DraftPeekPulse', 526, 56);
    pulseNode.setPosition(0, py, 0);
    const psp = pulseNode.addComponent(Sprite);
    psp.sizeMode = Sprite.SizeMode.CUSTOM;
    psp.type = Sprite.Type.SLICED;
    psp.spriteFrame = UiSpriteCache.border9;
    psp.color = new Color(255, 224, 102, 120);
    this.draftBubbleRoot.addChild(pulseNode);
    this.draftPeekPulseSp = psp;

    const bar = createUINode('DraftPeekReturn', 516, 48);
    bar.setPosition(0, py, 0);
    UiSpriteCache.attachRoundedBox(bar, 516, 48, new Color(28, 34, 52, 232), hexToColor('#FFE066'), new Color(10, 12, 18, 145));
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
    for (const child of [...this.modalRoot.children]) {
      child.active = false;
      child.removeFromParent();
      child.destroy();
    }
    this.modalRoot.destroyAllChildren();
    this.activeModalKind = 'none';
    this.lobby?.resetViewState();
    this.assets.releaseEnemyPreviews?.();
    this.mapPulseGfx = null;
    this.mapPulseCenter = null;
    this.mapMarkerNode = null;
    this.mapAmbientLife = null;
    this.mapMicroVfxGfx = null;
    this.mapMicroParticles = [];
    this.dailyCountdownLabel = null;
    this.draftGlowFrames = [];
    this.resultStarAnims = [];
    this.syncHudBarsVisibility();
  }

  public isFullscreenLobby(): boolean {
    return this.activeModalKind === 'menu';
  }

  private syncHudBarsVisibility(): void {
    const inLobby = this.activeModalKind === 'menu';
    if (this.topBarNode?.isValid) this.topBarNode.active = !inLobby;
    if (this.bottomDeckNode?.isValid) this.bottomDeckNode.active = !inLobby;
    if (inLobby && this.techRailRoot?.isValid) this.techRailRoot.active = false;
    if (inLobby && this.action?.node?.isValid) this.action.node.active = false;
  }

  public isModalOpen(): boolean {
    return this.activeModalKind !== 'none';
  }

  public showHomeScreen(): void {
    this.setPaused(false);
    this.draftPeek = false;
    this.clearDraftBubble();
    this.closeLanePreview();
    this.cb.onExitToLobby?.();
    this.assets.releaseWorldCovers?.(true);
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
    this.lobby.showHeroHall(!this.returnToHomeOnBack);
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
        UiSpriteCache.updateRoundedBox(
          this.topHpCapsuleBox,
          new Color(14, 16, 22, 188),
          new Color(190, 160, 108, 120),
        );
      } else {
        const sc = 1 + 0.42 * Math.sin(p * Math.PI) * (0.65 + 0.35 * p);
        const jx = Math.sin(p * Math.PI * 7) * 4.5 * p;
        this.topHeartNode.setScale(sc, sc, 1);
        this.topHeartNode.setPosition(-35 + jx, 0, 0);
        UiSpriteCache.updateRoundedBox(
          this.topHpCapsuleBox,
          new Color(56, 16, 20, Math.round(188 + 40 * p)),
          new Color(255, 86, 94, Math.round(155 + 100 * p)),
        );
      }
    }

    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - stepDt);
      if (this.comboTimer === 0 || modalOpen) {
        this.comboRoot.active = false;
      } else {
        this.comboRoot.active = true;
        const alpha = this.comboTimer < 0.45 ? this.comboTimer / 0.45 : 1;
        this.comboBox.bg.color = new Color(38, 20, 10, Math.round(alpha * 222));
        if (this.comboBox.border) {
          this.comboBox.border.color = new Color(255, 212, 82, Math.round(alpha * 235));
        }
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
      t.box.bg.color = new Color(18, 16, 12, Math.round(alpha * 224));
      if (t.box.border) {
        t.box.border.color = new Color(t.r, t.g, t.b, Math.round(alpha * 240));
      }
    }

    if (this.draftBubbleRoot.active) {
      if (this.draftBubbleMode === 'bubble') {
        const rings = [this.draftPulseRing1, this.draftPulseRing2];
        for (let i = 0; i < 2; i++) {
          const rn = rings[i];
          if (!rn || !rn.isValid) continue;
          const t = (this.draftBubbleAnimTime * 0.95 + i * 0.5) % 1;
          const sc = (39 + t * 24) / 40;
          rn.setScale(sc, sc, 1);
          const sp = rn.getComponent(Sprite);
          if (sp) sp.color = new Color(255, i === 0 ? 224 : 242, i === 0 ? 96 : 165, Math.round((1 - t) * (i === 0 ? 205 : 145)));
        }
      } else if (this.draftBubbleMode === 'peek' && this.draftPeekPulseSp && this.draftPeekPulseSp.isValid) {
        const pulse = 0.5 + 0.5 * Math.sin(this.draftBubbleAnimTime * 3.8);
        this.draftPeekPulseSp.node.setScale(1 + pulse * 0.015, 1 + pulse * 0.06, 1);
        this.draftPeekPulseSp.color = new Color(255, 224, 102, Math.round(70 + pulse * 120));
      }
    }

    if (this.draftGlowFrames.length > 0) {
      const pulse = 0.5 + 0.5 * Math.sin(this.draftBubbleAnimTime * 4.2);
      const a = Math.round(125 + pulse * 125);
      for (const sp of this.draftGlowFrames) {
        if (!sp.isValid) continue;
        sp.color = new Color(255, 214, 72, a);
        sp.node.setScale(1 + pulse * 0.008, 1 + pulse * 0.018, 1);
      }
    }

    if (
      this.mapPulseGfx &&
      this.mapPulseGfx.isValid &&
      this.mapPulseCenter
    ) {
      this.mapAnimTime += stepDt;
      const t = (this.mapAnimTime * 0.92) % 1;
      const g = this.mapPulseGfx;
      g.clear();
      const footY = this.mapPulseCenter.y - 24;
      // 2.5D grounded perspective breathing pulse rings beneath the current stage crest
      g.lineWidth = 3.0;
      g.strokeColor = new Color(255, 218, 102, Math.round((1 - t) * (1 - t) * 215));
      g.ellipse(this.mapPulseCenter.x, footY, 34 + t * 32, 12 + t * 11);
      g.stroke();
      const t2 = (this.mapAnimTime * 0.92 + 0.5) % 1;
      g.lineWidth = 1.8;
      g.strokeColor = new Color(255, 240, 165, Math.round((1 - t2) * (1 - t2) * 150));
      g.ellipse(this.mapPulseCenter.x, footY, 34 + t2 * 32, 12 + t2 * 11);
      g.stroke();
      if (this.mapMarkerNode && this.mapMarkerNode.isValid) {
        this.mapMarkerNode.setPosition(
          this.mapPulseCenter.x,
          this.mapPulseCenter.y + 68 + Math.sin(this.mapAnimTime * 2.8) * 2.6,
          0,
        );
      }
    }

    if (this.mapMicroVfxGfx && this.mapMicroVfxGfx.isValid && this.mapMicroParticles.length > 0) {
      this.tickMapMicroVfx(stepDt);
    }

    if (this.dailyCountdownLabel && this.dailyCountdownLabel.isValid) {
      this.dailyCountdownAccum += stepDt;
      if (this.dailyCountdownAccum >= 0.5) {
        this.dailyCountdownAccum = 0;
        this.dailyCountdownLabel.string = this.formatDailyCountdown();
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
    const sf=this.assets.art.get(key);
    if(sf){
      sp.spriteFrame=sf;
    }else if(this.assets.ensureArtLoaded){
      void this.assets.ensureArtLoaded(key).then((loaded)=>{
        if(loaded&&node.isValid)sp.spriteFrame=loaded;
      });
    }
    parent.addChild(node);
    return node;
  }
  private framed(parent:Node,key:string,x:number,y:number,size:number,edge='#DDB468'){
    const plate=createUINode('Gilt',size+6,size+6);
    parent.addChild(plate);plate.setPosition(x,y,0);
    UiSpriteCache.attachRoundedBox(plate,size+6,size+6,hexToColor('#39261B'),hexToColor(edge),new Color(20,15,12,210));
    this.picture(plate,key,0,0,size);
    return plate;
  }
  private inset(bar:ButtonParts,width:number,key:number|string,size:number,edge='#DDB468'){
    const host=bar.visual??bar.node;
    this.framed(host,String(key),-width/2+size/2+16,0,size,edge);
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
    UiSpriteCache.attachRoundedBox(node, w, h, fillColor, hexToColor(borderHex), new Color(16, 10, 8, 130));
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

  private static readonly ELEMENT_META: Record<ElementType, { label: string; color: string; artKey: string }> = {
    fire: { label: '火', color: '#FF8A4C', artKey: 'element-fire' },
    ice: { label: '冰', color: '#78DCFF', artKey: 'element-ice' },
    electric: { label: '雷', color: '#9CC8FF', artKey: 'element-electric' },
    poison: { label: '毒', color: '#7BE86B', artKey: 'element-poison' },
    dark: { label: '暗', color: '#C78BFF', artKey: 'element-dark' },
  };

  private getHeroBustSpriteFrame(heroId: HeroId): SpriteFrame | null {
    const heroCfg = ConfigStore.getHero(heroId);
    const baseSf = this.assets.heroSprites.get(heroCfg.sprites.idle);
    return UiSpriteCache.getCircularHeroAvatar(heroId, baseSf);
  }

  private addCircularHeroAvatar(
    parent: Node,
    heroId: HeroId,
    x: number,
    y: number,
    diameter: number,
    rimHex: string,
  ): Node {
    const wrap = createUINode('HeroCircleAvatar', diameter + 8, diameter + 8);
    wrap.setPosition(x, y, 0);
    parent.addChild(wrap);

    const bgNode = createUINode('AvatarBg', diameter, diameter);
    UiSpriteCache.attachCircle(bgNode, new Color(18, 22, 36, 245));
    wrap.addChild(bgNode);

    const bustSf = this.getHeroBustSpriteFrame(heroId);
    if (bustSf) {
      const imgNode = createUINode('AvatarBust', diameter - 2, diameter - 2);
      const sp = imgNode.addComponent(Sprite);
      sp.sizeMode = Sprite.SizeMode.CUSTOM;
      sp.spriteFrame = bustSf;
      wrap.addChild(imgNode);
    }

    const outerDark = createUINode('AvatarRimDark', diameter + 4, diameter + 4);
    const ods = outerDark.addComponent(Sprite);
    ods.sizeMode = Sprite.SizeMode.CUSTOM;
    ods.spriteFrame = UiSpriteCache.ring;
    ods.color = hexToColor('#3B2210');
    wrap.addChild(outerDark);

    const rimNode = createUINode('AvatarRim', diameter + 1, diameter + 1);
    const rs = rimNode.addComponent(Sprite);
    rs.sizeMode = Sprite.SizeMode.CUSTOM;
    rs.spriteFrame = UiSpriteCache.ring;
    rs.color = hexToColor(rimHex);
    wrap.addChild(rimNode);
    return wrap;
  }

  private drawHomeHouseIcon(g: Graphics): void {
    // Clear medieval fantasy cottage / castle gate icon (replaces gold coin bag)
    // Warm roof eaves
    g.fillColor = hexToColor('#D95B38');
    g.moveTo(0, 15);
    g.lineTo(-16, 2);
    g.lineTo(16, 2);
    g.close();
    g.fill();
    g.lineWidth = 1.6;
    g.strokeColor = hexToColor('#FFE7A8');
    g.moveTo(-17, 2);
    g.lineTo(0, 16);
    g.lineTo(17, 2);
    g.stroke();
    // Stone cottage body
    g.fillColor = hexToColor('#F2E0BD');
    g.roundRect(-11, -13, 22, 16, 2);
    g.fill();
    g.lineWidth = 1.4;
    g.strokeColor = hexToColor('#5A381D');
    g.roundRect(-11, -13, 22, 16, 2);
    g.stroke();
    // Warm wooden arched castle doorway
    g.fillColor = hexToColor('#7A421E');
    g.roundRect(-4.5, -13, 9, 10.5, 4);
    g.fill();
    g.fillColor = hexToColor('#FFD776');
    g.circle(2.2, -8, 1.1);
    g.fill();
  }

  private drawSpeakerIcon(g: Graphics, soundOn: boolean): void {
    const mainCol = soundOn ? hexToColor('#FFF2C6') : hexToColor('#A8A29C');
    // Speaker body + flared cone
    g.fillColor = mainCol;
    g.roundRect(-12, -4.5, 5.5, 9, 1.5);
    g.fill();
    g.moveTo(-7, -4.5);
    g.lineTo(0.5, -10);
    g.lineTo(0.5, 10);
    g.lineTo(-7, 4.5);
    g.close();
    g.fill();
    if (soundOn) {
      const a0 = -0.78;
      const a1 = 0.78;
      g.lineWidth = 2.2;
      g.strokeColor = hexToColor('#88F2BE');
      g.moveTo(0.5 + Math.cos(a0) * 6.0, Math.sin(a0) * 6.0);
      g.arc(0.5, 0, 6.0, a0, a1, false);
      g.stroke();
      g.lineWidth = 2.0;
      g.strokeColor = new Color(136, 242, 190, 210);
      g.moveTo(0.5 + Math.cos(a0) * 10.2, Math.sin(a0) * 10.2);
      g.arc(0.5, 0, 10.2, a0, a1, false);
      g.stroke();
    } else {
      g.lineWidth = 2.5;
      g.strokeColor = hexToColor('#FF6E6E');
      g.moveTo(4.5, -5.5);
      g.lineTo(12, 5.5);
      g.moveTo(12, -5.5);
      g.lineTo(4.5, 5.5);
      g.stroke();
    }
  }

  private drawMiniElementGlyph(g: Graphics, el: ElementType, cx: number, cy: number): void {
    g.clear();
    if (el === 'fire') {
      g.fillColor = hexToColor('#FF8A4C');
      g.moveTo(cx, cy + 9);
      g.quadraticCurveTo(cx + 8, cy + 1, cx + 5, cy - 5);
      g.quadraticCurveTo(cx, cy - 9, cx - 5, cy - 5);
      g.quadraticCurveTo(cx - 8, cy + 1, cx, cy + 9);
      g.close();
      g.fill();
      g.fillColor = hexToColor('#FFE885');
      g.circle(cx, cy - 2, 3.0);
      g.fill();
    } else if (el === 'ice') {
      g.lineWidth = 2.0;
      g.strokeColor = hexToColor('#8CE8FF');
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI) / 3;
        g.moveTo(cx - Math.cos(a) * 8, cy - Math.sin(a) * 8);
        g.lineTo(cx + Math.cos(a) * 8, cy + Math.sin(a) * 8);
      }
      g.stroke();
      g.fillColor = Color.WHITE;
      g.circle(cx, cy, 2.2);
      g.fill();
    } else if (el === 'electric') {
      g.fillColor = hexToColor('#FFE870');
      g.moveTo(cx + 2, cy + 9);
      g.lineTo(cx - 6, cy + 0.5);
      g.lineTo(cx - 0.5, cy + 0.5);
      g.lineTo(cx - 2.5, cy - 9);
      g.lineTo(cx + 6, cy - 0.5);
      g.lineTo(cx + 0.5, cy - 0.5);
      g.close();
      g.fill();
    } else if (el === 'poison') {
      g.fillColor = hexToColor('#7BE86B');
      g.moveTo(cx, cy + 8.5);
      g.quadraticCurveTo(cx + 7.5, cy - 1, cx, cy - 8);
      g.quadraticCurveTo(cx - 7.5, cy - 1, cx, cy + 8.5);
      g.close();
      g.fill();
      g.fillColor = hexToColor('#D8FFC8');
      g.circle(cx - 2, cy - 1.5, 1.8);
      g.fill();
    } else {
      g.fillColor = hexToColor('#C78BFF');
      g.circle(cx, cy, 7.2);
      g.fill();
      g.fillColor = new Color(22, 20, 28, 255);
      g.circle(cx + 3.2, cy + 1.5, 5.6);
      g.fill();
    }
  }

  private buildCompactSoundToggle(
    parent: Node,
    x: number,
    y: number,
    soundOn: boolean,
    onClick: () => void,
  ): Node {
    const btn = createUINode('TopSoundToggle', 48, 48);
    btn.setPosition(x, y, 0);
    const g = btn.addComponent(Graphics);
    // Ground shadow + circular antique-bronze toggle
    g.fillColor = new Color(14, 10, 8, 150);
    g.circle(0, -2, 22);
    g.fill();
    g.fillColor = soundOn ? new Color(28, 66, 52, 236) : new Color(54, 42, 42, 232);
    g.circle(0, 0, 21);
    g.fill();
    g.fillColor = new Color(255, 255, 255, 28);
    g.ellipse(0, 9, 12, 5.5);
    g.fill();
    g.lineWidth = 2.2;
    g.strokeColor = hexToColor(soundOn ? '#80E6B4' : '#B8A69A');
    g.circle(0, 0, 21);
    g.stroke();
    this.drawSpeakerIcon(g, soundOn);
    parent.addChild(btn);

    btn.on(Node.EventType.TOUCH_START, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      btn.setScale(0.9, 0.9, 1);
    });
    btn.on(Node.EventType.TOUCH_CANCEL, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      btn.setScale(1, 1, 1);
    });
    btn.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      btn.setScale(1, 1, 1);
      onClick();
    });
    return btn;
  }

  private buildMapMedal(
    parent: Node,
    x: number,
    y: number,
    label: string,
    opts: {
      artKey?: string;
      heroId?: HeroId;
      customIcon?: 'home';
      rimHex?: string;
      bgHex?: string;
      badge?: string;
      badgeHex?: string;
      compact?: boolean;
      onClick: () => void;
    },
  ): Node {
    const rim = opts.rimHex ?? '#F0C56A';
    const bg = opts.bgHex ?? '#2B211A';
    const compact = opts.compact ?? true;
    const outerR = compact ? 25 : 31;
    const innerR = outerR - 3;
    const pillW = compact ? 84 : 96;
    const pillH = compact ? 24 : 27;
    const pillY = compact ? -29 : -35;
    const circleY = compact ? 8 : 10;

    const node = createUINode('Medal_' + label, pillW + 8, compact ? 78 : 96);
    node.setPosition(x, y, 0);
    const circleWrap = createUINode('MCircle', outerR * 2 + 4, outerR * 2 + 4);
    circleWrap.setPosition(0, circleY, 0);
    UiSpriteCache.attachCircle(circleWrap, hexToColor(bg), hexToColor(rim));
    node.addChild(circleWrap);

    const plateBox = createUINode('MPlate', pillW, pillH);
    plateBox.setPosition(0, pillY + pillH * 0.5, 0);
    UiSpriteCache.attachRoundedBox(
      plateBox,
      pillW,
      pillH,
      new Color(16, 11, 8, 246),
      hexToColor(rim),
      new Color(8, 5, 4, 195),
    );
    node.addChild(plateBox);
    parent.addChild(node);

    // Center artwork: HD circular hero bust, custom crisp vector icon, or art tile
    if (opts.heroId) {
      this.addCircularHeroAvatar(node, opts.heroId, 0, circleY, innerR * 2, rim);
    } else if (opts.customIcon === 'home') {
      const iconNode = createUINode('MCustomIcon', 36, 36);
      iconNode.setPosition(0, circleY, 0);
      this.drawHomeHouseIcon(iconNode.addComponent(Graphics));
      node.addChild(iconNode);
    } else if (opts.artKey) {
      const sf = this.assets.art.get(opts.artKey);
      if (sf) {
        const sz = compact ? 32 : 40;
        const iconNode = createUINode('MIcon', sz, sz);
        iconNode.setPosition(0, circleY, 0);
        const sp = iconNode.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.spriteFrame = sf;
        node.addChild(iconNode);
      }
    }

    const lbl = this.createLabel(
      node,
      'MLbl',
      0,
      pillY + pillH * 0.5,
      pillW - 4,
      pillH - 2,
      compact ? 12 : 14,
      true,
    );
    lbl.string = label;
    lbl.color = hexToColor('#FFF4CC');
    lbl.enableOutline = true;
    lbl.outlineColor = hexToColor('#120905');
    lbl.outlineWidth = 2.6;

    if (opts.badge) {
      const bw = Math.max(26, Math.min(48, opts.badge.length * 11 + 12));
      const bNode = createUINode('MBadge', bw, 20);
      bNode.setPosition(outerR - 3, circleY + outerR - 4, 0);
      UiSpriteCache.attachRoundedBox(
        bNode,
        bw,
        20,
        hexToColor(opts.badgeHex ?? '#E53935'),
        hexToColor('#FFF2C8'),
      );
      const bl = this.createLabel(bNode, 'BTxt', 0, 0, bw - 4, 18, 11, true);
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

  private drawDashedRoadSegment(
    g: Graphics,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    dashLen: number,
    gapLen: number,
  ): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;
    const ux = dx / len;
    const uy = dy / len;
    let distTraveled = 6;
    while (distTraveled < len - 6) {
      const segEnd = Math.min(len - 6, distTraveled + dashLen);
      g.moveTo(x1 + ux * distTraveled, y1 + uy * distTraveled);
      g.lineTo(x1 + ux * segEnd, y1 + uy * segEnd);
      distTraveled += dashLen + gapLen;
    }
  }

  private drawStageShieldNode(
    g: Graphics,
    stageNum: number,
    mode: 'cleared' | 'active' | 'locked',
    isBoss: boolean,
    isElite: boolean,
  ): { shieldH: number; labelOffsetY: number } {
    const scale = isBoss ? 1.24 : mode === 'active' ? 1.12 : mode === 'cleared' ? 0.98 : 0.78;
    const w = 24 * scale;
    const topY = 20 * scale;
    const midY = -3 * scale;
    const botY = -24 * scale;
    const alpha = mode === 'locked' && !isBoss ? 204 : 255;

    // 1. Grounded 2.5D elliptical shadow beneath the staked crest
    g.fillColor = new Color(14, 9, 5, mode === 'locked' ? 92 : 126);
    g.ellipse(0, botY - 3, w * 1.08, 7.5 * scale);
    g.fill();
    // Tiny planted wooden/bronze banner stake touching the road
    g.fillColor = new Color(66, 40, 20, alpha);
    g.roundRect(-2.6 * scale, botY - 5, 5.2 * scale, 8 * scale, 1.5);
    g.fill();

    // Helper for heraldic kite/heater shield polygon
    const traceShield = (inset: number, dy = 0) => {
      const sw = Math.max(4, w - inset);
      const syTop = topY - inset * 0.75 + dy;
      const syMid = midY + dy;
      const syBot = botY + inset * 0.95 + dy;
      g.moveTo(-sw, syTop - 4 * scale);
      g.quadraticCurveTo(0, syTop + 5.5 * scale, sw, syTop - 4 * scale);
      g.lineTo(sw * 0.92, syMid);
      g.quadraticCurveTo(sw * 0.6, (syMid + syBot) * 0.52, 0, syBot);
      g.quadraticCurveTo(-sw * 0.6, (syMid + syBot) * 0.52, -sw * 0.92, syMid);
      g.close();
    };

    // Boss crossed twin blades behind shield
    if (isBoss) {
      const bladeCol = mode === 'locked' ? new Color(168, 152, 134, 220) : hexToColor('#F2E4C8');
      const hiltCol = hexToColor('#D89B38');
      g.lineWidth = 4.2;
      g.strokeColor = hexToColor('#2B140C');
      g.moveTo(-w * 1.18, topY + 11);
      g.lineTo(w * 1.05, botY + 3);
      g.moveTo(w * 1.18, topY + 11);
      g.lineTo(-w * 1.05, botY + 3);
      g.stroke();
      g.lineWidth = 2.4;
      g.strokeColor = bladeCol;
      g.moveTo(-w * 1.12, topY + 10);
      g.lineTo(w * 0.96, botY + 4);
      g.moveTo(w * 1.12, topY + 10);
      g.lineTo(-w * 0.96, botY + 4);
      g.stroke();
      // Pommels
      g.fillColor = hiltCol;
      g.circle(-w * 1.14, topY + 10, 3.2);
      g.circle(w * 1.14, topY + 10, 3.2);
      g.fill();
    }

    // Active stage side pennant wings (planted war-banner silhouette)
    if (mode === 'active') {
      g.fillColor = hexToColor('#A82812');
      g.moveTo(-w * 0.96, topY - 4);
      g.lineTo(-w * 1.38, topY - 1);
      g.lineTo(-w * 1.2, topY - 11);
      g.lineTo(-w * 0.92, topY - 13);
      g.close();
      g.fill();
      g.moveTo(w * 0.96, topY - 4);
      g.lineTo(w * 1.38, topY - 1);
      g.lineTo(w * 1.2, topY - 11);
      g.lineTo(w * 0.92, topY - 13);
      g.close();
      g.fill();
    }

    // 2. Shield outer cast rim + metallic bezel + dark trim + rich core fill
    const outerRim = isBoss
      ? '#E8AE40'
      : mode === 'active'
        ? '#FFF09E'
        : mode === 'cleared'
          ? '#F6CE62'
          : '#8D8377';
    const bodyCol = isBoss
      ? mode === 'locked'
        ? '#5C1E1E'
        : '#B52018'
      : mode === 'active'
        ? '#C83A18'
        : mode === 'cleared'
          ? '#1F8A64'
          : '#4E473E';

    g.fillColor = new Color(34, 20, 12, alpha);
    traceShield(-2.6, -1.6);
    g.fill();

    const rc = hexToColor(outerRim);
    g.fillColor = new Color(rc.r, rc.g, rc.b, alpha);
    traceShield(0, 0);
    g.fill();

    g.fillColor = new Color(56, 33, 18, alpha);
    traceShield(3.0 * scale, 0);
    g.fill();

    const bc = hexToColor(bodyCol);
    g.fillColor = new Color(bc.r, bc.g, bc.b, alpha);
    traceShield(4.6 * scale, 0);
    g.fill();

    // Subtle upper glossy bevel sheen
    g.fillColor = new Color(255, 255, 255, mode === 'active' ? 56 : mode === 'cleared' ? 42 : 18);
    g.ellipse(0, topY * 0.45, w * 0.56, 5.2 * scale);
    g.fill();

    // 3. Boss Skull Crown (Stage 15) or Elite Dark-Gold Chevron (Stages 5 & 10)
    if (isBoss) {
      const skY = topY + 7;
      g.fillColor = hexToColor('#30160C');
      g.circle(0, skY, 10.5);
      g.fill();
      g.fillColor = hexToColor('#F4E5C2');
      g.circle(0, skY + 1, 8.2);
      g.roundRect(-4.5, skY - 7.5, 9, 5.5, 1.5);
      g.fill();
      // Eye sockets & nose
      g.fillColor = hexToColor('#38100C');
      g.circle(-3.0, skY + 1.4, 2.2);
      g.circle(3.0, skY + 1.4, 2.2);
      g.fill();
      g.fillColor = hexToColor('#FF5238');
      g.circle(-3.0, skY + 1.4, 1.0);
      g.circle(3.0, skY + 1.4, 1.0);
      g.fill();
    } else if (isElite) {
      // Miniature dark-gold winged chevron accent on top of stages 5 & 10
      g.fillColor = hexToColor(mode === 'locked' ? '#9C8356' : '#FFD45E');
      g.moveTo(0, topY + 7 * scale);
      g.lineTo(-9 * scale, topY + 1 * scale);
      g.lineTo(0, topY + 3.2 * scale);
      g.lineTo(9 * scale, topY + 1 * scale);
      g.close();
      g.fill();
    }

    // 4. Miniature engraved padlock at bottom of locked normal stages
    if (mode === 'locked' && !isBoss) {
      const ly = botY + 7.5 * scale;
      g.lineWidth = 1.5;
      g.strokeColor = new Color(214, 202, 184, 210);
      g.arc(0, ly + 2.8, 3.0, 0, Math.PI, false);
      g.stroke();
      g.fillColor = new Color(204, 190, 170, 220);
      g.roundRect(-4.2, ly - 3.2, 8.4, 6.2, 1.5);
      g.fill();
      g.fillColor = new Color(56, 46, 38, 230);
      g.circle(0, ly - 0.3, 1.1);
      g.fill();
    }

    return {
      shieldH: topY - botY,
      labelOffsetY: mode === 'locked' && !isBoss ? 3.5 : 1.5,
    };
  }

  private initMapMicroVfx(parent: Node): void {
    const vfxNode = createUINode('MapMicroVfx', 720, 1280);
    this.mapMicroVfxGfx = vfxNode.addComponent(Graphics);
    parent.addChild(vfxNode);

    this.mapMicroParticles = [];
    // 1. Waterfall base white mist puffs (px≈815, py≈1135 -> x=+264, y=-229)
    for (let i = 0; i < 14; i++) {
      const life = 1.8 + (i % 5) * 0.32;
      this.mapMicroParticles.push({
        kind: 'mist',
        ox: 262 + ((i * 23) % 66) - 33,
        oy: -234 + ((i * 11) % 18) - 9,
        x: 0,
        y: 0,
        vx: ((i % 2 === 0 ? 1 : -1) * (4 + (i % 4) * 2.2)),
        vy: 10 + (i % 4) * 3.5,
        age: (i / 14) * life,
        life,
        size: 11 + (i % 4) * 4.5,
        phase: i * 0.85,
      });
    }
    // 2. Orc camp bonfire sparks (front campfire (+234,+246) & inner bonfire (+244,+358))
    const fires: Array<[number, number]> = [
      [234, 246],
      [244, 358],
    ];
    for (let i = 0; i < 10; i++) {
      const [fx, fy] = fires[i % fires.length];
      const life = 1.35 + (i % 4) * 0.28;
      this.mapMicroParticles.push({
        kind: 'spark',
        ox: fx + ((i * 7) % 14) - 7,
        oy: fy + 2,
        x: 0,
        y: 0,
        vx: 4 + (i % 3) * 2.5,
        vy: 24 + (i % 4) * 6,
        age: (i / 10) * life,
        life,
        size: 1.6 + (i % 3) * 0.55,
        phase: i * 1.1,
      });
    }
    // 3. Mountaintop dark fortress chimney/brazier smoke ((-38,+583) & (+103,+574))
    const chimneys: Array<[number, number]> = [
      [-38, 583],
      [103, 574],
    ];
    for (let i = 0; i < 10; i++) {
      const [cx, cy] = chimneys[i % chimneys.length];
      const life = 2.6 + (i % 4) * 0.4;
      this.mapMicroParticles.push({
        kind: 'smoke',
        ox: cx + ((i * 5) % 8) - 4,
        oy: cy,
        x: 0,
        y: 0,
        vx: 10 + (i % 3) * 3.5,
        vy: 13 + (i % 3) * 3.2,
        age: (i / 10) * life,
        life,
        size: 6 + (i % 4) * 2.4,
        phase: i * 0.9,
      });
    }
    this.tickMapMicroVfx(0);
  }

  private tickMapMicroVfx(dt: number): void {
    const g = this.mapMicroVfxGfx;
    if (!g || !g.isValid) return;
    g.clear();
    for (let i = 0; i < this.mapMicroParticles.length; i++) {
      const p = this.mapMicroParticles[i];
      p.age += dt;
      if (p.age >= p.life) p.age -= p.life;
      const u = p.age / p.life;
      const fadeIn = Math.min(1, u / 0.22);
      const fadeOut = Math.min(1, (1 - u) / 0.35);
      const env = fadeIn * fadeOut;
      if (env <= 0.02) continue;

      const px = p.ox + p.vx * p.age + Math.sin(this.mapAnimTime * 2.1 + p.phase) * (p.kind === 'spark' ? 5 : 4);
      const py = p.oy + p.vy * p.age;

      if (p.kind === 'mist') {
        const r = p.size * (0.75 + u * 0.75);
        g.fillColor = new Color(240, 250, 255, Math.round(env * 52));
        g.ellipse(px, py, r * 1.35, r * 0.78);
        g.fill();
      } else if (p.kind === 'spark') {
        const twinkle = 0.65 + 0.35 * Math.sin(this.mapAnimTime * 11 + p.phase);
        g.fillColor = new Color(255, 165, 58, Math.round(env * twinkle * 115));
        g.circle(px, py, p.size * 2.1);
        g.fill();
        g.fillColor = new Color(255, 232, 145, Math.round(env * twinkle * 235));
        g.circle(px, py, p.size);
        g.fill();
      } else {
        const r = p.size * (0.65 + u * 1.15);
        g.fillColor = new Color(68, 76, 92, Math.round(env * 46));
        g.circle(px, py, r);
        g.fill();
      }
    }
  }

  public showMenuModal(){
    this.draftPeek = false;
    this.clearDraftBubble();
    this.clearModal();
    this.activeModalKind = 'menu';
    this.syncHudBarsVisibility();
    this.returnToHomeOnBack = false;
    const f=this.progress;
    const p=this.picture(this.modalRoot,'world',0,0,720,1280);
    p.on(Node.EventType.TOUCH_END,(e:{propagationStopped:boolean})=>{e.propagationStopped=true;});

    // Subtle landmark micro-atmosphere (waterfall mist, orc bonfires, dark-castle chimney smoke)
    this.initMapMicroVfx(p);
    this.mapAmbientLife = new AmbientLifeLayer(p, 'forest', 'MapAmbientLife');

    // 1. Streamlined Floating Top Bar (single world-select entry + top-right compact speaker toggle)
    const topY = 580 - this.topSafeOffset * 0.45;
    const totalStars = Object.values(f.stars).reduce((a, b) => a + b, 0);
    const soundOn = DouyinPlatform.getStorage('forest-sound', true);
    this.buildMapPill(
      p,
      -284,
      topY,
      114,
      44,
      '‹ 世界',
      '#FFF2C6',
      new Color(44, 31, 24, 232),
      '#E8BC68',
      undefined,
      () => this.showWorldSelect(0),
    );
    this.buildMapPill(
      p,
      -138,
      topY,
      154,
      44,
      '哥布林之森',
      '#FFE9A3',
      new Color(28, 58, 42, 228),
      '#7CE2A6',
    );
    this.buildMapPill(
      p,
      24,
      topY,
      152,
      44,
      `★ ${totalStars}/${getGlobalMaxStars()}`,
      '#FFD85C',
      new Color(40, 30, 22, 230),
      '#F2C45E',
    );
    this.buildMapPill(
      p,
      174,
      topY,
      128,
      44,
      String(f.scrolls),
      '#FFF2CC',
      new Color(40, 30, 22, 230),
      '#E8BC68',
      'icons3-35',
    );
    this.buildCompactSoundToggle(p, 300, topY, soundOn, () => {
      const next = !DouyinPlatform.getStorage('forest-sound', true);
      DouyinPlatform.setStorage('forest-sound', next);
      this.showMenuModal();
    });

    // Coordinates follow the painted trail on the 940 × 1672 chapter illustration.
    const stops=[[579,1404],[636,1328],[472,1292],[299,1215],[345,1120],[526,1053],[487,958],[360,883],[523,799],[683,706],[502,649],[314,561],[542,477],[457,346],[543,205]];
    const mapPts = stops.map(([px, py]) => ({
      x: px * 720 / 940 - 360,
      y: 640 - py * 1280 / 1672,
    }));
    let current=1;
    for(let i=1;i<=15;i++)if(unlocked(f,i,0))current=i;

    // 2. Dashed March Route Line along the road (glowing warm gold for cleared/active, subtle dark for locked)
    const trailNode = createUINode('MarchTrail', 720, 1280);
    const tg = trailNode.addComponent(Graphics);
    // Locked future road segments (low-opacity dark umber dashes)
    tg.lineWidth = 4.0;
    tg.strokeColor = new Color(36, 24, 15, 86);
    for (let k = Math.max(0, current - 1); k < mapPts.length - 1; k++) {
      this.drawDashedRoadSegment(
        tg,
        mapPts[k].x,
        mapPts[k].y - 12,
        mapPts[k + 1].x,
        mapPts[k + 1].y - 12,
        8,
        9,
      );
    }
    tg.stroke();

    // Unlocked/cleared road segments (warm golden glow + crisp dashed march line)
    if (current > 1) {
      tg.lineWidth = 9.0;
      tg.strokeColor = new Color(255, 206, 84, 78);
      for (let k = 0; k < current - 1; k++) {
        this.drawDashedRoadSegment(
          tg,
          mapPts[k].x,
          mapPts[k].y - 12,
          mapPts[k + 1].x,
          mapPts[k + 1].y - 12,
          11,
          7,
        );
      }
      tg.stroke();

      tg.lineWidth = 4.2;
      tg.strokeColor = new Color(255, 234, 134, 215);
      for (let k = 0; k < current - 1; k++) {
        this.drawDashedRoadSegment(
          tg,
          mapPts[k].x,
          mapPts[k].y - 12,
          mapPts[k + 1].x,
          mapPts[k + 1].y - 12,
          11,
          7,
        );
      }
      tg.stroke();
    }
    p.addChild(trailNode);

    // Dynamic 2.5D grounded pulse aura beneath the current active stage
    const pulseNode = createUINode('StagePulse', 720, 1280);
    this.mapPulseGfx = pulseNode.addComponent(Graphics);
    p.addChild(pulseNode);

    const shieldsBatchNode = createUINode('StageShieldsBatch', 720, 1280);
    const shieldsGfx = shieldsBatchNode.addComponent(Graphics);
    p.addChild(shieldsBatchNode);
    const shieldProxy = new OffsetGraphicsProxy();

    // Prepare bottom stage info bar updater reference (filled below)
    let updateStageInfoBar: (stageNum: number, customMsg?: string) => void = () => {};

    // 3. Upgraded 2.5D Grounded Heraldic Shield Stage Nodes (batched into ONE Graphics via OffsetGraphicsProxy)
    mapPts.forEach(({ x, y }, j) => {
      const i = j + 1;
      const level = scenario(i, 0);
      const active = i === current;
      const open = i <= current;
      const isBoss = i === 15;
      const isElite = i === 5 || i === 10;
      const mode: 'cleared' | 'active' | 'locked' = active ? 'active' : open ? 'cleared' : 'locked';

      if (active) {
        this.mapPulseCenter = { x, y };
      }
      const hitSize = isBoss ? 92 : active ? 84 : open ? 74 : 62;
      const pin = createUINode('Stage' + i, hitSize, hitSize);
      p.addChild(pin);
      pin.setPosition(x, y, 0);

      const { labelOffsetY } = this.drawStageShieldNode(
        shieldProxy.bind(shieldsGfx, x, y) as unknown as Graphics,
        i,
        mode,
        isBoss,
        isElite,
      );

      const numSize = isBoss ? 25 : active ? 26 : open ? 20 : 16;
      const number = this.createLabel(pin, 'Number', 0, labelOffsetY, 56, 38, numSize, true);
      number.string = '' + i;
      number.color = hexToColor(
        isBoss ? '#FFE5A0' : active ? '#FFFBE0' : open ? '#FFF7D0' : '#CBC0AF',
      );
      number.enableOutline = true;
      number.outlineWidth = 2;
      number.outlineColor = hexToColor('#261309');

      // Compact gold-rimmed 3-star badge beneath cleared stages
      const stars = f.stars[level.id] ?? 0;
      if (stars > 0) {
        const starPill = createUINode('StarsPill', 64, 20);
        starPill.setPosition(0, -31, 0);
        UiSpriteCache.attachRoundedBox(
          starPill,
          64,
          20,
          new Color(28, 18, 12, 215),
          hexToColor('#F4C858'),
        );
        const badge = this.createLabel(starPill, 'Stars', 0, 0, 60, 18, 13, true);
        badge.string = '★'.repeat(stars) + '☆'.repeat(Math.max(0, 3 - stars));
        badge.color = hexToColor('#FFE254');
        badge.enableOutline = true;
        badge.outlineWidth = 1.5;
        badge.outlineColor = hexToColor('#38200D');
        pin.addChild(starPill);
      }

      pin.on(Node.EventType.TOUCH_START, (e: { propagationStopped: boolean }) => {
        e.propagationStopped = true;
        pin.setScale(0.92, 0.92, 1);
      });
      pin.on(Node.EventType.TOUCH_CANCEL, (e: { propagationStopped: boolean }) => {
        e.propagationStopped = true;
        pin.setScale(1, 1, 1);
      });
      pin.on(Node.EventType.TOUCH_END, (e: { propagationStopped: boolean }) => {
        e.propagationStopped = true;
        pin.setScale(1, 1, 1);
        if (open) {
          this.selectedMenuLevel = level;
          this.selectHero();
        } else {
          updateStageInfoBar(i, `${level.name} · 先通关 ${scenario(i - 1, 0).name}`);
        }
      });
    });

    // 4. Overhead Circular HD Hero Avatar Location Pin directly ABOVE the current stage node
    if (this.mapPulseCenter) {
      const marker = createUINode('StageCmdMarker', 56, 74);
      marker.setPosition(this.mapPulseCenter.x, this.mapPulseCenter.y + 68, 0);
      const mg = marker.addComponent(Graphics);
      // Drop shadow + crisp downward location-pin pointer triangle aimed straight at current stage crest
      mg.fillColor = new Color(16, 10, 6, 165);
      mg.moveTo(-12, -16);
      mg.lineTo(12, -16);
      mg.lineTo(0, -37);
      mg.close();
      mg.fill();
      mg.fillColor = hexToColor('#FFE078');
      mg.moveTo(-11, -15);
      mg.lineTo(11, -15);
      mg.lineTo(0, -35);
      mg.close();
      mg.fill();
      mg.lineWidth = 2.0;
      mg.strokeColor = hexToColor('#462510');
      mg.moveTo(-11, -15);
      mg.lineTo(0, -35);
      mg.lineTo(11, -15);
      mg.stroke();
      // Circular HD bust portrait inside gleaming gold/theme frame
      this.addCircularHeroAvatar(marker, this.selectedMenuHero, 0, 2, 46, '#FFE078');
      p.addChild(marker);
      this.mapMarkerNode = marker;
    }

    // 5. Compact Edge-Aligned Function Rails (zero duplicate entries, zero landmark obstruction!)
    const pending = achievements(f).filter(a=>a.value>=a.goal&&!f.claimed?.includes(a.id)).length;
    const dailyDone = f.dailyWin === today();
    const endless = unlocked(f, 15, 3);
    const cmdCfg = ConfigStore.getHero(this.selectedMenuHero);

    // Left edge rail: Home above mine, 3 archive/challenge buttons cleanly below mine
    this.buildMapMedal(p, -312, topY - 76, '返回首页', {
      customIcon: 'home',
      rimHex: '#E8BC68',
      compact: true,
      onClick: () => this.showHomeScreen(),
    });
    this.buildMapMedal(p, -312, 194, '怪物图鉴', {
      artKey: 'icons0-12',
      rimHex: '#7CC6FF',
      badge: `${f.discovered?.length ?? 0}/${roles.length}`,
      badgeHex: '#3A72A8',
      compact: true,
      onClick: () => this.archive(0),
    });
    this.buildMapMedal(p, -312, 106, '守城成就', {
      artKey: 'icons3-35',
      rimHex: '#FFD56C',
      badge: pending > 0 ? String(pending) : undefined,
      badgeHex: '#E53935',
      compact: true,
      onClick: () => this.archive(1),
    });
    this.buildMapMedal(p, -312, 18, '每日挑战', {
      artKey: 'icons2-' + (today() % 36),
      rimHex: '#FFB74D',
      badge: dailyDone ? '已胜' : '新',
      badgeHex: dailyDone ? '#2E8B57' : '#E65100',
      compact: true,
      onClick: () => this.archive(2),
    });

    // Right edge rail: ONLY 2 items positioned cleanly in the open forest gap between orc camp & bridge
    this.buildMapMedal(p, 312, 174, '研究院', {
      artKey: 'icons1-6',
      rimHex: '#6CE5B1',
      compact: true,
      onClick: () => this.research(),
    });
    this.buildMapMedal(p, 312, 86, '无尽模式', {
      artKey: 'icons2-29',
      rimHex: endless ? '#CE93D8' : '#8E8494',
      badge: f.checkpoint ? '续玩' : endless ? '开' : '锁',
      badgeHex: f.checkpoint ? '#8E24AA' : endless ? '#5E35B1' : '#5D5660',
      compact: true,
      onClick: () => {
        if(!endless){updateStageInfoBar(15, '通关 1-15 暴君王座后开启无尽模式');return;}
        this.selectedMenuLevel=scenario(15,3);
        if(f.checkpoint){this.clearModal();this.cb.onStartMatch(this.selectedMenuLevel,this.selectedMenuHero);}
        else this.selectHero();
      },
    });

    // 6. Enhanced Bottom Stage Info Bar (with Wave Count + Base HP + Element Attribute + Scroll Reward Hint)
    const infoBar = createUINode('StageInfoBar', 584, 54);
    infoBar.setPosition(0, -508 + this.bottomSafeOffset * 0.65, 0);
    UiSpriteCache.attachRoundedBox(
      infoBar,
      584,
      54,
      new Color(32, 22, 18, 238),
      hexToColor('#E2B45E'),
      new Color(14, 9, 6, 165),
    );
    p.addChild(infoBar);

    const note = this.createLabel(infoBar, 'StageTitle', -92, 10, 360, 26, 17, true);
    note.horizontalAlign = Label.HorizontalAlign.LEFT;
    note.color = hexToColor('#FFE8A6');
    note.enableOutline = true;
    note.outlineColor = hexToColor('#221208');
    note.outlineWidth = 2;

    const noteSub = this.createLabel(infoBar, 'StageSubMeta', -92, -13, 360, 22, 13, true);
    noteSub.horizontalAlign = Label.HorizontalAlign.LEFT;
    noteSub.color = hexToColor('#E0CA9E');
    noteSub.enableOutline = true;
    noteSub.outlineColor = hexToColor('#1A0E06');
    noteSub.outlineWidth = 1.6;

    // Right-side element badge pill inside StageInfoBar (uses PNG icon when loaded, crisp vector glyph fallback)
    const elemChip = createUINode('StageElemChip', 68, 30);
    elemChip.setPosition(132, 0, 0);
    const elemChipG = elemChip.addComponent(Graphics);
    const elemGlyphNode = createUINode('ElemGlyph', 24, 24);
    elemGlyphNode.setPosition(-17, 0, 0);
    const elemGlyphG = elemGlyphNode.addComponent(Graphics);
    elemChip.addChild(elemGlyphNode);
    const elemIconNode = createUINode('ElemIcon', 22, 22);
    elemIconNode.setPosition(-17, 0, 0);
    const elemSp = elemIconNode.addComponent(Sprite);
    elemSp.sizeMode = Sprite.SizeMode.CUSTOM;
    elemChip.addChild(elemIconNode);
    const elemLbl = this.createLabel(elemChip, 'ElemTxt', 12, 0, 34, 24, 14, true);
    elemLbl.enableOutline = true;
    elemLbl.outlineColor = hexToColor('#1A1008');
    elemLbl.outlineWidth = 1.8;
    infoBar.addChild(elemChip);

    // Right-side reward hint pill inside StageInfoBar
    const rewardChip = createUINode('StageRewardChip', 102, 30);
    rewardChip.setPosition(226, 0, 0);
    UiSpriteCache.attachRoundedBox(
      rewardChip,
      102,
      30,
      new Color(56, 38, 18, 225),
      hexToColor('#E8B95A'),
    );
    const rewardLbl = this.createLabel(rewardChip, 'RewardTxt', 0, 0, 94, 24, 13, true);
    rewardLbl.color = hexToColor('#FFE282');
    rewardLbl.enableOutline = true;
    rewardLbl.outlineColor = hexToColor('#241208');
    rewardLbl.outlineWidth = 1.6;
    infoBar.addChild(rewardChip);

    updateStageInfoBar = (stageNum: number, customMsg?: string) => {
      const idx = Math.max(0, Math.min(14, stageNum - 1));
      const lvl = scenario(idx + 1, 0);
      const elem = lvl.element ?? stageElement(idx + 1);
      const meta = HudController.ELEMENT_META[elem];
      const waveTotal = chapters[idx]?.[3] ?? 8;
      const scrollReward = chapters[idx]?.[5] ?? 1;

      note.string =
        customMsg ??
        (this.recoveryNotice || `第一章 ◆ 1-${idx + 1} ${lvl.name}`);
      noteSub.string = `${waveTotal}波 · 基地${lvl.baseMaxHp}血`;

      elemChipG.clear();
      const ec = hexToColor(meta.color);
      elemChipG.fillColor = new Color(22, 20, 28, 230);
      elemChipG.roundRect(-34, -15, 68, 30, 14);
      elemChipG.fill();
      elemChipG.lineWidth = 1.5;
      elemChipG.strokeColor = new Color(ec.r, ec.g, ec.b, 210);
      elemChipG.roundRect(-34, -15, 68, 30, 14);
      elemChipG.stroke();

      const esf = this.assets.art.get(meta.artKey);
      if (esf) {
        elemSp.spriteFrame = esf;
        elemIconNode.active = true;
        elemGlyphG.clear();
      } else {
        elemIconNode.active = false;
        this.drawMiniElementGlyph(elemGlyphG, elem, 0, 0);
      }
      elemLbl.string = meta.label;
      elemLbl.color = ec;

      rewardLbl.string = `卷轴 +${scrollReward}`;
    };
    updateStageInfoBar(current);

    // 7. Medieval Fantasy Tactile 3D Start Button (warm gold/bronze bevel, rivets & press rebound)
    const startBtn = createUINode('MapStartBtn', 298, 72);
    startBtn.setPosition(0, -578 + this.bottomSafeOffset * 0.65, 0);
    const sg = startBtn.addComponent(Graphics);
    // Ground shadow
    sg.fillColor = new Color(14, 8, 5, 175);
    sg.roundRect(-149, -41, 298, 72, 20);
    sg.fill();
    // Dark cast-iron outer frame
    sg.fillColor = hexToColor('#341A0B');
    sg.roundRect(-149, -36, 298, 72, 20);
    sg.fill();
    // Antique bronze/gold lower bevel + upper warm gold metallic border
    sg.fillColor = hexToColor('#AD7322');
    sg.roundRect(-146, -33, 292, 66, 18);
    sg.fill();
    sg.fillColor = hexToColor('#F8D270');
    sg.roundRect(-146, -29, 292, 62, 18);
    sg.fill();
    // Deep crimson-amber recessed fill with lower depth shadow & upper sheen
    sg.fillColor = hexToColor('#8F260E');
    sg.roundRect(-141, -29, 282, 58, 15);
    sg.fill();
    sg.fillColor = hexToColor('#C43E1A');
    sg.roundRect(-141, -24, 282, 53, 15);
    sg.fill();
    sg.fillColor = new Color(255, 232, 175, 42);
    sg.roundRect(-135, 3, 270, 22, 11);
    sg.fill();
    // Crisp inner gold trim + 4 antique bronze corner rivets
    sg.lineWidth = 1.6;
    sg.strokeColor = new Color(255, 236, 166, 185);
    sg.roundRect(-139, -27, 278, 54, 14);
    sg.stroke();
    const rivets: Array<[number, number]> = [[-132, 20], [132, 20], [-132, -20], [132, -20]];
    for (const [rx, ry] of rivets) {
      sg.fillColor = hexToColor('#4B250D');
      sg.circle(rx, ry - 0.8, 3.6);
      sg.fill();
      sg.fillColor = hexToColor('#FFE288');
      sg.circle(rx, ry, 2.8);
      sg.fill();
    }
    p.addChild(startBtn);

    const startLbl = this.createLabel(startBtn, 'StartTxt', 0, 1, 250, 42, 26, true);
    startLbl.string = '开 始 闯 关';
    startLbl.color = hexToColor('#FFF8DF');
    startLbl.enableOutline = true;
    startLbl.outlineColor = hexToColor('#441808');
    startLbl.outlineWidth = 3;
    startBtn.on(Node.EventType.TOUCH_START, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      startBtn.setScale(0.93, 0.91, 1);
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

    // 8. Unified Bottom-Right Hero Entry (single clean HD circular bust avatar; zero duplicate hero/world buttons!)
    this.buildMapMedal(p, 256, -574, '出战英雄', {
      heroId: this.selectedMenuHero,
      rimHex: cmdCfg.colorHex,
      compact: false,
      onClick: () => this.showHeroHall(),
    });
  }
  private drawWarmSubCard(
    g: Graphics,
    w: number,
    h: number,
    fill: Color,
    border: Color,
    radius = 14,
    lineWidth = 1.6,
  ): void {
    g.clear();
    g.fillColor = new Color(12, 8, 6, 118);
    g.roundRect(-w * 0.5, -h * 0.5 - 2.5, w, h, radius);
    g.fill();
    g.fillColor = fill;
    g.roundRect(-w * 0.5, -h * 0.5, w, h, radius);
    g.fill();
    g.lineWidth = lineWidth;
    g.strokeColor = border;
    g.roundRect(-w * 0.5, -h * 0.5, w, h, radius);
    g.stroke();
    // Subtle recessed inner bronze hairline
    g.lineWidth = 0.9;
    g.strokeColor = new Color(255, 224, 158, 22);
    g.roundRect(-w * 0.5 + 2.5, -h * 0.5 + 2.5, w - 5, h - 5, Math.max(4, radius - 2));
    g.stroke();
  }

  private buildModalCloseBtn(
    parent: Node,
    x: number,
    y: number,
    onClose: () => void,
  ): Node {
    const btn = createUINode('ModalCloseBtn', 46, 46);
    btn.setPosition(x, y, 0);
    const sh = createUINode('Sh', 44, 44);
    sh.setPosition(0, -2, 0);
    UiSpriteCache.attachCircle(sh, new Color(14, 9, 6, 165));
    btn.addChild(sh);
    const face = createUINode('Face', 40, 40);
    UiSpriteCache.attachCircle(face, new Color(56, 36, 24, 246));
    btn.addChild(face);
    const rim = createUINode('Rim', 42, 42);
    const rs = rim.addComponent(Sprite);
    rs.sizeMode = Sprite.SizeMode.CUSTOM;
    rs.spriteFrame = UiSpriteCache.ring;
    rs.color = hexToColor('#F4C869');
    btn.addChild(rim);
    for (const ang of [45, -45]) {
      const bar = createUINode('XBar', 18, 3.2);
      bar.angle = ang;
      UiSpriteCache.attachSolid(bar, hexToColor('#FFF1BE'));
      btn.addChild(bar);
    }
    parent.addChild(btn);

    btn.on(Node.EventType.TOUCH_START, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      btn.setScale(0.9, 0.9, 1);
    });
    btn.on(Node.EventType.TOUCH_CANCEL, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      btn.setScale(1, 1, 1);
    });
    btn.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      btn.setScale(1, 1, 1);
      onClose();
    });
    return btn;
  }

  private buildFantasyTab(
    parent: Node,
    x: number,
    y: number,
    w: number,
    h: number,
    title: string,
    active: boolean,
    onClick: () => void,
    badgeCount = 0,
  ): Node {
    const btn = createUINode('Tab_' + title, w, h);
    btn.setPosition(x, y, 0);
    UiSpriteCache.attachRoundedBox(
      btn,
      w,
      h,
      active ? hexToColor('#CC8623') : new Color(36, 26, 21, 236),
      hexToColor(active ? '#FFE58C' : '#6F5234'),
      active ? new Color(18, 11, 6, 150) : undefined,
    );
    parent.addChild(btn);

    const lbl = this.createLabel(btn, 'TabLbl', 0, 0, w - 12, h - 6, active ? 19 : 17, true);
    lbl.string = title;
    lbl.color = hexToColor(active ? '#FFF9DE' : '#BAA486');
    lbl.enableOutline = true;
    lbl.outlineColor = hexToColor(active ? '#462108' : '#1E140E');
    lbl.outlineWidth = active ? 2.4 : 1.6;

    if (badgeCount > 0) {
      const dot = createUINode('TabRedDot', 22, 22);
      dot.setPosition(w * 0.5 - 6, h * 0.5 - 4, 0);
      UiSpriteCache.attachCircle(dot, hexToColor('#E53935'));
      const rim = createUINode('DotRim', 22, 22);
      const rs = rim.addComponent(Sprite);
      rs.sizeMode = Sprite.SizeMode.CUSTOM;
      rs.spriteFrame = UiSpriteCache.ring;
      rs.color = hexToColor('#FFF3C8');
      dot.addChild(rim);
      const dl = this.createLabel(dot, 'DTxt', 0, 0, 20, 18, 12, true);
      dl.string = String(badgeCount);
      dl.color = Color.WHITE;
      btn.addChild(dot);
    }

    if (!active) {
      btn.on(Node.EventType.TOUCH_START, (e: { propagationStopped?: boolean }) => {
        e.propagationStopped = true;
        btn.setScale(0.95, 0.95, 1);
      });
      btn.on(Node.EventType.TOUCH_CANCEL, (e: { propagationStopped?: boolean }) => {
        e.propagationStopped = true;
        btn.setScale(1, 1, 1);
      });
      btn.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
        e.propagationStopped = true;
        btn.setScale(1, 1, 1);
        onClick();
      });
    }
    return btn;
  }

  private drawMiniLockBadge(g: Graphics, cx: number, cy: number): void {
    g.fillColor = new Color(26, 20, 16, 235);
    g.circle(cx, cy, 12);
    g.fill();
    g.lineWidth = 1.4;
    g.strokeColor = hexToColor('#9E8360');
    g.circle(cx, cy, 12);
    g.stroke();
    g.lineWidth = 1.8;
    g.strokeColor = hexToColor('#E5CEAA');
    g.moveTo(cx - 3.6, cy + 1.5);
    g.arc(cx, cy + 1.5, 3.6, Math.PI, 0, true);
    g.stroke();
    g.fillColor = hexToColor('#E5CEAA');
    g.roundRect(cx - 5, cy - 5.5, 10, 7.2, 1.6);
    g.fill();
    g.fillColor = new Color(36, 26, 18, 255);
    g.circle(cx, cy - 2, 1.3);
    g.fill();
  }

  private attachVerticalScroll(
    viewport: Node,
    content: Node,
    viewW: number,
    viewH: number,
    contentH: number,
    scrollbarGfx?: Graphics,
  ): void {
    const maxScroll = Math.max(0, contentH - viewH);
    let scrollY = 0;
    const apply = (nextY: number) => {
      scrollY = Math.max(0, Math.min(maxScroll, nextY));
      content.setPosition(0, scrollY, 0);
      if (scrollbarGfx && scrollbarGfx.isValid) {
        scrollbarGfx.clear();
        if (maxScroll > 2) {
          const trackX = viewW * 0.5 - 4;
          const trackH = viewH - 16;
          scrollbarGfx.fillColor = new Color(22, 16, 12, 145);
          scrollbarGfx.roundRect(trackX - 2.5, -trackH * 0.5, 5, trackH, 2.5);
          scrollbarGfx.fill();
          const thumbH = Math.max(46, (viewH / contentH) * trackH);
          const ratio = scrollY / maxScroll;
          const thumbTop = trackH * 0.5 - ratio * (trackH - thumbH);
          scrollbarGfx.fillColor = new Color(230, 182, 92, 195);
          scrollbarGfx.roundRect(trackX - 2.5, thumbTop - thumbH, 5, thumbH, 2.5);
          scrollbarGfx.fill();
        }
      }
    };
    apply(0);

    let dragging = false;
    let lastY = 0;
    viewport.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
      e.propagationStopped = true;
      dragging = true;
      lastY = e.getUILocation().y;
    });
    viewport.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => {
      if (!dragging) return;
      e.propagationStopped = true;
      const curY = e.getUILocation().y;
      const dy = curY - lastY;
      lastY = curY;
      apply(scrollY + dy);
    });
    const endDrag = (e: EventTouch) => {
      dragging = false;
      e.propagationStopped = true;
    };
    viewport.on(Node.EventType.TOUCH_END, endDrag);
    viewport.on(Node.EventType.TOUCH_CANCEL, endDrag);
    viewport.on(Node.EventType.MOUSE_WHEEL, (e: EventMouse) => {
      e.propagationStopped = true;
      apply(scrollY - e.getScrollY() * 0.45);
    });
  }

  private formatDailyCountdown(): string {
    const now = Date.now();
    const nextMidnight = (today(now) + 1) * 86400000 - 8 * 3600000;
    const sec = Math.max(0, Math.floor((nextMidnight - now) / 1000));
    const hh = String(Math.floor(sec / 3600)).padStart(2, '0');
    const mm = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
    const ss = String(sec % 60).padStart(2, '0');
    return `距刷新 ${hh}:${mm}:${ss}`;
  }

  private static readonly BESTIARY_BASE_HP = [
    55, 39, 155, 62, 92, 480, 58, 135, 56, 95, 65, 62, 150, 320, 180, 13500, 150,
  ];
  private static readonly BESTIARY_TRAITS = [
    '集群', '高速', '重甲', '远程', '加速', '巨型', '突袭', '骑兵',
    '剧毒', '治疗', '爆破', '潜行', '攻城', '再生', '铁卫', '终极首领', '光环图腾',
  ];

  private buildCloseReturnAction(): () => void {
    return () => (this.returnToHomeOnBack ? this.showHomeScreen() : this.showMenuModal());
  }

  private archive(tab: number, _page = 0) {
    this.clearModal();
    this.activeModalKind = 'menu';
    const names = ['怪物图鉴', '守城成就', '每日挑战'];
    const panelW = 668;
    const panelH = 1140;
    const p = this.createModalBackdrop(panelW, panelH, names[tab]);
    const f = this.progress;
    const onClose = this.buildCloseReturnAction();

    // Unified top-right golden × close button (removes redundant bottom Return button)
    this.buildModalCloseBtn(p, panelW * 0.5 - 38, panelH * 0.5 - 40, onClose);

    // Compute claimable achievement count for tab red notification dot
    const achList = achievements(f);
    const claimableList = achList.filter((a) => !f.claimed?.includes(a.id) && a.value >= a.goal);

    // Fixed warm-gold active tab / dark warm-brown inactive tab bar
    names.forEach((name, i) => {
      this.buildFantasyTab(
        p,
        (i - 1) * 198,
        452,
        186,
        50,
        name,
        tab === i,
        () => this.archive(i),
        i === 1 ? claimableList.length : 0,
      );
    });

    if (tab === 0) {
      // ==================== 1. 怪物图鉴（分类筛选 + 里程碑奖励条 + Boss区分 + 平滑滚动） ====================
      const discoveredCount = f.discovered?.length ?? 0;

      // 1A. Category Filter Pills: 全部 / 普通 / 精英 / Boss
      const filters: Array<{ key: 'all' | 'normal' | 'elite' | 'boss'; label: string }> = [
        { key: 'all', label: '全部 (17)' },
        { key: 'normal', label: '普通' },
        { key: 'elite', label: '精英' },
        { key: 'boss', label: 'Boss' },
      ];
      filters.forEach((flt, idx) => {
        const fw = 142;
        const fx = -232 + idx * 154;
        const active = this.bestiaryFilter === flt.key;
        const fBtn = createUINode('BFilter_' + flt.key, fw, 34);
        fBtn.setPosition(fx, 400, 0);
        const fg = fBtn.addComponent(Graphics);
        fg.fillColor = active ? hexToColor('#B8741B') : new Color(36, 26, 21, 236);
        fg.roundRect(-fw * 0.5, -17, fw, 34, 11);
        fg.fill();
        fg.lineWidth = active ? 2.0 : 1.3;
        fg.strokeColor = hexToColor(active ? '#FFE284' : '#735638');
        fg.roundRect(-fw * 0.5, -17, fw, 34, 11);
        fg.stroke();
        const fl = this.createLabel(fBtn, 'FT', 0, 0, fw - 8, 24, 14, true);
        fl.string = flt.label;
        fl.color = hexToColor(active ? '#FFF9DF' : '#CEB896');
        fBtn.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
          e.propagationStopped = true;
          this.bestiaryFilter = flt.key;
          this.archive(0);
        });
        p.addChild(fBtn);
      });

      // 1B. Collection Milestone Reward Bar (5 / 10 / 17 species)
      const headerCard = createUINode('BestiaryMilestoneBar', 606, 74);
      headerCard.setPosition(0, 338, 0);
      this.drawWarmSubCard(
        headerCard.addComponent(Graphics),
        606,
        74,
        new Color(42, 31, 24, 244),
        hexToColor('#9A7240'),
        14,
      );
      p.addChild(headerCard);

      const cntLbl = this.createLabel(headerCard, 'Cnt', -170, 16, 240, 26, 16, true);
      cntLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
      cntLbl.string = `图鉴收集  ${discoveredCount} / ${roles.length}`;
      cntLbl.color = hexToColor('#FFE8AC');

      const progG = createUINode('DiscBar', 236, 16);
      progG.setPosition(-172, -14, 0);
      const pg = progG.addComponent(Graphics);
      const ratio = Math.min(1, discoveredCount / Math.max(1, roles.length));
      pg.fillColor = new Color(20, 14, 10, 224);
      pg.roundRect(-118, -6, 236, 12, 6);
      pg.fill();
      if (ratio > 0) {
        pg.fillColor = hexToColor('#64DB96');
        pg.roundRect(-116, -4, Math.max(10, 232 * ratio), 8, 4);
        pg.fill();
      }
      pg.lineWidth = 1.1;
      pg.strokeColor = hexToColor('#9B7644');
      pg.roundRect(-118, -6, 236, 12, 6);
      pg.stroke();
      headerCard.addChild(progG);

      BESTIARY_MILESTONES.forEach((m, idx) => {
        const mw = 104;
        const mx = 22 + idx * 112;
        const claimed = !!f.bestiaryClaimed?.includes(m.count);
        const ready = !claimed && discoveredCount >= m.count;
        const mBtn = createUINode('BMilestone_' + m.count, mw, 54);
        mBtn.setPosition(mx, 0, 0);
        const mg = mBtn.addComponent(Graphics);
        mg.fillColor = claimed
          ? new Color(34, 46, 36, 225)
          : ready
            ? hexToColor('#C57B1B')
            : new Color(28, 21, 17, 230);
        mg.roundRect(-mw * 0.5, -27, mw, 54, 11);
        mg.fill();
        mg.lineWidth = ready ? 2.0 : 1.3;
        mg.strokeColor = hexToColor(claimed ? '#6EA078' : ready ? '#FFE58A' : '#745B40');
        mg.roundRect(-mw * 0.5, -27, mw, 54, 11);
        mg.stroke();
        const mlTop = this.createLabel(mBtn, 'ML1', 0, 11, mw - 6, 20, 12, true);
        mlTop.string = `${m.count}种奖励`;
        mlTop.color = hexToColor(claimed ? '#9AC8A4' : ready ? '#FFF8DD' : '#CEB798');
        const mlBot = this.createLabel(mBtn, 'ML2', 0, -11, mw - 6, 20, 12, true);
        mlBot.string = claimed ? '✓ 已领取' : ready ? `领 +${m.reward}卷` : `+${m.reward} 卷轴`;
        mlBot.color = hexToColor(claimed ? '#84B88E' : ready ? '#FFE97E' : '#F0C76E');
        if (ready) {
          mBtn.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
            e.propagationStopped = true;
            if (claimBestiaryMilestone(f, m.count) > 0) {
              this.saveProgress();
              this.archive(0);
            }
          });
        }
        headerCard.addChild(mBtn);
      });

      // Category helper: 15=Boss, [4,5,9,13,14,16]=Elite, others=Normal
      const isBossId = (id: number) => id === 15;
      const isEliteId = (id: number) => [4, 5, 9, 13, 14, 16].includes(id);
      const filteredIds = roles
        .map((name, id) => ({ name, id }))
        .filter(({ id }) => {
          if (this.bestiaryFilter === 'boss') return isBossId(id);
          if (this.bestiaryFilter === 'elite') return isEliteId(id);
          if (this.bestiaryFilter === 'normal') return !isBossId(id) && !isEliteId(id);
          return true;
        });

      // Clipped vertical scroll viewport covering filtered enemy cards
      const viewW = 616;
      const viewH = 824;
      const viewport = createUINode('BestiaryViewport', viewW, viewH);
      viewport.setPosition(0, -126, 0);
      const vMask = viewport.addComponent(Mask);
      vMask.type = Mask.Type.GRAPHICS_RECT;
      p.addChild(viewport);

      const rowH = 114;
      const rowGap = 10;
      const contentH = Math.max(viewH, filteredIds.length * (rowH + rowGap) + 12);
      const content = createUINode('BestiaryContent', viewW, contentH);
      content.setPosition(0, 0, 0);
      viewport.addChild(content);

      const defs = this.assets.enemyAnims.enemies || [];
      filteredIds.forEach(({ name, id }, idx) => {
        const seen = !!f.discovered?.includes(id);
        const bossRole = isBossId(id);
        const eliteRole = isEliteId(id);
        const cardY = viewH * 0.5 - 6 - rowH * 0.5 - idx * (rowH + rowGap);
        const card = createUINode('MonsterCard_' + id, 594, rowH);
        card.setPosition(-4, cardY, 0);
        this.drawWarmSubCard(
          card.addComponent(Graphics),
          594,
          rowH,
          bossRole
            ? seen
              ? new Color(58, 28, 26, 248)
              : new Color(48, 22, 22, 244)
            : seen
              ? new Color(46, 34, 27, 244)
              : new Color(36, 28, 24, 232),
          hexToColor(
            bossRole
              ? seen
                ? '#FFB84D'
                : '#E25D3F'
              : seen
                ? '#9D7544'
                : '#5A4738',
          ),
          14,
          bossRole ? 2.3 : seen ? 1.7 : 1.2,
        );
        content.addChild(card);

        // Brightened rounded portrait pedestal slot (ensures undiscovered dark silhouettes are clearly legible!)
        const slot = createUINode('PortSlot', 86, 86);
        slot.setPosition(-238, 0, 0);
        const sg = slot.addComponent(Graphics);
        sg.fillColor = bossRole
          ? new Color(84, 42, 36, 246)
          : seen
            ? new Color(72, 56, 44, 245)
            : new Color(92, 78, 66, 240);
        sg.roundRect(-43, -43, 86, 86, 14);
        sg.fill();
        sg.fillColor = new Color(255, 235, 198, seen ? 26 : 38);
        sg.circle(0, 4, 32);
        sg.fill();
        sg.lineWidth = bossRole ? 2.1 : 1.6;
        sg.strokeColor = hexToColor(bossRole ? '#F29F4B' : seen ? '#D4A55A' : '#7B6652');
        sg.roundRect(-43, -43, 86, 86, 14);
        sg.stroke();
        // Boss skull corner badge (especially distinct on locked Boss card!)
        if (bossRole) {
          const skX = 33;
          const skY = 33;
          sg.fillColor = hexToColor('#42120E');
          sg.circle(skX, skY, 12);
          sg.fill();
          sg.lineWidth = 1.5;
          sg.strokeColor = hexToColor('#FFD468');
          sg.circle(skX, skY, 12);
          sg.stroke();
          sg.fillColor = hexToColor('#FFF0C8');
          sg.circle(skX, skY + 1, 6.2);
          sg.roundRect(skX - 3.5, skY - 5.5, 7, 4.5, 1.2);
          sg.fill();
          sg.fillColor = hexToColor('#B82418');
          sg.circle(skX - 2.2, skY + 1.2, 1.5);
          sg.circle(skX + 2.2, skY + 1.2, 1.5);
          sg.fill();
        }
        card.addChild(slot);

        const unit = defs.find((u) => u.id === 'forest-' + id) ?? defs.find((u) => u.id === skin(id));
        const spPath = unit?.clips.idle?.frames[0]?.sprite.replace(/\.png$/, '');
        const portrait = createUINode('Portrait' + id, 74, 74);
        const sp = portrait.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        slot.addChild(portrait);
        const fillSprite = () => {
          if (!portrait.isValid || !spPath) return;
          sp.spriteFrame = this.assets.enemySprites.get(spPath) ?? null;
          sp.color = seen ? Color.WHITE : new Color(24, 18, 16, 248);
        };
        fillSprite();
        if (!sp.spriteFrame) {
          if (this.assets.ensureEnemyPreview) {
            void this.assets.ensureEnemyPreview(id).then(() => fillSprite(), () => {});
          } else {
            void this.assets.ready.then(fillSprite, () => {});
          }
        }

        // Top row: Name + Trait Tag + Kill count
        const nameLbl = this.createLabel(card, 'MName', -70, 32, 230, 28, 19, true);
        nameLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
        nameLbl.string = seen ? `${name}` : bossRole ? `未知首领 #${id + 1}` : `未知敌军 #${id + 1}`;
        nameLbl.color = hexToColor(bossRole ? '#FFD9A0' : seen ? '#FFF0C2' : '#B5A28C');

        const traitText = HudController.BESTIARY_TRAITS[id] ?? '敌军';
        const traitW = bossRole && !seen ? 96 : 80;
        const traitNode = createUINode('TraitTag', traitW, 24);
        traitNode.setPosition(108, 32, 0);
        const tg = traitNode.addComponent(Graphics);
        const traitCol = bossRole
          ? '#B83222'
          : eliteRole
            ? seen
              ? '#8C5320'
              : '#5A3D28'
            : seen
              ? '#7A4F22'
              : '#4A3B30';
        tg.fillColor = hexToColor(traitCol);
        tg.roundRect(-traitW * 0.5, -12, traitW, 24, 10);
        tg.fill();
        tg.lineWidth = 1.3;
        tg.strokeColor = hexToColor(bossRole ? '#FFD46C' : seen ? '#E4B866' : '#74604E');
        tg.roundRect(-traitW * 0.5, -12, traitW, 24, 10);
        tg.stroke();
        const tl = this.createLabel(traitNode, 'TTxt', 0, 0, traitW - 6, 20, 12, true);
        tl.string = seen ? traitText : bossRole ? 'BOSS · 锁' : '未解锁';
        tl.color = hexToColor(seen || bossRole ? '#FFF4CE' : '#BFA990');
        card.addChild(traitNode);

        const killLbl = this.createLabel(card, 'MKill', 224, 32, 120, 24, 14, true);
        killLbl.horizontalAlign = Label.HorizontalAlign.RIGHT;
        killLbl.string = seen ? `击杀 ${f.records?.[id] || 0}` : bossRole ? '终章首领' : '遭遇解锁';
        killLbl.color = hexToColor(seen ? '#FFD97A' : bossRole ? '#FFAE88' : '#968372');

        // Middle row: Core Attribute Capsules (HP, Armor/MR, Speed, Gold)
        const baseCfg = ConfigStore.enemies[skin(id)];
        const hpVal = HudController.BESTIARY_BASE_HP[id] ?? baseCfg.maxHp;
        const speedVal = id === 16 ? 0 : id === 15 ? 29 : id === 7 ? 150 : baseCfg.moveSpeed;
        const goldVal = id === 15 ? 45 : baseCfg.rewardGold;
        const defText =
          baseCfg.armor >= baseCfg.magicResist
            ? `甲 ${Math.round(baseCfg.armor * 100)}%`
            : `抗 ${Math.round(baseCfg.magicResist * 100)}%`;
        const pills: Array<[string, string]> = seen
          ? [
              [`血 ${hpVal}`, '#6CE696'],
              [defText, baseCfg.armor >= baseCfg.magicResist ? '#C8D8E4' : '#CFA0FF'],
              [`速 ${speedVal}`, '#7ED4FF'],
              [`金 ${goldVal}`, '#FFD960'],
            ]
          : [
              ['血 ???', '#8E7D6E'],
              ['防 ???', '#8E7D6E'],
              ['速 ???', '#8E7D6E'],
              ['金 ???', '#8E7D6E'],
            ];
        pills.forEach(([txt, col], pIdx) => {
          const pw = 104;
          const px = -132 + pIdx * 112;
          const cap = createUINode('Cap_' + pIdx, pw, 24);
          cap.setPosition(px, 0, 0);
          const cg = cap.addComponent(Graphics);
          cg.fillColor = new Color(24, 17, 13, 225);
          cg.roundRect(-pw * 0.5, -12, pw, 24, 9);
          cg.fill();
          cg.lineWidth = 1.0;
          cg.strokeColor = new Color(138, 106, 68, 145);
          cg.roundRect(-pw * 0.5, -12, pw, 24, 9);
          cg.stroke();
          const cl = this.createLabel(cap, 'CT', 0, 0, pw - 6, 20, 12, true);
          cl.string = txt;
          cl.color = hexToColor(col);
          card.addChild(cap);
        });

        // Bottom row: Tactical counter tip
        const tipLbl = this.createLabel(card, 'MTip', 48, -32, 466, 26, 14, false);
        tipLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
        tipLbl.string = seen
          ? `克制建议：${counters[id]}`
          : bossRole
            ? '首领情报尚未解锁 · 通关或遭遇 1-15 暴君王座后解锁完整档案'
            : '在战场遭遇该敌军后解锁详细情报与克制策略';
        tipLbl.color = hexToColor(seen ? '#E8D5B4' : bossRole ? '#E0A89A' : '#9B8A79');
      });

      // Scrollbar overlay on right edge of Bestiary viewport
      const sbNode = createUINode('BestiaryScrollbar', viewW, viewH);
      sbNode.setPosition(0, -126, 0);
      const sbGfx = sbNode.addComponent(Graphics);
      p.addChild(sbNode);
      this.attachVerticalScroll(viewport, content, viewW, viewH, contentH, sbGfx);
    } else if (tab === 1) {
      // ==================== 2. 守城成就（总进度条 + 自动排序 + 常驻一键领取） ====================
      const doneCount = achList.filter((a) => f.claimed?.includes(a.id)).length;
      const topStrip = createUINode('AchTopStrip', 606, 66);
      topStrip.setPosition(0, 380, 0);
      this.drawWarmSubCard(
        topStrip.addComponent(Graphics),
        606,
        66,
        new Color(42, 31, 24, 242),
        hexToColor('#9B7442'),
        14,
      );
      p.addChild(topStrip);

      // Left scroll wallet capsule (wider clearance between icon and text for BUG-004)
      this.framed(topStrip, 'icons3-35', -272, 0, 32, '#E8BC68');
      const walletLbl = this.createLabel(topStrip, 'AchWallet', -144, 0, 160, 30, 16, true);
      walletLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
      walletLbl.string = `持有 ${f.scrolls} 卷轴`;
      walletLbl.color = hexToColor('#FFE599');

      // Center: "已完成 X / 6" + overall achievement completion progress bar
      const progSummary = this.createLabel(topStrip, 'AchProg', 12, 13, 170, 24, 15, true);
      progSummary.string = `已完成 ${doneCount} / ${achList.length}`;
      progSummary.color = hexToColor('#FFE8AC');

      const sumBar = createUINode('AchSumBar', 164, 14);
      sumBar.setPosition(12, -13, 0);
      const sbg = sumBar.addComponent(Graphics);
      const achRatio = Math.min(1, doneCount / Math.max(1, achList.length));
      sbg.fillColor = new Color(20, 14, 10, 228);
      sbg.roundRect(-82, -6, 164, 12, 6);
      sbg.fill();
      if (achRatio > 0) {
        sbg.fillColor = hexToColor('#64DB96');
        sbg.roundRect(-80, -4, Math.max(10, 160 * achRatio), 8, 4);
        sbg.fill();
      }
      sbg.lineWidth = 1.1;
      sbg.strokeColor = hexToColor('#9B7644');
      sbg.roundRect(-82, -6, 164, 12, 6);
      sbg.stroke();
      topStrip.addChild(sumBar);

      // Always visible top-right "一键领取" button (amber gold when claimable, muted stone when 0)
      const hasClaimable = claimableList.length > 0;
      const totalGain = claimableList.reduce((sum, a) => sum + a.reward, 0);
      const claimAllBtn = createUINode('ClaimAllBtn', 164, 42);
      claimAllBtn.setPosition(208, 0, 0);
      const cag = claimAllBtn.addComponent(Graphics);
      cag.fillColor = hasClaimable ? hexToColor('#C87D1C') : new Color(46, 37, 30, 215);
      cag.roundRect(-82, -21, 164, 42, 12);
      cag.fill();
      cag.lineWidth = hasClaimable ? 2.0 : 1.3;
      cag.strokeColor = hexToColor(hasClaimable ? '#FFE488' : '#705840');
      cag.roundRect(-82, -21, 164, 42, 12);
      cag.stroke();
      const cal = this.createLabel(claimAllBtn, 'CATxt', 0, 0, 156, 26, 15, true);
      cal.string = hasClaimable ? `一键领取 +${totalGain}` : '暂无可领';
      cal.color = hexToColor(hasClaimable ? '#FFF9DF' : '#9B8A76');
      if (hasClaimable) {
        claimAllBtn.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
          e.propagationStopped = true;
          let changed = false;
          for (const a of claimableList) {
            if (claim(f, a.id)) changed = true;
          }
          if (changed) {
            this.saveProgress();
            this.archive(1);
          }
        });
      }
      topStrip.addChild(claimAllBtn);

      // Auto-sort: claimable -> in-progress (completion ratio desc) -> claimed
      const sorted = [...achList].sort((a, b) => {
        const aDone = !!f.claimed?.includes(a.id);
        const bDone = !!f.claimed?.includes(b.id);
        const aReady = !aDone && a.value >= a.goal;
        const bReady = !bDone && b.value >= b.goal;
        const aBucket = aReady ? 0 : aDone ? 2 : 1;
        const bBucket = bReady ? 0 : bDone ? 2 : 1;
        if (aBucket !== bBucket) return aBucket - bBucket;
        return Math.min(1, b.value / Math.max(1, b.goal)) - Math.min(1, a.value / Math.max(1, a.goal));
      });

      const achIcons: Record<string, string> = {
        first: 'icons0-5',
        star: 'icons3-35',
        book: 'icons0-12',
        combo: 'icons2-8',
        endless: 'icons2-29',
        daily: 'icons2-15',
      };

      sorted.forEach((a, idx) => {
        const done = !!f.claimed?.includes(a.id);
        const ready = !done && a.value >= a.goal;
        const ratio = Math.min(1, a.value / Math.max(1, a.goal));
        const cy = 282 - idx * 130;

        const card = createUINode('AchCard_' + a.id, 606, 118);
        card.setPosition(0, cy, 0);
        this.drawWarmSubCard(
          card.addComponent(Graphics),
          606,
          118,
          ready
            ? new Color(62, 45, 24, 248)
            : done
              ? new Color(31, 25, 21, 195)
              : new Color(44, 33, 26, 242),
          hexToColor(ready ? '#FFD968' : done ? '#4F4236' : '#85643D'),
          15,
          ready ? 2.2 : 1.5,
        );
        p.addChild(card);

        // Left achievement medal icon
        const iconKey = achIcons[a.id] ?? 'icons3-35';
        this.framed(card, iconKey, -252, 0, 56, ready ? '#FFE07A' : done ? '#6A5B4B' : '#B98C4E');

        // Center: left-aligned title, description, and solid progress bar
        const titleLbl = this.createLabel(card, 'ATitle', -64, 32, 290, 28, 19, true);
        titleLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
        titleLbl.string = a.name;
        titleLbl.color = hexToColor(ready ? '#FFF3C4' : done ? '#9C8E7D' : '#FFE8B6');

        const hintLbl = this.createLabel(card, 'AHint', -64, 4, 290, 24, 14, false);
        hintLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
        hintLbl.string = a.hint;
        hintLbl.color = hexToColor(done ? '#837568' : '#D9C4A3');

        // Solid progress bar
        const barW = 224;
        const barNode = createUINode('ABar', barW, 18);
        barNode.setPosition(-96, -28, 0);
        const bg = barNode.addComponent(Graphics);
        bg.fillColor = new Color(20, 14, 10, 228);
        bg.roundRect(-barW * 0.5, -7, barW, 14, 7);
        bg.fill();
        if (ratio > 0) {
          bg.fillColor = hexToColor(done ? '#5C7B63' : ready ? '#FFD55C' : '#5FD38E');
          bg.roundRect(-barW * 0.5 + 2, -5, Math.max(10, (barW - 4) * ratio), 10, 5);
          bg.fill();
        }
        bg.lineWidth = 1.2;
        bg.strokeColor = hexToColor(ready ? '#F3C85E' : '#73583B');
        bg.roundRect(-barW * 0.5, -7, barW, 14, 7);
        bg.stroke();
        card.addChild(barNode);

        const fracLbl = this.createLabel(card, 'AFrac', 56, -28, 72, 22, 13, true);
        fracLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
        fracLbl.string = `${Math.min(a.value, a.goal)}/${a.goal}`;
        fracLbl.color = hexToColor(ready ? '#FFE68C' : done ? '#887B6E' : '#DFCAA8');

        // Right: Scroll reward badge + claim/status button
        const rwPill = createUINode('AReward', 118, 28);
        rwPill.setPosition(226, 26, 0);
        const rg = rwPill.addComponent(Graphics);
        rg.fillColor = new Color(26, 18, 12, 225);
        rg.roundRect(-59, -14, 118, 28, 10);
        rg.fill();
        rg.lineWidth = 1.2;
        rg.strokeColor = hexToColor(done ? '#5C4E40' : '#D9A952');
        rg.roundRect(-59, -14, 118, 28, 10);
        rg.stroke();
        this.framed(rwPill, 'icons3-35', -38, 0, 20, done ? '#6A5B4B' : '#E8BC68');
        const rl = this.createLabel(rwPill, 'RT', 12, 0, 74, 22, 14, true);
        rl.string = `+${a.reward} 卷轴`;
        rl.color = hexToColor(done ? '#8C7E70' : '#FFE078');
        card.addChild(rwPill);

        const actBtn = createUINode('AActBtn', 118, 38);
        actBtn.setPosition(226, -22, 0);
        const ag = actBtn.addComponent(Graphics);
        if (ready) {
          ag.fillColor = hexToColor('#C97E1B');
          ag.roundRect(-59, -19, 118, 38, 12);
          ag.fill();
          ag.lineWidth = 2.0;
          ag.strokeColor = hexToColor('#FFE58A');
          ag.roundRect(-59, -19, 118, 38, 12);
          ag.stroke();
        } else {
          ag.fillColor = done ? new Color(36, 46, 36, 185) : new Color(54, 42, 34, 210);
          ag.roundRect(-59, -19, 118, 38, 12);
          ag.fill();
          ag.lineWidth = 1.3;
          ag.strokeColor = hexToColor(done ? '#56785A' : '#785E45');
          ag.roundRect(-59, -19, 118, 38, 12);
          ag.stroke();
        }
        const al = this.createLabel(actBtn, 'AT', 0, 0, 110, 26, 15, true);
        al.string = done ? '✓ 已领取' : ready ? '领 取' : '进行中';
        al.color = hexToColor(ready ? '#FFF9DE' : done ? '#8BB692' : '#BBA88F');
        if (ready) {
          actBtn.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
            e.propagationStopped = true;
            if (claim(f, a.id)) {
              this.saveProgress();
              this.archive(1);
            }
          });
        }
        card.addChild(actBtn);
      });
    } else {
      // ==================== 3. 每日挑战（地图实景横幅 + 倒计时 + 红金词条 + 首通礼盒 + 统领快捷栏） ====================
      const day = today();
      const level = dailyLevel(day);
      const stageIdx = Math.max(1, Math.min(7, level.stage ?? 1));
      const elem = level.element ?? stageElement(stageIdx);
      const elemMeta = HudController.ELEMENT_META[elem];
      const waveCount = chapters[stageIdx - 1]?.[3] ?? 8;
      const dailyDone = f.dailyWin === day;

      // 1. Horizontal Painted Stage Preview Banner (606 × 214)
      const bannerW = 606;
      const bannerH = 214;
      const bannerWrap = createUINode('DailyMapBanner', bannerW, bannerH);
      bannerWrap.setPosition(0, 298, 0);
      p.addChild(bannerWrap);

      const bMaskNode = createUINode('BannerClip', bannerW - 4, bannerH - 4);
      const bMask = bMaskNode.addComponent(Mask);
      bMask.type = Mask.Type.GRAPHICS_RECT;
      bannerWrap.addChild(bMaskNode);

      const mapImgNode = createUINode('DailyMapImg', bannerW, 840);
      mapImgNode.setPosition(0, 40, 0);
      const mapSp = mapImgNode.addComponent(Sprite);
      mapSp.sizeMode = Sprite.SizeMode.CUSTOM;
      const fallbackSf = this.assets.art.get('world');
      if (fallbackSf) mapSp.spriteFrame = fallbackSf;
      bMaskNode.addChild(mapImgNode);

      // Load today's real stage landscape art asynchronously into the banner
      resources.load(`art/land-${stageIdx}/spriteFrame`, SpriteFrame, (err, sf) => {
        if (!err && sf && mapImgNode.isValid) {
          mapSp.spriteFrame = sf;
        }
      });

      // Dark vignette gradient + crisp antique gold frame over the banner
      const bOvNode = createUINode('BannerOverlay', bannerW, bannerH);
      const bog = bOvNode.addComponent(Graphics);
      // Top & bottom atmospheric scrims for legible badges
      bog.fillColor = new Color(14, 10, 8, 138);
      bog.fillRect(-bannerW * 0.5 + 2, bannerH * 0.5 - 52, bannerW - 4, 50);
      bog.fillColor = new Color(14, 10, 8, 178);
      bog.fillRect(-bannerW * 0.5 + 2, -bannerH * 0.5 + 2, bannerW - 4, 72);
      bog.lineWidth = 2.6;
      bog.strokeColor = hexToColor('#E8BC66');
      bog.roundRect(-bannerW * 0.5, -bannerH * 0.5, bannerW, bannerH, 16);
      bog.stroke();
      bannerWrap.addChild(bOvNode);

      // Top-left badges: Wave count + Element attribute
      const wavePill = createUINode('DailyWavePill', 88, 28);
      wavePill.setPosition(-bannerW * 0.5 + 58, bannerH * 0.5 - 26, 0);
      const wpg = wavePill.addComponent(Graphics);
      wpg.fillColor = new Color(28, 20, 16, 225);
      wpg.roundRect(-44, -14, 88, 28, 12);
      wpg.fill();
      wpg.lineWidth = 1.4;
      wpg.strokeColor = hexToColor('#E8B95A');
      wpg.roundRect(-44, -14, 88, 28, 12);
      wpg.stroke();
      const wpl = this.createLabel(wavePill, 'WPT', 0, 0, 80, 22, 13, true);
      wpl.string = `${waveCount} 波敌潮`;
      wpl.color = hexToColor('#FFE69E');
      bannerWrap.addChild(wavePill);

      const dElemPill = createUINode('DailyElemPill', 74, 28);
      dElemPill.setPosition(-bannerW * 0.5 + 148, bannerH * 0.5 - 26, 0);
      const depg = dElemPill.addComponent(Graphics);
      const ec = hexToColor(elemMeta.color);
      depg.fillColor = new Color(26, 20, 24, 228);
      depg.roundRect(-37, -14, 74, 28, 12);
      depg.fill();
      depg.lineWidth = 1.5;
      depg.strokeColor = ec;
      depg.roundRect(-37, -14, 74, 28, 12);
      depg.stroke();
      const deg = createUINode('DEG', 20, 20);
      deg.setPosition(-17, 0, 0);
      this.drawMiniElementGlyph(deg.addComponent(Graphics), elem, 0, 0);
      dElemPill.addChild(deg);
      const del = this.createLabel(dElemPill, 'DEL', 12, 0, 38, 22, 13, true);
      del.string = `${elemMeta.label}系`;
      del.color = ec;
      bannerWrap.addChild(dElemPill);

      // Top-right live Beijing-time countdown pill
      const cdPill = createUINode('DailyCountdownPill', 168, 28);
      cdPill.setPosition(bannerW * 0.5 - 98, bannerH * 0.5 - 26, 0);
      const cdg = cdPill.addComponent(Graphics);
      cdg.fillColor = new Color(24, 18, 14, 230);
      cdg.roundRect(-84, -14, 168, 28, 12);
      cdg.fill();
      cdg.lineWidth = 1.4;
      cdg.strokeColor = hexToColor('#F2C566');
      cdg.roundRect(-84, -14, 168, 28, 12);
      cdg.stroke();
      const cdLbl = this.createLabel(cdPill, 'DailyCountdownTxt', 0, 0, 158, 22, 13, true);
      cdLbl.string = this.formatDailyCountdown();
      cdLbl.color = hexToColor('#FFE599');
      this.dailyCountdownLabel = cdLbl;
      this.dailyCountdownAccum = 0;
      bannerWrap.addChild(cdPill);

      // Bottom-left banner title & date
      const bTitle = this.createLabel(bannerWrap, 'DailyTitle', -86, -bannerH * 0.5 + 42, 410, 36, 26, true);
      bTitle.horizontalAlign = Label.HorizontalAlign.LEFT;
      bTitle.string = level.name;
      bTitle.color = hexToColor('#FFF4C4');
      bTitle.enableOutline = true;
      bTitle.outlineColor = hexToColor('#221108');
      bTitle.outlineWidth = 3;

      const bDate = this.createLabel(bannerWrap, 'DailyDate', -86, -bannerH * 0.5 + 16, 410, 22, 13, false);
      bDate.horizontalAlign = Label.HorizontalAlign.LEFT;
      bDate.string = `${new Date(day * 86400000).toISOString().slice(0, 10)} · 同日固定种子 · 独立于章节星级`;
      bDate.color = hexToColor('#E4CFA8');

      // 2. Red-Gold Daily Rule Modifier Badge Card
      const ruleCard = createUINode('DailyRuleCard', 606, 86);
      ruleCard.setPosition(0, 134, 0);
      this.drawWarmSubCard(
        ruleCard.addComponent(Graphics),
        606,
        86,
        new Color(62, 24, 20, 244),
        hexToColor('#E86C4A'),
        15,
        2.0,
      );
      p.addChild(ruleCard);

      const warnCircle = createUINode('WarnEmblem', 44, 44);
      warnCircle.setPosition(-256, 0, 0);
      const wg = warnCircle.addComponent(Graphics);
      wg.fillColor = hexToColor('#B82E1E');
      wg.circle(0, 0, 20);
      wg.fill();
      wg.lineWidth = 2.0;
      wg.strokeColor = hexToColor('#FFD572');
      wg.circle(0, 0, 20);
      wg.stroke();
      const wl = this.createLabel(warnCircle, 'WEx', 0, 1, 30, 30, 24, true);
      wl.string = '!';
      wl.color = hexToColor('#FFF5CC');
      ruleCard.addChild(warnCircle);

      const ruleBadge = this.createLabel(ruleCard, 'RuleHdr', 36, 20, 480, 22, 14, true);
      ruleBadge.horizontalAlign = Label.HorizontalAlign.LEFT;
      ruleBadge.string = '今日特殊词条 · 规则限制';
      ruleBadge.color = hexToColor('#FFB08A');

      const ruleText = this.createLabel(ruleCard, 'RuleVal', 36, -12, 480, 30, 20, true);
      ruleText.horizontalAlign = Label.HorizontalAlign.LEFT;
      ruleText.string = dailyRules[day % 3];
      ruleText.color = hexToColor('#FFF2C2');

      // 2B. Today's Enemy Preview Mini-Icon Strip
      const previewCard = createUINode('DailyEnemyPreviewCard', 606, 114);
      previewCard.setPosition(0, 22, 0);
      this.drawWarmSubCard(
        previewCard.addComponent(Graphics),
        606,
        114,
        new Color(40, 30, 24, 242),
        hexToColor('#8F6A3C'),
        15,
        1.6,
      );
      p.addChild(previewCard);

      const epHdr = this.createLabel(previewCard, 'EpHdr', 0, 40, 566, 22, 14, true);
      epHdr.horizontalAlign = Label.HorizontalAlign.LEFT;
      epHdr.string = '今日敌军预览 · 本关主要来袭单位';
      epHdr.color = hexToColor('#FFE6A2');

      const previewUnits = dailyPreviewRoles(day);
      const defs = this.assets.enemyAnims.enemies || [];
      const epGap = 94;
      const epStartX = -((previewUnits.length - 1) * epGap) * 0.5;
      previewUnits.forEach((entry, idx) => {
        const seen = !!f.discovered?.includes(entry.id);
        const ux = epStartX + idx * epGap;
        const slot = createUINode('DailyEnemy_' + entry.id, 84, 72);
        slot.setPosition(ux, -12, 0);

        const pBox = createUINode('Box', 54, 54);
        pBox.setPosition(0, 8, 0);
        const pbg = pBox.addComponent(Graphics);
        pbg.fillColor = entry.elite
          ? new Color(68, 34, 26, 245)
          : seen
            ? new Color(62, 49, 39, 240)
            : new Color(82, 70, 59, 236);
        pbg.roundRect(-27, -27, 54, 54, 12);
        pbg.fill();
        pbg.lineWidth = entry.elite ? 1.8 : 1.3;
        pbg.strokeColor = hexToColor(entry.elite ? '#FF8F52' : seen ? '#D4A55A' : '#74604E');
        pbg.roundRect(-27, -27, 54, 54, 12);
        pbg.stroke();
        slot.addChild(pBox);

        const unit = defs.find((u) => u.id === 'forest-' + entry.id) ?? defs.find((u) => u.id === skin(entry.id));
        const spPath = unit?.clips.idle?.frames[0]?.sprite.replace(/\.png$/, '');
        const imgNode = createUINode('EImg', 46, 46);
        const esp = imgNode.addComponent(Sprite);
        esp.sizeMode = Sprite.SizeMode.CUSTOM;
        pBox.addChild(imgNode);
        const fillEp = () => {
          if (!imgNode.isValid || !spPath) return;
          esp.spriteFrame = this.assets.enemySprites.get(spPath) ?? null;
          esp.color = seen ? Color.WHITE : new Color(22, 16, 14, 248);
        };
        fillEp();
        if (!esp.spriteFrame) {
          if (this.assets.ensureEnemyPreview) {
            void this.assets.ensureEnemyPreview(entry.id).then(() => fillEp(), () => {});
          } else {
            void this.assets.ready.then(fillEp, () => {});
          }
        }

        if (entry.elite) {
          const eb = createUINode('EBadge', 34, 16);
          eb.setPosition(14, 22, 0);
          const ebg = eb.addComponent(Graphics);
          ebg.fillColor = hexToColor('#C4341E');
          ebg.roundRect(-17, -8, 34, 16, 6);
          ebg.fill();
          ebg.lineWidth = 1.0;
          ebg.strokeColor = hexToColor('#FFE07A');
          ebg.roundRect(-17, -8, 34, 16, 6);
          ebg.stroke();
          const ebl = this.createLabel(eb, 'ET', 0, 0, 32, 14, 10, true);
          ebl.string = '精英';
          ebl.color = hexToColor('#FFF8DF');
          pBox.addChild(eb);
        }

        const nLbl = this.createLabel(slot, 'EName', 0, -28, 84, 18, 12, true);
        nLbl.string = seen ? roles[entry.id] : `未知#${entry.id + 1}`;
        nLbl.color = hexToColor(entry.elite ? '#FFC684' : seen ? '#EEDBB8' : '#A99684');
        previewCard.addChild(slot);
      });

      // 3. First-Clear Reward Treasure Box Card
      const rwBox = createUINode('DailyRewardBox', 606, 94);
      rwBox.setPosition(0, -94, 0);
      this.drawWarmSubCard(
        rwBox.addComponent(Graphics),
        606,
        94,
        dailyDone ? new Color(36, 44, 34, 232) : new Color(54, 40, 24, 244),
        hexToColor(dailyDone ? '#669B72' : '#F2C65E'),
        15,
        1.8,
      );
      p.addChild(rwBox);

      this.framed(rwBox, 'icons3-35', -246, 0, 56, dailyDone ? '#78B586' : '#FFE07A');

      const rwTitle = this.createLabel(rwBox, 'DailyRwTitle', -36, 17, 330, 26, 19, true);
      rwTitle.horizontalAlign = Label.HorizontalAlign.LEFT;
      rwTitle.string = '今日首通奖励礼盒';
      rwTitle.color = hexToColor(dailyDone ? '#A6DDB2' : '#FFF1BA');

      const rwDesc = this.createLabel(rwBox, 'DailyRwDesc', -36, -15, 330, 24, 15, false);
      rwDesc.horizontalAlign = Label.HorizontalAlign.LEFT;
      rwDesc.string = dailyDone ? '今日 +30 卷轴已领取 · 可继续练习冲榜' : '当日首次通关即领  +30 卷轴';
      rwDesc.color = hexToColor(dailyDone ? '#8EB897' : '#FFE084');

      const stChip = createUINode('DailyStatusChip', 112, 34);
      stChip.setPosition(224, 0, 0);
      const scg = stChip.addComponent(Graphics);
      scg.fillColor = dailyDone ? new Color(40, 88, 56, 235) : new Color(158, 96, 22, 235);
      scg.roundRect(-56, -17, 112, 34, 14);
      scg.fill();
      scg.lineWidth = 1.6;
      scg.strokeColor = hexToColor(dailyDone ? '#8CF2A8' : '#FFE285');
      scg.roundRect(-56, -17, 112, 34, 14);
      scg.stroke();
      const scl = this.createLabel(stChip, 'STxt', 0, 0, 104, 24, 14, true);
      scl.string = dailyDone ? '✓ 已达成' : '+30 卷轴';
      scl.color = hexToColor('#FFF9DF');
      rwBox.addChild(stChip);

      // 4. Compact Active Commander + Quick Switch Bar
      const cmdCfg = ConfigStore.getHero(this.selectedMenuHero);
      const cmdBar = createUINode('DailyCommanderBar', 606, 90);
      cmdBar.setPosition(0, -198, 0);
      this.drawWarmSubCard(
        cmdBar.addComponent(Graphics),
        606,
        92,
        new Color(44, 33, 26, 242),
        hexToColor('#9B7644'),
        15,
      );
      p.addChild(cmdBar);

      this.addCircularHeroAvatar(cmdBar, this.selectedMenuHero, -246, 0, 58, cmdCfg.colorHex);

      const cTitle = this.createLabel(cmdBar, 'DailyCmdName', -34, 16, 330, 28, 18, true);
      cTitle.horizontalAlign = Label.HorizontalAlign.LEFT;
      cTitle.string = `出战统领 · ${cmdCfg.title} (${cmdCfg.aiName})`;
      cTitle.color = hexToColor('#FFF0C0');

      const cs = cmdCfg.commanderStats;
      const cSub = this.createLabel(cmdBar, 'DailyCmdStats', -34, -16, 330, 22, 13, false);
      cSub.horizontalAlign = Label.HorizontalAlign.LEFT;
      cSub.string = `血${cs.maxHp}  攻${cs.attack}  射程${cs.range}  ·  ${cmdCfg.commanderSkillName}`;
      cSub.color = hexToColor('#D9C5A5');

      const swBtn = createUINode('QuickSwitchCmdBtn', 118, 42);
      swBtn.setPosition(222, 0, 0);
      const swg = swBtn.addComponent(Graphics);
      swg.fillColor = new Color(68, 48, 32, 245);
      swg.roundRect(-59, -21, 118, 42, 12);
      swg.fill();
      swg.lineWidth = 1.8;
      swg.strokeColor = hexToColor('#E8BE68');
      swg.roundRect(-59, -21, 118, 42, 12);
      swg.stroke();
      const swl = this.createLabel(swBtn, 'SWTxt', 0, 0, 110, 26, 15, true);
      swl.string = '切换统领 ↻';
      swl.color = hexToColor('#FFF2C2');
      swBtn.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
        e.propagationStopped = true;
        const ids = ConfigStore.heroIds;
        const next = ids[(ids.indexOf(this.selectedMenuHero) + 1) % ids.length];
        this.selectedMenuHero = next;
        DouyinPlatform.setStorage('last_commander', next);
        this.archive(2);
      });
      cmdBar.addChild(swBtn);

      // 5. Highlighted Medieval Fantasy "开始挑战" CTA
      const goBtn = createUINode('DailyStartBtn', 380, 74);
      goBtn.setPosition(0, -314, 0);
      const gg = goBtn.addComponent(Graphics);
      gg.fillColor = new Color(14, 8, 5, 175);
      gg.roundRect(-190, -41, 380, 74, 20);
      gg.fill();
      gg.fillColor = hexToColor('#341A0B');
      gg.roundRect(-190, -37, 380, 74, 20);
      gg.fill();
      gg.fillColor = hexToColor('#B57620');
      gg.roundRect(-187, -34, 374, 68, 18);
      gg.fill();
      gg.fillColor = hexToColor('#F8D270');
      gg.roundRect(-187, -30, 374, 64, 18);
      gg.fill();
      gg.fillColor = hexToColor('#962810');
      gg.roundRect(-182, -30, 364, 60, 15);
      gg.fill();
      gg.fillColor = hexToColor('#CB421C');
      gg.roundRect(-182, -25, 364, 55, 15);
      gg.fill();
      gg.fillColor = new Color(255, 232, 175, 40);
      gg.roundRect(-176, 3, 352, 22, 11);
      gg.fill();
      p.addChild(goBtn);

      const gl = this.createLabel(goBtn, 'DailyGoTxt', 0, 1, 320, 42, 26, true);
      gl.string = '开 始 挑 战';
      gl.color = hexToColor('#FFF8DF');
      gl.enableOutline = true;
      gl.outlineColor = hexToColor('#461908');
      gl.outlineWidth = 3;
      goBtn.on(Node.EventType.TOUCH_START, (e: { propagationStopped?: boolean }) => {
        e.propagationStopped = true;
        goBtn.setScale(0.94, 0.92, 1);
      });
      goBtn.on(Node.EventType.TOUCH_CANCEL, (e: { propagationStopped?: boolean }) => {
        e.propagationStopped = true;
        goBtn.setScale(1, 1, 1);
      });
      goBtn.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
        e.propagationStopped = true;
        goBtn.setScale(1, 1, 1);
        this.selectedMenuLevel = dailyLevel();
        this.selectHero();
      });
    }
  }

  private research(tree = 0, confirmReset = false) {
    this.clearModal();
    this.activeModalKind = 'menu';
    const panelW = 676;
    const panelH = 1170;
    const p = this.createModalBackdrop(panelW, panelH, '科技研究院');
    const onClose = this.buildCloseReturnAction();

    // Independent top-right scroll currency capsule + standard golden × close button
    const curCapsule = createUINode('ResearchScrollCapsule', 132, 40);
    curCapsule.setPosition(panelW * 0.5 - 142, panelH * 0.5 - 40, 0);
    this.drawWarmSubCard(
      curCapsule.addComponent(Graphics),
      132,
      40,
      new Color(44, 32, 22, 245),
      hexToColor('#E8BC64'),
      18,
      1.8,
    );
    this.framed(curCapsule, 'icons3-35', -42, 0, 26, '#F2C564');
    const curLbl = this.createLabel(curCapsule, 'CurVal', 14, 0, 76, 28, 18, true);
    curLbl.string = String(this.progress.scrolls);
    curLbl.color = hexToColor('#FFE599');
    p.addChild(curCapsule);

    this.buildModalCloseBtn(p, panelW * 0.5 - 38, panelH * 0.5 - 40, onClose);

    // Fixed warm-gold active tab / dark warm-brown inactive tab bar
    ['陨石降临', '雷霆召唤', '友军支援'].forEach((name, i) => {
      this.buildFantasyTab(
        p,
        (i - 1) * 204,
        468,
        192,
        48,
        name,
        tree === i,
        () => this.research(i),
      );
    });

    // Summary Strip: Invested Points & Total Scrolls + One-Click Reset (full refund)
    const spent = researchSpent(this.progress);
    const sumStrip = createUINode('ResearchSummaryStrip', 636, 44);
    sumStrip.setPosition(0, 412, 0);
    this.drawWarmSubCard(
      sumStrip.addComponent(Graphics),
      636,
      44,
      new Color(42, 31, 24, 244),
      hexToColor('#8F6A3C'),
      13,
      1.5,
    );
    const spentLbl = this.createLabel(sumStrip, 'SpentLbl', -104, 0, 400, 26, 15, true);
    spentLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
    spentLbl.string = `已投入 ${spent.points} 点 · 共消耗 ${spent.scrolls} 卷轴`;
    spentLbl.color = hexToColor('#FFE8AA');

    const canReset = spent.points > 0;
    const resetBtn = createUINode('ResetTechBtn', 188, 32);
    resetBtn.setPosition(212, 0, 0);
    const rbg = resetBtn.addComponent(Graphics);
    rbg.fillColor = canReset ? hexToColor('#9C3B22') : new Color(46, 37, 30, 215);
    rbg.roundRect(-94, -16, 188, 32, 11);
    rbg.fill();
    rbg.lineWidth = canReset ? 1.8 : 1.2;
    rbg.strokeColor = hexToColor(canReset ? '#FFD472' : '#705840');
    rbg.roundRect(-94, -16, 188, 32, 11);
    rbg.stroke();
    const rbl = this.createLabel(resetBtn, 'RBtnTxt', 0, 0, 180, 22, 13, true);
    rbl.string = canReset ? '一键重置（全额返还）' : '一键重置';
    rbl.color = hexToColor(canReset ? '#FFF8DF' : '#9B8A76');
    if (canReset) {
      resetBtn.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
        e.propagationStopped = true;
        this.research(tree, true);
      });
    }
    sumStrip.addChild(resetBtn);
    p.addChild(sumStrip);

    // Clipped vertical scroll viewport so all nodes + connector lines breathe cleanly below summary strip
    const viewW = 636;
    const viewH = 918;
    const viewport = createUINode('ResearchViewport', viewW, viewH);
    viewport.setPosition(0, -90, 0);
    const vMask = viewport.addComponent(Mask);
    vMask.type = Mask.Type.GRAPHICS_RECT;
    p.addChild(viewport);

    const nodes = branches[tree];
    const rowCount = Math.ceil((nodes.length - 1) / 2) + 1;
    const baseCardW = 290;
    const rootCardW = 472;
    const cardH = 114;
    const rowStep = 142;
    const contentH = Math.max(viewH, rowCount * rowStep + 36);
    const content = createUINode('ResearchContent', viewW, contentH);
    content.setPosition(0, 0, 0);
    viewport.addChild(content);

    const nodePos = (idx: number): { x: number; y: number } => {
      const col = idx === 0 ? 0 : idx % 2 ? -154 : 154;
      const row = idx === 0 ? 0 : Math.ceil(idx / 2);
      const y = viewH * 0.5 - 74 - row * rowStep;
      return { x: col, y };
    };

    // 1. Tech Tree Orthogonal Connector Lines (rendered behind cards!)
    const linesNode = createUINode('TechTreeLines', viewW, contentH);
    const lg = linesNode.addComponent(Graphics);
    nodes.forEach(([, , , , requires], idx) => {
      if (!requires.length) return;
      const child = nodePos(idx);
      const childTopY = child.y + cardH * 0.5;
      for (const reqIdx of requires) {
        const parentPos = nodePos(reqIdx);
        const parentBotY = parentPos.y - cardH * 0.5;
        const parentUnlocked = researchStatus(this.progress, tree, reqIdx).n > 0;
        const midY = (parentBotY + childTopY) * 0.5;
        if (parentUnlocked) {
          lg.lineWidth = 6.5;
          lg.strokeColor = new Color(255, 206, 86, 68);
          lg.moveTo(parentPos.x, parentBotY);
          lg.lineTo(parentPos.x, midY);
          lg.lineTo(child.x, midY);
          lg.lineTo(child.x, childTopY);
          lg.stroke();

          lg.lineWidth = 2.8;
          lg.strokeColor = hexToColor('#FFE078');
          lg.moveTo(parentPos.x, parentBotY);
          lg.lineTo(parentPos.x, midY);
          lg.lineTo(child.x, midY);
          lg.lineTo(child.x, childTopY);
          lg.stroke();
        } else {
          lg.lineWidth = 2.2;
          lg.strokeColor = new Color(112, 90, 68, 128);
          lg.moveTo(parentPos.x, parentBotY);
          lg.lineTo(parentPos.x, midY);
          lg.lineTo(child.x, midY);
          lg.lineTo(child.x, childTopY);
          lg.stroke();
        }
      }
    });
    content.addChild(linesNode);

    const coreMetaLines = [
      '基础伤害 350 · 冷却 60秒',
      '基础伤害 220 · 冷却 45秒',
      '基础 2名剑士 · 冷却 50秒',
    ];

    // 2. 4-State Tech Node Cards (explicit scroll cost + core skill base stats on idx===0)
    nodes.forEach(([name, max, , , , effect], i) => {
      const { n, cost, allowed, reason } = researchStatus(this.progress, tree, i);
      const isMax = n >= max;
      const isUpgraded = n > 0 && !isMax;
      const isLocked = !allowed && n === 0;
      const { x, y } = nodePos(i);
      const cardW = i === 0 ? rootCardW : baseCardW;

      const card = createUINode('Research' + i, cardW, cardH);
      card.setPosition(x, y, 0);
      const cg = card.addComponent(Graphics);

      if (isMax) {
        this.drawWarmSubCard(cg, cardW, cardH, new Color(62, 46, 22, 248), hexToColor('#FFD762'), 14, 2.5);
        cg.lineWidth = 1.2;
        cg.strokeColor = new Color(255, 242, 180, 140);
        cg.roundRect(-cardW * 0.5 + 4, -cardH * 0.5 + 4, cardW - 8, cardH - 8, 11);
        cg.stroke();
      } else if (allowed) {
        cg.lineWidth = 4.6;
        cg.strokeColor = new Color(255, 212, 96, 62);
        cg.roundRect(-cardW * 0.5 - 2, -cardH * 0.5 - 2, cardW + 4, cardH + 4, 16);
        cg.stroke();
        this.drawWarmSubCard(cg, cardW, cardH, new Color(56, 44, 24, 248), hexToColor('#FFE078'), 14, 2.3);
      } else if (isUpgraded) {
        this.drawWarmSubCard(cg, cardW, cardH, new Color(42, 46, 34, 242), hexToColor('#9EC478'), 14, 1.8);
      } else {
        this.drawWarmSubCard(cg, cardW, cardH, new Color(33, 27, 23, 226), hexToColor('#5B4A3C'), 14, 1.3);
      }
      content.addChild(card);

      // Left tech icon inside warm square frame
      const iconKey = 'icons3-' + ([0, 11, 22][tree] + i);
      const iconX = -cardW * 0.5 + 44;
      this.framed(
        card,
        iconKey,
        iconX,
        2,
        60,
        isMax ? '#FFE17A' : allowed ? '#FFD86A' : isUpgraded ? '#A2C97D' : '#6A5848',
      );
      if (isLocked) {
        const lockOv = createUINode('TechLockOv', 68, 68);
        lockOv.setPosition(iconX, 2, 0);
        const lvg = lockOv.addComponent(Graphics);
        lvg.fillColor = new Color(18, 14, 12, 115);
        lvg.roundRect(-30, -30, 60, 60, 6);
        lvg.fill();
        this.drawMiniLockBadge(lvg, 24, 24);
        card.addChild(lockOv);
      }

      // Top-right Title + Explicit Scroll Cost / MAX Badge
      const textStartX = iconX + 42;
      const textW = cardW * 0.5 - textStartX - 10;
      const titleW = Math.max(120, textW - 76);
      const titleLbl = this.createLabel(card, 'RT', textStartX + titleW * 0.5, 34, titleW, 26, 17, true);
      titleLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
      titleLbl.string = name;
      titleLbl.color = hexToColor(isMax ? '#FFE88A' : allowed ? '#FFF4C8' : isLocked ? '#9E8D7C' : '#E8D8B8');

      // Right-corner chip ALWAYS displays MAX or scroll cost (`消耗 X卷`)
      const chipW = isMax ? 56 : 70;
      const chip = createUINode('RChip', chipW, 24);
      chip.setPosition(cardW * 0.5 - chipW * 0.5 - 10, 34, 0);
      const chg = chip.addComponent(Graphics);
      chg.fillColor = isMax
        ? hexToColor('#B87C18')
        : allowed
          ? hexToColor('#C47A18')
          : new Color(28, 21, 16, 228);
      chg.roundRect(-chipW * 0.5, -12, chipW, 24, 9);
      chg.fill();
      chg.lineWidth = 1.3;
      chg.strokeColor = hexToColor(isMax || allowed ? '#FFE384' : '#856A4D');
      chg.roundRect(-chipW * 0.5, -12, chipW, 24, 9);
      chg.stroke();
      const chl = this.createLabel(chip, 'RC', 0, 0, chipW - 4, 20, 12, true);
      chl.string = isMax ? 'MAX' : `${cost}卷`;
      chl.color = hexToColor(isMax || allowed ? '#FFF9DE' : '#E2BA74');
      card.addChild(chip);

      // Middle effect description (with base damage & cooldown on core skill nodes)
      const effText = i === 0 ? `${effect} · ${coreMetaLines[tree]}` : effect;
      const effLbl = this.createLabel(card, 'REff', textStartX + textW * 0.5, 4, textW, 34, 13, false);
      effLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
      effLbl.string = effText;
      effLbl.color = hexToColor(isLocked ? '#998776' : '#E4D2B4');

      // Bottom row: Pips or Explicit Cost + Unlock Condition
      if (isUpgraded || isMax) {
        const pipNode = createUINode('RPips', textW, 20);
        pipNode.setPosition(textStartX + textW * 0.5, -34, 0);
        const pg = pipNode.addComponent(Graphics);
        const segGap = 4;
        const pipArea = Math.min(130, textW * 0.58);
        const segW = Math.min(34, (pipArea - (max - 1) * segGap) / Math.max(1, max));
        for (let s = 0; s < max; s++) {
          const sx = -textW * 0.5 + s * (segW + segGap);
          pg.fillColor = s < n ? hexToColor(isMax ? '#FFD862' : '#7BE294') : new Color(22, 16, 12, 225);
          pg.roundRect(sx, -5, segW, 10, 4);
          pg.fill();
          pg.lineWidth = 1.0;
          pg.strokeColor = hexToColor(s < n ? '#FFF0A8' : '#6A533C');
          pg.roundRect(sx, -5, segW, 10, 4);
          pg.stroke();
        }
        const subSt = this.createLabel(pipNode, 'RSub', textW * 0.5 - 48, 0, 96, 20, 12, true);
        subSt.horizontalAlign = Label.HorizontalAlign.RIGHT;
        subSt.string = isMax ? '已满级' : allowed ? `升 ${cost}卷` : `${n}/${max}·${cost}卷`;
        subSt.color = hexToColor(isMax ? '#FFE47A' : allowed ? '#FFE084' : '#D4B88E');
        card.addChild(pipNode);
      } else {
        const condLbl = this.createLabel(card, 'RCond', textStartX + textW * 0.5, -34, textW, 24, 12, true);
        condLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
        condLbl.string = allowed ? `✦ 消耗: ${cost}卷轴 · 点击研究` : `消耗:${cost}卷 · 🔒 ${reason}`;
        condLbl.color = hexToColor(allowed ? '#FFE07A' : '#E29E72');
      }

      if (allowed) {
        card.on(Node.EventType.TOUCH_START, (e: { propagationStopped?: boolean }) => {
          e.propagationStopped = true;
          card.setScale(0.96, 0.96, 1);
        });
        card.on(Node.EventType.TOUCH_CANCEL, (e: { propagationStopped?: boolean }) => {
          e.propagationStopped = true;
          card.setScale(1, 1, 1);
        });
        card.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
          e.propagationStopped = true;
          card.setScale(1, 1, 1);
          if (research(this.progress, tree, i)) {
            this.saveProgress();
            this.research(tree);
          }
        });
      }
    });

    const sbNode = createUINode('ResearchScrollbar', viewW, viewH);
    sbNode.setPosition(0, -90, 0);
    const sbGfx = sbNode.addComponent(Graphics);
    p.addChild(sbNode);
    this.attachVerticalScroll(viewport, content, viewW, viewH, contentH, sbGfx);

    if (confirmReset && canReset) {
      const cDim = createUINode('ResetConfirmDim', 720, 1280);
      const cdg = cDim.addComponent(Graphics);
      cdg.fillColor = new Color(10, 8, 6, 175);
      cdg.fillRect(-360, -640, 720, 1280);
      cDim.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
        e.propagationStopped = true;
        cDim.destroy();
      });
      p.addChild(cDim);

      const box = createUINode('ResetConfirmBox', 520, 276);
      this.drawWarmSubCard(
        box.addComponent(Graphics),
        520,
        276,
        new Color(42, 28, 22, 252),
        hexToColor('#F0C060'),
        18,
        2.4,
      );
      box.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
        e.propagationStopped = true;
      });
      cDim.addChild(box);

      const bt = this.createLabel(box, 'BT', 0, 92, 460, 32, 22, true);
      bt.string = '重置全部科技研究院';
      bt.color = hexToColor('#FFF0BD');

      const bd = this.createLabel(box, 'BD', 0, 22, 460, 64, 16, false);
      bd.lineHeight = 24;
      bd.string = `将清空全部 3 系科技节点（共 ${spent.points} 点）\n并 100% 返还已投入的 ${spent.scrolls} 卷轴`;
      bd.color = hexToColor('#EDE0C8');

      this.createActionButton(box, 'CancelReset', -116, -78, 196, 54, '取消', new Color(64, 52, 44, 245), () => {
        this.research(tree);
      });
      this.createActionButton(box, 'DoReset', 116, -78, 196, 54, '确认重置返还', new Color(166, 54, 26, 255), () => {
        resetResearch(this.progress);
        this.saveProgress();
        this.research(tree);
      });
    }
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
    this.draftGlowFrames = [];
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
        const gn = createUINode('DraftGlow_' + i, 634, 164);
        gn.setPosition(0, cy, 0);
        const gsp = gn.addComponent(Sprite);
        gsp.sizeMode = Sprite.SizeMode.CUSTOM;
        gsp.type = Sprite.Type.SLICED;
        gsp.spriteFrame = UiSpriteCache.border9;
        gsp.color = new Color(255, 214, 72, 180);
        glowLayer.addChild(gn);
        this.draftGlowFrames.push(gsp);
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

  private showOwnedBlessingsModal(s: GameState): void {
    this.clearModal();
    this.activeModalKind = 'stats';
    const a = s.run!;
    const p = this.createModalBackdrop(640, 960, `已选战场赐福 (${a.used.length})`);
    this.buildModalCloseBtn(p, 640 * 0.5 - 38, 960 * 0.5 - 40, () => this.clearModal());

    // Active set bonuses summary strip
    const activeSets = Object.keys(familyEffects)
      .map((tag) => {
        const n = familyCount(a.used, tag);
        const bonus = familyBonus(tag, n);
        if (n === 0) return null;
        const suf = tag === '经济' ? '金' : '%';
        return bonus > 0 ? `${tag}×${n}(+${bonus}${suf})` : `${tag}×${n}`;
      })
      .filter(Boolean);
    const setSummary = this.createLabel(p, 'OwnedSetSum', 0, 392, 580, 34, 15, true);
    setSummary.string = activeSets.length
      ? `流派共鸣：${activeSets.join('  ·  ')}`
      : '尚未激活套装共鸣（同系 2 件起激活）';
    setSummary.color = hexToColor(activeSets.length ? '#FFD868' : '#C9B594');

    const viewW = 588;
    const viewH = 660;
    const viewport = createUINode('OwnedBlessingsViewport', viewW, viewH);
    viewport.setPosition(0, 12, 0);
    const vMask = viewport.addComponent(Mask);
    vMask.type = Mask.Type.GRAPHICS_RECT;
    p.addChild(viewport);

    const cardH = 88;
    const gap = 10;
    const contentH = Math.max(viewH, a.used.length * (cardH + gap) + 10);
    const content = createUINode('OwnedBlessingsContent', viewW, contentH);
    viewport.addChild(content);

    const gradeCols = ['#B8D4F5', '#FFE078', '#E29EFF'];
    a.used.forEach((id, idx) => {
      const gIdx = Math.floor(id / 100);
      const cIdx = (id % 100) * 2;
      const cardName = cards[gIdx]?.[cIdx] ?? `赐福 #${id}`;
      const cardDesc = cards[gIdx]?.[cIdx + 1] ?? '';
      const tag = family(id);
      const cy = viewH * 0.5 - 6 - cardH * 0.5 - idx * (cardH + gap);

      const card = createUINode('OwnedCard_' + id, 572, cardH);
      card.setPosition(-4, cy, 0);
      this.drawWarmSubCard(
        card.addComponent(Graphics),
        572,
        cardH,
        new Color(44, 33, 26, 244),
        hexToColor(gradeCols[gIdx] ?? '#D8AE5E'),
        13,
        1.6,
      );
      this.framed(card, `icons${gIdx}-${id % 36}`, -236, 0, 56, gradeCols[gIdx] ?? '#E2B45E');

      const nLbl = this.createLabel(card, 'N', 28, 17, 420, 26, 17, true);
      nLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
      nLbl.string = `${cardName} · ${tag}（${grades[gIdx] ?? '普通'}）`;
      nLbl.color = hexToColor(gradeCols[gIdx] ?? '#FFE8A6');

      const dLbl = this.createLabel(card, 'D', 28, -15, 420, 24, 14, false);
      dLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
      dLbl.string = cardDesc;
      dLbl.color = hexToColor('#EDE0C8');
      content.addChild(card);
    });

    const sbNode = createUINode('OwnedScrollbar', viewW, viewH);
    sbNode.setPosition(0, 12, 0);
    const sbGfx = sbNode.addComponent(Graphics);
    p.addChild(sbNode);
    this.attachVerticalScroll(viewport, content, viewW, viewH, contentH, sbGfx);

    this.createActionButton(p, 'OwnedToSets', -126, -402, 220, 54, '查看套装详情', new Color(74, 52, 28, 240), () => {
      this.showSets(s, false);
    });
    this.createActionButton(p, 'OwnedClose', 126, -402, 220, 54, '返回战场', new Color(42, 95, 77, 255), () => {
      this.clearModal();
    });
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
    const dimFill = createUINode('DimFill', 720, 1280);
    UiSpriteCache.attachSolid(dimFill, new Color(8, 12, 22, 140));
    scrim.addChild(dimFill);
    scrim.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
      this.clearModal();
    });
    this.modalRoot.addChild(scrim);

    // Compact adaptive card centered on screen (40%~50% height, zero dead space)
    const panel = createUINode('BattleStatsPanel', panelW, panelH);
    this.attachRoundedPanel(
      panel,
      panelW,
      panelH,
      new Color(28, 30, 42, 240),
      hexToColor('#DFB567'),
    );
    panel.addComponent(BlockInputEvents);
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
    UiSpriteCache.attachRoundedBox(
      kpiBox,
      572,
      64,
      new Color(16, 20, 32, 205),
      new Color(214, 178, 102, 120),
    );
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

  private static readonly HERO_WEAPON_META: Record<
    HeroId,
    { weaponName: string; roleShort: string; skillHighlight: string }
  > = {
    deepseek: { weaponName: '鲸跃神弩', roleShort: '游侠', skillHighlight: '✦ 易伤 +35% · 持续 6 秒 · 吸引集火' },
    claude: { weaponName: '炽纹法典炮', roleShort: '炮手', skillHighlight: '✦ 灼烧火域 5 秒 · 范围持续伤害' },
    chatgpt: { weaponName: '龙鳞盾枪', roleShort: '重盾', skillHighlight: '✦ 龙鳞盾墙 5 秒 · 阻挡推进并削甲' },
    gemini: { weaponName: '双星轨环', roleShort: '法师', skillHighlight: '✦ 定向星轨廊 4.5 秒 · 持续贯通杀伤' },
    doubao: { weaponName: '极寒霜铃', roleShort: '控场', skillHighlight: '✦ 群体冰冻 3 秒 · 范围法术爆发' },
  };

  private drawInlinePadlock(g: Graphics, cx: number, cy: number, colorHex = '#9E8D7A'): void {
    const col = hexToColor(colorHex);
    g.lineWidth = 1.6;
    g.strokeColor = col;
    g.moveTo(cx - 3.4, cy + 1.5);
    g.arc(cx, cy + 1.5, 3.4, Math.PI, 0, true);
    g.stroke();
    g.fillColor = col;
    g.roundRect(cx - 4.8, cy - 5.2, 9.6, 7.0, 1.6);
    g.fill();
    g.fillColor = new Color(34, 25, 20, 255);
    g.circle(cx, cy - 1.8, 1.2);
    g.fill();
  }

  private drawSoftBacklightSprite(parent: Node, x: number, y: number, w: number, h: number, color: Color, alpha: number): void {
    const softSf = this.lobby?.getSoftRadialSpriteFrame?.();
    if (softSf) {
      const n = createUINode('PrepGlow', w, h);
      n.setPosition(x, y, 0);
      const sp = n.addComponent(Sprite);
      sp.sizeMode = Sprite.SizeMode.CUSTOM;
      sp.spriteFrame = softSf;
      sp.color = new Color(color.r, color.g, color.b, alpha);
      parent.addChild(n);
    }
  }

  private selectHero(): void {
    this.clearModal();
    this.activeModalKind = 'menu';

    const lvl = this.selectedMenuLevel;
    const isCampaign = lvl.difficulty !== 3 && lvl.daily === undefined;
    const stageNum = Math.max(1, Math.min(15, lvl.stage ?? 1));
    const panelW = 676;
    const panelH = 1148;
    const panel = this.createModalBackdrop(panelW, panelH, `${lvl.name} · 战前准备`);

    // 1. Unified Top-Right Golden × Close Button (returns to World Map / Home / Daily tab)
    const onClose =
      lvl.daily !== undefined
        ? () => this.archive(2)
        : this.buildCloseReturnAction();
    this.buildModalCloseBtn(panel, panelW * 0.5 - 38, panelH * 0.5 - 40, onClose);

    // Optional transient lock toast hint label (hidden unless tapping locked difficulty)
    let lockHintLbl: Label | null = null;

    // 2. Independent 3-Slot Difficulty Segmented Bar (简单 / 困难 / 噩梦)
    if (isCampaign) {
      const segWrap = createUINode('DifficultySegmentBar', 608, 54);
      segWrap.setPosition(0, 456, 0);
      this.drawWarmSubCard(
        segWrap.addComponent(Graphics),
        608,
        54,
        new Color(26, 19, 15, 240),
        hexToColor('#7E5E39'),
        15,
        1.6,
      );
      panel.addChild(segWrap);

      for (let d = 0; d < 3; d++) {
        const open = unlocked(this.progress, stageNum, d);
        const active = lvl.difficulty === d;
        const stars = this.progress.stars[scenario(stageNum, d).id] ?? 0;
        const segW = 194;
        const segH = 44;
        const sx = (d - 1) * 200;

        const seg = createUINode('DiffSeg_' + d, segW, segH);
        seg.setPosition(sx, 0, 0);
        const sg = seg.addComponent(Graphics);
        if (active) {
          sg.fillColor = hexToColor('#9B5E16');
          sg.roundRect(-segW * 0.5, -segH * 0.5, segW, segH, 11);
          sg.fill();
          sg.fillColor = hexToColor('#CE8724');
          sg.roundRect(-segW * 0.5, -segH * 0.5 + 3, segW, segH - 3, 11);
          sg.fill();
          sg.fillColor = new Color(255, 242, 190, 40);
          sg.roundRect(-segW * 0.5 + 4, 2, segW - 8, segH * 0.5 - 4, 8);
          sg.fill();
          sg.lineWidth = 2.2;
          sg.strokeColor = hexToColor('#FFE68E');
          sg.roundRect(-segW * 0.5, -segH * 0.5, segW, segH, 11);
          sg.stroke();
        } else if (open) {
          sg.fillColor = new Color(42, 31, 24, 225);
          sg.roundRect(-segW * 0.5, -segH * 0.5, segW, segH, 11);
          sg.fill();
          sg.lineWidth = 1.2;
          sg.strokeColor = hexToColor('#6B5035');
          sg.roundRect(-segW * 0.5, -segH * 0.5, segW, segH, 11);
          sg.stroke();
        } else {
          // Desaturated locked segment with real vector padlock icon (NO 汉字 "锁"!)
          sg.fillColor = new Color(32, 26, 22, 196);
          sg.roundRect(-segW * 0.5, -segH * 0.5, segW, segH, 11);
          sg.fill();
          sg.lineWidth = 1.0;
          sg.strokeColor = new Color(92, 76, 62, 145);
          sg.roundRect(-segW * 0.5, -segH * 0.5, segW, segH, 11);
          sg.stroke();
          this.drawInlinePadlock(sg, -34, 0, '#9E8C79');
        }
        segWrap.addChild(seg);

        const txt = this.createLabel(
          seg,
          'DTxt',
          open ? (stars > 0 ? -16 : 0) : 10,
          0,
          140,
          30,
          active ? 19 : 17,
          true,
        );
        txt.string = difficulties[d];
        txt.color = hexToColor(active ? '#FFF9DF' : open ? '#D7C2A2' : '#8C7B6B');
        txt.enableOutline = true;
        txt.outlineColor = hexToColor(active ? '#462006' : '#1E140E');
        txt.outlineWidth = active ? 2.2 : 1.4;

        if (open && stars > 0) {
          const stLbl = this.createLabel(seg, 'DStar', 44, 0, 62, 22, 12, true);
          stLbl.string = '★'.repeat(stars);
          stLbl.color = hexToColor('#FFE056');
        }

        seg.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
          e.propagationStopped = true;
          if (open) {
            if (lvl.difficulty !== d) {
              this.selectedMenuLevel = scenario(stageNum, d);
              this.selectHero();
            }
          } else if (lockHintLbl && lockHintLbl.isValid) {
            lockHintLbl.string = `先通关本关【${difficulties[d - 1]}】难度后解锁【${difficulties[d]}】`;
            lockHintLbl.color = hexToColor('#FFAE78');
          }
        });
      }
    } else {
      const modeBanner = createUINode('SpecialModeBar', 608, 48);
      modeBanner.setPosition(0, 456, 0);
      this.drawWarmSubCard(
        modeBanner.addComponent(Graphics),
        608,
        48,
        new Color(54, 34, 24, 240),
        hexToColor('#E8B65E'),
        14,
      );
      const mLbl = this.createLabel(modeBanner, 'MT', 0, 0, 560, 30, 18, true);
      mLbl.string = lvl.daily !== undefined ? `每日挑战 · ${dailyRules[lvl.daily % 3]}` : '无尽守城模式 · 挑战极限波次';
      mLbl.color = hexToColor('#FFE69A');
      panel.addChild(modeBanner);
    }

    // 3. Encapsulated Stage Pre-Battle Intel Card (Tags + Core Threat + Tactical Brief)
    const intelW = 608;
    const intelH = 122;
    const intelCard = createUINode('StageIntelCard', intelW, intelH);
    intelCard.setPosition(0, 354, 0);
    this.drawWarmSubCard(
      intelCard.addComponent(Graphics),
      intelW,
      intelH,
      new Color(45, 33, 26, 244),
      hexToColor('#9B7442'),
      16,
      1.7,
    );
    panel.addChild(intelCard);

    const chap = chapters[stageNum - 1];
    const terrainFeature = chap?.[0]?.split('·')[1]?.trim() ?? '多路攻防';
    const eliteThreat = chap?.[1] ?? '精英敌潮';
    const tactTip = chap?.[2] ?? lvl.focusTip;
    const waveCount = chap?.[3] ?? 8;
    const elem = lvl.element ?? stageElement(stageNum);
    const elemMeta = HudController.ELEMENT_META[elem];
    const diffIdx = lvl.difficulty ?? 0;
    const diffColors = ['#5EE094', '#FFB74D', '#FF6E5E', '#D196FF'];

    // Row 1: Structured stage attribute pills (Terrain + Difficulty + Element + Waves)
    const tagRowY = 36;
    const drawTagPill = (px: number, pw: number, text: string, textHex: string, fillCol: Color, withElemGlyph = false) => {
      const n = createUINode('IntelTag', pw, 26);
      n.setPosition(px, tagRowY, 0);
      const g = n.addComponent(Graphics);
      g.fillColor = fillCol;
      g.roundRect(-pw * 0.5, -13, pw, 26, 11);
      g.fill();
      g.lineWidth = 1.2;
      g.strokeColor = hexToColor(textHex);
      g.roundRect(-pw * 0.5, -13, pw, 26, 11);
      g.stroke();
      if (withElemGlyph) {
        const gn = createUINode('EG', 18, 18);
        gn.setPosition(-pw * 0.5 + 16, 0, 0);
        this.drawMiniElementGlyph(gn.addComponent(Graphics), elem, 0, 0);
        n.addChild(gn);
      }
      const l = this.createLabel(n, 'L', withElemGlyph ? 10 : 0, 0, pw - (withElemGlyph ? 22 : 10), 20, 12, true);
      l.string = text;
      l.color = hexToColor(textHex);
      intelCard.addChild(n);
    };

    drawTagPill(-226, 128, terrainFeature, '#FFE4A0', new Color(34, 24, 18, 232));
    drawTagPill(-102, 92, `${difficulties[diffIdx]}难度`, diffColors[diffIdx] ?? '#FFE4A0', new Color(34, 24, 18, 232));
    drawTagPill(2, 86, `${elemMeta.label}系`, elemMeta.color, new Color(28, 22, 26, 232), true);
    drawTagPill(102, 86, `${waveCount} 波敌潮`, '#E8D2A6', new Color(34, 24, 18, 232));
    drawTagPill(218, 118, `初始 ${lvl.startGold} 金`, '#FFD964', new Color(46, 33, 18, 232));

    // Row 2: Core enemy threat alert (left-aligned)
    const threatLbl = this.createLabel(intelCard, 'ThreatLine', 0, -2, intelW - 32, 26, 16, true);
    threatLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
    threatLbl.string = `重点威胁：${eliteThreat}`;
    threatLbl.color = hexToColor('#FFA474');

    // Row 3: Concise tactical brief (also displays locked-difficulty toast hint if triggered)
    const briefLbl = this.createLabel(intelCard, 'BriefLine', 0, -34, intelW - 32, 24, 14, false);
    briefLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
    briefLbl.string = `战前提示：${tactTip}`;
    briefLbl.color = hexToColor('#DFC9A6');
    lockHintLbl = briefLbl;

    // 4. Clean Section Divider (no weird "2." numbering!)
    const secLine = createUINode('HeroSecHdr', 608, 28);
    secLine.setPosition(0, 266, 0);
    const slg = secLine.addComponent(Graphics);
    slg.lineWidth = 1.4;
    slg.strokeColor = new Color(186, 142, 78, 125);
    slg.moveTo(-298, 0);
    slg.lineTo(-124, 0);
    slg.moveTo(124, 0);
    slg.lineTo(298, 0);
    slg.stroke();
    const secLbl = this.createLabel(secLine, 'HeroHdr', 0, 0, 240, 28, 18, true);
    secLbl.string = '选择本局出战大统领';
    secLbl.color = hexToColor('#FFE9AC');
    panel.addChild(secLine);

    // 5. Horizontal 5-Hero Picker Strip (HD Circular Avatars + Gold ✓ Badge on Selected)
    const stripY = 178;
    const ids = ConfigStore.heroIds;
    const gap = 122;
    const startX = -gap * 2;
    ids.forEach((hid, i) => {
      const hc = ConfigStore.getHero(hid);
      const selected = hid === this.selectedMenuHero;
      const meta = HudController.HERO_WEAPON_META[hid];
      const cw = 112;
      const ch = 124;

      const slot = createUINode(`MenuHero_${hid}`, cw, ch);
      slot.setPosition(startX + i * gap, stripY, 0);
      slot.setScale(selected ? 1.06 : 0.96, selected ? 1.06 : 0.96, 1);
      const sg = slot.addComponent(Graphics);
      if (selected) {
        // Warm golden aura + highlighted card
        sg.lineWidth = 4.0;
        sg.strokeColor = new Color(255, 214, 96, 72);
        sg.roundRect(-cw * 0.5 - 2, -ch * 0.5 - 2, cw + 4, ch + 4, 16);
        sg.stroke();
        this.drawWarmSubCard(sg, cw, ch, new Color(68, 48, 26, 250), hexToColor('#FFE27E'), 14, 2.4);
      } else {
        this.drawWarmSubCard(sg, cw, ch, new Color(36, 27, 22, 222), hexToColor(hc.colorHex, 150), 14, 1.4);
      }
      panel.addChild(slot);

      this.addCircularHeroAvatar(slot, hid, 0, 18, 58, selected ? '#FFE27E' : hc.colorHex);

      // Top-right golden ✓ badge on the selected hero (NO "[已选]" plain text!)
      if (selected) {
        const chk = createUINode('SelectedCheck', 24, 24);
        chk.setPosition(cw * 0.5 - 10, ch * 0.5 - 10, 0);
        const cg = chk.addComponent(Graphics);
        cg.fillColor = hexToColor('#D98B1C');
        cg.circle(0, 0, 11.5);
        cg.fill();
        cg.lineWidth = 1.8;
        cg.strokeColor = hexToColor('#FFF3B8');
        cg.circle(0, 0, 11.5);
        cg.stroke();
        const cl = this.createLabel(chk, 'Ck', 0, 0, 20, 20, 14, true);
        cl.string = '✓';
        cl.color = hexToColor('#FFFBE6');
        slot.addChild(chk);
      }

      const nl = this.createLabel(slot, 'HN', 0, -24, 104, 22, 14, true);
      nl.string = hc.title;
      nl.color = hexToColor(selected ? '#FFF5C4' : '#C9B496');

      const rl = this.createLabel(slot, 'HR', 0, -45, 90, 18, 11, false);
      rl.string = meta?.roleShort ?? '统领';
      rl.color = hexToColor(selected ? '#FFD878' : '#96826C');

      slot.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
        e.propagationStopped = true;
        if (this.selectedMenuHero !== hid) {
          this.selectedMenuHero = hid;
          DouyinPlatform.setStorage('last_commander', hid);
          this.selectHero();
        }
      });
    });

    // 6. Single Selected Commander Tactical Card (ALL info strictly LEFT-ALIGNED!)
    const selCfg = ConfigStore.getHero(this.selectedMenuHero);
    const selMeta = HudController.HERO_WEAPON_META[this.selectedMenuHero];
    const cStats = selCfg.commanderStats;
    const themeCol = hexToColor(selCfg.colorHex);
    const dmgTypeTxt = selCfg.damageType === 'magic' ? '法术输出' : '物理输出';
    const interceptCount = selCfg.id === 'chatgpt' ? 5 : 3;

    const tacW = 608;
    const tacH = 382;
    const tacCard = createUINode('CommanderTacticalCard', tacW, tacH);
    tacCard.setPosition(0, -108, 0);
    this.drawWarmSubCard(
      tacCard.addComponent(Graphics),
      tacW,
      tacH,
      new Color(46, 34, 27, 246),
      hexToColor('#C6954B'),
      18,
      2.0,
    );
    panel.addChild(tacCard);

    // Left Column: Full-body portrait with subtle theme backlight + grounded contact shadow
    this.drawSoftBacklightSprite(tacCard, -206, 16, 220, 260, themeCol, 86);
    this.drawSoftBacklightSprite(tacCard, -206, -124, 158, 36, new Color(12, 9, 7, 255), 148);

    const heroSf = this.assets.heroSprites.get(selCfg.sprites.idle);
    if (heroSf) {
      const spNode = createUINode('SelHeroPortrait', 194, 232);
      spNode.getComponent(UITransform)!.setAnchorPoint(0.5, 0.083);
      spNode.setPosition(-206, -122, 0);
      const sp = spNode.addComponent(Sprite);
      sp.sizeMode = Sprite.SizeMode.CUSTOM;
      sp.spriteFrame = heroSf;
      tacCard.addChild(spNode);
    }

    const aiPill = createUINode('SelHeroAiTag', 120, 26);
    aiPill.setPosition(-206, -154, 0);
    this.drawWarmSubCard(
      aiPill.addComponent(Graphics),
      120,
      26,
      new Color(30, 21, 16, 240),
      hexToColor(selCfg.colorHex),
      11,
      1.3,
    );
    const aiLbl = this.createLabel(aiPill, 'AT', 0, 0, 112, 20, 12, true);
    aiLbl.string = selCfg.aiName;
    aiLbl.color = hexToColor('#FFE9B0');
    tacCard.addChild(aiPill);

    // Right Column Top: Hero Name + Positioning Capsules + Framed Micro Weapon Slot
    const rLeftX = -92;
    const hName = this.createLabel(tacCard, 'SelName', rLeftX + 130, 148, 260, 32, 24, true);
    hName.horizontalAlign = Label.HorizontalAlign.LEFT;
    hName.string = selCfg.title;
    hName.color = hexToColor('#FFF2C4');

    const hSub = this.createLabel(tacCard, 'SelRoleLine', rLeftX + 130, 118, 260, 22, 13, false);
    hSub.horizontalAlign = Label.HorizontalAlign.LEFT;
    hSub.string = selCfg.roleDesc;
    hSub.color = hexToColor('#D6BE99');

    // Positioning pills (Damage Type + Intercept Count + Attack Speed)
    const posPills: Array<[string, string, number]> = [
      [dmgTypeTxt, selCfg.damageType === 'magic' ? '#C796FF' : '#FFAD6E', 78],
      [`拦截 ${interceptCount} 人`, '#7BE8A6', 76],
      [`攻速 ${cStats.attackInterval}s`, '#84DCFF', 84],
    ];
    let pCursor = rLeftX;
    posPills.forEach(([txt, colHex, pw], idx) => {
      const pn = createUINode('PosPill_' + idx, pw, 24);
      pn.setPosition(pCursor + pw * 0.5, 86, 0);
      pCursor += pw + 8;
      const pg = pn.addComponent(Graphics);
      pg.fillColor = new Color(28, 20, 15, 232);
      pg.roundRect(-pw * 0.5, -12, pw, 24, 9);
      pg.fill();
      pg.lineWidth = 1.1;
      pg.strokeColor = hexToColor(colHex);
      pg.roundRect(-pw * 0.5, -12, pw, 24, 9);
      pg.stroke();
      const pl = this.createLabel(pn, 'PT', 0, 0, pw - 4, 20, 12, true);
      pl.string = txt;
      pl.color = hexToColor(colHex);
      tacCard.addChild(pn);
    });

    // Top-Right Framed Miniature Weapon Slot + Weapon Name
    const wSlot = createUINode('SelWeaponSlot', 80, 80);
    wSlot.setPosition(244, 132, 0);
    this.drawWarmSubCard(
      wSlot.addComponent(Graphics),
      80,
      80,
      new Color(28, 20, 15, 242),
      hexToColor('#DFB05E'),
      13,
      1.6,
    );
    const wn = createUINode('WImg', 48, 48);
    wn.setPosition(0, 8, 0);
    const wsp = wn.addComponent(Sprite);
    wsp.sizeMode = Sprite.SizeMode.CUSTOM;
    const wSf = this.assets.weaponSprites.get(selCfg.weaponPath);
    if (wSf) {
      wsp.spriteFrame = wSf;
    } else {
      void this.assets.ensureWeaponLoaded?.(selCfg.weaponPath).then((loaded) => {
        if (loaded && wn.isValid) wsp.spriteFrame = loaded;
      });
    }
    wSlot.addChild(wn);
    const wName = this.createLabel(wSlot, 'WN', 0, -27, 76, 18, 10, true);
    wName.string = selMeta?.weaponName ?? '专属武器';
    wName.color = hexToColor('#FFE59E');
    tacCard.addChild(wSlot);

    // Right Column Middle: Active Skill Sub-Box (FIXED duplicate "消耗XX蓝：" bug, zero orphan operator breaks!)
    const skW = 376;
    const skH = 140;
    const skBox = createUINode('SelSkillBox', skW, skH);
    skBox.setPosition(96, -8, 0);
    this.drawWarmSubCard(
      skBox.addComponent(Graphics),
      skW,
      skH,
      new Color(30, 21, 16, 242),
      hexToColor('#8E693D'),
      13,
      1.4,
    );
    tacCard.addChild(skBox);

    // Strip any leading "消耗XX蓝：" so MP cost is never duplicated
    const cleanSkillEffect = selCfg.commanderSkillDesc
      .replace(/^消耗\s*\d+\s*蓝[：:]\s*/, '')
      .replace(/\+(\d+%)/g, '提升\u00A0$1');

    const skTitle = this.createLabel(skBox, 'SkT', -58, 44, 240, 26, 16, true);
    skTitle.horizontalAlign = Label.HorizontalAlign.LEFT;
    skTitle.string = `【${selCfg.commanderSkillName}】`;
    skTitle.color = hexToColor('#FFD972');

    // Clean right-aligned MP + Cooldown chips
    const skMetaChips: Array<[string, string, number]> = [
      [`${cStats.skillMpCost}蓝`, '#7AD4FF', 48],
      [`${cStats.skillCooldown}s冷却`, '#FFE07A', 60],
    ];
    let smRight = skW * 0.5 - 10;
    for (let k = skMetaChips.length - 1; k >= 0; k--) {
      const [txt, colHex, cw] = skMetaChips[k];
      const cx = smRight - cw * 0.5;
      smRight -= cw + 6;
      const chip = createUINode('SMC_' + k, cw, 22);
      chip.setPosition(cx, 44, 0);
      const cg = chip.addComponent(Graphics);
      cg.fillColor = new Color(20, 14, 10, 232);
      cg.roundRect(-cw * 0.5, -11, cw, 22, 8);
      cg.fill();
      cg.lineWidth = 1.1;
      cg.strokeColor = hexToColor(colHex);
      cg.roundRect(-cw * 0.5, -11, cw, 22, 8);
      cg.stroke();
      const cl = this.createLabel(chip, 'T', 0, 0, cw - 4, 18, 11, true);
      cl.string = txt;
      cl.color = hexToColor(colHex);
      skBox.addChild(chip);
    }

    const skBody = this.createLabel(skBox, 'SkB', 0, -2, skW - 24, 56, 14, false);
    skBody.horizontalAlign = Label.HorizontalAlign.LEFT;
    skBody.string = `${cStats.skillMpCost}蓝 · ${cleanSkillEffect}`;
    skBody.color = hexToColor('#EDE0C6');

    const skHi = this.createLabel(skBox, 'SkHi', 0, -46, skW - 24, 24, 13, true);
    skHi.horizontalAlign = Label.HorizontalAlign.LEFT;
    skHi.string = selMeta?.skillHighlight ?? '';
    skHi.color = hexToColor('#FFAE70');

    // Right Column Bottom: 4 Clean Color-Coded Core Attribute Capsules (HP, ATK, Range, Armor/MR)
    const attrSpecs: Array<{ label: string; val: string; color: string }> = [
      { label: '生命', val: `${cStats.maxHp}`, color: '#6CE696' },
      { label: '攻击', val: `${cStats.attack}`, color: '#FF9B58' },
      { label: '射程', val: `${cStats.range}`, color: '#7ED8FF' },
      {
        label: '甲/抗',
        val: `${Math.round(cStats.armor * 100)}%/${Math.round(cStats.magicResist * 100)}%`,
        color: '#D2A6FF',
      },
    ];
    const capW = 88;
    const capH = 58;
    attrSpecs.forEach((spec, idx) => {
      const cx = rLeftX + capW * 0.5 + idx * (capW + 8);
      const cap = createUINode('AttrCap_' + idx, capW, capH);
      cap.setPosition(cx, -128, 0);
      this.drawWarmSubCard(
        cap.addComponent(Graphics),
        capW,
        capH,
        new Color(28, 20, 15, 238),
        hexToColor('#7A5B38'),
        11,
        1.2,
      );
      const al = this.createLabel(cap, 'AL', 0, 14, capW - 6, 18, 11, false);
      al.string = spec.label;
      al.color = hexToColor('#C9B496');
      const av = this.createLabel(cap, 'AV', 0, -10, capW - 6, 24, 15, true);
      av.string = spec.val;
      av.color = hexToColor(spec.color);
      tacCard.addChild(cap);
    });

    // 7. Subtle Tactical Hint Note
    const footHint = this.createLabel(panel, 'PrepFootHint', 0, -340, 600, 26, 14, false);
    footHint.string = '大统领全图走位救场，其余英雄可在局内由兵营召唤';
    footHint.color = hexToColor('#D2BB96');

    // 8. Highest-Priority Medieval Fantasy Warm-Orange / Gilded Gold "开始防守！" CTA
    const startW = 392;
    const startH = 78;
    const startBtn = createUINode('StartBtn', startW, startH);
    startBtn.setPosition(0, -456, 0);
    const sg = startBtn.addComponent(Graphics);
    // Ground shadow
    sg.fillColor = new Color(14, 8, 5, 185);
    sg.roundRect(-startW * 0.5, -startH * 0.5 - 5, startW, startH, 22);
    sg.fill();
    // Outer iron rim + gilded gold bevel
    sg.fillColor = hexToColor('#34190A');
    sg.roundRect(-startW * 0.5, -startH * 0.5, startW, startH, 22);
    sg.fill();
    sg.fillColor = hexToColor('#B3741E');
    sg.roundRect(-startW * 0.5 + 3, -startH * 0.5 + 3, startW - 6, startH - 6, 19);
    sg.fill();
    sg.fillColor = hexToColor('#FAD574');
    sg.roundRect(-startW * 0.5 + 3, -startH * 0.5 + 7, startW - 6, startH - 10, 19);
    sg.fill();
    // Warm crimson-orange sculpted interior + top specular highlight + corner rivets
    sg.fillColor = hexToColor('#942810');
    sg.roundRect(-startW * 0.5 + 8, -startH * 0.5 + 7, startW - 16, startH - 14, 16);
    sg.fill();
    sg.fillColor = hexToColor('#D4481C');
    sg.roundRect(-startW * 0.5 + 8, -startH * 0.5 + 12, startW - 16, startH - 19, 16);
    sg.fill();
    sg.fillColor = new Color(255, 236, 182, 46);
    sg.roundRect(-startW * 0.5 + 14, 4, startW - 28, 24, 12);
    sg.fill();
    const rivets: Array<[number, number]> = [
      [-startW * 0.5 + 18, 22],
      [startW * 0.5 - 18, 22],
      [-startW * 0.5 + 18, -22],
      [startW * 0.5 - 18, -22],
    ];
    for (const [rx, ry] of rivets) {
      sg.fillColor = hexToColor('#4A230C');
      sg.circle(rx, ry - 0.8, 3.6);
      sg.fill();
      sg.fillColor = hexToColor('#FFE38A');
      sg.circle(rx, ry, 2.8);
      sg.fill();
    }
    panel.addChild(startBtn);

    const startLbl = this.createLabel(startBtn, 'StartBtnLbl', 0, 2, 340, 46, 28, true);
    startLbl.string = '开 始 防 守 ！';
    startLbl.color = hexToColor('#FFF9E2');
    startLbl.enableOutline = true;
    startLbl.outlineColor = hexToColor('#471907');
    startLbl.outlineWidth = 3.2;

    startBtn.on(Node.EventType.TOUCH_START, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      startBtn.setScale(0.94, 0.92, 1);
    });
    startBtn.on(Node.EventType.TOUCH_CANCEL, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      startBtn.setScale(1, 1, 1);
    });
    startBtn.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      startBtn.setScale(1, 1, 1);
      const chosenHero = this.selectedMenuHero;
      const chosenLvl = this.selectedMenuLevel;
      if (chosenLvl.daily !== undefined && chosenLvl.daily !== today()) {
        this.archive(2);
        return;
      }
      DouyinPlatform.setStorage('last_commander', chosenHero);
      this.clearModal();
      this.cb.onStartMatch(chosenLvl, chosenHero);
    });
  }

  private buildRadialFrame(anchor: Point2D, ringRadius = 70): { host: Node; cx: number; cy: number } {
    this.radialRoot.destroyAllChildren();
    // Clamp ring center cleanly inside portrait battlefield safe bounds so upper tower tag pills never clip
    const cx = Math.max(-240, Math.min(240, anchor.x));
    const cy = Math.max(-325, Math.min(350 - this.topSafeOffset, anchor.y));
    const host = createUINode('RadialRing', 260, 260);
    host.setPosition(cx, cy, 0);
    this.radialRoot.addChild(host);

    const spot = createUINode('RingSpot', ringRadius * 2, ringRadius * 2);
    UiSpriteCache.attachCircle(spot, new Color(26, 22, 16, 46));
    host.addChild(spot);

    const outerDark = createUINode('RingDark', ringRadius * 2 + 10, ringRadius * 2 + 10);
    const ods = outerDark.addComponent(Sprite);
    ods.sizeMode = Sprite.SizeMode.CUSTOM;
    ods.spriteFrame = UiSpriteCache.ring;
    ods.color = new Color(46, 28, 16, 240);
    host.addChild(outerDark);

    const outerBronze = createUINode('RingBronze', ringRadius * 2 + 4, ringRadius * 2 + 4);
    const obs = outerBronze.addComponent(Sprite);
    obs.sizeMode = Sprite.SizeMode.CUSTOM;
    obs.spriteFrame = UiSpriteCache.ring;
    obs.color = new Color(194, 152, 98, 248);
    host.addChild(outerBronze);

    const baseHalo = createUINode('BaseHalo', 58, 58);
    const bhs = baseHalo.addComponent(Sprite);
    bhs.sizeMode = Sprite.SizeMode.CUSTOM;
    bhs.spriteFrame = UiSpriteCache.ring;
    bhs.color = new Color(255, 228, 108, 215);
    host.addChild(baseHalo);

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
      selected?: boolean;
      sprite?: SpriteFrame | null;
      spriteSize?: number;
      vectorIcon?: 'upgrade' | 'max' | 'sell' | 'rally' | 'squad' | 'target' | 'main' | 'back' | 'element';
      elementColor?: Color;
      badgeText: string;
      badgeCoin?: boolean;
      badgeColor?: Color;
      subTag?: string;
      onHover?: () => void;
      onDisabledClick?: () => void;
      onClick: () => void;
    },
  ): Node {
    const rad = (angleDeg * Math.PI) / 180;
    const x = Math.cos(rad) * ringRadius;
    const y = Math.sin(rad) * ringRadius;
    const enabled = opts.enabled ?? true;
    const selected = Boolean(opts.selected);
    const btn = createUINode(name, 74, 96);
    btn.setPosition(x, y, 0);
    host.addChild(btn);

    if (selected) {
      const halo = createUINode('SelHalo', 60, 60);
      const hs = halo.addComponent(Sprite);
      hs.sizeMode = Sprite.SizeMode.CUSTOM;
      hs.spriteFrame = UiSpriteCache.ring;
      hs.color = hexToColor('#FFF08A');
      btn.addChild(halo);
    }
    const sh = createUINode('Drop', 54, 54);
    sh.setPosition(1.6, -2.4, 0);
    UiSpriteCache.attachCircle(sh, new Color(18, 12, 8, 125));
    btn.addChild(sh);

    const dark = createUINode('Dark', 54, 54);
    UiSpriteCache.attachCircle(dark, new Color(48, 28, 16, 250));
    btn.addChild(dark);

    const rim = createUINode('Rim', 48.4, 48.4);
    UiSpriteCache.attachCircle(
      rim,
      selected
        ? hexToColor('#FFE066')
        : enabled
          ? new Color(214, 174, 108, 255)
          : new Color(118, 112, 106, 235),
    );
    btn.addChild(rim);

    const face = createUINode('Face', 41.6, 41.6);
    UiSpriteCache.attachCircle(face, enabled ? opts.discColor : new Color(56, 58, 66, 235));
    btn.addChild(face);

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

    // Crisp tower nameplate pill cleanly ABOVE the top circle rim (zero rim overlap!)
    if (opts.subTag) {
      const tagW = Math.max(48, opts.subTag.length * 14 + 14);
      const tagH = 20;
      const tagNode = createUINode('SubTagPill', tagW, tagH);
      tagNode.setPosition(0, 38, 0);
      UiSpriteCache.attachRoundedBox(
        tagNode,
        tagW,
        tagH,
        new Color(16, 11, 8, 242),
        selected ? hexToColor('#FFE878') : new Color(216, 174, 102, 235),
      );
      btn.addChild(tagNode);

      const tag = this.createLabel(tagNode, 'Sub', 0, 0, tagW - 6, tagH - 2, 13, true);
      tag.string = opts.subTag;
      tag.color = selected ? hexToColor('#FFF6B8') : new Color(255, 246, 218, 255);
      tag.enableOutline = true;
      tag.outlineColor = new Color(18, 10, 5, 255);
      tag.outlineWidth = 2.2;
    }

    // Compact dark-bronze bottom price / action pill
    const pillW = Math.max(46, Math.min(62, opts.badgeText.length * 9 + (opts.badgeCoin ? 20 : 12)));
    const pillNode = createUINode('Pill', pillW, 19);
    pillNode.setPosition(0, -24, 0);
    UiSpriteCache.attachRoundedBox(
      pillNode,
      pillW,
      19,
      opts.badgeColor ?? new Color(56, 36, 22, 248),
      new Color(216, 174, 102, 235),
    );
    if (opts.badgeCoin) {
      const cDot = createUINode('Coin', 8.4, 8.4);
      cDot.setPosition(-pillW / 2 + 8.5, 0, 0);
      UiSpriteCache.attachCircle(cDot, new Color(255, 212, 68, 255));
      pillNode.addChild(cDot);
    }
    btn.addChild(pillNode);

    const lbl = this.createLabel(pillNode, 'Lbl', opts.badgeCoin ? 5 : 0, 0, pillW - 6, 18, 11, true);
    lbl.string = opts.badgeText;
    lbl.color = enabled ? new Color(255, 236, 148, 255) : new Color(220, 128, 122, 235);

    if (opts.onHover) {
      btn.on(Node.EventType.MOUSE_ENTER, () => opts.onHover?.());
    }
    btn.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
      if (enabled) opts.onClick();
      else opts.onDisabledClick?.();
    });
    return btn;
  }

  private createParchmentNote(
    title: string,
    line1: string,
    line2?: string,
  ): void {
    const prev = this.radialRoot.getChildByName('ParchmentNote');
    if (prev) prev.destroy();
    // Dock compact dark-bronze info bar directly above BottomDeck so it never blocks tower pads or roads
    const w = 688;
    const h = 50;
    const note = createUINode('ParchmentNote', w, h);
    note.setPosition(0, -459, 0);
    this.radialRoot.addChild(note);
    UiSpriteCache.attachRoundedBox(
      note,
      w,
      h,
      new Color(36, 24, 16, 246),
      new Color(194, 152, 98, 248),
      new Color(18, 12, 8, 125),
    );

    if (line2) {
      const div = createUINode('Div', 1.4, 28);
      div.setPosition(-90, 0, 0);
      UiSpriteCache.attachSolid(div, new Color(194, 152, 98, 120));
      note.addChild(div);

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

  public showSlotBuildModal(
    state: GameState,
    slotId: string,
    anchor?: Point2D,
    selectedFacility?: FacilityType,
  ): void {
    const pos = anchor ?? this.radialState?.anchor ?? { x: 0, y: 0 };
    this.radialState = {
      kind: 'build',
      slotId,
      anchor: pos,
      lastGold: state.gold,
      selectedFacility,
    };
    const { host } = this.buildRadialFrame(pos, 68);

    const angles = [135, 45, -135, -45];
    const shortNames: Record<FacilityType, string> = {
      barracks: '兵营',
      prism: '光棱',
      matrix: '矩阵',
      superweapon: '超武',
    };
    const roleMeta: Record<FacilityType, { tag: string; desc: string }> = {
      barracks: { tag: '兵营 · 拦截', desc: '派驻AI英雄与士兵阻挡地面敌军，支持插旗调度' },
      prism: { tag: '光棱塔 · 连锁激光', desc: '多塔自动互联增幅，单敌集中爆发 / 多敌均摊火力' },
      matrix: { tag: '元素矩阵 · 范围控伤', desc: '三选一元素，释放持续元素场域与异常减速' },
      superweapon: { tag: '超级武器 · 全场大招', desc: '周期充能后可手动释放高爆发全场战略绝技' },
    };
    const discColors: Record<FacilityType, Color> = {
      barracks: new Color(46, 98, 68, 255),
      prism: new Color(38, 92, 128, 255),
      matrix: new Color(94, 62, 132, 255),
      superweapon: new Color(138, 58, 46, 255),
    };

    const showRoleNote = (fac: FacilityType) => {
      const check = state.canBuildTower(slotId, fac);
      const cost = state.price(fac);
      const rm = roleMeta[fac];
      this.createParchmentNote(
        rm.tag,
        rm.desc,
        check.ok ? `费用 ${cost}G · 再点一次确认建造` : `${check.reason ?? '金币不足'}（需 ${cost}G）`,
      );
    };

    if (selectedFacility) {
      showRoleNote(selectedFacility);
    } else {
      this.createParchmentNote('选择防御设施', '点击图标查看定位，再点一次确认建造（战斗不暂停）');
    }

    ConfigStore.facilityOrder.forEach((fac, idx) => {
      const check = state.canBuildTower(slotId, fac);
      const canBuild = check.ok;
      const cost = state.price(fac);
      const isSelected = selectedFacility === fac;
      const facSf = this.assets.art.get('troops-' + (12 + idx)) ?? null;
      this.createRingMedallion(host, `Build_${fac}`, angles[idx], 68, {
        discColor: discColors[fac],
        enabled: canBuild,
        selected: isSelected,
        sprite: facSf,
        subTag: shortNames[fac],
        badgeText: `${cost}`,
        badgeCoin: true,
        onHover: () => showRoleNote(fac),
        onDisabledClick: () => {
          if (!isSelected) {
            this.showSlotBuildModal(state, slotId, pos, fac);
          } else {
            this.showHudToast(check.reason ?? `金币不足（需 ${cost} 金）`, 0, -456, '#FFAE70');
          }
        },
        onClick: () => {
          if (!isSelected) {
            this.showSlotBuildModal(state, slotId, pos, fac);
            return;
          }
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

  public showHomeSettingsModal(view: 'main' | 'guide' | 'confirmReset' = 'main'): void {
    this.clearModal();
    this.activeModalKind = 'menu';
    const panelW = 620;
    const panelH = view === 'guide' ? 920 : view === 'confirmReset' ? 500 : 884;
    const title =
      view === 'guide'
        ? '玩法说明'
        : view === 'confirmReset'
          ? '重置存档确认'
          : '游戏设置';
    const p = this.createModalBackdrop(panelW, panelH, title);
    const onClose = () => this.showHomeScreen();

    // Tap outside backdrop closes settings and returns to Home Screen
    const dim = p.parent;
    if (dim) {
      dim.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
        e.propagationStopped = true;
        onClose();
      });
    }
    this.buildModalCloseBtn(p, panelW * 0.5 - 38, panelH * 0.5 - 40, onClose);

    if (view === 'guide') {
      const sections: Array<[string, string, string]> = [
        ['1. 战略建塔与光棱联动', '点击草地圆台建造兵营、光棱塔、元素矩阵或超级武器。\n场上多座光棱塔会自动互联：单塔受敌时集火倍率暴增，多塔受敌时均摊能量。', '#84EAFF'],
        ['2. 五系元素矩阵与反应', '每关拥有专属元素主题（火/冰/雷/毒/暗），不同矩阵具备灼烧、冰冻、感电连锁、腐蚀与引力吸附等独立机制。', '#FFD56C'],
        ['3. 大统领走位与兵营驻守', '点击战场空地调动出战大统领拦截强敌或释放主动技；建造兵营可指派其余 AI 英雄驻守并解锁专属兵营建筑。', '#7BE89A'],
        ['4. 战场赐福与套装共鸣', '波次间隙通过顶部/侧边赐福气泡三选一强化阵容，凑齐同流派 2/4 件可激活强力套装加成；点击「查看战场」可随时观察地形。', '#FFAE72'],
      ];
      sections.forEach(([hdrTxt, descTxt, colHex], idx) => {
        const cy = 248 - idx * 164;
        const card = createUINode('GuideCard_' + idx, 560, 144);
        card.setPosition(0, cy, 0);
        this.drawWarmSubCard(
          card.addComponent(Graphics),
          560,
          144,
          new Color(44, 33, 26, 244),
          hexToColor('#9B7442'),
          15,
          1.6,
        );
        const hLbl = this.createLabel(card, 'GH', 0, 44, 520, 28, 18, true);
        hLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
        hLbl.string = hdrTxt;
        hLbl.color = hexToColor(colHex);
        const dLbl = this.createLabel(card, 'GD', 0, -18, 520, 82, 14, false);
        dLbl.lineHeight = 22;
        dLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
        dLbl.string = descTxt;
        dLbl.color = hexToColor('#EDE0C8');
        p.addChild(card);
      });
      this.createActionButton(
        p,
        'GuideBackBtn',
        0,
        -panelH * 0.5 + 62,
        240,
        56,
        '返回设置',
        new Color(54, 92, 74, 255),
        () => this.showHomeSettingsModal('main'),
      );
      return;
    }

    if (view === 'confirmReset') {
      const warnCard = createUINode('ResetWarnCard', 540, 210);
      warnCard.setPosition(0, 32, 0);
      this.drawWarmSubCard(
        warnCard.addComponent(Graphics),
        540,
        210,
        new Color(62, 24, 20, 246),
        hexToColor('#E86C4A'),
        16,
        2.0,
      );
      p.addChild(warnCard);

      const wt = this.createLabel(warnCard, 'WT', 0, 56, 490, 32, 21, true);
      wt.string = '警告：即将永久清空全部游戏存档！';
      wt.color = hexToColor('#FFD580');

      const wb = this.createLabel(warnCard, 'WB', 0, -24, 490, 108, 15, false);
      wb.lineHeight = 24;
      wb.string = '重置后将清除所有关卡通关星级、持有卷轴、\n科技研究院点数、怪物图鉴、守城成就与每日纪录。\n此操作不可恢复，确定继续吗？';
      wb.color = hexToColor('#F4DFCE');

      this.createActionButton(
        p,
        'CancelResetSave',
        -128,
        -156,
        220,
        58,
        '取消返回',
        new Color(64, 52, 44, 248),
        () => this.showHomeSettingsModal('main'),
      );
      this.createActionButton(
        p,
        'ConfirmResetSave',
        128,
        -156,
        220,
        58,
        '确认重置存档',
        new Color(172, 46, 30, 255),
        () => {
          this.progress = profile();
          this.selectedMenuHero = 'deepseek';
          this.recoveryNotice = '';
          this.saveProgress();
          DouyinPlatform.setStorage('last_commander', 'deepseek');
          this.cb.onResetSave?.();
          this.showHomeScreen();
        },
      );
      return;
    }

    // Main Settings View
    const bgmVol = DouyinPlatform.getStorage<number>('forest-bgm-vol', 0.6);
    const soundOn = DouyinPlatform.getStorage('forest-sound', true);
    const vibrateOn = DouyinPlatform.isVibrationEnabled();
    const qualityMode = this.progress.quality ?? 'auto';
    const fpsMode = DouyinPlatform.getStorage<number>('forest-fps', 60) === 30 ? 30 : 60;

    // 1. BGM Volume / Mute Row
    const bgmCard = createUINode('BgmRow', 560, 104);
    bgmCard.setPosition(0, 286, 0);
    this.drawWarmSubCard(bgmCard.addComponent(Graphics), 560, 104, new Color(44, 33, 26, 244), hexToColor('#9B7442'), 15, 1.6);
    const bgmLbl = this.createLabel(bgmCard, 'BL', 0, 30, 520, 26, 17, true);
    bgmLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
    bgmLbl.string = `背景音乐（BGM） · ${bgmVol <= 0 ? '已关闭' : `${Math.round(bgmVol * 100)}% 音量`}`;
    bgmLbl.color = hexToColor('#FFE9B0');
    const bgmSteps: Array<[string, number]> = [['关', 0], ['低 30%', 0.3], ['中 60%', 0.6], ['高 100%', 1]];
    bgmSteps.forEach(([txt, val], idx) => {
      const bw = 120;
      const bx = -195 + idx * 130;
      const active = Math.abs(bgmVol - val) < 0.08;
      const b = createUINode('BgmOpt_' + idx, bw, 38);
      b.setPosition(bx, -16, 0);
      const bg = b.addComponent(Graphics);
      bg.fillColor = active ? hexToColor('#C57E1C') : new Color(30, 22, 18, 232);
      bg.roundRect(-bw * 0.5, -19, bw, 38, 11);
      bg.fill();
      bg.lineWidth = active ? 2.0 : 1.2;
      bg.strokeColor = hexToColor(active ? '#FFE384' : '#73583C');
      bg.roundRect(-bw * 0.5, -19, bw, 38, 11);
      bg.stroke();
      const bl = this.createLabel(b, 'T', 0, 0, bw - 6, 24, 14, true);
      bl.string = txt;
      bl.color = hexToColor(active ? '#FFF9DF' : '#D8C2A2');
      b.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
        e.propagationStopped = true;
        DouyinPlatform.setStorage('forest-bgm-vol', val);
        this.showHomeSettingsModal('main');
      });
      bgmCard.addChild(b);
    });
    p.addChild(bgmCard);

    // 2. Sound Effects Toggle Row
    const sfxCard = createUINode('SfxRow', 560, 78);
    sfxCard.setPosition(0, 182, 0);
    this.drawWarmSubCard(sfxCard.addComponent(Graphics), 560, 78, new Color(44, 33, 26, 244), hexToColor('#9B7442'), 15, 1.6);
    const sfxLbl = this.createLabel(sfxCard, 'SL', -100, 0, 310, 28, 17, true);
    sfxLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
    sfxLbl.string = '战斗与界面音效';
    sfxLbl.color = hexToColor('#FFE9B0');
    const sfxBtn = createUINode('SfxTogglePill', 160, 42);
    sfxBtn.setPosition(174, 0, 0);
    const sxg = sfxBtn.addComponent(Graphics);
    sxg.fillColor = soundOn ? hexToColor('#2B8A62') : new Color(68, 48, 46, 235);
    sxg.roundRect(-80, -21, 160, 42, 13);
    sxg.fill();
    sxg.lineWidth = 1.8;
    sxg.strokeColor = hexToColor(soundOn ? '#8BF2C4' : '#B89488');
    sxg.roundRect(-80, -21, 160, 42, 13);
    sxg.stroke();
    const sxl = this.createLabel(sfxBtn, 'ST', 0, 0, 140, 26, 15, true);
    sxl.string = soundOn ? '✓ 已开启' : '✕ 已静音';
    sxl.color = hexToColor('#FFF9E2');
    sfxBtn.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      const next = !soundOn;
      DouyinPlatform.setStorage('forest-sound', next);
      if (this.latestState) this.latestState.soundOn = next;
      if (next) this.assets.play('tower', 0.35);
      this.showHomeSettingsModal('main');
    });
    sfxCard.addChild(sfxBtn);
    p.addChild(sfxCard);

    // 3. Quality Mode Row (Auto / High / Low)
    const qCard = createUINode('QualRow', 560, 104);
    qCard.setPosition(0, 78, 0);
    this.drawWarmSubCard(qCard.addComponent(Graphics), 560, 104, new Color(44, 33, 26, 244), hexToColor('#9B7442'), 15, 1.6);
    const qLbl = this.createLabel(qCard, 'QL', 0, 30, 520, 26, 17, true);
    qLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
    qLbl.string = '特效画质（不影响战斗数值与射程）';
    qLbl.color = hexToColor('#FFE9B0');
    const qOpts: Array<[string, 'auto' | 'high' | 'low']> = [['自动均衡', 'auto'], ['高画质', 'high'], ['流畅精简', 'low']];
    qOpts.forEach(([txt, modeKey], idx) => {
      const bw = 162;
      const bx = -174 + idx * 174;
      const active = qualityMode === modeKey;
      const b = createUINode('QOpt_' + modeKey, bw, 38);
      b.setPosition(bx, -16, 0);
      const bg = b.addComponent(Graphics);
      bg.fillColor = active ? hexToColor('#C57E1C') : new Color(30, 22, 18, 232);
      bg.roundRect(-bw * 0.5, -19, bw, 38, 11);
      bg.fill();
      bg.lineWidth = active ? 2.0 : 1.2;
      bg.strokeColor = hexToColor(active ? '#FFE384' : '#73583C');
      bg.roundRect(-bw * 0.5, -19, bw, 38, 11);
      bg.stroke();
      const bl = this.createLabel(b, 'T', 0, 0, bw - 6, 24, 14, true);
      bl.string = txt;
      bl.color = hexToColor(active ? '#FFF9DF' : '#D8C2A2');
      b.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
        e.propagationStopped = true;
        this.progress.quality = modeKey;
        this.saveProgress();
        this.showHomeSettingsModal('main');
      });
      qCard.addChild(b);
    });
    p.addChild(qCard);

    // 4. Target Frame Rate Row (60 FPS / 30 FPS)
    const fpsCard = createUINode('FpsRow', 560, 78);
    fpsCard.setPosition(0, -26, 0);
    this.drawWarmSubCard(fpsCard.addComponent(Graphics), 560, 78, new Color(44, 33, 26, 244), hexToColor('#9B7442'), 15, 1.6);
    const fpsLbl = this.createLabel(fpsCard, 'FL', -100, 0, 300, 28, 17, true);
    fpsLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
    fpsLbl.string = '渲染目标帧率';
    fpsLbl.color = hexToColor('#FFE9B0');
    [60, 30].forEach((fpsVal, idx) => {
      const bw = 112;
      const bx = 94 + idx * 124;
      const active = fpsMode === fpsVal;
      const b = createUINode('FpsOpt_' + fpsVal, bw, 40);
      b.setPosition(bx, 0, 0);
      const bg = b.addComponent(Graphics);
      bg.fillColor = active ? hexToColor('#C57E1C') : new Color(30, 22, 18, 232);
      bg.roundRect(-bw * 0.5, -20, bw, 40, 12);
      bg.fill();
      bg.lineWidth = active ? 2.0 : 1.2;
      bg.strokeColor = hexToColor(active ? '#FFE384' : '#73583C');
      bg.roundRect(-bw * 0.5, -20, bw, 40, 12);
      bg.stroke();
      const bl = this.createLabel(b, 'T', 0, 0, bw - 6, 24, 15, true);
      bl.string = `${fpsVal} FPS`;
      bl.color = hexToColor(active ? '#FFF9DF' : '#D8C2A2');
      b.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
        e.propagationStopped = true;
        DouyinPlatform.setStorage('forest-fps', fpsVal);
        this.cb.onApplyFps?.(fpsVal);
        this.showHomeSettingsModal('main');
      });
      fpsCard.addChild(b);
    });
    p.addChild(fpsCard);

    // 4b. Haptic Vibration Row
    const vibCard = createUINode('VibrateRow', 560, 78);
    vibCard.setPosition(0, -116, 0);
    this.drawWarmSubCard(vibCard.addComponent(Graphics), 560, 78, new Color(44, 33, 26, 244), hexToColor('#9B7442'), 15, 1.6);
    const vibLbl = this.createLabel(vibCard, 'VL', -100, 0, 310, 28, 17, true);
    vibLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
    vibLbl.string = '震动反馈（大招/满级/漏怪）';
    vibLbl.color = hexToColor('#FFE9B0');
    const vibBtn = createUINode('VibrateTogglePill', 160, 42);
    vibBtn.setPosition(174, 0, 0);
    const vbg = vibBtn.addComponent(Graphics);
    vbg.fillColor = vibrateOn ? hexToColor('#2B8A62') : new Color(68, 48, 46, 235);
    vbg.roundRect(-80, -21, 160, 42, 13);
    vbg.fill();
    vbg.lineWidth = 1.8;
    vbg.strokeColor = hexToColor(vibrateOn ? '#8BF2C4' : '#B89488');
    vbg.roundRect(-80, -21, 160, 42, 13);
    vbg.stroke();
    const vbl = this.createLabel(vibBtn, 'VT', 0, 0, 140, 26, 15, true);
    vbl.string = vibrateOn ? '✓ 已开启' : '✕ 已关闭';
    vbl.color = hexToColor('#FFF9E2');
    vibBtn.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      const next = !vibrateOn;
      DouyinPlatform.setVibrationEnabled(next);
      if (next) DouyinPlatform.vibrateShort('light');
      this.showHomeSettingsModal('main');
    });
    vibCard.addChild(vibBtn);
    p.addChild(vibCard);

    // 5. Gameplay Instructions & Reset Save Buttons
    this.createActionButton(
      p,
      'HomeGuideBtn',
      -134,
      -226,
      258,
      60,
      '玩法说明',
      new Color(44, 92, 114, 255),
      () => this.showHomeSettingsModal('guide'),
    );
    this.createActionButton(
      p,
      'HomeResetSaveBtn',
      134,
      -226,
      258,
      60,
      '重置存档',
      new Color(142, 42, 32, 255),
      () => this.showHomeSettingsModal('confirmReset'),
    );

    this.createActionButton(
      p,
      'HomeSettingsDoneBtn',
      0,
      -324,
      280,
      60,
      '保存并返回首页',
      new Color(168, 92, 24, 255),
      onClose,
    );
  }

  public showSettingsModal(state?: GameState): void {
    const activeState = state ?? this.latestState;
    this.clearModal();
    this.activeModalKind = 'settings';
    const panel = this.createModalBackdrop(520, 748, '画面与声音');
    const mode=this.progress.quality??'auto';
    this.button(panel,0,258,360,'特效画质 · '+({auto:'自动',high:'高',low:'精简'})[mode],()=>{
      this.progress.quality=mode==='auto'?'high':mode==='high'?'low':'auto';
      this.saveProgress();this.showSettingsModal(activeState);
    });
    if(activeState)this.button(panel,0,178,360,'战斗音效 · '+(activeState.soundOn?'开启':'关闭'),()=>{
      activeState.soundOn=!activeState.soundOn;
      DouyinPlatform.setStorage('forest-sound',activeState.soundOn);
      this.showSettingsModal(activeState);
    });

    this.createLabel(panel,'QualityHint',0,-260,454,68,16,false).string=
      '自动模式会在低帧率时精简特效与飘字。\n伤害、攻击速度与技能范围保持不变。';
    const shakeOn = activeState ? activeState.settings.screenShake : true;
    const flashOn = activeState ? activeState.settings.strongFlash : true;
    const vibOn = DouyinPlatform.isVibrationEnabled();

    this.createActionButton(
      panel,
      'ShakeBtn',
      0,
      98,
      360,
      62,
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
      18,
      360,
      62,
      `强闪光特效：${flashOn ? '开启' : '关闭'}`,
      flashOn ? new Color(42, 115, 92, 255) : new Color(64, 68, 82, 255),
      () => {
        this.cb.onToggleFlash();
        this.clearModal();
      },
    );
    this.createActionButton(
      panel,
      'VibrateBtn',
      0,
      -62,
      360,
      62,
      `震动反馈：${vibOn ? '开启' : '关闭'}`,
      vibOn ? new Color(42, 115, 92, 255) : new Color(64, 68, 82, 255),
      () => {
        const next = !vibOn;
        DouyinPlatform.setVibrationEnabled(next);
        if (next) DouyinPlatform.vibrateShort('light');
        this.showSettingsModal(activeState);
      },
    );
    this.createActionButton(
      panel,
      'CloseBtn',
      0,
      -156,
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
      this.attachRoundedPanel(tipBox, 532, 76, new Color(68, 30, 28, 220), new Color(195, 96, 86, 185));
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
    this.attachRoundedPanel(rewardBar, 528, 58, new Color(72, 52, 26, 240), new Color(246, 204, 96, 240));
    const scrollGlow = createUINode('SGlow', 48, 48);
    scrollGlow.setPosition(-155, 0, 0);
    UiSpriteCache.attachCircle(scrollGlow, new Color(255, 224, 108, 45));
    rewardBar.addChild(scrollGlow);
    this.framed(rewardBar, 'icons3-35', -155, 0, 36, '#E4BA58');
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
      this.attachRoundedPanel(card, 166, 62, new Color(26, 20, 17, 232), new Color(168, 128, 72, 135));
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
    this.syncHudBarsVisibility();
    const dim = createUINode('ModalDim', 720, 1280);
    if (this.activeModalKind === 'menu') this.picture(this.modalRoot, 'world', 0, 0, 720, 1280);
    const dimFill = createUINode('DimFill', 720, 1280);
    UiSpriteCache.attachSolid(
      dimFill,
      new Color(
        15,
        12,
        8,
        this.activeModalKind === 'menu' ? 92 : this.activeModalKind === 'result' ? 208 : 155,
      ),
    );
    dim.addChild(dimFill);
    dim.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
    });
    this.modalRoot.addChild(dim);

    const panel = createUINode('ModalPanel', w, h);
    this.attachRoundedPanel(
      panel,
      w,
      h,
      new Color(38, 30, 26, 247),
      new Color(213, 159, 80, 255),
    );
    panel.addComponent(BlockInputEvents);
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
    hitW = w,
    hitH = h,
  ): ButtonParts {
    const node = createUINode(name, hitW, hitH);
    node.setPosition(x, y, 0);
    const visual = createUINode('Visual', w, h);
    node.addChild(visual);
    const box = this.attachRoundedPanel(
      visual,
      w,
      h,
      fillColor,
      new Color(180, 210, 255, 160),
    );
    parent.addChild(node);

    const label = this.createLabel(
      visual,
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
        visual,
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
      visual.setScale(0.95, 0.95, 1);
    });
    node.on(Node.EventType.TOUCH_CANCEL, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
      visual.setScale(1, 1, 1);
    });
    node.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
      visual.setScale(1, 1, 1);
      DouyinPlatform.vibrateShort('light');
      onClick();
    });

    return { node, visual, box, label, subLabel };
  }

  private enableCharBatch(node: Node | null | undefined): void {
    if (!node) return;
    const lbl = node.getComponent(Label);
    if (lbl) lbl.cacheMode = Label.CacheMode.CHAR;
    for (const ch of node.children) {
      this.enableCharBatch(ch);
    }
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

  private resolvePanelColors(fill: Color, stroke: Color): { fill: Color; stroke: Color } {
    const bronze =
      stroke.r === 180 || stroke.r === 75 ? new Color(191, 145, 77, 255) : stroke;
    const night = fill.b > fill.r && fill.r < 38;
    const body = night ? new Color(49, 42, 35, fill.a) : fill;
    return { fill: body, stroke: bronze };
  }

  private attachRoundedPanel(
    node: Node,
    w: number,
    h: number,
    fill: Color,
    stroke: Color,
    withShadow = true,
  ): RoundedBoxParts {
    const c = this.resolvePanelColors(fill, stroke);
    return UiSpriteCache.attachRoundedBox(
      node,
      w,
      h,
      c.fill,
      c.stroke,
      withShadow ? new Color(17, 12, 11, 200) : undefined,
    );
  }

  private updateRoundedPanelBox(
    box: RoundedBoxParts,
    _w: number,
    _h: number,
    fill: Color,
    stroke: Color,
  ): void {
    const c = this.resolvePanelColors(fill, stroke);
    UiSpriteCache.updateRoundedBox(box, c.fill, c.stroke);
  }

  private attachWarmSubCard(
    node: Node,
    w: number,
    h: number,
    fill: Color,
    border: Color,
    withShadow = true,
  ): RoundedBoxParts {
    return UiSpriteCache.attachRoundedBox(
      node,
      w,
      h,
      fill,
      border,
      withShadow ? new Color(12, 8, 6, 118) : undefined,
    );
  }
}
