import {
  getHeroRigPartFileName,
  HERO_RIG_PARTS,
  HeroRigPart,
} from './view/HeroRig';
import {
  _decorator, AudioClip, AudioSource, profiler,
  Color,
  Component,
  EventTouch,
  Graphics,
  JsonAsset,
  Label,
  Node,
  ResolutionPolicy, Rect,
  resources,
  screen,
  SpriteFrame,
  UITransform,
  Vec3,
  view,
} from 'cc';
import { ConfigStore } from './config/ConfigStore';
import {
  BalanceConfig,
  EnemiesBundleConfig,
  FacilitiesBundleConfig,
  FacilityType,
  HeroId,
  HeroesBundleConfig,
  InputMode,
  LevelConfig,
  LevelsBundleConfig,
  MapData,
} from './config/GameTypes';
import {battlefield} from './core/Campaign';
import { GameState } from './core/GameState';
import { dist } from './core/MathUtils';
import { DouyinPlatform } from './platform/DouyinPlatform';
import { AssetBundle, BattleRenderer } from './view/BattleRenderer';
import { HudController } from './view/HudController';
import { AnimManifest } from './view/SpriteAnimPlayer';
import { createUINode, ensureUILayerRecursive } from './view/UiNodeUtils';

const { ccclass } = _decorator;

@ccclass('GameBootstrap')
export class GameBootstrap extends Component {
  private loadingNode: Node | null = null;
  private loadingLabel: Label | null = null;
  private touchLayer: Node | null = null;

  private assets: AssetBundle | null = null;
  private renderer: BattleRenderer | null = null;
  private hud: HudController | null = null;
  private gameState: GameState | null = null;

  private inputMode: InputMode = { type: 'normal' };
  private selectedSlotId: string | null = null;

  private lastLevel: LevelConfig | null = null;
  private lastCommander: HeroId = 'deepseek';

  private readonly onViewportResized = (): void => {
    this.applyResponsiveResolution();
  };

  protected onLoad(): void {
    ensureUILayerRecursive(this.node);
    this.applyResponsiveResolution();
    screen.on('window-resize', this.onViewportResized);
    view.on('canvas-resize', this.onViewportResized);

    this.buildLoadingOverlay();
    this.loadAllResources().catch((err) => {
      if (this.loadingLabel) {
        this.loadingLabel.string = `资源加载失败: ${String(err)}`;
      }
      console.error('[GameBootstrap] Load failed:', err);
    });
  }

  protected onDestroy(): void {
    screen.off('window-resize', this.onViewportResized);
    view.off('canvas-resize', this.onViewportResized);
  }

  private applyResponsiveResolution(): void {
    // SHOW_ALL keeps the entire 720x1280 portrait stage visible and centered
    // on both wide PC web browsers and tall/narrow mobile screens without cropping.
    view.setDesignResolutionSize(720, 1280, ResolutionPolicy.SHOW_ALL);
  }

  private buildLoadingOverlay(): void {
    const n = createUINode('LoadingOverlay', 720, 1280);
    const g = n.addComponent(Graphics);
    g.fillColor = new Color(14, 20, 34, 255);
    g.fillRect(-360, -640, 720, 1280);

    const lblNode = createUINode('LoadingLabel', 600, 120);
    const lbl = lblNode.addComponent(Label);
    lbl.string = '正在加载属性配置与战场资源...';
    lbl.fontSize = 26;
    lbl.lineHeight = 34;
    lbl.color = Color.WHITE;
    lbl.horizontalAlign = Label.HorizontalAlign.CENTER;
    lbl.verticalAlign = Label.VerticalAlign.CENTER;
    n.addChild(lblNode);

    this.node.addChild(n);
    this.loadingNode = n;
    this.loadingLabel = lbl;
  }

