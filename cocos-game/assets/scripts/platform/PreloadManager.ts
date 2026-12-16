import {
  assetManager,
  AssetManager,
  AudioClip,
  dynamicAtlasManager,
  Rect,
  Size,
  SpriteFrame,
} from 'cc';
import { ConfigStore } from '../config/ConfigStore';
import { LevelConfig } from '../config/GameTypes';
import { skin, stageEnemyRoles } from '../core/Campaign';
import type { AnimManifest } from '../view/SpriteAnimPlayer';

export type BundleName =
  | 'main'
  | 'bundle-home'
  | 'bundle-battle-common'
  | 'bundle-world-1'
  | 'bundle-world-2'
  | 'bundle-world-3'
  | 'bundle-world-4';

export const REMOTE_BUNDLES: ReadonlyArray<BundleName> = [
  'bundle-home',
  'bundle-battle-common',
  'bundle-world-1',
  'bundle-world-2',
  'bundle-world-3',
  'bundle-world-4',
];

export const WORLD_COVER_KEYS = [
  'world',
  'world-frost',
  'world-volcano',
  'world-void',
] as const;

export interface LoadRetryOptions {
  timeoutMs?: number;
  maxRetries?: number;
  retryDelaysMs?: number[];
  onRetry?: (attempt: number, maxRetries: number, error: unknown) => void;
}

export interface PreloadStats {
  activeBundles: string[];
  pinnedCount: number;
  stageAssetCount: number;
  worldCoverCount: number;
  previewCount: number;
  backgroundPreloaded: boolean;
  activeStage: number;
}

export interface PreloadBridge {
  loadSpriteFrame: (path: string) => Promise<SpriteFrame>;
  loadBattleSounds: () => Promise<void>;
}

export function resolveBundleForStage(stage: number): BundleName {
  const s = Math.max(1, stage | 0);
  if (s <= 15) return 'bundle-world-1';
  if (s <= 30) return 'bundle-world-2';
  if (s <= 45) return 'bundle-world-3';
  return 'bundle-world-4';
}

interface InternalTextureLike {
  isValid?: boolean;
  destroy?: () => void;
}

interface InternalSpriteFrameLike {
  refCount?: number;
  original?: { _texture?: InternalTextureLike | null } | null;
  texture?: InternalTextureLike | null;
}

function releaseUnusedManagerAssets(): void {
  (assetManager as unknown as { releaseUnusedAssets?: () => void }).releaseUnusedAssets?.();
}

function getUnderlyingTexture(sf: SpriteFrame | null | undefined): InternalTextureLike | null {
  if (!sf) return null;
  const raw = sf as unknown as InternalSpriteFrameLike;
  return raw.original?._texture ?? raw.texture ?? null;
}

export function isSpriteFrameUsable(sf: SpriteFrame | null | undefined): sf is SpriteFrame {
  if (!sf || !sf.isValid) return false;
  const tex = getUnderlyingTexture(sf);
  return !tex || tex.isValid !== false;
}

export class PreloadManager {
  private readonly bridge: PreloadBridge;
  private readonly loadedBundles = new Set<string>(['main']);
  private readonly bundleHandles = new Map<BundleName, AssetManager.Bundle | null>();
  private readonly pinnedTextures = new Set<object>();
  private readonly stageSprites = new Map<string, SpriteFrame>();
  private readonly stageCellKeys = new Map<string, string[]>();
  private readonly worldCoverSprites = new Map<string, SpriteFrame>();
  private readonly previewSprites = new Map<string, SpriteFrame>();
  private readonly inFlight = new Map<string, Promise<unknown>>();

  private backgroundTask: Promise<void> | null = null;
  private backgroundDone = false;
  private currentStage = 0;

  constructor(bridge: PreloadBridge) {
    this.bridge = bridge;
  }

