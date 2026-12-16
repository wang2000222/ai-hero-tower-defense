import {
  Color,
  Graphics,
  Node,
  Sprite,
  SpriteFrame,
  Texture2D,
  UITransform,
} from 'cc';
import { ElementType, EnemyInstance, Point2D } from '../../config/GameTypes';
import { QualityTier } from './ParticleSystem2D';

export const MATRIX_PERSP_Y = 0.75;

/** Strict mobile particle caps for MatrixEffectSystem (shares total screen budget cleanly). */
export const MATRIX_PARTICLE_BUDGET: Record<QualityTier, number> = {
  high: 220,
  medium: 140,
  low: 72,
};

export interface MatrixPalette {
  backingRgb: [number, number, number];
  darkRgb: [number, number, number];
  midRgb: [number, number, number];
  brightRgb: [number, number, number];
  coreRgb: [number, number, number];
  /** True for matrix-dark: pitch-black void core + ultra-bright magenta event horizon */
  invertCore: boolean;
  /** Color-over-lifetime stops [t=0, t=0.33, t=0.68, t=1.0] */
  lifeStops: readonly [
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
  ];
}

export const MATRIX_PALETTES: Record<ElementType, MatrixPalette> = {
  fire: {
    backingRgb: [28, 10, 6],
    darkRgb: [138, 28, 10],
    midRgb: [255, 108, 28],
    brightRgb: [255, 214, 72],
    coreRgb: [255, 252, 232],
    invertCore: false,
    lifeStops: [
      [255, 250, 224], // White hot
      [255, 220, 78],  // Solar yellow
      [255, 112, 32],  // Magma orange
      [148, 22, 18],   // Dark crimson ember
    ],
  },
  ice: {
    backingRgb: [8, 24, 38],
    darkRgb: [24, 92, 152],
    midRgb: [72, 204, 255],
    brightRgb: [188, 246, 255],
    coreRgb: [255, 255, 255],
    invertCore: false,
    lifeStops: [
      [255, 255, 255],
      [196, 248, 255],
      [78, 204, 255],
      [34, 108, 178],
    ],
  },
  electric: {
    backingRgb: [10, 14, 36],
    darkRgb: [46, 52, 176],
    midRgb: [76, 178, 255],
    brightRgb: [182, 242, 255],
    coreRgb: [255, 255, 255],
    invertCore: false,
    lifeStops: [
      [255, 255, 255],
      [192, 244, 255],
      [82, 174, 255],
      [74, 62, 198],
    ],
  },
  poison: {
    backingRgb: [10, 26, 12],
    darkRgb: [22, 92, 28],
    midRgb: [88, 222, 76],
    brightRgb: [186, 255, 118],
    coreRgb: [244, 255, 214],
    invertCore: false,
    lifeStops: [
      [238, 255, 196],
      [144, 248, 92],
      [66, 196, 68],
      [26, 98, 38],
    ],
  },
  dark: {
    backingRgb: [10, 4, 18],
    darkRgb: [76, 14, 128],
    midRgb: [168, 44, 232],
    brightRgb: [255, 78, 222],
    coreRgb: [8, 3, 14], // Pitch-black singularity void core!
    invertCore: true,
    lifeStops: [
      [255, 120, 238], // Magenta event horizon
      [182, 62, 245],  // Deep violet
      [92, 24, 152],   // Shadow purple
      [14, 6, 24],     // Void black
    ],
  },
};

