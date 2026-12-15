import { Color, Graphics } from 'cc';
import { ElementType, FacilityType, TowerInstance } from '../../config/GameTypes';
import { GameState } from '../../core/GameState';
import { hexToColor } from '../BattleRenderer';

export interface TowerAnimState {
  buildAge: number;
  buildDustEmitted: boolean;
  upgradeAge: number;
  upgradeLevel: number;
  attackAge: number;
  attackDirX: number;
  attackDirY: number;
  preCharge: number;
  idlePhase: number;
}

export interface TowerSellGhost {
  x: number;
  y: number;
  age: number;
  duration: number;
  facility: FacilityType;
}

export interface TowerTransformOut {
  dx: number;
  dy: number;
  scaleX: number;
  scaleY: number;
  flashAlpha: number;
  justLanded: boolean;
  preCharge: number;
  recoilAmount: number;
  recoilDirX: number;
  recoilDirY: number;
}

const BUILD_DURATION = 0.65;
const BUILD_LANDING_TIME = 0.28;
const UPGRADE_DURATION = 0.75;
const ATTACK_RECOIL_DURATION = 0.32;

export class TowerAnimationController {
  private readonly states = new Map<string, TowerAnimState>();
  private readonly sellGhosts: TowerSellGhost[] = [];

  public reset(): void {
    this.states.clear();
    this.sellGhosts.length = 0;
  }

  private ensure(slotId: string): TowerAnimState {
    let s = this.states.get(slotId);
    if (!s) {
      let seed = 0;
      for (let i = 0; i < slotId.length; i++) seed = (seed * 31 + slotId.charCodeAt(i)) & 255;
      s = {
        buildAge: BUILD_DURATION,
        buildDustEmitted: true,
        upgradeAge: UPGRADE_DURATION,
        upgradeLevel: 1,
        attackAge: ATTACK_RECOIL_DURATION,
        attackDirX: 0,
        attackDirY: 1,
        preCharge: 0,
        idlePhase: (seed / 255) * Math.PI * 2,
      };
      this.states.set(slotId, s);
    }
    return s;
  }

  public getState(slotId: string): TowerAnimState | undefined {
    return this.states.get(slotId);
  }

  public onBuild(slotId: string): void {
    const s = this.ensure(slotId);
    s.buildAge = 0;
    s.buildDustEmitted = false;
  }

  public onUpgrade(slotId: string, level: number): void {
    const s = this.ensure(slotId);
    s.upgradeAge = 0;
    s.upgradeLevel = level;
  }

  public onFire(slotId: string, dx: number, dy: number): void {
    const s = this.ensure(slotId);
    const len = Math.max(1, Math.hypot(dx, dy));
    s.attackAge = 0;
    s.preCharge = 0;
    s.attackDirX = dx / len;
    s.attackDirY = dy / len;
  }

  public onSell(slotId: string, screenX: number, screenY: number, facility: FacilityType): void {
    this.states.delete(slotId);
    this.sellGhosts.push({
      x: screenX,
      y: screenY,
      age: 0,
      duration: 0.4,
      facility,
    });
  }

  public removeMissing(activeIds: Set<string>): void {
    for (const key of this.states.keys()) {
      if (!activeIds.has(key)) this.states.delete(key);
    }
  }

