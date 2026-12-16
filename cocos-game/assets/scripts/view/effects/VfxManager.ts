import { Color, Graphics } from 'cc';
import { ElementType, HeroId, Point2D, SuperweaponType } from '../../config/GameTypes';
import { QualityTier } from './ParticleSystem2D';

/**
 * 2.5D top-down perspective Y-squash factor for all ground-plane effects
 * (runes, burn zones, frost novas, shield wall bases, shockwaves, boss slams).
 * Keeps every ground VFX glued to the 45-degree battlefield plane instead of floating.
 */
export const GROUND_PERSPECTIVE_Y = 0.76;

/** Strict mobile-portrait active particle caps (<= 280 peak). */
export const VFX_PARTICLE_BUDGET: Record<QualityTier, number> = {
  high: 280,
  medium: 180,
  low: 100,
};

export type VfxPriority = 'core' | 'decor';

export type PixelParticleKind =
  | 'pixel_shard'
  | 'spark'
  | 'ember'
  | 'ice_flake'
  | 'bubble'
  | 'star_glint'
  | 'coin_glint'
  | 'volt_bit'
  | 'shield_flake'
  | 'smoke_puff';

export interface SteppedRamp {
  dark: [number, number, number];
  mid: [number, number, number];
  bright: [number, number, number];
  hot: [number, number, number];
}

/**
 * Stepped 4-tier palettes inspired by patch-gg/pixelfx (`src/core/color.js`).
 * Dark halo/outline -> saturated midtone -> bright body -> hot white-tinted peak.
 */
export const PIXELFX_RAMPS: Record<
  ElementType | 'prism' | 'gold' | 'parry' | 'boss' | 'shield' | 'star',
  SteppedRamp
> = {
  fire: {
    dark: [108, 24, 12],
    mid: [242, 92, 32],
    bright: [255, 194, 68],
    hot: [255, 250, 224],
  },
  ice: {
    dark: [26, 78, 128],
    mid: [82, 198, 248],
    bright: [188, 244, 255],
    hot: [255, 255, 255],
  },
  electric: {
    dark: [44, 42, 142],
    mid: [88, 168, 255],
    bright: [176, 236, 255],
    hot: [255, 255, 255],
  },
  poison: {
    dark: [24, 78, 26],
    mid: [78, 204, 72],
    bright: [168, 250, 118],
    hot: [236, 255, 208],
  },
  dark: {
    dark: [36, 12, 62],
    mid: [148, 66, 228],
    bright: [212, 148, 255],
    hot: [248, 232, 255],
  },
  prism: {
    dark: [24, 96, 134],
    mid: [72, 228, 255],
    bright: [255, 224, 126],
    hot: [255, 254, 246],
  },
  gold: {
    dark: [122, 66, 14],
    mid: [242, 178, 42],
    bright: [255, 234, 118],
    hot: [255, 252, 232],
  },
  parry: {
    dark: [34, 102, 132],
    mid: [124, 232, 255],
    bright: [220, 250, 255],
    hot: [255, 255, 255],
  },
  boss: {
    dark: [112, 14, 18],
    mid: [236, 54, 46],
    bright: [255, 162, 68],
    hot: [255, 244, 200],
  },
  shield: {
    dark: [16, 86, 62],
    mid: [62, 214, 152],
    bright: [242, 222, 128],
    hot: [255, 252, 226],
  },
  star: {
    dark: [68, 30, 126],
    mid: [166, 110, 255],
    bright: [224, 192, 255],
    hot: [255, 248, 255],
  },
};

interface PooledParticle {
  active: boolean;
  priority: VfxPriority;
  kind: PixelParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  size: number;
  endSize: number;
  age: number;
  maxAge: number;
  dr: number;
  dg: number;
  db: number;
  mr: number;
  mg: number;
  mb: number;
  br: number;
  bg: number;
  bb: number;
  alpha: number;
  bounceY: number; // NaN means no ground bounce
}

type RingKind =
  | 'broken_shock'
  | 'rune_sigil'
  | 'implosion'
  | 'frost_nova'
  | 'boss_warning'
  | 'boss_slam'
  | 'ready_burst'
  | 'shield_pulse'
  | 'dark_collapse';

interface PooledRing {
  active: boolean;
  kind: RingKind;
  x: number;
  y: number;
  startR: number;
  endR: number;
  age: number;
  duration: number;
  lineWidth: number;
  segments: number;
  rotSpeed: number;
  ramp: SteppedRamp;
}

type ClashKind = 'hit_star' | 'parry_clash' | 'crit_burst' | 'armor_shatter';

interface PooledClash {
  active: boolean;
  kind: ClashKind;
  x: number;
  y: number;
  angle: number;
  size: number;
  age: number;
  duration: number;
  ramp: SteppedRamp;
}

type BeamKind =
  | 'jagged_arc'
  | 'sw_collapse_beam'
  | 'sw_scan_grid'
  | 'sw_disassemble_pillar'
  | 'dash_afterimage';

interface PooledBeam {
  active: boolean;
  kind: BeamKind;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  width: number;
  age: number;
  duration: number;
  seed: number;
  level: number;
  ramp: SteppedRamp;
}

const PARTICLE_POOL_SIZE = 280;
const RING_POOL_SIZE = 64;
const CLASH_POOL_SIZE = 44;
const BEAM_POOL_SIZE = 36;

/**
 * Unified, zero-GC pooled VFX Manager inspired by patch-gg/pixelfx.
 * Handles:
 *  - Stepped-ramp pixel particles with hard mobile caps (<= 280) & auto FPS degradation
 *  - 2.5D elliptical ground rings, rune bursts, implosions, boss warning & slam waves
 *  - 4-point/8-arm impact stars, metallic X-clash shield parries & armor shatter shards
 *  - Jagged midpoint-displaced arcs, dash afterimages & 3-stage Superweapon bursts
 *  - Per-enemy transient shock timers for electrified volt filaments
 */
export class VfxManager {
  private readonly particles: PooledParticle[];
  private readonly rings: PooledRing[];
  private readonly clashes: PooledClash[];
  private readonly beams: PooledBeam[];

  private particleCursor = 0;
  private activeParticles = 0;
  private activeRings = 0;
  private activeClashes = 0;
  private activeBeams = 0;

  private rngState = 2463534242;
  private smoothedDt = 1 / 60;
  private fpsSamples = 0;
  private effectiveTier: QualityTier = 'high';
  private shockTimers = new Map<number, number>();
  private swWasReady = new Map<string, boolean>();

  // Scratch Color reused across every draw call to avoid per-frame GC churn
  private readonly scratchCol = new Color(255, 255, 255, 255);

  constructor() {
    this.particles = new Array<PooledParticle>(PARTICLE_POOL_SIZE);
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles[i] = {
        active: false,
        priority: 'decor',
        kind: 'pixel_shard',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        gravity: 0,
        drag: 0.94,
        size: 3,
        endSize: 1,
        age: 0,
        maxAge: 0.35,
        dr: 40,
        dg: 40,
        db: 40,
        mr: 255,
        mg: 255,
        mb: 255,
        br: 255,
        bg: 255,
        bb: 255,
        alpha: 245,
        bounceY: Number.NaN,
      };
    }

    this.rings = new Array<PooledRing>(RING_POOL_SIZE);
    for (let i = 0; i < RING_POOL_SIZE; i++) {
      this.rings[i] = {
        active: false,
        kind: 'broken_shock',
        x: 0,
        y: 0,
        startR: 8,
        endR: 48,
        age: 0,
        duration: 0.4,
        lineWidth: 3,
        segments: 6,
        rotSpeed: 1,
        ramp: PIXELFX_RAMPS.gold,
      };
    }

    this.clashes = new Array<PooledClash>(CLASH_POOL_SIZE);
    for (let i = 0; i < CLASH_POOL_SIZE; i++) {
      this.clashes[i] = {
        active: false,
        kind: 'hit_star',
        x: 0,
        y: 0,
        angle: 0,
        size: 14,
        age: 0,
        duration: 0.22,
        ramp: PIXELFX_RAMPS.parry,
      };
    }