function rgbStr(rgb: [number, number, number], a = 1): string {
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a.toFixed(3)})`;
}

/**
 * Pre-renders procedural arcane sigil layers once to offscreen `<canvas>` textures
 * (`packable = false`, zero per-frame path rebuilds; GPU only rotates & scales sprites).
 */
class MatrixSigilCache {
  private readonly frames = new Map<string, SpriteFrame>();

  public getFrame(key: string): SpriteFrame | null {
    if (typeof document === 'undefined') return null;
    const hit = this.frames.get(key);
    if (hit) return hit;

    const size = 192;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const cx = size * 0.5;
    const cy = size * 0.5;
    ctx.clearRect(0, 0, size, size);

    if (key === 'backing') {
      const grad = ctx.createRadialGradient(cx, cy, 12, cx, cy, 90);
      grad.addColorStop(0, 'rgba(10, 14, 12, 0.72)');
      grad.addColorStop(0.58, 'rgba(10, 14, 12, 0.42)');
      grad.addColorStop(1, 'rgba(10, 14, 12, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    } else {
      const parts = key.split(':');
      const kind = parts[0];
      const el = (parts[1] as ElementType) || 'fire';
      const pal = MATRIX_PALETTES[el] ?? MATRIX_PALETTES.fire;
      this.paintSigilLayer(ctx, cx, cy, kind, pal);
    }

    try {
      const raw = ctx.getImageData(0, 0, size, size).data;
      const tex = new Texture2D();
      tex.reset({
        width: size,
        height: size,
        format: Texture2D.PixelFormat.RGBA8888,
      });
      tex.uploadData(new Uint8Array(raw.buffer));
      const sf = new SpriteFrame();
      sf.packable = false;
      sf.texture = tex;
      this.frames.set(key, sf);
      return sf;
    } catch {
      return null;
    }
  }

  public getCacheCount(): number {
    return this.frames.size;
  }

  private paintSigilLayer(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    kind: string,
    pal: MatrixPalette,
  ): void {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'miter';

    if (kind === 'outer') {
      const r = 74;
      const segs = 6;
      const step = (Math.PI * 2) / segs;
      // Pass 1: dark rim contrast
      ctx.strokeStyle = rgbStr(pal.darkRgb, 0.72);
      ctx.lineWidth = 7;
      for (let s = 0; s < segs; s++) {
        const a0 = s * step + 0.1;
        ctx.beginPath();
        ctx.arc(cx, cy, r, a0, a0 + step * 0.68);
        ctx.stroke();
      }
      // Pass 2: lighter additive saturated glow
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = rgbStr(pal.midRgb, 0.92);
      ctx.lineWidth = 3.2;
      for (let s = 0; s < segs; s++) {
        const a0 = s * step + 0.1;
        ctx.beginPath();
        ctx.arc(cx, cy, r, a0, a0 + step * 0.68);
        ctx.stroke();
      }
      // Pixel tick marks + bright notch tips
      ctx.strokeStyle = pal.invertCore ? rgbStr(pal.brightRgb, 0.95) : rgbStr(pal.coreRgb, 0.92);
      ctx.lineWidth = 1.6;
      for (let k = 0; k < 24; k++) {
        const a = (k * Math.PI * 2) / 24;
        const inner = k % 4 === 0 ? r - 9 : r - 5;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
        ctx.lineTo(cx + Math.cos(a) * (r + 3), cy + Math.sin(a) * (r + 3));
        ctx.stroke();
      }
    } else if (kind === 'star_tri' || kind === 'star_hex' || kind === 'star_oct') {
      const r = kind === 'star_tri' ? 54 : kind === 'star_hex' ? 60 : 64;
      const drawPolySet = (width: number, col: string) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = width;
        const drawN = (sides: number, offset: number) => {
          ctx.beginPath();
          for (let i = 0; i <= sides; i++) {
            const a = offset + (i * Math.PI * 2) / sides;
            const px = cx + Math.cos(a) * r;
            const py = cy + Math.sin(a) * r;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        };
        if (kind === 'star_tri') {
          drawN(3, 0);
          ctx.beginPath();
          ctx.arc(cx, cy, r * 0.56, 0, Math.PI * 2);
          ctx.stroke();
        } else if (kind === 'star_hex') {
          drawN(3, 0);
          drawN(3, Math.PI);
          ctx.beginPath();
          ctx.arc(cx, cy, r * 0.66, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          drawN(4, 0);
          drawN(4, Math.PI / 4);
          ctx.beginPath();
          ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
          ctx.stroke();
        }
      };

      drawPolySet(5.5, rgbStr(pal.darkRgb, 0.72));
      ctx.globalCompositeOperation = 'lighter';
      drawPolySet(2.8, rgbStr(pal.brightRgb, 0.9));
      drawPolySet(1.2, pal.invertCore ? rgbStr(pal.brightRgb, 0.98) : rgbStr(pal.coreRgb, 0.96));

      // Glowing corner rune diamonds
      const corners = kind === 'star_tri' ? 3 : kind === 'star_hex' ? 6 : 8;
      for (let i = 0; i < corners; i++) {
        const a = (i * Math.PI * 2) / corners;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        ctx.fillStyle = pal.invertCore ? rgbStr(pal.brightRgb, 0.95) : rgbStr(pal.coreRgb, 0.95);
        ctx.fillRect(px - 2.5, py - 2.5, 5, 5);
      }
    } else if (kind === 'grand') {
      const r = 84;
      const segs = 8;
      const step = (Math.PI * 2) / segs;
      ctx.strokeStyle = rgbStr(pal.darkRgb, 0.78);
      ctx.lineWidth = 6.5;
      for (let s = 0; s < segs; s++) {
        const a0 = s * step + 0.08;
        ctx.beginPath();
        ctx.arc(cx, cy, r, a0, a0 + step * 0.62);
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = rgbStr(pal.brightRgb, 0.92);
      ctx.lineWidth = 2.6;
      for (let s = 0; s < segs; s++) {
        const a0 = s * step + 0.08;
        ctx.beginPath();
        ctx.arc(cx, cy, r, a0, a0 + step * 0.62);
        ctx.stroke();
      }
      ctx.fillStyle = pal.invertCore ? rgbStr(pal.brightRgb, 1) : rgbStr(pal.coreRgb, 0.95);
      for (let s = 0; s < segs; s++) {
        const a = s * step;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        ctx.fillRect(px - 2.6, py - 2.6, 5.2, 5.2);
      }
    }

    ctx.restore();
  }
}

type MatrixParticleKind =
  | 'fire_vortex'
  | 'ice_crystal'
  | 'electric_spark'
  | 'poison_mist'
  | 'poison_bubble'
  | 'poison_drop'
  | 'dark_inward'
  | 'charge_suck'
  | 'stretch_spark';

interface MatrixParticle {
  active: boolean;
  decor: boolean;
  element: ElementType;
  kind: MatrixParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  tx: number;
  ty: number;
  gravity: number;
  drag: number;
  size: number;
  endSize: number;
  age: number;
  maxAge: number;
  phase: number;
  popped: boolean;
}

interface ForkedBolt {
  active: boolean;
  element: ElementType;
  ptsX: Float32Array;
  ptsY: Float32Array;
  segCount: number;
  hasBranch: boolean;
  brX0: number;
  brY0: number;
  brX1: number;
  brY1: number;
  brX2: number;
  brY2: number;
  width: number;
  age: number;
  duration: number;
  /** 0.08s afterimage decay phase after peak strike */
  afterimageWindow: number;
}

interface SpaceTear {
  active: boolean;
  element: ElementType;
  x: number;
  y: number;
  angle: number;
  length: number;
  age: number;
  duration: number;
}

interface PersistentField {
  active: boolean;
  element: ElementType;
  level: number;
  x: number;
  y: number;
  mapX: number;
  mapY: number;
  radiusPx: number;
  radiusMap: number;
  age: number;
  duration: number;
  emitAcc: number;
  contactAcc: number;
}

interface ShockWave {
  active: boolean;
  element: ElementType;
  x: number;
  y: number;
  r0: number;
  r1: number;
  age: number;
  duration: number;
  delay: number;
  lineWidth: number;
  invertCore: boolean;
}

export interface MatrixTowerSpriteRig {
  tiltRoot: Node;
  backingSp: Sprite;
  outerSp: Sprite;
  starSp: Sprite;
  grandSp: Sprite;
  tideTimer: number;
  orbTimer: number;
}

const PARTICLE_CAP = 220;
const BOLT_CAP = 36;
const TEAR_CAP = 24;
const FIELD_CAP = 24;
const WAVE_CAP = 28;

/**
 * Rewritten Element Matrix Lv.1~5 VFX Engine:
 * - High-contrast 3-layer compositing (dark backing -> saturated additive -> crisp white / inverted black core)
 * - OffscreenCanvas sprite cache for rotating notched rings & tri/hex/octagram sigils
 * - 5 element-specific particle physics & color-over-lifetime curves
 * - 3-stage attack choreography (0.10~0.14s suction -> 0.15s burst + stretched sparks -> 1.0~3.5s persistent fields)
 */
export class MatrixEffectSystem {
  public readonly cache = new MatrixSigilCache();

  private readonly particles: MatrixParticle[];
  private readonly bolts: ForkedBolt[];
  private readonly tears: SpaceTear[];
  private readonly fields: PersistentField[];
  private readonly waves: ShockWave[];
  private readonly towerRigs = new Map<string, MatrixTowerSpriteRig>();

  private particleCursor = 0;
  private activeParticles = 0;
  private activeFields = 0;
  private activeBolts = 0;
  private activeWaves = 0;
  private rng = 987654321;

  // Reused scratch Color (zero per-frame allocations)
  private readonly scratch = new Color(255, 255, 255, 255);

  constructor() {
    this.particles = Array.from({ length: PARTICLE_CAP }, () => ({
      active: false,
      decor: true,
      element: 'fire' as ElementType,
      kind: 'fire_vortex' as MatrixParticleKind,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      tx: 0,
      ty: 0,
      gravity: 0,
      drag: 0.94,
      size: 4,
      endSize: 1,
      age: 0,
      maxAge: 0.5,
      phase: 0,
      popped: false,
    }));

    this.bolts = Array.from({ length: BOLT_CAP }, () => ({
      active: false,
      element: 'electric' as ElementType,
      ptsX: new Float32Array(12),
      ptsY: new Float32Array(12),
      segCount: 0,
      hasBranch: false,
      brX0: 0,
      brY0: 0,
      brX1: 0,
      brY1: 0,
      brX2: 0,
      brY2: 0,
      width: 3,
      age: 0,
      duration: 0.2,
      afterimageWindow: 0.08,
    }));

    this.tears = Array.from({ length: TEAR_CAP }, () => ({
      active: false,
      element: 'dark' as ElementType,
      x: 0,
      y: 0,
      angle: 0,
      length: 30,
      age: 0,
      duration: 0.25,
    }));

    this.fields = Array.from({ length: FIELD_CAP }, () => ({
      active: false,
      element: 'fire' as ElementType,
      level: 1,
      x: 0,
      y: 0,
      mapX: 0,
      mapY: 0,
      radiusPx: 40,
      radiusMap: 60,
      age: 0,
      duration: 1.5,
      emitAcc: 0,
      contactAcc: 0,
    }));

    this.waves = Array.from({ length: WAVE_CAP }, () => ({
      active: false,
      element: 'fire' as ElementType,
      x: 0,
      y: 0,
      r0: 10,
      r1: 60,
      age: 0,
      duration: 0.45,
      delay: 0,
      lineWidth: 3,
      invertCore: false,
    }));
  }

  private rand(): number {
    let x = this.rng;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rng = x >>> 0;
    return this.rng / 4294967296;
  }

  private col(r: number, g: number, b: number, a: number): Color {
    this.scratch.r = r;
    this.scratch.g = g;
    this.scratch.b = b;
    this.scratch.a = Math.max(0, Math.min(255, Math.round(a)));
    return this.scratch;
  }

  public reset(): void {
    for (const p of this.particles) p.active = false;
    for (const b of this.bolts) b.active = false;
    for (const t of this.tears) t.active = false;
    for (const f of this.fields) f.active = false;
    for (const w of this.waves) w.active = false;
    for (const rig of this.towerRigs.values()) {
      rig.tiltRoot.destroy();
    }
    this.towerRigs.clear();
    this.activeParticles = 0;
    this.activeFields = 0;
    this.activeBolts = 0;
    this.activeWaves = 0;
  }

  public getStats(): {
    particles: number;
    fields: number;
    bolts: number;
    waves: number;
    cachedTextures: number;
  } {
    return {
      particles: this.activeParticles,
      fields: this.activeFields,
      bolts: this.activeBolts,
      waves: this.activeWaves,
      cachedTextures: this.cache.getCacheCount(),
    };
  }

  /** Computes Color-over-Lifetime by linearly interpolating through the element's 4 stops. */
  public sampleLifeColor(element: ElementType, u: number, alpha: number): Color {
    const stops = MATRIX_PALETTES[element].lifeStops;
    const clamped = Math.max(0, Math.min(1, u)) * 3;
    const idx = Math.min(2, Math.floor(clamped));
    const f = clamped - idx;
    const s0 = stops[idx];
    const s1 = stops[idx + 1];
    return this.col(
      Math.round(s0[0] + (s1[0] - s0[0]) * f),
      Math.round(s0[1] + (s1[1] - s0[1]) * f),
      Math.round(s0[2] + (s1[2] - s0[2]) * f),
      alpha,
    );
  }

  private spawnParticle(
    element: ElementType,
    kind: MatrixParticleKind,
    decor: boolean,
    x: number,
    y: number,
    vx: number,
    vy: number,
    opts: {
      tx?: number;
      ty?: number;
      gravity?: number;
      drag?: number;
      size?: number;
      endSize?: number;
      maxAge?: number;
    },
    tier: QualityTier,
  ): boolean {
    const cap = MATRIX_PARTICLE_BUDGET[tier];
    let slot: MatrixParticle | null = null;
    if (this.activeParticles < cap) {
      for (let k = 0; k < PARTICLE_CAP; k++) {
        const idx = (this.particleCursor + k) % PARTICLE_CAP;
        if (!this.particles[idx].active) {
          this.particleCursor = (idx + 1) % PARTICLE_CAP;
          slot = this.particles[idx];
          this.activeParticles++;
          break;
        }
      }
    } else if (!decor) {
      let victim: MatrixParticle | null = null;
      for (let i = 0; i < PARTICLE_CAP; i++) {
        const p = this.particles[i];
        if (p.active && p.decor && (!victim || p.age > victim.age)) {
          victim = p;
        }
      }
      slot = victim;
    }
    if (!slot) return false;

    slot.active = true;
    slot.decor = decor;
    slot.element = element;
    slot.kind = kind;
    slot.x = x;
    slot.y = y;
    slot.vx = vx;
    slot.vy = vy;
    slot.tx = opts.tx ?? x;
    slot.ty = opts.ty ?? y;
    slot.gravity = opts.gravity ?? 0;
    slot.drag = opts.drag ?? 0.93;
    slot.size = opts.size ?? 4.0;
    slot.endSize = opts.endSize ?? 0.8;
    slot.age = 0;
    slot.maxAge = opts.maxAge ?? 0.5;
    slot.phase = this.rand() * Math.PI * 2;
    slot.popped = false;
    return true;
  }

  public spawnWave(
    element: ElementType,
    x: number,
    y: number,
    r0: number,
    r1: number,
    duration: number,
    lineWidth: number,
    delay = 0,
  ): void {
    let slot: ShockWave | null = null;
    let oldest = this.waves[0];
    for (const w of this.waves) {
      if (!w.active) {
        slot = w;
        this.activeWaves++;
        break;
      }
      if (w.age > oldest.age) oldest = w;
    }
    slot = slot ?? oldest;
    slot.active = true;
    slot.element = element;
    slot.x = x;
    slot.y = y;
    slot.r0 = r0;
    slot.r1 = r1;
    slot.age = 0;
    slot.duration = Math.max(0.12, duration);
    slot.delay = delay;
    slot.lineWidth = lineWidth;
    slot.invertCore = MATRIX_PALETTES[element].invertCore;
  }

  /** Recursive midpoint displacement generating a forked lightning bolt with 0.08s afterimage. */
  public spawnForkedLightning(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    element: ElementType,
    width: number,
    duration = 0.22,
  ): void {
    let slot: ForkedBolt | null = null;
    let oldest = this.bolts[0];
    for (const b of this.bolts) {
      if (!b.active) {
        slot = b;
        this.activeBolts++;
        break;
      }
      if (b.age > oldest.age) oldest = b;
    }
    slot = slot ?? oldest;
    slot.active = true;
    slot.element = element;
    slot.width = width;
    slot.age = 0;
    slot.duration = duration;
    slot.afterimageWindow = 0.08;

    const segs = 8;
    slot.segCount = segs;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;
    const amp = Math.min(20, len * 0.16);

    slot.ptsX[0] = x0;
    slot.ptsY[0] = y0;
    slot.ptsX[segs] = x1;
    slot.ptsY[segs] = y1;
    // Two-pass midpoint displacement into preallocated Float32Array
    const midIdx = segs >> 1;
    const offMid = (this.rand() - 0.5) * 2 * amp;
    slot.ptsX[midIdx] = (x0 + x1) * 0.5 + nx * offMid;
    slot.ptsY[midIdx] = (y0 + y1) * 0.5 + ny * offMid;
    for (const qIdx of [2, 6]) {
      const i0 = qIdx - 2;
      const i1 = qIdx + 2;
      const offQ = (this.rand() - 0.5) * amp;
      slot.ptsX[qIdx] = (slot.ptsX[i0] + slot.ptsX[i1]) * 0.5 + nx * offQ;
      slot.ptsY[qIdx] = (slot.ptsY[i0] + slot.ptsY[i1]) * 0.5 + ny * offQ;
    }
    for (const oIdx of [1, 3, 5, 7]) {
      const offO = (this.rand() - 0.5) * amp * 0.52;
      slot.ptsX[oIdx] = (slot.ptsX[oIdx - 1] + slot.ptsX[oIdx + 1]) * 0.5 + nx * offO;
      slot.ptsY[oIdx] = (slot.ptsY[oIdx - 1] + slot.ptsY[oIdx + 1]) * 0.5 + ny * offO;
    }

    // Sub-branch off middle node
    slot.hasBranch = len > 28;
    if (slot.hasBranch) {
      const bSign = this.rand() < 0.5 ? 1 : -1;
      slot.brX0 = slot.ptsX[midIdx];
      slot.brY0 = slot.ptsY[midIdx];
      slot.brX1 = slot.brX0 + dx * 0.18 + nx * bSign * (10 + this.rand() * 10);
      slot.brY1 = slot.brY0 + dy * 0.18 + ny * bSign * (10 + this.rand() * 10);
      slot.brX2 = slot.brX1 + dx * 0.16 + nx * bSign * 8 + (this.rand() - 0.5) * 8;
      slot.brY2 = slot.brY1 + dy * 0.16 + ny * bSign * 8 + (this.rand() - 0.5) * 8;
    }
  }

  private spawnTear(element: ElementType, x: number, y: number, angle: number, length: number, duration = 0.24): void {
    let slot: SpaceTear | null = null;
    let oldest = this.tears[0];
    for (const t of this.tears) {
      if (!t.active) {
        slot = t;
        break;
      }
      if (t.age > oldest.age) oldest = t;
    }
    slot = slot ?? oldest;
    slot.active = true;
    slot.element = element;
    slot.x = x;
    slot.y = y;
    slot.angle = angle;
    slot.length = length;
    slot.age = 0;
    slot.duration = duration;
  }

  /**
   * 3-Stage Matrix Attack Impact + Persistent Road Element Field (1.0s Lv.1 -> 3.5s Lv.5).
   * Zero gameplay impact — strictly high-contrast visual impact & ambient road feedback.
   */
  public emitMatrixImpact(
    screenX: number,
    screenY: number,
    mapX: number,
    mapY: number,
    element: ElementType,
    level: number,
    radiusPx: number,
    radiusMap: number,
    tier: QualityTier,
  ): void {
    const lv = Math.max(1, Math.min(5, level));
    const r = Math.max(26, radiusPx);

    // Stage 2: Dual staggered 2.5D shockwaves (wider & sharper at Lv.3~5)
    this.spawnWave(element, screenX, screenY, 10, r * (0.9 + lv * 0.08), 0.36, 3.2 + lv * 0.35, 0);
    if (lv >= 2) {
      this.spawnWave(element, screenX, screenY, 14, r * (1.14 + lv * 0.1), 0.44, 2.2 + lv * 0.25, 0.06);
    }

    // Velocity-stretched sharp impact sparks radiating along hit vectors
    const sparkCount = tier === 'low' ? 5 : 8 + lv * 2;
    for (let i = 0; i < sparkCount; i++) {
      const a = (i / sparkCount) * Math.PI * 2 + (this.rand() - 0.5) * 0.35;
      const spd = 95 + this.rand() * (90 + lv * 24);
      this.spawnParticle(
        element,
        'stretch_spark',
        false,
        screenX,
        screenY + 6,
        Math.cos(a) * spd,
        Math.sin(a) * spd * 0.72 + 28,
        {
          gravity: element === 'fire' ? 42 : element === 'electric' ? 0 : -110,
          drag: 0.9,
          size: 3.4 + lv * 0.3,
          endSize: 0.7,
          maxAge: 0.24 + this.rand() * 0.1,
        },
        tier,
      );
    }

    // Element-distinct physical burst
    this.emitElementBurstPhysics(screenX, screenY, element, lv, r, tier);

    // Stage 3: Persistent road element field (1.0s Lv.1 -> 3.5s Lv.5)
    const fieldDur = 1.0 + (lv - 1) * 0.625;
    let slot: PersistentField | null = null;
    let oldest = this.fields[0];
    for (const f of this.fields) {
      if (f.active && f.element === element && Math.hypot(f.x - screenX, f.y - screenY) < 28) {
        slot = f; // Refresh overlapping same-element field cleanly without inflating overdraw
        break;
      }
      if (!f.active && !slot) {
        slot = f;
        this.activeFields++;
        break;
      }
      if (f.age > oldest.age) oldest = f;
    }
    slot = slot ?? oldest;
    slot.active = true;
    slot.element = element;
    slot.level = lv;
    slot.x = screenX;
    slot.y = screenY;
    slot.mapX = mapX;
    slot.mapY = mapY;
    slot.radiusPx = Math.max(24, r * (0.78 + lv * 0.06));
    slot.radiusMap = Math.max(38, radiusMap * (0.78 + lv * 0.06));
    slot.age = 0;
    slot.duration = fieldDur;
    slot.emitAcc = 0;
    slot.contactAcc = 0;
  }

  private emitElementBurstPhysics(
    x: number,
    y: number,
    element: ElementType,
    lv: number,
    radiusPx: number,
    tier: QualityTier,
  ): void {
    const mult = tier === 'low' ? 0.45 : tier === 'medium' ? 0.75 : 1;
    if (element === 'fire') {
      const n = Math.max(3, Math.round((6 + lv * 2) * mult));
      for (let i = 0; i < n; i++) {
        const a = this.rand() * Math.PI * 2;
        const dist = this.rand() * radiusPx * 0.45;
        this.spawnParticle(
          'fire',
          'fire_vortex',
          false,
          x + Math.cos(a) * dist,
          y + Math.sin(a) * dist * MATRIX_PERSP_Y,
          (this.rand() - 0.5) * 42,
          56 + this.rand() * 58,
          { gravity: 38, drag: 0.94, size: 4.8 + lv * 0.4, endSize: 1.0, maxAge: 0.52 + this.rand() * 0.2 },
          tier,
        );
      }
    } else if (element === 'ice') {
      // Radial sharp ice-spike bursts + faceted diamond crystal dust
      const spikes = Math.min(7, 3 + lv);
      for (let i = 0; i < spikes; i++) {
        this.spawnTear('ice', x, y + 4, (i / spikes) * Math.PI * 2 + this.rand() * 0.3, 18 + lv * 4, 0.24);
      }
      const n = Math.max(3, Math.round((6 + lv * 2) * mult));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const spd = 65 + this.rand() * 70;
        this.spawnParticle(
          'ice',
          'ice_crystal',
          false,
          x,
          y + 6,
          Math.cos(a) * spd,
          Math.sin(a) * spd * 0.65 + 24,
          { gravity: -135, drag: 0.93, size: 4.8 + lv * 0.35, endSize: 1.2, maxAge: 0.56 },
          tier,
        );
      }
    } else if (element === 'electric') {
      const bolts = Math.min(4, 1 + Math.ceil(lv * 0.6));
      for (let i = 0; i < bolts; i++) {
        const a = this.rand() * Math.PI * 2;
        const d = radiusPx * (0.65 + this.rand() * 0.4);
        this.spawnForkedLightning(x, y + 8, x + Math.cos(a) * d, y + Math.sin(a) * d * MATRIX_PERSP_Y, 'electric', 2.8 + lv * 0.35, 0.2);
      }
      const n = Math.max(3, Math.round((5 + lv * 2) * mult));
      for (let i = 0; i < n; i++) {
        const a = this.rand() * Math.PI * 2;
        const spd = 110 + this.rand() * 110;
        this.spawnParticle(
          'electric',
          'electric_spark',
          false,
          x,
          y + 6,
          Math.cos(a) * spd,
          Math.sin(a) * spd * 0.72,
          { gravity: 0, drag: 0.86, size: 3.4, endSize: 0.6, maxAge: 0.22 },
          tier,
        );
      }
    } else if (element === 'poison') {
      const n = Math.max(3, Math.round((5 + lv * 2) * mult));
      for (let i = 0; i < n; i++) {
        const a = this.rand() * Math.PI * 2;
        const dist = this.rand() * radiusPx * 0.6;
        this.spawnParticle(
          'poison',
          i % 2 === 0 ? 'poison_bubble' : 'poison_mist',
          false,
          x + Math.cos(a) * dist,
          y + Math.sin(a) * dist * MATRIX_PERSP_Y,
          Math.cos(a) * 18,
          18 + this.rand() * 24,
          { gravity: 8, drag: 0.95, size: 3.6 + lv * 0.35, endSize: 7.4 + lv * 0.5, maxAge: 0.55 + this.rand() * 0.2 },
          tier,
        );
      }
    } else {
      // Dark: diagonal space-tear slashes + inward spiral singularity suction!
      const tears = Math.min(4, 1 + Math.ceil(lv * 0.6));
      for (let i = 0; i < tears; i++) {
        this.spawnTear('dark', x + (this.rand() - 0.5) * 12, y + 8, (this.rand() - 0.5) * 2.2, 26 + lv * 6, 0.26);
      }
      const n = Math.max(4, Math.round((7 + lv * 2) * mult));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + this.rand() * 0.4;
        const dist = radiusPx * (0.7 + this.rand() * 0.4);
        const px = x + Math.cos(a) * dist;
        const py = y + Math.sin(a) * dist * MATRIX_PERSP_Y;
        const tangentX = -Math.sin(a) * 58;
        const tangentY = Math.cos(a) * 58 * MATRIX_PERSP_Y;
        this.spawnParticle(
          'dark',
          'dark_inward',
          false,
          px,
          py,
          (x - px) * 2.2 + tangentX,
          (y - py) * 2.2 + tangentY,
          { tx: x, ty: y, gravity: 0, drag: 0.96, size: 4.5 + lv * 0.35, endSize: 0.6, maxAge: 0.42 },
          tier,
        );
      }
    }
  }

  /**
   * Attaches and animates the offscreen-cached 2.5D ritual Sprite rig on an ELEMENT_MATRIX tower
   * and drives dynamic curved pillar-to-core energy conduits, orbiting pixel runes, pre-charge
   * inward suction, Lv.4 3-tier rings, and Lv.5 periodic tide wave + weather eye / singularity.
   */
  public syncMatrixTower(
    slotId: string,
    buildingRoot: Node,
    worldFloorGfx: Graphics,
    overlayGfx: Graphics,
    towerScreenPos: Point2D,
    element: ElementType,
    level: number,
    preCharge: number,
    attackAge: number,
    clock: number,
    dt: number,
    hasLayeredArt: boolean,
    tier: QualityTier,
  ): void {
    const lv = Math.max(1, Math.min(5, level));
    const pal = MATRIX_PALETTES[element];
    const rig = this.ensureTowerRig(slotId, buildingRoot);
    const speedBoost = 1 + preCharge * 2.8;
    const baseRotSpeed = (0.35 + lv * 0.16) * speedBoost;
    const starKind = lv >= 4 ? 'star_oct' : lv >= 3 ? 'star_hex' : 'star_tri';

    // Update OffscreenCanvas cached 2.5D Sprites (GPU rotates textures; zero path redraw)
    const fBack = this.cache.getFrame('backing');
    const fOuter = this.cache.getFrame(`outer:${element}`);
    const fStar = this.cache.getFrame(`${starKind}:${element}`);
    const fGrand = lv >= 5 ? this.cache.getFrame(`grand:${element}`) : null;

    const rigScale = 0.64 + lv * 0.06;
    rig.tiltRoot.active = true;
    rig.tiltRoot.setPosition(0, -10, 0);
    rig.tiltRoot.setScale(rigScale, rigScale * MATRIX_PERSP_Y, 1);

    const pulse = 0.5 + 0.5 * Math.sin(clock * 4.4);
    if (fBack) {
      rig.backingSp.node.active = true;
      if (rig.backingSp.spriteFrame !== fBack) rig.backingSp.spriteFrame = fBack;
      rig.backingSp.color = this.col(255, 255, 255, Math.round(145 + lv * 16 + preCharge * 45));
    } else {
      rig.backingSp.node.active = false;
    }

    if (fOuter) {
      rig.outerSp.node.active = true;
      if (rig.outerSp.spriteFrame !== fOuter) rig.outerSp.spriteFrame = fOuter;
      rig.outerSp.color = this.col(255, 255, 255, Math.round(185 + lv * 12 + pulse * 24 + preCharge * 45));
      rig.outerSp.node.angle = (clock * baseRotSpeed * 57.3) % 360;
    } else {
      rig.outerSp.node.active = false;
    }

    if (fStar && lv >= 2) {
      rig.starSp.node.active = true;
      if (rig.starSp.spriteFrame !== fStar) rig.starSp.spriteFrame = fStar;
      rig.starSp.color = this.col(255, 255, 255, Math.round(185 + lv * 12 + pulse * 24 + preCharge * 45));
      rig.starSp.node.angle = (-clock * baseRotSpeed * 1.38 * 57.3) % 360;
    } else {
      rig.starSp.node.active = false;
    }

    if (fGrand && lv >= 5) {
      rig.grandSp.node.active = true;
      if (rig.grandSp.spriteFrame !== fGrand) rig.grandSp.spriteFrame = fGrand;
      rig.grandSp.color = this.col(255, 255, 255, Math.round(205 + pulse * 40 + preCharge * 35));
      rig.grandSp.node.angle = (clock * baseRotSpeed * 1.75 * 57.3) % 360;
    } else {
      rig.grandSp.node.active = false;
    }

    // Headless Node fallback when no OffscreenCanvas exists: draw crisp 2.5D ellipses onto worldFloorGfx
    if (!fOuter) {
      const rx = 28 + lv * 4;
      const ry = rx * MATRIX_PERSP_Y;
      worldFloorGfx.strokeColor = this.col(pal.midRgb[0], pal.midRgb[1], pal.midRgb[2], 175 + lv * 15);
      worldFloorGfx.lineWidth = 1.6;
      worldFloorGfx.ellipse(towerScreenPos.x, towerScreenPos.y - 1, rx, ry);
      worldFloorGfx.stroke();
    }

    // Tower-local dynamic overlay (curved pillar conduits + gliding orbs + pre-charge suction + Lv3~5 tiers)
    const cy = hasLayeredArt
      ? (lv >= 2 ? 10.5 : -3.5) + Math.sin(clock * 2.7) * (lv >= 2 ? 2.6 : 0.9)
      : 4 + Math.sin(clock * 2.5) * 1.4;
    const safeDt = dt > 0 ? dt : 0;

    // Pre-charge (0.10~0.14s): suck charge motes from pillars rapidly into core
    if (preCharge > 0.08 && safeDt > 0) {
      rig.orbTimer += safeDt * (1 + preCharge * 4);
      if (rig.orbTimer >= 0.08) {
        rig.orbTimer = 0;
        const pa = this.rand() * Math.PI * 2;
        const px = towerScreenPos.x + Math.cos(pa) * 20;
        const py = towerScreenPos.y + 18 + Math.sin(pa) * 9;
        this.spawnParticle(
          element,
          'charge_suck',
          true,
          px,
          py,
          (towerScreenPos.x - px) * 5.2,
          (towerScreenPos.y + 24 + cy - py) * 5.2,
          { tx: towerScreenPos.x, ty: towerScreenPos.y + 24 + cy, drag: 0.96, size: 3.4, endSize: 0.8, maxAge: 0.14 },
          tier,
        );
      }
    }

    // Lv.5 periodic expanding ground tide wave (~2.1s)
    if (lv >= 5 && safeDt > 0) {
      rig.tideTimer += safeDt;
      if (rig.tideTimer >= 2.1) {
        rig.tideTimer = 0;
        this.spawnWave(element, towerScreenPos.x, towerScreenPos.y - 2, 16, 62, 0.72, 2.4, 0);
      }
    }

    this.drawTowerOverlayDynamics(overlayGfx, element, pal, lv, cy, preCharge, attackAge, clock);
  }

  private ensureTowerRig(slotId: string, buildingRoot: Node): MatrixTowerSpriteRig {
    let rig = this.towerRigs.get(slotId);
    if (rig && rig.tiltRoot.parent === buildingRoot) return rig;
    if (rig) {
      rig.tiltRoot.destroy();
    }

    const makeSp = (name: string) => {
      const n = new Node(name);
      const tf = n.addComponent(UITransform);
      tf.setContentSize(192, 192);
      const sp = n.addComponent(Sprite);
      sp.sizeMode = Sprite.SizeMode.CUSTOM;
      sp.trim = false;
      return sp;
    };

    const tiltRoot = new Node('MatrixSigilRig');
    tiltRoot.addComponent(UITransform).setContentSize(192, 192);
    buildingRoot.insertChild(tiltRoot, 0);

    const backingSp = makeSp('SigilBacking');
    const outerSp = makeSp('SigilOuter');
    const starSp = makeSp('SigilStar');
    const grandSp = makeSp('SigilGrand');
    tiltRoot.addChild(backingSp.node);
    tiltRoot.addChild(outerSp.node);
    tiltRoot.addChild(starSp.node);
    tiltRoot.addChild(grandSp.node);

    rig = { tiltRoot, backingSp, outerSp, starSp, grandSp, tideTimer: 1.4, orbTimer: 0 };
    this.towerRigs.set(slotId, rig);
    return rig;
  }

  private drawTowerOverlayDynamics(
    g: Graphics,
    element: ElementType,
    pal: MatrixPalette,
    lv: number,
    cy: number,
    preCharge: number,
    attackAge: number,
    t: number,
  ): void {
    const pulse = 0.5 + 0.5 * Math.sin(t * 4.5);
    const recoilFlash = attackAge < 0.16 ? 1 - attackAge / 0.16 : 0;

    // 1. 3-Layer Central Core (Dark contrast -> Saturated theme -> Crisp White OR Pitch-Black/Magenta for dark)
    const coreR = 7.5 + lv * 0.9 + preCharge * 3.0 + recoilFlash * 4.0;
    g.fillColor = this.col(pal.darkRgb[0], pal.darkRgb[1], pal.darkRgb[2], 145 + preCharge * 70);
    g.circle(0, cy, coreR * 1.45);
    g.fill();
    g.fillColor = this.col(pal.midRgb[0], pal.midRgb[1], pal.midRgb[2], 190 + pulse * 40 + recoilFlash * 45);
    g.circle(0, cy, coreR * 0.96);
    g.fill();

    if (pal.invertCore) {
      // Matrix-Dark reverse singularity: blazing magenta event horizon around pitch-black core!
      g.strokeColor = this.col(pal.brightRgb[0], pal.brightRgb[1], pal.brightRgb[2], 245);
      g.lineWidth = 2.0 + preCharge * 1.2;
      g.circle(0, cy, coreR * 0.66);
      g.stroke();
      g.fillColor = this.col(pal.coreRgb[0], pal.coreRgb[1], pal.coreRgb[2], 255);
      g.circle(0, cy, coreR * 0.54);
      g.fill();
    } else {
      g.fillColor = this.col(pal.coreRgb[0], pal.coreRgb[1], pal.coreRgb[2], 248);
      g.circle(0, cy, coreR * 0.48);
      g.fill();
    }

    // 2. Dynamic curved pillar-to-core energy conduits + sliding glowing energy orbs (electric uses jagged arcs)
    const pillars: readonly [number, number][] = [
      [-21, -7],
      [21, -7],
      [-15, 10],
      [15, 10],
    ];
    const activeConduits = lv >= 3 ? 4 : lv >= 2 ? 2 : preCharge > 0.1 ? 2 : 0;
    const step12 = Math.floor(t * 12);
    for (let i = 0; i < activeConduits; i++) {
      const [px, py] = pillars[i];
      const ctrlX = px * 0.72 + Math.sin(t * 3.2 + i * 1.8) * 6.0;
      const ctrlY = (py + cy) * 0.5 + 10 + Math.cos(t * 2.8 + i) * 4.0;

      if (element === 'electric') {
        const jx = (px + 0) * 0.5 + Math.sin(step12 * 4.3 + i * 2.9) * 6.5;
        const jy = (py + cy) * 0.5 + Math.cos(step12 * 3.7 + i) * 5.5;
        g.strokeColor = this.col(pal.darkRgb[0], pal.darkRgb[1], pal.darkRgb[2], 170 + preCharge * 70);
        g.lineWidth = 3.2;
        g.moveTo(px, py);
        g.lineTo(jx, jy);
        g.lineTo(0, cy);
        g.stroke();
        g.strokeColor = this.col(pal.coreRgb[0], pal.coreRgb[1], pal.coreRgb[2], 235);
        g.lineWidth = 1.2 + preCharge * 0.9;
        g.moveTo(px, py);
        g.lineTo(jx, jy);
        g.lineTo(0, cy);
        g.stroke();
      } else {
        // Curved quadratic Bezier conduit + sliding energy orb (Lv.2+ flowing arcs; Lv.3+ timed pillar orbs)
        g.strokeColor = this.col(pal.darkRgb[0], pal.darkRgb[1], pal.darkRgb[2], 145 + preCharge * 75);
        g.lineWidth = 3.0;
        g.moveTo(px, py);
        g.quadraticCurveTo(ctrlX, ctrlY, 0, cy);
        g.stroke();
        g.strokeColor = this.col(pal.brightRgb[0], pal.brightRgb[1], pal.brightRgb[2], 175 + preCharge * 70);
        g.lineWidth = 1.3 + preCharge * 0.8;
        g.moveTo(px, py);
        g.quadraticCurveTo(ctrlX, ctrlY, 0, cy);
        g.stroke();
      }

      if (lv >= 2) {
        const u = (t * (0.95 + lv * 0.18 + preCharge * 2.5) + i * 0.25) % 1;
        const inv = 1 - u;
        const ox = inv * inv * px + 2 * inv * u * ctrlX;
        const oy = inv * inv * py + 2 * inv * u * ctrlY + u * u * cy;
        const orbR = (lv >= 3 ? 2.8 : 2.1) + preCharge * 1.1;
        g.fillColor = this.col(pal.midRgb[0], pal.midRgb[1], pal.midRgb[2], 235);
        g.circle(ox, oy, orbR * 1.35);
        g.fill();
        g.fillColor = this.col(pal.invertCore ? pal.brightRgb[0] : 255, pal.invertCore ? pal.brightRgb[1] : 255, pal.invertCore ? pal.brightRgb[2] : 255, 255);
        g.circle(ox, oy, orbR * 0.65);
        g.fill();
      }
    }

    // 3. Lv.3+ Orbiting Pixel Runes around core
    if (lv >= 3) {
      const runeCount = lv >= 5 ? 6 : 4;
      const orbR = 17 + lv * 1.1;
      for (let i = 0; i < runeCount; i++) {
        const a = t * (1.8 + lv * 0.2 + preCharge * 3.0) + (i * Math.PI * 2) / runeCount;
        const rx = Math.cos(a) * orbR;
        const ry = cy + Math.sin(a) * orbR * 0.42;
        g.fillColor = this.col(pal.darkRgb[0], pal.darkRgb[1], pal.darkRgb[2], 220);
        g.fillRect(rx - 2.6, ry - 2.6, 5.2, 5.2);
        g.fillColor = this.col(pal.brightRgb[0], pal.brightRgb[1], pal.brightRgb[2], 245);
        g.fillRect(rx - 1.5, ry - 1.5, 3.0, 3.0);
      }
    }

    // 4. Lv.4+ 3-tier volumetric forcefield rings (base / mid / top) + permanent orbiting band
    if (lv >= 4) {
      const tiers: readonly [number, number, number][] = [
        [-10, 24, 1.0],
        [4, 19, -1.3],
        [cy + 14, 15, 1.6],
      ];
      for (const [ty, trx, dir] of tiers) {
        const try_ = trx * 0.42;
        g.strokeColor = this.col(pal.midRgb[0], pal.midRgb[1], pal.midRgb[2], 135 + pulse * 45);
        g.lineWidth = 1.4;
        g.ellipse(0, ty, trx, try_);
        g.stroke();
        const dotA = t * 2.4 * dir;
        g.fillColor = this.col(pal.brightRgb[0], pal.brightRgb[1], pal.brightRgb[2], 240);
        g.fillRect(Math.cos(dotA) * trx - 1.5, ty + Math.sin(dotA) * try_ - 1.5, 3, 3);
      }
    }

    // 5. Lv.5 Continuous Tower-Top Micro-Weather Eye / Singularity + attack wave flare
    if (lv >= 5) {
      const eyeY = cy + 22;
      g.fillColor = this.col(pal.backingRgb[0], pal.backingRgb[1], pal.backingRgb[2], 165);
      g.ellipse(0, eyeY, 16, 7.5);
      g.fill();
      g.strokeColor = this.col(pal.brightRgb[0], pal.brightRgb[1], pal.brightRgb[2], 235);
      g.lineWidth = 1.8;
      g.ellipse(0, eyeY, 15, 6.8);
      g.stroke();

      if (element === 'dark') {
        // Spinning magenta accretion blades + black singularity eye
        for (let k = 0; k < 4; k++) {
          const a = -t * 3.4 + (k * Math.PI) / 2;
          g.strokeColor = this.col(pal.brightRgb[0], pal.brightRgb[1], pal.brightRgb[2], 225);
          g.lineWidth = 1.6;
          g.moveTo(Math.cos(a) * 6, eyeY + Math.sin(a) * 3);
          g.lineTo(Math.cos(a + 0.5) * 15, eyeY + Math.sin(a + 0.5) * 6.5);
          g.stroke();
        }
        g.fillColor = this.col(6, 2, 12, 255);
        g.circle(0, eyeY, 5.2);
        g.fill();
      } else if (element === 'electric') {
        if (step12 % 2 === 0) {
          g.strokeColor = this.col(255, 255, 255, 240);
          g.lineWidth = 1.5;
          const sx = ((step12 * 7) % 13) - 6;
          g.moveTo(sx, eyeY - 2);
          g.lineTo(sx - 3, eyeY - 9);
          g.lineTo(sx + 2, eyeY - 16);
          g.stroke();
        }
      } else {
        for (let k = 0; k < 4; k++) {
          const u = (t * 0.9 + k * 0.25) % 1;
          const ang = t * 3.2 + k * (Math.PI / 2);
          g.fillColor = this.sampleLifeColor(element, u, Math.sin(u * Math.PI) * 235);
          g.fillRect(Math.cos(ang) * 12 * (1 - u * 0.4) - 1.5, eyeY - 4 + u * 16 - 1.5, 3, 3);
        }
      }
    }
  }

  /** Ground pass: persistent road fields (1.0s~3.5s) + tide/shockwaves + passing-enemy hit sparks. */
  public updateAndDrawGround(
    g: Graphics,
    dt: number,
    enemies: readonly EnemyInstance[],
    mapToScreen: (mx: number, my: number) => Point2D,
    tier: QualityTier,
  ): void {
    const safeDt = dt > 0 ? dt : 0;

    // 1. Persistent Element Fields (1.0s -> 3.5s)
    let fAlive = 0;
    for (let i = 0; i < FIELD_CAP; i++) {
      const f = this.fields[i];
      if (!f.active) continue;
      if (safeDt > 0) f.age += safeDt;
      if (f.age >= f.duration) {
        f.active = false;
        continue;
      }
      fAlive++;
      const remain = 1 - f.age / f.duration;
      const alpha = Math.min(1, remain * 1.8) * Math.min(1, f.age / 0.12 + 0.2);
      const pal = MATRIX_PALETTES[f.element];
      const pulse = 0.5 + 0.5 * Math.sin(f.age * 7.5 + i);
      const rx = f.radiusPx;
      const ry = rx * MATRIX_PERSP_Y;

      // Layer 1: Dark high-contrast translucent bed (keeps road detail visible while making highlights POP!)
      g.fillColor = this.col(pal.backingRgb[0], pal.backingRgb[1], pal.backingRgb[2], 125 * alpha);
      g.ellipse(f.x, f.y, rx, ry);
      g.fill();

      // Layer 2: Subtle tinted inner core glaze + segmented dark-rimmed bright ring
      g.fillColor = this.col(pal.darkRgb[0], pal.darkRgb[1], pal.darkRgb[2], (52 + pulse * 24) * alpha);
      g.ellipse(f.x, f.y, rx * 0.72, ry * 0.72);
      g.fill();

      g.strokeColor = this.col(pal.darkRgb[0], pal.darkRgb[1], pal.darkRgb[2], 210 * alpha);
      g.lineWidth = 4.2;
      g.ellipse(f.x, f.y, rx, ry);
      g.stroke();
      g.strokeColor = this.col(pal.brightRgb[0], pal.brightRgb[1], pal.brightRgb[2], 225 * alpha);
      g.lineWidth = 1.8;
      g.ellipse(f.x, f.y, rx * 0.96, ry * 0.96);
      g.stroke();

      // Layer 3: Element-distinct high-contrast fissures / hex-web / voltage grid / acid pool / black hole
      if (f.element === 'fire') {
        g.strokeColor = this.col(255, 118, 30, 215 * alpha);
        g.lineWidth = 3.2;
        for (let k = 0; k < 5; k++) {
          const a = k * 1.25 + 0.3;
          g.moveTo(f.x + Math.cos(a) * rx * 0.14, f.y + Math.sin(a) * ry * 0.14);
          g.lineTo(f.x + Math.cos(a + 0.25) * rx * 0.52, f.y + Math.sin(a + 0.25) * ry * 0.52);
          g.lineTo(f.x + Math.cos(a - 0.15) * rx * 0.86, f.y + Math.sin(a - 0.15) * ry * 0.86);
        }
        g.stroke();
        g.strokeColor = this.col(255, 246, 178, (205 + pulse * 45) * alpha);
        g.lineWidth = 1.4;
        for (let k = 0; k < 5; k++) {
          const a = k * 1.25 + 0.3;
          g.moveTo(f.x + Math.cos(a) * rx * 0.14, f.y + Math.sin(a) * ry * 0.14);
          g.lineTo(f.x + Math.cos(a + 0.25) * rx * 0.52, f.y + Math.sin(a + 0.25) * ry * 0.52);
          g.lineTo(f.x + Math.cos(a - 0.15) * rx * 0.86, f.y + Math.sin(a - 0.15) * ry * 0.86);
        }
        g.stroke();
      } else if (f.element === 'ice') {
        g.strokeColor = this.col(188, 246, 255, 230 * alpha);
        g.lineWidth = 1.8;
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI) / 3 + 0.15;
          const aNext = ((k + 1) * Math.PI) / 3 + 0.15;
          g.moveTo(f.x, f.y);
          g.lineTo(f.x + Math.cos(a) * rx * 0.88, f.y + Math.sin(a) * ry * 0.88);
          g.moveTo(f.x + Math.cos(a) * rx * 0.52, f.y + Math.sin(a) * ry * 0.52);
          g.lineTo(f.x + Math.cos(aNext) * rx * 0.52, f.y + Math.sin(aNext) * ry * 0.52);
        }
        g.stroke();
      } else if (f.element === 'electric') {
        const tick = Math.floor(f.age * 12);
        g.strokeColor = this.col(128, 224, 255, (165 + pulse * 85) * alpha);
        g.lineWidth = 1.8;
        for (let k = 0; k < 4; k++) {
          const a = ((tick % 5) * 0.3 + (k * Math.PI) / 2);
          const mx = f.x + Math.cos(a + 0.2) * rx * 0.48;
          const my = f.y + Math.sin(a + 0.2) * ry * 0.48;
          g.moveTo(f.x + Math.cos(a) * rx * 0.15, f.y + Math.sin(a) * ry * 0.15);
          g.lineTo(mx, my);
          g.lineTo(f.x + Math.cos(a) * rx * 0.9, f.y + Math.sin(a) * ry * 0.9);
        }
        g.stroke();
      } else if (f.element === 'poison') {
        g.fillColor = this.col(46, 152, 48, 92 * alpha);
        g.ellipse(f.x - rx * 0.18, f.y - 2, rx * 0.55, ry * 0.55);
        g.ellipse(f.x + rx * 0.22, f.y + 3, rx * 0.45, ry * 0.45);
        g.fill();
        g.strokeColor = this.col(196, 255, 134, 220 * alpha);
        g.lineWidth = 1.5;
        const b1 = (f.age * 1.6) % 1;
        const b2 = (f.age * 1.6 + 0.5) % 1;
        g.circle(f.x - rx * 0.28, f.y + 2, 2.5 + b1 * 4.5);
        g.circle(f.x + rx * 0.26, f.y - 3, 2.0 + b2 * 4.2);
        g.stroke();
      } else {
        g.strokeColor = this.col(pal.brightRgb[0], pal.brightRgb[1], pal.brightRgb[2], 238 * alpha);
        g.lineWidth = 2.0;
        for (let k = 0; k < 4; k++) {
          const a = -f.age * 3.4 + (k * Math.PI) / 2;
          g.moveTo(f.x + Math.cos(a) * rx * 0.36, f.y + Math.sin(a) * ry * 0.36);
          g.lineTo(f.x + Math.cos(a + 0.72) * rx * 0.88, f.y + Math.sin(a + 0.72) * ry * 0.88);
        }
        g.stroke();
        g.fillColor = this.col(6, 2, 12, 252 * alpha);
        g.ellipse(f.x, f.y, rx * 0.36, ry * 0.36);
        g.fill();
        g.strokeColor = this.col(255, 92, 228, 245 * alpha);
        g.lineWidth = 1.8;
        g.ellipse(f.x, f.y, rx * 0.36, ry * 0.36);
        g.stroke();
      }

      // Secondary physics emission inside field + passing enemy hit sparks
      if (safeDt > 0) {
        f.emitAcc += safeDt;
        const emitInterval = tier === 'low' ? 0.28 : 0.14;
        if (f.emitAcc >= emitInterval) {
          f.emitAcc = 0;
          const a = this.rand() * Math.PI * 2;
          const d = Math.sqrt(this.rand()) * rx * 0.78;
          const px = f.x + Math.cos(a) * d;
          const py = f.y + Math.sin(a) * d * MATRIX_PERSP_Y;
          if (f.element === 'fire') {
            this.spawnParticle('fire', 'fire_vortex', true, px, py, (this.rand() - 0.5) * 20, 42 + this.rand() * 35, { gravity: 28, size: 3.6, endSize: 0.8, maxAge: 0.48 }, tier);
          } else if (f.element === 'ice') {
            this.spawnParticle('ice', 'ice_crystal', true, px, py + 12, (this.rand() - 0.5) * 14, -18 - this.rand() * 16, { gravity: -20, size: 3.4, endSize: 0.8, maxAge: 0.55 }, tier);
          } else if (f.element === 'electric') {
            this.spawnParticle('electric', 'electric_spark', true, px, py, (this.rand() - 0.5) * 85, (this.rand() - 0.5) * 65, { drag: 0.88, size: 3.0, endSize: 0.6, maxAge: 0.18 }, tier);
          } else if (f.element === 'poison') {
            this.spawnParticle('poison', 'poison_bubble', true, px, py, (this.rand() - 0.5) * 12, 18 + this.rand() * 20, { gravity: 6, size: 3.0, endSize: 6.2, maxAge: 0.58 }, tier);
          } else {
            this.spawnParticle('dark', 'dark_inward', true, px, py, (f.x - px) * 2.4, (f.y - py) * 2.4, { tx: f.x, ty: f.y, drag: 0.96, size: 3.6, endSize: 0.6, maxAge: 0.36 }, tier);
          }
        }

        f.contactAcc += safeDt;
        if (f.contactAcc >= 0.2 && enemies.length > 0) {
          f.contactAcc = 0;
          const rSq = f.radiusMap * f.radiusMap;
          let hits = 0;
          for (let ei = 0; ei < enemies.length && hits < 3; ei++) {
            const e = enemies[ei];
            if (e.dead) continue;
            const ddx = e.x - f.mapX;
            const ddy = e.y - f.mapY;
            if (ddx * ddx + ddy * ddy <= rSq) {
              const ep = mapToScreen(e.x, e.y);
              this.spawnParticle(
                f.element,
                f.element === 'ice' ? 'ice_crystal' : f.element === 'poison' ? 'poison_bubble' : f.element === 'dark' ? 'dark_inward' : 'stretch_spark',
                true,
                ep.x + (this.rand() - 0.5) * 10,
                ep.y + 8,
                (this.rand() - 0.5) * 45,
                32 + this.rand() * 35,
                { tx: f.x, ty: f.y, size: 3.2, endSize: 0.7, maxAge: 0.28 },
                tier,
              );
              hits++;
            }
          }
        }
      }
    }
    this.activeFields = fAlive;

    // 2. Staggered 2.5D Shockwaves & Lv.5 Tide Waves
    let wAlive = 0;
    for (let i = 0; i < WAVE_CAP; i++) {
      const w = this.waves[i];
      if (!w.active) continue;
      if (w.delay > 0) {
        if (safeDt > 0) w.delay = Math.max(0, w.delay - safeDt);
        wAlive++;
        continue;
      }
      if (safeDt > 0) w.age += safeDt;
      if (w.age >= w.duration) {
        w.active = false;
        continue;
      }
      wAlive++;
      const u = w.age / w.duration;
      const ease = 1 - (1 - u) * (1 - u);
      const rad = w.r0 + (w.r1 - w.r0) * ease;
      const ry = rad * MATRIX_PERSP_Y;
      const fade = 1 - u;
      const pal = MATRIX_PALETTES[w.element];

      g.strokeColor = this.col(pal.darkRgb[0], pal.darkRgb[1], pal.darkRgb[2], 195 * fade);
      g.lineWidth = w.lineWidth + 2.4;
      g.ellipse(w.x, w.y, rad, ry);
      g.stroke();

      g.strokeColor = this.col(pal.brightRgb[0], pal.brightRgb[1], pal.brightRgb[2], 240 * fade);
      g.lineWidth = w.lineWidth;
      g.ellipse(w.x, w.y, rad, ry);
      g.stroke();

      if (u < 0.45) {
        const innerC = w.invertCore ? pal.brightRgb : pal.coreRgb;
        g.strokeColor = this.col(innerC[0], innerC[1], innerC[2], 250 * (1 - u / 0.45));
        g.lineWidth = Math.max(1.2, w.lineWidth * 0.45);
        g.ellipse(w.x, w.y, rad * 0.94, ry * 0.94);
        g.stroke();
      }
    }
    this.activeWaves = wAlive;
  }

  /** Foreground pass: forked lightning (with 0.08s afterimage), space tears & 5-element physics particles. */
  public updateAndDrawForeground(g: Graphics, dt: number, tier: QualityTier = 'high'): void {
    const safeDt = dt > 0 ? dt : 0;

    // 1. Forked Jagged Lightning + 0.08s Afterimage Decay
    let bAlive = 0;
    for (let i = 0; i < BOLT_CAP; i++) {
      const b = this.bolts[i];
      if (!b.active) continue;
      if (safeDt > 0) b.age += safeDt;
      if (b.age >= b.duration + b.afterimageWindow) {
        b.active = false;
        continue;
      }
      bAlive++;
      const inAfterimage = b.age > b.duration;
      const fade = inAfterimage
        ? (1 - (b.age - b.duration) / b.afterimageWindow) * 0.45
        : Math.max(0.25, 1 - (b.age / b.duration) * 0.55);
      const pal = MATRIX_PALETTES[b.element];

      const strokePoly = (w: number, rgb: [number, number, number], a: number) => {
        g.strokeColor = this.col(rgb[0], rgb[1], rgb[2], a * fade);
        g.lineWidth = w;
        g.moveTo(b.ptsX[0], b.ptsY[0]);
        for (let k = 1; k <= b.segCount; k++) g.lineTo(b.ptsX[k], b.ptsY[k]);
        g.stroke();
        if (b.hasBranch) {
          g.moveTo(b.brX0, b.brY0);
          g.lineTo(b.brX1, b.brY1);
          g.lineTo(b.brX2, b.brY2);
          g.stroke();
        }
      };

      strokePoly(b.width + 4.8, pal.darkRgb, 165);
      strokePoly(b.width + 1.6, pal.midRgb, 235);
      if (!inAfterimage) {
        strokePoly(Math.max(1.4, b.width * 0.45), pal.coreRgb, 255);
      }
    }
    this.activeBolts = bAlive;

    // 2. Dark Space-Tear Slashes & Ice Spike Bursts
    for (let i = 0; i < TEAR_CAP; i++) {
      const t = this.tears[i];
      if (!t.active) continue;
      if (safeDt > 0) t.age += safeDt;
      if (t.age >= t.duration) {
        t.active = false;
        continue;
      }
      const u = t.age / t.duration;
      const fade = 1 - u;
      const pal = MATRIX_PALETTES[t.element];
      const len = t.length * (0.45 + 0.65 * Math.sin(Math.min(1, u * 1.8) * Math.PI * 0.5));
      const ux = Math.cos(t.angle);
      const uy = Math.sin(t.angle);
      const nx = -uy;
      const ny = ux;
      const w = (t.element === 'dark' ? 4.2 : 3.2) * fade;

      g.fillColor = this.col(pal.brightRgb[0], pal.brightRgb[1], pal.brightRgb[2], 245 * fade);
      g.moveTo(t.x - ux * len, t.y - uy * len);
      g.lineTo(t.x + nx * w, t.y + ny * w);
      g.lineTo(t.x + ux * len, t.y + uy * len);
      g.lineTo(t.x - nx * w, t.y - ny * w);
      g.close();
      g.fill();

      g.fillColor = this.col(pal.coreRgb[0], pal.coreRgb[1], pal.coreRgb[2], 255 * fade);
      g.moveTo(t.x - ux * len * 0.72, t.y - uy * len * 0.72);
      g.lineTo(t.x + nx * w * 0.45, t.y + ny * w * 0.45);
      g.lineTo(t.x + ux * len * 0.72, t.y + uy * len * 0.72);
      g.lineTo(t.x - nx * w * 0.45, t.y - ny * w * 0.45);
      g.close();
      g.fill();
    }

    // 3. 5-Element Physics Particles with Color-over-Lifetime
    let pAlive = 0;
    for (let i = 0; i < PARTICLE_CAP; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      if (safeDt > 0) {
        p.age += safeDt;
        if (p.age >= p.maxAge) {
          p.active = false;
          continue;
        }
        const dragPow = Math.pow(p.drag, safeDt * 60);
        if (p.kind === 'fire_vortex') {
          // Upward swirling turbulence
          p.vx += Math.sin(p.age * 16 + p.phase) * 145 * safeDt;
        } else if (p.kind === 'dark_inward') {
          // Inward spiral gravity pull toward (tx, ty)
          const dx = p.tx - p.x;
          const dy = p.ty - p.y;
          p.vx += (dx * 11 - dy * 3.5) * safeDt;
          p.vy += (dy * 11 + dx * 3.5) * safeDt;
        }
        p.vx *= dragPow;
        p.vy = p.vy * dragPow + p.gravity * safeDt;
        p.x += p.vx * safeDt;
        p.y += p.vy * safeDt;

        // Poison viscous bubble 3-stage burst (inflate -> swell -> pop into droplets)
        if (p.kind === 'poison_bubble' && !p.popped && p.age / p.maxAge >= 0.76) {
          p.popped = true;
          for (let d = 0; d < 3; d++) {
            const ang = (d / 3) * Math.PI * 2 + this.rand() * 0.8;
            this.spawnParticle(
              'poison',
              'poison_drop',
              true,
              p.x,
              p.y,
              Math.cos(ang) * 48,
              Math.sin(ang) * 34 + 36,
              { gravity: -165, size: 2.2, endSize: 0.7, maxAge: 0.24 },
              tier,
            );
          }
          p.active = false;
          continue;
        }
      }

      pAlive++;
      const u = p.age / p.maxAge;
      const pal = MATRIX_PALETTES[p.element];
      const sz = p.size + (p.endSize - p.size) * u;
      const alpha = p.kind === 'poison_mist' ? Math.sin(u * Math.PI) * 125 : 245 * (1 - u * 0.85);
      if (alpha <= 4 || sz <= 0.3) continue;

      if (p.kind === 'stretch_spark' || p.kind === 'electric_spark') {
        // Velocity-stretched razor spark (length proportional to velocity vector)
        const tx = p.x - p.vx * 0.055;
        const ty = p.y - p.vy * 0.055;
        g.strokeColor = this.col(pal.darkRgb[0], pal.darkRgb[1], pal.darkRgb[2], alpha * 0.85);
        g.lineWidth = Math.max(2.2, sz * 0.9);
        g.moveTo(tx, ty);
        g.lineTo(p.x, p.y);
        g.stroke();
        g.strokeColor = this.sampleLifeColor(p.element, u, alpha);
        g.lineWidth = Math.max(1.2, sz * 0.45);
        g.moveTo(tx, ty);
        g.lineTo(p.x, p.y);
        g.stroke();
      } else if (p.kind === 'ice_crystal') {
        const twinkle = 0.55 + 0.45 * Math.sin(p.age * 22 + p.phase);
        g.fillColor = this.col(pal.darkRgb[0], pal.darkRgb[1], pal.darkRgb[2], alpha * 0.85);
        g.moveTo(p.x, p.y + sz * 1.25);
        g.lineTo(p.x + sz * 0.88, p.y);
        g.lineTo(p.x, p.y - sz * 1.25);
        g.lineTo(p.x - sz * 0.88, p.y);
        g.close();
        g.fill();
        g.fillColor = this.sampleLifeColor('ice', u, alpha * twinkle);
        g.moveTo(p.x, p.y + sz * 0.82);
        g.lineTo(p.x + sz * 0.55, p.y);
        g.lineTo(p.x, p.y - sz * 0.82);
        g.lineTo(p.x - sz * 0.55, p.y);
        g.close();
        g.fill();
      } else if (p.kind === 'poison_bubble') {
        const swell = p.size + (p.endSize - p.size) * Math.sin((u / 0.76) * Math.PI * 0.5);
        g.fillColor = this.col(pal.darkRgb[0], pal.darkRgb[1], pal.darkRgb[2], 145);
        g.circle(p.x, p.y, swell * 0.58);
        g.fill();
        g.strokeColor = this.col(pal.brightRgb[0], pal.brightRgb[1], pal.brightRgb[2], 235);
        g.lineWidth = 1.4;
        g.circle(p.x, p.y, swell * 0.56);
        g.stroke();
        g.fillColor = this.col(244, 255, 220, 240);
        g.circle(p.x - swell * 0.18, p.y + swell * 0.18, Math.max(0.8, swell * 0.16));
        g.fill();
      } else if (p.kind === 'poison_mist') {
        g.fillColor = this.col(pal.midRgb[0], pal.midRgb[1], pal.midRgb[2], alpha);
        g.ellipse(p.x, p.y, sz * 1.5, sz * 0.9);
        g.fill();
      } else {
        // fire_vortex / dark_inward / charge_suck / poison_drop
        g.fillColor = this.col(pal.darkRgb[0], pal.darkRgb[1], pal.darkRgb[2], alpha * 0.8);
        g.fillRect(p.x - sz * 0.68, p.y - sz * 0.68, sz * 1.36, sz * 1.36);
        g.fillColor = this.sampleLifeColor(p.element, u, alpha);
        g.fillRect(p.x - sz * 0.44, p.y - sz * 0.44, sz * 0.88, sz * 0.88);
      }
    }
    this.activeParticles = pAlive;
  }
}
