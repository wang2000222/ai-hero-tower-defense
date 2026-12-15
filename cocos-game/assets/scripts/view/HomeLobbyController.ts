import {
  Color,
  EventTouch,
  Graphics,
  Label,
  Node,
  Sprite,
  UITransform,
  Vec3,
} from 'cc';
import { ConfigStore } from '../config/ConfigStore';
import { HeroId, LevelConfig } from '../config/GameTypes';
import {
  achievements,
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
    accentHex: '#66E38A',
    bgTintHex: '#12261C',
    status: 'open',
    stages: 15,
    maxStars: 135,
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
    accentHex: '#6CD8FF',
    bgTintHex: '#102134',
    status: 'coming',
    stages: 15,
    maxStars: 135,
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
    accentHex: '#FF8A4C',
    bgTintHex: '#2B1410',
    status: 'coming',
    stages: 15,
    maxStars: 135,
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
    accentHex: '#C78BFF',
    bgTintHex: '#1A112E',
    status: 'coming',
    stages: 15,
    maxStars: 135,
    tags: ['星门跃迁', '引力裂隙', '奥术共鸣'],
    bossPreview: '虚空观测者',
    description: '敌军将借星界传送门绕后突袭，在浮空星桥间调度大统领守住终极星核。',
    unlockHint: '新世界开发中 · 敬请期待',
  },
];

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
  onBeginScreen: () => void;
}

interface FloatingParticle {
  x: number;
  y: number;
  vy: number;
  vx: number;
  radius: number;
  phase: number;
  alpha: number;
}

interface WorldCardHandle {
  node: Node;
  def: WorldDef;
  borderGfx: Graphics;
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

  // Home animations
  private homeTitleNode: Node | null = null;
  private homeHeroStage: Node | null = null;
  private homePlayBtnNode: Node | null = null;
  private homePlayPulseGfx: Graphics | null = null;
  private homeHeroAuraGfx: Graphics | null = null;
  private homeAuraColor = new Color(90, 210, 255, 255);

  // World carousel state
  private selectedWorldIndex = 0;
  private carouselVisualIndex = 0;
  private worldCards: WorldCardHandle[] = [];
  private worldBgGfx: Graphics | null = null;
  private worldDotGfx: Graphics | null = null;
  private worldTitleLabel: Label | null = null;
  private worldDescLabel: Label | null = null;
  private worldMetaLabel: Label | null = null;
  private worldActionBtnLabel: Label | null = null;
  private worldActionBtnBg: Graphics | null = null;
  private worldProgressBarGfx: Graphics | null = null;
  private worldDragStartX = 0;
  private worldDragging = false;
  private worldDragOffset = 0;

  // Hero hall state
  private heroHallPreview: HeroId = 'deepseek';
  private heroHallSpriteNode: Node | null = null;

  constructor(
    private readonly container: Node,
    private readonly assets: AssetBundle,
    private readonly topSafeOffset: number,
    private readonly host: LobbyHostCallbacks,
  ) {}