  /**
   * Unified tower transform timeline:
   * - Build drop (0..0.28s) -> landing dust event (`justLanded` at exact 0.28s) -> squash & elastic rebound (0.28..0.65s).
   * - Passive pre-charge (`preChargeProgress` 0..1 BEFORE `tower_fire`) gathers energy & subtly compresses before launch.
   * - On `tower_fire` (exact launch moment): immediate release + directional recoil (0..0.11s) -> elastic rebound (0.11..0.32s).
   * Strictly idempotent when dt <= 0.
   */
  public computeTransform(
    slotId: string,
    baseScale: number,
    dt: number,
    out: TowerTransformOut,
    preChargeProgress: number = 0,
  ): void {
    const s = this.ensure(slotId);
    const safeDt = dt > 0 ? dt : 0;
    s.buildAge = Math.min(BUILD_DURATION, s.buildAge + safeDt);
    s.upgradeAge = Math.min(UPGRADE_DURATION, s.upgradeAge + safeDt);
    s.attackAge = Math.min(ATTACK_RECOIL_DURATION, s.attackAge + safeDt);

    let justLanded = false;
    if (!s.buildDustEmitted && s.buildAge >= BUILD_LANDING_TIME) {
      s.buildDustEmitted = true;
      justLanded = true;
    }

    let dx = 0;
    let dy = 0;
    let sx = 1;
    let sy = 1;
    let flash = 0;
    let recoilAmount = 0;

    // 1. Build drop + landing squash & elastic rebound (0 -> 0.65s)
    if (s.buildAge < BUILD_DURATION) {
      const t = s.buildAge;
      if (t < 0.1) {
        sy = 0.01;
        sx = 0.01;
      } else if (t < BUILD_LANDING_TIME) {
        const u = (t - 0.1) / (BUILD_LANDING_TIME - 0.1);
        dy = (1 - u * u) * 46;
        sx = 0.96 + 0.04 * u;
        sy = 1.04 - 0.04 * u;
      } else if (t < 0.38) {
        const u = (t - BUILD_LANDING_TIME) / 0.1;
        sx = 1 + 0.08 * u;
        sy = 1 - 0.1 * u;
      } else if (t < 0.52) {
        const u = (t - 0.38) / 0.14;
        const w = Math.sin(u * Math.PI);
        sx = 1.08 - 0.11 * u - 0.01 * w;
        sy = 0.9 + 0.15 * u;
      } else {
        const u = (t - 0.52) / 0.13;
        sx = 0.97 + 0.03 * u;
        sy = 1.05 - 0.05 * u;
      }
    }

    // 2. Upgrade pop (0 -> 0.75s)
    if (s.upgradeAge < UPGRADE_DURATION) {
      const u = s.upgradeAge / UPGRADE_DURATION;
      const bounce = Math.sin(u * Math.PI * 2) * (1 - u) * 0.07;
      sx *= 1 - bounce * 0.6;
      sy *= 1 + bounce;
      flash = Math.max(flash, 1 - u);
    }

    // 3. Pre-charge BEFORE launch -> immediate release + directional recoil -> elastic rebound
    const clampedPre = s.attackAge < ATTACK_RECOIL_DURATION
      ? 0
      : Math.max(0, Math.min(1, preChargeProgress));
    s.preCharge = clampedPre;

    if (s.attackAge < ATTACK_RECOIL_DURATION) {
      const t = s.attackAge;
      if (t < 0.11) {
        // Immediate release kick & opposite directional recoil (0 -> 0.11s)
        const u = 1 - t / 0.11;
        recoilAmount = u;
        dx -= s.attackDirX * 4.0 * u;
        dy += s.attackDirY * 3.4 * u;
        sx *= 0.94 + 0.06 * (1 - u);
        sy *= 1.07 - 0.07 * (1 - u);
        flash = Math.max(flash, u * 0.85);
      } else {
        // Elastic settle rebound (0.11 -> 0.32s)
        const u = (t - 0.11) / (ATTACK_RECOIL_DURATION - 0.11);
        const settle = Math.sin(u * Math.PI) * (1 - u);
        sx *= 1 + settle * 0.03;
        sy *= 1 - settle * 0.025;
      }
    } else if (clampedPre > 0.01) {
      // Pre-launch anticipation gather (compressed slightly, energy concentrating)
      const ease = clampedPre * clampedPre;
      sx *= 1 + 0.04 * ease;
      sy *= 1 - 0.05 * ease;
      dy -= 1.8 * ease;
    }

    out.dx = dx;
    out.dy = dy;
    out.scaleX = baseScale * sx;
    out.scaleY = baseScale * sy;
    out.flashAlpha = flash;
    out.justLanded = justLanded;
    out.preCharge = clampedPre;
    out.recoilAmount = recoilAmount;
    out.recoilDirX = s.attackDirX;
    out.recoilDirY = s.attackDirY;
  }

