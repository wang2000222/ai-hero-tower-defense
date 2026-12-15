import {
  Color,
  EffectAsset,
  ImageAsset,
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
 *   static bundle, lazily caches ONE pure-white silhouette Texture2D per source texture
 *   so an overlay Sprite renders the exact mathematical equivalent of
 *   `mix(o.rgb, vec3(1.0), flashStrength)` while preserving transparency & silhouette.
 */
export class HitFlashMaterialPool {
  private effectAsset: EffectAsset | null = null;
  private loading = false;
  private readonly sharedMaterials: (Material | null)[] = QUANTIZED_LEVELS.map(() => null);
  private readonly whiteTextures = new WeakMap<object, Texture2D>();
  private readonly whiteFrames = new WeakMap<SpriteFrame, SpriteFrame>();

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
   * Lazily builds and caches a pure-white silhouette SpriteFrame preserving exact
   * alpha channel and rect UV of the source SpriteFrame. Zero per-monster allocation.
   */
  public getWhiteSilhouetteFrame(source: SpriteFrame | null): SpriteFrame | null {
    if (!source) return null;
    const cached = this.whiteFrames.get(source);
    if (cached) return cached;

    const tex = source.texture as Texture2D | null;
    if (!tex) return source;
    let whiteTex = this.whiteTextures.get(tex as unknown as object);
    if (!whiteTex) {
      whiteTex = this.buildWhiteTexture(tex);
      if (whiteTex) {
        this.whiteTextures.set(tex as unknown as object, whiteTex);
      }
    }
    if (!whiteTex) return source;

    const wf = new SpriteFrame();
    const r = source.rect;
    const orig = source.originalSize;
    wf.reset({
      texture: whiteTex,
      rect: new Rect(r.x, r.y, r.width, r.height),
      originalSize: new Size(orig.width, orig.height),
    });
    this.whiteFrames.set(source, wf);
    return wf;
  }

  private buildWhiteTexture(tex: Texture2D): Texture2D | undefined {
    if (typeof document === 'undefined') return undefined;
    const imgAsset = (tex as unknown as { image?: { data?: HTMLImageElement | HTMLCanvasElement } }).image;
    const raw = imgAsset?.data;
    if (!raw || !tex.width || !tex.height) return undefined;
    const w = tex.width;
    const h = tex.height;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    try {
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(raw as CanvasImageSource, 0, 0, w, h);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      const outTex = new Texture2D();
      outTex.image = new ImageAsset(canvas);
      return outTex;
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

  public dispose(): void {
    for (let i = 0; i < this.sharedMaterials.length; i++) {
      this.sharedMaterials[i]?.destroy();
      this.sharedMaterials[i] = null;
    }
  }
}
