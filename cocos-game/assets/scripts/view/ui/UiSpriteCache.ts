import { Color, ImageAsset, Node, Rect, Sprite, SpriteFrame, Texture2D, UITransform, Vec2 } from 'cc';
import type { HeroId } from '../../config/GameTypes';
import { createUINode } from '../UiNodeUtils';

export interface RoundedBoxParts {
  node: Node;
  bg: Sprite;
  border?: Sprite;
  shadow?: Sprite;
}

export interface ProgressBarParts {
  root: Node;
  track: Sprite;
  fill: Sprite;
  border?: Sprite;
  maxW: number;
  barH: number;
  setRatio: (ratio: number, color?: Color) => void;
}

const HERO_AVATAR_CROPS: Record<HeroId, [number, number, number]> = {
  deepseek: [76, 44, 176],
  claude: [70, 44, 176],
  chatgpt: [62, 34, 176],
  gemini: [68, 50, 176],
  doubao: [64, 44, 176],
};

function makeTextureFrame(
  width: number,
  height: number,
  rgba: Uint8Array,
  insets?: number,
): SpriteFrame {
  const tex = new Texture2D();
  tex.reset({
    width,
    height,
    format: Texture2D.PixelFormat.RGBA8888,
  });
  tex.uploadData(rgba);
  const sf = new SpriteFrame();
  sf.packable = false;
  sf.texture = tex;
  if (insets && insets > 0) {
    sf.insetTop = insets;
    sf.insetBottom = insets;
    sf.insetLeft = insets;
    sf.insetRight = insets;
  }
  return sf;
}

function paintToFrame(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, s: number) => void,
  insets?: number,
): SpriteFrame | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, size, size);
  draw(ctx, size);
  const raw = ctx.getImageData(0, 0, size, size).data;
  return makeTextureFrame(size, size, new Uint8Array(raw.buffer), insets);
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/**
 * Minimal shared pure-white UI primitive cache (only 6 tiny base textures total,
 * reused across all UI panels, buttons, pills, bars, circles, and shadows via tint + 9-slice)
 * plus per-hero circular bust avatars (eliminates Mask & Graphics overhead and avoids texture mix-ups).
 */
export class UiSpriteCache {
  private static _atlasTex: Texture2D | null = null;
  private static _white: SpriteFrame | null = null;
  private static _panel9: SpriteFrame | null = null;
  private static _border9: SpriteFrame | null = null;
  private static _circle: SpriteFrame | null = null;
  private static _ring: SpriteFrame | null = null;
  private static _softShadow: SpriteFrame | null = null;
  private static readonly _heroAvatars = new Map<HeroId, { sourceTex: unknown; frame: SpriteFrame }>();

  private static makeSubFrame(
    tex: Texture2D,
    rx: number,
    ry: number,
    rw: number,
    rh: number,
    insets = 0,
  ): SpriteFrame {
    const sf = new SpriteFrame();
    sf.packable = false;
    sf.reset({
      texture: tex,
      rect: new Rect(rx, ry, rw, rh),
      originalSize: { width: rw, height: rh } as never,
      offset: new Vec2(0, 0),
    });
    if (insets > 0) {
      sf.insetTop = insets;
      sf.insetBottom = insets;
      sf.insetLeft = insets;
      sf.insetRight = insets;
    }
    return sf;
  }

  /**
   * Builds ONE single 256x256 pure-white UI primitive atlas containing all 6 base tiles
   * (`panel9`, `border9`, `circle`, `ring`, `softShadow`, `white`) so every UI box, pill,
   * shadow, circle, ring, and progress bar shares 1 GPU Texture2D and batches together.
   */
  private static ensureAtlas(): void {
    if (this._atlasTex) return;
    const S = 256;
    let rgba: Uint8Array;
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = S;
      canvas.height = S;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, S, S);
        // (0,0) 64x64: panel9
        ctx.save();
        ctx.fillStyle = '#FFFFFF';
        traceRoundedRect(ctx, 1, 1, 62, 62, 14);
        ctx.fill();
        ctx.restore();

