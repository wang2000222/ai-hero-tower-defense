import { Color, Graphics } from 'cc';
import { ElementType } from '../../config/GameTypes';

export type QualityTier = 'high' | 'medium' | 'low';
export type HitMaterial = 'normal' | 'armor' | 'wood' | 'stone' | 'ice' | 'magic';
export type ParticleShape = 'dot' | 'spark' | 'shard' | 'ring' | 'smoke' | 'bubble' | 'ember' | 'debris';

interface ParticleSlot {
  active: boolean;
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
  r: number;
  g: number;
  b: number;
  a: number;
  shape: ParticleShape;
}

const POOL_CAPACITY = 280;
export const PARTICLE_BUDGET: Record<QualityTier, number> = {
  high: 280,
  medium: 180,
  low: 100,
};

export class ParticleSystem2D {
  private readonly pool: ParticleSlot[];
  private readonly scratchCol = new Color(255, 255, 255, 255);
  private cursor = 0;
  private activeCount = 0;
  private rngSeed = 1337;

  constructor() {
    this.pool = new Array<ParticleSlot>(POOL_CAPACITY);
    for (let i = 0; i < POOL_CAPACITY; i++) {
      this.pool[i] = {
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        gravity: 0,
        drag: 1,
        size: 3,
        endSize: 0,
        age: 0,
        maxAge: 0.4,
        r: 255,
        g: 255,
        b: 255,
        a: 255,
        shape: 'dot',
      };
    }
  }

  private nextRand(): number {
    this.rngSeed = (Math.imul(this.rngSeed, 1664525) + 1013904223) >>> 0;
    return this.rngSeed / 4294967296;
  }

  public getActiveCount(): number {
    return this.activeCount;
  }

  public getCapacity(): number {
    return POOL_CAPACITY;
  }

  public clear(): void {
    for (let i = 0; i < POOL_CAPACITY; i++) {
      this.pool[i].active = false;
    }
    this.activeCount = 0;
  }

  public spawn(
    x: number,
    y: number,
    vx: number,
    vy: number,
    opts: {
      gravity?: number;
      drag?: number;
      size?: number;
      endSize?: number;
      maxAge?: number;
      r: number;
      g: number;
      b: number;
      a?: number;
      shape?: ParticleShape;
    },
    tier: QualityTier = 'high',
  ): boolean {
    const cap = PARTICLE_BUDGET[tier];
    if (this.activeCount >= cap) return false;
    for (let k = 0; k < POOL_CAPACITY; k++) {
      const idx = (this.cursor + k) % POOL_CAPACITY;
      const p = this.pool[idx];
      if (!p.active) {
        this.cursor = (idx + 1) % POOL_CAPACITY;
        p.active = true;
        p.x = x;
        p.y = y;
        p.vx = vx;
        p.vy = vy;
        p.gravity = opts.gravity ?? 0;
        p.drag = opts.drag ?? 0.94;
        p.size = opts.size ?? 3.5;
        p.endSize = opts.endSize ?? 0.5;
        p.age = 0;
        p.maxAge = opts.maxAge ?? 0.42;
        p.r = opts.r;
        p.g = opts.g;
        p.b = opts.b;
        p.a = opts.a ?? 235;
        p.shape = opts.shape ?? 'dot';
        this.activeCount++;
        return true;
      }
    }
    return false;
  }

