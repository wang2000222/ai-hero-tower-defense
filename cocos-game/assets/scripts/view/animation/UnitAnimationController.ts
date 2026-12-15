import { Color, Graphics } from 'cc';
import { ElementType, Point2D } from '../../config/GameTypes';
import { QualityTier } from '../effects/ParticleSystem2D';

export const ANIM_PRIORITY = {
  DEATH: 100,
  CONTROL: 90,
  SKILL: 80,
  ATTACK: 70,
  BUILD_UPGRADE: 60,
  HIT: 50,
  MOVE: 40,
  IDLE: 10,
} as const;

export interface UnitVisualState {
  hitFlashTimer: number;
  hitFlashDuration: number;
  hitFlashStrength: number;
  hitFlashCooldown: number;
  hitSquashTimer: number;
  hitSquashX: number;
  hitSquashY: number;
  hitStopTimer: number;
  delayedHpRatio: number;
  attackWindupTimer: number;
}

export interface DeathGhost {
  x: number;
  y: number;
  age: number;
  duration: number;
  role?: number;
  isBoss: boolean;
  elite: boolean;
  element?: ElementType | 'prism';
}

const DEATH_GHOST_CAP: Record<QualityTier, number> = {
  high: 30,
  medium: 18,
  low: 8,
};

export interface UnitStepOut {
  effectiveAnimDt: number;
  scaleX: number;
  scaleY: number;
  delayedHpRatio: number;
  flashRatio: number;
}

export class UnitAnimationController {
  private readonly units = new Map<number, UnitVisualState>();
  private readonly deathGhosts: DeathGhost[] = [];

  public reset(): void {
    this.units.clear();
    this.deathGhosts.length = 0;
  }

  public getUnitState(uid: number): UnitVisualState | undefined {
    return this.units.get(uid);
  }

  private ensure(uid: number): UnitVisualState {
    let u = this.units.get(uid);
    if (!u) {
      u = {
        hitFlashTimer: 0,
        hitFlashDuration: 0.055,
        hitFlashStrength: 0,
        hitFlashCooldown: 0,
        hitSquashTimer: 0,
        hitSquashX: 1,
        hitSquashY: 1,
        hitStopTimer: 0,
        delayedHpRatio: 1,
        attackWindupTimer: 0,
      };
      this.units.set(uid, u);
    }
    return u;
  }

  public removeMissing(activeUids: Set<number>): void {
    for (const k of this.units.keys()) {
      if (!activeUids.has(k)) this.units.delete(k);
    }
  }

  /**
   * Records hit flash, hit squash, and optional local visual hit-stop.
   * Coalesces rapid multi-hits with a brief refractory window so high-frequency
   * attacks never lock a monster solid white indefinitely.
   */
  public onHit(
    uid: number,
    isCrit: boolean,
    heavy: boolean,
    isBoss: boolean,
    isDot: boolean = false,
  ): void {
    const u = this.ensure(uid);
    const dur = isCrit ? 0.1 : heavy ? 0.11 : isDot ? 0.04 : 0.055;
    const peak = isCrit ? 0.96 : heavy ? 0.86 : isDot ? 0.32 : 0.58;

    // Refractory coalescing: under rapid fire, only allow re-peak once cooldown expires
    // (or if a stronger crit/heavy overrides a weaker normal flash).
    if (u.hitFlashCooldown <= 0 || peak > u.hitFlashStrength + 0.15) {
      u.hitFlashDuration = dur;
      u.hitFlashTimer = dur;
      u.hitFlashStrength = peak;
      // Enforce a tiny gap after flash ends before rapid normal hits can re-trigger full white
      u.hitFlashCooldown = dur + (isCrit || heavy ? 0.045 : 0.075);
    } else if (u.hitFlashTimer > 0) {
      // Gently top up slightly without locking at 1.0 forever
      u.hitFlashTimer = Math.min(u.hitFlashDuration * 0.72, Math.max(u.hitFlashTimer, u.hitFlashDuration * 0.45));
    }

    u.hitSquashTimer = 0.14;
    if (isBoss) {
      u.hitSquashX = 1.02;
      u.hitSquashY = 0.98;
    } else if (isCrit) {
      u.hitSquashX = 1.09;
      u.hitSquashY = 0.91;
    } else if (heavy) {
      u.hitSquashX = 1.07;
      u.hitSquashY = 0.93;
    } else {
      u.hitSquashX = 1.03;
      u.hitSquashY = 0.97;
    }

    // Strictly local visual hit-stop (never pauses game simulation)
    if (isCrit) {
      u.hitStopTimer = Math.max(u.hitStopTimer, 0.028);
    } else if (heavy) {
      u.hitStopTimer = Math.max(u.hitStopTimer, 0.04);
    }
  }