        // (64,0) 64x64: border9
        ctx.save();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3;
        traceRoundedRect(ctx, 66, 2, 60, 60, 13);
        ctx.stroke();
        ctx.restore();

        // (128,0) 64x64: circle
        ctx.save();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(160, 32, 30.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // (192,0) 64x64: ring
        ctx.save();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(224, 32, 29, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // (0,64) 64x64: softShadow
        ctx.save();
        const grad = ctx.createRadialGradient(32, 96, 0, 32, 96, 31);
        grad.addColorStop(0, 'rgba(255,255,255,1)');
        grad.addColorStop(0.55, 'rgba(255,255,255,0.68)');
        grad.addColorStop(0.84, 'rgba(255,255,255,0.18)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 64, 64, 64);
        ctx.restore();

        // (64,64) 64x64: solid white (with wide bleed margin so (72,72,48,48) never samples transparent edges)
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(64, 64, 64, 64);

        const raw = ctx.getImageData(0, 0, S, S).data;
        rgba = new Uint8Array(raw.buffer);
      } else {
        rgba = new Uint8Array(S * S * 4);
        rgba.fill(255);
      }
    } else {
      rgba = new Uint8Array(S * S * 4);
      rgba.fill(255);
    }

    const tex = new Texture2D();
    tex.reset({
      width: S,
      height: S,
      format: Texture2D.PixelFormat.RGBA8888,
    });
    tex.uploadData(rgba);
    this._atlasTex = tex;

    this._panel9 = this.makeSubFrame(tex, 0, 0, 64, 64, 18);
    this._border9 = this.makeSubFrame(tex, 64, 0, 64, 64, 18);
    this._circle = this.makeSubFrame(tex, 128, 0, 64, 64);
    this._ring = this.makeSubFrame(tex, 192, 0, 64, 64);
    this._softShadow = this.makeSubFrame(tex, 0, 64, 64, 64);
    this._white = this.makeSubFrame(tex, 72, 72, 48, 48);
  }

  public static get white(): SpriteFrame {
    this.ensureAtlas();
    return this._white!;
  }

  public static get panel9(): SpriteFrame {
    this.ensureAtlas();
    return this._panel9!;
  }

  public static get border9(): SpriteFrame {
    this.ensureAtlas();
    return this._border9!;
  }

  public static get circle(): SpriteFrame {
    this.ensureAtlas();
    return this._circle!;
  }

  public static get ring(): SpriteFrame {
    this.ensureAtlas();
    return this._ring!;
  }

  public static get softShadow(): SpriteFrame {
    this.ensureAtlas();
    return this._softShadow!;
  }

