import {
  Color,
  Graphics, UITransform,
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
import {researchStatus,research,branches,soldiers,population,cards,grades,profile,scenario,unlocked,wars,difficulties} from '../core/Campaign';
import { GameState } from '../core/GameState';
import { DouyinPlatform } from '../platform/DouyinPlatform';
import { AssetBundle, hexToColor } from './BattleRenderer';
import { createUINode } from './UiNodeUtils';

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
  private elementBadgeLabel!: Label;
  private speedBtn!: ButtonParts;
  private leftWarnBanner!: ButtonParts;
  private rightWarnBanner!: ButtonParts;
  private centerWarn!:ButtonParts;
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
    this.action=this.button(this.root,25,574-this.topSafeOffset,146,'指挥',()=>{if(this.latestState?.run)this.tactical(this.latestState);});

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
    this.elementBadgeLabel = this.createLabel(bar, 'ElBadge', -194, -20, 275, 32, 16, false);

    this.topInfoLabel.string='';this.elementBadgeLabel.string='';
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

  private updateLaneWarning(state: GameState, lane: 'left' | 'right' | 'center', banner: ButtonParts): void {
    const groups = state.waveWarnings.filter(w => w.lane === lane);
    banner.node.active = groups.length > 0;
    if (!groups.length) return;
    const names = {
      'goblin-grunt': '杂兵', 'swift-spider': '蜘蛛', 'shield-goblin': '盾兵',
      'goblin-shaman': '萨满', 'goblin-giant': '巨人',
    };
    const units = groups.map(w => (state.run?w.enemyName:names[w.enemyId]) + '×' + w.count).join(' ');
    banner.label.fontSize=16;
    banner.label.string = (lane === 'left' ? '左 ' : lane==='center'?'中 ':'右 ') +
      Math.ceil(groups[0].secondsLeft) + '秒 · ' + units;
  }

  private buildLaneWarnings(): void {
    const warnY = 516 - this.topSafeOffset;
    this.leftWarnBanner = this.createActionButton(
      this.root,
      'LeftWarn',
      -230,
      warnY,
      220,
      34,
      '',
      new Color(175, 38, 38, 230),
      () => {},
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
      () => {},
    );
    this.rightWarnBanner.node.active = false;
    this.centerWarn=this.createActionButton(this.root,'CenterWarn',0,warnY,220,34,'',new Color(150,51,43,228),()=>{});
    this.centerWarn.node.active=false;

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

  private deckArt='';
  private refreshDeckArt(hero:string,weapon:string){
    const key=hero+'/'+weapon;
    if(this.deckArt===key)return;
    this.deckArt=key;
    const skill=hero==='claude'?0:hero==='deepseek'?22:11;
    const special=Object.keys(ConfigStore.superweapons).indexOf(weapon);
    for(const [btn,icon] of [[this.skillBtn,'icons3-'+skill],[this.superweaponBtn,'icons2-'+(24+Math.max(0,special)%12)]] as const){
      btn.node.getChildByName('Gilt')?.destroy();
      this.framed(btn.node,icon,0,30,54);
      btn.label.node.setPosition(0,-17,0);
      btn.label.fontSize=17;
      btn.subLabel!.node.setPosition(0,-44,0);
      btn.subLabel!.fontSize=14;
    }
  }

  public sync(state: GameState | null, inputMode: InputMode): void {
    this.latestState = state;
    if(this.isModalOpen())return;
    if(state?.run){
      const a=state.run;
      if(a.mode==='draft'){this.draft(state);return;}
      if(a.mode==='supply'){this.tactical(state);return;}
      this.action.label.string=a.mode==='ready'?'开波 '+Math.ceil(state.readyAt-state.elapsedTime)+'秒':'指挥 · 科技';
    }
    if (!state) {
      return;
    }

    const swCfg = ConfigStore.superweapons[state.activeSuperweapon];
    const elCfg = ConfigStore.elements[state.activeElement];

    this.topInfoLabel.string = `${state.level.name}  波次 ${state.run?.label??state.currentWave}  生命 ${state.baseHp}/${state.baseMaxHp}  金币 ${state.gold}`;
    this.elementBadgeLabel.string = state.run?.forecast||`元素: ${elCfg.name}  |  超武: ${swCfg.name}`;
    this.elementBadgeLabel.color = new Color(255,210,130,255);

    this.speedBtn.label.string = `${state.settings.speedMultiplier}x`;

    this.updateLaneWarning(state, 'left', this.leftWarnBanner);
    this.updateLaneWarning(state, 'right', this.rightWarnBanner);
    this.updateLaneWarning(state,'center',this.centerWarn);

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


  public progress=DouyinPlatform.getStorage('forest-v2',profile());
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
  public showMenuModal(){
    this.clearModal();this.activeModalKind='menu';
    const f=this.progress;
    const p=this.picture(this.modalRoot,'world',0,0,720,1280);
    p.on(Node.EventType.TOUCH_END,(e:{propagationStopped:boolean})=>{e.propagationStopped=true;});
    const bar=(y:number,w:number,h:number)=>{
      const panel=createUINode('MapRibbon',w,h);p.addChild(panel);panel.setPosition(0,y,0);
      this.drawRoundedPanel(panel.addComponent(Graphics),w,h,new Color(37,28,25,244),hexToColor('#DBAB5A'));
      return panel;
    };
    const head=bar(583-this.topSafeOffset*.35,686,92);
    this.createLabel(head,'Chapter',-153,0,325,60,31,true).string='哥布林之森';
    this.framed(head,'icons3-35',52,0,44);
    this.createLabel(head,'Scrolls',123,0,86,48,21,true).string=String(f.scrolls);
    const stars=this.createLabel(head,'Stars',240,0,147,48,21,true);
    stars.string='★ '+Object.values(f.stars).reduce((a,b)=>a+b,0)+'/135';stars.color=hexToColor('#FFD56C');
    // Coordinates follow the painted trail on the 940 × 1672 chapter illustration.
    const stops=[[579,1420],[636,1335],[472,1295],[299,1215],[345,1120],[526,1053],[487,958],[360,883],[523,799],[683,706],[502,649],[314,561],[542,477],[457,346],[543,205]];
    let current=1;
    for(let i=1;i<=15;i++)if(unlocked(f,i,0))current=i;
    stops.forEach(([px,py],j)=>{
      const i=j+1,level=scenario(i,0),active=i===current,open=i<=current;
      const x=px*720/940-360,y=640-py*1280/1672;
      const pin=createUINode('Stage'+i,88,84);p.addChild(pin);pin.setPosition(x,y,0);
      const g=pin.addComponent(Graphics);
      const radius=active?37:i===15?34:28;
      const disk=(r:number,dy:number,color:string)=>{g.fillColor=hexToColor(color);g.circle(0,dy,r);g.fill();};
      disk(radius+3,-4,'#211712');disk(radius+2,0,'#402716');
      disk(radius,0,active?'#FFF1A0':open?'#F3C65C':'#BEA784');
      disk(radius-4,0,'#5D3519');disk(radius-7,0,active?'#B63E1E':open?'#237456':'#483E32');
      const number=this.createLabel(pin,'Number',0,1,62,49,active?32:23,true);
      number.string=''+i;number.color=hexToColor(open?'#FFF9D2':'#DED2BB');
      const n=f.stars[level.id]??0;
      if(n){
        const badge=this.createLabel(pin,'Stars',0,-29,86,27,17,true);
        badge.string='★'.repeat(n);badge.color=hexToColor('#FFDA5C');
        badge.enableOutline=true;badge.outlineWidth=2;badge.outlineColor=hexToColor('#362414');
      }
      pin.on(Node.EventType.TOUCH_END,(e:{propagationStopped:boolean})=>{
        e.propagationStopped=true;
        if(open){this.selectedMenuLevel=level;this.selectHero();}
        else note.string=level.name+' · 先通关 '+scenario(i-1,0).name;
      });
    });
    const footer=bar(-557,692,144);
    const note=this.createLabel(footer,'Next',0,41,640,37,20,true);
    note.string='第一章    ◆    '+current+'  '+scenario(current,0).name;
    note.color=hexToColor('#FFE29B');
    const start=this.button(footer,0,-19,248,'进入关卡',()=>{this.selectedMenuLevel=scenario(current,0);this.selectHero();});
    this.drawRoundedPanel(start.bg,248,66,new Color(158,58,26),hexToColor('#FFDA74'));
    start.label.fontSize=24;
    const lab=this.button(footer,-230,-19,189,'研究院',()=>this.research());
    this.inset(lab,189,'icons1-6',36);
    const endless=unlocked(f,15,3);
    const infinity=this.button(footer,230,-19,189,f.checkpoint?'继续无尽':'无尽模式',()=>{
      if(!endless){note.string='通关 1-15 暴君王座后开启无尽模式';return;}
      this.selectedMenuLevel=scenario(15,3);
      if(f.checkpoint){this.clearModal();this.cb.onStartMatch(this.selectedMenuLevel,this.selectedMenuHero);}
      else this.selectHero();
    });
    this.inset(infinity,189,'icons2-29',36);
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
            DouyinPlatform.setStorage('forest-v2',this.progress);this.research(tree);
          }
        },effect+'\n'+(n<max?cost+'卷 · ':'')+reason);
      this.inset(card,300,'icons3-'+([0,11,22][tree]+i),69,allowed?'#FFE09C':'#AB9472');
      card.label.node.setPosition(43,25,0);card.label.color=hexToColor('#FFE0A6');
      card.subLabel!.node.getComponent(UITransform)!.height=51;
      card.subLabel!.node.setPosition(43,-17,0);
    });
    this.button(p,0,-519,300,'返回选关',()=>this.showMenuModal());
  }
  private draft(s:GameState,replacing=-1){
    this.clearModal();this.activeModalKind='stats';
    const a=s.run!,p=this.createModalBackdrop(636,1000,replacing>=0?'选择替换的赐福':'战场赐福 · '+grades[a.grade]);
    const name=(id:number)=>cards[Math.floor(id/100)][id%100*2];
    const apply=(id:number,replace=-1)=>{s.choose(id,replace);this.clearModal();if(a.mode==='draft')this.draft(s,id);};
    if(replacing>=0){
      a.relics.forEach((id,i)=>this.button(p,i%2?140:-140,330-105*Math.floor(i/2),262,name(id),()=>apply(replacing,id)));
      this.button(p,0,-380,280,'返回',()=>this.draft(s));return;
    }
    this.createLabel(p,'Hint',0,363,570,62,18,true).string=a.label+'  '+a.forecast;
    a.choices.forEach((id,i)=>{
      const card=this.createActionButton(p,'Blessing'+i,-55,228-i*174,435,145,name(id),
        [new Color(67,90,119,255),new Color(147,93,27,255),new Color(103,59,171,255)][a.grade],
        ()=>apply(id),cards[a.grade][id%100*2+1]);
      const index=[0,39,79][a.grade]+id%100;
      const rim=['#CBDADD','#FFCF56','#B59AFF'][a.grade];
      this.drawRoundedPanel(card.bg,435,145,[new Color(47,63,70),new Color(95,51,17),new Color(65,34,103)][a.grade],hexToColor(rim));
      this.inset(card,435,'icons'+Math.floor(index/36)+'-'+index%36,110,rim);
      card.label.fontSize=26;card.label.color=hexToColor(rim);card.label.node.setPosition(63,26,0);
      card.subLabel!.fontSize=17;card.subLabel!.lineHeight=24;card.subLabel!.node.getComponent(UITransform)!.height=61;
      card.subLabel!.color=hexToColor('#FFF3D9');
      this.button(p,227,228-i*174,94,'刷新',()=>{s.refresh(i);this.draft(s);},!a.refreshed[i]);
    });
    this.createLabel(p,'Owned',0,-280,565,100,16,false).string='已装备  '+(a.relics.map(name).join(' · ')||'无');
    if(a.freeRedraw)this.button(p,175,-395,205,'免费全换',()=>{s.redraw();this.draft(s);});
    this.button(p,a.freeRedraw?-123:0,-395,320,'放弃 · 获得40金币',()=>apply(-1));
  }
  private tactical(s:GameState){
    this.clearModal();this.activeModalKind='stats';
    const a=s.run!,p=this.createModalBackdrop(646,1030,a.mode==='supply'?'首领已击败 · 选择补给':'战场指挥 · '+a.label);
    this.createLabel(p,'War',0,285,580,265,17,false).string=[a.forecast,...a.active.map(i=>wars[i][1]+' · '+wars[i][2]),'本局击杀 '+a.kills+'   已获卷轴 '+a.earned].join('\n');
    if(a.mode==='supply'){
      ['修复基地 3 点','获得100金币','下轮免费换牌'].forEach((name,i)=>this.button(p,0,77-i*88,430,name,()=>{s.supply(i);this.clearModal();},i!==0||s.baseHp<s.baseMaxHp));
    }else{
      ['陨石','闪电','援军'].forEach((name,i)=>{
        const cd=Math.ceil(a.techCd[i]);
        this.button(p,(i-1)*195,98,180,name+(s.progress.tech[i]?cd?' '+cd+'秒':' 就绪':' 未解锁'),()=>{
          this.clearModal();this.cb.aim({type:'tech',index:i});
        },!!s.progress.tech[i]&&!cd&&a.mode==='fight');
      });
      if(a.mode==='ready')this.button(p,0,7,450,'提前开波',()=>{s.startEarly();this.clearModal();});
      this.button(p,0,-410,330,'返回战斗',()=>this.clearModal());
    }
    if(a.endless){
      this.button(p,0,-195,455,'全军训练 '+a.trained+'/10 · 100金币',()=>{
        s.gold-=100;a.trained++;a.bought=true;this.tactical(s);
      },a.trained<10&&!a.bought&&s.gold>=100);
      this.button(p,0,-290,455,'撤离并结算 · 清除当前无尽存档',()=>{s.withdraw();this.clearModal();});
    }
  }

  private selectHero(): void {
    this.clearModal();
    this.activeModalKind = 'menu';

    const panel = this.createModalBackdrop(684, 1140, this.selectedMenuLevel.name+' · 选择统领');

    this.button(panel,-235,418,150,'返回选关',()=>this.showMenuModal());
    const s=this.selectedMenuLevel.stage!;
    if(this.selectedMenuLevel.difficulty!==3){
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
          if(fac==='matrix'&&state.run){
            this.activeModalKind='build';
            const chooser=this.createModalBackdrop(550,610,'选择矩阵元素');
            const start=Math.floor(state.run.roll(state.run.next,Number(slotId.slice(1))+31)*5);
            for(let k=0;k<3;k++){
              const el=ConfigStore.elementTypes[(start+k)%5],cfg=ConfigStore.elements[el];
              this.createActionButton(chooser,'Element',0,135-k*134,480,110,cfg.name,new Color(46,62,91,255),()=>{
                if(state.buildTower(slotId,'matrix'))state.getTowerAtSlot(slotId)!.element=el;
                this.clearModal();
              },cfg.shortDesc);
            }
            this.button(chooser,0,-230,230,'返回',()=>this.showSlotBuildModal(state,slotId));return;
          }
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
        descText = '建造时从三个元素中选择 · 三级解锁元素反应';
        iconKey = `matrix-${state.activeElement}`;
      } else if (fac === 'superweapon') {
        titleText = `${cfg.name} · ${swCfg.name}`;
        descText = swCfg.shortDesc;
        iconKey = `superweapon-${state.activeSuperweapon}`;
      }

      const facSf = this.assets.art.get('troops-'+(12+ConfigStore.facilityOrder.indexOf(fac)));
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
      costLbl.string = `${state.price(fac)}G`;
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
    tip.string = `大统领【${ConfigStore.getHero(state.commander.heroId).title}】已独占出战，请选择兵营驻守英雄（${state.price('barracks')}G）：`;
    tip.color = new Color(200, 225, 255, 255);

    if(!available.length)this.button(panel,0,40,440,'建立无英雄兵营',()=>{
      if(state.buildTower(slotId,'barracks'))this.formation(state,slotId);
    });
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
      dl.string = '随行  '+state.escorts[hid].map(i=>soldiers[i]).join(' · ')+'\n生命 '+g.maxHp+'   攻击 '+g.attack+' '+dmgLbl+'   射程 '+g.range;
      dl.fontSize=16;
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

  public formation(state:GameState,slotId:string,group=0){
    const t=state.getTowerAtSlot(slotId)!;
    this.clearModal();this.activeModalKind='tower';
    const p=this.createModalBackdrop(650,1100,'自由编队 · '+slotId);
    const team=t.squad!;
    const used=team.reduce((n,m)=>n+population[m.role],0);
    this.createLabel(p,'Pop',0,442,600,48,19,true).string='全营人口 '+used+'/'+state.capacity(t)+'  ·  选择兵种后自动出营，阵亡自动补充';
    for(let j=0;j<2;j++)this.button(p,j?143:-143,375,270,(group===j?'◆ ':'')+(j?'第二队 · 三级':'第一队'),()=>this.formation(state,slotId,j),j===0||t.level>=3);
    soldiers.forEach((name,i)=>{
      const x=i%2?151:-151,y=275-92*Math.floor(i/2);
      const n=team.filter(m=>m.role===i&&m.group===group).length;
      const change=(remove:boolean)=>{state.recruit(t,i,group,remove);this.formation(state,slotId,group);};
      this.button(p,x-104,y,52,'－',()=>change(true),n>0);
      this.framed(p,'troops-'+i,x-45,y,56);
      this.createLabel(p,'Job',x+32,y,86,68,16,true).string=name+' ×'+n+'\n'+population[i]+'人口';
      this.button(p,x+104,y,52,'＋',()=>change(false),used+population[i]<=state.capacity(t));
    });
    this.button(p,0,-293,525,'设置第'+(group+1)+'队驻守区域',()=>{this.clearModal();this.cb.aim({type:'rally',slotId,group});});
    this.button(p,-142,-380,255,'召回本队',()=>{state.setRally(slotId,t.x,t.y,group);this.clearModal();});
    this.button(p,142,-380,255,'设施详情',()=>this.showTowerActionModal(state,slotId));
    this.button(p,0,-464,325,'完成编队',()=>this.clearModal());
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
      const atk = Math.round((tower.heroAttack ?? g.attack) * (1 + (tower.level - 1) * state.balance.economy.towerLevelDamageBonus));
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
          ? '正在供能，每升一级增加基础供能的40%。可切换为主塔。'
          : '独立运作（附近无其他光绫塔）。';
    } else if (tower.facility === 'matrix') {
      const el = ConfigStore.elements[tower.element??state.activeElement];
      title = `元素矩阵 · ${el.name} Lv.${tower.level}`;
      detail = el.shortDesc + '\n直击 ' + Math.round(el.baseDamage *
        (1 + (tower.level - 1) * state.balance.economy.towerLevelDamageBonus)) +
        ' · 射程 ' + el.range + ' · 间隔 ' + el.attackInterval + '秒';
    } else if (tower.facility === 'superweapon') {
      const sw = ConfigStore.superweapons[state.activeSuperweapon];
      title = `超级武器 · ${sw.name} Lv.${tower.level}`;
      detail = sw.shortDesc + (state.activeSuperweapon === 'nuke' ? '\n升级提高首击伤害。' : '\n升级提高友军攻击，三级额外转化一个目标。');
    }

    const panel = this.createModalBackdrop(580, 600, title);
    const desc = this.createLabel(panel, 'Desc', 0, 156, 520, 130, 16, false);
    const stat=state.towerStats(tower);
    const next=state.towerStats(tower,Math.min(3,tower.level+1));
    const change=tower.guard?'驻守 '+stat.deployment+' → '+next.deployment+'  复活 '+stat.respawn+' → '+next.respawn+' 秒':
      tower.facility==='superweapon'?'冷却 '+stat.cooldown+' → '+next.cooldown+' 秒':
      '射程 '+stat.range+' → '+next.range+'  伤害倍率 '+stat.damage.toFixed(2)+' → '+next.damage.toFixed(2);
    desc.string=detail+'\n'+(tower.level>=3?'本章已满级 · 四级需第二章':change);
    desc.color = new Color(215, 232, 250, 255);

    let btnY = 48;
    if (tower.facility !== 'superweapon' && !(tower.facility === 'prism' && tower.prismMultiplier === 0)) {
      const modes = ['auto', 'front', 'heavy', 'support'] as const;
      const labels = ['自动', '最前排', '当前血量最高', '萨满优先'];
      const index = modes.indexOf(tower.priority ?? 'auto');
      this.createActionButton(panel, 'TargetBtn', 0, btnY, 360, 54,
        '目标：' + labels[index] + '（点击切换）', new Color(45, 93, 148, 255), () => {
          tower.priority = modes[(index + 1) % modes.length];
          this.showTowerActionModal(state, slotId);
        });
      btnY -= 66;
    }
    if(tower.guard){
      if(tower.squad)this.button(panel,132,btnY,185,'自由编队',()=>this.formation(state,slotId));
      this.button(panel,-100,btnY,248,'⚑ 插旗 · 全队移动',()=>{
        this.clearModal();this.cb.aim({type:'rally',slotId});
      });btnY-=66;
    }
    if (tower.level < (state.run?3:5)) {
      const upCost = state.price(tower.facility,tower.level);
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
      tower.totalSpent * (state.run?.has(8)?.9:state.balance.economy.sellRefundRatio),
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
    const panel = this.createModalBackdrop(520, 560, '画面与声音');
    if(activeState)this.button(panel,0,152,360,'战斗音效 · '+(activeState.soundOn?'开启':'关闭'),()=>{
      activeState.soundOn=!activeState.soundOn;
      DouyinPlatform.setStorage('forest-sound',activeState.soundOn);
      this.showSettingsModal(activeState);
    });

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
      state.run?.endless?'无尽守城 · 本局结算':win ? '守卫成功!' : '防线失守 · 基地被突破',
    );

    const summary = this.createLabel(panel, 'Summary', 0, 58, 520, 140, 20, false);
    const heroTitle = ConfigStore.getHero(state.commander.heroId).title;
    if (win) {
      summary.string = `关卡【${state.level.name}】通关!\n大统领：${heroTitle}\n剩余基地生命：${state.baseHp}/${state.baseMaxHp}`;
      summary.color = new Color(150, 255, 190, 255);
    } else {
      const b = state.firstBreach;
      const breachText = b
        ? `首次失守：第 ${b.wave} 波 · ${b.lane === 'left' ? '左路' : b.lane==='center'?'中路':'右路'} · ${b.enemyName}`
        : '基地生命归零';
      const hint = b ? ({
        'swift-spider': '在漏怪路后段补群攻，切到最前排。',
        'shield-goblin': '用光绫塔打重甲，兵营留给快怪。',
        'goblin-shaman': '前段塔改为萨满优先，减少后续加速。',
        'goblin-giant': '连线光绫塔锁定高血量，留技能清护卫。',
        'goblin-grunt': '在密集路段补矩阵，统领守汇流口。',
      })[b.enemyId] : '';
      summary.string = `关卡【${state.level.name}】失败\n${breachText}\n${hint}\n（重试将保留上次选择的大统领：${heroTitle}）`;
      summary.color = new Color(255, 185, 175, 255);
    }

    if(state.run){
      const a=state.run;
      if(a.endless)summary.string='完整守住 '+a.completed+' 波 · 最佳 '+state.progress.best+' 波\n击杀 '+a.kills;
      summary.string+='\n'+ '★'.repeat(a.stars)+'  本局卷轴 +'+a.earned;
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
    if(this.activeModalKind==='menu')this.picture(this.modalRoot,'world',0,0,720,1280);
    dimG.fillColor = new Color(15, 12, 8, this.activeModalKind==='menu'?92:155);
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