  public drawFacilityOverlay(
    g: Graphics,
    tower: TowerInstance,
    state: GameState,
    clock: number,
    hasLayeredArt: boolean = false,
  ): void {
    g.clear();
    const s = this.ensure(tower.slotId);
    const t = clock + s.idlePhase;

    // Build arrival pillar glow
    if (s.buildAge < BUILD_DURATION) {
      const u = s.buildAge / BUILD_DURATION;
      const a = Math.round((1 - u) * 195);
      g.strokeColor = new Color(255, 224, 118, a);
      g.lineWidth = 3;
      g.ellipse(0, -28, 32 * (0.6 + 0.6 * u), 14 * (0.6 + 0.6 * u));
      g.stroke();
    }

    // Upgrade golden light pillar & expanding halo
    if (s.upgradeAge < UPGRADE_DURATION) {
      const u = s.upgradeAge / UPGRADE_DURATION;
      const a = Math.round((1 - u) * 210);
      g.fillColor = new Color(255, 232, 130, Math.round(a * 0.42));
      g.fillRect(-16 * (1 - u * 0.4), -22, 32 * (1 - u * 0.4), 76 + u * 35);
      g.strokeColor = new Color(255, 238, 155, a);
      g.lineWidth = 2.8;
      g.ellipse(0, -18, 22 + u * 36, 10 + u * 16);
      g.stroke();
    }

    if (tower.facility === 'barracks') {
      this.drawBarracksIdle(g, tower.level, t, hasLayeredArt);
    } else if (tower.facility === 'prism') {
      this.drawPrismIdle(g, tower, s, t, hasLayeredArt);
    } else if (tower.facility === 'matrix') {
      const el = tower.element ?? state.activeElement;
      this.drawMatrixIdle(g, el, s, t, hasLayeredArt);
    } else if (tower.facility === 'superweapon') {
      this.drawSuperweaponIdle(g, state.superweaponCooldown <= 0, state.superweaponCooldown, t, hasLayeredArt);
    }
  }

  private drawBarracksIdle(g: Graphics, level: number, t: number, hasLayeredArt: boolean): void {
    if (!hasLayeredArt) {
      const wave = Math.sin(t * 4.2) * 3.2;
      const flutter = Math.cos(t * 6.5) * 1.6;
      const flagCol = level >= 3 ? new Color(235, 68, 52, 235) : new Color(56, 136, 225, 235);
      const drawFlag = (fx: number, fy: number) => {
        g.strokeColor = new Color(75, 48, 24, 240);
        g.lineWidth = 2;
        g.moveTo(fx, fy);
        g.lineTo(fx, fy + 22);
        g.stroke();
        g.fillColor = flagCol;
        g.moveTo(fx, fy + 22);
        g.lineTo(fx + 14, fy + 18 + wave);
        g.lineTo(fx + 10, fy + 14 + flutter);
        g.lineTo(fx + 14, fy + 10 + wave * 0.6);
        g.lineTo(fx, fy + 11);
        g.close();
        g.fill();
      };
      drawFlag(-18, 20);
      if (level >= 2) drawFlag(18, 20);
    }

    // Torch flicker near barracks doorway (pure light VFX)
    const flick = 0.5 + 0.5 * Math.sin(t * 15);
    g.fillColor = new Color(255, 165, 58, Math.round(95 + 75 * flick));
    g.circle(-11, -16, 4.5 + flick * 1.8);
    g.fill();
    g.fillColor = new Color(255, 236, 150, Math.round(170 + 70 * flick));
    g.circle(-11, -16, 2.2);
    g.fill();

    // Gentle rising chimney smoke wisp
    const sCycle = (t * 0.55) % 1;
    g.fillColor = new Color(228, 230, 235, Math.round((1 - sCycle) * 85));
    g.circle(14 + Math.sin(t * 2) * 3, 28 + sCycle * 22, 3.2 + sCycle * 4);
    g.fill();
  }