  /**
   * Bakes an isolated anti-aliased 128x128 circular portrait SpriteFrame directly from `baseSf.texture`
   * for `heroId`. Avoids Mask stencil buffers AND guarantees distinct per-hero avatars.
   */
  public static getCircularHeroAvatar(heroId: HeroId, baseSf: SpriteFrame | null | undefined): SpriteFrame | null {
    if (!baseSf) return null;
    const origTex = (baseSf as unknown as { original?: { _texture?: Texture2D } }).original?._texture ?? baseSf.texture;
    if (!origTex) return baseSf;
    const prev = this._heroAvatars.get(heroId);
    if (prev && prev.sourceTex === origTex) {
      return prev.frame;
    }

    const [cx, cy, size] = HERO_AVATAR_CROPS[heroId] ?? [70, 44, 176];
    let frame: SpriteFrame | null = null;

    if (typeof document !== 'undefined') {
      const tex = origTex as unknown as {
        image?: ImageAsset & { data?: CanvasImageSource; _nativeAsset?: CanvasImageSource };
        getHtmlElementObj?: () => CanvasImageSource | null;
      };
      const imgEl = tex.getHtmlElementObj?.() ?? tex.image?.data ?? tex.image?._nativeAsset ?? null;
      if (imgEl) {
        const iw = (imgEl as { naturalWidth?: number; width?: number }).naturalWidth
          ?? (imgEl as { width?: number }).width ?? 320;
        const ih = (imgEl as { naturalHeight?: number; height?: number }).naturalHeight
          ?? (imgEl as { height?: number }).height ?? 384;
        const sx = iw / 320;
        const sy = ih / 384;
        const scx = cx * sx;
        const scy = cy * sy;
        const scw = size * sx;
        const sch = size * sy;

        const outSize = 128;
        const canvas = document.createElement('canvas');
        canvas.width = outSize;
        canvas.height = outSize;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, outSize, outSize);
          ctx.save();
          ctx.beginPath();
          ctx.arc(outSize * 0.5, outSize * 0.5, outSize * 0.5 - 2, 0, Math.PI * 2);
          ctx.closePath();
          ctx.clip();
          try {
            ctx.drawImage(imgEl, scx, scy, scw, sch, 0, 0, outSize, outSize);
            const raw = ctx.getImageData(0, 0, outSize, outSize).data;
            frame = makeTextureFrame(outSize, outSize, new Uint8Array(raw.buffer));
          } catch {
            frame = null;
          }
          ctx.restore();
        }
      }
    }

    if (!frame) {
      const texW = origTex.width || 320;
      const texH = origTex.height || 384;
      const sx = texW / 320;
      const sy = texH / 384;
      frame = new SpriteFrame();
      frame.reset({
        texture: origTex,
        rect: new Rect(cx * sx, cy * sy, size * sx, size * sy),
      });
      frame.packable = false;
    }

    this._heroAvatars.set(heroId, { sourceTex: origTex, frame });
    return frame;
  }

  public static attachSolid(node: Node, color: Color): Sprite {
    let sp = node.getComponent(Sprite);
    if (!sp) sp = node.addComponent(Sprite);
    sp.sizeMode = Sprite.SizeMode.CUSTOM;
    sp.type = Sprite.Type.SIMPLE;
    sp.spriteFrame = this.white;
    sp.color = color.clone();
    return sp;
  }

  public static attachSoftShadow(node: Node, color: Color): Sprite {
    let sp = node.getComponent(Sprite);
    if (!sp) sp = node.addComponent(Sprite);
    sp.sizeMode = Sprite.SizeMode.CUSTOM;
    sp.type = Sprite.Type.SIMPLE;
    sp.spriteFrame = this.softShadow;
    sp.color = color.clone();
    return sp;
  }

  public static attachCircle(node: Node, color: Color, ringColor?: Color): { fill: Sprite; ring?: Sprite } {
    let fill = node.getComponent(Sprite);
    if (!fill) fill = node.addComponent(Sprite);
    fill.sizeMode = Sprite.SizeMode.CUSTOM;
    fill.type = Sprite.Type.SIMPLE;
    fill.spriteFrame = this.circle;
    fill.color = color.clone();

    let ring: Sprite | undefined;
    if (ringColor) {
      const ut = node.getComponent(UITransform);
      const w = ut?.width ?? 64;
      const h = ut?.height ?? 64;
      const rNode = createUINode('Ring', w, h);
      ring = rNode.addComponent(Sprite);
      ring.sizeMode = Sprite.SizeMode.CUSTOM;
      ring.type = Sprite.Type.SIMPLE;
      ring.spriteFrame = this.ring;
      ring.color = ringColor.clone();
      node.addChild(rNode);
    }
    return { fill, ring };
  }

  public static attachRoundedBox(
    node: Node,
    w: number,
    h: number,
    fillColor: Color,
    borderColor?: Color,
    shadowColor?: Color,
  ): RoundedBoxParts {
    const ut = node.getComponent(UITransform);
    if (ut) ut.setContentSize(w, h);

    let shadow: Sprite | undefined;
    if (shadowColor) {
      const sNode = node.getChildByName('_BoxShadow') ?? createUINode('_BoxShadow', w, h);
      sNode.setPosition(0, -3, 0);
      shadow = sNode.getComponent(Sprite) ?? sNode.addComponent(Sprite);
      shadow.sizeMode = Sprite.SizeMode.CUSTOM;
      shadow.spriteFrame = this.panel9;
      shadow.type = Sprite.Type.SLICED;
      shadow.color = shadowColor.clone();
      if (!sNode.parent) node.addChild(sNode);
      sNode.setSiblingIndex(0);
    }

    const bgNode = node.getChildByName('_BoxBg') ?? createUINode('_BoxBg', w, h);
    const bg = bgNode.getComponent(Sprite) ?? bgNode.addComponent(Sprite);
    bg.sizeMode = Sprite.SizeMode.CUSTOM;
    bg.spriteFrame = this.panel9;
    bg.type = Sprite.Type.SLICED;
    bg.color = fillColor.clone();
    if (!bgNode.parent) node.addChild(bgNode);
    bgNode.setSiblingIndex(shadow ? 1 : 0);

    let border: Sprite | undefined;
    if (borderColor) {
      const bNode = node.getChildByName('_BoxBorder') ?? createUINode('_BoxBorder', w, h);
      border = bNode.getComponent(Sprite) ?? bNode.addComponent(Sprite);
      border.sizeMode = Sprite.SizeMode.CUSTOM;
      border.spriteFrame = this.border9;
      border.type = Sprite.Type.SLICED;
      border.color = borderColor.clone();
      if (!bNode.parent) node.addChild(bNode);
      bNode.setSiblingIndex(shadow ? 2 : 1);
    }

    return { node, bg, border, shadow };
  }

  public static updateRoundedBox(
    box: RoundedBoxParts,
    fillColor: Color,
    borderColor?: Color,
    shadowColor?: Color,
  ): void {
    box.bg.color = fillColor.clone();
    if (box.border && borderColor) box.border.color = borderColor.clone();
    if (box.shadow && shadowColor) box.shadow.color = shadowColor.clone();
  }

  public static attachProgressBar(
    parent: Node,
    name: string,
    x: number,
    y: number,
    w: number,
    h: number,
    trackColor: Color,
    fillColor: Color,
    borderColor?: Color,
  ): ProgressBarParts {
    const root = createUINode(name, w, h);
    root.setPosition(x, y, 0);
    const box = this.attachRoundedBox(root, w, h, trackColor, borderColor);

    const innerMaxW = Math.max(4, w - 4);
    const innerH = Math.max(4, h - 4);
    const fNode = createUINode('Fill', innerMaxW, innerH);
    fNode.setPosition(-innerMaxW * 0.5, 0, 0);
    const fut = fNode.getComponent(UITransform);
    if (fut) fut.setAnchorPoint(0, 0.5);
    const fill = fNode.addComponent(Sprite);
    fill.sizeMode = Sprite.SizeMode.CUSTOM;
    fill.spriteFrame = this.panel9;
    fill.type = Sprite.Type.SLICED;
    fill.color = fillColor.clone();
    root.addChild(fNode);
    if (box.border) box.border.node.setSiblingIndex(root.children.length - 1);

    parent.addChild(root);
    const setRatio = (ratio: number, color?: Color) => {
      const r = Math.max(0, Math.min(1, ratio));
      fNode.active = r > 0.005;
      if (fNode.active && fut) {
        fut.setContentSize(Math.max(4, innerMaxW * r), innerH);
      }
      if (color) fill.color = color.clone();
    };
    return { root, track: box.bg, fill, border: box.border, maxW: innerMaxW, barH: innerH, setRatio };
  }
}