  private async loadAllResources(): Promise<void> {
    const [
      balanceAsset,
      heroesAsset,
      enemiesAsset,
      facilitiesAsset,
      levelsAsset,
      mapJsonAsset,
    ] = await Promise.all([
      this.loadAsset<JsonAsset>('configs/balance', JsonAsset),
      this.loadAsset<JsonAsset>('configs/heroes', JsonAsset),
      this.loadAsset<JsonAsset>('configs/enemies', JsonAsset),
      this.loadAsset<JsonAsset>('configs/facilities', JsonAsset),
      this.loadAsset<JsonAsset>('configs/levels', JsonAsset),
      this.loadAsset<JsonAsset>('maps/twin-fork-bridges/map', JsonAsset),
    ]);

    ConfigStore.apply({
      balance: balanceAsset.json as BalanceConfig,
      heroes: heroesAsset.json as HeroesBundleConfig,
      enemies: enemiesAsset.json as EnemiesBundleConfig,
      facilities: facilitiesAsset.json as FacilitiesBundleConfig,
      levels: levelsAsset.json as LevelsBundleConfig,
      mapData: mapJsonAsset.json as MapData,
    });

    const heroSprites = new Map<string, SpriteFrame>();
    const enemySprites = new Map<string, SpriteFrame>();
    const weaponSprites = new Map<string, SpriteFrame>();
    const facilitySprites = new Map<string, SpriteFrame>();

    const tasks: Promise<void>[] = [];
    const sounds=new Map<string,AudioClip>();
    const output=this.node.addComponent(AudioSource);
    tasks.push(new Promise<void>(resolve=>resources.loadDir('sfx',AudioClip,(err,clips)=>{
      if(err)console.warn('战斗音效未加载',err);
      else for(const clip of clips)sounds.set(clip.name,clip);
      resolve();
    })));
    let mapSprite!: SpriteFrame;
    const art=new Map<string,SpriteFrame>();
    for(const key of ['icons0','icons1','icons2','icons3','troops','props','world','forest']){
      tasks.push(this.loadSpriteFrame('art/'+key).then(sheet=>{
        art.set(key,sheet);
        const grid=key.startsWith('icons')?6:key==='troops'||key==='props'?4:0;
        const edge=sheet.texture.width/grid, inset=key==='props'?1:4;
        for(let i=0;i<grid*grid;i++){
          const tile=new SpriteFrame();
          tile.reset({texture:sheet.texture,rect:new Rect(i%grid*edge+inset,Math.floor(i/grid)*edge+inset,edge-2*inset,edge-2*inset)});
          art.set(key+'-'+i,tile);
        }
      }));
    }
    let meadow!:SpriteFrame;
    tasks.push(this.loadSpriteFrame("maps/twin-fork-bridges/meadow").then(frame=>{meadow=frame;}));
    let heroAnims!: AnimManifest;
    let enemyAnims!: AnimManifest;

    const mapImgPath = ConfigStore.mapData.image.replace(/\.png$/, '');
    const resolvedMapPath = mapImgPath.includes('/')
      ? mapImgPath
      : `maps/${ConfigStore.mapData.id}/${mapImgPath}`;
    tasks.push(
      this.loadSpriteFrame(resolvedMapPath).then((sf) => {
        mapSprite = sf;
      }),
    );

    tasks.push(
      this.loadAsset<JsonAsset>('heroes/animations', JsonAsset).then((j) => {
        heroAnims = j.json as AnimManifest;
      }),
    );
    tasks.push(
      this.loadAsset<JsonAsset>('enemies/animations', JsonAsset).then((j) => {
        enemyAnims = j.json as AnimManifest;
      }),
    );

    for (const hid of ConfigStore.heroIds) {
      const cfg = ConfigStore.getHero(hid);
      for (const path of [cfg.sprites.idle, cfg.sprites.attack, cfg.sprites.cast]) {
        tasks.push(
          this.loadSpriteFrame(path).then((sf) => {
            heroSprites.set(path, sf);
          }),
        );
      }
      tasks.push(
        this.loadSpriteFrame(cfg.weaponPath).then((sf) => {
          weaponSprites.set(cfg.weaponPath, sf);
        }),
      );
    }

    for (const cfg of Object.values(ConfigStore.enemies)) {
      for (const path of [
        cfg.sprites.idle,
        cfg.sprites.move,
        cfg.sprites.attack,
        cfg.sprites.hit,
        cfg.sprites.down,
      ]) {
        tasks.push(
          this.loadSpriteFrame(path).then((sf) => {
            enemySprites.set(path, sf);
          }),
        );
      }
    }

    const facilityIds = [
      'barracks',
      'prism',
      ...ConfigStore.elementTypes.map((type) => `matrix-${type}`),
      ...ConfigStore.superweaponTypes.map((type) => `superweapon-${type}`),
    ];
    for (const id of facilityIds) {
      tasks.push(this.loadSpriteFrame(`facilities/${id}`).then((frame) => {
        facilitySprites.set(id, frame);
      }));
    }

    const heroRigParts = new Map<HeroId, Map<HeroRigPart, SpriteFrame>>();
    for (const hid of ConfigStore.heroIds) {
      const partMap = new Map<HeroRigPart, SpriteFrame>();
      heroRigParts.set(hid, partMap);
      for (const part of HERO_RIG_PARTS) {
        const fileName = getHeroRigPartFileName(hid, part);
        tasks.push(
          this.loadSpriteFrame(`heroes/${hid}/rig/${fileName}`).then((frame) => {
            partMap.set(part, frame);
          }),
        );
      }
    }

    await Promise.all(tasks);

    // Movement clips may reference additional frames beyond the original unit config.
    const moveLoads: Promise<void>[] = [];
    const groups = [
      { units: heroAnims.heroes ?? [], frames: heroSprites },
      { units: enemyAnims.enemies ?? [], frames: enemySprites },
    ];
    for (const { units, frames } of groups) {
      const paths = new Set(units.flatMap((unit) =>
        Object.values(unit.clips).flatMap(clip=>clip.frames.map(frame=>frame.sprite.replace(/\.png$/, ''))),
      ));
      for (const path of paths) {
        if (frames.has(path)) continue;
        moveLoads.push(this.loadSpriteFrame(path).then((frame) => {
          frames.set(path, frame);
        }));
      }
    }
    await Promise.all(moveLoads);

    this.assets = {
      play:(key,volume)=>{
        const clip=sounds.get(key);
        if(clip)output.playOneShot(clip,volume);
      },
      mapSprite, meadow,art,
      heroSprites,
      enemySprites,
      weaponSprites,
      facilitySprites,
      heroRigParts,
      heroAnims,
      enemyAnims,
    };

    if (this.loadingNode) {
      this.loadingNode.destroy();
      this.loadingNode = null;
    }

    this.initGameLayers();
    profiler.hideStats();
  }