  private drawPrismIdle(
    g: Graphics,
    tower: TowerInstance,
    s: TowerAnimState,
    t: number,
    hasLayeredArt: boolean,
  ): void {
    const bob = Math.sin(t * 2.8) * 3.4;
    const feeders = tower.linkedFeeders.length;
    const charge = s.preCharge;
    const recoilFlash = s.attackAge < 0.14 ? 1 - s.attackAge / 0.14 : 0;
    const cy = 28 + bob - charge * 3;
    const radius = (8.5 + feeders * 1.4) * (1 - charge * 0.16);

    // Crystal aura glow + pre-charge gather ring (pure energy VFX)
    const pulse = 0.5 + 0.5 * Math.sin(t * 4.5);
    g.fillColor = new Color(112, 245, 255, Math.round(48 + feeders * 22 + pulse * 36 + charge * 95 + recoilFlash * 95));
    g.circle(0, cy, radius * (1.75 + recoilFlash * 0.45));
    g.fill();

    if (charge > 0.05) {
      g.strokeColor = new Color(200, 255, 255, Math.round(charge * 220));
      g.lineWidth = 2;
      g.circle(0, cy, radius * (2.2 - charge * 1.1));
      g.stroke();
    }

    if (!hasLayeredArt) {
      // Fallback procedural diamond only when layered painted crystal isn't present
      g.fillColor = tower.isPrismMain ? new Color(165, 252, 255, 245) : new Color(115, 224, 248, 230);
      g.moveTo(0, cy + radius * 1.35);
      g.lineTo(radius * 0.85, cy);
      g.lineTo(0, cy - radius * 1.1);
      g.lineTo(-radius * 0.85, cy);
      g.close();
      g.fill();
      g.strokeColor = new Color(255, 255, 255, 235);
      g.lineWidth = 1.4;
      g.stroke();
    }

    // Orbiting energy motes
    const moteCount = tower.isPrismMain ? 3 : 2;
    for (let i = 0; i < moteCount; i++) {
      const a = t * (2.4 + charge * 3.0) + i * ((Math.PI * 2) / moteCount);
      const orbitR = (radius + 8) * (1 - charge * 0.35);
      g.fillColor = new Color(220, 255, 255, 215);
      g.circle(Math.cos(a) * orbitR, cy + Math.sin(a) * (orbitR * 0.5), 2.1);
      g.fill();
    }
  }

  private drawMatrixIdle(
    g: Graphics,
    el: ElementType,
    s: TowerAnimState,
    t: number,
    hasLayeredArt: boolean,
  ): void {
    const cy = 26;
    const attackPulse = Math.max(s.preCharge, s.attackAge < 0.2 ? 1 - s.attackAge / 0.2 : 0);
    if (el === 'fire') {
      const flick = Math.sin(t * 11) * 3;
      g.fillColor = new Color(255, 118, 36, Math.round(90 + attackPulse * 110));
      g.circle(0, cy, 11 + attackPulse * 5);
      g.fill();
      if (!hasLayeredArt) {
        g.fillColor = new Color(255, 225, 118, 230);
        g.moveTo(-5, cy - 2);
        g.lineTo(0, cy + 12 + flick);
        g.lineTo(5, cy - 2);
        g.close();
        g.fill();
      }
      const e = (t * 1.4) % 1;
      g.fillColor = new Color(255, 165, 68, Math.round((1 - e) * 215));
      g.circle(Math.sin(t * 5) * 8, cy + 6 + e * 22, 2.2);
      g.fill();
    } else if (el === 'ice') {
      const bob = Math.sin(t * 2.6) * 3;
      g.fillColor = new Color(135, 228, 255, Math.round(85 + attackPulse * 95));
      g.ellipse(0, -24, 24, 8);
      g.fill();
      if (!hasLayeredArt) {
        g.fillColor = new Color(185, 244, 255, 235);
        g.moveTo(0, cy + 11 + bob);
        g.lineTo(7, cy + bob);
        g.lineTo(0, cy - 10 + bob);
        g.lineTo(-7, cy + bob);
        g.close();
        g.fill();
      } else {
        // Fine orbiting frost sparkles around real painted ice crystal
        for (let k = 0; k < 2; k++) {
          const a = t * 2.2 + k * Math.PI;
          g.fillColor = new Color(220, 250, 255, 210);
          g.circle(Math.cos(a) * 14, cy + bob + Math.sin(a) * 6, 2.0);
          g.fill();
        }
      }
    } else if (el === 'electric') {
      // Rate-limited crisp electric arcs (steps at ~8 Hz to avoid strobing)
      const step = Math.floor(t * 8);
      g.fillColor = new Color(135, 215, 255, Math.round(78 + attackPulse * 115));
      g.circle(0, cy, 9 + attackPulse * 4);
      g.fill();
      g.strokeColor = new Color(220, 248, 255, 225);
      g.lineWidth = 1.8;
      const a0 = ((step * 73) % 628) / 100;
      const a1 = a0 + 2.2;
      g.moveTo(Math.cos(a0) * 12, cy + Math.sin(a0) * 10);
      g.lineTo(Math.cos(a0 + 0.9) * 5, cy + Math.sin(a0 + 0.9) * 6);
      g.lineTo(Math.cos(a1) * 12, cy + Math.sin(a1) * 10);
      g.stroke();
    } else if (el === 'poison') {
      const b1 = (t * 0.9) % 1;
      const b2 = (t * 0.9 + 0.5) % 1;
      g.fillColor = new Color(96, 224, 82, 140);
      g.circle(0, cy + Math.sin(t * 3) * 2, 9);
      g.fill();
      for (const [bx, bu] of [[-5, b1], [6, b2]]) {
        g.strokeColor = new Color(145, 255, 118, Math.round((1 - bu) * 215));
        g.lineWidth = 1.6;
        g.circle(bx, cy + bu * 20, 2.2 + bu * 2.4);
        g.stroke();
      }
    } else {
      // Dark vortex + inward-pulling motes
      const rot = t * 2.5;
      g.fillColor = new Color(118, 46, 175, Math.round(130 + attackPulse * 95));
      g.circle(0, cy, 10 + attackPulse * 4);
      g.fill();
      for (let i = 0; i < 3; i++) {
        const a = rot + i * ((Math.PI * 2) / 3);
        const inward = 1 - ((t * 1.1 + i * 0.33) % 1);
        g.fillColor = new Color(215, 150, 255, 220);
        g.circle(Math.cos(a) * (4 + inward * 12), cy + Math.sin(a) * (3 + inward * 9), 2.2);
        g.fill();
      }
    }
  }