  public getStats(): PreloadStats {
    return {
      activeBundles: Array.from(this.loadedBundles),
      pinnedCount: this.pinnedTextures.size,
      stageAssetCount: this.stageSprites.size,
      worldCoverCount: this.worldCoverSprites.size,
      previewCount: this.previewSprites.size,
      backgroundPreloaded: this.backgroundDone,
      activeStage: this.currentStage,
    };
  }

  public markPinned(sf: SpriteFrame | null | undefined): void {
    if (!sf) return;
    const raw = sf as unknown as InternalSpriteFrameLike;
    const orig = raw.original?._texture;
    if (orig) this.pinnedTextures.add(orig as object);
    if (raw.texture) this.pinnedTextures.add(raw.texture as object);
  }

  public async loadBundle(name: BundleName): Promise<AssetManager.Bundle | null> {
    if (this.bundleHandles.has(name)) {
      this.loadedBundles.add(name);
      return this.bundleHandles.get(name) ?? null;
    }
    const existing = assetManager.getBundle?.(name);
    if (existing) {
      this.bundleHandles.set(name, existing);
      this.loadedBundles.add(name);
      return existing;
    }
    const downloader = assetManager.downloader as unknown as {
      bundleVers?: Record<string, string>;
      remoteBundles?: string[];
    } | undefined;
    const isConfiguredBundle = Boolean(
      downloader?.bundleVers?.[name] ||
      downloader?.remoteBundles?.includes(name),
    );
    const handle = isConfiguredBundle
      ? await new Promise<AssetManager.Bundle | null>((resolve) => {
          try {
            if (typeof assetManager.loadBundle !== 'function') {
              resolve(null);
              return;
            }
            assetManager.loadBundle(name, (err, bundle) => {
              if (err || !bundle) {
                resolve(null);
                return;
              }
              resolve(bundle);
            });
          } catch {
            resolve(null);
          }
        })
      : null;
    this.bundleHandles.set(name, handle);
    this.loadedBundles.add(name);
    return handle;
  }

