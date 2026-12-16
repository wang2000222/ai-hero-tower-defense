import {
  getHeroRigPartFileName,
  HERO_RIG_PARTS,
  HeroRigPart,
} from './view/HeroRig';
import {
  _decorator, AudioClip, AudioSource, game, profiler,
  Color,
  Component, BlockInputEvents,
  dynamicAtlasManager,
  EventTouch,
  Graphics,
  JsonAsset,
  Label,
  Node,
  ResolutionPolicy, Rect,
  resources,
  screen,
  Sprite,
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
import {battlefield,scenario,today} from './core/Campaign';
import { GameState } from './core/GameState';
import { dist } from './core/MathUtils';
import { DouyinPlatform } from './platform/DouyinPlatform';
import { PreloadManager } from './platform/PreloadManager';
import { AssetBundle, BattleRenderer } from './view/BattleRenderer';
import { HudController } from './view/HudController';
import { AnimManifest } from './view/SpriteAnimPlayer';
import { createUINode, ensureUILayerRecursive } from './view/UiNodeUtils';

const { ccclass } = _decorator;

@ccclass('GameBootstrap')
export class GameBootstrap extends Component {
  private preloadBattle!: (onProgress?: (pct: number) => void) => Promise<void>;
  private preloadManager: PreloadManager | null = null;
  private battleCommonReady: Promise<void> | null = null;
  private battleReady: Promise<void> = Promise.resolve();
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
  private lastCommander: HeroId = DouyinPlatform.getStorage<HeroId>(
    'last_commander',
    'deepseek',
  );
  private audioOutput: AudioSource | null = null;
  private unsubLifecycle: (() => void) | null = null;

  private readonly onViewportResized = (): void => {
    this.applyResponsiveResolution();
  };

  protected onLoad(): void {
    dynamicAtlasManager.textureSize = 2048;
    dynamicAtlasManager.maxAtlasCount = 1;
    if (typeof window !== 'undefined') {
      (window as unknown as Record<string, unknown>).__TD_RUNTIME__ = {
        getState: () => this.gameState,
        getRenderer: () => this.renderer,
        getHud: () => this.hud,
        getPreloadManager: () => this.preloadManager,
      };
    }
    ensureUILayerRecursive(this.node);
    this.applyResponsiveResolution();
    const savedFps = DouyinPlatform.getStorage<number>('forest-fps', 60);
    game.frameRate = savedFps === 30 ? 30 : 60;
    screen.on('window-resize', this.onViewportResized);
    view.on('canvas-resize', this.onViewportResized);
    this.unsubLifecycle = DouyinPlatform.registerLifecycle(
      () => {
        this.audioOutput?.pause?.();
        if (this.gameState?.phase === 'playing' && this.hud && !this.hud.isModalOpen()) {
          this.hud.setPaused(true);
        }
      },
      () => {
        // Keep active battle paused until player explicitly resumes; next update clamps dt <= 0.05s
        if (this.gameState && this.hud && !this.hud.isPaused() && this.gameState.soundOn) {
          this.audioOutput?.play?.();
        }
      },
    );

    this.buildLoadingOverlay();
    this.loadAllResources().catch((err) => {
      if (this.loadingLabel) {
        this.loadingLabel.string = `资源加载失败: ${String(err)}`;
      }
      console.error('[GameBootstrap] Load failed:', err);
    });
  }

  protected onDestroy(): void {
    this.unsubLifecycle?.();
    this.unsubLifecycle = null;
    if (this.assets && this.preloadManager) {
      this.preloadManager.releaseStageAssets(this.assets.art, this.assets.enemySprites);
      this.preloadManager.releaseWorldCovers(this.assets.art, true);
      this.preloadManager.dispose();
    }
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
    n.addComponent(BlockInputEvents);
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
    if (!ConfigStore.heroes[this.lastCommander]) {
      this.lastCommander = 'deepseek';
    }

    const heroSprites = new Map<string, SpriteFrame>();
    const enemySprites = new Map<string, SpriteFrame>();
    const weaponSprites = new Map<string, SpriteFrame>();
    const facilitySprites = new Map<string, SpriteFrame>();

    const tasks: Promise<void>[] = [];

    const sounds = new Map<string, AudioClip>();
    const output = this.node.addComponent(AudioSource);
    this.audioOutput = output;
    const art = new Map<string, SpriteFrame>();

    const sliceAtlasTiles = (key: string, sheet: SpriteFrame, grid: number, inset: number) => {
      art.set(key, sheet);
      if (grid <= 0) return;
      const edge = sheet.texture.width / grid;
      for (let i = 0; i < grid * grid; i++) {
        const tile = new SpriteFrame();
        tile.reset({
          texture: sheet.texture,
          rect: new Rect(
            (i % grid) * edge + inset,
            Math.floor(i / grid) * edge + inset,
            edge - 2 * inset,
            edge - 2 * inset,
          ),
        });
        art.set(key + '-' + i, tile);
      }
    };

    const preload = new PreloadManager({
      loadSpriteFrame: (p) => this.loadSpriteFrame(p),
      loadBattleSounds: () =>
        new Promise<void>((resolve) =>
          resources.loadDir('sfx', AudioClip, (err, clips) => {
            if (err) console.warn('战斗音效未加载', err);
            else for (const clip of clips) sounds.set(clip.name, clip);
            resolve();
          }),
        ),
    });
    this.preloadManager = preload;

    // 1. Upfront Remote Bundle: bundle-home ONLY (home-bg, icons, elements, hero idle + weapons + hero barracks)
    tasks.push(preload.loadBundle('bundle-home').then(() => undefined));
    for (const key of ['icons0', 'icons1', 'icons2', 'icons3']) {
      tasks.push(
        this.loadSpriteFrame('art/' + key).then((sheet) => {
          preload.markPinned(sheet);
          sliceAtlasTiles(key, sheet, 6, 4);
        }),
      );
    }
    for (const key of [
      'home-bg',
      'element-fire',
      'element-ice',
      'element-electric',
      'element-poison',
      'element-dark',
    ]) {
      tasks.push(
        this.loadSpriteFrame('art/' + key)
          .then((sf) => {
            preload.markPinned(sf);
            art.set(key, sf);
          })
          .catch(() => {
            // Optional icon fallback
          }),
      );
    }

    let heroAnims!: AnimManifest;
    let enemyAnims!: AnimManifest;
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
      tasks.push(
        this.loadSpriteFrame(cfg.sprites.idle).then((sf) => {
          sf.packable = false;
          preload.markPinned(sf);
          heroSprites.set(cfg.sprites.idle, sf);
        }),
      );
      tasks.push(
        this.loadSpriteFrame(cfg.weaponPath).then((sf) => {
          preload.markPinned(sf);
          weaponSprites.set(cfg.weaponPath, sf);
        }),
      );
      // Hero Hall displays each hero's bound barracks preview directly from Home
      tasks.push(
        this.loadSpriteFrame(`facilities/barracks-${hid}`).then((sf) => {
          preload.markPinned(sf);
          facilitySprites.set(`barracks-${hid}`, sf);
        }),
      );
    }

    const heroRigParts = new Map<HeroId, Map<HeroRigPart, SpriteFrame>>();
    await Promise.all(tasks);

    // 2. Shared Battle Common Bundle: troops, props, pasture, sfx, towers & hero rigs (loaded silently or before battle)
    const ensureBattleCommon = (onProgress?: (pct: number) => void): Promise<void> => {
      if (this.battleCommonReady) {
        onProgress?.(100);
        return this.battleCommonReady;
      }
      this.battleCommonReady = (async () => {
        await preload.loadBundle('bundle-battle-common');
        const commonTasks: Promise<void>[] = [];
        for (const key of ['troops', 'props']) {
          commonTasks.push(
            this.loadSpriteFrame('art/' + key).then((sheet) => {
              preload.markPinned(sheet);
              sliceAtlasTiles(key, sheet, 4, key === 'props' ? 1 : 4);
            }),
          );
        }
        commonTasks.push(
          this.loadSpriteFrame('art/pasture').then((sheet) => {
            preload.markPinned(sheet);
            for (let i = 0; i < 16; i++) {
              const frame = new SpriteFrame();
              frame.reset({
                texture: sheet.texture,
                rect: new Rect((i % 4) * 96, Math.floor(i / 4) * 96, 96, 96),
              });
              art.set('pasture-' + i, frame);
            }
          }),
        );
        commonTasks.push(
          new Promise<void>((resolve) =>
            resources.loadDir('sfx', AudioClip, (err, clips) => {
              if (err) console.warn('战斗音效未加载', err);
              else {
                for (const clip of clips) {
                  clip.addRef?.();
                  sounds.set(clip.name, clip);
                }
              }
              resolve();
            }),
          ),
        );

        const facilityIds = [
          'barracks',
          ...ConfigStore.heroIds.map((hid) => `barracks-${hid}`),
          'prism',
        ];
        const layeredIds = new Set(['barracks', 'prism']);
        for (const id of facilityIds) {
          if (!facilitySprites.has(id)) {
            commonTasks.push(
              this.loadSpriteFrame(`facilities/${id}`).then((frame) => {
                preload.markPinned(frame);
                facilitySprites.set(id, frame);
              }),
            );
          }
          if (layeredIds.has(id)) {
            commonTasks.push(
              this.loadSpriteFrame(`facilities/layers/${id}-base`)
                .then((frame) => {
                  preload.markPinned(frame);
                  facilitySprites.set(`${id}-base`, frame);
                })
                .catch(() => {}),
            );
            commonTasks.push(
              this.loadSpriteFrame(`facilities/layers/${id}-part`)
                .then((frame) => {
                  preload.markPinned(frame);
                  facilitySprites.set(`${id}-part`, frame);
                })
                .catch(() => {}),
            );
          }
        }

        for (const hid of ConfigStore.heroIds) {
          let partMap = heroRigParts.get(hid);
          if (!partMap) {
            partMap = new Map<HeroRigPart, SpriteFrame>();
            heroRigParts.set(hid, partMap);
          }
          for (const part of HERO_RIG_PARTS) {
            const fileName = getHeroRigPartFileName(hid, part);
            commonTasks.push(
              this.loadSpriteFrame(`heroes/${hid}/rig/${fileName}`).then((frame) => {
                preload.markPinned(frame);
                partMap!.set(part, frame);
              }),
            );
          }
        }

        let done = 0;
        const total = Math.max(1, commonTasks.length);
        await Promise.all(
          commonTasks.map((t) =>
            t.finally(() => {
              done++;
              onProgress?.(Math.round((done / total) * 100));
            }),
          ),
        );
      })().catch((err) => {
        this.battleCommonReady = null;
        throw err;
      });
      return this.battleCommonReady;
    };

    this.preloadBattle = (onProgress?: (pct: number) => void) => ensureBattleCommon(onProgress);
    this.battleReady = Promise.resolve();

    this.assets = {
      ready: this.battleReady,
      play: (key, volume) => {
        const clip = sounds.get(key);
        if (clip && clip.isValid && (clip as unknown as { _nativeAsset?: unknown })._nativeAsset) {
          output.playOneShot(clip, volume);
        }
      },
      art,
      heroSprites,
      enemySprites,
      weaponSprites,
      facilitySprites,
      heroRigParts,
      heroAnims,
      enemyAnims,
      ensureArtLoaded: async (key) => {
        if (key.startsWith('icons1-')) {
          const sheet = await preload.ensureArtSprite('icons1', art, 'pinned');
          if (sheet && !art.has('icons1-0')) {
            sliceAtlasTiles('icons1', sheet, 6, 4);
          }
          return art.get(key) ?? null;
        }
        const loaded = await preload.ensureArtSprite(
          key,
          art,
          key === 'world' || key.startsWith('world-') ? 'world-cover' : 'pinned',
        );
        if (key === 'icons1' && loaded && !art.has('icons1-0')) {
          sliceAtlasTiles('icons1', loaded, 6, 4);
        }
        return loaded;
      },
      ensureWeaponLoaded: (path) => preload.ensureWeaponSprite(path, weaponSprites),
      releaseWorldCovers: (includeForestWorld = false) =>
        preload.releaseWorldCovers(art, includeForestWorld),
      ensureEnemyPreview: (roleId) => preload.ensureEnemyPreview(roleId, enemyAnims, enemySprites),
      releaseEnemyPreviews: () => preload.releaseEnemyPreviews(enemySprites),
    };

    if (this.loadingNode) {
      this.loadingNode.destroy();
      this.loadingNode = null;
      this.loadingLabel = null;
    }

    this.initGameLayers();
    profiler.hideStats();

    // Silent background preload after Home has rendered, without blocking interaction
    const previewStage =
      typeof window !== 'undefined' && window.location?.search
        ? Number(new URLSearchParams(window.location.search).get('previewStage'))
        : 0;
    if (!(Number.isInteger(previewStage) && previewStage >= 1 && previewStage <= 15)) {
      this.scheduleOnce(() => {
        if (!this.isValid || !this.preloadManager || !this.assets) return;
        let currentStage = 1;
        if (this.hud) {
          for (let s = 1; s <= 15; s++) {
            if (s === 1 || this.hud.progress.stars[`forest-${s - 1}-0`]) currentStage = s;
          }
        }
        void this.preloadManager.preloadInBackground(
          currentStage,
          () => ensureBattleCommon(),
          art,
          enemyAnims,
          enemySprites,
        );
      }, 0.35);
    }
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
    this.renderer.onComboBanner = (text) => this.hud?.showComboBanner(text);
    this.renderer.onBossEnter = (name, isBoss) => this.hud?.showBossBanner(name, isBoss);
    this.renderer.onGoldCoins = (sx, sy, count) => this.hud?.spawnGoldCoins(sx, sy, count);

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
          this.selectedSlotId = null;
          this.hud?.closeRadial();
        }
      },
      onUpgradeTower: (slotId) => {
        const beforeLv = this.gameState?.getTowerAtSlot(slotId)?.level ?? 0;
        if (this.gameState?.upgradeTower(slotId)) {
          const afterLv = this.gameState.getTowerAtSlot(slotId)?.level ?? 0;
          if (afterLv >= 5 && beforeLv < 5) {
            DouyinPlatform.vibrateShort('medium');
          }
        }
        this.selectedSlotId = null;
        this.hud?.closeRadial();
      },
      onSetPrismMain: (slotId) => {
        this.gameState?.setPrismMain(slotId);
        this.selectedSlotId = null;
        this.hud?.closeRadial();
      },
      onSellTower: (slotId) => {
        this.gameState?.sellTower(slotId);
        this.selectedSlotId = null;
        this.hud?.closeRadial();
      },
      onCancelMode: () => {
        this.inputMode = { type: 'normal' };
        this.selectedSlotId = null;
        this.hud?.closeRadial();
      },
      onRetrySameCommander: () => {
        if (this.lastLevel) {
          this.startMatch(this.lastLevel, this.lastCommander);
        }
      },
      onOpenMenu: () => {
        this.hud?.saveProgress();
        this.inputMode = { type: 'normal' };
        this.selectedSlotId = null;
        this.gameState = null;
        this.renderer?.reset();
        this.renderer?.releaseGpuBuffers();
        if (this.assets && this.preloadManager) {
          this.preloadManager.releaseStageAssets(
            this.assets.art,
            this.assets.enemySprites,
            new Set(),
            this.assets.facilitySprites,
          );
        }
        this.resetDynamicAtlas();
        this.hud?.showMenuModal();
      },
      onExitToLobby: () => {
        if (!this.gameState) return;
        this.hud?.saveProgress();
        this.inputMode = { type: 'normal' };
        this.selectedSlotId = null;
        this.gameState = null;
        this.renderer?.reset();
        this.renderer?.releaseGpuBuffers();
        if (this.assets && this.preloadManager) {
          this.preloadManager.releaseStageAssets(
            this.assets.art,
            this.assets.enemySprites,
            new Set(),
            this.assets.facilitySprites,
          );
        }
        this.resetDynamicAtlas();
      },
      onApplyFps: (fps: number) => {
        game.frameRate = fps === 30 ? 30 : 60;
      },
      onResetSave: () => {
        this.lastCommander = 'deepseek';
        this.gameState = null;
      },
    });

    const previewStage =
      typeof window !== 'undefined' && window.location?.search
        ? Number(new URLSearchParams(window.location.search).get('previewStage'))
        : 0;
    if (Number.isInteger(previewStage) && previewStage >= 1 && previewStage <= 15) {
      this.renderer.root.active = true;
      void this.startMatch(scenario(previewStage, 0), this.lastCommander);
    } else {
      this.hud.showHomeScreen();
      this.renderer.root.active = false;
    }
    if (typeof window !== 'undefined') {
      (window as unknown as Record<string, unknown>).__TD_RUNTIME__ = {
        getState: () => this.gameState,
        getRenderer: () => this.renderer,
        getHud: () => this.hud,
        getPreloadManager: () => this.preloadManager,
      };
    }
    ensureUILayerRecursive(this.node);
  }

  private resetDynamicAtlas(): void {
    try {
      dynamicAtlasManager.reset();
    } catch {
      // ignore if unsupported
    }
    const refresh = (n: Node | null) => {
      if (!n || !n.isValid) return;
      const sp = n.getComponent(Sprite);
      if (sp && sp.spriteFrame) {
        sp.markForUpdateRenderData(true);
      }
      for (const ch of n.children) refresh(ch);
    };
    refresh(this.node);
  }

  private async startMatch(level: LevelConfig, commander: HeroId): Promise<void> {
    if (level.daily !== undefined && level.daily !== today()) {
      this.hud?.showMenuModal();
      return;
    }
    this.gameState = null;
    this.renderer?.reset();
    if (this.assets && this.preloadManager) {
      this.preloadManager.releaseWorldCovers(this.assets.art, true);
      this.preloadManager.releaseHomeBg(this.assets.art);
      this.preloadManager.releaseLobbyTransientForBattle(this.assets.art, this.assets.weaponSprites);
      this.preloadManager.releaseEnemyPreviews(this.assets.enemySprites);
    }
    this.buildLoadingOverlay();
    let terrain: SpriteFrame;
    try {
      terrain = await this.preloadManager!.loadStageBundle(
        level,
        this.assets!.art,
        this.assets!.enemyAnims,
        this.assets!.enemySprites,
        (onCommonPct) => this.preloadBattle(onCommonPct),
        {
          facilitySprites: this.assets!.facilitySprites,
          timeoutMs: 8000,
          maxRetries: 3,
          onProgress: (pct, text) => {
            if (this.loadingLabel?.isValid) {
              this.loadingLabel.string = `${text} (${pct}%)`;
            }
          },
          onRetry: (attempt, maxRetries) => {
            if (this.loadingLabel?.isValid) {
              this.loadingLabel.string = `弱网连接中，正在第 ${attempt}/${maxRetries} 次重试...`;
            }
          },
        },
      );
    } catch {
      if (!this.isValid) return;
      if (this.loadingLabel?.isValid) {
        this.loadingLabel.string = '弱网资源加载超时，点击屏幕重试';
      }
      this.loadingNode?.once(Node.EventType.TOUCH_END, () => {
        this.loadingNode?.destroy();
        this.loadingNode = null;
        this.loadingLabel = null;
        void this.startMatch(level, commander);
      });
      return;
    }
    if (!this.isValid) return;
    this.lastLevel = level;
    this.lastCommander = commander;
    this.inputMode = { type: 'normal' };
    this.selectedSlotId = null;

    if (terrain && this.assets) {
      this.assets.art.set('current-land', terrain);
    }
    this.renderer?.reset();
    this.hud?.setPaused(false);
    const progress = this.hud!.progress;
    const resume = level.difficulty === 3 ? progress.checkpoint : undefined;
    if (resume) commander = GameState.readCheckpoint(resume).data.commander.heroId;
    this.lastCommander = commander;
    const nextState = new GameState(level, battlefield(ConfigStore.mapData, level.stage!), commander, {
      profile: progress,
      resume,
      save: () => this.hud!.saveProgress(),
    });
    nextState.soundOn = DouyinPlatform.getStorage('forest-sound', true);
    try {
      await this.preloadManager!.ensureStageSuperweapon(
        nextState.activeSuperweapon,
        this.assets!.facilitySprites,
      );
    } catch {
      // Optional visual fallback if superweapon sprite fails
    }
    if (!this.isValid) return;
    if (this.loadingNode) {
      this.loadingNode.destroy();
      this.loadingNode = null;
      this.loadingLabel = null;
    }
    this.resetDynamicAtlas();
    this.gameState = nextState;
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
      const slot = this.gameState.mapData.towerSlots.find((s) => s.id === slotId);
      const anchor = slot && this.renderer ? this.renderer.mapToScreen(slot.x, slot.y) : undefined;
      this.hud.showBarracksPickerModal(this.gameState, slotId, anchor);
      return;
    }

    if (this.gameState.buildTower(slotId, facility)) {
      this.inputMode = { type: 'normal' };
      this.selectedSlotId = null;
      this.hud.closeRadial();
    }
  }

  private handleToggleSkillAim(): void {
    if (!this.gameState || this.gameState.phase !== 'playing') return;
    const cmd = this.gameState.commander;
    if (cmd.respawnTimer > 0 || cmd.skillCooldownTimer > 0) return;
    const mpCost = ConfigStore.getHero(cmd.heroId).commanderStats.skillMpCost;
    if (cmd.mp < mpCost) {
      this.gameState.vfxQueue.push({
        type: 'floating_text',
        x: cmd.x,
        y: cmd.y - 44,
        text: `蓝量不足(需${mpCost})`,
        colorHex: '#90CAF9',
      });
      return;
    }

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
    this.hud.closeLanePreview();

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
      if (this.hud.isRadialOpen() && this.selectedSlotId === tappedSlot.id) {
        this.hud.closeRadial();
        this.selectedSlotId = null;
        return;
      }
      this.onTowerSlotTap(tappedSlot.id);
      return;
    }

    // Tapping outside an open radial ring dismisses the ring cleanly without interrupting commander position
    if (this.hud.isRadialOpen()) {
      this.hud.closeRadial();
      this.selectedSlotId = null;
      return;
    }

    this.selectedSlotId = null;
    this.gameState.moveCommanderTo(mapPt.x, mapPt.y);
  }

  private onTowerSlotTap(slotId: string): void {
    const state = this.gameState;
    const hud = this.hud;
    const renderer = this.renderer;
    if (!state || !hud || !renderer || hud.isModalOpen() || state.phase !== 'playing') return;

    const slot = state.mapData.towerSlots.find((s) => s.id === slotId);
    const anchor = slot ? renderer.mapToScreen(slot.x, slot.y) : { x: 0, y: 0 };
    this.selectedSlotId = slotId;
    if (state.getTowerAtSlot(slotId)) {
      hud.showTowerActionModal(state, slotId, anchor);
    } else {
      hud.showSlotBuildModal(state, slotId, anchor);
    }
  }

  protected update(dt: number): void {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    this.hud?.tickLobby(safeDt);
    if (this.renderer && this.hud) {
      this.renderer.root.active = !this.hud.isFullscreenLobby();
    }
    if (!this.gameState || !this.renderer || !this.hud) {
      return;
    }
    if (this.hud.isModalOpen() || this.hud.isPaused()) return;
    const before = this.gameState.elapsedTime;
    const prevBaseHp = this.gameState.baseHp;
    this.gameState.update(safeDt);
    if (this.gameState.baseHp < prevBaseHp) {
      DouyinPlatform.vibrateShort('heavy');
    }
    this.renderer.quality.sample(safeDt, this.gameState.progress.quality);
    this.renderer.render(
      this.gameState,
      this.inputMode,
      this.selectedSlotId,
      this.gameState.elapsedTime - before || (this.gameState.phase === 'playing' ? 0 : safeDt),
    );
    this.hud.sync(this.gameState, this.inputMode);
  }
}