  /**
   * Computes absolute transform modifiers for a unit.
   * Strictly idempotent when dt <= 0 (pause / freeze / stun / repeated same-frame render):
   * calling stepUnit(uid, 0, ...) 100 times produces identical scaleX/scaleY/flashRatio.
   */
  public stepUnit(
    uid: number,
    dt: number,
    actualHpRatio: number,
    isAttacking: boolean,
  ): UnitStepOut {
    const u = this.ensure(uid);
    const safeDt = dt > 0 ? dt : 0;

    // Local hit-stop pauses only this unit's visual gait playback briefly
    let effectiveAnimDt = safeDt;
    if (safeDt > 0) {
      if (u.hitStopTimer > 0) {
        u.hitStopTimer = Math.max(0, u.hitStopTimer - safeDt);
        effectiveAnimDt = 0;
      }

      if (u.hitFlashTimer > 0) {
        u.hitFlashTimer = Math.max(0, u.hitFlashTimer - safeDt);
      }
      if (u.hitFlashCooldown > 0) {
        u.hitFlashCooldown = Math.max(0, u.hitFlashCooldown - safeDt);
      }
      if (u.hitSquashTimer > 0) {
        u.hitSquashTimer = Math.max(0, u.hitSquashTimer - safeDt);
      }

      // Delayed pale damage trail bar chases current HP smoothly
      if (u.delayedHpRatio > actualHpRatio) {
        u.delayedHpRatio = Math.max(actualHpRatio, u.delayedHpRatio - safeDt * 0.55);
      } else {
        u.delayedHpRatio = actualHpRatio;
      }

      if (isAttacking) {
        u.attackWindupTimer = Math.min(0.32, u.attackWindupTimer + safeDt);
      } else {
        u.attackWindupTimer = 0;
      }
    }

    let sx = 1;
    let sy = 1;
    if (u.hitSquashTimer > 0) {
      const w = u.hitSquashTimer / 0.14;
      sx = 1 + (u.hitSquashX - 1) * w;
      sy = 1 + (u.hitSquashY - 1) * w;
    }
    if (isAttacking && u.attackWindupTimer > 0) {
      const lung = Math.sin((u.attackWindupTimer / 0.32) * Math.PI) * 0.06;
      sx *= 1 + lung;
      sy *= 1 - lung * 0.5;
    }

    const rawRatio = u.hitFlashDuration > 0 ? Math.min(1, u.hitFlashTimer / u.hitFlashDuration) : 0;
    const flashRatio = rawRatio * u.hitFlashStrength;
    return { effectiveAnimDt, scaleX: sx, scaleY: sy, delayedHpRatio: u.delayedHpRatio, flashRatio };
  }

  public blendFlashColor(base: Color, flashRatio: number): Color {
    if (flashRatio <= 0.05) return base;
    const t = Math.min(0.82, flashRatio * 0.85);
    return new Color(
      Math.round(base.r + (255 - base.r) * t),
      Math.round(base.g + (255 - base.g) * t),
      Math.round(base.b + (255 - base.b) * t),
      base.a,
    );
  }

  public spawnDeathGhost(
    screenPos: Point2D,
    role: number | undefined,
    isBoss: boolean,
    elite: boolean,
    element: ElementType | 'prism' | undefined,
    tier: QualityTier = 'high',
  ): void {
    const cap = DEATH_GHOST_CAP[tier];
    if (this.deathGhosts.length >= cap) {
      if (!isBoss && !elite) return;
      const nonPriority = this.deathGhosts.findIndex((g) => !g.isBoss && !g.elite);
      if (nonPriority >= 0) this.deathGhosts.splice(nonPriority, 1);
      else this.deathGhosts.shift();
    }
    this.deathGhosts.push({
      x: screenPos.x,
      y: screenPos.y,
      age: 0,
      duration: isBoss ? 1.1 : elite ? 0.65 : 0.45,
      role,
      isBoss,
      elite,
      element,
    });
  }

