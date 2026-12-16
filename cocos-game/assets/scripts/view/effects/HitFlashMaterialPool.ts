import {
  Color,
  dynamicAtlasManager,
  EffectAsset,
  Material,
  Rect,
  resources,
  Size,
  Sprite,
  SpriteFrame,
  Texture2D,
  Vec4,
} from 'cc';

const QUANTIZED_LEVELS = [0.22, 0.42, 0.62, 0.82, 0.96] as const;

/**
 * Shared Hit-Flash Material & White-Silhouette Texture Pool.
 *
 * - In Cocos Creator 3.8.8 editor / release builds, loads `effects/sprite-hit-flash`
 *   and shares 5 quantized Material buckets across all monsters (zero per-unit allocation).
 * - In preview.mjs web-mobile builds where custom `.effect` isn't precompiled into the
 *   static bundle, lazily caches ONE cropped pure-white silhouette SpriteFrame per source
 *   frame cell (packable into Dynamic Atlas, cleanly destroyed on clearWhiteCache/dispose).
 */
export class HitFlashMaterialPool {
  private effectAsset: EffectAsset | null = null;
  private loading = false;
  private readonly sharedMaterials: (Material | null)[] = QUANTIZED_LEVELS.map(() => null);
  private readonly ownedWhiteTextures: Texture2D[] = [];
  private readonly whiteFrames = new Map<SpriteFrame, SpriteFrame>();

  public preload(): void {
    if (this.loading || this.effectAsset) return;
    this.loading = true;
    try {
      resources.load('effects/sprite-hit-flash', EffectAsset, (err, asset) => {
        this.loading = false;
        if (!err && asset) {
          this.effectAsset = asset;
        }
      });
    } catch {
      this.loading = false;
    }
  }

  public hasShaderEffect(): boolean {
    return this.effectAsset !== null;
  }

  /**
   * Returns a shared quantized Material for the requested flashStrength (0..1),
   * or null if the custom `.effect` shader is not available in the current runtime.
   */
  public getSharedMaterial(flashStrength: number): Material | null {
    if (!this.effectAsset || flashStrength <= 0.04) return null;
    let bucket = 0;
    for (let i = 0; i < QUANTIZED_LEVELS.length; i++) {
      if (flashStrength >= QUANTIZED_LEVELS[i] - 0.1) bucket = i;
    }
    let mat = this.sharedMaterials[bucket];
    if (!mat) {
      mat = new Material();
      mat.initialize({
        effectAsset: this.effectAsset,
        defines: { USE_TEXTURE: true },
      });
      mat.setProperty('flashParams', new Vec4(QUANTIZED_LEVELS[bucket], 0, 0, 0));
      mat.setProperty('flashColor', new Vec4(1, 1, 1, 1));
      this.sharedMaterials[bucket] = mat;
    }
    return mat;
  }

  /**
   * Lazily builds and caches a cropped pure-white silhouette SpriteFrame for only the
   * active source frame cell so it packs cleanly into the Dynamic Atlas and frees on exit.
   */
  public getWhiteSilhouetteFrame(source: SpriteFrame | null): SpriteFrame | null {
    if (!source) return null;
    const cached = this.whiteFrames.get(source);
    if (cached && (cached.texture as Texture2D | null)?.isValid) {
      return cached;
    }

    const orig = (source as unknown as { original?: { _texture?: Texture2D; _x?: number; _y?: number } }).original;
    const rawTex = (orig?._texture ?? source.texture) as Texture2D | null;
    if (!rawTex) return source;

    const r = source.rect;
    const sx = orig?._texture ? (orig._x ?? 0) : r.x;
    const sy = orig?._texture ? (orig._y ?? 0) : r.y;
    const sw = Math.max(1, Math.round(r.width));
    const sh = Math.max(1, Math.round(r.height));
    const built = this.buildWhiteCellTexture(rawTex, sx, sy, sw, sh);
    if (!built) return source;

    const wf = new SpriteFrame();
    wf.packable = true;
    wf.reset({
      texture: built.tex,
      rect: new Rect(0, 0, built.dw, built.dh),
      originalSize: new Size(sw, sh),
    });
    this.whiteFrames.set(source, wf);
    return wf;
  }