  public emitHitBurst(
    x: number,
    y: number,
    material: HitMaterial,
    isCrit: boolean,
    tier: QualityTier = 'high',
  ): void {
    const count = tier === 'low' ? (isCrit ? 4 : 2) : isCrit ? 10 : 5;
    for (let i = 0; i < count; i++) {
      const ang = this.nextRand() * Math.PI * 2;
      const spd = (isCrit ? 95 : 55) + this.nextRand() * (isCrit ? 110 : 75);
      const vx = Math.cos(ang) * spd;
      const vy = Math.sin(ang) * spd + (material === 'stone' || material === 'wood' ? 35 : 15);
      if (material === 'armor') {
        this.spawn(x, y, vx, vy, {
          gravity: -160, size: 3.6, endSize: 0.4, maxAge: 0.28,
          r: 255, g: 222, b: 120, shape: 'spark',
        }, tier);
      } else if (material === 'ice') {
        this.spawn(x, y, vx, vy, {
          gravity: -210, size: 4.5, endSize: 1.0, maxAge: 0.38,
          r: 165, g: 238, b: 255, shape: 'shard',
        }, tier);
      } else if (material === 'wood') {
        this.spawn(x, y, vx * 0.85, vy, {
          gravity: -240, size: 4.2, endSize: 1.5, maxAge: 0.36,
          r: 196, g: 138, b: 78, shape: 'debris',
        }, tier);
      } else if (material === 'stone') {
        this.spawn(x, y, vx * 0.8, vy, {
          gravity: -280, size: 4.8, endSize: 2.0, maxAge: 0.40,
          r: 165, g: 172, b: 184, shape: 'debris',
        }, tier);
      } else if (material === 'magic') {
        this.spawn(x, y, vx * 0.9, vy * 0.9, {
          gravity: 25, size: 4.2, endSize: 0.6, maxAge: 0.34,
          r: 185, g: 135, b: 255, shape: 'spark',
        }, tier);
      } else {
        this.spawn(x, y, vx, vy, {
          gravity: -80, size: isCrit ? 4.4 : 3.0, endSize: 0.5, maxAge: 0.26,
          r: isCrit ? 255 : 255, g: isCrit ? 210 : 242, b: isCrit ? 90 : 210, shape: 'spark',
        }, tier);
      }
    }
  }