  public getActiveDeathGhostCount(): number {
    return this.deathGhosts.length;
  }

  public updateAndDrawDeathGhosts(g: Graphics, dt: number): void {
    for (let i = this.deathGhosts.length - 1; i >= 0; i--) {
      const d = this.deathGhosts[i];
      d.age += dt;
      if (d.age >= d.duration) {
        this.deathGhosts.splice(i, 1);
        continue;
      }
      const u = d.age / d.duration;
      const fade = 1 - u;
      const x = d.x;
      const y = d.y;

      // Archetype + element kill override visuals
      if (d.isBoss) {
        for (let k = 0; k < 3; k++) {
          const ringU = Math.max(0, Math.min(1, u * 1.4 - k * 0.2));
          g.strokeColor = new Color(255, 165, 58, Math.round((1 - ringU) * 235));
          g.lineWidth = 4 - k;
          g.ellipse(x, y + k * 6, 18 + ringU * 56, 9 + ringU * 26);
          g.stroke();
        }
      } else if (d.element === 'ice') {
        g.strokeColor = new Color(175, 242, 255, Math.round(fade * 225));
        g.lineWidth = 2;
        for (let k = 0; k < 5; k++) {
          const a = k * 1.25 + 0.3;
          g.moveTo(x + Math.cos(a) * 6, y + 6 + Math.sin(a) * 4);
          g.lineTo(x + Math.cos(a) * (10 + u * 18), y + 6 + Math.sin(a) * (8 + u * 14));
        }
        g.stroke();
      } else if (d.element === 'fire') {
        g.fillColor = new Color(255, 118, 36, Math.round(fade * 175));
        g.ellipse(x, y + 4 + u * 10, 12 * fade, 7 * fade);
        g.fill();
      } else if (d.element === 'electric') {
        g.strokeColor = new Color(170, 238, 255, Math.round(fade * 220));
        g.lineWidth = 2;
        g.moveTo(x - 10, y + 18);
        g.lineTo(x + 2, y + 8);
        g.lineTo(x - 5, y);
        g.stroke();
      } else if (d.element === 'prism') {
        g.strokeColor = new Color(130, 252, 255, Math.round(fade * 235));
        g.lineWidth = 2.4;
        for (let k = 0; k < 4; k++) {
          const a = k * (Math.PI * 0.5) + 0.4;
          g.moveTo(x + Math.cos(a) * 4, y + 8 + Math.sin(a) * 4);
          g.lineTo(x + Math.cos(a) * (10 + u * 20), y + 8 + Math.sin(a) * (10 + u * 20));
        }
        g.stroke();
      } else if (d.element === 'poison') {
        g.fillColor = new Color(98, 224, 92, Math.round(fade * 155));
        g.circle(x, y + 6 + u * 14, 10 * (0.6 + 0.6 * u));
        g.fill();
      } else if (d.element === 'dark') {
        const inward = Math.max(1, (1 - u) * 16);
        g.strokeColor = new Color(195, 108, 255, Math.round(fade * 220));
        g.lineWidth = 2.4;
        g.circle(x, y + 8, inward);
        g.stroke();
      } else if (d.role === 5 || d.role === 13) {
        // Giant / Troll heavy slam ring
        g.strokeColor = new Color(214, 185, 138, Math.round(fade * 200));
        g.lineWidth = 3;
        g.ellipse(x, y, 10 + u * 28, 5 + u * 13);
        g.stroke();
      } else if (d.role === 2) {
        // Shield drop clatter
        g.fillColor = new Color(175, 182, 195, Math.round(fade * 210));
        g.roundRect(x + u * 8 - 5, y + (1 - u * u) * 8 - 4, 10, 8, 2);
        g.fill();
      } else {
        g.fillColor = new Color(210, 195, 170, Math.round(fade * 145));
        g.ellipse(x, y + 4, 9 + u * 9, 4 + u * 4);
        g.fill();
      }
    }
  }
}