  public async loadWithRetry<T>(
    taskFn: () => Promise<T>,
    options: LoadRetryOptions = {},
  ): Promise<T> {
    const timeoutMs = options.timeoutMs ?? 8000;
    const maxRetries = Math.max(0, options.maxRetries ?? 3);
    const delays = options.retryDelaysMs ?? [250, 600, 1200];

    let lastErr: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await this.runWithTimeout(taskFn(), timeoutMs);
      } catch (err) {
        lastErr = err;
        if (attempt >= maxRetries) break;
        options.onRetry?.(attempt + 1, maxRetries, err);
        const waitMs = delays[Math.min(attempt, delays.length - 1)] ?? 600;
        await new Promise<void>((r) => setTimeout(r, waitMs));
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr ?? 'Resource load failed'));
  }

  private runWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
    if (timeoutMs <= 0) return promise;
    return new Promise<T>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error(`Timeout after ${timeoutMs}ms`));
      }, timeoutMs);
      promise.then(
        (val) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(val);
        },
        (err) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(err);
        },
      );
    });
  }

  private dedupe<T>(key: string, factory: () => Promise<T>): Promise<T> {
    const existing = this.inFlight.get(key) as Promise<T> | undefined;
    if (existing) return existing;
    const next = factory().finally(() => {
      this.inFlight.delete(key);
    });
    this.inFlight.set(key, next);
    return next;
  }

  private releaseSpriteFrame(sf: SpriteFrame | null | undefined, mapToProtect?: Set<object>): void {
    if (!sf) return;
    try {
      dynamicAtlasManager.deleteAtlasSpriteFrame?.(sf);
    } catch {
      // ignore
    }
    const raw = sf as unknown as InternalSpriteFrameLike;
    const tex = getUnderlyingTexture(sf);
    if ((raw.refCount ?? 0) > 0) {
      sf.decRef();
    }
    const stillPinned = tex ? this.pinnedTextures.has(tex as object) : false;
    const stillProtected = tex && mapToProtect ? mapToProtect.has(tex as object) : false;
    if ((raw.refCount ?? 0) <= 0 && !stillPinned && !stillProtected) {
      try {
        assetManager.releaseAsset?.(sf);
      } catch {
        // Preview runtime may not register dynamically created SpriteFrames
      }
      if (tex && tex.isValid) {
        tex.destroy?.();
      }
      if (sf.isValid) {
        sf.destroy?.();
      }
    }
  }

  private collectRetainedTextures(
    artMap?: Map<string, SpriteFrame>,
    enemySprites?: Map<string, SpriteFrame>,
    excludeMap?: Map<string, SpriteFrame>,
  ): Set<object> {
    const keep = new Set<object>(this.pinnedTextures);
    const scan = (map?: Map<string, SpriteFrame>) => {
      if (!map) return;
      for (const sf of map.values()) {
        if (excludeMap && Array.from(excludeMap.values()).includes(sf)) continue;
        const tex = getUnderlyingTexture(sf);
        if (tex) keep.add(tex as object);
      }
    };
    scan(this.stageSprites);
    scan(this.worldCoverSprites);
    scan(this.previewSprites);
    // Keep artMap & enemySprites textures only if not being evicted
    if (artMap) {
      for (const [k, sf] of artMap) {
        if (excludeMap?.has(k) || excludeMap?.has(`art/${k}`)) continue;
        const tex = getUnderlyingTexture(sf);
        if (tex) keep.add(tex as object);
      }
    }
    if (enemySprites) {
      for (const sf of enemySprites.values()) {
        if (excludeMap && Array.from(excludeMap.values()).includes(sf)) continue;
        const tex = getUnderlyingTexture(sf);
        if (tex) keep.add(tex as object);
      }
    }
    return keep;
  }

  public async ensureArtSprite(
    key: string,
    artMap: Map<string, SpriteFrame>,
    ownership: 'pinned' | 'world-cover' | 'stage' = 'pinned',
    retryOpts?: LoadRetryOptions,
  ): Promise<SpriteFrame | null> {
    const cached = artMap.get(key);
    if (isSpriteFrameUsable(cached)) {
      return cached;
    }
    return this.dedupe(`art:${key}`, async () => {
      const again = artMap.get(key);
      if (isSpriteFrameUsable(again)) return again;
      const sf = await this.loadWithRetry(
        () => this.bridge.loadSpriteFrame(`art/${key}`),
        retryOpts,
      );
      if (ownership === 'pinned') {
        this.markPinned(sf);
      } else if (ownership === 'world-cover') {
        sf.addRef();
        this.worldCoverSprites.set(key, sf);
      } else {
        sf.addRef();
        this.stageSprites.set(`art/${key}`, sf);
      }
      artMap.set(key, sf);
      return sf;
    });
  }

  public releaseWorldCovers(artMap: Map<string, SpriteFrame>, includeForestWorld = false): void {
    const keys: string[] = includeForestWorld
      ? [...WORLD_COVER_KEYS]
      : ['world-frost', 'world-volcano', 'world-void'];
    const evicted = new Map<string, SpriteFrame>();
    for (const key of keys) {
      const sf = this.worldCoverSprites.get(key) ?? artMap.get(key);
      if (sf) evicted.set(key, sf);
      artMap.delete(key);
      this.worldCoverSprites.delete(key);
    }
    if (evicted.size === 0) return;
    const protect = this.collectRetainedTextures(artMap, undefined, evicted);
    for (const sf of evicted.values()) {
      this.releaseSpriteFrame(sf, protect);
    }
    releaseUnusedManagerAssets();
  }

  public releaseHomeBg(artMap: Map<string, SpriteFrame>): void {
    const sf = artMap.get('home-bg');
    if (!sf) return;
    artMap.delete('home-bg');
    const raw = sf as unknown as InternalSpriteFrameLike;
    if (raw.original?._texture) this.pinnedTextures.delete(raw.original._texture as object);
    if (raw.texture) this.pinnedTextures.delete(raw.texture as object);
    const evicted = new Map<string, SpriteFrame>([['home-bg', sf]]);
    const protect = this.collectRetainedTextures(artMap, undefined, evicted);
    this.releaseSpriteFrame(sf, protect);
    releaseUnusedManagerAssets();
  }

  public releaseLobbyTransientForBattle(
    artMap: Map<string, SpriteFrame>,
    weaponSprites: Map<string, SpriteFrame>,
  ): void {
    const evicted = new Map<string, SpriteFrame>();
    const icons1 = artMap.get('icons1');
    if (icons1) {
      evicted.set('icons1', icons1);
      artMap.delete('icons1');
      const raw = icons1 as unknown as InternalSpriteFrameLike;
      if (raw.original?._texture) this.pinnedTextures.delete(raw.original._texture as object);
      if (raw.texture) this.pinnedTextures.delete(raw.texture as object);
      for (let i = 0; i < 36; i++) {
        const sub = artMap.get(`icons1-${i}`);
        if (sub && sub.isValid) {
          try { sub.destroy?.(); } catch {}
        }
        artMap.delete(`icons1-${i}`);
      }
    }
    for (const [wp, wsf] of Array.from(weaponSprites.entries())) {
      evicted.set(wp, wsf);
      weaponSprites.delete(wp);
      const raw = wsf as unknown as InternalSpriteFrameLike;
      if (raw.original?._texture) this.pinnedTextures.delete(raw.original._texture as object);
      if (raw.texture) this.pinnedTextures.delete(raw.texture as object);
    }
    if (evicted.size === 0) return;
    const protect = this.collectRetainedTextures(artMap, undefined, evicted);
    for (const sf of evicted.values()) {
      this.releaseSpriteFrame(sf, protect);
    }
    releaseUnusedManagerAssets();
  }

  public async ensureWeaponSprite(
    weaponPath: string,
    weaponSprites: Map<string, SpriteFrame>,
  ): Promise<SpriteFrame | null> {
    const cached = weaponSprites.get(weaponPath);
    if (isSpriteFrameUsable(cached)) return cached;
    return this.dedupe(`weapon:${weaponPath}`, async () => {
      const again = weaponSprites.get(weaponPath);
      if (isSpriteFrameUsable(again)) return again;
      const sf = await this.loadWithRetry(() => this.bridge.loadSpriteFrame(weaponPath));
      this.markPinned(sf);
      weaponSprites.set(weaponPath, sf);
      return sf;
    });
  }

  public resolveRoleUnit(
    roleId: number,
    enemyAnims: AnimManifest | null | undefined,
  ): AnimManifest['enemies'][number] | undefined {
    const defs = enemyAnims?.enemies ?? [];
    return defs.find((u) => u.id === `forest-${roleId}`) ?? defs.find((u) => u.id === skin(roleId));
  }

  public collectEnemyPathsForLevel(
    level: LevelConfig,
    enemyAnims: AnimManifest | null | undefined,
  ): { paths: string[]; units: NonNullable<AnimManifest['enemies']> } {
    const roles = stageEnemyRoles(level);
    const paths = new Set<string>();
    const unitMap = new Map<string, AnimManifest['enemies'][number]>();
    for (const roleId of roles) {
      const unit = this.resolveRoleUnit(roleId, enemyAnims);
      if (unit) {
        unitMap.set(unit.id, unit);
        for (const clip of Object.values(unit.clips)) {
          for (const frame of clip.frames) {
            paths.add(frame.sprite.replace(/\.png$/, ''));
          }
        }
      }
      const skinId = skin(roleId);
      const cfg = ConfigStore.enemies[skinId];
      if (cfg && !unit) {
        for (const p of [cfg.sprites.idle, cfg.sprites.move, cfg.sprites.attack, cfg.sprites.hit, cfg.sprites.down]) {
          if (p) paths.add(p);
        }
      }
    }
    return { paths: Array.from(paths), units: Array.from(unitMap.values()) };
  }

  public async loadStageBundle(
    level: LevelConfig,
    artMap: Map<string, SpriteFrame>,
    enemyAnims: AnimManifest,
    enemySprites: Map<string, SpriteFrame>,
    ensureBattleCommon: (onProgress?: (pct: number) => void) => Promise<void>,
    options: {
      facilitySprites?: Map<string, SpriteFrame>;
      onProgress?: (pct: number, label: string) => void;
      onRetry?: (attempt: number, maxRetries: number, error: unknown) => void;
      timeoutMs?: number;
      maxRetries?: number;
    } = {},
  ): Promise<SpriteFrame> {
    const stage = Math.max(1, level.stage ?? 1);
    const bundleName = resolveBundleForStage(stage);
    options.onProgress?.(5, '连接远程资源分包...');
    await this.loadBundle(bundleName);

    options.onProgress?.(15, '检查公共战斗资源...');
    await this.loadWithRetry(
      () => ensureBattleCommon((commonPct) => options.onProgress?.(15 + Math.round(commonPct * 0.45), '加载公共战斗资源...')),
      {
        timeoutMs: options.timeoutMs ?? 8000,
        maxRetries: options.maxRetries ?? 3,
        onRetry: options.onRetry,
      },
    );

    const terrainKey = `art/land-${stage}`;
    const activeElement = level.element ?? 'fire';
    const matrixKey = `facilities/matrix-${activeElement}`;
    const { paths, units } = this.collectEnemyPathsForLevel(level, enemyAnims);
    const keepPaths = new Set<string>([terrainKey, matrixKey, ...paths]);

    // Release previous stage assets no longer needed before loading new stage
    this.releaseStageAssets(artMap, enemySprites, keepPaths, options.facilitySprites);

    const totalAssets = 2 + paths.length;
    let doneAssets = 0;
    const reportAssetProgress = () => {
      doneAssets++;
      const pct = 60 + Math.round((doneAssets / Math.max(1, totalAssets)) * 40);
      options.onProgress?.(Math.min(100, pct), `加载第 ${stage} 关场景与敌军 (${doneAssets}/${totalAssets})...`);
    };

    const retryCfg: LoadRetryOptions = {
      timeoutMs: options.timeoutMs ?? 8000,
      maxRetries: options.maxRetries ?? 3,
      onRetry: options.onRetry,
    };

    const terrainTask = this.loadWithRetry(async () => {
      const existing = this.stageSprites.get(terrainKey);
      if (isSpriteFrameUsable(existing)) {
        reportAssetProgress();
        return existing;
      }
      const sf = await this.bridge.loadSpriteFrame(terrainKey);
      sf.addRef();
      this.stageSprites.set(terrainKey, sf);
      reportAssetProgress();
      return sf;
    }, retryCfg);

    const matrixTask = this.loadWithRetry(async () => {
      const existing = this.stageSprites.get(matrixKey);
      if (isSpriteFrameUsable(existing)) {
        options.facilitySprites?.set(`matrix-${activeElement}`, existing);
        reportAssetProgress();
        return;
      }
      const sf = await this.bridge.loadSpriteFrame(matrixKey);
      sf.addRef();
      this.stageSprites.set(matrixKey, sf);
      options.facilitySprites?.set(`matrix-${activeElement}`, sf);
      reportAssetProgress();
    }, retryCfg);

    const enemyTasks = paths.map((path) =>
      this.loadWithRetry(async () => {
        const existing = enemySprites.get(path);
        if (isSpriteFrameUsable(existing)) {
          if (!this.stageSprites.has(path)) {
            existing.addRef();
            this.stageSprites.set(path, existing);
          }
          reportAssetProgress();
          return;
        }
        const sf = await this.bridge.loadSpriteFrame(path);
        sf.addRef();
        this.stageSprites.set(path, sf);
        enemySprites.set(path, sf);
        reportAssetProgress();
      }, retryCfg),
    );

    const [terrain] = await Promise.all([terrainTask, matrixTask, ...enemyTasks]);

    // Slice cell regions for this stage's enemy sheets
    for (const unit of units) {
      for (const clip of Object.values(unit.clips)) {
        for (const pose of clip.frames) {
          if (pose.cell === undefined) continue;
          const sheetPath = pose.sprite.replace(/\.png$/, '');
          const cellKey = `${sheetPath}#${pose.cell}`;
          const existingCell = enemySprites.get(cellKey);
          if (isSpriteFrameUsable(existingCell)) continue;
          const sheet = enemySprites.get(sheetPath);
          if (!isSpriteFrameUsable(sheet)) continue;
          const frame = new SpriteFrame();
          const rect = new Rect((pose.cell % 4) * 160, Math.floor(pose.cell / 4) * 192, 160, 192);
          frame.reset({ texture: sheet.texture, rect, originalSize: new Size(160, 192) });
          enemySprites.set(cellKey, frame);
          const list = this.stageCellKeys.get(sheetPath) ?? [];
          list.push(cellKey);
          this.stageCellKeys.set(sheetPath, list);
        }
      }
    }

    const previousLand = artMap.get('current-land');
    if (terrain !== previousLand) {
      artMap.set('current-land', terrain);
    }
    this.currentStage = stage;
    this.loadedBundles.add(bundleName);
    return terrain;
  }

  public async ensureStageSuperweapon(
    swType: string,
    facilitySprites: Map<string, SpriteFrame>,
  ): Promise<void> {
    const id = `superweapon-${swType}`;
    const pairs: Array<[string, string, boolean]> = [
      [id, `facilities/${id}`, true],
      [`${id}-base`, `facilities/layers/${id}-base`, false],
      [`${id}-part`, `facilities/layers/${id}-part`, false],
    ];
    await Promise.all(
      pairs.map(async ([mapKey, path, required]) => {
        const existing = this.stageSprites.get(path);
        if (isSpriteFrameUsable(existing)) {
          facilitySprites.set(mapKey, existing);
          return;
        }
        try {
          const sf = await this.loadWithRetry(() => this.bridge.loadSpriteFrame(path));
          sf.addRef();
          this.stageSprites.set(path, sf);
          facilitySprites.set(mapKey, sf);
        } catch (err) {
          if (required) throw err;
        }
      }),
    );
  }

  public releaseStageAssets(
    artMap: Map<string, SpriteFrame>,
    enemySprites: Map<string, SpriteFrame>,
    keepPaths: Set<string> = new Set(),
    facilitySprites?: Map<string, SpriteFrame>,
  ): void {
    const evicted = new Map<string, SpriteFrame>();
    for (const [path, sf] of Array.from(this.stageSprites.entries())) {
      if (keepPaths.has(path)) continue;
      evicted.set(path, sf);
      this.stageSprites.delete(path);
      if (path.startsWith('art/')) {
        const key = path.slice(4);
        if (artMap.get('current-land') === sf) {
          artMap.delete('current-land');
        }
        artMap.delete(key);
      } else if (path.startsWith('facilities/layers/')) {
        const fid = path.slice('facilities/layers/'.length);
        if (facilitySprites?.get(fid) === sf) {
          facilitySprites.delete(fid);
        }
      } else if (path.startsWith('facilities/')) {
        const fid = path.slice('facilities/'.length);
        if (facilitySprites?.get(fid) === sf) {
          facilitySprites.delete(fid);
        }
      } else {
        enemySprites.delete(path);
        const cells = this.stageCellKeys.get(path);
        if (cells) {
          for (const ck of cells) {
            const csf = enemySprites.get(ck);
            if (csf && csf.isValid) {
              try {
                csf.destroy?.();
              } catch {
                // ignore
              }
            }
            enemySprites.delete(ck);
          }
          this.stageCellKeys.delete(path);
        }
      }
    }
    if (keepPaths.size === 0) {
      this.currentStage = 0;
    }
    if (evicted.size === 0) return;

    const protect = this.collectRetainedTextures(artMap, enemySprites, evicted);
    for (const sf of evicted.values()) {
      this.releaseSpriteFrame(sf, protect);
    }
    releaseUnusedManagerAssets();
  }

  public async ensureEnemyPreview(
    roleId: number,
    enemyAnims: AnimManifest,
    enemySprites: Map<string, SpriteFrame>,
  ): Promise<string | null> {
    const unit = this.resolveRoleUnit(roleId, enemyAnims);
    const spPath = unit?.clips.idle?.frames[0]?.sprite.replace(/\.png$/, '');
    if (!spPath) return null;
    const existing = enemySprites.get(spPath);
    if (isSpriteFrameUsable(existing)) {
      return spPath;
    }
    await this.dedupe(`preview:${spPath}`, async () => {
      if (isSpriteFrameUsable(enemySprites.get(spPath))) return;
      const sf = await this.loadWithRetry(() => this.bridge.loadSpriteFrame(spPath));
      sf.addRef();
      enemySprites.set(spPath, sf);
      this.previewSprites.set(spPath, sf);
    });
    return spPath;
  }

  public releaseEnemyPreviews(enemySprites: Map<string, SpriteFrame>): void {
    if (this.previewSprites.size === 0) return;
    const evicted = new Map<string, SpriteFrame>();
    for (const [path, sf] of this.previewSprites.entries()) {
      // Do not evict if actively retained by current battle stage
      if (this.stageSprites.has(path)) {
        this.previewSprites.delete(path);
        continue;
      }
      evicted.set(path, sf);
      if (enemySprites.get(path) === sf) {
        enemySprites.delete(path);
      }
      this.previewSprites.delete(path);
    }
    if (evicted.size === 0) return;
    const protect = this.collectRetainedTextures(undefined, enemySprites, evicted);
    for (const sf of evicted.values()) {
      this.releaseSpriteFrame(sf, protect);
    }
    releaseUnusedManagerAssets();
  }

  public preloadInBackground(
    stageNum: number,
    ensureBattleCommon: () => Promise<void>,
    _artMap: Map<string, SpriteFrame>,
    _enemyAnims: AnimManifest,
    _enemySprites: Map<string, SpriteFrame>,
  ): Promise<void> {
    if (this.backgroundTask) return this.backgroundTask;
    const targetStage = Math.max(1, Math.min(15, stageNum | 0));
    this.backgroundTask = (async () => {
      try {
        await this.loadBundle('bundle-battle-common');
        await ensureBattleCommon();
        // Warm next unlocked stage terrain so Home stays <= 50 MB while battle entry is instant
        const terrainKey = `art/land-${targetStage}`;
        await this.loadBundle(resolveBundleForStage(targetStage));
        if (!isSpriteFrameUsable(this.stageSprites.get(terrainKey))) {
          const sf = await this.loadWithRetry(() => this.bridge.loadSpriteFrame(terrainKey));
          sf.addRef();
          this.stageSprites.set(terrainKey, sf);
        }
        this.currentStage = targetStage;
        this.backgroundDone = true;
      } catch (err) {
        console.warn('[PreloadManager] Background preload deferred:', err);
      }
    })();
    return this.backgroundTask;
  }

  public dispose(): void {
    this.stageSprites.clear();
    this.stageCellKeys.clear();
    this.worldCoverSprites.clear();
    this.previewSprites.clear();
    this.pinnedTextures.clear();
    this.inFlight.clear();
  }
}

export type { AudioClip };
