import { Color, Graphics } from 'cc';
import { QualityTier } from './ParticleSystem2D';

export type DecalKind =
  | 'scorch'
  | 'frost'
  | 'crack'
  | 'poison_stain'
  | 'dust_ring'
  | 'dark_rift'
  | 'electric_scorch';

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
      const ry = d.radius * 0.76;

      if (d.kind === 'scorch') {
        g.fillColor = new Color(28, 16, 12, Math.round(110 * alpha));
        g.ellipse(d.x, d.y, d.radius, ry);
        g.fill();
        g.fillColor = new Color(138, 48, 18, Math.round(78 * alpha));
        g.ellipse(d.x, d.y, d.radius * 0.62, ry * 0.62);
        g.fill();
        // Glowing pixel embers cooling inside the scorch crater
        if (remain > 0.3) {
          const ea = Math.round(165 * remain);
          g.fillColor = new Color(255, 164, 52, ea);
          g.fillRect(d.x - d.radius * 0.28, d.y + 1, 3.2, 2.4);
          g.fillRect(d.x + d.radius * 0.18, d.y - 3, 2.8, 2.2);
          g.fillRect(d.x - 1, d.y + ry * 0.24, 2.6, 2.2);
        }
      } else if (d.kind === 'frost') {
        g.fillColor = new Color(68, 178, 238, Math.round(64 * alpha));
        g.ellipse(d.x, d.y, d.radius, ry);
        g.fill();
        g.strokeColor = new Color(216, 248, 255, Math.round(135 * alpha));
        g.lineWidth = 1.6;
        g.ellipse(d.x, d.y, d.radius * 0.86, ry * 0.86);
        g.stroke();
        // Faceted crystalline frost cracks
        g.strokeColor = new Color(238, 252, 255, Math.round(120 * alpha));
        g.lineWidth = 1.2;
        for (let i = 0; i < 6; i++) {
          const a = i * (Math.PI / 3) + 0.25;
          g.moveTo(d.x + Math.cos(a) * d.radius * 0.22, d.y + Math.sin(a) * ry * 0.22);
          g.lineTo(d.x + Math.cos(a) * d.radius * 0.82, d.y + Math.sin(a) * ry * 0.82);
        }
        g.stroke();
      } else if (d.kind === 'poison_stain') {
        g.fillColor = new Color(32, 112, 34, Math.round(86 * alpha));
        g.ellipse(d.x, d.y, d.radius * 0.96, ry * 0.96);
        g.fill();
        g.fillColor = new Color(96, 224, 84, Math.round(74 * alpha));
        g.ellipse(d.x, d.y, d.radius * 0.66, ry * 0.66);
        g.fill();
        // Surface acid bubbles
        const pulse = (d.age * 1.9) % 1;
        g.strokeColor = new Color(188, 255, 134, Math.round(150 * alpha * (1 - pulse)));
        g.lineWidth = 1.2;
        g.circle(d.x - d.radius * 0.24, d.y + 1, 2.2 + pulse * 2.4);
        g.circle(d.x + d.radius * 0.26, d.y - 2, 1.8 + ((pulse + 0.5) % 1) * 2.2);
        g.stroke();
      } else if (d.kind === 'dark_rift') {
        g.fillColor = new Color(26, 10, 48, Math.round(125 * alpha));
        g.ellipse(d.x, d.y, d.radius * 0.92, ry * 0.92);
        g.fill();
        g.strokeColor = new Color(186, 108, 255, Math.round(145 * alpha));
        g.lineWidth = 1.6;
        g.ellipse(d.x, d.y, d.radius * 0.72, ry * 0.72);
        g.stroke();
        g.fillColor = new Color(12, 4, 24, Math.round(160 * alpha));
        g.ellipse(d.x, d.y, d.radius * 0.36, ry * 0.36);
        g.fill();
      } else if (d.kind === 'electric_scorch') {
        g.fillColor = new Color(24, 30, 56, Math.round(84 * alpha));
        g.ellipse(d.x, d.y, d.radius * 0.85, ry * 0.85);
        g.fill();
        g.strokeColor = new Color(128, 220, 255, Math.round(125 * alpha));
        g.lineWidth = 1.4;
        for (let i = 0; i < 4; i++) {
          const a = i * (Math.PI / 2) + 0.4;
          g.moveTo(d.x, d.y);
          g.lineTo(d.x + Math.cos(a) * d.radius * 0.78, d.y + Math.sin(a) * ry * 0.78);
        }
        g.stroke();
      } else if (d.kind === 'crack') {
        g.strokeColor = new Color(36, 26, 20, Math.round(155 * alpha));
        g.lineWidth = 2.2;
        for (let i = 0; i < 5; i++) {
          const a = i * ((Math.PI * 2) / 5) + 0.35;
          g.moveTo(d.x, d.y);
          g.lineTo(d.x + Math.cos(a) * d.radius * 0.88, d.y + Math.sin(a) * ry * 0.88);
        }
        g.stroke();
      } else {
        g.strokeColor = new Color(204, 178, 134, Math.round(115 * alpha));
        g.lineWidth = 2.2;
        g.ellipse(d.x, d.y, d.radius * (0.7 + 0.35 * (1 - remain)), ry * (0.7 + 0.35 * (1 - remain)));
        g.stroke();
      }
    }
    this.activeCount = alive;
  }
}