    this.beams = new Array<PooledBeam>(BEAM_POOL_SIZE);
    for (let i = 0; i < BEAM_POOL_SIZE; i++) {
      this.beams[i] = {
        active: false,
        kind: 'jagged_arc',
        x0: 0,
        y0: 0,
        x1: 0,
        y1: 0,
        width: 3,
        age: 0,
        duration: 0.24,
        seed: 1,
        level: 1,
        ramp: PIXELFX_RAMPS.electric,
      };
    }
  }

  private rand(): number {
    let x = this.rngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return this.rngState / 4294967296;
  }

  private col(r: number, g: number, b: number, a: number): Color {
    this.scratchCol.r = r;
    this.scratchCol.g = g;
    this.scratchCol.b = b;
    this.scratchCol.a = Math.max(0, Math.min(255, Math.round(a)));
    return this.scratchCol;
  }

  public reset(): void {
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) this.particles[i].active = false;
    for (let i = 0; i < RING_POOL_SIZE; i++) this.rings[i].active = false;
    for (let i = 0; i < CLASH_POOL_SIZE; i++) this.clashes[i].active = false;
    for (let i = 0; i < BEAM_POOL_SIZE; i++) this.beams[i].active = false;
    this.activeParticles = 0;
    this.activeRings = 0;
    this.activeClashes = 0;
    this.activeBeams = 0;
    this.shockTimers.clear();
    this.swWasReady.clear();
    this.smoothedDt = 1 / 60;
    this.fpsSamples = 0;
  }

  /** Tracks smoothed FPS & derives mobile auto-degradation tier after sustained dip. */
  public beginFrame(dt: number, requestedTier: QualityTier): QualityTier {
    if (dt > 0 && dt < 0.25) {
      this.smoothedDt = this.smoothedDt * 0.9 + dt * 0.1;
      this.fpsSamples++;
    }
    const fps = this.smoothedDt > 0.001 ? 1 / this.smoothedDt : 60;
    const sustained = this.fpsSamples >= 18;
    if (requestedTier === 'low' || (sustained && fps < 34)) {
      this.effectiveTier = 'low';
    } else if (requestedTier === 'medium' || (sustained && fps < 46)) {
      this.effectiveTier = 'medium';
    } else {
      this.effectiveTier = 'high';
    }
    if (dt > 0 && this.shockTimers.size > 0) {
      for (const [uid, rem] of this.shockTimers) {
        const next = rem - dt;
        if (next <= 0) this.shockTimers.delete(uid);
        else this.shockTimers.set(uid, next);
      }
    }
    return this.effectiveTier;
  }

  public getEffectiveTier(): QualityTier {
    return this.effectiveTier;
  }

  public getEstimatedFps(): number {
    return Math.round(Math.min(120, 1 / Math.max(0.008, this.smoothedDt)));
  }

  public getBudget(tier: QualityTier = this.effectiveTier): number {
    return VFX_PARTICLE_BUDGET[tier];
  }

  public getStats(): {
    particles: number;
    budget: number;
    rings: number;
    clashes: number;
    beams: number;
    tier: QualityTier;
    fps: number;
  } {
    return {
      particles: this.activeParticles,
      budget: VFX_PARTICLE_BUDGET[this.effectiveTier],
      rings: this.activeRings,
      clashes: this.activeClashes,
      beams: this.activeBeams,
      tier: this.effectiveTier,
      fps: this.getEstimatedFps(),
    };
  }

  public markEnemyShocked(uid: number, duration = 1.15): void {
    const prev = this.shockTimers.get(uid) ?? 0;
    this.shockTimers.set(uid, Math.max(prev, duration));
  }

  public isEnemyShocked(uid: number): boolean {
    return (this.shockTimers.get(uid) ?? 0) > 0;
  }

  public getShockedEnemiesMap(): ReadonlyMap<number, number> {
    return this.shockTimers;
  }

  /** Detects cooldown crossing >0 -> 0 for ready spark burst without polluting GameState. */
  public checkSuperweaponReadyBurst(
    slotId: string,
    ready: boolean,
    screenX: number,
    screenY: number,
    swType: SuperweaponType,
    level: number,
  ): void {
    const prev = this.swWasReady.get(slotId);
    this.swWasReady.set(slotId, ready);
    if (prev === false && ready) {
      const ramp =
        swType === 'nuke'
          ? PIXELFX_RAMPS.fire
          : swType === 'mind_control'
            ? PIXELFX_RAMPS.dark
            : PIXELFX_RAMPS.prism;
      this.spawnRing('ready_burst', screenX, screenY - 2, 12, 42 + level * 6, 0.48, 2.8, 6, 2.4, ramp);
      this.spawnClash('hit_star', screenX, screenY + 14, 0, 20 + level * 3, 0.28, ramp);
      const count = this.scaleCount(10 + level * 2, 'core');
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + this.rand() * 0.25;
        const spd = 55 + this.rand() * 68;
        this.spawnParticle(
          screenX,
          screenY + 8,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd * 0.65 + 48,
          {
            kind: 'spark',
            priority: 'core',
            ramp,
            gravity: -95,
            drag: 0.92,
            size: 4.2,
            endSize: 0.6,
            maxAge: 0.42,
          },
        );
      }
    }
  }

  private scaleCount(base: number, priority: VfxPriority): number {
    const cap = VFX_PARTICLE_BUDGET[this.effectiveTier];
    const ratio = this.activeParticles / Math.max(1, cap);
    if (priority === 'decor') {
      if (ratio >= 0.78) return 0;
      if (this.effectiveTier === 'low') return Math.max(1, Math.floor(base * 0.35));
      if (this.effectiveTier === 'medium' || ratio >= 0.58) return Math.max(1, Math.floor(base * 0.6));
      return base;
    }
    if (this.effectiveTier === 'low') return Math.max(2, Math.ceil(base * 0.5));
    if (this.effectiveTier === 'medium') return Math.max(3, Math.ceil(base * 0.75));
    return base;
  }

  public spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    opts: {
      kind: PixelParticleKind;
      priority: VfxPriority;
      ramp: SteppedRamp;
      gravity?: number;
      drag?: number;
      size?: number;
      endSize?: number;
      maxAge?: number;
      alpha?: number;
      bounceY?: number;
    },
  ): boolean {
    const cap = VFX_PARTICLE_BUDGET[this.effectiveTier];
    let slot: PooledParticle | null = null;
    if (this.activeParticles < cap) {
      for (let k = 0; k < PARTICLE_POOL_SIZE; k++) {
        const idx = (this.particleCursor + k) % PARTICLE_POOL_SIZE;
        if (!this.particles[idx].active) {
          this.particleCursor = (idx + 1) % PARTICLE_POOL_SIZE;
          slot = this.particles[idx];
          this.activeParticles++;
          break;
        }
      }
    } else if (opts.priority === 'core') {
      // Core VFX reclaims oldest decorative slot so skills/parries never drop under crowd load
      let victim: PooledParticle | null = null;
      for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
        const p = this.particles[i];
        if (p.active && p.priority === 'decor' && (!victim || p.age > victim.age)) {
          victim = p;
        }
      }
      slot = victim;
    }
    if (!slot) return false;

    slot.active = true;
    slot.priority = opts.priority;
    slot.kind = opts.kind;
    slot.x = x;
    slot.y = y;
    slot.vx = vx;
    slot.vy = vy;
    slot.gravity = opts.gravity ?? 0;
    slot.drag = opts.drag ?? 0.93;
    slot.size = opts.size ?? 3.6;
    slot.endSize = opts.endSize ?? 0.8;
    slot.age = 0;
    slot.maxAge = opts.maxAge ?? 0.38;
    slot.dr = opts.ramp.dark[0];
    slot.dg = opts.ramp.dark[1];
    slot.db = opts.ramp.dark[2];
    slot.mr = opts.ramp.mid[0];
    slot.mg = opts.ramp.mid[1];
    slot.mb = opts.ramp.mid[2];
    slot.br = opts.ramp.bright[0];
    slot.bg = opts.ramp.bright[1];
    slot.bb = opts.ramp.bright[2];
    slot.alpha = opts.alpha ?? 245;
    slot.bounceY = opts.bounceY ?? Number.NaN;
    return true;
  }

  public spawnRing(
    kind: RingKind,
    x: number,
    y: number,
    startR: number,
    endR: number,
    duration: number,
    lineWidth: number,
    segments: number,
    rotSpeed: number,
    ramp: SteppedRamp,
  ): void {
    let slot: PooledRing | null = null;
    let oldest = this.rings[0];
    for (let i = 0; i < RING_POOL_SIZE; i++) {
      const r = this.rings[i];
      if (!r.active) {
        slot = r;
        this.activeRings++;
        break;
      }
      if (r.age > oldest.age) oldest = r;
    }
    slot = slot ?? oldest;
    slot.active = true;
    slot.kind = kind;
    slot.x = x;
    slot.y = y;
    slot.startR = startR;
    slot.endR = endR;
    slot.age = 0;
    slot.duration = Math.max(0.08, duration);
    slot.lineWidth = lineWidth;
    slot.segments = segments;
    slot.rotSpeed = rotSpeed;
    slot.ramp = ramp;
  }

  public spawnClash(
    kind: ClashKind,
    x: number,
    y: number,
    angle: number,
    size: number,
    duration: number,
    ramp: SteppedRamp,
  ): void {
    let slot: PooledClash | null = null;
    let oldest = this.clashes[0];
    for (let i = 0; i < CLASH_POOL_SIZE; i++) {
      const c = this.clashes[i];
      if (!c.active) {
        slot = c;
        this.activeClashes++;
        break;
      }
      if (c.age > oldest.age) oldest = c;
    }
    slot = slot ?? oldest;
    slot.active = true;
    slot.kind = kind;
    slot.x = x;
    slot.y = y;
    slot.angle = angle;
    slot.size = size;
    slot.age = 0;
    slot.duration = Math.max(0.06, duration);
    slot.ramp = ramp;
  }

  public spawnBeam(
    kind: BeamKind,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    width: number,
    duration: number,
    level: number,
    ramp: SteppedRamp,
  ): void {
    let slot: PooledBeam | null = null;
    let oldest = this.beams[0];
    for (let i = 0; i < BEAM_POOL_SIZE; i++) {
      const b = this.beams[i];
      if (!b.active) {
        slot = b;
        this.activeBeams++;
        break;
      }
      if (b.age > oldest.age) oldest = b;
    }
    slot = slot ?? oldest;
    slot.active = true;
    slot.kind = kind;
    slot.x0 = x0;
    slot.y0 = y0;
    slot.x1 = x1;
    slot.y1 = y1;
    slot.width = width;
    slot.age = 0;
    slot.duration = Math.max(0.08, duration);
    slot.seed = Math.floor(this.rand() * 10000);
    slot.level = level;
    slot.ramp = ramp;
  }

  // ==================== 1. ELEMENT MATRIX (5 Elements x Lv1~5) ====================

  public emitElementImpact(
    x: number,
    y: number,
    element: ElementType,
    level: number,
    radiusPx: number,
  ): void {
    const lv = Math.max(1, Math.min(5, level));
    const ramp = PIXELFX_RAMPS[element];
    const r = Math.max(22, radiusPx);

    if (element === 'fire') {
      this.spawnRing('broken_shock', x, y, r * 0.25, r * (0.92 + lv * 0.06), 0.38, 2.8 + lv * 0.3, 6, 1.4, ramp);
      this.spawnClash('hit_star', x, y + 6, 0, 11 + lv * 2.2, 0.18, ramp);
      const n = this.scaleCount(5 + lv * 2, 'core');
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + this.rand() * 0.5;
        const spd = 48 + this.rand() * (55 + lv * 14);
        this.spawnParticle(x, y + 4, Math.cos(a) * spd, Math.sin(a) * spd * 0.65 + 52, {
          kind: 'ember',
          priority: 'core',
          ramp,
          gravity: 55,
          drag: 0.91,
          size: 4.2 + lv * 0.35,
          endSize: 0.8,
          maxAge: 0.44 + this.rand() * 0.2,
        });
      }
    } else if (element === 'ice') {
      this.spawnRing('frost_nova', x, y, r * 0.2, r * (0.92 + lv * 0.06), 0.42, 2.4 + lv * 0.25, 6, 0.4, ramp);
      this.spawnClash('hit_star', x, y + 6, Math.PI / 4, 12 + lv * 2, 0.2, ramp);
      const n = this.scaleCount(6 + lv * 2, 'core');
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + this.rand() * 0.35;
        const spd = 56 + this.rand() * (64 + lv * 12);
        this.spawnParticle(x, y + 6, Math.cos(a) * spd, Math.sin(a) * spd * 0.7 + 26, {
          kind: 'ice_flake',
          priority: 'core',
          ramp,
          gravity: -165,
          drag: 0.93,
          size: 4.5 + lv * 0.3,
          endSize: 1.0,
          maxAge: 0.42,
          bounceY: y - 4,
        });
      }
    } else if (element === 'electric') {
      this.spawnRing('broken_shock', x, y, 8, r * (0.78 + lv * 0.07), 0.26, 2.2 + lv * 0.2, 8, 4.5, ramp);
      this.spawnClash('crit_burst', x, y + 8, this.rand() * Math.PI, 14 + lv * 2.5, 0.16, ramp);
      const n = this.scaleCount(5 + lv * 2, 'core');
      for (let i = 0; i < n; i++) {
        const a = this.rand() * Math.PI * 2;
        const spd = 85 + this.rand() * 95;
        this.spawnParticle(x, y + 8, Math.cos(a) * spd, Math.sin(a) * spd * 0.75, {
          kind: 'volt_bit',
          priority: 'core',
          ramp,
          gravity: 0,
          drag: 0.87,
          size: 3.6,
          endSize: 0.5,
          maxAge: 0.22,
        });
      }
    } else if (element === 'poison') {
      this.spawnRing('broken_shock', x, y, r * 0.3, r * (0.95 + lv * 0.05), 0.46, 2.2, 5, -0.8, ramp);
      const n = this.scaleCount(6 + lv * 2, 'core');
      for (let i = 0; i < n; i++) {
        const a = this.rand() * Math.PI * 2;
        const dist = this.rand() * r * 0.55;
        this.spawnParticle(
          x + Math.cos(a) * dist,
          y + Math.sin(a) * dist * GROUND_PERSPECTIVE_Y,
          Math.cos(a) * 18,
          28 + this.rand() * 44,
          {
            kind: 'bubble',
            priority: 'core',
            ramp,
            gravity: 16,
            drag: 0.96,
            size: 3.2 + lv * 0.3,
            endSize: 5.8 + lv * 0.4,
            maxAge: 0.56,
            alpha: 215,
          },
        );
      }
    } else {
      // Dark: inward-collapsing violet-black gravity wave
      this.spawnRing('dark_collapse', x, y, r * (1.05 + lv * 0.06), 6, 0.38, 2.6 + lv * 0.25, 6, -3.2, ramp);
      this.spawnClash('hit_star', x, y + 6, 0.3, 12 + lv * 2, 0.22, ramp);
      const n = this.scaleCount(6 + lv * 2, 'core');
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + this.rand() * 0.3;
        const dist = r * 0.85;
        const px = x + Math.cos(a) * dist;
        const py = y + Math.sin(a) * dist * GROUND_PERSPECTIVE_Y;
        this.spawnParticle(px, py, (x - px) * 2.6, (y - py) * 2.6, {
          kind: 'pixel_shard',
          priority: 'core',
          ramp,
          gravity: 0,
          drag: 0.95,
          size: 4.0 + lv * 0.3,
          endSize: 0.7,
          maxAge: 0.34,
        });
      }
    }
  }

  // ==================== 2. SUPERWEAPON 3-STATE RELEASE ====================

  /**
   * 3-phase release choreography:
   *   0.00~0.20s inward energy collapse anticipation
   *   0.20~0.50s high-brightness core strike (pillar / scan-grid / mega-shock)
   *   0.35~0.95s multi-ring 2.5D ground ripples + lingering embers
   */
  public emitSuperweaponRelease(
    swType: SuperweaponType,
    x: number,
    y: number,
    level: number,
    secondaryPts?: Point2D[],
  ): void {
    const lv = Math.max(1, Math.min(5, level));
    const ramp =
      swType === 'nuke'
        ? PIXELFX_RAMPS.fire
        : swType === 'mind_control'
          ? PIXELFX_RAMPS.dark
          : PIXELFX_RAMPS.gold;

    // Phase 1: 0.20s inward energy collapse
    this.spawnRing('implosion', x, y, 78 + lv * 10, 6, 0.2, 3.4, 8, 5.5, ramp);
    const collapseN = this.scaleCount(10 + lv * 2, 'core');
    for (let i = 0; i < collapseN; i++) {
      const a = (i / collapseN) * Math.PI * 2;
      const dist = 68 + this.rand() * 28;
      const sx = x + Math.cos(a) * dist;
      const sy = y + Math.sin(a) * dist * GROUND_PERSPECTIVE_Y;
      this.spawnParticle(sx, sy, (x - sx) * 4.8, (y - sy) * 4.8, {
        kind: 'spark',
        priority: 'core',
        ramp,
        gravity: 0,
        drag: 0.96,
        size: 4.5,
        endSize: 1.0,
        maxAge: 0.2,
      });
    }

    // Phase 2 + 3: Core strike + multi-layer 2.5D ground ripples
    if (swType === 'nuke') {
      this.spawnBeam('sw_collapse_beam', x, y + 340, x, y, 26 + lv * 5, 0.68, lv, ramp);
      const layers = Math.min(4, 1 + Math.ceil(lv * 0.6));
      for (let l = 0; l < layers; l++) {
        this.spawnRing(
          'broken_shock',
          x,
          y,
          14,
          145 + l * 46 + lv * 14,
          0.62 + l * 0.12,
          4.4 - l * 0.6,
          8,
          l % 2 === 0 ? 1.5 : -1.2,
          l === 0 ? PIXELFX_RAMPS.gold : ramp,
        );
      }
      this.spawnClash('crit_burst', x, y + 12, 0, 38 + lv * 5, 0.34, PIXELFX_RAMPS.gold);
      const embers = this.scaleCount(18 + lv * 4, 'core');
      for (let i = 0; i < embers; i++) {
        const a = this.rand() * Math.PI * 2;
        const spd = 75 + this.rand() * 145;
        this.spawnParticle(x, y + 6, Math.cos(a) * spd, Math.sin(a) * spd * 0.62 + 82, {
          kind: i % 3 === 0 ? 'smoke_puff' : 'ember',
          priority: 'core',
          ramp,
          gravity: i % 3 === 0 ? 35 : -115,
          drag: 0.92,
          size: i % 3 === 0 ? 8.5 : 5.2,
          endSize: i % 3 === 0 ? 14 : 1.0,
          maxAge: 0.65 + this.rand() * 0.3,
          bounceY: i % 3 === 0 ? Number.NaN : y - 10,
        });
      }
    } else if (swType === 'mind_control') {
      this.spawnBeam('sw_scan_grid', x, y, x, y, 95 + lv * 12, 0.72, lv, ramp);
      this.spawnRing('rune_sigil', x, y, 24, 120 + lv * 16, 0.68, 3.0, 6, 2.6, ramp);
      const pts = secondaryPts && secondaryPts.length > 0 ? secondaryPts : [{ x, y }];
      for (let i = 0; i < Math.min(8, pts.length); i++) {
        const pt = pts[i];
        this.spawnRing('rune_sigil', pt.x, pt.y, 10, 34, 0.56, 2.2, 6, -3.4, ramp);
        this.spawnClash('hit_star', pt.x, pt.y + 14, 0.4, 16, 0.24, ramp);
      }
    } else {
      this.spawnBeam('sw_disassemble_pillar', x, y + 260, x, y, 22 + lv * 4, 0.74, lv, ramp);
      this.spawnRing('broken_shock', x, y, 16, 110 + lv * 14, 0.66, 3.6, 6, 2.0, ramp);
      this.spawnRing('rune_sigil', x, y, 12, 74 + lv * 10, 0.58, 2.4, 6, -2.5, PIXELFX_RAMPS.prism);
      const shards = this.scaleCount(14 + lv * 3, 'core');
      for (let i = 0; i < shards; i++) {
        const a = (i / shards) * Math.PI * 2;
        const spd = 64 + this.rand() * 90;
        this.spawnParticle(x, y + 10, Math.cos(a) * spd, Math.sin(a) * spd * 0.6 + 68, {
          kind: 'pixel_shard',
          priority: 'core',
          ramp: i % 2 === 0 ? ramp : PIXELFX_RAMPS.prism,
          gravity: -130,
          drag: 0.93,
          size: 4.8,
          endSize: 1.2,
          maxAge: 0.55,
          bounceY: y - 4,
        });
      }
    }
  }

  // ==================== 3. FIVE HEROES (Basic + Active Skills) ====================

  /** DeepSeek 【鲸跃追猎】: dash afterimages + landing electric 2.5D ring + radial arcs */
  public emitDeepSeekDash(from: Point2D, to: Point2D, radiusPx: number): void {
    const ramp = PIXELFX_RAMPS.electric;
    this.spawnBeam('dash_afterimage', from.x, from.y, to.x, to.y, 20, 0.36, 3, ramp);
    this.spawnBeam('jagged_arc', from.x, from.y + 14, to.x, to.y + 14, 3.6, 0.24, 3, ramp);
    this.spawnRing('broken_shock', to.x, to.y, 16, Math.max(48, radiusPx), 0.44, 3.2, 8, 3.6, ramp);
    this.spawnRing('rune_sigil', to.x, to.y, 12, Math.max(36, radiusPx * 0.68), 0.38, 2.0, 6, -2.8, PIXELFX_RAMPS.parry);
    this.spawnClash('crit_burst', to.x, to.y + 10, 0, 26, 0.24, ramp);
    const n = this.scaleCount(14, 'core');
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + this.rand() * 0.2;
      const spd = 72 + this.rand() * 88;
      this.spawnParticle(to.x, to.y + 8, Math.cos(a) * spd, Math.sin(a) * spd * 0.7, {
        kind: 'volt_bit',
        priority: 'core',
        ramp,
        gravity: 0,
        drag: 0.89,
        size: 4.2,
        endSize: 0.6,
        maxAge: 0.32,
      });
    }
  }

  /** Claude 【炽纹火域】 ambient rising embers inside the 5s grounded rune ring */
  public emitBurnZoneTick(x: number, y: number, radiusPx: number): void {
    const n = this.scaleCount(2, 'decor');
    for (let i = 0; i < n; i++) {
      const a = this.rand() * Math.PI * 2;
      const r = Math.sqrt(this.rand()) * radiusPx * 0.88;
      this.spawnParticle(
        x + Math.cos(a) * r,
        y + Math.sin(a) * r * GROUND_PERSPECTIVE_Y,
        (this.rand() - 0.5) * 18,
        36 + this.rand() * 44,
        {
          kind: 'ember',
          priority: 'decor',
          ramp: PIXELFX_RAMPS.fire,
          gravity: 34,
          drag: 0.94,
          size: 3.8 + this.rand() * 1.6,
          endSize: 0.6,
          maxAge: 0.48,
        },
      );
    }
  }

  /** ChatGPT 【龙鳞盾墙】 block deflection light shards + armor-shred shatter */
  public emitShieldWallDeflect(x: number, y: number, armorShred: boolean): void {
    this.spawnClash('parry_clash', x, y + 12, (this.rand() - 0.5) * 0.5, 16, 0.2, PIXELFX_RAMPS.shield);
    const n = this.scaleCount(6, 'core');
    for (let i = 0; i < n; i++) {
      const a = -Math.PI * 0.3 + this.rand() * Math.PI * 1.6;
      const spd = 55 + this.rand() * 75;
      this.spawnParticle(x, y + 12, Math.cos(a) * spd, Math.sin(a) * spd * 0.7 + 30, {
        kind: 'shield_flake',
        priority: 'core',
        ramp: i % 2 === 0 ? PIXELFX_RAMPS.shield : PIXELFX_RAMPS.gold,
        gravity: -165,
        drag: 0.92,
        size: 4.2,
        endSize: 0.8,
        maxAge: 0.34,
        bounceY: y - 2,
      });
    }
    if (armorShred) {
      this.spawnClash('armor_shatter', x, y + 16, 0, 15, 0.24, PIXELFX_RAMPS.gold);
    }
  }

  /** Gemini 【双星火力廊】 sweeping star-track particles */
  public emitStarLaneTick(x0: number, y0: number, x1: number, y1: number, halfWidth: number): void {
    const n = this.scaleCount(2, 'decor');
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;
    for (let i = 0; i < n; i++) {
      const u = this.rand() * 0.85;
      const off = (this.rand() * 2 - 1) * halfWidth * 0.72;
      this.spawnParticle(
        x0 + dx * u + nx * off,
        y0 + dy * u + ny * off,
        ux * (135 + this.rand() * 65),
        uy * (135 + this.rand() * 65),
        {
          kind: 'star_glint',
          priority: 'decor',
          ramp: PIXELFX_RAMPS.star,
          gravity: 0,
          drag: 0.96,
          size: 4.0,
          endSize: 0.8,
          maxAge: 0.3,
        },
      );
    }
  }

  /** Doubao 【极寒铃域】 frost wave + area ice-crystal detonation */
  public emitDoubaoFrostBurst(x: number, y: number, radiusPx: number): void {
    const ramp = PIXELFX_RAMPS.ice;
    this.spawnRing('frost_nova', x, y, 16, Math.max(54, radiusPx), 0.54, 3.2, 6, 0.6, ramp);
    this.spawnRing('rune_sigil', x, y, 12, Math.max(40, radiusPx * 0.78), 0.48, 2.2, 6, -1.6, ramp);
    this.spawnClash('crit_burst', x, y + 12, Math.PI / 6, 26, 0.26, ramp);
    const n = this.scaleCount(16, 'core');
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + this.rand() * 0.25;
      const spd = 62 + this.rand() * 92;
      this.spawnParticle(x, y + 10, Math.cos(a) * spd, Math.sin(a) * spd * 0.7 + 36, {
        kind: 'ice_flake',
        priority: 'core',
        ramp,
        gravity: -160,
        drag: 0.93,
        size: 5.0,
        endSize: 1.2,
        maxAge: 0.48,
        bounceY: y - 4,
      });
    }
  }

  /** Hero basic attack extra directional muzzle/impact flavor */
  public emitHeroBasicHit(heroId: HeroId, x: number, y: number, isCrit: boolean): void {
    const ramp =
      heroId === 'deepseek'
        ? PIXELFX_RAMPS.electric
        : heroId === 'claude'
          ? PIXELFX_RAMPS.fire
          : heroId === 'chatgpt'
            ? PIXELFX_RAMPS.shield
            : heroId === 'gemini'
              ? PIXELFX_RAMPS.star
              : PIXELFX_RAMPS.ice;
    this.spawnClash(isCrit ? 'crit_burst' : 'hit_star', x, y + 12, this.rand() * Math.PI, isCrit ? 18 : 11, 0.16, ramp);
    if (heroId === 'chatgpt') {
      const n = this.scaleCount(isCrit ? 7 : 4, 'core');
      for (let i = 0; i < n; i++) {
        const a = this.rand() * Math.PI * 2;
        const spd = 68 + this.rand() * 72;
        this.spawnParticle(x, y + 12, Math.cos(a) * spd, Math.sin(a) * spd * 0.7 + 28, {
          kind: 'spark',
          priority: 'core',
          ramp: PIXELFX_RAMPS.gold,
          gravity: -180,
          drag: 0.92,
          size: 3.8,
          endSize: 0.6,
          maxAge: 0.26,
        });
      }
    }
  }

  // ==================== 4. ENEMY HIT, SHIELD PARRY, DEATH & BOSS ====================

  /**
   * Directional hit sparks + Shield Goblin cyan-white metallic parry clash (`pixelfx/impacts/parry.js`).
   */
  public emitUnitHit(
    x: number,
    y: number,
    opts: {
      isCrit: boolean;
      blocked: boolean;
      element?: ElementType | 'prism';
      armorShred?: boolean;
      dirAngle?: number;
    },
  ): void {
    const dir = opts.dirAngle ?? 0;
    if (opts.blocked) {
      // Shield Goblin frontal block: crisp cyan-white metallic X-clash + bouncing spark fan
      this.spawnClash('parry_clash', x, y + 14, dir, 17, 0.22, PIXELFX_RAMPS.parry);
      this.spawnRing('broken_shock', x, y + 10, 5, 22, 0.2, 2.0, 4, 2.0, PIXELFX_RAMPS.parry);
      const n = this.scaleCount(7, 'core');
      for (let i = 0; i < n; i++) {
        const a = dir + Math.PI + (this.rand() - 0.5) * 1.45;
        const spd = 72 + this.rand() * 88;
        this.spawnParticle(x, y + 14, Math.cos(a) * spd, Math.sin(a) * spd * 0.7 + 32, {
          kind: 'spark',
          priority: 'core',
          ramp: PIXELFX_RAMPS.parry,
          gravity: -210,
          drag: 0.92,
          size: 3.8,
          endSize: 0.6,
          maxAge: 0.28,
          bounceY: y - 2,
        });
      }
      return;
    }

    const ramp = opts.element
      ? PIXELFX_RAMPS[opts.element]
      : opts.isCrit
        ? PIXELFX_RAMPS.gold
        : PIXELFX_RAMPS.parry;
    this.spawnClash(opts.isCrit ? 'crit_burst' : 'hit_star', x, y + 12, dir, opts.isCrit ? 17 : 10, 0.16, ramp);

    const n = this.scaleCount(opts.isCrit ? 8 : 4, opts.isCrit ? 'core' : 'decor');
    for (let i = 0; i < n; i++) {
      const a = dir + (this.rand() - 0.5) * 1.6;
      const spd = (opts.isCrit ? 90 : 58) + this.rand() * 75;
      this.spawnParticle(x, y + 12, Math.cos(a) * spd, Math.sin(a) * spd * 0.72 + 22, {
        kind: opts.element === 'ice' ? 'ice_flake' : opts.element === 'poison' ? 'bubble' : 'spark',
        priority: opts.isCrit ? 'core' : 'decor',
        ramp,
        gravity: opts.element === 'fire' ? 40 : -140,
        drag: 0.91,
        size: opts.isCrit ? 4.0 : 3.0,
        endSize: 0.6,
        maxAge: 0.26,
      });
    }
    if (opts.armorShred) {
      this.spawnClash('armor_shatter', x, y + 14, 0, 13, 0.22, PIXELFX_RAMPS.gold);
    }
  }

  /** Lightweight pixel-fragment death dissolve + gold-coin glimmer */
  public emitUnitDeath(
    x: number,
    y: number,
    opts: { isBoss: boolean; elite: boolean; element?: ElementType | 'prism'; gold: number },
  ): void {
    const ramp = opts.element ? PIXELFX_RAMPS[opts.element] : opts.isBoss ? PIXELFX_RAMPS.boss : PIXELFX_RAMPS.gold;
    const count = this.scaleCount(opts.isBoss ? 22 : opts.elite ? 12 : 7, opts.isBoss ? 'core' : 'decor');
    for (let i = 0; i < count; i++) {
      const a = (i / Math.max(1, count)) * Math.PI * 2 + this.rand() * 0.4;
      const spd = (opts.isBoss ? 80 : 36) + this.rand() * (opts.isBoss ? 95 : 54);
      this.spawnParticle(x + (this.rand() - 0.5) * 10, y + 10 + (this.rand() - 0.5) * 10, Math.cos(a) * spd, Math.sin(a) * spd * 0.65 + 48, {
        kind: opts.element === 'ice' ? 'ice_flake' : 'pixel_shard',
        priority: opts.isBoss || opts.elite ? 'core' : 'decor',
        ramp,
        gravity: opts.element === 'fire' ? 42 : -180,
        drag: 0.92,
        size: opts.isBoss ? 5.8 : 3.8,
        endSize: 0.8,
        maxAge: opts.isBoss ? 0.62 : 0.4,
        bounceY: y - 4,
      });
    }
    if (opts.isBoss) {
      this.spawnRing('boss_slam', x, y, 16, 118, 0.65, 4.2, 8, 1.8, PIXELFX_RAMPS.boss);
      this.spawnClash('crit_burst', x, y + 14, 0, 32, 0.3, PIXELFX_RAMPS.gold);
    }
    if (opts.gold > 0) {
      const coins = this.scaleCount(opts.isBoss ? 6 : opts.elite ? 4 : 2, 'decor');
      for (let i = 0; i < coins; i++) {
        this.spawnParticle(
          x + (this.rand() - 0.5) * 14,
          y + 12,
          (this.rand() - 0.5) * 34,
          62 + this.rand() * 38,
          {
            kind: 'coin_glint',
            priority: 'decor',
            ramp: PIXELFX_RAMPS.gold,
            gravity: -115,
            drag: 0.96,
            size: 4.0,
            endSize: 2.2,
            maxAge: 0.52,
          },
        );
      }
    }
  }

  /** Boss entrance & Boss skill telegraph: 2.5D danger ring + radial ticks + ground slam shockwave */
  public emitBossTelegraph(x: number, y: number, radiusPx: number, isSlam: boolean): void {
    const r = Math.max(46, radiusPx);
    this.spawnRing('boss_warning', x, y, r * 0.45, r, isSlam ? 0.58 : 0.95, 3.2, 8, 1.6, PIXELFX_RAMPS.boss);
    if (isSlam) {
      this.spawnRing('boss_slam', x, y, 12, r * 1.12, 0.52, 4.0, 6, -2.2, PIXELFX_RAMPS.gold);
      this.spawnClash('crit_burst', x, y + 10, 0, 26, 0.26, PIXELFX_RAMPS.boss);
      const n = this.scaleCount(14, 'core');
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const spd = 65 + this.rand() * 80;
        this.spawnParticle(x, y + 4, Math.cos(a) * spd, Math.sin(a) * spd * 0.55 + 48, {
          kind: 'pixel_shard',
          priority: 'core',
          ramp: PIXELFX_RAMPS.boss,
          gravity: -195,
          drag: 0.92,
          size: 4.8,
          endSize: 1.2,
          maxAge: 0.46,
          bounceY: y - 4,
        });
      }
    }
  }

  // ==================== UPDATE & RENDER PASSES ====================

  /** Draws ground-layer 2.5D elliptical rings, rune bursts & boss telegraphs (under units). */
  public updateAndDrawGround(g: Graphics, dt: number): void {
    let alive = 0;
    for (let i = 0; i < RING_POOL_SIZE; i++) {
      const r = this.rings[i];
      if (!r.active) continue;
      if (dt > 0) r.age += dt;
      if (r.age >= r.duration) {
        r.active = false;
        continue;
      }
      alive++;
      const u = Math.max(0, Math.min(1, r.age / r.duration));
      const easeOut = 1 - (1 - u) * (1 - u);
      const rad = r.startR + (r.endR - r.startR) * (r.kind === 'implosion' || r.kind === 'dark_collapse' ? u * u : easeOut);
      const ry = rad * GROUND_PERSPECTIVE_Y;
      const fade = 1 - u;
      const rot = r.age * r.rotSpeed;

      // Stepped pixelfx outer dark halo -> saturated midtone -> bright highlight
      if (r.kind === 'boss_warning') {
        const pulse = 0.55 + 0.45 * Math.sin(r.age * 16);
        g.fillColor = this.col(r.ramp.mid[0], r.ramp.mid[1], r.ramp.mid[2], 42 * fade * pulse);
        g.ellipse(r.x, r.y, rad, ry);
        g.fill();
        g.strokeColor = this.col(r.ramp.dark[0], r.ramp.dark[1], r.ramp.dark[2], 215 * fade);
        g.lineWidth = r.lineWidth + 2.2;
        g.ellipse(r.x, r.y, rad, ry);
        g.stroke();
        g.strokeColor = this.col(r.ramp.bright[0], r.ramp.bright[1], r.ramp.bright[2], 240 * fade * pulse);
        g.lineWidth = r.lineWidth;
        g.ellipse(r.x, r.y, rad, ry);
        g.stroke();
        // 8 inward hazard ticks
        g.strokeColor = this.col(r.ramp.hot[0], r.ramp.hot[1], r.ramp.hot[2], 235 * fade);
        g.lineWidth = 2.0;
        for (let k = 0; k < 8; k++) {
          const a = rot + k * (Math.PI / 4);
          g.moveTo(r.x + Math.cos(a) * rad * 0.76, r.y + Math.sin(a) * ry * 0.76);
          g.lineTo(r.x + Math.cos(a) * rad, r.y + Math.sin(a) * ry);
        }
        g.stroke();
      } else if (r.kind === 'frost_nova') {
        this.drawBrokenEllipse(g, r.x, r.y, rad, ry, r.segments, rot, r.lineWidth + 2.2, this.col(r.ramp.dark[0], r.ramp.dark[1], r.ramp.dark[2], 150 * fade));
        this.drawBrokenEllipse(g, r.x, r.y, rad, ry, r.segments, rot, r.lineWidth, this.col(r.ramp.bright[0], r.ramp.bright[1], r.ramp.bright[2], 240 * fade));
        // 6 crystalline frost spokes on 2.5D plane
        g.strokeColor = this.col(r.ramp.hot[0], r.ramp.hot[1], r.ramp.hot[2], 225 * fade);
        g.lineWidth = 1.8;
        for (let k = 0; k < 6; k++) {
          const a = rot * 0.4 + k * (Math.PI / 3);
          const cx = Math.cos(a) * rad;
          const cy = Math.sin(a) * ry;
          g.moveTo(r.x + cx * 0.25, r.y + cy * 0.25);
          g.lineTo(r.x + cx, r.y + cy);
          const bx = r.x + cx * 0.68;
          const by = r.y + cy * 0.68;
          g.moveTo(bx, by);
          g.lineTo(bx + Math.cos(a + 0.55) * rad * 0.22, by + Math.sin(a + 0.55) * ry * 0.22);
          g.moveTo(bx, by);
          g.lineTo(bx + Math.cos(a - 0.55) * rad * 0.22, by + Math.sin(a - 0.55) * ry * 0.22);
        }
        g.stroke();
      } else if (r.kind === 'rune_sigil') {
        g.strokeColor = this.col(r.ramp.dark[0], r.ramp.dark[1], r.ramp.dark[2], 155 * fade);
        g.lineWidth = r.lineWidth + 1.8;
        g.ellipse(r.x, r.y, rad, ry);
        g.stroke();
        g.strokeColor = this.col(r.ramp.mid[0], r.ramp.mid[1], r.ramp.mid[2], 225 * fade);
        g.lineWidth = r.lineWidth;
        g.ellipse(r.x, r.y, rad, ry);
        g.stroke();
        const sides = Math.max(4, r.segments);
        g.strokeColor = this.col(r.ramp.bright[0], r.ramp.bright[1], r.ramp.bright[2], 215 * fade);
        g.lineWidth = 1.4;
        for (let k = 0; k < sides; k++) {
          const a0 = rot + (k * Math.PI * 2) / sides;
          const a1 = a0 + (Math.PI * 4) / sides;
          g.moveTo(r.x + Math.cos(a0) * rad, r.y + Math.sin(a0) * ry);
          g.lineTo(r.x + Math.cos(a1) * rad, r.y + Math.sin(a1) * ry);
        }
        g.stroke();
      } else {
        // broken_shock / implosion / boss_slam / ready_burst / dark_collapse
        const haloA = (r.kind === 'implosion' ? 195 * Math.sin(u * Math.PI) : 175 * fade);
        const bodyA = (r.kind === 'implosion' ? 245 * Math.sin(u * Math.PI) : 240 * fade);
        this.drawBrokenEllipse(g, r.x, r.y, rad, ry, r.segments, rot, r.lineWidth + 2.4, this.col(r.ramp.dark[0], r.ramp.dark[1], r.ramp.dark[2], haloA));
        this.drawBrokenEllipse(g, r.x, r.y, rad, ry, r.segments, rot, r.lineWidth, this.col(r.ramp.mid[0], r.ramp.mid[1], r.ramp.mid[2], bodyA));
        if (u < 0.35) {
          this.drawBrokenEllipse(
            g,
            r.x,
            r.y,
            rad * 0.94,
            ry * 0.94,
            r.segments,
            rot,
            Math.max(1.2, r.lineWidth * 0.45),
            this.col(r.ramp.hot[0], r.ramp.hot[1], r.ramp.hot[2], 245 * (1 - u / 0.35)),
          );
        }
      }
    }
    this.activeRings = alive;
  }

  private drawBrokenEllipse(
    g: Graphics,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    segments: number,
    rot: number,
    lineWidth: number,
    color: Color,
  ): void {
    const segs = Math.max(3, segments);
    const step = (Math.PI * 2) / segs;
    const span = step * 0.64;
    g.strokeColor = color;
    g.lineWidth = lineWidth;
    for (let s = 0; s < segs; s++) {
      const a0 = rot + s * step;
      g.moveTo(cx + Math.cos(a0) * rx, cy + Math.sin(a0) * ry);
      for (let k = 1; k <= 5; k++) {
        const a = a0 + (span * k) / 5;
        g.lineTo(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
      }
      g.stroke();
    }
  }

  /** Draws foreground beams, parry clashes, impact stars & pooled pixel particles (above units). */
  public updateAndDrawForeground(g: Graphics, dt: number): void {
    // 1. Beams / Superweapon Core Strikes / Dash Afterimages
    let aliveBeams = 0;
    for (let i = 0; i < BEAM_POOL_SIZE; i++) {
      const b = this.beams[i];
      if (!b.active) continue;
      if (dt > 0) b.age += dt;
      if (b.age >= b.duration) {
        b.active = false;
        continue;
      }
      aliveBeams++;
      const u = Math.max(0, Math.min(1, b.age / b.duration));
      const fade = 1 - u;

      if (b.kind === 'dash_afterimage') {
        for (let k = 0; k < 4; k++) {
          const frac = k / 4;
          const px = b.x0 + (b.x1 - b.x0) * frac;
          const py = b.y0 + (b.y1 - b.y0) * frac + 14;
          const a = Math.max(0, fade - (3 - k) * 0.14);
          if (a <= 0.02) continue;
          g.fillColor = this.col(b.ramp.dark[0], b.ramp.dark[1], b.ramp.dark[2], 115 * a);
          g.ellipse(px, py, b.width * 0.62, b.width * 0.95);
          g.fill();
          g.fillColor = this.col(b.ramp.bright[0], b.ramp.bright[1], b.ramp.bright[2], 195 * a);
          g.ellipse(px, py, b.width * 0.34, b.width * 0.65);
          g.fill();
        }
      } else if (b.kind === 'jagged_arc') {
        this.drawJaggedArc(g, b.x0, b.y0, b.x1, b.y1, b.width, fade, b.seed + Math.floor(b.age * 14), b.ramp);
      } else if (b.kind === 'sw_collapse_beam' || b.kind === 'sw_disassemble_pillar') {
        // Wait for 0.2s collapse anticipation, then unleash high-brightness vertical strike column
        if (b.age < 0.18) continue;
        const bu = Math.max(0, Math.min(1, (b.age - 0.18) / Math.max(0.08, b.duration - 0.18)));
        const bf = 1 - bu;
        const w = b.width * (0.45 + 0.75 * Math.sin(Math.min(1, bu * 2.2) * Math.PI * 0.5)) * (0.35 + 0.65 * bf);
        const topY = b.y0;
        const botY = b.y1;
        g.fillColor = this.col(b.ramp.dark[0], b.ramp.dark[1], b.ramp.dark[2], 125 * bf);
        g.fillRect(b.x1 - w * 0.85, botY, w * 1.7, topY - botY);
        g.fillColor = this.col(b.ramp.mid[0], b.ramp.mid[1], b.ramp.mid[2], 205 * bf);
        g.fillRect(b.x1 - w * 0.5, botY, w, topY - botY);
        g.fillColor = this.col(b.ramp.hot[0], b.ramp.hot[1], b.ramp.hot[2], 250 * bf);
        g.fillRect(b.x1 - w * 0.22, botY, w * 0.44, topY - botY);
        // Ground impact flare ellipse
        g.fillColor = this.col(b.ramp.hot[0], b.ramp.hot[1], b.ramp.hot[2], 235 * bf);
        g.ellipse(b.x1, botY, w * 1.15, w * 1.15 * GROUND_PERSPECTIVE_Y);
        g.fill();
      } else if (b.kind === 'sw_scan_grid') {
        if (b.age < 0.16) continue;
        const bu = Math.max(0, Math.min(1, (b.age - 0.16) / Math.max(0.08, b.duration - 0.16)));
        const bf = 1 - bu;
        const rad = b.width * (0.3 + 0.85 * bu);
        const ry = rad * GROUND_PERSPECTIVE_Y;
        g.strokeColor = this.col(b.ramp.mid[0], b.ramp.mid[1], b.ramp.mid[2], 190 * bf);
        g.lineWidth = 2.0;
        // Horizontal & vertical psychic scan-grid lines clipped inside 2.5D ellipse
        for (let s = -2; s <= 2; s++) {
          const frac = s / 2.6;
          const chordX = Math.sqrt(Math.max(0, 1 - frac * frac)) * rad;
          const ly = b.y1 + frac * ry;
          g.moveTo(b.x1 - chordX, ly);
          g.lineTo(b.x1 + chordX, ly);
        }
        g.stroke();
        // Sweeping bright scanner bar
        const sweepY = b.y1 - ry + bu * ry * 2;
        const sweepFrac = (sweepY - b.y1) / Math.max(1, ry);
        const sweepX = Math.sqrt(Math.max(0, 1 - sweepFrac * sweepFrac)) * rad;
        g.strokeColor = this.col(b.ramp.hot[0], b.ramp.hot[1], b.ramp.hot[2], 250 * bf);
        g.lineWidth = 3.2;
        g.moveTo(b.x1 - sweepX, sweepY);
        g.lineTo(b.x1 + sweepX, sweepY);
        g.stroke();
      }
    }
    this.activeBeams = aliveBeams;

    // 2. Impact Stars, Parry X-Clashes & Armor Shatters (`pixelfx/impacts/parry.js`)
    let aliveClashes = 0;
    for (let i = 0; i < CLASH_POOL_SIZE; i++) {
      const c = this.clashes[i];
      if (!c.active) continue;
      if (dt > 0) c.age += dt;
      if (c.age >= c.duration) {
        c.active = false;
        continue;
      }
      aliveClashes++;
      const u = Math.max(0, Math.min(1, c.age / c.duration));
      const fade = 1 - u;
      const sz = c.size * (0.55 + 0.72 * Math.sin(Math.min(1, u * 1.4) * Math.PI * 0.5));

      if (c.kind === 'parry_clash') {
        // Hard cyan-white metallic X-clash + crisp 4-point star
        const arm = sz * (1.1 + u * 0.45);
        for (const diag of [-0.68, 0.68]) {
          const a = c.angle + diag;
          const dx = Math.cos(a) * arm;
          const dy = Math.sin(a) * arm;
          g.strokeColor = this.col(c.ramp.dark[0], c.ramp.dark[1], c.ramp.dark[2], 195 * fade);
          g.lineWidth = 4.6 * fade + 1.2;
          g.moveTo(c.x - dx, c.y - dy);
          g.lineTo(c.x + dx, c.y + dy);
          g.stroke();
          g.strokeColor = this.col(c.ramp.hot[0], c.ramp.hot[1], c.ramp.hot[2], 255 * fade);
          g.lineWidth = 2.0 * fade + 0.6;
          g.moveTo(c.x - dx * 0.9, c.y - dy * 0.9);
          g.lineTo(c.x + dx * 0.9, c.y + dy * 0.9);
          g.stroke();
        }
        this.drawFourPointStar(g, c.x, c.y, sz * 0.85, c.angle, fade, c.ramp);
      } else if (c.kind === 'armor_shatter') {
        // Broken golden shield fragments radiating outward
        const spread = sz * (0.45 + u * 0.95);
        for (let k = 0; k < 4; k++) {
          const a = k * (Math.PI / 2) + 0.55;
          const px = c.x + Math.cos(a) * spread;
          const py = c.y + Math.sin(a) * spread;
          const s = 4.0 * fade + 1.2;
          g.fillColor = this.col(c.ramp.dark[0], c.ramp.dark[1], c.ramp.dark[2], 220 * fade);
          g.moveTo(px, py + s * 1.25);
          g.lineTo(px + s, py);
          g.lineTo(px, py - s * 1.25);
          g.lineTo(px - s, py);
          g.close();
          g.fill();
          g.fillColor = this.col(c.ramp.bright[0], c.ramp.bright[1], c.ramp.bright[2], 245 * fade);
          g.moveTo(px, py + s * 0.78);
          g.lineTo(px + s * 0.6, py);
          g.lineTo(px, py - s * 0.78);
          g.lineTo(px - s * 0.6, py);
          g.close();
          g.fill();
        }
      } else {
        // hit_star / crit_burst: crisp 4-point (+ diagonal 8-arm for crit) pixel star
        this.drawFourPointStar(g, c.x, c.y, sz, c.angle, fade, c.ramp);
        if (c.kind === 'crit_burst') {
          this.drawFourPointStar(g, c.x, c.y, sz * 0.68, c.angle + Math.PI / 4, fade * 0.9, PIXELFX_RAMPS.gold);
        }
      }
    }
    this.activeClashes = aliveClashes;

    // 3. Pooled Pixel Particles (strict cap <= 280, zero new objects)
    let aliveParticles = 0;
    const stepDt = dt > 0 ? dt : 0;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      if (stepDt > 0) {
        p.age += stepDt;
        if (p.age >= p.maxAge) {
          p.active = false;
          continue;
        }
        const dragPow = Math.pow(p.drag, stepDt * 60);
        p.vx *= dragPow;
        p.vy = p.vy * dragPow + p.gravity * stepDt;
        p.x += p.vx * stepDt;
        p.y += p.vy * stepDt;
        if (!Number.isNaN(p.bounceY) && p.y < p.bounceY && p.vy < 0) {
          p.y = p.bounceY;
          p.vy = -p.vy * 0.42;
          p.vx *= 0.72;
        }
      }
      aliveParticles++;
      const u = p.age / p.maxAge;
      const sz = p.size + (p.endSize - p.size) * u;
      const a = p.alpha * (1 - u);
      if (a <= 4 || sz <= 0.3) continue;

      if (p.kind === 'spark' || p.kind === 'volt_bit') {
        const tx = p.x - p.vx * 0.048;
        const ty = p.y - p.vy * 0.048;
        g.strokeColor = this.col(p.dr, p.dg, p.db, a * 0.85);
        g.lineWidth = Math.max(2.0, sz * 0.85);
        g.moveTo(tx, ty);
        g.lineTo(p.x, p.y);
        g.stroke();
        g.strokeColor = this.col(p.br, p.bg, p.bb, a);
        g.lineWidth = Math.max(1.1, sz * 0.42);
        g.moveTo(tx, ty);
        g.lineTo(p.x, p.y);
        g.stroke();
      } else if (p.kind === 'ice_flake' || p.kind === 'shield_flake') {
        // Crisp outlined faceted diamond shard
        g.fillColor = this.col(p.dr, p.dg, p.db, a * 0.9);
        g.moveTo(p.x, p.y + sz * 1.25);
        g.lineTo(p.x + sz * 0.88, p.y);
        g.lineTo(p.x, p.y - sz * 1.25);
        g.lineTo(p.x - sz * 0.88, p.y);
        g.close();
        g.fill();
        g.fillColor = this.col(p.br, p.bg, p.bb, a);
        g.moveTo(p.x, p.y + sz * 0.82);
        g.lineTo(p.x + sz * 0.54, p.y);
        g.lineTo(p.x, p.y - sz * 0.82);
        g.lineTo(p.x - sz * 0.54, p.y);
        g.close();
        g.fill();
      } else if (p.kind === 'bubble') {
        g.strokeColor = this.col(p.dr, p.dg, p.db, a * 0.8);
        g.lineWidth = 2.0;
        g.circle(p.x, p.y, sz * 0.55);
        g.stroke();
        g.strokeColor = this.col(p.br, p.bg, p.bb, a);
        g.lineWidth = 1.1;
        g.circle(p.x, p.y, sz * 0.52);
        g.stroke();
        g.fillColor = this.col(245, 255, 232, a);
        g.circle(p.x - sz * 0.18, p.y + sz * 0.18, Math.max(0.8, sz * 0.16));
        g.fill();
      } else if (p.kind === 'star_glint' || p.kind === 'coin_glint') {
        const arm = sz * 1.35;
        g.strokeColor = this.col(p.dr, p.dg, p.db, a * 0.85);
        g.lineWidth = 2.2;
        g.moveTo(p.x - arm, p.y);
        g.lineTo(p.x + arm, p.y);
        g.moveTo(p.x, p.y - arm);
        g.lineTo(p.x, p.y + arm);
        g.stroke();
        g.strokeColor = this.col(255, 252, 236, a);
        g.lineWidth = 1.1;
        g.moveTo(p.x - arm * 0.82, p.y);
        g.lineTo(p.x + arm * 0.82, p.y);
        g.moveTo(p.x, p.y - arm * 0.82);
        g.lineTo(p.x, p.y + arm * 0.82);
        g.stroke();
      } else if (p.kind === 'ember') {
        // Pixel-crisp burning ember square with bright hot center
        g.fillColor = this.col(p.mr, p.mg, p.mb, a);
        g.fillRect(p.x - sz * 0.65, p.y - sz * 0.65, sz * 1.3, sz * 1.3);
        g.fillColor = this.col(255, 248, 212, a);
        g.fillRect(p.x - sz * 0.3, p.y - sz * 0.3, sz * 0.6, sz * 0.6);
      } else if (p.kind === 'smoke_puff') {
        g.fillColor = this.col(p.dr, p.dg, p.db, a * 0.52);
        g.circle(p.x, p.y, sz * 0.62);
        g.fill();
      } else {
        // pixel_shard: crisp outlined pixel block
        g.fillColor = this.col(p.dr, p.dg, p.db, a * 0.9);
        g.fillRect(p.x - sz * 0.65, p.y - sz * 0.55, sz * 1.3, sz * 1.1);
        g.fillColor = this.col(p.mr, p.mg, p.mb, a);
        g.fillRect(p.x - sz * 0.42, p.y - sz * 0.35, sz * 0.84, sz * 0.7);
      }
    }
    this.activeParticles = aliveParticles;
  }

  private drawFourPointStar(
    g: Graphics,
    x: number,
    y: number,
    size: number,
    angle: number,
    fade: number,
    ramp: SteppedRamp,
  ): void {
    const drawStarPoly = (rad: number, inner: number, r: number, gr: number, b: number, a: number) => {
      g.fillColor = this.col(r, gr, b, a);
      for (let k = 0; k < 8; k++) {
        const ang = angle + (k * Math.PI) / 4;
        const dist = k % 2 === 0 ? rad : inner;
        const px = x + Math.cos(ang) * dist;
        const py = y + Math.sin(ang) * dist;
        if (k === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.close();
      g.fill();
    };
    drawStarPoly(size * 1.15, size * 0.28, ramp.dark[0], ramp.dark[1], ramp.dark[2], 195 * fade);
    drawStarPoly(size * 0.92, size * 0.22, ramp.mid[0], ramp.mid[1], ramp.mid[2], 240 * fade);
    drawStarPoly(size * 0.58, size * 0.14, ramp.hot[0], ramp.hot[1], ramp.hot[2], 255 * fade);
  }

  private drawJaggedArc(
    g: Graphics,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    width: number,
    fade: number,
    seed: number,
    ramp: SteppedRamp,
  ): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;
    const segs = 5;
    // 3-pass pixelfx lightning inking: dark violet halo -> electric body -> pure white core
    const pass = (w: number, rgb: [number, number, number], alpha: number) => {
      g.strokeColor = this.col(rgb[0], rgb[1], rgb[2], alpha * fade);
      g.lineWidth = w;
      g.moveTo(x0, y0);
      for (let i = 1; i < segs; i++) {
        const t = i / segs;
        const jitter = Math.sin(seed * 7.3 + i * 4.1) * Math.min(14, len * 0.14);
        g.lineTo(x0 + dx * t + nx * jitter, y0 + dy * t + ny * jitter);
      }
      g.lineTo(x1, y1);
      g.stroke();
    };
    pass(width + 4.4, ramp.dark, 150);
    pass(width + 1.4, ramp.mid, 225);
    pass(Math.max(1.3, width * 0.45), ramp.hot, 255);
  }
}
