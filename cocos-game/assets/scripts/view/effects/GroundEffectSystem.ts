import { Color, Graphics } from 'cc';
import { QualityTier } from './ParticleSystem2D';

export type DecalKind = 'scorch' | 'frost' | 'crack' | 'poison_stain' | 'dust_ring';

interface DecalSlot {
  active: boolean;
  kind: DecalKind;
  x: number;
  y: number;
  radius: number;
  age: number;
  duration: number;
}

const DECAL_CAPACITY = 25;
export const DECAL_BUDGET: Record<QualityTier, number> = {
  high: 25,
  medium: 12,
  low: 5,
};

export class GroundEffectSystem {
  private readonly pool: DecalSlot[] = [];
  private activeCount = 0;

  constructor() {
    for (let i = 0; i < DECAL_CAPACITY; i++) {
      this.pool.push({
        active: false,
        kind: 'scorch',
        x: 0,
        y: 0,
        radius: 20,
        age: 0,
        duration: 2.5,
      });
    }
  }

  public getActiveCount(): number {
    return this.activeCount;
  }

  public clear(): void {
    for (const d of this.pool) d.active = false;
    this.activeCount = 0;
  }

  public addDecal(
    kind: DecalKind,
    x: number,
    y: number,
    radius: number,
    duration = 2.6,
    tier: QualityTier = 'high',
  ): void {
    const cap = Math.min(DECAL_BUDGET[tier], DECAL_CAPACITY);
    let target: DecalSlot | undefined;
    let oldest = this.pool[0];
    for (let i = 0; i < cap; i++) {
      const slot = this.pool[i];
      if (!slot.active) {
        target = slot;
        break;
      }
      if (slot.age > oldest.age) oldest = slot;
    }
    target = target ?? oldest;
    target.active = true;
    target.kind = kind;
    target.x = x;
    target.y = y;
    target.radius = radius;
    target.age = 0;
    target.duration = Math.max(0.8, Math.min(5.0, duration));
    this.recount();
  }

  private recount(): void {
    let n = 0;
    for (const d of this.pool) if (d.active) n++;
    this.activeCount = n;
  }

  public updateAndDraw(g: Graphics, dt: number): void {
    let alive = 0;
    for (const d of this.pool) {
      if (!d.active) continue;
      d.age += dt;
      if (d.age >= d.duration) {
        d.active = false;
        continue;
      }
      alive++;
      const remain = 1 - d.age / d.duration;
      const alpha = Math.min(1, remain * 1.6);

      if (d.kind === 'scorch') {
        g.fillColor = new Color(24, 16, 12, Math.round(92 * alpha));
        g.ellipse(d.x, d.y, d.radius, d.radius * 0.6);
        g.fill();
        g.fillColor = new Color(95, 42, 18, Math.round(55 * alpha));
        g.ellipse(d.x, d.y, d.radius * 0.56, d.radius * 0.34);
        g.fill();
      } else if (d.kind === 'frost') {
        g.fillColor = new Color(155, 228, 255, Math.round(68 * alpha));
        g.ellipse(d.x, d.y, d.radius, d.radius * 0.58);
        g.fill();
        g.strokeColor = new Color(220, 248, 255, Math.round(95 * alpha));
        g.lineWidth = 1.5;
        g.ellipse(d.x, d.y, d.radius * 0.82, d.radius * 0.46);
        g.stroke();
      } else if (d.kind === 'poison_stain') {
        g.fillColor = new Color(64, 188, 72, Math.round(62 * alpha));
        g.ellipse(d.x, d.y, d.radius * 0.9, d.radius * 0.52);
        g.fill();
      } else if (d.kind === 'crack') {
        g.strokeColor = new Color(36, 26, 20, Math.round(145 * alpha));
        g.lineWidth = 2.0;
        for (let i = 0; i < 5; i++) {
          const a = i * ((Math.PI * 2) / 5) + 0.35;
          g.moveTo(d.x, d.y);
          g.lineTo(d.x + Math.cos(a) * d.radius * 0.85, d.y + Math.sin(a) * d.radius * 0.52);
        }
        g.stroke();
      } else {
        g.strokeColor = new Color(204, 178, 134, Math.round(105 * alpha));
        g.lineWidth = 2.2;
        g.ellipse(d.x, d.y, d.radius * (0.7 + 0.35 * (1 - remain)), d.radius * 0.42);
        g.stroke();
      }
    }
    this.activeCount = alive;
  }
}