  public resetViewState(): void {
    this.activeView = 'none';
    this.ambientLife = null;
    this.homeTitleNode = null;
    this.homeHeroStage = null;
    this.homePlayBtnNode = null;
    this.homePlayPulseGfx = null;
    this.homeHeroAuraGfx = null;
    this.worldCards = [];
    this.worldBgGfx = null;
    this.worldDotGfx = null;
    this.worldTitleLabel = null;
    this.worldDescLabel = null;
    this.worldMetaLabel = null;
    this.worldActionBtnLabel = null;
    this.worldActionBtnBg = null;
    this.worldProgressBarGfx = null;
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
    this.host.onBeginScreen();
    this.resetViewState();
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

    // 1. Hand-painted full-screen Home Background
    const bgFrame =
      this.assets.art.get('home-bg') ?? this.assets.art.get('world');
    if (bgFrame) {
      const bgNode = createUINode('HomeBg', 720, 1280);
      const sp = bgNode.addComponent(Sprite);
      sp.sizeMode = Sprite.SizeMode.CUSTOM;
      sp.spriteFrame = bgFrame;
      root.addChild(bgNode);
    }

    // Subtle top & bottom gradient scrims for crisp legibility
    const scrimNode = createUINode('HomeScrim', 720, 1280);
    const sg = scrimNode.addComponent(Graphics);
    sg.fillColor = new Color(10, 16, 28, 110);
    sg.fillRect(-360, 460, 720, 180);
    sg.fillColor = new Color(10, 14, 24, 155);
    sg.fillRect(-360, -640, 720, 320);
    sg.fillColor = new Color(10, 14, 24, 70);
    sg.fillRect(-360, -320, 720, 120);
    root.addChild(scrimNode);

    // Ambient living ecosystem (sky birds, meadow butterflies, fireflies, drifting petals)
    this.ambientLife = new AmbientLifeLayer(root, 'home', 'HomeAmbient');

    // 2. Top Status Bar (safe-area aware)
    const topY = 574 - this.topSafeOffset * 0.45;
    this.buildTopPill(
      root,
      -228,
      topY,
      196,
      54,
      `卷轴 ${progress.scrolls}`,
      '#FFE5A0',
      'icons3-35',
    );
    this.buildTopPill(
      root,
      -10,
      topY,
      204,
      54,
      `★ ${totalStars} / 135`,
      '#FFD55E',
    );
    this.buildGlassButton(
      root,
      'SoundToggleBtn',
      244,
      topY,
      176,
      54,
      soundOn ? '音效：开' : '音效：关',
      soundOn ? new Color(34, 88, 72, 235) : new Color(68, 52, 52, 235),
      hexToColor(soundOn ? '#8BF2C4' : '#CFA999'),
      () => {
        const next = !DouyinPlatform.getStorage('forest-sound', true);
        DouyinPlatform.setStorage('forest-sound', next);
        if (next) this.playUiClick('tower');
        this.showHome();
      },
      18,
    );

    // 3. Gilded Emblem Title Crest
    const titleNode = createUINode('TitleCrest', 590, 166);
    titleNode.setPosition(0, 442 - this.topSafeOffset * 0.25, 0);
    const tg = titleNode.addComponent(Graphics);
    // Outer drop shadow + gilded plaque
    tg.fillColor = new Color(16, 12, 10, 195);
    tg.roundRect(-278, -68, 556, 136, 26);
    tg.fill();
    tg.fillColor = new Color(34, 24, 20, 236);
    tg.roundRect(-274, -62, 548, 130, 24);
    tg.fill();
    tg.lineWidth = 4;
    tg.strokeColor = hexToColor('#F4C869');
    tg.roundRect(-274, -62, 548, 130, 24);
    tg.stroke();
    tg.lineWidth = 1.6;
    tg.strokeColor = hexToColor('#7B5326');
    tg.roundRect(-264, -52, 528, 110, 18);
    tg.stroke();
    // Bottom ribbon
    tg.fillColor = new Color(142, 46, 24, 245);
    tg.roundRect(-180, -82, 360, 36, 12);
    tg.fill();
    tg.lineWidth = 2;
    tg.strokeColor = hexToColor('#FFD776');
    tg.roundRect(-180, -82, 360, 36, 12);
    tg.stroke();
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
    const pedY = 38;
    const auraNode = createUINode('HeroAura', 340, 240);
    auraNode.setPosition(0, pedY - 68, 0);
    this.homeHeroAuraGfx = auraNode.addComponent(Graphics);
    this.homeAuraColor = hexToColor(heroCfg.colorHex);
    root.addChild(auraNode);

    const heroStage = createUINode('HeroStage', 280, 280);
    heroStage.setPosition(0, pedY + 20, 0);
    heroStage.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      this.playUiClick('tower');
      this.heroHallPreview = this.host.getSelectedHero();
      this.showHeroHall();
    });
    root.addChild(heroStage);
    this.homeHeroStage = heroStage;

    const heroSf = this.assets.heroSprites.get(heroCfg.sprites.idle);
    if (heroSf) {
      const spNode = createUINode('HeroPortrait', 228, 268);
      spNode.setPosition(0, 4, 0);
      const sp = spNode.addComponent(Sprite);
      sp.sizeMode = Sprite.SizeMode.CUSTOM;
      sp.spriteFrame = heroSf;
      heroStage.addChild(spNode);
    }

    const weaponSf = this.assets.weaponSprites.get(heroCfg.weaponPath);
    if (weaponSf) {
      const wPlate = createUINode('WeaponBadge', 76, 76);
      wPlate.setPosition(112, -48, 0);
      const wg = wPlate.addComponent(Graphics);
      this.drawStyledCard(
        wg,
        76,
        76,
        new Color(24, 30, 46, 235),
        hexToColor(heroCfg.colorHex),
        16,
      );
      const wn = createUINode('WeaponImg', 56, 56);
      const wsp = wn.addComponent(Sprite);
      wsp.sizeMode = Sprite.SizeMode.CUSTOM;
      wsp.spriteFrame = weaponSf;
      wPlate.addChild(wn);
      heroStage.addChild(wPlate);
    }

    // Left / Right Hero Switch Arrows
    const heroIds = ConfigStore.heroIds;
    const heroIdx = heroIds.indexOf(heroId);
    this.buildCircleArrow(root, -238, pedY + 12, '‹', () => {
      const next = heroIds[(heroIdx - 1 + heroIds.length) % heroIds.length];
      this.host.setSelectedHero(next);
      this.playUiClick('tower');
      this.showHome();
    });
    this.buildCircleArrow(root, 238, pedY + 12, '›', () => {
      const next = heroIds[(heroIdx + 1) % heroIds.length];
      this.host.setSelectedHero(next);
      this.playUiClick('tower');
      this.showHome();
    });

    // Commander Nameplate Banner below pedestal
    const plate = createUINode('CommanderPlate', 446, 86);
    plate.setPosition(0, -142, 0);
    const pg = plate.addComponent(Graphics);
    this.drawStyledCard(
      pg,
      446,
      86,
      new Color(22, 26, 38, 235),
      hexToColor(heroCfg.colorHex),
      18,
    );
    plate.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      this.playUiClick('tower');
      this.heroHallPreview = heroId;
      this.showHeroHall();
    });
    root.addChild(plate);

    const hName = this.createLabel(plate, 'HeroName', 0, 18, 420, 32, 22, true);
    hName.string = `大统领 · ${heroCfg.title} (${heroCfg.aiName})`;
    hName.color = hexToColor(heroCfg.colorHex);

    const cs = heroCfg.commanderStats;
    const dmgTypeTxt = heroCfg.damageType === 'magic' ? '法伤' : '物伤';
    const hSub = this.createLabel(plate, 'HeroSub', 0, -18, 420, 26, 15, false);
    hSub.string = `血${cs.maxHp}  蓝${cs.maxMp}  攻${cs.attack}(${dmgTypeTxt})  射程${cs.range}  ·  点此查看详情`;
    hSub.color = hexToColor('#DDEAFF');

    // Optional recovery notice
    const notice = this.host.getRecoveryNotice();
    if (notice) {
      const nLbl = this.createLabel(root, 'Notice', 0, -206, 620, 26, 15, true);
      nLbl.string = notice;
      nLbl.color = hexToColor('#FFD580');
    }

    // 5. Primary CTA: PvZ2-style "开始冒险" + Quick Continue & Endless wings
    const playY = -278;
    const pulseNode = createUINode('PlayPulse', 400, 120);
    pulseNode.setPosition(0, playY, 0);
    this.homePlayPulseGfx = pulseNode.addComponent(Graphics);
    root.addChild(pulseNode);

    const playBtn = this.buildGlassButton(
      root,
      'StartAdventureBtn',
      0,
      playY,
      356,
      88,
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
    const wingY = -384;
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
    this.buildGlassButton(
      root,
      'EndlessWingBtn',
      172,
      wingY,
      320,
      68,
      progress.checkpoint ? '继续无尽征途' : '无尽守城模式',
      endlessOpen
        ? new Color(84, 42, 118, 245)
        : new Color(46, 42, 48, 225),
      hexToColor(endlessOpen ? '#D99BFF' : '#8E8494'),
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

    // 6. Bottom Wood & Gold Navigation Dock (5 items)
    const dockY = -542;
    const dock = createUINode('BottomNavDock', 694, 126);
    dock.setPosition(0, dockY, 0);
    const dg = dock.addComponent(Graphics);
    this.drawStyledCard(
      dg,
      694,
      126,
      new Color(32, 23, 20, 246),
      hexToColor('#DFAF5E'),
      20,
    );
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
    dockItems.forEach((item, idx) => {
      const btn = createUINode('Dock_' + idx, 122, 106);
      btn.setPosition(startX + idx * stepX, 0, 0);
      const bg = btn.addComponent(Graphics);
      this.drawStyledCard(
        bg,
        122,
        106,
        new Color(48, 35, 29, 240),
        hexToColor('#9B7642'),
        14,
      );
      dock.addChild(btn);

      this.addFramedArt(btn, item.icon, 0, 14, 52, '#E6BA69');

      const lbl = this.createLabel(btn, 'Lbl', 0, -34, 114, 24, 16, true);
      lbl.string = item.label;
      lbl.color = hexToColor('#FFE9B8');

      if (item.badge) {
        const bNode = createUINode('Badge', 64, 22);
        bNode.setPosition(28, 39, 0);
        const bgfx = bNode.addComponent(Graphics);
        bgfx.fillColor = hexToColor(item.badgeColor ?? '#D93B3B');
        bgfx.roundRect(-32, -11, 64, 22, 9);
        bgfx.fill();
        const bl = this.createLabel(bNode, 'BText', 0, 0, 62, 20, 12, true);
        bl.string = item.badge;
        bl.color = Color.WHITE;
        btn.addChild(bNode);
      }

      this.bindBounceTap(btn, item.onClick);
    });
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
    const totalStars = this.getTotalStars(progress);

    const root = createUINode('WorldSelectRoot', 720, 1280);
    root.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
    });
    this.container.addChild(root);

    // Dynamic themed backdrop
    const bgNode = createUINode('WorldBackdrop', 720, 1280);
    this.worldBgGfx = bgNode.addComponent(Graphics);
    root.addChild(bgNode);

    // Dynamic theme-matched ambient life (switches live as you swipe worlds!)
    this.ambientLife = new AmbientLifeLayer(
      root,
      this.worldThemeAt(this.selectedWorldIndex),
      'WorldAmbient',
    );

    // Top Navigation Bar
    const topY = 566 - this.topSafeOffset * 0.45;
    const topBar = createUINode('WorldTopBar', 688, 84);
    topBar.setPosition(0, topY, 0);
    this.drawStyledCard(
      topBar.addComponent(Graphics),
      688,
      84,
      new Color(28, 22, 24, 242),
      hexToColor('#E0B262'),
      18,
    );
    root.addChild(topBar);

    this.buildGlassButton(
      topBar,
      'BackHomeBtn',
      -260,
      0,
      138,
      54,
      '‹ 首页',
      new Color(62, 46, 38, 255),
      hexToColor('#E4BA70'),
      () => {
        this.playUiClick('tower');
        this.showHome();
      },
      19,
    );

    const hdr = this.createLabel(topBar, 'WorldHdr', -20, 0, 290, 44, 27, true);
    hdr.string = '时空远征世界';
    hdr.color = hexToColor('#FFF0BD');

    const starLbl = this.createLabel(
      topBar,
      'StarTotal',
      230,
      14,
      180,
      26,
      18,
      true,
    );
    starLbl.string = `★ ${totalStars} / 135`;
    starLbl.color = hexToColor('#FFD75E');

    const scrLbl = this.createLabel(
      topBar,
      'ScrollTotal',
      230,
      -14,
      180,
      24,
      15,
      false,
    );
    scrLbl.string = `卷轴 ${progress.scrolls}`;
    scrLbl.color = hexToColor('#D8E8FF');

    // Carousel touch area (supports swipe left/right like PvZ2 world map!)
    const carouselLayer = createUINode('CarouselLayer', 720, 650);
    carouselLayer.setPosition(0, 140, 0);
    carouselLayer.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
      e.propagationStopped = true;
      this.worldDragStartX = e.getUILocation().x;
      this.worldDragging = true;
      this.worldDragOffset = 0;
    });
    carouselLayer.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => {
      if (!this.worldDragging) return;
      e.propagationStopped = true;
      const dx = e.getUILocation().x - this.worldDragStartX;
      this.worldDragOffset = Math.max(-1.1, Math.min(1.1, -dx / 380));
    });
    const finishSwipe = (e: EventTouch) => {
      if (!this.worldDragging) return;
      e.propagationStopped = true;
      const dx = e.getUILocation().x - this.worldDragStartX;
      this.worldDragging = false;
      this.worldDragOffset = 0;
      if (dx < -55 && this.selectedWorldIndex < WORLDS.length - 1) {
        this.selectedWorldIndex++;
        this.playUiClick('tower');
        this.refreshWorldInfoPanel();
      } else if (dx > 55 && this.selectedWorldIndex > 0) {
        this.selectedWorldIndex--;
        this.playUiClick('tower');
        this.refreshWorldInfoPanel();
      }
    };
    carouselLayer.on(Node.EventType.TOUCH_END, finishSwipe);
    carouselLayer.on(Node.EventType.TOUCH_CANCEL, finishSwipe);
    root.addChild(carouselLayer);

    // Build floating world island cards
    this.worldCards = WORLDS.map((def, idx) => {
      const card = createUINode('WorldCard_' + def.id, 430, 560);
      const borderGfx = card.addComponent(Graphics);
      carouselLayer.addChild(card);

      // World illustration
      const sf =
        this.assets.art.get(def.artKey) ?? this.assets.art.get('world');
      if (sf) {
        const img = createUINode('WorldArt', 404, 534);
        const sp = img.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.spriteFrame = sf;
        if (def.status === 'coming') {
          sp.color = new Color(210, 215, 230, 255);
        }
        card.addChild(img);
      }

      // Top world number ribbon
      const rib = createUINode('Ribbon', 280, 44);
      rib.setPosition(0, 240, 0);
      this.drawStyledCard(
        rib.addComponent(Graphics),
        280,
        44,
        new Color(22, 18, 22, 238),
        hexToColor(def.accentHex),
        14,
      );
      const ribLbl = this.createLabel(rib, 'RibLbl', 0, 0, 260, 32, 18, true);
      ribLbl.string = def.subtitle;
      ribLbl.color = hexToColor(def.accentHex);
      card.addChild(rib);

      // Status pill at bottom of card
      const stNode = createUINode('StatusPill', 340, 62);
      stNode.setPosition(0, -218, 0);
      this.drawStyledCard(
        stNode.addComponent(Graphics),
        340,
        62,
        def.status === 'open'
          ? new Color(18, 64, 46, 235)
          : new Color(34, 30, 42, 235),
        hexToColor(def.accentHex),
        16,
      );
      const stName = this.createLabel(stNode, 'WName', 0, 10, 320, 30, 24, true);
      stName.string = def.name;
      stName.color = hexToColor('#FFF4CC');
      const stSub = this.createLabel(stNode, 'WSub', 0, -16, 320, 22, 14, true);
      if (def.status === 'open') {
        const curSt = this.getCurrentStage(progress);
        stSub.string = `已开放 · 当前进度 1-${curSt} · ★ ${totalStars}/${def.maxStars}`;
        stSub.color = hexToColor('#9DF5C8');
      } else {
        stSub.string = `🔒 ${def.unlockHint}`;
        stSub.color = hexToColor('#D2C4E8');
      }
      card.addChild(stNode);

      // Tap side card to focus, tap center card to enter/preview
      card.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
        if (Math.abs(e.getUILocation().x - this.worldDragStartX) > 25) return;
        e.propagationStopped = true;
        this.worldDragging = false;
        this.worldDragOffset = 0;
        if (idx !== this.selectedWorldIndex) {
          this.selectedWorldIndex = idx;
          this.playUiClick('tower');
          this.refreshWorldInfoPanel();
        } else {
          this.handleWorldPrimaryAction(root, def);
        }
      });

      return { node: card, def, borderGfx };
    });

    // Left / Right Carousel Arrows (looping smoothly across all worlds)
    this.buildCircleArrow(root, -304, 140, '‹', () => {
      this.selectedWorldIndex =
        (this.selectedWorldIndex - 1 + WORLDS.length) % WORLDS.length;
      this.playUiClick('tower');
      this.refreshWorldInfoPanel();
    });
    this.buildCircleArrow(root, 304, 140, '›', () => {
      this.selectedWorldIndex = (this.selectedWorldIndex + 1) % WORLDS.length;
      this.playUiClick('tower');
      this.refreshWorldInfoPanel();
    });

    // Pagination dots
    const dotNode = createUINode('WorldDots', 260, 28);
    dotNode.setPosition(0, -166, 0);
    this.worldDotGfx = dotNode.addComponent(Graphics);
    root.addChild(dotNode);

    // Bottom World Info & Action Panel
    const infoPanel = createUINode('WorldInfoPanel', 676, 356);
    infoPanel.setPosition(0, -398, 0);
    this.drawStyledCard(
      infoPanel.addComponent(Graphics),
      676,
      356,
      new Color(22, 20, 28, 246),
      hexToColor('#DFB060'),
      22,
    );
    root.addChild(infoPanel);

    this.worldTitleLabel = this.createLabel(
      infoPanel,
      'WInfoTitle',
      0,
      134,
      620,
      36,
      26,
      true,
    );
    this.worldMetaLabel = this.createLabel(
      infoPanel,
      'WInfoMeta',
      0,
      92,
      620,
      28,
      16,
      true,
    );
    this.worldDescLabel = this.createLabel(
      infoPanel,
      'WInfoDesc',
      0,
      30,
      608,
      70,
      16,
      false,
    );
    this.worldDescLabel.color = hexToColor('#DCE8FA');

    const pBarNode = createUINode('WProgressBar', 560, 32);
    pBarNode.setPosition(0, -28, 0);
    this.worldProgressBarGfx = pBarNode.addComponent(Graphics);
    infoPanel.addChild(pBarNode);

    const actionBtn = this.buildGlassButton(
      infoPanel,
      'WorldEnterBtn',
      0,
      -108,
      440,
      78,
      '进入世界地图',
      new Color(168, 58, 24, 255),
      hexToColor('#FFDF7A'),
      () => {
        this.handleWorldPrimaryAction(root, WORLDS[this.selectedWorldIndex]);
      },
      25,
    );
    this.worldActionBtnLabel = actionBtn.label;
    this.worldActionBtnBg = actionBtn.bg;

    this.refreshWorldInfoPanel();
    this.updateCarouselLayout(0);
  }

  private handleWorldPrimaryAction(root: Node, def: WorldDef): void {
    this.playUiClick('upgrade');
    if (def.status === 'open') {
      this.host.onOpenWorldMap(def.id);
    } else {
      this.showWorldPreviewOverlay(root, def);
    }
  }

  private refreshWorldInfoPanel(): void {
    const def = WORLDS[this.selectedWorldIndex];
    const progress = this.host.getProgress();
    const totalStars = this.getTotalStars(progress);

    this.ambientLife?.setTheme(this.worldThemeAt(this.selectedWorldIndex));

    if (this.worldTitleLabel) {
      this.worldTitleLabel.string = `${def.name}  ·  首领：${def.bossPreview}`;
      this.worldTitleLabel.color = hexToColor(def.accentHex);
    }
    if (this.worldMetaLabel) {
      this.worldMetaLabel.string = def.tags.map((t) => `[ ${t} ]`).join('   ');
      this.worldMetaLabel.color = hexToColor('#FFE7A8');
    }
    if (this.worldDescLabel) {
      this.worldDescLabel.string = def.description;
    }
    if (this.worldProgressBarGfx) {
      const g = this.worldProgressBarGfx;
      g.clear();
      const w = 520;
      const ratio =
        def.status === 'open' ? Math.min(1, totalStars / def.maxStars) : 0;
      g.fillColor = new Color(14, 16, 24, 220);
      g.roundRect(-w * 0.5, -9, w, 18, 9);
      g.fill();
      if (ratio > 0) {
        g.fillColor = hexToColor(def.accentHex);
        g.roundRect(-w * 0.5 + 2, -7, Math.max(16, (w - 4) * ratio), 14, 7);
        g.fill();
      }
      g.lineWidth = 1.6;
      g.strokeColor = hexToColor(def.accentHex, 180);
      g.roundRect(-w * 0.5, -9, w, 18, 9);
      g.stroke();
    }
    if (this.worldActionBtnLabel && this.worldActionBtnBg) {
      if (def.status === 'open') {
        this.worldActionBtnLabel.string = `进入 ${def.name}`;
        this.drawStyledCard(
          this.worldActionBtnBg,
          440,
          78,
          new Color(168, 58, 24, 255),
          hexToColor('#FFDF7A'),
          18,
        );
      } else {
        this.worldActionBtnLabel.string = `查看 ${def.name} 前瞻`;
        this.drawStyledCard(
          this.worldActionBtnBg,
          440,
          78,
          new Color(52, 46, 74, 245),
          hexToColor(def.accentHex),
          18,
        );
      }
    }
    this.redrawWorldBackdrop(def);
    this.redrawWorldDots();
  }

  private redrawWorldBackdrop(def: WorldDef): void {
    if (!this.worldBgGfx) return;
    const g = this.worldBgGfx;
    g.clear();
    g.fillColor = hexToColor(def.bgTintHex);
    g.fillRect(-360, -640, 720, 1280);
    // Soft radial aura behind center floating island
    const accent = hexToColor(def.accentHex);
    g.fillColor = new Color(accent.r, accent.g, accent.b, 38);
    g.circle(0, 145, 310);
    g.fill();
    g.fillColor = new Color(accent.r, accent.g, accent.b, 22);
    g.circle(0, 145, 420);
    g.fill();
  }

  private redrawWorldDots(): void {
    if (!this.worldDotGfx) return;
    const g = this.worldDotGfx;
    g.clear();
    const gap = 30;
    const startX = -((WORLDS.length - 1) * gap) * 0.5;
    for (let i = 0; i < WORLDS.length; i++) {
      const active = i === this.selectedWorldIndex;
      const col = active
        ? hexToColor(WORLDS[i].accentHex)
        : new Color(150, 155, 175, 130);
      g.fillColor = col;
      if (active) {
        g.roundRect(startX + i * gap - 12, -5, 24, 10, 5);
      } else {
        g.circle(startX + i * gap, 0, 5);
      }
      g.fill();
    }
  }

  private showWorldPreviewOverlay(parent: Node, def: WorldDef): void {
    const dim = createUINode('PreviewDim', 720, 1280);
    const dg = dim.addComponent(Graphics);
    dg.fillColor = new Color(6, 8, 16, 200);
    dg.fillRect(-360, -640, 720, 1280);
    dim.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
      dim.destroy();
    });
    parent.addChild(dim);

    const card = createUINode('PreviewPanel', 600, 720);
    this.drawStyledCard(
      card.addComponent(Graphics),
      600,
      720,
      new Color(22, 24, 36, 252),
      hexToColor(def.accentHex),
      22,
    );
    card.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
    });
    dim.addChild(card);

    const title = this.createLabel(card, 'PTitle', 0, 310, 540, 44, 28, true);
    title.string = `${def.subtitle} · ${def.name}`;
    title.color = hexToColor(def.accentHex);

    const sf = this.assets.art.get(def.artKey);
    if (sf) {
      const img = createUINode('PArt', 260, 336);
      img.setPosition(0, 100, 0);
      const sp = img.addComponent(Sprite);
      sp.sizeMode = Sprite.SizeMode.CUSTOM;
      sp.spriteFrame = sf;
      card.addChild(img);
    }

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

  public showHeroHall(): void {
    this.host.onBeginScreen();
    this.resetViewState();
    this.activeView = 'heroes';

    const curHero = this.host.getSelectedHero();
    const previewId = this.heroHallPreview || curHero;
    const cfg = ConfigStore.getHero(previewId);
    const cs = cfg.commanderStats;
    const gr = cfg.growthPerLevel;

    const root = createUINode('HeroHallRoot', 720, 1280);
    root.on(Node.EventType.TOUCH_END, (e: { propagationStopped?: boolean }) => {
      e.propagationStopped = true;
    });
    this.container.addChild(root);

    // Rich dark fantasy backdrop
    const bg = createUINode('HallBg', 720, 1280);
    const bgg = bg.addComponent(Graphics);
    bgg.fillColor = new Color(16, 20, 32, 255);
    bgg.fillRect(-360, -640, 720, 1280);
    const accent = hexToColor(cfg.colorHex);
    bgg.fillColor = new Color(accent.r, accent.g, accent.b, 32);
    bgg.circle(0, 260, 290);
    bgg.fill();
    root.addChild(bg);

    this.ambientLife = new AmbientLifeLayer(root, 'void', 'HallAmbient');

    // Top bar
    const topY = 566 - this.topSafeOffset * 0.45;
    const topBar = createUINode('HallTopBar', 688, 84);
    topBar.setPosition(0, topY, 0);
    this.drawStyledCard(
      topBar.addComponent(Graphics),
      688,
      84,
      new Color(28, 22, 24, 242),
      hexToColor('#E0B262'),
      18,
    );
    root.addChild(topBar);

    this.buildGlassButton(
      topBar,
      'HallBackBtn',
      -260,
      0,
      138,
      54,
      '‹ 首页',
      new Color(62, 46, 38, 255),
      hexToColor('#E4BA70'),
      () => {
        this.playUiClick('tower');
        this.showHome();
      },
      19,
    );

    const hdr = this.createLabel(topBar, 'HallHdr', 20, 0, 380, 44, 27, true);
    hdr.string = 'AI 英雄殿堂';
    hdr.color = hexToColor('#FFF0BD');

    // Hero Spotlight Card
    const spot = createUINode('HeroSpotlight', 666, 320);
    spot.setPosition(0, 336, 0);
    this.drawStyledCard(
      spot.addComponent(Graphics),
      666,
      320,
      new Color(24, 30, 46, 236),
      accent,
      22,
    );
    root.addChild(spot);

    const heroSf = this.assets.heroSprites.get(cfg.sprites.idle);
    if (heroSf) {
      const spNode = createUINode('HallHeroImg', 210, 248);
      spNode.setPosition(-196, 4, 0);
      const sp = spNode.addComponent(Sprite);
      sp.sizeMode = Sprite.SizeMode.CUSTOM;
      sp.spriteFrame = heroSf;
      spot.addChild(spNode);
      this.heroHallSpriteNode = spNode;
    }

    const wSf = this.assets.weaponSprites.get(cfg.weaponPath);
    if (wSf) {
      const wn = createUINode('HallWeapon', 64, 64);
      wn.setPosition(276, 108, 0);
      const wsp = wn.addComponent(Sprite);
      wsp.sizeMode = Sprite.SizeMode.CUSTOM;
      wsp.spriteFrame = wSf;
      spot.addChild(wn);
    }

    const hTitle = this.createLabel(spot, 'HName', 92, 110, 360, 38, 28, true);
    hTitle.horizontalAlign = Label.HorizontalAlign.LEFT;
    hTitle.string = `${cfg.title}`;
    hTitle.color = accent;

    const hMeta = this.createLabel(spot, 'HMeta', 92, 72, 360, 28, 16, true);
    hMeta.horizontalAlign = Label.HorizontalAlign.LEFT;
    hMeta.string = `${cfg.aiName}  ·  ${cfg.damageType === 'magic' ? '法术输出' : '物理输出'}  ·  攻速 ${cs.attackInterval}s`;
    hMeta.color = hexToColor('#FFE7A8');

    const hSkill = this.createLabel(
      spot,
      'HSkill',
      106,
      -34,
      390,
      154,
      15,
      false,
    );
    hSkill.horizontalAlign = Label.HorizontalAlign.LEFT;
    hSkill.string =
      `【统领主动技】${cfg.commanderSkillName}（${cs.skillMpCost}蓝 / ${cs.skillCooldown}s）\n` +
      `${cfg.commanderSkillDesc}\n\n` +
      `【兵营驻守】${cfg.garrisonDesc}`;
    hSkill.color = hexToColor('#DCEAFF');

    // Visual RPG Attribute Bars Panel
    const statPanel = createUINode('StatBarsPanel', 666, 376);
    statPanel.setPosition(0, -34, 0);
    this.drawStyledCard(
      statPanel.addComponent(Graphics),
      666,
      376,
      new Color(20, 24, 38, 244),
      hexToColor('#89A8D8'),
      20,
    );
    root.addChild(statPanel);

    const sHdr = this.createLabel(
      statPanel,
      'SHdr',
      0,
      154,
      610,
      30,
      20,
      true,
    );
    sHdr.string = '大统领初始属性与升级成长';
    sHdr.color = hexToColor('#FFE8A6');

    const barGfxNode = createUINode('BarsGfx', 620, 300);
    barGfxNode.setPosition(0, -14, 0);
    const bgfx = barGfxNode.addComponent(Graphics);
    statPanel.addChild(barGfxNode);

    const statRows: Array<{
      name: string;
      valText: string;
      ratio: number;
      color: string;
    }> = [
      {
        name: '生命值',
        valText: `${cs.maxHp}  (+${gr.maxHp}/级)`,
        ratio: cs.maxHp / 1100,
        color: '#5CE38C',
      },
      {
        name: '蓝量值',
        valText: `${cs.maxMp}  (+${gr.maxMp}/级)`,
        ratio: cs.maxMp / 160,
        color: '#55B4FF',
      },
      {
        name: '攻击力',
        valText: `${cs.attack}  (+${gr.attack}/级)`,
        ratio: cs.attack / 120,
        color: '#FF9852',
      },
      {
        name: '攻击范围',
        valText: `${cs.range}  (+${gr.range}/级)`,
        ratio: cs.range / 360,
        color: '#8CE6FF',
      },
      {
        name: '暴击率',
        valText: `${Math.round(cs.critRate * 100)}%  (暴伤${Math.round(cs.critDamage * 100)}%)`,
        ratio: cs.critRate / 0.45,
        color: '#FFD452',
      },
      {
        name: '物理护甲',
        valText: `${Math.round(cs.armor * 100)}%  (+${Math.round(gr.armor * 100)}%/级)`,
        ratio: cs.armor / 0.5,
        color: '#B0BEC5',
      },
      {
        name: '魔法抗性',
        valText: `${Math.round(cs.magicResist * 100)}%  (+${Math.round(gr.magicResist * 100)}%/级)`,
        ratio: cs.magicResist / 0.5,
        color: '#C78BFF',
      },
    ];

    statRows.forEach((row, i) => {
      const ry = 114 - i * 42;
      const nLbl = this.createLabel(
        statPanel,
        'SN_' + i,
        -246,
        ry - 14,
        120,
        28,
        16,
        true,
      );
      nLbl.horizontalAlign = Label.HorizontalAlign.LEFT;
      nLbl.string = row.name;
      nLbl.color = hexToColor('#E4EEFF');

      const vLbl = this.createLabel(
        statPanel,
        'SV_' + i,
        214,
        ry - 14,
        196,
        28,
        15,
        false,
      );
      vLbl.horizontalAlign = Label.HorizontalAlign.RIGHT;
      vLbl.string = row.valText;
      vLbl.color = hexToColor('#FFE9B8');

      const barX = -168;
      const barW = 266;
      const clamped = Math.max(0.08, Math.min(1, row.ratio));
      bgfx.fillColor = new Color(10, 14, 24, 220);
      bgfx.roundRect(barX, ry - 8, barW, 16, 8);
      bgfx.fill();
      bgfx.fillColor = hexToColor(row.color);
      bgfx.roundRect(barX + 2, ry - 6, (barW - 4) * clamped, 12, 6);
      bgfx.fill();
    });

    // Bottom Hero Picker Strip (5 AI Heroes)
    const stripY = -318;
    const ids = ConfigStore.heroIds;
    const gap = 132;
    const startX = -gap * 2;
    ids.forEach((hid, i) => {
      const hc = ConfigStore.getHero(hid);
      const active = hid === previewId;
      const isCmd = hid === curHero;
      const slot = createUINode('HeroSlot_' + hid, 118, 134);
      slot.setPosition(startX + i * gap, stripY, 0);
      this.drawStyledCard(
        slot.addComponent(Graphics),
        118,
        134,
        active ? new Color(36, 62, 92, 250) : new Color(24, 28, 42, 235),
        hexToColor(active ? hc.colorHex : '#6B7792'),
        16,
      );
      root.addChild(slot);

      const sf = this.assets.heroSprites.get(hc.sprites.idle);
      if (sf) {
        const av = createUINode('Av', 76, 88);
        av.setPosition(0, 12, 0);
        const sp = av.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.spriteFrame = sf;
        slot.addChild(av);
      }

      const nl = this.createLabel(slot, 'NL', 0, -48, 112, 24, 14, true);
      nl.string = isCmd ? `★ ${hc.title}` : hc.title;
      nl.color = hexToColor(active ? '#FFF2B8' : '#C8D8EE');

      this.bindBounceTap(slot, () => {
        this.playUiClick('tower');
        this.heroHallPreview = hid;
        this.showHeroHall();
      });
    });

    // Set as Active Commander CTA
    const isAlready = previewId === curHero;
    this.buildGlassButton(
      root,
      'SetCommanderBtn',
      0,
      -490,
      420,
      78,
      isAlready ? `✓ 当前出战大统领：${cfg.title}` : `设为出战大统领 · ${cfg.title}`,
      isAlready
        ? new Color(42, 98, 72, 240)
        : new Color(168, 62, 24, 255),
      hexToColor(isAlready ? '#86F2BE' : '#FFE07A'),
      () => {
        if (!isAlready) {
          this.host.setSelectedHero(previewId);
          this.playUiClick('upgrade');
          this.showHeroHall();
        }
      },
      22,
    );
  }

  public tick(dt: number): void {
    if (this.activeView === 'none') return;
    this.elapsed += Math.min(0.05, dt);

    // 1. Theme-matched ambient living ecosystem
    this.ambientLife?.tick(dt);

    // 2. Home screen subtle breathing animations
    if (this.activeView === 'home') {
      if (this.homeTitleNode && this.homeTitleNode.isValid) {
        const s = 1 + Math.sin(this.elapsed * 1.8) * 0.014;
        this.homeTitleNode.setScale(s, s, 1);
      }
      if (this.homeHeroStage && this.homeHeroStage.isValid) {
        const bob = Math.sin(this.elapsed * 2.4) * 7;
        this.homeHeroStage.setPosition(0, 58 + bob, 0);
      }
      if (this.homeHeroAuraGfx && this.homeHeroAuraGfx.isValid) {
        const g = this.homeHeroAuraGfx;
        g.clear();
        const pulse = 0.65 + 0.35 * Math.sin(this.elapsed * 2.8);
        const c = this.homeAuraColor;
        g.fillColor = new Color(c.r, c.g, c.b, Math.round(52 * pulse));
        g.ellipse(0, 0, 148, 44);
        g.fill();
        g.lineWidth = 2.6;
        g.strokeColor = new Color(c.r, c.g, c.b, Math.round(170 * pulse));
        g.ellipse(0, 0, 126 + pulse * 10, 34 + pulse * 4);
        g.stroke();
      }
      if (this.homePlayPulseGfx && this.homePlayPulseGfx.isValid) {
        const g = this.homePlayPulseGfx;
        g.clear();
        const t = (this.elapsed * 0.9) % 1;
        const alpha = Math.round((1 - t) * 135);
        const pad = t * 24;
        g.lineWidth = 3;
        g.strokeColor = new Color(255, 224, 120, alpha);
        g.roundRect(
          -178 - pad,
          -44 - pad * 0.5,
          356 + pad * 2,
          88 + pad,
          24,
        );
        g.stroke();
      }
      if (this.homePlayBtnNode && this.homePlayBtnNode.isValid) {
        const s = 1 + Math.sin(this.elapsed * 3.0) * 0.018;
        this.homePlayBtnNode.setScale(s, s, 1);
      }
    }

    // 3. World select smooth carousel lerp & floating island bob
    if (this.activeView === 'worlds') {
      this.updateCarouselLayout(dt);
    }

    // 4. Hero hall gentle breathing
    if (
      this.activeView === 'heroes' &&
      this.heroHallSpriteNode &&
      this.heroHallSpriteNode.isValid
    ) {
      this.heroHallSpriteNode.setPosition(
        -196,
        4 + Math.sin(this.elapsed * 2.4) * 5,
        0,
      );
    }
  }

  private updateCarouselLayout(dt: number): void {
    const target = this.selectedWorldIndex + this.worldDragOffset;
    if (dt > 0) {
      const k = Math.min(1, dt * 11);
      this.carouselVisualIndex += (target - this.carouselVisualIndex) * k;
    } else {
      this.carouselVisualIndex = target;
    }

    // Sort draw order so center card renders on top
    const ordered = this.worldCards
      .map((handle, idx) => ({
        handle,
        idx,
        dist: Math.abs(idx - this.carouselVisualIndex),
      }))
      .sort((a, b) => b.dist - a.dist);

    for (let i = 0; i < ordered.length; i++) {
      const { handle, idx, dist } = ordered[i];
      if (!handle.node.isValid) continue;
      handle.node.setSiblingIndex(i);
      const offset = idx - this.carouselVisualIndex;
      const x = offset * 375;
      const scale = Math.max(0.72, 1 - dist * 0.22);
      const bob =
        dist < 0.45 ? Math.sin(this.elapsed * 2.1 + idx) * 7 * (1 - dist) : 0;
      const y = -dist * 26 + bob;
      handle.node.setPosition(x, y, 0);
      handle.node.setScale(scale, scale, 1);

      const g = handle.borderGfx;
      g.clear();
      const accent = hexToColor(handle.def.accentHex);
      const activeGlow = Math.max(0, 1 - dist * 1.4);
      // Drop shadow
      g.fillColor = new Color(6, 8, 16, 175);
      g.roundRect(-219, -286, 438, 566, 26);
      g.fill();
      // Card frame
      g.fillColor = new Color(24, 22, 30, 255);
      g.roundRect(-215, -280, 430, 560, 24);
      g.fill();
      g.lineWidth = activeGlow > 0.3 ? 5 : 2.5;
      g.strokeColor = new Color(
        accent.r,
        accent.g,
        accent.b,
        Math.round(115 + 140 * activeGlow),
      );
      g.roundRect(-215, -280, 430, 560, 24);
      g.stroke();
    }
  }

  private showToastBanner(parent: Node, message: string): void {
    const old = parent.getChildByName('LobbyToast');
    if (old) old.destroy();
    const toast = createUINode('LobbyToast', 560, 54);
    toast.setPosition(0, -196, 0);
    this.drawStyledCard(
      toast.addComponent(Graphics),
      560,
      54,
      new Color(44, 20, 20, 245),
      hexToColor('#FFAE66'),
      14,
    );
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
    this.drawStyledCard(
      node.addComponent(Graphics),
      w,
      h,
      new Color(32, 24, 22, 238),
      hexToColor('#DFAF5E'),
      h * 0.5,
    );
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
    const node = createUINode('Arrow_' + glyph, 64, 64);
    node.setPosition(x, y, 0);
    const g = node.addComponent(Graphics);
    g.fillColor = new Color(24, 22, 32, 225);
    g.circle(0, 0, 30);
    g.fill();
    g.lineWidth = 2.5;
    g.strokeColor = hexToColor('#F0C46B');
    g.circle(0, 0, 30);
    g.stroke();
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
  ): { node: Node; bg: Graphics; label: Label } {
    const node = createUINode(name, w, h);
    node.setPosition(x, y, 0);
    const bg = node.addComponent(Graphics);
    this.drawStyledCard(bg, w, h, fill, border, 18);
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
    return { node, bg, label };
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
    const g = plate.addComponent(Graphics);
    g.fillColor = hexToColor('#18110E');
    g.roundRect(-size * 0.5 - 3, -size * 0.5 - 3, size + 6, size + 6, 6);
    g.fill();
    g.lineWidth = 2;
    g.strokeColor = hexToColor(edgeHex);
    g.roundRect(-size * 0.5 - 2, -size * 0.5 - 2, size + 4, size + 4, 5);
    g.stroke();

    const img = createUINode('Img', size, size);
    const sp = img.addComponent(Sprite);
    sp.sizeMode = Sprite.SizeMode.CUSTOM;
    sp.spriteFrame = sf;
    plate.addChild(img);
    parent.addChild(plate);
  }

  private drawStyledCard(
    g: Graphics,
    w: number,
    h: number,
    fill: Color,
    border: Color,
    radius: number,
  ): void {
    g.clear();
    g.fillColor = new Color(10, 8, 12, 145);
    g.roundRect(-w * 0.5, -h * 0.5 - 4, w, h, radius);
    g.fill();
    g.fillColor = fill;
    g.roundRect(-w * 0.5, -h * 0.5, w, h, radius);
    g.fill();
    // Subtle top gloss highlight
    g.fillColor = new Color(255, 255, 255, 24);
    g.roundRect(-w * 0.5 + 4, 2, w - 8, h * 0.5 - 6, Math.max(4, radius - 4));
    g.fill();
    g.lineWidth = 2.4;
    g.strokeColor = border;
    g.roundRect(-w * 0.5, -h * 0.5, w, h, radius);
    g.stroke();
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