  private loadSpriteFrame(basePath: string): Promise<SpriteFrame> {
    return this.loadAsset<SpriteFrame>(`${basePath}/spriteFrame`, SpriteFrame).catch(
      () => this.loadAsset<SpriteFrame>(basePath, SpriteFrame),
    );
  }

  private loadAsset<T>(path: string, type: new (...args: never[]) => T): Promise<T> {
    return new Promise((resolve, reject) => {
      resources.load(path, type as never, (err, asset) => {
        if (err || !asset) {
          reject(err ?? new Error(`Missing resource: ${path}`));
          return;
        }
        resolve(asset as unknown as T);
      });
    });
  }

  private initGameLayers(): void {
    if (!this.assets) return;

    const { width, height } = ConfigStore.mapData.coordinateSpace;
    this.renderer = new BattleRenderer(this.node, this.assets, width, height);

    const touchNode = createUINode('BattlefieldTouchLayer', 720, 1280);
    touchNode.on(Node.EventType.TOUCH_END, (e: EventTouch) =>
      this.onBattlefieldTap(e),
    );
    this.node.addChild(touchNode);
    this.touchLayer = touchNode;

    this.hud = new HudController(this.node, this.assets, {
      aim:mode=>{this.inputMode=mode;if(mode.type==='rally')this.selectedSlotId=mode.slotId;},
      onStartMatch: (lvl, hero) => this.startMatch(lvl, hero),
      onConfirmBuildFacility: (slotId, fac) =>
        this.handleConfirmBuildFacility(slotId, fac),
      onToggleSkillAim: () => this.handleToggleSkillAim(),
      onCastSuperweapon: () => this.handleCastSuperweapon(),
      onToggleSpeed: () => this.handleToggleSpeed(),
      onToggleShake: () => {
        if (this.gameState) {
          this.gameState.settings.screenShake =
            !this.gameState.settings.screenShake;
        }
      },
      onToggleFlash: () => {
        if (this.gameState) {
          this.gameState.settings.strongFlash =
            !this.gameState.settings.strongFlash;
        }
      },
      onConfirmBarracksHero: (slotId, heroId) => {
        if (this.gameState?.buildTower(slotId, 'barracks', heroId)) {
          this.inputMode = { type: 'normal' };
          this.selectedSlotId = slotId;
          // The squad marches to its initial road post immediately.
        }
      },
      onUpgradeTower: (slotId) => {
        this.gameState?.upgradeTower(slotId);
      },
      onSetPrismMain: (slotId) => {
        this.gameState?.setPrismMain(slotId);
      },
      onSellTower: (slotId) => {
        this.gameState?.sellTower(slotId);
        this.selectedSlotId = null;
      },
      onCancelMode: () => {
        this.inputMode = { type: 'normal' };
        this.selectedSlotId = null;
      },
      onRetrySameCommander: () => {
        if (this.lastLevel) {
          this.startMatch(this.lastLevel, this.lastCommander);
        }
      },
      onOpenMenu: () => {
        this.inputMode = { type: 'normal' };
        this.hud?.showMenuModal();
      },
    });

    this.hud.showMenuModal();
    ensureUILayerRecursive(this.node);
  }

  private startMatch(level: LevelConfig, commander: HeroId): void {
    this.lastLevel = level;
    this.lastCommander = commander;
    this.inputMode = { type: 'normal' };
    this.selectedSlotId = null;

    this.renderer?.reset();
    const progress=this.hud!.progress;
    const resume=level.difficulty===3?progress.checkpoint:undefined;
    if(resume)commander=JSON.parse(resume).data.commander.heroId;
    this.lastCommander=commander;
    this.gameState = new GameState(level,battlefield(ConfigStore.mapData,level.stage!),commander,{
      profile:progress,resume,save:p=>DouyinPlatform.setStorage('forest-v2',p),
    });
    this.gameState.soundOn=DouyinPlatform.getStorage('forest-sound',true);
  }