  private drawSuperweaponIdle(
    g: Graphics,
    ready: boolean,
    cooldown: number,
    t: number,
    hasLayeredArt: boolean,
  ): void {
    if (!hasLayeredArt) {
      // Fallback mechanical cog only when layered painted part isn't present
      const angleOffset = t * (ready ? 1.8 : 0.7);
      g.strokeColor = ready ? new Color(255, 212, 92, 225) : new Color(165, 178, 195, 165);
      g.lineWidth = 2.2;
      g.circle(0, 28, 12);
      g.stroke();
      for (let i = 0; i < 6; i++) {
        const a = angleOffset + i * (Math.PI / 3);
        g.moveTo(Math.cos(a) * 11, 28 + Math.sin(a) * 11);
        g.lineTo(Math.cos(a) * 15, 28 + Math.sin(a) * 15);
      }
      g.stroke();
    }

    if (ready) {
      const u = (t * 0.9) % 1;
      g.strokeColor = new Color(255, 225, 105, Math.round((1 - u) * 215));
      g.lineWidth = 2.6;
      g.ellipse(0, -18, 22 + u * 26, 10 + u * 12);
      g.stroke();
    } else if (cooldown > 0) {
      g.fillColor = new Color(255, 152, 72, 185);
      g.circle(0, 28, 4.2);
      g.fill();
    }
  }

  public updateAndDrawSellGhosts(g: Graphics, dt: number): void {
    for (let i = this.sellGhosts.length - 1; i >= 0; i--) {
      const sg = this.sellGhosts[i];
      sg.age += dt;
      if (sg.age >= sg.duration) {
        this.sellGhosts.splice(i, 1);
        continue;
      }
      const u = sg.age / sg.duration;
      const a = Math.round((1 - u) * 210);
      const col = hexToColor('#FFD54F', a);
      g.strokeColor = col;
      g.lineWidth = 2.4;
      g.ellipse(sg.x, sg.y, 26 * (1 - u * 0.55), 14 * (1 - u * 0.55));
      g.stroke();
    }
  }
}