  public emitElementBurst(x: number, y: number, element: ElementType | 'prism', tier: QualityTier = 'high'): void {
    const count = tier === 'low' ? 4 : 9;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + this.nextRand() * 0.5;
      const spd = 42 + this.nextRand() * 78;
      if (element === 'fire') {
        this.spawn(x, y, Math.cos(ang) * spd, Math.sin(ang) * spd + 38, {
          gravity: 65, drag: 0.92, size: 5.2, endSize: 0.8, maxAge: 0.45,
          r: 255, g: 135, b: 48, shape: 'ember',
        }, tier);
      } else if (element === 'ice') {
        this.spawn(x, y, Math.cos(ang) * spd, Math.sin(ang) * spd, {
          gravity: -120, drag: 0.93, size: 5.0, endSize: 1.2, maxAge: 0.42,
          r: 140, g: 230, b: 255, shape: 'shard',
        }, tier);
      } else if (element === 'electric') {
        this.spawn(x, y, Math.cos(ang) * spd * 1.4, Math.sin(ang) * spd * 1.4, {
          gravity: 0, drag: 0.88, size: 3.4, endSize: 0.4, maxAge: 0.22,
          r: 170, g: 235, b: 255, shape: 'spark',
        }, tier);
      } else if (element === 'prism') {
        this.spawn(x, y, Math.cos(ang) * spd * 1.25, Math.sin(ang) * spd * 1.25, {
          gravity: 0, drag: 0.9, size: 4.4, endSize: 0.5, maxAge: 0.30,
          r: 120, g: 248, b: 255, shape: 'spark',
        }, tier);
      } else if (element === 'poison') {
        this.spawn(x, y, Math.cos(ang) * spd * 0.65, 25 + this.nextRand() * 45, {
          gravity: 22, drag: 0.95, size: 4.5, endSize: 6.2, maxAge: 0.55,
          r: 112, g: 235, b: 96, a: 190, shape: 'bubble',
        }, tier);
      } else {
        this.spawn(x, y, -Math.cos(ang) * 48, -Math.sin(ang) * 48, {
          gravity: 0, drag: 0.95, size: 4.6, endSize: 0.6, maxAge: 0.36,
          r: 192, g: 112, b: 255, shape: 'dot',
        }, tier);
      }
    }
  }

  public emitBuildDust(x: number, y: number, count = 12, tier: QualityTier = 'high'): void {
    const n = tier === 'low' ? Math.min(6, count) : count;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + this.nextRand() * 0.3;
      const spd = 34 + this.nextRand() * 44;
      this.spawn(x + Math.cos(ang) * 12, y - 4, Math.cos(ang) * spd, Math.abs(Math.sin(ang)) * 22 + 10, {
        gravity: 14, drag: 0.9, size: 6.5, endSize: 10.5, maxAge: 0.46,
        r: 214, g: 186, b: 142, a: 165, shape: 'smoke',
      }, tier);
    }
  }

  public emitSellDebris(x: number, y: number, tier: QualityTier = 'high'): void {
    const n = tier === 'low' ? 6 : 12;
    for (let i = 0; i < n; i++) {
      const ang = this.nextRand() * Math.PI * 2;
      const spd = 48 + this.nextRand() * 68;
      const wood = i % 2 === 0;
      this.spawn(x, y + 8, Math.cos(ang) * spd, Math.sin(ang) * spd * 0.6 + 55, {
        gravity: -260, drag: 0.95, size: 4.5, endSize: 1.5, maxAge: 0.48,
        r: wood ? 196 : 168, g: wood ? 142 : 172, b: wood ? 82 : 180, shape: 'debris',
      }, tier);
    }
  }

  public emitDeathBurst(
    x: number,
    y: number,
    role: number | undefined,
    element: ElementType | 'prism' | undefined,
    isBoss: boolean,
    tier: QualityTier = 'high',
  ): void {
    if (element) {
      this.emitElementBurst(x, y, element, tier);
    }
    const n = tier === 'low' ? (isBoss ? 12 : 4) : isBoss ? 24 : 8;
    const isStone = role === 5 || role === 13;
    for (let i = 0; i < n; i++) {
      const ang = this.nextRand() * Math.PI * 2;
      const spd = (isBoss ? 80 : 40) + this.nextRand() * (isBoss ? 110 : 60);
      this.spawn(x, y, Math.cos(ang) * spd, Math.sin(ang) * spd + 28, {
        gravity: isStone ? -240 : 18,
        drag: 0.92,
        size: isBoss ? 8 : 5.5,
        endSize: isStone ? 2 : 9,
        maxAge: isBoss ? 0.65 : 0.45,
        r: isStone ? 160 : 185,
        g: isStone ? 165 : 172,
        b: isStone ? 175 : 150,
        a: 185,
        shape: isStone ? 'debris' : 'smoke',
      }, tier);
    }
  }

  public emitReactionBurst(
    x: number,
    y: number,
    kind: 'steam' | 'electro_frost' | 'toxic_fire' | 'dark_devour',
    tier: QualityTier = 'high',
  ): void {
    const n = tier === 'low' ? 7 : 16;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + this.nextRand() * 0.35;
      const spd = 55 + this.nextRand() * 85;
      if (kind === 'steam') {
        this.spawn(x, y, Math.cos(ang) * spd * 0.7, 30 + this.nextRand() * 55, {
          gravity: 30, drag: 0.92, size: 7.5, endSize: 13, maxAge: 0.56,
          r: 235, g: 245, b: 255, a: 175, shape: 'smoke',
        }, tier);
      } else if (kind === 'electro_frost') {
        this.spawn(x, y, Math.cos(ang) * spd, Math.sin(ang) * spd, {
          gravity: -120, drag: 0.92, size: 5.5, endSize: 1.0, maxAge: 0.42,
          r: 145, g: 240, b: 255, shape: i % 2 === 0 ? 'shard' : 'spark',
        }, tier);
      } else if (kind === 'toxic_fire') {
        this.spawn(x, y, Math.cos(ang) * spd, Math.sin(ang) * spd + 32, {
          gravity: 50, drag: 0.92, size: 6.0, endSize: 1.5, maxAge: 0.48,
          r: 120, g: 255, b: 105, shape: 'ember',
        }, tier);
      } else {
        this.spawn(x + Math.cos(ang) * 42, y + Math.sin(ang) * 42, -Math.cos(ang) * 95, -Math.sin(ang) * 95, {
          gravity: 0, drag: 0.96, size: 5.5, endSize: 0.8, maxAge: 0.38,
          r: 198, g: 110, b: 255, shape: 'dot',
        }, tier);
      }
    }
  }

  public updateAndDraw(g: Graphics, dt: number): void {
    let alive = 0;
    for (let i = 0; i < POOL_CAPACITY; i++) {
      const p = this.pool[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        continue;
      }
      alive++;
      const dragPow = Math.pow(p.drag, dt * 60);
      p.vx *= dragPow;
      p.vy = p.vy * dragPow + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      const u = p.age / p.maxAge;
      const sz = p.size + (p.endSize - p.size) * u;
      const alpha = Math.round(p.a * (1 - u));
      if (alpha <= 2 || sz <= 0.2) continue;

      const setCol = (r: number, gr: number, b: number, a: number): Color => {
        this.scratchCol.r = r;
        this.scratchCol.g = gr;
        this.scratchCol.b = b;
        this.scratchCol.a = a;
        return this.scratchCol;
      };

      if (p.shape === 'spark') {
        const tx = p.x - p.vx * 0.046;
        const ty = p.y - p.vy * 0.046;
        g.strokeColor = setCol(Math.round(p.r * 0.45), Math.round(p.g * 0.4), Math.round(p.b * 0.45), Math.round(alpha * 0.78));
        g.lineWidth = Math.max(2.0, sz * 0.85);
        g.moveTo(tx, ty);
        g.lineTo(p.x, p.y);
        g.stroke();
        g.strokeColor = setCol(p.r, p.g, p.b, alpha);
        g.lineWidth = Math.max(1.1, sz * 0.45);
        g.moveTo(tx, ty);
        g.lineTo(p.x, p.y);
        g.stroke();
      } else if (p.shape === 'shard') {
        g.fillColor = setCol(Math.round(p.r * 0.4), Math.round(p.g * 0.45), Math.round(p.b * 0.55), Math.round(alpha * 0.88));
        g.moveTo(p.x, p.y + sz * 1.2);
        g.lineTo(p.x + sz * 0.8, p.y);
        g.lineTo(p.x, p.y - sz * 1.2);
        g.lineTo(p.x - sz * 0.8, p.y);
        g.close();
        g.fill();
        g.fillColor = setCol(p.r, p.g, p.b, alpha);
        g.moveTo(p.x, p.y + sz * 0.82);
        g.lineTo(p.x + sz * 0.5, p.y);
        g.lineTo(p.x, p.y - sz * 0.82);
        g.lineTo(p.x - sz * 0.5, p.y);
        g.close();
        g.fill();
      } else if (p.shape === 'debris' || p.shape === 'ember') {
        g.fillColor = setCol(Math.round(p.r * 0.42), Math.round(p.g * 0.32), Math.round(p.b * 0.25), Math.round(alpha * 0.85));
        g.fillRect(p.x - sz * 0.62, p.y - sz * 0.52, sz * 1.24, sz * 1.04);
        g.fillColor = setCol(p.r, p.g, p.b, alpha);
        g.fillRect(p.x - sz * 0.42, p.y - sz * 0.34, sz * 0.84, sz * 0.68);
        if (p.shape === 'ember') {
          g.fillColor = setCol(255, 248, 212, alpha);
          g.fillRect(p.x - sz * 0.2, p.y - sz * 0.2, sz * 0.4, sz * 0.4);
        }
      } else if (p.shape === 'bubble') {
        g.strokeColor = setCol(p.r, p.g, p.b, alpha);
        g.lineWidth = 1.4;
        g.circle(p.x, p.y, sz * 0.55);
        g.stroke();
        g.fillColor = setCol(240, 255, 224, alpha);
        g.circle(p.x - sz * 0.16, p.y + sz * 0.16, Math.max(0.7, sz * 0.16));
        g.fill();
      } else if (p.shape === 'ring') {
        g.strokeColor = setCol(p.r, p.g, p.b, alpha);
        g.lineWidth = 2.0;
        g.ellipse(p.x, p.y, sz, sz * 0.76);
        g.stroke();
      } else {
        g.fillColor = setCol(p.r, p.g, p.b, alpha);
        g.circle(p.x, p.y, sz * 0.55);
        g.fill();
      }
    }
    this.activeCount = alive;
  }
}
