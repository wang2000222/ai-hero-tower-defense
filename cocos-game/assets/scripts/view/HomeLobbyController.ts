import {
  BlockInputEvents,
  Color,
  EventTouch,
  Graphics,
  Label,
  Mask,
  Node,
  Sprite,
  SpriteFrame,
  Texture2D,
  UITransform,
  Vec3,
} from 'cc';
import { ConfigStore } from '../config/ConfigStore';
import { HeroId, LevelConfig } from '../config/GameTypes';
import {
  achievements,
  chapters,
  profile,
  roles,
  scenario,
  today,
  unlocked,
} from '../core/Campaign';
import { DouyinPlatform } from '../platform/DouyinPlatform';
import { AmbientLifeLayer, AmbientTheme } from './AmbientLifeLayer';
import { AssetBundle, hexToColor } from './BattleRenderer';
import { createUINode } from './UiNodeUtils';
import { ProgressBarParts, RoundedBoxParts, UiSpriteCache } from './ui/UiSpriteCache';

type ProfileData = ReturnType<typeof profile>;

export interface WorldDef {
  id: string;
  index: number;
  name: string;
  subtitle: string;
  artKey: string;
  accentHex: string;
  bgTintHex: string;
  status: 'open' | 'coming';
  stages: number;
  maxStars: number;
  tags: string[];
  bossPreview: string;
  description: string;
  unlockHint: string;
}

export const WORLDS: WorldDef[] = [
  {
    id: 'goblin-forest',
    index: 1,
    name: '哥布林之森',
    subtitle: '第 1 世界 · 翡翠边境',
    artKey: 'world',
    accentHex: '#4AD47E',
    bgTintHex: '#132219',
    status: 'open',
    stages: chapters.length,
    maxStars: chapters.length * 3,
    tags: ['15大关卡', '多路攻防', '敌军进化'],
    bossPreview: '哥布林暴君',
    description: '穿越林间小径、双岔古桥与巨魔要塞，击溃哥布林大军直捣暴君王座。',
    unlockHint: '已开放',
  },
  {
    id: 'frostbite-glacier',
    index: 2,
    name: '霜雪极境',
    subtitle: '第 2 世界 · 凛冬冰原',
    artKey: 'world-frost',
    accentHex: '#59C8FF',
    bgTintHex: '#101D2E',
    status: 'coming',
    stages: 15,
    maxStars: 45,
    tags: ['极寒风暴', '冰晶折光', '冻土行军'],
    bossPreview: '霜翼冰龙',
    description: '暴风雪会周期性冻结防御塔攻速，借助火炉暖域与冰晶棱镜破冰御敌。',
    unlockHint: '新世界开发中 · 敬请期待',
  },
  {
    id: 'molten-caldera',
    index: 3,
    name: '熔岩地心',
    subtitle: '第 3 世界 · 黑曜火山',
    artKey: 'world-volcano',
    accentHex: '#F5733D',
    bgTintHex: '#27140F',
    status: 'coming',
    stages: 15,
    maxStars: 45,
    tags: ['地火喷发', '黑曜重甲', '熔炉增幅'],
    bossPreview: '焚世炎魔',
    description: '灼热岩浆隔断古道，火山喷发改变战局，唯有破甲与冰霜之力能镇压烈焰。',
    unlockHint: '新世界开发中 · 敬请期待',
  },
  {
    id: 'astral-void',
    index: 4,
    name: '虚空星穹',
    subtitle: '第 4 世界 · 浮空星界',
    artKey: 'world-void',
    accentHex: '#B67CFF',
    bgTintHex: '#1A1229',
    status: 'coming',
    stages: 15,
    maxStars: 45,
    tags: ['星门跃迁', '引力裂隙', '奥术共鸣'],
    bossPreview: '虚空观测者',
    description: '敌军将借星界传送门绕后突袭，在浮空星桥间调度大统领守住终极星核。',
    unlockHint: '新世界开发中 · 敬请期待',
  },
];

export function getGlobalMaxStars(): number {
  return WORLDS.reduce((acc, w) => acc + w.stages * 3, 0);
}

export interface LobbyHostCallbacks {
  getProgress: () => ProfileData;
  getSelectedHero: () => HeroId;
  setSelectedHero: (heroId: HeroId) => void;
  getRecoveryNotice: () => string;
  onOpenWorldMap: (worldId: string) => void;
  onQuickPlayStage: (level: LevelConfig) => void;
  onStartEndless: () => void;
  onOpenResearch: () => void;
  onOpenArchive: (tab: number) => void;
  onOpenSettings: () => void;
  onBeginScreen: () => void;
}

interface HeroDustParticle {
  x: number;
  y: number;
  vy: number;
  swayAmp: number;
  swaySpeed: number;
  radius: number;
  phase: number;
  baseAlpha: number;
  maxHeight: number;
}

const HOME_HERO_FOOT_Y = -50;
const HOME_HERO_BREATH_PERIOD = 2.2;
const HOME_HERO_ENTER_DURATION = 0.36;
const HERO_FOOT_ANCHOR_Y = 0.083;

interface WorldCardHandle {
  node: Node;
  def: WorldDef;
  box: RoundedBoxParts;
  glowSprite: Sprite;
  dimSprite: Sprite;
}

/**
 * PvZ2-inspired pre-battle Lobby Controller:
 * - Animated Home / Title Screen with Hero Showcase & Quick Dock
 * - Multi-World Floating Island Carousel (swipe + arrows + dots + previews)
 * - Hero Hall with full RPG attribute bars
 */
export class HomeLobbyController {
  private activeView: 'none' | 'home' | 'worlds' | 'heroes' = 'none';
  private elapsed = 0;

  // Shared theme-matched ambient life layer
  private ambientLife: AmbientLifeLayer | null = null;

  // Home animations & hero showcase handles
  private softRadialFrame: SpriteFrame | null = null;
  private homeTitleNode: Node | null = null;
  private homeHeroStage: Node | null = null;
  private homeHeroSprite: Sprite | null = null;
  private homeHeroBackdropDarkSprite: Sprite | null = null;
  private homeHeroBackdropGlowSprite: Sprite | null = null;
  private homeHeroPedestalGlowSprite: Sprite | null = null;
  private homeHeroShadowWideSprite: Sprite | null = null;
  private homeHeroShadowCoreSprite: Sprite | null = null;
  private homeHeroGroundGfx: Graphics | null = null;
  private homeHeroDust: HeroDustParticle[] = [];
  private homeHeroEnterElapsed = HOME_HERO_ENTER_DURATION;
  private homeHeroBreathPhase = 0;
  private homePlayBtnNode: Node | null = null;
  private homePlayPulseSprite: Sprite | null = null;
  private homeAuraColor = new Color(90, 210, 255, 255);
  private homeCommanderPlateBox: RoundedBoxParts | null = null;
  private homeCommanderNameLabel: Label | null = null;
  private homeDetailBtnBox: RoundedBoxParts | null = null;
  private homeHeroDotsSprites: Sprite[] = [];
  private homeHeroIndexLabel: Label | null = null;
  private homeStatPills: Array<{ label: Label }> = [];
  private homeWeaponSlotBox: RoundedBoxParts | null = null;
  private homeWeaponSprite: Sprite | null = null;

  // World carousel state
  private selectedWorldIndex = 0;
  private carouselVisualIndex = 0;
  private worldCards: WorldCardHandle[] = [];
  private worldBgSprite: Sprite | null = null;
  private worldAuraGlowSprite: Sprite | null = null;
  private worldAuraOuterSprite: Sprite | null = null;
  private worldDotSprites: Sprite[] = [];
  private worldPrevBtn: { node: Node; fill: Sprite; ring?: Sprite; label: Label } | null = null;
  private worldNextBtn: { node: Node; fill: Sprite; ring?: Sprite; label: Label } | null = null;
  private worldTitleLabel: Label | null = null;
  private worldTagContainer: Node | null = null;
  private worldDescLabel: Label | null = null;
  private worldProgressLeftLabel: Label | null = null;
  private worldProgressRightLabel: Label | null = null;
  private worldActionBtnNode: Node | null = null;
  private worldActionBtnLabel: Label | null = null;
  private worldActionBtnBox: RoundedBoxParts | null = null;
  private worldProgressBar: ProgressBarParts | null = null;
  private worldDragStartX = 0;
  private worldDragging = false;
  private worldDragOffset = 0;
  private worldDragMoved = false;

  // Hero hall state
  private heroHallPreview: HeroId = 'deepseek';
  private heroHallReturnToMap = false;
  private heroHallSpriteNode: Node | null = null;

  private readonly bottomSafeOffset: number = DouyinPlatform.getSafeBottomDesignOffset();

  constructor(
    private readonly container: Node,
    private readonly assets: AssetBundle,
    private readonly topSafeOffset: number,
    private readonly host: LobbyHostCallbacks,
  ) {}

  public resetViewState(): void {
    if (this.activeView === 'worlds') {
      this.assets.releaseWorldCovers?.(false);
    }
    this.activeView = 'none';
    this.ambientLife = null;
    this.homeTitleNode = null;
    this.homeHeroStage = null;
    this.homeHeroSprite = null;
    this.homeHeroBackdropDarkSprite = null;
    this.homeHeroBackdropGlowSprite = null;
    this.homeHeroPedestalGlowSprite = null;
    this.homeHeroShadowWideSprite = null;
    this.homeHeroShadowCoreSprite = null;
    this.homeHeroGroundGfx = null;
    this.homeHeroDust = [];
    this.homeHeroEnterElapsed = HOME_HERO_ENTER_DURATION;
    this.homeHeroBreathPhase = 0;
    this.homePlayBtnNode = null;
    this.homePlayPulseSprite = null;
    this.homeCommanderPlateBox = null;
    this.homeCommanderNameLabel = null;
    this.homeDetailBtnBox = null;
    this.homeHeroDotsSprites = [];
    this.homeHeroIndexLabel = null;
    this.homeStatPills = [];
    this.homeWeaponSlotBox = null;
    this.homeWeaponSprite = null;
    this.worldCards = [];
    this.worldBgSprite = null;
    this.worldAuraGlowSprite = null;
    this.worldAuraOuterSprite = null;
    this.worldDotSprites = [];
    this.worldPrevBtn = null;
    this.worldNextBtn = null;
    this.worldTitleLabel = null;
    this.worldTagContainer = null;
    this.worldDescLabel = null;
    this.worldProgressLeftLabel = null;
    this.worldProgressRightLabel = null;
    this.worldActionBtnNode = null;
    this.worldActionBtnLabel = null;
    this.worldActionBtnBox = null;
    this.worldProgressBar = null;
    this.worldDragging = false;
    this.worldDragOffset = 0;
    this.worldDragMoved = false;
    this.heroHallSpriteNode = null;
  }

  public isActive(): boolean {
    return this.activeView !== 'none';
  }

  public getActiveView(): 'none' | 'home' | 'worlds' | 'heroes' {
    return this.activeView;
  }

  private worldThemeAt(index: number): AmbientTheme {
    const id = WORLDS[index]?.id;
    if (id === 'frostbite-glacier') return 'frost';
    if (id === 'molten-caldera') return 'volcano';
    if (id === 'astral-void') return 'void';
    return 'forest';
  }

  private playUiClick(soundKey = 'tower'): void {
    if (DouyinPlatform.getStorage('forest-sound', true)) {
      this.assets.play(soundKey, 0.35);
    }
  }

  private getCurrentStage(progress: ProfileData): number {
    let current = 1;
    for (let i = 1; i <= 15; i++) {
      if (unlocked(progress, i, 0)) current = i;
    }
    return current;
  }

  private getTotalStars(progress: ProfileData): number {
    return Object.values(progress.stars).reduce((a, b) => a + b, 0);
  }