  private handleConfirmBuildFacility(
    slotId: string,
    facility: FacilityType,
  ): void {
    if (!this.gameState || !this.hud || this.gameState.phase !== 'playing') {
      return;
    }
    const check = this.gameState.canBuildTower(slotId, facility);
    if (!check.ok) {
      const slot = this.gameState.mapData.towerSlots.find(
        (s) => s.id === slotId,
      );
      if (slot) {
        this.gameState.vfxQueue.push({
          type: 'floating_text',
          x: slot.x,
          y: slot.y - 30,
          text: check.reason ?? '无法建造',
          colorHex: '#FF7043',
          important: true,
        });
      }
      this.selectedSlotId = null;
      return;
    }

    if (facility === 'barracks') {
      this.hud.showBarracksPickerModal(this.gameState, slotId);
      return;
    }

    if (this.gameState.buildTower(slotId, facility)) {
      this.inputMode = { type: 'normal' };
      this.selectedSlotId = slotId;
    }
  }

  private handleToggleSkillAim(): void {
    if (!this.gameState || this.gameState.phase !== 'playing') return;
    if (this.gameState.commander.skillCooldownTimer > 0) return;

    if (this.inputMode.type === 'aim_commander_skill') {
      this.inputMode = { type: 'normal' };
    } else {
      this.inputMode = { type: 'aim_commander_skill' };
    }
  }

  private handleCastSuperweapon(): void {
    if (!this.gameState) return;
    if (this.gameState.castSuperweapon()) {
      DouyinPlatform.vibrateShort('heavy');
    }
  }

  private handleToggleSpeed(): void {
    if (!this.gameState) return;
    this.gameState.settings.speedMultiplier =
      this.gameState.settings.speedMultiplier === 1 ? 2 : 1;
  }

  private onBattlefieldTap(event: EventTouch): void {
    if (
      !this.gameState ||
      !this.renderer ||
      !this.hud ||
      this.hud.isModalOpen() ||
      this.gameState.phase !== 'playing'
    ) {
      return;
    }

    const uiPos = event.getUILocation();
    const localVec = new Vec3();
    this.node
      .getComponent(UITransform)!
      .convertToNodeSpaceAR(new Vec3(uiPos.x, uiPos.y, 0), localVec);

    const mapPt = this.renderer.screenToMap(localVec.x, localVec.y);
    if (!mapPt) {
      return;
    }

    if(this.inputMode.type==='rally'||this.inputMode.type==='tech'){
      const ok=this.inputMode.type==='rally'?this.gameState.setRally(this.inputMode.slotId,mapPt.x,mapPt.y,this.inputMode.group):
        this.gameState.castTech(this.inputMode.index,mapPt);
      if(ok)this.inputMode={type:'normal'};
      else this.gameState.vfxQueue.push({type:'floating_text',...mapPt,text:'请选择范围内可用位置',colorHex:'#FFAA66'});
      return;
    }
    if (this.inputMode.type === 'aim_commander_skill') {
      if (this.gameState.castCommanderSkill(mapPt.x, mapPt.y)) {
        DouyinPlatform.vibrateShort('medium');
      }
      this.inputMode = { type: 'normal' };
      return;
    }

    const tappedSlot = this.gameState.mapData.towerSlots.find(
      (s) => dist(mapPt.x, mapPt.y, s.x, s.y) <= s.radius * 1.25,
    );

    if (tappedSlot) {
      this.onTowerSlotTap(tappedSlot.id);
      return;
    }

    this.selectedSlotId = null;
    this.gameState.moveCommanderTo(mapPt.x, mapPt.y);
  }

  private onTowerSlotTap(slotId: string): void {
    const state = this.gameState;
    const hud = this.hud;
    if (!state || !hud || hud.isModalOpen() || state.phase !== 'playing') return;

    this.selectedSlotId = slotId;
    if (state.getTowerAtSlot(slotId)) {
      hud.showTowerActionModal(state, slotId);
    } else {
      hud.showSlotBuildModal(state, slotId);
    }
  }

  protected update(dt: number): void {
    if (!this.gameState || !this.renderer || !this.hud) {
      return;
    }
    const before = this.gameState.elapsedTime;
    if (!this.hud.isModalOpen()) {
      this.gameState.update(dt);
    }
    this.renderer.render(
      this.gameState,
      this.inputMode,
      this.selectedSlotId,
      this.gameState.elapsedTime - before || (this.gameState.phase === 'playing' ? 0 : dt),
    );
    this.hud.sync(this.gameState, this.inputMode);
  }
}