  private buildWhiteCellTexture(
    rawTex: Texture2D,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
  ): { tex: Texture2D; dw: number; dh: number } | undefined {
    if (typeof document === 'undefined') return undefined;
    const texWrap = rawTex as unknown as {
      image?: { data?: CanvasImageSource; _nativeAsset?: CanvasImageSource };
      getHtmlElementObj?: () => CanvasImageSource | null;
    };
    const raw = texWrap.getHtmlElementObj?.() ?? texWrap.image?.data ?? texWrap.image?._nativeAsset;
    if (!raw || !rawTex.width || !rawTex.height) return undefined;

    const maxSide = Math.max(sw, sh);
    const scale = maxSide > 256 ? 256 / maxSide : 1;
    const dw = Math.max(1, Math.round(sw * scale));
    const dh = Math.max(1, Math.round(sh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = dw;
    canvas.height = dh;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    try {
      ctx.clearRect(0, 0, dw, dh);
      ctx.drawImage(raw, sx, sy, sw, sh, 0, 0, dw, dh);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, dw, dh);
      const data = ctx.getImageData(0, 0, dw, dh).data;
      const outTex = new Texture2D();
      outTex.reset({
        width: dw,
        height: dh,
        format: Texture2D.PixelFormat.RGBA8888,
      });
      outTex.uploadData(new Uint8Array(data.buffer));
      this.ownedWhiteTextures.push(outTex);
      return { tex: outTex, dw, dh };
    } catch {
      return undefined;
    }
  }

  /**
   * Applies real hit-flash to a Sprite (and optional overlay Sprite) with zero
   * per-frame material allocations and zero residual white tint when flashStrength === 0.
   */
  public applyToUnit(
    mainSprite: Sprite,
    overlaySprite: Sprite | undefined,
    flashStrength: number,
    flashTint?: Color,
  ): void {
    const strength = Math.max(0, Math.min(1, flashStrength));
    if (strength <= 0.04) {
      if (mainSprite.customMaterial !== null) {
        mainSprite.customMaterial = null;
      }
      if (overlaySprite && overlaySprite.node.active) {
        overlaySprite.node.active = false;
      }
      return;
    }

    const shaderMat = this.getSharedMaterial(strength);
    if (shaderMat) {
      if (mainSprite.customMaterial !== shaderMat) {
        mainSprite.customMaterial = shaderMat;
      }
      if (overlaySprite && overlaySprite.node.active) {
        overlaySprite.node.active = false;
      }
      return;
    }

    // Fallback when custom .effect isn't compiled (e.g. preview.mjs web-mobile):
    // alpha-blend cached white silhouette over mainSprite => exact mix(orig.rgb, white, strength)
    if (overlaySprite) {
      overlaySprite.node.active = true;
      const wf = this.getWhiteSilhouetteFrame(mainSprite.spriteFrame);
      if (wf && overlaySprite.spriteFrame !== wf) {
        overlaySprite.spriteFrame = wf;
      }
      const c = flashTint ?? Color.WHITE;
      overlaySprite.color = new Color(c.r, c.g, c.b, Math.round(strength * 245));
    }
  }

  public clearWhiteCache(): void {
    for (const wf of this.whiteFrames.values()) {
      try {
        dynamicAtlasManager?.deleteAtlasSpriteFrame?.(wf);
      } catch {
        // ignore if not packed
      }
      wf.destroy();
    }
    this.whiteFrames.clear();
    for (const tex of this.ownedWhiteTextures) {
      if (tex?.isValid) tex.destroy();
    }
    this.ownedWhiteTextures.length = 0;
  }

  public dispose(): void {
    this.clearWhiteCache();
    for (let i = 0; i < this.sharedMaterials.length; i++) {
      this.sharedMaterials[i]?.destroy();
      this.sharedMaterials[i] = null;
    }
  }
}
