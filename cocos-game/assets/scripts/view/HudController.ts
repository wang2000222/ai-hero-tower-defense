import {
  Color,
  Graphics,
  Label,
  Node,
  Sprite,
} from 'cc';
import { ConfigStore } from '../config/ConfigStore';
import {
  FacilityType,
  HeroId,
  InputMode,
  LevelConfig,
} from '../config/GameTypes';
import { GameState } from '../core/GameState';
import { DouyinPlatform } from '../platform/DouyinPlatform';
import { AssetBundle, hexToColor } from './BattleRenderer';
import { createUINode } from './UiNodeUtils';

export interface HudCallbacks {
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
  private elementBadgeLabel!: Label;
  private speedBtn!: ButtonParts;
  private leftWarnBanner!: ButtonParts;
  private rightWarnBanner!: ButtonParts;
  private modeBanner!: ButtonParts;

  private cmdAvatarSprite!: Sprite;
  private cmdTitleLabel!: Label;
  private cmdBarGfx!: Graphics;
  private cmdHpLabel!: Label;
  private cmdMpLabel!: Label;
  private cmdStatsHintLabel!: Label;
  private skillBtn!: ButtonParts;
  private superweaponBtn!: ButtonParts;

  private modalRoot: Node;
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

    this.modalRoot = createUINode('ModalRoot', 720, 1280);
    this.root.addChild(this.modalRoot);
  }

  private buildTopBar(): void {
    const barH = 96;
    const barY = 640 - this.topSafeOffset - barH * 0.5;

    const bar = createUINode('TopBar', 704, barH);
    bar.setPosition(0, barY, 0);
    const g = bar.addComponent(Graphics);
    this.drawRoundedPanel(g, 704, barH, new Color(16, 22, 34, 225), new Color(75, 115, 175, 200));
    this.root.addChild(bar);

    this.topInfoLabel = this.createLabel(bar, 'TopInfo', -115, 16, 440, 44, 20, true);
    this.elementBadgeLabel = this.createLabel(bar, 'ElBadge', -115, -20, 440, 32, 16, false);

    this.speedBtn = this.createActionButton(
      bar,
      'SpeedBtn',
      152,
      0,
      74,
      54,
      '1x',
      new Color(42, 74, 120, 255),
      () => this.cb.onToggleSpeed(),
    );
    this.createActionButton(
      bar,
      'SettingsBtn',
      234,
      0,
      72,
      54,
      '设置',
      new Color(52, 62, 82, 255),
      () => this.showSettingsModal(),
    );
    this.createActionButton(
      bar,
      'MenuBtn',
      310,
      0,
      68,
      54,
      '选关',
      new Color(66, 52, 92, 255),
      () => this.cb.onOpenMenu(),
    );
  }

  private buildLaneWarnings(): void {
    const warnY = 472 - this.topSafeOffset * 0.35;
    this.leftWarnBanner = this.createActionButton(
      this.root,
      'LeftWarn',
      -210,
      warnY,
      250,
      46,
      '',
      new Color(175, 38, 38, 230),
      () => {},
    );
    this.leftWarnBanner.node.active = false;

    this.rightWarnBanner = this.createActionButton(
      this.root,
      'RightWarn',
      210,
      warnY,
      250,
      46,
      '',
      new Color(175, 38, 38, 230),
      () => {},
    );
    this.rightWarnBanner.node.active = false;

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
    const deckH = 176;
    const deckY = -640 + deckH * 0.5 + 10;

    const deck = createUINode('BottomDeck', 708, deckH);
    deck.setPosition(0, deckY, 0);
    const g = deck.addComponent(Graphics);
    this.drawRoundedPanel(g, 708, deckH, new Color(15, 20, 32, 235), new Color(75, 110, 165, 210));
    this.root.addChild(deck);

    // Left: Commander portrait + live HP/MP/XP bars + tap for full stats
    const cmdCard = createUINode('CmdInfoCard', 248, 136);
    cmdCard.setPosition(-216, 0, 0);
    const cg = cmdCard.addComponent(Graphics);
    this.drawRoundedPanel(cg, 248, 136, new Color(24, 34, 54, 245), new Color(85, 130, 195, 180));
    cmdCard.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
      if (this.latestState) {
        this.showCommanderStatsModal(this.latestState);
      }
    });
    deck.addChild(cmdCard);

    const avatarNode = createUINode('CmdAvatar', 68, 82);
    avatarNode.setPosition(-84, 4, 0);
    this.cmdAvatarSprite = avatarNode.addComponent(Sprite);
    this.cmdAvatarSprite.sizeMode = Sprite.SizeMode.CUSTOM;
    cmdCard.addChild(avatarNode);

    this.cmdTitleLabel = this.createLabel(cmdCard, 'CmdTitle', 38, 46, 148, 28, 16, true);
    this.cmdTitleLabel.string = 'Lv.1 大统领';

    const barNode = createUINode('CmdBars', 140, 64);
    barNode.setPosition(38, 0, 0);
    this.cmdBarGfx = barNode.addComponent(Graphics);
    cmdCard.addChild(barNode);

    this.cmdHpLabel = this.createLabel(cmdCard, 'CmdHp', 38, 22, 146, 20, 12, false);
    this.cmdHpLabel.color = new Color(165, 245, 185, 255);
    this.cmdHpLabel.string = '血 --/--';

    this.cmdMpLabel = this.createLabel(cmdCard, 'CmdMp', 38, -6, 146, 20, 12, false);
    this.cmdMpLabel.color = new Color(155, 210, 255, 255);
    this.cmdMpLabel.string = '蓝 --/--';

    this.cmdStatsHintLabel = this.createLabel(cmdCard, 'CmdHint', 38, -46, 148, 26, 12, false);
    this.cmdStatsHintLabel.string = '点此看属性 | 点地移动';
    this.cmdStatsHintLabel.color = new Color(185, 215, 245, 255);

    // Center: Commander active skill
    this.skillBtn = this.createActionButton(
      deck,
      'CmdSkillBtn',
      24,
      0,
      202,
      136,
      '统领技',
      new Color(38, 86, 135, 255),
      () => this.cb.onToggleSkillAim(),
      '就绪',
    );

    // Right: Superweapon trigger
    this.superweaponBtn = this.createActionButton(
      deck,
      'SuperBtn',
      238,
      0,
      202,
      136,
      '超级武器',
      new Color(120, 42, 48, 255),
      () => this.cb.onCastSuperweapon(),
      '需先建超武',
    );
  }

  public sync(state: GameState | null, inputMode: InputMode): void {
    this.latestState = state;
    if (!state) {
      return;
    }

    const swCfg = ConfigStore.superweapons[state.activeSuperweapon];
    const elCfg = ConfigStore.elements[state.activeElement];

    this.topInfoLabel.string = `${state.level.name}  波次 ${Math.max(1, state.currentWave)}/${state.totalWaves}  生命 ${state.baseHp}/${state.baseMaxHp}  金币 ${state.gold}`;
    this.elementBadgeLabel.string = `锁定元素: ${elCfg.name}  |  超武: ${swCfg.name}`;
    this.elementBadgeLabel.color = hexToColor(elCfg.colorHex);

    this.speedBtn.label.string = `${state.settings.speedMultiplier}x`;

    const leftWarn = state.waveWarnings.find((w) => w.lane === 'left');
    const rightWarn = state.waveWarnings.find((w) => w.lane === 'right');
    if (leftWarn) {
      this.leftWarnBanner.node.active = true;
      this.leftWarnBanner.label.string = `左路 ${leftWarn.enemyName}x${leftWarn.count} (${Math.ceil(leftWarn.secondsLeft)}s)`;
    } else {
      this.leftWarnBanner.node.active = false;
    }
    if (rightWarn) {
      this.rightWarnBanner.node.active = true;
      this.rightWarnBanner.label.string = `右路 ${rightWarn.enemyName}x${rightWarn.count} (${Math.ceil(rightWarn.secondsLeft)}s)`;
    } else {
      this.rightWarnBanner.node.active = false;
    }

    if (inputMode.type === 'aim_commander_skill') {
      this.modeBanner.node.active = true;
      this.modeBanner.label.string = `点击战场指定位置释放【${ConfigStore.getHero(state.commander.heroId).commanderSkillName}】（点此取消）`;
    } else {
      this.modeBanner.node.active = false;
    }

    const cmd = state.commander;
    const cmdCfg = ConfigStore.getHero(cmd.heroId);
    const cmdSf = this.assets.heroSprites.get(cmdCfg.sprites.idle);
    if (cmdSf && this.cmdAvatarSprite.spriteFrame !== cmdSf) {
      this.cmdAvatarSprite.spriteFrame = cmdSf;
    }
    const downed = cmd.respawnTimer > 0;
    this.cmdTitleLabel.string = downed
      ? `复活 ${Math.ceil(cmd.respawnTimer)}s`
      : `Lv.${cmd.level} ${cmdCfg.title}`;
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
    const barW = 136;
    // HP bar
    bg.fillColor = new Color(12, 16, 26, 220);
    bg.fillRect(-barW * 0.5, 5, barW, 6);
    bg.fillColor = new Color(75, 225, 125, 255);
    bg.fillRect(-barW * 0.5, 5, barW * hpRatio, 6);
    // MP bar
    bg.fillColor = new Color(12, 16, 26, 220);
    bg.fillRect(-barW * 0.5, -21, barW, 6);
    bg.fillColor = new Color(75, 165, 255, 255);
    bg.fillRect(-barW * 0.5, -21, barW * mpRatio, 6);
    // XP bar
    bg.fillColor = new Color(12, 16, 26, 220);
    bg.fillRect(-barW * 0.5, -29, barW, 4);
    bg.fillColor = new Color(255, 210, 75, 255);
    bg.fillRect(-barW * 0.5, -29, barW * xpRatio, 4);

    this.cmdHpLabel.string = `血 ${Math.ceil(cmd.hp)}/${Math.round(cmd.maxHp)}`;
    this.cmdMpLabel.string =
      cmd.xpToNext > 0
        ? `蓝 ${Math.floor(cmd.mp)}/${Math.round(cmd.maxMp)}  经验 ${Math.floor(cmd.xp)}/${cmd.xpToNext}`
        : `蓝 ${Math.floor(cmd.mp)}/${Math.round(cmd.maxMp)}  满级`;

    const cd = cmd.skillCooldownTimer;
    const mpCost = cmdCfg.commanderStats.skillMpCost;
    const enoughMp = cmd.mp >= mpCost;
    const canCast = !downed && cd <= 0 && enoughMp;
    const aiming = inputMode.type === 'aim_commander_skill';
    this.skillBtn.label.string = `${cmdCfg.commanderSkillName} (${mpCost}蓝)`;
    this.skillBtn.subLabel!.string = downed
      ? `复活中 ${Math.ceil(cmd.respawnTimer)}s`
      : cd > 0
        ? `冷却 ${cd.toFixed(1)}s`
        : !enoughMp
          ? `蓝量不足 (需${mpCost})`
          : aiming
            ? '点击地图瞄准'
            : '点击释放主动技';
    this.drawRoundedPanel(
      this.skillBtn.bg,
      202,
      136,
      aiming
        ? new Color(54, 132, 185, 255)
        : !canCast
          ? new Color(34, 42, 56, 230)
          : new Color(36, 90, 148, 255),
      hexToColor(cmdCfg.colorHex, canCast ? 240 : 100),
    );

    const hasSw = state.hasSuperweaponFacility();
    const swCd = state.superweaponCooldown;
    this.superweaponBtn.label.string = swCfg.name;
    this.superweaponBtn.subLabel!.string = !hasSw
      ? '需先建超级武器'
      : swCd > 0
        ? `冷却 ${swCd.toFixed(1)}s`
        : '就绪 · 点击全图释放';
    this.drawRoundedPanel(
      this.superweaponBtn.bg,
      202,
      136,
      hasSw && swCd <= 0
        ? new Color(175, 48, 52, 255)
        : new Color(46, 34, 40, 225),
      hexToColor(swCfg.colorHex, hasSw && swCd <= 0 ? 255 : 100),
    );

    if (state.phase !== 'playing' && this.activeModalKind !== 'result') {
      this.showResultModal(state);
    }
  }

  public clearModal(): void {
    this.modalRoot.removeAllChildren();
    this.activeModalKind = 'none';
  }

  public isModalOpen(): boolean {
    return this.activeModalKind !== 'none';
  }

  public showMenuModal(): void {
    this.clearModal();
    this.activeModalKind = 'menu';

    const panel = this.createModalBackdrop(684, 1140, 'AI 英雄塔防 · 选择统领与关卡');

    this.createLabel(panel, 'LvlHdr', 0, 445, 620, 32, 20, true).string = '1. 选择关卡（首版推荐：双岔古桥）';
    const lvlWidth = 122;
    const lvlStartX = -260;
    const levels = ConfigStore.levels;
    for (let i = 0; i < levels.length; i++) {
      const lvl = levels[i];
      const active = lvl.id === this.selectedMenuLevel.id;
      this.createActionButton(
        panel,
        `Lvl_${lvl.id}`,
        lvlStartX + i * 130,
        395,
        lvlWidth,
        56,
        lvl.name,
        active ? new Color(45, 118, 175, 255) : new Color(34, 42, 62, 255),
        () => {
          this.selectedMenuLevel = lvl;
          this.showMenuModal();
        },
      );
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
          this.showMenuModal();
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
      titleLbl.string = `${cfg.title} (${cfg.aiName})${selected ? '  [已选]' : ''}`;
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
        DouyinPlatform.setStorage('last_commander', chosenHero);
        this.clearModal();
        this.cb.onStartMatch(chosenLvl, chosenHero);
      },
    );
  }

  public showSlotBuildModal(state: GameState, slotId: string): void {
    this.clearModal();
    this.activeModalKind = 'build';

    const panel = this.createModalBackdrop(620, 680, `据点 ${slotId} · 选择建造设施`);
    const goldLbl = this.createLabel(panel, 'GoldTip', 0, 248, 560, 34, 17, false);
    goldLbl.string = `当前可用金币：${state.gold}G（选择要建造的塔）`;
    goldLbl.color = new Color(255, 225, 115, 255);

    const elCfg = ConfigStore.elements[state.activeElement];
    const swCfg = ConfigStore.superweapons[state.activeSuperweapon];

    let y = 158;
    for (const fac of ConfigStore.facilityOrder) {
      const cfg = ConfigStore.facilities[fac];
      const check = state.canBuildTower(slotId, fac);
      const canBuild = check.ok;
      const fill = canBuild
        ? new Color(30, 46, 74, 255)
        : new Color(28, 30, 38, 225);
      const card = this.createActionButton(
        panel,
        `Build_${fac}`,
        0,
        y,
        556,
        104,
        '',
        fill,
        () => {
          if (!canBuild) return;
          this.clearModal();
          this.cb.onConfirmBuildFacility(slotId, fac);
        },
      );
      this.drawRoundedPanel(
        card.bg,
        556,
        104,
        fill,
        hexToColor(cfg.colorHex, canBuild ? 240 : 85),
      );

      let titleText = cfg.name;
      let descText = cfg.shortDesc;
      let iconKey: string = fac;
      if (fac === 'matrix') {
        titleText = `${cfg.name} · ${elCfg.name}`;
        descText = elCfg.shortDesc;
        iconKey = `matrix-${state.activeElement}`;
      } else if (fac === 'superweapon') {
        titleText = `${cfg.name} · ${swCfg.name}`;
        descText = swCfg.shortDesc;
        iconKey = `superweapon-${state.activeSuperweapon}`;
      }

      const facSf = this.assets.facilitySprites.get(iconKey);
      if (facSf) {
        const iconNode = createUINode('FacIcon', 66, 66);
        iconNode.setPosition(-224, 0, 0);
        const sp = iconNode.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.spriteFrame = facSf;
        card.node.addChild(iconNode);
      }

      const textX = facSf ? -12 : -65;
      const textW = facSf ? 310 : 390;
      const tl = this.createLabel(card.node, 'T', textX, 22, textW, 30, 21, true);
      tl.string = titleText;
      tl.color = hexToColor(cfg.colorHex, canBuild ? 255 : 130);

      const dl = this.createLabel(card.node, 'D', textX, -18, textW, 44, 15, false);
      dl.string = canBuild ? descText : (check.reason ?? '暂不可建造');
      dl.color = canBuild
        ? new Color(215, 232, 250, 255)
        : new Color(150, 155, 165, 255);

      const costLbl = this.createLabel(card.node, 'Cost', 212, 0, 110, 42, 22, true);
      costLbl.string = `${cfg.buildCost}G`;
      costLbl.color = canBuild
        ? new Color(255, 220, 90, 255)
        : new Color(255, 105, 105, 255);

      y -= 116;
    }

    this.createActionButton(
      panel,
      'CancelBtn',
      0,
      -286,
      200,
      54,
      '取消',
      new Color(80, 46, 52, 255),
      () => {
        this.clearModal();
        this.cb.onCancelMode();
      },
    );
  }

  public showBarracksPickerModal(state: GameState, slotId: string): void {
    this.clearModal();
    this.activeModalKind = 'barracks';

    const panel = this.createModalBackdrop(620, 680, `据点 ${slotId} · 召唤驻守英雄`);
    const available = state.getAvailableBarracksHeroes();

    const tip = this.createLabel(panel, 'Tip', 0, 240, 560, 42, 16, false);
    tip.string = `大统领【${ConfigStore.getHero(state.commander.heroId).title}】已独占出战，请选择兵营驻守英雄（${ConfigStore.facilities.barracks.buildCost}G）：`;
    tip.color = new Color(200, 225, 255, 255);

    let y = 148;
    for (const hid of available) {
      const cfg = ConfigStore.getHero(hid);
      const card = this.createActionButton(
        panel,
        `Pick_${hid}`,
        0,
        y,
        550,
        96,
        '',
        new Color(28, 42, 66, 255),
        () => {
          this.clearModal();
          this.cb.onConfirmBarracksHero(slotId, hid);
        },
      );
      const sf = this.assets.heroSprites.get(cfg.sprites.idle);
      if (sf) {
        const spNode = createUINode('Avatar', 68, 82);
        spNode.setPosition(-224, 0, 0);
        const sp = spNode.addComponent(Sprite);
        sp.sizeMode = Sprite.SizeMode.CUSTOM;
        sp.spriteFrame = sf;
        card.node.addChild(spNode);
      }
      const tl = this.createLabel(card.node, 'T', 30, 24, 390, 26, 19, true);
      tl.string = `${cfg.title} (${cfg.aiName})`;
      tl.color = hexToColor(cfg.colorHex);
      const g = cfg.garrisonStats;
      const dmgLbl = cfg.damageType === 'magic' ? '法伤' : '物伤';
      const dl = this.createLabel(card.node, 'D', 30, -16, 405, 50, 13, false);
      dl.string = `${cfg.garrisonDesc}\n血${g.maxHp} 蓝${g.maxMp} 攻${g.attack}(${dmgLbl}) 射程${g.range} 暴${Math.round(g.critRate * 100)}% 护甲${Math.round(g.armor * 100)}% 魔抗${Math.round(g.magicResist * 100)}%`;
      y -= 108;
    }

    this.createActionButton(
      panel,
      'CancelBtn',
      0,
      -278,
      200,
      54,
      '返回选塔',
      new Color(80, 46, 52, 255),
      () => {
        this.showSlotBuildModal(state, slotId);
      },
    );
  }

  public showTowerActionModal(state: GameState, slotId: string): void {
    const tower = state.getTowerAtSlot(slotId);
    if (!tower) {
      return;
    }
    this.clearModal();
    this.activeModalKind = 'tower';

    const facCfg = ConfigStore.facilities[tower.facility];
    let title = `${facCfg.name} Lv.${tower.level}`;
    let detail = facCfg.shortDesc;

    if (tower.facility === 'barracks' && tower.heroId) {
      const h = ConfigStore.getHero(tower.heroId);
      const g = h.garrisonStats;
      const dmgLbl = h.damageType === 'magic' ? '法伤' : '物伤';
      const hp = Math.ceil(tower.heroHp ?? g.maxHp);
      const maxHp = Math.round(tower.heroMaxHp ?? g.maxHp);
      const mp = Math.floor(tower.heroMp ?? 0);
      const maxMp = Math.round(tower.heroMaxMp ?? g.maxMp);
      const atk = Math.round(tower.heroAttack ?? g.attack);
      const rng = Math.round(tower.heroRange ?? g.range);
      const critR = Math.round((tower.heroCritRate ?? g.critRate) * 100);
      const critD = Math.round((tower.heroCritDamage ?? g.critDamage) * 100);
      const arm = Math.round((tower.heroArmor ?? g.armor) * 100);
      const mr = Math.round((tower.heroMagicResist ?? g.magicResist) * 100);
      const xpTxt =
        (tower.heroXpToNext ?? 0) > 0
          ? `${Math.floor(tower.heroXp ?? 0)}/${tower.heroXpToNext}`
          : '满级';
      const statusTxt =
        (tower.heroRespawnTimer ?? 0) > 0
          ? ` | 状态: 复活中 ${Math.ceil(tower.heroRespawnTimer ?? 0)}s`
          : '';
      title = `兵营 · ${h.title} (英雄Lv.${tower.heroLevel ?? 1} / 塔Lv.${tower.level})`;
      detail =
        `${h.garrisonDesc}\n` +
        `生命 ${hp}/${maxHp} | 蓝量 ${mp}/${maxMp} | 经验 ${xpTxt}${statusTxt}\n` +
        `攻击 ${atk}(${dmgLbl}) | 射程 ${rng} | 暴击 ${critR}% (${critD}%) | 护甲 ${arm}% | 魔抗 ${mr}%`;
    } else if (tower.facility === 'prism') {
      detail = tower.isPrismMain
        ? `当前为主塔：已连接 ${tower.linkedFeeders.length} 座供能塔，伤害倍率 x${tower.prismMultiplier.toFixed(2)}`
        : tower.prismMultiplier === 0
          ? '当前正在向邻近主塔单向供能，可随时切换为主塔。'
          : '独立运作（附近无其他光绫塔）。';
    } else if (tower.facility === 'matrix') {
      const el = ConfigStore.elements[state.activeElement];
      title = `元素矩阵 · ${el.name} Lv.${tower.level}`;
      detail = el.shortDesc;
    } else if (tower.facility === 'superweapon') {
      const sw = ConfigStore.superweapons[state.activeSuperweapon];
      title = `超级武器 · ${sw.name} Lv.${tower.level}`;
      detail = sw.shortDesc;
    }

    const panel = this.createModalBackdrop(580, 500, title);
    const desc = this.createLabel(panel, 'Desc', 0, 108, 520, 130, 16, false);
    desc.string = detail;
    desc.color = new Color(215, 232, 250, 255);

    let btnY = -30;
    if (tower.level < 3) {
      const upCost = facCfg.upgradeCosts[tower.level - 1];
      const canUp = state.gold >= upCost;
      this.createActionButton(
        panel,
        'UpgradeBtn',
        0,
        btnY,
        360,
        60,
        `升级至 Lv.${tower.level + 1} (${upCost}G)`,
        canUp ? new Color(40, 128, 86, 255) : new Color(55, 58, 66, 255),
        () => {
          if (canUp) {
            this.clearModal();
            this.cb.onUpgradeTower(slotId);
          }
        },
      );
      btnY -= 72;
    }

    if (tower.facility === 'prism' && !tower.isPrismMain) {
      this.createActionButton(
        panel,
        'MainBtn',
        0,
        btnY,
        360,
        56,
        '设为光绫主塔',
        new Color(30, 118, 152, 255),
        () => {
          this.clearModal();
          this.cb.onSetPrismMain(slotId);
        },
      );
      btnY -= 68;
    }

    const refund = Math.round(
      tower.totalSpent * state.balance.economy.sellRefundRatio,
    );
    this.createActionButton(
      panel,
      'SellBtn',
      -105,
      -175,
      195,
      54,
      `拆除 (+${refund}G)`,
      new Color(145, 52, 52, 255),
      () => {
        this.clearModal();
        this.cb.onSellTower(slotId);
      },
    );
    this.createActionButton(
      panel,
      'CloseBtn',
      105,
      -175,
      195,
      54,
      '关闭',
      new Color(56, 66, 86, 255),
      () => this.clearModal(),
    );
  }

  public showSettingsModal(state?: GameState): void {
    const activeState = state ?? this.latestState;
    this.clearModal();
    this.activeModalKind = 'settings';
    const panel = this.createModalBackdrop(520, 420, '视觉与操作设置');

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
    const panel = this.createModalBackdrop(
      580,
      460,
      win ? '防线全胜 · 守卫成功!' : '防线失守 · 基地被突破',
    );

    const summary = this.createLabel(panel, 'Summary', 0, 58, 520, 140, 20, false);
    const heroTitle = ConfigStore.getHero(state.commander.heroId).title;
    if (win) {
      summary.string = `关卡【${state.level.name}】通关!\n大统领：${heroTitle}\n剩余基地生命：${state.baseHp}/${state.baseMaxHp}`;
      summary.color = new Color(150, 255, 190, 255);
    } else {
      const b = state.firstBreach;
      const breachText = b
        ? `首次失守：第 ${b.wave} 波 · ${b.lane === 'left' ? '左路' : '右路'} · ${b.enemyName}`
        : '基地生命归零';
      summary.string = `关卡【${state.level.name}】失败\n${breachText}\n\n（重试将保留上次选择的大统领：${heroTitle}）`;
      summary.color = new Color(255, 185, 175, 255);
    }

    this.createActionButton(
      panel,
      'RetryBtn',
      -125,
      -140,
      220,
      68,
      '保留统领重试',
      new Color(44, 136, 92, 255),
      () => {
        this.clearModal();
        this.cb.onRetrySameCommander();
      },
    );
    this.createActionButton(
      panel,
      'MenuBtn',
      125,
      -140,
      220,
      68,
      '重新选关/统领',
      new Color(62, 74, 112, 255),
      () => {
        this.clearModal();
        this.cb.onOpenMenu();
      },
    );
  }

  private createModalBackdrop(w: number, h: number, title: string): Node {
    const dim = createUINode('ModalDim', 720, 1280);
    const dimG = dim.addComponent(Graphics);
    dimG.fillColor = new Color(6, 10, 18, 195);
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
      new Color(18, 25, 40, 250),
      new Color(95, 145, 220, 235),
    );
    panel.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
    });
    dim.addChild(panel);

    const hdr = this.createLabel(panel, 'ModalTitle', 0, h * 0.5 - 42, w - 40, 44, 26, true);
    hdr.string = title;
    hdr.color = new Color(255, 235, 155, 255);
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

    node.on(Node.EventType.TOUCH_END, (ev: { propagationStopped?: boolean }) => {
      ev.propagationStopped = true;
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
    g.fillColor = fill;
    g.roundRect(-w * 0.5, -h * 0.5, w, h, 12);
    g.fill();
    g.lineWidth = 2.5;
    g.strokeColor = stroke;
    g.roundRect(-w * 0.5, -h * 0.5, w, h, 12);
    g.stroke();
  }
}