  public showHome(): void {
    this.heroHallReturnToMap = false;
    this.host.onBeginScreen();
    this.resetViewState();
    this.assets.releaseWorldCovers?.(true);
    this.activeView = 'home';

    const progress = this.host.getProgress();
    const heroId = this.host.getSelectedHero();
    const heroCfg = ConfigStore.getHero(heroId);
    const totalStars = this.getTotalStars(progress);
    const currentStage = this.getCurrentStage(progress);
    const pendingAch = achievements(progress).filter(
      (a) => a.value >= a.goal && !progress.claimed?.includes(a.id),
    ).length;
    const dailyDone = progress.dailyWin === today();
    const soundOn = DouyinPlatform.getStorage('forest-sound', true);

    const root = createUINode('HomeRoot', 720, 1280);
    root.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
    });
    this.container.addChild(root);

    // 1. Hand-painted full-screen Home Background (lazy-reloaded if released during battle)
    const bgNode = createUINode('HomeBg', 720, 1280);
    const sp = bgNode.addComponent(Sprite);
    sp.sizeMode = Sprite.SizeMode.CUSTOM;
    const bgFrame = this.assets.art.get('home-bg') ?? null;
    if (bgFrame) {
      sp.spriteFrame = bgFrame;
    } else {
      void this.assets.ensureArtLoaded?.('home-bg').then((loaded) => {
        if (loaded && bgNode.isValid) sp.spriteFrame = loaded;
      });
    }
    root.addChild(bgNode);

    // Subtle top & bottom gradient scrims for crisp legibility (batched Sprites, 0 Graphics)
    const scrimNode = createUINode('HomeScrim', 720, 1280);
    for (const [sy, sh, alpha] of [
      [550, 180, 110],
      [-480, 320, 155],
      [-260, 120, 70],
    ] as const) {
      const band = createUINode('ScrimBand', 720, sh);
      band.setPosition(0, sy, 0);
      UiSpriteCache.attachSolid(band, new Color(10, 14, 24, alpha));
      scrimNode.addChild(band);
    }
    root.addChild(scrimNode);

    // Ambient living ecosystem (sky birds, meadow butterflies, fireflies, drifting petals)
    this.ambientLife = new AmbientLifeLayer(root, 'home', 'HomeAmbient');

    // 2. Top Status Bar (safe-area aware: batched boxes -> icon -> labels)
    const topY = 574 - this.topSafeOffset * 0.45;
    const topBoxesLayer = createUINode('HomeTopBoxes', 720, 70);
    topBoxesLayer.setPosition(0, topY, 0);
    root.addChild(topBoxesLayer);
    const topLabelsLayer = createUINode('HomeTopLabels', 720, 70);
    topLabelsLayer.setPosition(0, topY, 0);
    root.addChild(topLabelsLayer);

    const scrollBox = createUINode('ScrollPillBox', 152, 50);
    scrollBox.setPosition(-256, 0, 0);
    this.attachStyledBox(scrollBox, 152, 50, new Color(36, 26, 20, 228), hexToColor('#DFAF5E'));
    const scrollGilt = createUINode('ScrollGilt', 34, 34);
    scrollGilt.setPosition(-49, 0, 0);
    UiSpriteCache.attachRoundedBox(scrollGilt, 34, 34, hexToColor('#35241A'), hexToColor('#E0B462'));
    scrollBox.addChild(scrollGilt);
    topBoxesLayer.addChild(scrollBox);

    const starBox = createUINode('StarPillBox', 174, 50);
    starBox.setPosition(-84, 0, 0);
    this.attachStyledBox(starBox, 174, 50, new Color(36, 26, 20, 228), hexToColor('#DFAF5E'));
    topBoxesLayer.addChild(starBox);

    // Compact Sound Toggle Button
    const soundBtn = createUINode('SoundToggleBtn', 112, 50);
    soundBtn.setPosition(136, 0, 0);
    this.attachStyledBox(
      soundBtn,
      112,
      50,
      soundOn ? new Color(34, 88, 72, 236) : new Color(68, 52, 52, 236),
      hexToColor(soundOn ? '#8BF2C4' : '#CFA999'),
    );
    const spkIconNode = createUINode('SpeakerIcon', 22, 22);
    spkIconNode.setPosition(-28, 0, 0);
    const spkBody = createUINode('SpkBody', 10, 10);
    spkBody.setPosition(-3, 0, 0);
    UiSpriteCache.attachRoundedBox(spkBody, 10, 10, hexToColor(soundOn ? '#A8FFE0' : '#D8B4A8'));
    spkIconNode.addChild(spkBody);
    const spkWave = createUINode('SpkWave', 8, 16);
    spkWave.setPosition(5, 0, 0);
    UiSpriteCache.attachRoundedBox(
      spkWave,
      6,
      14,
      new Color(0, 0, 0, 0),
      hexToColor(soundOn ? '#A8FFE0' : '#CFA294'),
    );
    spkIconNode.addChild(spkWave);
    soundBtn.addChild(spkIconNode);
    this.bindBounceTap(soundBtn, () => {
      const next = !DouyinPlatform.getStorage('forest-sound', true);
      DouyinPlatform.setStorage('forest-sound', next);
      if (next) this.playUiClick('tower');
      this.showHome();
    });
    topBoxesLayer.addChild(soundBtn);

    // Gear Settings Icon Button
    const gearBtn = createUINode('SettingsBtn', 112, 50);
    gearBtn.setPosition(264, 0, 0);
    this.attachStyledBox(
      gearBtn,
      112,
      50,
      new Color(44, 32, 24, 240),
      hexToColor('#E8BA62'),
    );
    const gearNode = createUINode('GearIcon', 20, 20);
    gearNode.setPosition(-26, 0, 0);
    UiSpriteCache.attachCircle(gearNode, new Color(44, 32, 24, 240), hexToColor('#FFE79E'));
    const gearDot = createUINode('GearCore', 6, 6);
    UiSpriteCache.attachCircle(gearDot, hexToColor('#FFE79E'));
    gearNode.addChild(gearDot);
    gearBtn.addChild(gearNode);
    this.bindBounceTap(gearBtn, () => {
      this.playUiClick('tower');
      this.host.onOpenSettings();
    });
    topBoxesLayer.addChild(gearBtn);

    // Top bar icon & labels in batched order after all top boxes
    const scrSf = this.assets.art.get('icons3-35');
    if (scrSf) {
      const sIcon = createUINode('ScrollIcon', 28, 28);
      sIcon.setPosition(-256 - 49, 0, 0);
      const sp = sIcon.addComponent(Sprite);
      sp.sizeMode = Sprite.SizeMode.CUSTOM;
      sp.spriteFrame = scrSf;
      topLabelsLayer.addChild(sIcon);
    }
    const scrLbl = this.createLabel(topLabelsLayer, 'ScrollTxt', -256 + 18, 0, 102, 32, 18, true);
    scrLbl.string = `卷轴 ${progress.scrolls}`;
    scrLbl.color = hexToColor('#FFE5A0');

    const starLbl = this.createLabel(topLabelsLayer, 'StarTxt', -84, 0, 152, 32, 18, true);
    starLbl.string = `★ ${totalStars} / ${getGlobalMaxStars()}`;
    starLbl.color = hexToColor('#FFD55E');

    const spkLbl = this.createLabel(topLabelsLayer, 'SndTxt', 136 + 14, 0, 60, 26, 17, true);
    spkLbl.string = soundOn ? '音效' : '静音';
    spkLbl.color = hexToColor(soundOn ? '#E8FFF2' : '#E2C8BC');

    const gearLbl = this.createLabel(topLabelsLayer, 'GearTxt', 264 + 15, 0, 60, 26, 17, true);
    gearLbl.string = '设置';
    gearLbl.color = hexToColor('#FFF0C2');

    // 3. Gilded Emblem Title Crest (9-slice batched Sprites, 0 Graphics)
    const titleNode = createUINode('TitleCrest', 590, 166);
    titleNode.setPosition(0, 442 - this.topSafeOffset * 0.25, 0);
    const crestPlaque = createUINode('TitlePlaque', 548, 130);
    crestPlaque.setPosition(0, 3, 0);
    UiSpriteCache.attachRoundedBox(
      crestPlaque,
      548,
      130,
      new Color(34, 24, 20, 236),
      hexToColor('#F4C869'),
      new Color(16, 12, 10, 195),
    );
    titleNode.addChild(crestPlaque);
    const crestInner = createUINode('TitleInner', 528, 110);
    crestInner.setPosition(0, 3, 0);
    UiSpriteCache.attachRoundedBox(crestInner, 528, 110, new Color(0, 0, 0, 0), hexToColor('#7B5326'));
    titleNode.addChild(crestInner);
    const titleRibbon = createUINode('TitleRibbon', 360, 36);
    titleRibbon.setPosition(0, -64, 0);
    UiSpriteCache.attachRoundedBox(titleRibbon, 360, 36, new Color(142, 46, 24, 245), hexToColor('#FFD776'));
    titleNode.addChild(titleRibbon);
    root.addChild(titleNode);
    this.homeTitleNode = titleNode;

    const mainTitle = this.createLabel(
      titleNode,
      'GameTitle',
      0,
      14,
      520,
      70,
      46,
      true,
    );
    mainTitle.string = 'AI 英雄塔防';
    mainTitle.color = hexToColor('#FFF2B8');
    mainTitle.enableOutline = true;
    mainTitle.outlineColor = hexToColor('#4A240C');
    mainTitle.outlineWidth = 4;

    const subTitle = this.createLabel(
      titleNode,
      'GameSubtitle',
      0,
      -64,
      340,
      30,
      17,
      true,
    );
    subTitle.string = '时空远征  ◆  多世界守城';
    subTitle.color = hexToColor('#FFE9A6');

    // 4. Center Hero Pedestal & Quick Commander Switcher
    const radialSf = this.getSoftRadialSpriteFrame();

    // Depth-separation soft radial backdrop behind the hero (zero banding, recedes busy volcano & castle wall)
    const backdropDarkNode = createUINode('HeroBackdropDark', 420, 440);
    backdropDarkNode.setPosition(0, HOME_HERO_FOOT_Y + 118, 0);
    const bdSp = backdropDarkNode.addComponent(Sprite);
    bdSp.sizeMode = Sprite.SizeMode.CUSTOM;
    if (radialSf) bdSp.spriteFrame = radialSf;
    bdSp.color = new Color(12, 18, 30, 86);
    root.addChild(backdropDarkNode);
    this.homeHeroBackdropDarkSprite = bdSp;

    const backdropGlowNode = createUINode('HeroBackdropGlow', 310, 340);
    backdropGlowNode.setPosition(0, HOME_HERO_FOOT_Y + 108, 0);
    const bgSp = backdropGlowNode.addComponent(Sprite);
    bgSp.sizeMode = Sprite.SizeMode.CUSTOM;
    if (radialSf) bgSp.spriteFrame = radialSf;
    root.addChild(backdropGlowNode);
    this.homeHeroBackdropGlowSprite = bgSp;

    // Soft perspective pedestal glow directly on the ground plane
    const pedGlowNode = createUINode('HeroPedestalGlow', 268, 72);
    pedGlowNode.setPosition(0, HOME_HERO_FOOT_Y - 2, 0);
    const pgSp = pedGlowNode.addComponent(Sprite);
    pgSp.sizeMode = Sprite.SizeMode.CUSTOM;
    if (radialSf) pgSp.spriteFrame = radialSf;
    root.addChild(pedGlowNode);
    this.homeHeroPedestalGlowSprite = pgSp;

    // Grounded 2.5D perspective pedestal ellipse ring + hero-switch ripple + dust (single shared Graphics)
    const groundNode = createUINode('HeroGround', 360, 360);
    groundNode.setPosition(0, HOME_HERO_FOOT_Y, 0);
    this.homeHeroGroundGfx = groundNode.addComponent(Graphics);
    root.addChild(groundNode);

    // Borderless radial-gradient contact shadow directly beneath hero boots (strong grounding contrast)
    const shadowWideNode = createUINode('HeroShadowWide', 240, 62);
    shadowWideNode.setPosition(0, HOME_HERO_FOOT_Y - 2, 0);
    const swSp = shadowWideNode.addComponent(Sprite);
    swSp.sizeMode = Sprite.SizeMode.CUSTOM;
    if (radialSf) swSp.spriteFrame = radialSf;
    swSp.color = new Color(10, 18, 28, 152);
    root.addChild(shadowWideNode);
    this.homeHeroShadowWideSprite = swSp;

    const shadowCoreNode = createUINode('HeroShadowCore', 142, 34);
    shadowCoreNode.setPosition(0, HOME_HERO_FOOT_Y + 1, 0);
    const scSp = shadowCoreNode.addComponent(Sprite);
    scSp.sizeMode = Sprite.SizeMode.CUSTOM;
    if (radialSf) scSp.spriteFrame = radialSf;
    scSp.color = new Color(8, 14, 22, 138);
    root.addChild(shadowCoreNode);
    this.homeHeroShadowCoreSprite = scSp;

    // Hero stage anchored at foot origin (never translates in Y; scales strictly around feet)
    const heroStage = createUINode('HeroStage', 240, 276);
    heroStage.getComponent(UITransform)!.setAnchorPoint(0.5, 0.04);
    heroStage.setPosition(0, HOME_HERO_FOOT_Y, 0);
    heroStage.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      this.playUiClick('tower');
      this.heroHallPreview = this.host.getSelectedHero();
      this.showHeroHall();
    });
    root.addChild(heroStage);
    this.homeHeroStage = heroStage;

    // Clean full-body portrait anchored at shoe-sole line (0.5, 0.083) — zero overlapping UI icons
    const spNode = createUINode('HeroPortrait', 248, 298);
    spNode.getComponent(UITransform)!.setAnchorPoint(0.5, HERO_FOOT_ANCHOR_Y);
    spNode.setPosition(0, 0, 0);
    const heroSp = spNode.addComponent(Sprite);
    heroSp.sizeMode = Sprite.SizeMode.CUSTOM;
    heroStage.addChild(spNode);
    this.homeHeroSprite = heroSp;

    this.initHeroDustParticles();

    // Left / Right Hero Switch Arrows (in-place crisp transition without full-screen flicker)
    const heroIds = ConfigStore.heroIds;
    this.buildCircleArrow(root, -242, HOME_HERO_FOOT_Y + 110, '‹', () => {
      const curIdx = heroIds.indexOf(this.host.getSelectedHero());
      const next = heroIds[(curIdx - 1 + heroIds.length) % heroIds.length];
      this.host.setSelectedHero(next);
      this.playUiClick('tower');
      this.applyHomeHeroVisuals(next, true);
    });
    this.buildCircleArrow(root, 242, HOME_HERO_FOOT_Y + 110, '›', () => {
      const curIdx = heroIds.indexOf(this.host.getSelectedHero());
      const next = heroIds[(curIdx + 1) % heroIds.length];
      this.host.setSelectedHero(next);
      this.playUiClick('tower');
      this.applyHomeHeroVisuals(next, true);
    });

    // Pagination Dots + 1/5 Indicator Pill below pedestal / arrows (0 Graphics)
    const pagerNode = createUINode('HeroPagination', 194, 26);
    pagerNode.setPosition(0, -82, 0);
    UiSpriteCache.attachRoundedBox(pagerNode, 194, 26, new Color(18, 14, 12, 178), new Color(216, 172, 92, 125));
    root.addChild(pagerNode);

    this.homeHeroDotsSprites = [];
    const dotsNode = createUINode('HeroDots', 110, 20);
    dotsNode.setPosition(-26, 0, 0);
    const dotGap = 22;
    const dotStartX = -((heroIds.length - 1) * dotGap) * 0.5;
    for (let i = 0; i < heroIds.length; i++) {
      const d = createUINode('Dot_' + i, 8, 8);
      d.setPosition(dotStartX + i * dotGap, 0, 0);
      const dsp = d.addComponent(Sprite);
      dsp.sizeMode = Sprite.SizeMode.CUSTOM;
      dsp.spriteFrame = UiSpriteCache.panel9;
      dsp.type = Sprite.Type.SLICED;
      dotsNode.addChild(d);
      this.homeHeroDotsSprites.push(dsp);
    }
    pagerNode.addChild(dotsNode);

    const idxLbl = this.createLabel(pagerNode, 'HeroIdxTxt', 62, 0, 52, 20, 13, true);
    idxLbl.color = hexToColor('#FFE69E');
    this.homeHeroIndexLabel = idxLbl;

    // Commander Nameplate Banner below pagination (compact icon+value stat pills + standalone "详情" pill + embedded weapon slot)
    const plateW = 584;
    const plateH = 100;
    const plate = createUINode('CommanderPlate', plateW, plateH);
    plate.setPosition(0, -150, 0);
    this.homeCommanderPlateBox = this.attachStyledBox(
      plate,
      plateW,
      plateH,
      new Color(26, 22, 24, 240),
      hexToColor('#DFAF5E'),
    );
    plate.on(Node.EventType.TOUCH_START, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
    });
    plate.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      this.playUiClick('tower');
      this.heroHallPreview = this.host.getSelectedHero();
      this.showHeroHall();
    });
    root.addChild(plate);

    const hName = this.createLabel(plate, 'HeroName', -112, 22, 314, 30, 20, true);
    hName.horizontalAlign = Label.HorizontalAlign.LEFT;
    this.homeCommanderNameLabel = hName;

    // Standalone "详情 ▸" pill button on top row
    const detailBtn = createUINode('HeroDetailBtn', 84, 28);
    detailBtn.setPosition(136, 22, 0);
    this.homeDetailBtnBox = UiSpriteCache.attachRoundedBox(
      detailBtn,
      84,
      28,
      new Color(64, 45, 26, 242),
      hexToColor('#F4C86A'),
    );
    const detLbl = this.createLabel(detailBtn, 'DetTxt', 0, 0, 78, 22, 13, true);
    detLbl.string = '详情 ▸';
    detLbl.color = hexToColor('#FFF3C6');
    this.bindBounceTap(detailBtn, () => {
      this.playUiClick('tower');
      this.heroHallPreview = this.host.getSelectedHero();
      this.showHeroHall();
    });
    plate.addChild(detailBtn);

    // 4 Compact "Small Icon + Value" attribute pills (HP / MP / ATK / RNG) batched by layer
    this.homeStatPills = [];
    const statMeta: Array<{ glyph: string; col: string }> = [
      { glyph: '♥', col: '#6CE896' },
      { glyph: '◆', col: '#6BC2FF' },
      { glyph: '⚔', col: '#FFA259' },
      { glyph: '◎', col: '#84EAFF' },
    ];
    const statBoxesLayer = createUINode('StatBoxesLayer', 460, 34);
    statBoxesLayer.setPosition(0, -18, 0);
    plate.addChild(statBoxesLayer);
    const statLabelsLayer = createUINode('StatLabelsLayer', 460, 34);
    statLabelsLayer.setPosition(0, -18, 0);
    plate.addChild(statLabelsLayer);
    statMeta.forEach((sm, idx) => {
      const pw = 104;
      const px = -216 + idx * 110;
      const pNode = createUINode('StatPill_' + idx, pw, 30);
      pNode.setPosition(px, 0, 0);
      UiSpriteCache.attachRoundedBox(pNode, pw, 30, new Color(18, 15, 14, 215), new Color(165, 132, 82, 135));
      statBoxesLayer.addChild(pNode);

      const icoLbl = this.createLabel(statLabelsLayer, 'StatIco_' + idx, px - 33, 0, 24, 22, 15, true);
      icoLbl.string = sm.glyph;
      icoLbl.color = hexToColor(sm.col);

      const valLbl = this.createLabel(statLabelsLayer, 'StatVal_' + idx, px + 14, 0, 68, 22, 14, true);
      valLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
      valLbl.color = hexToColor(sm.col);
      this.homeStatPills.push({ label: valLbl });
    });

    // Embedded weapon icon button neatly recessed on right side of CommanderPlate
    const weaponBtn = createUINode('EmbeddedWeaponBtn', 62, 62);
    weaponBtn.setPosition(236, 0, 0);
    this.homeWeaponSlotBox = UiSpriteCache.attachRoundedBox(
      weaponBtn,
      62,
      62,
      new Color(12, 16, 26, 228),
      new Color(47, 155, 255, 175),
    );
    const weaponImgNode = createUINode('WeaponImg', 46, 46);
    const wsp = weaponImgNode.addComponent(Sprite);
    wsp.sizeMode = Sprite.SizeMode.CUSTOM;
    weaponBtn.addChild(weaponImgNode);
    this.homeWeaponSprite = wsp;
    this.bindBounceTap(weaponBtn, () => {
      this.playUiClick('tower');
      this.heroHallPreview = this.host.getSelectedHero();
      this.showHeroHall();
    });
    plate.addChild(weaponBtn);

    // Populate initial hero visuals and render frame 0 immediately
    this.applyHomeHeroVisuals(heroId, false);
    this.renderHomeHeroShowcase(0);

    // Optional recovery notice
    const notice = this.host.getRecoveryNotice();
    if (notice) {
      const nLbl = this.createLabel(root, 'Notice', 0, -214, 620, 26, 15, true);
      nLbl.string = notice;
      nLbl.color = hexToColor('#FFD580');
    }

    // 5. Primary CTA: PvZ2-style "开始冒险" + Quick Continue & Endless wings
    const playY = -282;
    const pulseNode = createUINode('PlayPulse', 356, 88);
    pulseNode.setPosition(0, playY, 0);
    const pulseSp = pulseNode.addComponent(Sprite);
    pulseSp.sizeMode = Sprite.SizeMode.CUSTOM;
    pulseSp.spriteFrame = UiSpriteCache.border9;
    pulseSp.type = Sprite.Type.SLICED;
    pulseSp.color = new Color(255, 224, 120, 120);
    root.addChild(pulseNode);
    this.homePlayPulseSprite = pulseSp;

    const playBtn = this.buildGlassButton(
      root,
      'StartAdventureBtn',
      0,
      playY,
      356,
      86,
      '开 始 冒 险',
      new Color(176, 62, 24, 255),
      hexToColor('#FFE07A'),
      () => {
        this.playUiClick('upgrade');
        this.showWorldSelect();
      },
      30,
      '进入时空世界地图 · 4大主题章节',
    );
    this.homePlayBtnNode = playBtn.node;

    // Wing buttons below main CTA: Quick Play & Endless
    const wingY = -388;
    const curLvl = scenario(currentStage, 0);
    this.buildGlassButton(
      root,
      'QuickContinueBtn',
      -172,
      wingY,
      320,
      68,
      `快速续战 · 1-${currentStage}`,
      new Color(28, 96, 74, 245),
      hexToColor('#7CECC0'),
      () => {
        this.playUiClick('tower');
        this.host.onQuickPlayStage(curLvl);
      },
      20,
      curLvl.name,
    );

    const endlessOpen = unlocked(progress, 15, 3);
    const endlessBtn = this.buildGlassButton(
      root,
      'EndlessWingBtn',
      172,
      wingY,
      320,
      68,
      progress.checkpoint ? '继续无尽征途' : '无尽守城模式',
      endlessOpen
        ? new Color(84, 42, 118, 245)
        : new Color(44, 40, 46, 228),
      hexToColor(endlessOpen ? '#D99BFF' : '#857B8A'),
      () => {
        this.playUiClick('tower');
        if (!endlessOpen) {
          this.showToastBanner(root, '通关第 1 世界 1-15 暴君王座后解锁无尽模式');
          return;
        }
        this.host.onStartEndless();
      },
      20,
      endlessOpen
        ? progress.best > 0
          ? `最高纪录 ${progress.best} 波`
          : '已解锁 · 挑战极限'
        : '通关 1-15 解锁',
    );
    if (!endlessOpen) {
      endlessBtn.label.node.setPosition(14, 12, 0);
      const lockBadge = createUINode('EndlessLockIcon', 28, 28);
      lockBadge.setPosition(-74, 12, 0);
      const shackle = createUINode('LockShackle', 12, 12);
      shackle.setPosition(0, 4, 0);
      UiSpriteCache.attachCircle(shackle, new Color(0, 0, 0, 0), new Color(210, 200, 214, 235));
      lockBadge.addChild(shackle);
      const lockBody = createUINode('LockBody', 14, 11);
      lockBody.setPosition(0, -3, 0);
      UiSpriteCache.attachRoundedBox(lockBody, 14, 11, new Color(210, 200, 214, 235));
      lockBadge.addChild(lockBody);
      endlessBtn.node.addChild(lockBadge);
    }

    // 6. Bottom Wood & Gold Navigation Dock (5 items)
    const dockY = -542 + this.bottomSafeOffset * 0.65;
    const dock = createUINode('BottomNavDock', 694, 126);
    dock.setPosition(0, dockY, 0);
    this.attachStyledBox(dock, 694, 126, new Color(32, 23, 20, 246), hexToColor('#DFAF5E'));
    root.addChild(dock);

    const dockItems: Array<{
      label: string;
      icon: string;
      badge?: string;
      badgeColor?: string;
      onClick: () => void;
    }> = [
      {
        label: '英雄殿堂',
        icon: 'icons0-0',
        onClick: () => {
          this.playUiClick('tower');
          this.heroHallPreview = this.host.getSelectedHero();
          this.showHeroHall();
        },
      },
      {
        label: '研究院',
        icon: 'icons1-6',
        onClick: () => {
          this.playUiClick('tower');
          this.host.onOpenResearch();
        },
      },
      {
        label: '怪物图鉴',
        icon: 'icons0-12',
        badge: `${progress.discovered?.length ?? 0}/${roles.length}`,
        badgeColor: '#4A7EB5',
        onClick: () => {
          this.playUiClick('tower');
          this.host.onOpenArchive(0);
        },
      },
      {
        label: '成就',
        icon: 'icons3-35',
        badge: pendingAch > 0 ? `${pendingAch}可领` : undefined,
        badgeColor: '#D93B3B',
        onClick: () => {
          this.playUiClick('tower');
          this.host.onOpenArchive(1);
        },
      },
      {
        label: '每日挑战',
        icon: 'icons2-' + (today() % 36),
        badge: dailyDone ? '已胜' : '新挑战',
        badgeColor: dailyDone ? '#3A8B64' : '#D97B24',
        onClick: () => {
          this.playUiClick('tower');
          this.host.onOpenArchive(2);
        },
      },
    ];

    const stepX = 134;
    const startX = -stepX * 2;
    const dockBoxesLayer = createUINode('DockBoxesLayer', 694, 126);
    dock.addChild(dockBoxesLayer);
    const dockIconsLayer = createUINode('DockIconsLayer', 694, 126);
    dock.addChild(dockIconsLayer);
    const dockLabelsLayer = createUINode('DockLabelsLayer', 694, 126);
    dock.addChild(dockLabelsLayer);

    dockItems.forEach((item, idx) => {
      const bx = startX + idx * stepX;
      const btn = createUINode('Dock_' + idx, 122, 106);
      btn.setPosition(bx, 0, 0);
      this.attachStyledBox(btn, 122, 106, new Color(48, 35, 29, 240), hexToColor('#9B7642'));
      const frame = createUINode('GiltFrame', 58, 58);
      frame.setPosition(0, 14, 0);
      UiSpriteCache.attachRoundedBox(frame, 58, 58, hexToColor('#35241A'), hexToColor('#E6BA69'));
      btn.addChild(frame);
      if (item.badge) {
        const bBox = createUINode('BadgeBox', 64, 22);
        bBox.setPosition(28, 39, 0);
        UiSpriteCache.attachRoundedBox(bBox, 64, 22, hexToColor(item.badgeColor ?? '#D93B3B'));
        btn.addChild(bBox);
      }
      dockBoxesLayer.addChild(btn);

      const iNode = createUINode('Img_' + idx, 52, 52);
      iNode.setPosition(bx, 14, 0);
      const sp = iNode.addComponent(Sprite);
      sp.sizeMode = Sprite.SizeMode.CUSTOM;
      const iconSf = this.assets.art.get(item.icon);
      if (iconSf) {
        sp.spriteFrame = iconSf;
      } else {
        void this.assets.ensureArtLoaded?.(item.icon).then((loaded) => {
          if (loaded && iNode.isValid) sp.spriteFrame = loaded;
        });
      }
      dockIconsLayer.addChild(iNode);

      const lbl = this.createLabel(dockLabelsLayer, 'Lbl_' + idx, bx, -34, 114, 24, 16, true);
      lbl.string = item.label;
      lbl.color = hexToColor('#FFE9B8');

      if (item.badge) {
        const bl = this.createLabel(dockLabelsLayer, 'BText_' + idx, bx + 28, 39, 62, 20, 12, true);
        bl.string = item.badge;
        bl.color = Color.WHITE;
      }

      this.bindBounceTap(btn, item.onClick);
    });
  }

  private getWorldStars(progress: ProfileData, worldId: string): number {
    if (worldId !== 'goblin-forest') return 0;
    let sum = 0;
    for (let s = 1; s <= 15; s++) {
      let best = 0;
      for (let d = 0; d < 3; d++) {
        best = Math.max(best, progress.stars[`forest-${s}-${d}`] ?? 0);
      }
      sum += Math.min(3, best);
    }
    return sum;
  }

  private getWorldClearedStages(progress: ProfileData, worldId: string): number {
    if (worldId !== 'goblin-forest') return 0;
    let cleared = 0;
    for (let s = 1; s <= 15; s++) {
      if (
        (progress.stars[`forest-${s}-0`] ?? 0) > 0 ||
        (progress.stars[`forest-${s}-1`] ?? 0) > 0 ||
        (progress.stars[`forest-${s}-2`] ?? 0) > 0
      ) {
        cleared++;
      }
    }
    return cleared;
  }

  private getTotalWorldStars(progress: ProfileData): number {
    return WORLDS.reduce((acc, w) => acc + this.getWorldStars(progress, w.id), 0);
  }

  private getGlobalMaxStars(): number {
    return getGlobalMaxStars();
  }

  public showWorldSelect(initialIndex?: number): void {
    this.host.onBeginScreen();
    this.resetViewState();
    this.activeView = 'worlds';

    if (initialIndex !== undefined) {
      this.selectedWorldIndex = Math.max(
        0,
        Math.min(WORLDS.length - 1, initialIndex),
      );
    }
    this.carouselVisualIndex = this.selectedWorldIndex;

    const progress = this.host.getProgress();
    const globalStars = this.getTotalWorldStars(progress);
    const globalMaxStars = this.getGlobalMaxStars();

    const root = createUINode('WorldSelectRoot', 720, 1280);
    root.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
    });
    this.container.addChild(root);

    // 1. Dynamic Smooth Theme Backdrop + Zero-Banding GPU Radial Atmosphere Glow
    const bgNode = createUINode('WorldBackdrop', 720, 1280);
    this.worldBgSprite = UiSpriteCache.attachSolid(bgNode, hexToColor('#132219'));
    root.addChild(bgNode);

    const radialSf = this.getSoftRadialSpriteFrame();
    if (radialSf) {
      const outerGlow = createUINode('WorldAuraOuter', 860, 860);
      outerGlow.setPosition(0, 128, 0);
      const osp = outerGlow.addComponent(Sprite);
      osp.sizeMode = Sprite.SizeMode.CUSTOM;
      osp.spriteFrame = radialSf;
      root.addChild(outerGlow);
      this.worldAuraOuterSprite = osp;

      const innerGlow = createUINode('WorldAuraInner', 620, 620);
      innerGlow.setPosition(0, 128, 0);
      const isp = innerGlow.addComponent(Sprite);
      isp.sizeMode = Sprite.SizeMode.CUSTOM;
      isp.spriteFrame = radialSf;
      root.addChild(innerGlow);
      this.worldAuraGlowSprite = isp;
    }

    // Dynamic theme-matched ambient life (switches live as you swipe worlds!)
    this.ambientLife = new AmbientLifeLayer(
      root,
      this.worldThemeAt(this.selectedWorldIndex),
      'WorldAmbient',
    );

    // 2. Safe-Area-Aware Top Navigation Bar + Compact Centered Global Resource Strip
    const topSafeY = 552 - this.topSafeOffset * 0.45;
    const topBar = createUINode('WorldTopBar', 668, 66);
    topBar.setPosition(0, topSafeY, 0);
    this.attachWarmPanelBox(topBar, 668, 66, new Color(34, 24, 19, 240), hexToColor('#DFB05E'));
    root.addChild(topBar);

    this.buildGlassButton(
      topBar,
      'BackHomeBtn',
      -260,
      0,
      120,
      44,
      '‹ 首页',
      new Color(62, 44, 32, 255),
      hexToColor('#E4BA70'),
      () => {
        this.playUiClick('tower');
        this.showHome();
      },
      18,
    );

    const hdr = this.createLabel(topBar, 'WorldHdr', 0, 1, 300, 38, 26, true);
    hdr.string = '时空远征世界';
    hdr.color = hexToColor('#FFF1BE');
    hdr.enableOutline = true;
    hdr.outlineColor = hexToColor('#2F170A');
    hdr.outlineWidth = 2.6;

    // Compact Global Resource Strip directly below top bar
    const resY = topSafeY - 56;
    const starPill = createUINode('GlobalStarPill', 194, 36);
    starPill.setPosition(-106, resY, 0);
    this.attachWarmPanelBox(starPill, 194, 36, new Color(36, 26, 20, 232), hexToColor('#D9AB58'));
    const starLbl = this.createLabel(starPill, 'StarTotal', 0, 0, 182, 26, 16, true);
    starLbl.string = `总星数 ★ ${globalStars} / ${globalMaxStars}`;
    starLbl.color = hexToColor('#FFD960');
    root.addChild(starPill);

    const scrollPill = createUINode('GlobalScrollPill', 164, 36);
    scrollPill.setPosition(104, resY, 0);
    this.attachWarmPanelBox(scrollPill, 164, 36, new Color(36, 26, 20, 232), hexToColor('#D9AB58'));
    this.addFramedArt(scrollPill, 'icons3-35', -54, 0, 22, '#E8BC68');
    const scrLbl = this.createLabel(scrollPill, 'ScrollTotal', 14, 0, 114, 26, 16, true);
    scrLbl.string = `卷轴 ${progress.scrolls}`;
    scrLbl.color = hexToColor('#FFE9B4');
    root.addChild(scrollPill);

    // 3. Strictly Clipped Mobile Viewport Carousel (ZERO off-screen overflow!)
    // Center card width = 508px (70.6% of 720px); neighbor cards @ 0.84x peek ~10% on both sides!
    const cardW = 508;
    const cardH = 548;
    const carouselY = 148;
    const carouselViewport = createUINode('CarouselViewport', 720, 610);
    carouselViewport.setPosition(0, carouselY, 0);
    const clipMask = carouselViewport.addComponent(Mask);
    clipMask.type = Mask.Type.GRAPHICS_RECT;
    root.addChild(carouselViewport);

    const carouselLayer = createUINode('CarouselLayer', 720, 610);
    carouselViewport.addChild(carouselLayer);

    // Unified touch-drag gesture handler (shared by viewport & cards for silky mobile swiping!)
    const onSwipeStart = (e: EventTouch) => {
      e.propagationStopped = true;
      this.worldDragStartX = e.getUILocation().x;
      this.worldDragging = true;
      this.worldDragMoved = false;
      this.worldDragOffset = 0;
    };
    const onSwipeMove = (e: EventTouch) => {
      if (!this.worldDragging) return;
      e.propagationStopped = true;
      const dx = e.getUILocation().x - this.worldDragStartX;
      if (Math.abs(dx) > 10) this.worldDragMoved = true;
      // Elastic resistance past first/last world
      let norm = -dx / 320;
      if (this.selectedWorldIndex === 0 && norm < 0) norm *= 0.35;
      if (this.selectedWorldIndex === WORLDS.length - 1 && norm > 0) norm *= 0.35;
      this.worldDragOffset = Math.max(-1.05, Math.min(1.05, norm));
    };
    const onSwipeEnd = (e: EventTouch, tappedCardIdx?: number) => {
      if (!this.worldDragging) return;
      e.propagationStopped = true;
      const dx = e.getUILocation().x - this.worldDragStartX;
      const moved = this.worldDragMoved || Math.abs(dx) > 18;
      this.worldDragging = false;
      this.worldDragOffset = 0;
      this.worldDragMoved = false;

      if (moved) {
        if (dx < -46 && this.selectedWorldIndex < WORLDS.length - 1) {
          this.selectedWorldIndex++;
          this.playUiClick('tower');
          this.refreshWorldInfoPanel();
        } else if (dx > 46 && this.selectedWorldIndex > 0) {
          this.selectedWorldIndex--;
          this.playUiClick('tower');
          this.refreshWorldInfoPanel();
        }
        return;
      }

      if (tappedCardIdx !== undefined) {
        if (tappedCardIdx !== this.selectedWorldIndex) {
          this.selectedWorldIndex = tappedCardIdx;
          this.playUiClick('tower');
          this.refreshWorldInfoPanel();
        } else {
          const def = WORLDS[tappedCardIdx];
          if (def.status === 'open') {
            this.playUiClick('upgrade');
            this.host.onOpenWorldMap(def.id);
          } else {
            this.playUiClick('tower');
            this.showToastBanner(root, `${def.name} 开发中，敬请期待`);
          }
        }
      }
    };

    carouselLayer.on(Node.EventType.TOUCH_START, onSwipeStart);
    carouselLayer.on(Node.EventType.TOUCH_MOVE, onSwipeMove);
    carouselLayer.on(Node.EventType.TOUCH_END, (e: EventTouch) => onSwipeEnd(e));
    carouselLayer.on(Node.EventType.TOUCH_CANCEL, (e: EventTouch) => onSwipeEnd(e));

    // Build mobile-sized World Island Cards
    this.worldCards = WORLDS.map((def, idx) => {
      const card = createUINode('WorldCard_' + def.id, cardW, cardH);
      const glowNode = createUINode('WorldCardGlow', cardW + 8, cardH + 8);
      const glowSprite = glowNode.addComponent(Sprite);
      glowSprite.sizeMode = Sprite.SizeMode.CUSTOM;
      glowSprite.spriteFrame = UiSpriteCache.border9;
      glowSprite.type = Sprite.Type.SLICED;
      glowSprite.color = new Color(248, 210, 112, 0);
      card.addChild(glowNode);

      const box = UiSpriteCache.attachRoundedBox(
        card,
        cardW,
        cardH,
        new Color(36, 25, 19, 255),
        hexToColor('#F2C564'),
        new Color(10, 7, 5, 175),
      );
      carouselLayer.addChild(card);

      // Clipped inner illustration container for crisp rounded art corners
      const artMaskNode = createUINode('WorldArtClip', cardW - 18, cardH - 18);
      const artMask = artMaskNode.addComponent(Mask);
      artMask.type = Mask.Type.GRAPHICS_RECT;
      card.addChild(artMaskNode);

      const sf = this.assets.art.get(def.artKey) ?? null;
      const img = createUINode('WorldArt', cardW - 14, cardH - 14);
      const sp = img.addComponent(Sprite);
      sp.sizeMode = Sprite.SizeMode.CUSTOM;
      if (sf) {
        sp.spriteFrame = sf;
      } else {
        const fallbackSf = this.assets.art.get('home-bg') ?? null;
        if (fallbackSf) sp.spriteFrame = fallbackSf;
        void this.assets.ensureArtLoaded?.(def.artKey).then((loaded) => {
          if (loaded && img.isValid) {
            sp.spriteFrame = loaded;
          }
        });
      }
      if (def.status === 'coming') {
        sp.color = new Color(162, 158, 174, 255);
      }
      artMaskNode.addChild(img);

      // Smooth bottom readability fade inside the card art (2 Sprite bands, 0 Graphics)
      for (const [by, bh, ba] of [
        [-226, 76, 155],
        [-162, 64, 72],
      ] as const) {
        const band = createUINode('ArtScrim', cardW - 18, bh);
        band.setPosition(0, by, 0);
        UiSpriteCache.attachSolid(band, new Color(14, 10, 8, ba));
        artMaskNode.addChild(band);
      }

      // Top world chapter ribbon
      const rib = createUINode('Ribbon', 300, 44);
      rib.setPosition(0, cardH * 0.5 - 40, 0);
      this.attachWarmPanelBox(
        rib,
        300,
        44,
        new Color(28, 20, 16, 238),
        hexToColor(def.status === 'open' ? '#F2C664' : '#9B8E82'),
      );
      const ribLbl = this.createLabel(rib, 'RibLbl', 0, 0, 280, 30, 18, true);
      ribLbl.string = def.subtitle;
      ribLbl.color = hexToColor(def.status === 'open' ? '#FFE9A8' : '#D2C6BA');
      card.addChild(rib);

      // Translucent lock seal badge on upcoming locked worlds
      if (def.status === 'coming') {
        const lockSeal = createUINode('WorldLockSeal', 64, 64);
        lockSeal.setPosition(cardW * 0.5 - 52, cardH * 0.5 - 52, 0);
        UiSpriteCache.attachCircle(lockSeal, new Color(18, 14, 16, 192), new Color(228, 194, 128, 198));
        const shackle = createUINode('Shackle', 18, 18);
        shackle.setPosition(0, 6, 0);
        UiSpriteCache.attachCircle(shackle, new Color(0, 0, 0, 0), new Color(246, 228, 186, 238));
        lockSeal.addChild(shackle);
        const body = createUINode('Body', 24, 18);
        body.setPosition(0, -5, 0);
        UiSpriteCache.attachRoundedBox(body, 24, 18, new Color(238, 208, 146, 238));
        lockSeal.addChild(body);
        card.addChild(lockSeal);
      }

      // Bottom card status pill showing THIS WORLD's independent star count
      const stNode = createUINode('StatusPill', 424, 78);
      stNode.setPosition(0, -cardH * 0.5 + 56, 0);
      this.attachWarmPanelBox(
        stNode,
        424,
        78,
        def.status === 'open' ? new Color(34, 24, 18, 238) : new Color(32, 26, 28, 234),
        hexToColor(def.status === 'open' ? '#F0C562' : '#8A7E78'),
      );
      const stName = this.createLabel(stNode, 'WName', 0, 15, 396, 34, 26, true);
      stName.string = def.name;
      stName.color = hexToColor(def.status === 'open' ? '#FFF4CC' : '#DDD4CE');

      const stSub = this.createLabel(stNode, 'WSub', 0, -18, 396, 26, 16, true);
      if (def.status === 'open') {
        const wStars = this.getWorldStars(progress, def.id);
        const wCleared = this.getWorldClearedStages(progress, def.id);
        stSub.string = `已开放 · 进度 ${wCleared}/${def.stages} 关 · ★ ${wStars} / ${def.maxStars}`;
        stSub.color = hexToColor('#FFD96A');
      } else {
        stSub.string = `未开放 · ${def.unlockHint}`;
        stSub.color = hexToColor('#C5B9B4');
      }
      card.addChild(stNode);

      // Side-card dim overlay
      const dimNode = createUINode('CardDimOverlay', cardW, cardH);
      const dimSprite = UiSpriteCache.attachRoundedBox(dimNode, cardW, cardH, new Color(12, 9, 8, 0)).bg;
      card.addChild(dimNode);

      // Bind unified touch swipe + tap directly on each card so dragging anywhere feels native
      card.on(Node.EventType.TOUCH_START, onSwipeStart);
      card.on(Node.EventType.TOUCH_MOVE, onSwipeMove);
      card.on(Node.EventType.TOUCH_END, (e: EventTouch) => onSwipeEnd(e, idx));
      card.on(Node.EventType.TOUCH_CANCEL, (e: EventTouch) => onSwipeEnd(e));

      return { node: card, def, box, glowSprite, dimSprite };
    });

    // Left & Right World Switch Arrows
    const buildWorldArrow = (name: string, x: number, glyph: string, delta: number) => {
      const node = createUINode(name, 52, 52);
      node.setPosition(x, carouselY, 0);
      const c = UiSpriteCache.attachCircle(node, new Color(40, 28, 22, 236), hexToColor('#F2C564'));
      const lbl = this.createLabel(node, 'ArrowGlyph', 0, 2, 46, 46, 30, true);
      lbl.string = glyph;
      this.bindBounceTap(node, () => {
        const next = Math.max(0, Math.min(WORLDS.length - 1, this.selectedWorldIndex + delta));
        if (next === this.selectedWorldIndex) return;
        this.selectedWorldIndex = next;
        this.playUiClick('tower');
        this.refreshWorldInfoPanel();
      });
      root.addChild(node);
      return { node, fill: c.fill, ring: c.ring, label: lbl };
    };
    this.worldPrevBtn = buildWorldArrow('WorldPrevArrow', -316, '‹', -1);
    this.worldNextBtn = buildWorldArrow('WorldNextArrow', 316, '›', 1);

    // 4. Clean Pagination Dots directly below carousel
    this.worldDotSprites = [];
    const dotNode = createUINode('WorldDots', 260, 26);
    dotNode.setPosition(0, -162 + this.bottomSafeOffset * 0.35, 0);
    const wDotGap = 28;
    const wDotStart = -((WORLDS.length - 1) * wDotGap) * 0.5;
    for (let i = 0; i < WORLDS.length; i++) {
      const d = createUINode('WDot_' + i, 10, 10);
      d.setPosition(wDotStart + i * wDotGap, 0, 0);
      const sp = d.addComponent(Sprite);
      sp.sizeMode = Sprite.SizeMode.CUSTOM;
      sp.spriteFrame = UiSpriteCache.panel9;
      sp.type = Sprite.Type.SLICED;
      dotNode.addChild(d);
      this.worldDotSprites.push(sp);
    }
    root.addChild(dotNode);

    // 5. Uniform Warm-Bronze Bottom World Info & Action Panel
    const infoW = 668;
    const infoH = 372;
    const infoPanel = createUINode('WorldInfoPanel', infoW, infoH);
    infoPanel.setPosition(0, -392 + this.bottomSafeOffset * 0.55, 0);
    this.attachWarmPanelBox(infoPanel, infoW, infoH, new Color(34, 24, 19, 246), hexToColor('#DFB05E'));
    root.addChild(infoPanel);

    this.worldTitleLabel = this.createLabel(infoPanel, 'WInfoTitle', 0, 142, 620, 36, 25, true);

    const tagBox = createUINode('WorldTagCapsules', 610, 34);
    tagBox.setPosition(0, 96, 0);
    infoPanel.addChild(tagBox);
    this.worldTagContainer = tagBox;

    const descLbl = this.createLabel(infoPanel, 'WInfoDesc', 0, 32, 600, 68, 17, false);
    descLbl.lineHeight = 25;
    descLbl.color = hexToColor('#EDE0C8');
    this.worldDescLabel = descLbl;

    const progLeft = this.createLabel(infoPanel, 'WProgLeft', -196, -24, 160, 24, 15, true);
    progLeft.horizontalAlign = Label.HorizontalAlign.LEFT;
    progLeft.string = '章节进度';
    progLeft.color = hexToColor('#DEC59C');
    this.worldProgressLeftLabel = progLeft;

    const progRight = this.createLabel(infoPanel, 'WProgRight', 132, -24, 290, 24, 15, true);
    progRight.horizontalAlign = Label.HorizontalAlign.RIGHT;
    progRight.color = hexToColor('#FFE078');
    this.worldProgressRightLabel = progRight;

    this.worldProgressBar = UiSpriteCache.attachProgressBar(
      infoPanel,
      'WProgressBar',
      0,
      -52,
      556,
      16,
      new Color(20, 14, 11, 232),
      hexToColor('#F4C456'),
      hexToColor('#C69646'),
    );

    const actionBtn = this.buildGlassButton(
      infoPanel,
      'WorldEnterBtn',
      0,
      -124,
      456,
      74,
      '进入哥布林之森',
      new Color(176, 58, 22, 255),
      hexToColor('#FFE282'),
      () => {
        const def = WORLDS[this.selectedWorldIndex];
        if (def.status === 'open') {
          this.playUiClick('upgrade');
          this.host.onOpenWorldMap(def.id);
        } else {
          this.playUiClick('tower');
          this.showToastBanner(root, `${def.name} 开发中，敬请期待`);
        }
      },
      23,
    );
    this.worldActionBtnNode = actionBtn.node;
    this.worldActionBtnLabel = actionBtn.label;
    this.worldActionBtnBox = actionBtn.box;

    this.refreshWorldInfoPanel();
    this.updateCarouselLayout(0);
  }

  private refreshWorldInfoPanel(): void {
    const def = WORLDS[this.selectedWorldIndex];
    const progress = this.host.getProgress();
    const wStars = this.getWorldStars(progress, def.id);
    const wCleared = this.getWorldClearedStages(progress, def.id);
    const isOpen = def.status === 'open';

    this.ambientLife?.setTheme(this.worldThemeAt(this.selectedWorldIndex));

    if (this.worldTitleLabel) {
      this.worldTitleLabel.string = `${def.name}  ·  首领：${def.bossPreview}`;
      this.worldTitleLabel.color = hexToColor(isOpen ? '#FFF0BC' : '#D5C7BA');
    }

    // Rebuild 3 clean dark-fill gold-rimmed tag capsules
    if (this.worldTagContainer && this.worldTagContainer.isValid) {
      this.worldTagContainer.destroyAllChildren();
      const count = def.tags.length;
      const capW = 148;
      const gap = 16;
      const totalW = count * capW + (count - 1) * gap;
      const startX = -totalW * 0.5 + capW * 0.5;
      def.tags.forEach((tag, idx) => {
        const cap = createUINode('WTag_' + idx, capW, 30);
        cap.setPosition(startX + idx * (capW + gap), 0, 0);
        UiSpriteCache.attachRoundedBox(
          cap,
          capW,
          30,
          new Color(26, 18, 14, 232),
          hexToColor(isOpen ? '#DFB25E' : '#7B6F68'),
        );
        const tl = this.createLabel(cap, 'TT', 0, 0, capW - 10, 22, 14, true);
        tl.string = tag;
        tl.color = hexToColor(isOpen ? '#FFE7A4' : '#BFAEA4');
        this.worldTagContainer!.addChild(cap);
      });
    }

    if (this.worldDescLabel) {
      this.worldDescLabel.string = def.description;
      this.worldDescLabel.color = hexToColor(isOpen ? '#F0E2C8' : '#C2B6AE');
    }

    if (this.worldProgressLeftLabel) {
      this.worldProgressLeftLabel.string = '章节进度';
      this.worldProgressLeftLabel.color = hexToColor(isOpen ? '#DEC59C' : '#9B8F88');
    }
    if (this.worldProgressRightLabel) {
      this.worldProgressRightLabel.string = isOpen
        ? `${wCleared} / ${def.stages} 关  ·  ★ ${wStars} / ${def.maxStars}`
        : `0 / ${def.stages} 关  ·  暂未开放`;
      this.worldProgressRightLabel.color = hexToColor(isOpen ? '#FFE078' : '#9C908A');
    }

    if (this.worldProgressBar) {
      const ratio = isOpen ? Math.min(1, wCleared / Math.max(1, def.stages)) : 0;
      this.worldProgressBar.setRatio(ratio, hexToColor('#F4C456'));
      if (this.worldProgressBar.border) {
        this.worldProgressBar.border.color = hexToColor(isOpen ? '#C69646' : '#6A5F58');
      }
    }

    if (this.worldActionBtnLabel && this.worldActionBtnBox) {
      if (isOpen) {
        this.worldActionBtnLabel.string = `进入 ${def.name}`;
        this.worldActionBtnLabel.color = hexToColor('#FFF9E2');
        UiSpriteCache.updateRoundedBox(
          this.worldActionBtnBox,
          new Color(184, 62, 22, 255),
          hexToColor('#FFE382'),
        );
      } else {
        this.worldActionBtnLabel.string = def.unlockHint;
        this.worldActionBtnLabel.color = hexToColor('#A89C95');
        UiSpriteCache.updateRoundedBox(
          this.worldActionBtnBox,
          new Color(52, 46, 44, 226),
          hexToColor('#7A6F69'),
        );
      }
    }
    this.redrawWorldBackdropByIndex(this.carouselVisualIndex);
    this.redrawWorldDots();
    const paintWorldArrow = (
      btn: { node: Node; fill: Sprite; ring?: Sprite; label: Label } | null,
      enabled: boolean,
    ) => {
      if (!btn || !btn.fill.isValid) return;
      btn.fill.color = new Color(40, 28, 22, enabled ? 236 : 135);
      if (btn.ring) {
        btn.ring.color = enabled ? hexToColor('#F2C564') : new Color(138, 120, 96, 115);
      }
      btn.label.color = enabled ? hexToColor('#FFF2BE') : new Color(175, 160, 140, 110);
    };
    paintWorldArrow(this.worldPrevBtn, this.selectedWorldIndex > 0);
    paintWorldArrow(this.worldNextBtn, this.selectedWorldIndex < WORLDS.length - 1);
  }

  private lerpColor(a: Color, b: Color, t: number): Color {
    const k = Math.max(0, Math.min(1, t));
    return new Color(
      Math.round(a.r + (b.r - a.r) * k),
      Math.round(a.g + (b.g - a.g) * k),
      Math.round(a.b + (b.b - a.b) * k),
      Math.round(a.a + (b.a - a.a) * k),
    );
  }

  private redrawWorldBackdropByIndex(visualIdx: number): void {
    const clamped = Math.max(0, Math.min(WORLDS.length - 1, visualIdx));
    const i0 = Math.floor(clamped);
    const i1 = Math.min(WORLDS.length - 1, i0 + 1);
    const frac = clamped - i0;

    const bgCol = this.lerpColor(
      hexToColor(WORLDS[i0].bgTintHex),
      hexToColor(WORLDS[i1].bgTintHex),
      frac,
    );
    const accentCol = this.lerpColor(
      hexToColor(WORLDS[i0].accentHex),
      hexToColor(WORLDS[i1].accentHex),
      frac,
    );

    if (this.worldBgSprite && this.worldBgSprite.isValid) {
      this.worldBgSprite.color = bgCol;
    }
    if (this.worldAuraOuterSprite && this.worldAuraOuterSprite.isValid) {
      this.worldAuraOuterSprite.color = new Color(accentCol.r, accentCol.g, accentCol.b, 58);
    }
    if (this.worldAuraGlowSprite && this.worldAuraGlowSprite.isValid) {
      this.worldAuraGlowSprite.color = new Color(accentCol.r, accentCol.g, accentCol.b, 92);
    }
  }

  private redrawWorldDots(): void {
    for (let i = 0; i < this.worldDotSprites.length; i++) {
      const sp = this.worldDotSprites[i];
      if (!sp || !sp.isValid) continue;
      const active = i === this.selectedWorldIndex;
      sp.color = active ? hexToColor('#F6CE64') : new Color(165, 150, 134, 135);
      const ut = sp.node.getComponent(UITransform);
      if (ut) ut.setContentSize(active ? 26 : 10, 10);
    }
  }

  private showWorldPreviewOverlay(parent: Node, def: WorldDef): void {
    const dim = createUINode('PreviewDim', 720, 1280);
    UiSpriteCache.attachSolid(dim, new Color(6, 8, 16, 200));
    dim.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      dim.destroy();
    });
    parent.addChild(dim);

    const card = createUINode('PreviewPanel', 600, 720);
    this.attachStyledBox(card, 600, 720, new Color(22, 24, 36, 252), hexToColor(def.accentHex));
    card.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
    });
    dim.addChild(card);

    const title = this.createLabel(card, 'PTitle', 0, 310, 540, 44, 28, true);
    title.string = `${def.subtitle} · ${def.name}`;
    title.color = hexToColor(def.accentHex);

    const img = createUINode('PArt', 260, 336);
    img.setPosition(0, 100, 0);
    const sp = img.addComponent(Sprite);
    sp.sizeMode = Sprite.SizeMode.CUSTOM;
    const sf = this.assets.art.get(def.artKey);
    if (sf) {
      sp.spriteFrame = sf;
    } else {
      void this.assets.ensureArtLoaded?.(def.artKey).then((loaded) => {
        if (loaded && img.isValid) sp.spriteFrame = loaded;
      });
    }
    card.addChild(img);

    const body = this.createLabel(card, 'PBody', 0, -148, 520, 150, 17, false);
    body.string =
      `规划关卡：${def.stages} 关（共 ${def.maxStars} 星）\n` +
      `核心机制：${def.tags.join('  ·  ')}\n` +
      `终极首领：${def.bossPreview}\n\n` +
      `${def.description}`;
    body.color = hexToColor('#E4EEFF');

    this.buildGlassButton(
      card,
      'ClosePreviewBtn',
      0,
      -286,
      260,
      62,
      '知道了',
      new Color(52, 68, 102, 255),
      hexToColor(def.accentHex),
      () => {
        this.playUiClick('tower');
        dim.destroy();
      },
      20,
    );
  }

  private static readonly HERO_WEAPON_NAMES: Record<HeroId, string> = {
    deepseek: '鲸跃神弩',
    claude: '炽纹法典炮',
    chatgpt: '龙鳞盾枪',
    gemini: '双星轨环',
    doubao: '极寒霜铃',
  };

  private static readonly HERO_ROLE_TAGS: Record<HeroId, string> = {
    deepseek: '游侠·暴击',
    claude: '炮手·群伤',
    chatgpt: '重盾·破甲',
    gemini: '法师·穿透',
    doubao: '控场·冰冻',
  };

  private static readonly HERO_SKILL_CHIPS: Record<HeroId, string> = {
    deepseek: '易伤 +35%',
    claude: '5s 灼烧火域',
    chatgpt: '5s 阻挡削甲',
    gemini: '4.5s 贯通扫射',
    doubao: '3s 群体冰冻',
  };

  private static readonly HERO_WEAPON_DESCS: Record<HeroId, string> = {
    deepseek: '高频电弧连弩，普攻附加高额暴击，配合「鲸跃追猎」可标记高威胁目标并吸引全军集火。',
    claude: '重装火纹手炮，弹道附带范围爆燃效果，释放「炽纹火域」后持续灼烧整段路径敌军。',
    chatgpt: '龙鳞战盾与破甲战枪，高双抗正面拦截多名敌军，「龙鳞盾墙」可强力阻挡并削弱敌人护甲。',
    gemini: '双星轨浮游环，超远射程法术贯通输出，「双星火力廊」可在直线上造成持续贯穿激光杀伤。',
    doubao: '霜晶共鸣铃铎，普攻附带减速寒气，「极寒铃域」可瞬间大范围冰冻敌群并打出法术爆发。',
  };

  private buildHallCloseBtn(parent: Node, x: number, y: number, onClose: () => void): Node {
    // 64x64 generous hit box; visual circle scales independently so hit-box never shrinks on press
    const btn = createUINode('HallCloseBtn', 64, 64);
    btn.setPosition(x, y, 0);
    const vis = createUINode('CloseVisual', 44, 44);
    UiSpriteCache.attachCircle(vis, new Color(56, 36, 24, 246), hexToColor('#F4C869'));
    const xLbl = this.createLabel(vis, 'XGlyph', 0, 1, 36, 36, 24, true);
    xLbl.string = '✕';
    xLbl.color = hexToColor('#FFF1BE');
    btn.addChild(vis);
    parent.addChild(btn);

    btn.on(Node.EventType.TOUCH_START, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      vis.setScale(0.9, 0.9, 1);
    });
    btn.on(Node.EventType.TOUCH_MOVE, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
    });
    btn.on(Node.EventType.TOUCH_CANCEL, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      vis.setScale(1, 1, 1);
    });
    btn.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      vis.setScale(1, 1, 1);
      onClose();
    });
    return btn;
  }

  private drawHallInfoCornerBadge(parent: Node, x: number, y: number): void {
    const b = createUINode('InfoBadge', 18, 18);
    b.setPosition(x, y, 0);
    UiSpriteCache.attachCircle(b, hexToColor('#C98924'), hexToColor('#FFE9A4'));
    const l = this.createLabel(b, 'ITxt', 0, 0, 14, 16, 11, true);
    l.string = 'i';
    l.color = hexToColor('#FFF9E2');
    parent.addChild(b);
  }

  private showHallTooltip(
    parent: Node,
    title: string,
    subtitle: string,
    lines: string[],
    iconSf: SpriteFrame | null | undefined,
  ): void {
    const old = parent.getChildByName('HallTooltipDim');
    if (old) old.destroy();

    const dim = createUINode('HallTooltipDim', 2400, 2400);
    UiSpriteCache.attachSolid(dim, new Color(10, 8, 6, 145));
    dim.on(Node.EventType.TOUCH_START, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
    });
    dim.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      dim.destroy();
    });
    parent.addChild(dim);

    const cardW = 540;
    const cardH = 310;
    const card = createUINode('HallTooltipCard', cardW, cardH);
    this.attachWarmPanelBox(card, cardW, cardH, new Color(40, 29, 23, 252), hexToColor('#F0C464'));
    card.addComponent(BlockInputEvents);
    card.on(Node.EventType.TOUCH_START, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
    });
    card.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
    });
    dim.addChild(card);

    // Top icon frame
    const slot = createUINode('TipIconSlot', 78, 78);
    slot.setPosition(-208, 86, 0);
    this.attachWarmPanelBox(slot, 78, 78, new Color(28, 20, 16, 245), hexToColor('#E4B75E'));
    if (iconSf) {
      const spNode = createUINode('TipIcon', 56, 56);
      const sp = spNode.addComponent(Sprite);
      sp.sizeMode = Sprite.SizeMode.CUSTOM;
      sp.spriteFrame = iconSf;
      slot.addChild(spNode);
    }
    card.addChild(slot);

    const tLbl = this.createLabel(card, 'TipTitle', 44, 102, 380, 34, 24, true);
    tLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
    tLbl.string = title;
    tLbl.color = hexToColor('#FFF1BE');

    const sLbl = this.createLabel(card, 'TipSub', 44, 68, 380, 26, 15, true);
    sLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
    sLbl.string = subtitle;
    sLbl.color = hexToColor('#F4C86A');

    const body = this.createLabel(card, 'TipBody', 0, -24, cardW - 56, 132, 16, false);
    body.lineHeight = 24;
    body.horizontalAlign = Label.HorizontalAlign.LEFT;
    body.string = lines.join('\n');
    body.color = hexToColor('#EDE0C8');

    this.buildGlassButton(
      card,
      'CloseTipBtn',
      0,
      -114,
      180,
      44,
      '知道了',
      new Color(142, 68, 24, 255),
      hexToColor('#FFE082'),
      () => {
        this.playUiClick('tower');
        dim.destroy();
      },
      17,
    );
  }

  public showHeroHall(returnToWorldMap?: boolean): void {
    if (returnToWorldMap !== undefined) {
      this.heroHallReturnToMap = returnToWorldMap;
    }
    this.host.onBeginScreen();
    this.resetViewState();
    this.activeView = 'heroes';

    const curHero = this.host.getSelectedHero();
    const previewId = this.heroHallPreview || curHero;
    const cfg = ConfigStore.getHero(previewId);
    const cs = cfg.commanderStats;
    const gs = cfg.garrisonStats;
    const gr = cfg.growthPerLevel;
    const themeCol = hexToColor(cfg.colorHex);
    const radialSf = this.getSoftRadialSpriteFrame();

    const root = createUINode('HeroHallRoot', 2400, 2400);
    root.on(Node.EventType.TOUCH_START, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
    });
    root.on(Node.EventType.TOUCH_MOVE, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
    });
    root.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
    });
    this.container.addChild(root);

    const closeHeroHall = () => {
      this.playUiClick('tower');
      if (this.heroHallReturnToMap) {
        this.host.onOpenWorldMap('goblin-forest');
      } else {
        this.showHome();
      }
    };

    // 1. Unified Warm Deep-Brown Fantasy Backdrop (tap outside modal closes & returns to Home/Map)
    const bgFrame = this.assets.art.get('world') ?? this.assets.art.get('home-bg');
    if (bgFrame) {
      const bgImg = createUINode('HallWorldBg', 720, 1280);
      const bsp = bgImg.addComponent(Sprite);
      bsp.sizeMode = Sprite.SizeMode.CUSTOM;
      bsp.spriteFrame = bgFrame;
      bsp.color = new Color(135, 118, 102, 255);
      root.addChild(bgImg);
    }
    const dimNode = createUINode('HallDim', 2400, 2400);
    UiSpriteCache.attachSolid(dimNode, new Color(18, 13, 10, 178));
    let dimPressed = false;
    dimNode.on(Node.EventType.TOUCH_START, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      dimPressed = true;
    });
    dimNode.on(Node.EventType.TOUCH_CANCEL, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      dimPressed = false;
    });
    dimNode.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      if (dimPressed) {
        dimPressed = false;
        closeHeroHall();
      }
    });
    root.addChild(dimNode);

    // Main antique-gold framed warm-brown fantasy container panel (with BlockInputEvents!)
    const panelW = 668;
    const panelH = 1164;
    const panel = createUINode('HeroHallPanel', panelW, panelH);
    panel.setPosition(0, -10 - this.topSafeOffset * 0.2, 0);
    panel.addComponent(BlockInputEvents);
    this.attachWarmPanelBox(panel, panelW, panelH, new Color(36, 26, 21, 248), hexToColor('#DFAF5E'));
    panel.on(Node.EventType.TOUCH_START, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
    });
    panel.on(Node.EventType.TOUCH_MOVE, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
    });
    panel.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
    });
    panel.on(Node.EventType.TOUCH_CANCEL, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
    });
    root.addChild(panel);

    // Header title (top-right Golden × button will be mounted last on top of all panel children!)
    const hdr = this.createLabel(panel, 'HallHdr', 0, panelH * 0.5 - 40, 380, 42, 28, true);
    hdr.string = 'AI 英雄殿堂';
    hdr.color = hexToColor('#FFF0BD');
    hdr.enableOutline = true;
    hdr.outlineColor = hexToColor('#34190A');
    hdr.outlineWidth = 3;

    // 2. Hero Spotlight Warm Sub-Card
    const spotW = 636;
    const spotH = 398;
    const spot = createUINode('HeroSpotlight', spotW, spotH);
    spot.setPosition(0, 304, 0);
    this.attachWarmPanelBox(spot, spotW, spotH, new Color(45, 33, 26, 244), hexToColor('#9B7442'));
    panel.addChild(spot);

    // Left Portrait Stage: hero theme color used ONLY as soft radial backlight behind character
    if (radialSf) {
      const backGlow = createUINode('HallHeroThemeGlow', 238, 274);
      backGlow.setPosition(-208, 12, 0);
      const bgSp = backGlow.addComponent(Sprite);
      bgSp.sizeMode = Sprite.SizeMode.CUSTOM;
      bgSp.spriteFrame = radialSf;
      bgSp.color = new Color(themeCol.r, themeCol.g, themeCol.b, 84);
      spot.addChild(backGlow);

      const shadowNode = createUINode('HallHeroShadow', 170, 40);
      shadowNode.setPosition(-208, -142, 0);
      const shSp = shadowNode.addComponent(Sprite);
      shSp.sizeMode = Sprite.SizeMode.CUSTOM;
      shSp.spriteFrame = radialSf;
      shSp.color = new Color(12, 9, 7, 152);
      spot.addChild(shadowNode);
    }

    const heroSf = this.assets.heroSprites.get(cfg.sprites.idle);
    if (heroSf) {
      const spNode = createUINode('HallHeroImg', 204, 245);
      spNode.getComponent(UITransform)!.setAnchorPoint(0.5, HERO_FOOT_ANCHOR_Y);
      spNode.setPosition(-208, -140, 0);
      const sp = spNode.addComponent(Sprite);
      sp.sizeMode = Sprite.SizeMode.CUSTOM;
      sp.spriteFrame = heroSf;
      spot.addChild(spNode);
      this.heroHallSpriteNode = spNode;
    }

    // Role tag pill right under hero shadow on left side
    const rolePill = createUINode('HeroRolePill', 136, 28);
    rolePill.setPosition(-208, -172, 0);
    this.attachWarmPanelBox(rolePill, 136, 28, new Color(32, 23, 18, 238), hexToColor('#D6A654'));
    const rpLbl = this.createLabel(rolePill, 'RPT', 0, 0, 128, 22, 13, true);
    rpLbl.string = HomeLobbyController.HERO_ROLE_TAGS[previewId] ?? '大统领';
    rpLbl.color = hexToColor('#FFE7A2');
    spot.addChild(rolePill);

    // Top-Right Header: Hero Name + AI subtitle + Framed Weapon Slot with Weapon Name
    const hTitle = this.createLabel(spot, 'HName', 32, 158, 270, 34, 26, true);
    hTitle.horizontalAlign = Label.HorizontalAlign.LEFT;
    hTitle.string = cfg.title;
    hTitle.color = hexToColor('#FFF1C2');

    const hMeta = this.createLabel(spot, 'HMeta', 32, 124, 270, 24, 14, true);
    hMeta.horizontalAlign = Label.HorizontalAlign.LEFT;
    hMeta.string = `${cfg.aiName} · ${cfg.damageType === 'magic' ? '法术输出' : '物理输出'} · 攻速 ${cs.attackInterval}s`;
    hMeta.color = hexToColor('#DEC293');

    // Framed Weapon Slot + Name (clickable Tooltip popover)
    const weaponTitle = HomeLobbyController.HERO_WEAPON_NAMES[previewId] ?? '专属武器';
    const wSlot = createUINode('HallWeaponSlot', 86, 86);
    wSlot.setPosition(252, 142, 0);
    this.attachWarmPanelBox(wSlot, 86, 86, new Color(30, 21, 16, 242), hexToColor('#DFB05E'));
    const wn = createUINode('HallWeaponImg', 52, 52);
    wn.setPosition(0, 8, 0);
    const wsp = wn.addComponent(Sprite);
    wsp.sizeMode = Sprite.SizeMode.CUSTOM;
    const wSf = this.assets.weaponSprites.get(cfg.weaponPath);
    if (wSf) {
      wsp.spriteFrame = wSf;
    } else {
      void this.assets.ensureWeaponLoaded?.(cfg.weaponPath).then((loaded) => {
        if (loaded && wn.isValid) wsp.spriteFrame = loaded;
      });
    }
    wSlot.addChild(wn);
    const wName = this.createLabel(wSlot, 'WeaponName', 0, -29, 80, 20, 11, true);
    wName.string = weaponTitle;
    wName.color = hexToColor('#FFE5A0');
    this.drawHallInfoCornerBadge(wSlot, 32, 32);
    this.bindBounceTap(wSlot, () => {
      this.playUiClick('tower');
      const dmgLbl = cfg.damageType === 'magic' ? '法术伤害' : '物理伤害';
      this.showHallTooltip(
        root,
        weaponTitle,
        `${cfg.title} · 专属武器 (${dmgLbl})`,
        [
          `基础攻击：${cs.attack}（+${gr.attack}/级） · 攻速 ${cs.attackInterval}s`,
          `暴击属性：${Math.round(cs.critRate * 100)}% 暴击率 · ${Math.round(cs.critDamage * 100)}% 暴击伤害`,
          HomeLobbyController.HERO_WEAPON_DESCS[previewId] ?? cfg.commanderSkillDesc,
        ],
        wSf,
      );
    });
    spot.addChild(wSlot);

    // Split Skill Sub-Card 1: 【统领主动技】
    const sk1W = 402;
    const sk1H = 114;
    const sk1 = createUINode('CommanderSkillCard', sk1W, sk1H);
    sk1.setPosition(98, 28, 0);
    this.attachWarmPanelBox(sk1, sk1W, sk1H, new Color(32, 23, 18, 242), hexToColor('#8E6A3E'));
    spot.addChild(sk1);

    const sk1Hdr = this.createLabel(sk1, 'Sk1Hdr', -96, 36, 188, 24, 15, true);
    sk1Hdr.horizontalAlign = Label.HorizontalAlign.LEFT;
    sk1Hdr.string = `【统领主动技】${cfg.commanderSkillName}`;
    sk1Hdr.color = hexToColor('#FFD972');

    // Highlighted key-value chips flush right inside CommanderSkillCard
    const chips: Array<[string, string, number]> = [
      [`${cs.skillMpCost}蓝`, '#7AD4FF', 44],
      [`${cs.skillCooldown}s冷却`, '#FFE07A', 54],
      [HomeLobbyController.HERO_SKILL_CHIPS[previewId] ?? '强化', '#FF9F6E', 78],
    ];
    let chipRightX = sk1W * 0.5 - 10;
    for (let idx = chips.length - 1; idx >= 0; idx--) {
      const [txt, colHex, cw] = chips[idx];
      const cx = chipRightX - cw * 0.5;
      chipRightX -= cw + 5;
      const chip = createUINode('SkChip_' + idx, cw, 22);
      chip.setPosition(cx, 36, 0);
      UiSpriteCache.attachRoundedBox(chip, cw, 22, new Color(22, 15, 11, 230), hexToColor(colHex));
      const cl = this.createLabel(chip, 'CT', 0, 0, cw - 4, 18, 11, true);
      cl.string = txt;
      cl.color = hexToColor(colHex);
      sk1.addChild(chip);
    }

    const sk1Body = this.createLabel(sk1, 'Sk1Body', 0, -14, sk1W - 24, 62, 13, false);
    sk1Body.lineHeight = 19;
    sk1Body.horizontalAlign = Label.HorizontalAlign.LEFT;
    sk1Body.string = cfg.commanderSkillDesc.replace(/^消耗\d+蓝[：:]\s*/, '');
    sk1Body.color = hexToColor('#E8D6B8');

    // Split Skill Sub-Card 2: 【兵营驻守】 + Exclusive Themed Barracks Preview Thumbnail
    const sk2W = 402;
    const sk2H = 122;
    const sk2 = createUINode('GarrisonSkillCard', sk2W, sk2H);
    sk2.setPosition(98, -102, 0);
    this.attachWarmPanelBox(sk2, sk2W, sk2H, new Color(32, 23, 18, 242), hexToColor('#8E6A3E'));
    spot.addChild(sk2);

    const sk2Hdr = this.createLabel(sk2, 'Sk2Hdr', -46, 38, 294, 24, 14, true);
    sk2Hdr.horizontalAlign = Label.HorizontalAlign.LEFT;
    sk2Hdr.string = `【兵营驻守】射程 ${gs.range} · 攻 ${gs.attack} · 暴击 ${Math.round(gs.critRate * 100)}%`;
    sk2Hdr.color = hexToColor('#8BEAB0');

    const sk2Body = this.createLabel(sk2, 'Sk2Body', -46, -12, 294, 68, 13, false);
    sk2Body.lineHeight = 19;
    sk2Body.horizontalAlign = Label.HorizontalAlign.LEFT;
    sk2Body.string = cfg.garrisonDesc;
    sk2Body.color = hexToColor('#E8D6B8');

    // Exclusive Hero-Bound Themed Barracks Preview Thumbnail
    const bPreview = createUINode('ExclusiveBarracksPreview', 82, 96);
    bPreview.setPosition(149, 0, 0);
    this.attachWarmPanelBox(bPreview, 82, 96, new Color(44, 32, 24, 245), hexToColor('#E4B75E'));
    const barrackSf =
      this.assets.facilitySprites.get('barracks-' + previewId) ??
      this.assets.facilitySprites.get('barracks');
    if (barrackSf) {
      const bImg = createUINode('BarracksThumb', 62, 62);
      bImg.setPosition(0, 9, 0);
      const bsp = bImg.addComponent(Sprite);
      bsp.sizeMode = Sprite.SizeMode.CUSTOM;
      bsp.spriteFrame = barrackSf;
      bPreview.addChild(bImg);
    }
    const bCap = this.createLabel(bPreview, 'BCap', 0, -34, 78, 18, 11, true);
    bCap.string = '专属兵营';
    bCap.color = hexToColor('#FFE49A');
    this.drawHallInfoCornerBadge(bPreview, 30, 36);
    this.bindBounceTap(bPreview, () => {
      this.playUiClick('tower');
      const garrisonRespawn = ConfigStore.balance.heroProgression?.garrisonRespawnSeconds ?? 8;
      this.showHallTooltip(
        root,
        `${cfg.title} · 专属兵营`,
        `局内建造兵营指派 ${cfg.title} 驻守时自动切换`,
        [
          `驻守属性：血量 ${gs.maxHp} · 攻击 ${gs.attack} · 攻速 ${gs.attackInterval}s · 射程 ${gs.range}`,
          `暴击率 ${Math.round(gs.critRate * 100)}% · 护甲 ${Math.round(gs.armor * 100)}% · 魔抗 ${Math.round(gs.magicResist * 100)}% · 复活 ${garrisonRespawn}s`,
          `兵营机制：${cfg.garrisonDesc}`,
        ],
        barrackSf,
      );
    });
    sk2.addChild(bPreview);

    // 3. Clean Uniform Warm Attribute Bars Panel (0 Graphics, 9-slice Sprite progress bars)
    const maxLv = ConfigStore.balance.heroProgression?.maxLevel ?? 10;
    const growSteps = Math.max(1, maxLv - 1);
    const statW = 636;
    const statH = 304;
    const statPanel = createUINode('StatBarsPanel', statW, statH);
    statPanel.setPosition(0, -64, 0);
    this.attachWarmPanelBox(statPanel, statW, statH, new Color(45, 33, 26, 244), hexToColor('#9B7442'));
    panel.addChild(statPanel);

    const sHdr = this.createLabel(statPanel, 'SHdr', 0, 126, 590, 28, 18, true);
    sHdr.string = `大统领属性与成长（初始 → Lv.${maxLv}满级）`;
    sHdr.color = hexToColor('#FFE8A6');

    const hpMax = Math.round(cs.maxHp + gr.maxHp * growSteps);
    const mpMax = Math.round(cs.maxMp + gr.maxMp * growSteps);
    const atkMax = Math.round(cs.attack + gr.attack * growSteps);
    const rngMax = Math.round(cs.range + gr.range * growSteps);
    const arm0 = Math.round(cs.armor * 100);
    const armMax = Math.min(75, Math.round((cs.armor + gr.armor * growSteps) * 100));
    const mr0 = Math.round(cs.magicResist * 100);
    const mrMax = Math.min(75, Math.round((cs.magicResist + gr.magicResist * growSteps) * 100));
    const crit0 = Math.round(cs.critRate * 100);
    const critMax = Math.min(80, Math.round((cs.critRate + gr.critRate * growSteps) * 100));

    const statRows: Array<{
      name: string;
      valText: string;
      ratio: number;
      capRatio: number;
      color: string;
    }> = [
      { name: '生命值', valText: `${cs.maxHp} / ${hpMax} (+${gr.maxHp})`, ratio: cs.maxHp / 2000, capRatio: hpMax / 2000, color: '#63DF8F' },
      { name: '蓝量值', valText: `${cs.maxMp} / ${mpMax} (+${gr.maxMp})`, ratio: cs.maxMp / 300, capRatio: mpMax / 300, color: '#5DB8FF' },
      { name: '攻击力', valText: `${cs.attack} / ${atkMax} (+${gr.attack})`, ratio: cs.attack / 220, capRatio: atkMax / 220, color: '#FF9852' },
      { name: '攻击范围', valText: `${cs.range} / ${rngMax} (+${gr.range})`, ratio: cs.range / 420, capRatio: rngMax / 420, color: '#8AE2FF' },
      { name: '暴击率', valText: `${crit0}% / ${critMax}% (伤${Math.round(cs.critDamage * 100)}%)`, ratio: cs.critRate / 0.6, capRatio: critMax / 60, color: '#FFD454' },
      { name: '物理护甲', valText: `${arm0}% / ${armMax}% (+${Math.round(gr.armor * 100)}%)`, ratio: cs.armor / 0.65, capRatio: armMax / 65, color: '#C6D2DC' },
      { name: '魔法抗性', valText: `${mr0}% / ${mrMax}% (+${Math.round(gr.magicResist * 100)}%)`, ratio: cs.magicResist / 0.65, capRatio: mrMax / 65, color: '#C996FF' },
    ];

    statRows.forEach((row, i) => {
      const ry = 90 - i * 35;
      const nLbl = this.createLabel(statPanel, 'SN_' + i, -238, ry, 114, 26, 15, true);
      nLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
      nLbl.string = row.name;
      nLbl.color = hexToColor('#F0DFC2');

      const vLbl = this.createLabel(statPanel, 'SV_' + i, 178, ry, 236, 26, 13, false);
      vLbl.horizontalAlign = Label.HorizontalAlign.RIGHT;
      vLbl.string = row.valText;
      vLbl.color = hexToColor('#FFE9B4');

      const barW = 216;
      const clampedInit = Math.max(0.08, Math.min(1, row.ratio));
      const clampedCap = Math.max(clampedInit, Math.min(1, row.capRatio));
      const rc = hexToColor(row.color);

      const barNode = createUINode('SBar_' + i, barW, 14);
      barNode.setPosition(-60, ry, 0);
      UiSpriteCache.attachRoundedBox(barNode, barW, 14, new Color(22, 16, 12, 232), new Color(138, 105, 65, 110));
      statPanel.addChild(barNode);

      const addBarFill = (name: string, fillRatio: number, col: Color) => {
        const fw = Math.max(6, (barW - 4) * fillRatio);
        const fn = createUINode(name, fw, 10);
        fn.setPosition(-barW * 0.5 + 2 + fw * 0.5, 0, 0);
        const sp = fn.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.spriteFrame = UiSpriteCache.panel9;
        sp.type = Sprite.Type.SLICED;
        sp.color = col;
        barNode.addChild(fn);
      };
      addBarFill('CapFill', clampedCap, new Color(rc.r, rc.g, rc.b, 68));
      addBarFill('InitFill', clampedInit, rc);
    });

    // 4. Bottom 5-Hero Picker Strip (pre-baked circular Hero Avatars, zero Mask / zero Graphics!)
    const stripY = -302;
    const ids = ConfigStore.heroIds;
    const gap = 128;
    const startX = -gap * 2;
    ids.forEach((hid, i) => {
      const hc = ConfigStore.getHero(hid);
      const active = hid === previewId;
      const isCmd = hid === curHero;
      const slot = createUINode('HeroSlot_' + hid, 118, 134);
      slot.setPosition(startX + i * gap, stripY, 0);
      this.attachWarmPanelBox(
        slot,
        118,
        134,
        active ? new Color(66, 48, 28, 250) : new Color(40, 29, 23, 238),
        hexToColor(active ? '#FFE07A' : '#7A5B3A'),
      );
      panel.addChild(slot);

      const avWrap = createUINode('AvWrap', 60, 60);
      avWrap.setPosition(0, 20, 0);
      UiSpriteCache.attachCircle(avWrap, new Color(22, 16, 12, 245));

      const idleSf = this.assets.heroSprites.get(hc.sprites.idle);
      const bustSf = UiSpriteCache.getCircularHeroAvatar(hid, idleSf);
      if (bustSf) {
        const av = createUINode('AvBust', 58, 58);
        const sp = av.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.spriteFrame = bustSf;
        avWrap.addChild(av);
      }

      const rimNode = createUINode('AvRim', 62, 62);
      const rg = rimNode.addComponent(Sprite);
      rg.sizeMode = Sprite.SizeMode.CUSTOM;
      rg.spriteFrame = UiSpriteCache.ring;
      rg.color = hexToColor(active ? '#FFE07A' : hc.colorHex);
      avWrap.addChild(rimNode);
      slot.addChild(avWrap);

      if (isCmd) {
        const cmdTag = createUINode('DeployedTag', 52, 18);
        cmdTag.setPosition(0, 56, 0);
        UiSpriteCache.attachRoundedBox(cmdTag, 52, 18, hexToColor('#2B8B57'), hexToColor('#A8F5C4'));
        const ctl = this.createLabel(cmdTag, 'CT', 0, 0, 48, 16, 10, true);
        ctl.string = '出战中';
        ctl.color = Color.WHITE;
        slot.addChild(cmdTag);
      }

      const nl = this.createLabel(slot, 'NL', 0, -24, 110, 22, 14, true);
      nl.string = hc.title;
      nl.color = hexToColor(active ? '#FFF2BE' : '#DEC8A6');

      const roleShort = (HomeLobbyController.HERO_ROLE_TAGS[hid] ?? '统领').split('·')[0];
      const rl = this.createLabel(slot, 'RL', 0, -47, 90, 20, 11, false);
      rl.string = roleShort;
      rl.color = hexToColor(active ? '#FFD878' : '#A99276');

      this.bindBounceTap(slot, () => {
        this.playUiClick('tower');
        this.heroHallPreview = hid;
        this.showHeroHall();
      });
    });

    // 5. Bottom Set Commander CTA (bright highlight when selecting a non-deployed hero)
    const isAlready = previewId === curHero;
    this.buildGlassButton(
      panel,
      'SetCommanderBtn',
      0,
      -462,
      430,
      74,
      isAlready ? `✓ 当前出战大统领：${cfg.title}` : `设为出战大统领 · ${cfg.title}`,
      isAlready
        ? new Color(40, 88, 62, 240)
        : new Color(184, 62, 22, 255),
      hexToColor(isAlready ? '#8EE6B4' : '#FFE382'),
      () => {
        if (!isAlready) {
          this.host.setSelectedHero(previewId);
          this.playUiClick('upgrade');
          this.showHeroHall();
        }
      },
      22,
    );

    // Mount top-right Golden × Close button last so it always stays topmost in sibling order
    this.buildHallCloseBtn(panel, panelW * 0.5 - 38, panelH * 0.5 - 40, closeHeroHall);
  }

  public tick(dt: number): void {
    if (this.activeView === 'none') return;
    const stepDt = Math.min(0.05, Math.max(0, dt));
    this.elapsed += stepDt;

    // 1. Theme-matched ambient living ecosystem
    this.ambientLife?.tick(stepDt);

    // 2. Home screen subtle breathing animations (foot-anchored hero, no vertical floating)
    if (this.activeView === 'home') {
      if (this.homeTitleNode && this.homeTitleNode.isValid) {
        const s = 1 + Math.sin(this.elapsed * 1.8) * 0.014;
        this.homeTitleNode.setScale(s, s, 1);
      }
      this.renderHomeHeroShowcase(stepDt);
      if (this.homePlayPulseSprite && this.homePlayPulseSprite.isValid) {
        const t = (this.elapsed * 0.9) % 1;
        const alpha = Math.round((1 - t) * 145);
        const ut = this.homePlayPulseSprite.node.getComponent(UITransform);
        if (ut) ut.setContentSize(356 + t * 42, 88 + t * 22);
        this.homePlayPulseSprite.color = new Color(255, 224, 120, alpha);
      }
      if (this.homePlayBtnNode && this.homePlayBtnNode.isValid) {
        const s = 1 + Math.sin(this.elapsed * 3.0) * 0.018;
        this.homePlayBtnNode.setScale(s, s, 1);
      }
    }

    // 3. World select smooth carousel lerp & floating island bob
    if (this.activeView === 'worlds') {
      this.updateCarouselLayout(stepDt);
    }

    // 4. Hero hall gentle foot-anchored breathing (no vertical floating)
    if (
      this.activeView === 'heroes' &&
      this.heroHallSpriteNode &&
      this.heroHallSpriteNode.isValid
    ) {
      const phase = (this.elapsed % HOME_HERO_BREATH_PERIOD) / HOME_HERO_BREATH_PERIOD;
      const breath = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
      this.heroHallSpriteNode.setScale(1 - 0.012 * breath, 1 + 0.024 * breath, 1);
    }
  }

  private applyHomeHeroVisuals(heroId: HeroId, triggerEntrance: boolean): void {
    const heroCfg = ConfigStore.getHero(heroId);
    const themeColor = hexToColor(heroCfg.colorHex);
    this.homeAuraColor = themeColor;

    if (this.homeHeroSprite && this.homeHeroSprite.isValid) {
      const heroSf = this.assets.heroSprites.get(heroCfg.sprites.idle);
      if (heroSf) {
        this.homeHeroSprite.spriteFrame = heroSf;
      }
    }

    if (this.homeCommanderPlateBox && this.homeCommanderPlateBox.node.isValid) {
      UiSpriteCache.updateRoundedBox(
        this.homeCommanderPlateBox,
        new Color(26, 22, 24, 240),
        themeColor,
      );
    }

    if (this.homeCommanderNameLabel && this.homeCommanderNameLabel.isValid) {
      this.homeCommanderNameLabel.string = `大统领 · ${heroCfg.title} (${heroCfg.aiName})`;
      this.homeCommanderNameLabel.color = themeColor;
    }

    // Update 4 compact attribute mini-pills (HP / MP / ATK / RNG)
    const cs = heroCfg.commanderStats;
    const pillVals = [
      `${cs.maxHp}`,
      `${cs.maxMp}`,
      `${cs.attack}`,
      `${cs.range}`,
    ];
    for (let i = 0; i < this.homeStatPills.length; i++) {
      const slot = this.homeStatPills[i];
      if (slot && slot.label.isValid) {
        slot.label.string = pillVals[i] ?? '';
      }
    }

    // Update pagination dots & 1/5 index indicator
    const heroIds = ConfigStore.heroIds;
    const hIdx = Math.max(0, heroIds.indexOf(heroId));
    for (let i = 0; i < this.homeHeroDotsSprites.length; i++) {
      const sp = this.homeHeroDotsSprites[i];
      if (!sp || !sp.isValid) continue;
      const active = i === hIdx;
      sp.color = active ? themeColor : new Color(165, 148, 128, 125);
      const ut = sp.node.getComponent(UITransform);
      if (ut) ut.setContentSize(active ? 18 : 8, 8);
    }
    if (this.homeHeroIndexLabel && this.homeHeroIndexLabel.isValid) {
      this.homeHeroIndexLabel.string = `${hIdx + 1}/${heroIds.length}`;
    }

    if (this.homeWeaponSlotBox && this.homeWeaponSlotBox.node.isValid) {
      UiSpriteCache.updateRoundedBox(
        this.homeWeaponSlotBox,
        new Color(12, 16, 26, 228),
        new Color(themeColor.r, themeColor.g, themeColor.b, 175),
      );
    }

    if (this.homeWeaponSprite && this.homeWeaponSprite.isValid) {
      const targetPath = heroCfg.weaponPath;
      const weaponSf = this.assets.weaponSprites.get(targetPath);
      if (weaponSf) {
        this.homeWeaponSprite.spriteFrame = weaponSf;
      } else {
        void this.assets.ensureWeaponLoaded?.(targetPath).then((loaded) => {
          if (loaded && this.homeWeaponSprite?.isValid && this.host.getSelectedHero() === heroId) {
            this.homeWeaponSprite.spriteFrame = loaded;
          }
        });
      }
    }

    if (triggerEntrance) {
      this.homeHeroEnterElapsed = 0;
      this.homeHeroBreathPhase = 0;
    } else {
      this.homeHeroEnterElapsed = HOME_HERO_ENTER_DURATION;
    }
    this.renderHomeHeroShowcase(0);
  }

  public getSoftRadialSpriteFrame(): SpriteFrame | null {
    return UiSpriteCache.softShadow;
  }

  private initHeroDustParticles(): void {
    // 8 balanced, slow-rising theme-colored light-dust motes around the hero
    const seeds: Array<[number, number, number, number, number, number, number]> = [
      [-104, 24, 22, 9, 1.3, 3.0, 0.72],
      [-68, 102, 18, 7, 1.6, 2.5, 0.64],
      [-28, 174, 25, 10, 1.1, 3.4, 0.70],
      [26, 48, 20, 8, 1.5, 2.8, 0.68],
      [74, 134, 24, 9, 1.2, 3.2, 0.74],
      [108, 38, 17, 7, 1.7, 2.7, 0.64],
      [-84, 202, 21, 8, 1.4, 2.8, 0.66],
      [54, 196, 19, 7, 1.35, 2.4, 0.62],
    ];
    this.homeHeroDust = seeds.map(([x, y, vy, swayAmp, swaySpeed, radius, baseAlpha], idx) => ({
      x,
      y,
      vy,
      swayAmp,
      swaySpeed,
      radius,
      phase: idx * 0.95,
      baseAlpha,
      maxHeight: 252,
    }));
  }

  private renderHomeHeroShowcase(dt: number): void {
    this.homeHeroBreathPhase =
      (this.homeHeroBreathPhase + dt / HOME_HERO_BREATH_PERIOD) % 1;
    const breath = 0.5 - 0.5 * Math.cos(this.homeHeroBreathPhase * Math.PI * 2);

    // Hero switch entrance transition (0 -> 1 over HOME_HERO_ENTER_DURATION)
    if (this.homeHeroEnterElapsed < HOME_HERO_ENTER_DURATION) {
      this.homeHeroEnterElapsed = Math.min(
        HOME_HERO_ENTER_DURATION,
        this.homeHeroEnterElapsed + dt,
      );
    }
    const enterT = Math.min(1, this.homeHeroEnterElapsed / HOME_HERO_ENTER_DURATION);
    const invT = 1 - enterT;
    const easeOut = 1 - invT * invT * invT;
    const elasticWave = enterT < 1 ? Math.sin(enterT * Math.PI) * (1 - enterT * 0.45) : 0;
    const enterScaleY = 1 - 0.075 * invT * invT + 0.03 * elasticWave;
    const enterScaleX = 1 - 0.045 * invT * invT - 0.014 * elasticWave;
    const enterAlpha = enterT < 1
      ? Math.min(1, 0.25 + 0.75 * Math.min(1, easeOut / 0.72))
      : 1;

    // 1. Foot-anchored breathing transform on HeroStage (Y stays strictly locked at HOME_HERO_FOOT_Y)
    if (this.homeHeroStage && this.homeHeroStage.isValid) {
      const breathScaleY = 1 + 0.028 * breath;
      const breathScaleX = 1 - 0.015 * breath;
      this.homeHeroStage.setPosition(0, HOME_HERO_FOOT_Y, 0);
      this.homeHeroStage.setScale(
        breathScaleX * enterScaleX,
        breathScaleY * enterScaleY,
        1,
      );
    }

    // Subtle periodic soft glow breathing & entrance fade on the hero sprite
    const c = this.homeAuraColor;
    if (this.homeHeroSprite && this.homeHeroSprite.isValid) {
      const glowMix = 0.05 * breath;
      const sr = Math.min(255, Math.round(246 + (c.r - 246) * glowMix + 9 * breath));
      const sg = Math.min(255, Math.round(246 + (c.g - 246) * glowMix + 9 * breath));
      const sb = Math.min(255, Math.round(248 + (c.b - 248) * glowMix + 7 * breath));
      this.homeHeroSprite.color = new Color(sr, sg, sb, Math.round(255 * enterAlpha));
    }

    // 2. Smooth zero-banding radial backdrop (soft dark depth cushion + gentle breathing theme rim glow)
    if (this.homeHeroBackdropDarkSprite && this.homeHeroBackdropDarkSprite.isValid) {
      this.homeHeroBackdropDarkSprite.color = new Color(12, 18, 30, 106);
    }
    if (this.homeHeroBackdropGlowSprite && this.homeHeroBackdropGlowSprite.isValid) {
      const glowAlpha = Math.round((54 + 26 * breath) * enterAlpha);
      this.homeHeroBackdropGlowSprite.color = new Color(c.r, c.g, c.b, glowAlpha);
    }

    // 3. Soft radial pedestal glow + borderless radial-gradient contact shadow beneath boots
    const ringPulse = 0.78 + 0.22 * breath;
    if (this.homeHeroPedestalGlowSprite && this.homeHeroPedestalGlowSprite.isValid) {
      this.homeHeroPedestalGlowSprite.color = new Color(
        c.r,
        c.g,
        c.b,
        Math.round(112 * ringPulse),
      );
    }
    const shadowScale = 0.88 + 0.12 * enterAlpha;
    if (this.homeHeroShadowWideSprite && this.homeHeroShadowWideSprite.isValid) {
      this.homeHeroShadowWideSprite.color = new Color(10, 18, 28, Math.round(152 * enterAlpha));
      this.homeHeroShadowWideSprite.node.setScale(shadowScale, shadowScale, 1);
    }
    if (this.homeHeroShadowCoreSprite && this.homeHeroShadowCoreSprite.isValid) {
      this.homeHeroShadowCoreSprite.color = new Color(8, 14, 22, Math.round(138 * enterAlpha));
      this.homeHeroShadowCoreSprite.node.setScale(shadowScale, shadowScale, 1);
    }

    // 4. Restrained 2.5D perspective pedestal ellipse rings + hero-switch expanding foot ripple + 8 rising light-dust motes (single Graphics!)
    if (this.homeHeroGroundGfx && this.homeHeroGroundGfx.isValid) {
      const g = this.homeHeroGroundGfx;
      g.clear();

      g.lineWidth = 5.2;
      g.strokeColor = new Color(10, 18, 28, Math.round(76 * ringPulse));
      g.ellipse(0, -2, 114, 28);
      g.stroke();

      g.lineWidth = 2.6;
      g.strokeColor = new Color(
        Math.min(255, c.r + 48),
        Math.min(255, c.g + 48),
        Math.min(255, c.b + 48),
        Math.round(196 * ringPulse),
      );
      g.ellipse(0, -2, 114, 28);
      g.stroke();

      g.lineWidth = 1.5;
      g.strokeColor = new Color(
        Math.min(255, c.r + 25),
        Math.min(255, c.g + 25),
        Math.min(255, c.b + 25),
        Math.round(122 * ringPulse),
      );
      g.ellipse(0, -2, 82, 20);
      g.stroke();

      const orbitBase = this.elapsed * 0.38;
      for (let i = 0; i < 4; i++) {
        const ang = orbitBase + (i * Math.PI) / 2;
        const px = Math.cos(ang) * 114;
        const py = -2 + Math.sin(ang) * 28;
        const depthAlpha = Math.round((0.48 + 0.45 * (1 - Math.sin(ang)) * 0.5) * 225);
        g.fillColor = new Color(
          Math.min(255, c.r + 80),
          Math.min(255, c.g + 80),
          Math.min(255, c.b + 80),
          depthAlpha,
        );
        g.circle(px, py, 3.0);
        g.fill();
      }

      if (enterT < 1) {
        const rippleRx = 52 + easeOut * 124;
        const rippleRy = 14 + easeOut * 32;
        const rippleAlpha = Math.round(invT * invT * 155);
        if (rippleAlpha > 2) {
          g.lineWidth = 2.6 * (0.45 + 0.55 * invT);
          g.strokeColor = new Color(
            Math.min(255, c.r + 50),
            Math.min(255, c.g + 50),
            Math.min(255, c.b + 50),
            rippleAlpha,
          );
          g.ellipse(0, -1, rippleRx, rippleRy);
          g.stroke();
        }
      }

      const lr = Math.min(255, c.r + 75);
      const lg = Math.min(255, c.g + 75);
      const lb = Math.min(255, c.b + 75);
      for (let i = 0; i < this.homeHeroDust.length; i++) {
        const p = this.homeHeroDust[i];
        p.y += p.vy * dt;
        if (p.y > p.maxHeight) {
          p.y = -8 + (p.y - p.maxHeight);
        }
        const progress = Math.max(0, Math.min(1, (p.y + 8) / (p.maxHeight + 8)));
        const fadeIn = Math.min(1, progress / 0.18);
        const fadeOut = Math.min(1, (1 - progress) / 0.28);
        const shimmer = 0.78 + 0.22 * Math.sin(this.elapsed * 2.6 + p.phase);
        const alpha = p.baseAlpha * fadeIn * fadeOut * shimmer;
        if (alpha <= 0.015) continue;

        const px = p.x + Math.sin(this.elapsed * p.swaySpeed + p.phase) * p.swayAmp;
        const py = p.y;
        g.fillColor = new Color(c.r, c.g, c.b, Math.round(alpha * 110));
        g.circle(px, py, p.radius * 2.4);
        g.fill();
        g.fillColor = new Color(lr, lg, lb, Math.round(alpha * 235));
        g.circle(px, py, p.radius);
        g.fill();
      }
    }
  }

  private updateCarouselLayout(dt: number): void {
    const target = this.selectedWorldIndex + this.worldDragOffset;
    if (dt > 0) {
      const k = Math.min(1, dt * (this.worldDragging ? 18 : 11));
      this.carouselVisualIndex += (target - this.carouselVisualIndex) * k;
    } else {
      this.carouselVisualIndex = target;
    }

    // Smoothly transition backdrop tint & radial glow color while dragging/snapping across worlds
    this.redrawWorldBackdropByIndex(this.carouselVisualIndex);

    // Sort draw order so center card renders on top
    const ordered = this.worldCards
      .map((handle, idx) => ({
        handle,
        idx,
        dist: Math.abs(idx - this.carouselVisualIndex),
      }))
      .sort((a, b) => b.dist - a.dist);

    const cardW = 508;
    const cardH = 548;
    const hw = cardW * 0.5;
    const hh = cardH * 0.5;

    for (let i = 0; i < ordered.length; i++) {
      const { handle, idx, dist } = ordered[i];
      if (!handle.node.isValid) continue;
      handle.node.setSiblingIndex(i);
      const offset = idx - this.carouselVisualIndex;
      // 500px spacing with 508px card @ 0.84x neighbor scale exposes ~10% preview edge on both sides!
      const x = offset * 500;
      const scale = Math.max(0.80, 1 - Math.min(1.2, dist) * 0.16);
      const bob =
        dist < 0.35 ? Math.sin(this.elapsed * 1.9 + idx) * 3.5 * (1 - dist / 0.35) : 0;
      const y = -Math.min(1.2, dist) * 14 + bob;
      handle.node.setPosition(x, y, 0);
      handle.node.setScale(scale, scale, 1);

      const activeGlow = Math.max(0, 1 - dist * 1.35);
      handle.glowSprite.color = new Color(248, 210, 112, Math.round(58 * activeGlow));
      UiSpriteCache.updateRoundedBox(
        handle.box,
        new Color(36, 25, 19, 255),
        new Color(
          Math.round(145 + 105 * activeGlow),
          Math.round(115 + 95 * activeGlow),
          Math.round(78 + 38 * activeGlow),
          Math.round(150 + 105 * activeGlow),
        ),
      );
      const dimAlpha = Math.round(Math.min(1, dist) * 102);
      handle.dimSprite.node.active = dimAlpha > 2;
      if (handle.dimSprite.node.active) {
        handle.dimSprite.color = new Color(12, 9, 8, dimAlpha);
      }
    }
  }

  private showToastBanner(parent: Node, message: string): void {
    const old = parent.getChildByName('LobbyToast');
    if (old) old.destroy();
    const toast = createUINode('LobbyToast', 560, 54);
    toast.setPosition(0, -196, 0);
    this.attachStyledBox(toast, 560, 54, new Color(44, 20, 20, 245), hexToColor('#FFAE66'));
    const lbl = this.createLabel(toast, 'T', 0, 0, 530, 34, 17, true);
    lbl.string = message;
    lbl.color = hexToColor('#FFE7B8');
    parent.addChild(toast);
  }

  private buildTopPill(
    parent: Node,
    x: number,
    y: number,
    w: number,
    h: number,
    text: string,
    textHex: string,
    iconKey?: string,
  ): void {
    const node = createUINode('Pill', w, h);
    node.setPosition(x, y, 0);
    this.attachStyledBox(node, w, h, new Color(32, 24, 22, 238), hexToColor('#DFAF5E'));
    parent.addChild(node);

    let textOffsetX = 0;
    if (iconKey && this.assets.art.get(iconKey)) {
      this.addFramedArt(node, iconKey, -w * 0.5 + 30, 0, 32, '#E6BA69');
      textOffsetX = 16;
    }
    const lbl = this.createLabel(
      node,
      'PillText',
      textOffsetX,
      0,
      w - 24,
      h - 10,
      19,
      true,
    );
    lbl.string = text;
    lbl.color = hexToColor(textHex);
  }

  private buildCircleArrow(
    parent: Node,
    x: number,
    y: number,
    glyph: string,
    onClick: () => void,
  ): Node {
    const node = createUINode('Arrow_' + glyph, 60, 60);
    node.setPosition(x, y, 0);
    UiSpriteCache.attachCircle(node, new Color(24, 22, 32, 225), hexToColor('#F0C46B'));
    const lbl = this.createLabel(node, 'G', 0, 2, 54, 54, 34, true);
    lbl.string = glyph;
    lbl.color = hexToColor('#FFF0BD');
    parent.addChild(node);
    this.bindBounceTap(node, onClick);
    return node;
  }

  private buildGlassButton(
    parent: Node,
    name: string,
    x: number,
    y: number,
    w: number,
    h: number,
    title: string,
    fill: Color,
    border: Color,
    onClick: () => void,
    fontSize = 22,
    subTitle?: string,
  ): { node: Node; box: RoundedBoxParts; label: Label } {
    const node = createUINode(name, w, h);
    node.setPosition(x, y, 0);
    const box = this.attachStyledBox(node, w, h, fill, border);
    parent.addChild(node);

    const label = this.createLabel(
      node,
      'Title',
      0,
      subTitle ? 12 : 0,
      w - 18,
      h * 0.55,
      fontSize,
      true,
    );
    label.string = title;
    label.color = hexToColor('#FFF8DF');

    if (subTitle) {
      const sub = this.createLabel(
        node,
        'Sub',
        0,
        -19,
        w - 18,
        24,
        14,
        false,
      );
      sub.string = subTitle;
      sub.color = hexToColor('#FDE3A7');
    }

    this.bindBounceTap(node, onClick);
    return { node, box, label };
  }

  private bindBounceTap(node: Node, onClick: () => void): void {
    node.on(Node.EventType.TOUCH_START, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      node.setScale(0.94, 0.94, 1);
    });
    node.on(
      Node.EventType.TOUCH_CANCEL,
      (e: { propagationStopped?: boolean }) => {
        e.propagationStopped = true;
        node.setScale(1, 1, 1);
      },
    );
    node.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      node.setScale(1, 1, 1);
      onClick();
    });
  }

  private addFramedArt(
    parent: Node,
    key: string,
    x: number,
    y: number,
    size: number,
    edgeHex: string,
  ): void {
    const sf = this.assets.art.get(key);
    if (!sf) return;
    const plate = createUINode('Framed_' + key, size + 6, size + 6);
    plate.setPosition(x, y, 0);
    UiSpriteCache.attachRoundedBox(plate, size + 6, size + 6, hexToColor('#18110E'), hexToColor(edgeHex));

    const img = createUINode('Img', size, size);
    const sp = img.addComponent(Sprite);
    sp.sizeMode = Sprite.SizeMode.CUSTOM;
    sp.spriteFrame = sf;
    plate.addChild(img);
    parent.addChild(plate);
  }

  private attachStyledBox(
    node: Node,
    w: number,
    h: number,
    fill: Color,
    border: Color,
  ): RoundedBoxParts {
    return UiSpriteCache.attachRoundedBox(node, w, h, fill, border, new Color(10, 8, 12, 145));
  }

  private attachWarmPanelBox(
    node: Node,
    w: number,
    h: number,
    fill: Color,
    border: Color,
  ): RoundedBoxParts {
    return UiSpriteCache.attachRoundedBox(node, w, h, fill, border, new Color(12, 8, 6, 130));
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
    lbl.lineHeight = Math.round(fontSize * 1.28);
    lbl.isBold = bold;
    lbl.overflow = Label.Overflow.SHRINK;
    lbl.horizontalAlign = Label.HorizontalAlign.CENTER;
    lbl.verticalAlign = Label.VerticalAlign.CENTER;
    lbl.color = Color.WHITE;
    lbl.enableOutline = true;
    lbl.outlineColor = new Color(16, 12, 10, 220);
    lbl.outlineWidth = 2;
    parent.addChild(node);
    return lbl;
  }
}
