import { Color, Graphics } from 'cc';
import { ConfigStore } from '../../config/ConfigStore';
import { ElementType, FacilityType, SuperweaponType, TowerInstance } from '../../config/GameTypes';
import { getTowerVisualConfig, TowerLevelVisualConfig } from '../../config/TowerVisualConfig';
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

  public getOrCreateState(slotId: string): TowerAnimState {
    return this.ensure(slotId);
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

    // 2. Upgrade elastic pop (0 -> 0.48s spring rebound + 0 -> 0.75s flash)
    if (s.upgradeAge < UPGRADE_DURATION) {
      const u = s.upgradeAge / UPGRADE_DURATION;
      if (s.upgradeAge < 0.48) {
        const b = s.upgradeAge / 0.48;
        const spring = Math.sin(b * Math.PI * 2.5) * (1 - b) * 0.16;
        sx *= 1 + spring;
        sy *= 1 + spring * 0.85;
      }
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
      // Pre-launch anticipation gather (0.06s-0.08s compression, energy concentrating)
      const ease = clampedPre * clampedPre;
      sx *= 1 + 0.05 * ease;
      sy *= 1 - 0.06 * ease;
      dy -= 2.0 * ease;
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
    const cfg = getTowerVisualConfig(tower.facility, tower.level);

    // Build arrival pillar glow
    if (s.buildAge < BUILD_DURATION) {
      const u = s.buildAge / BUILD_DURATION;
      const a = Math.round((1 - u) * 195);
      g.strokeColor = new Color(255, 224, 118, a);
      g.lineWidth = 3;
      g.ellipse(0, -28, 32 * (0.6 + 0.6 * u), 14 * (0.6 + 0.6 * u));
      g.stroke();
    }

    // Upgrade vertical light pillar & level-scaled staggered expanding ripples
    if (s.upgradeAge < UPGRADE_DURATION) {
      const u = s.upgradeAge / UPGRADE_DURATION;
      const a = Math.round((1 - u) * 225);
      const pw = cfg.upgrade.pillarWidth * (1 - u * 0.38);
      g.fillColor = new Color(255, 232, 132, Math.round(a * 0.44));
      g.fillRect(-pw * 0.5, -24, pw, 84 + u * 42);
      g.fillColor = new Color(255, 250, 210, Math.round(a * 0.52));
      g.fillRect(-pw * 0.2, -24, pw * 0.4, 88 + u * 42);
      const ripples = cfg.upgrade.rippleCount;
      for (let r = 0; r < ripples; r++) {
        const ru = Math.max(0, Math.min(1, u * 1.25 - r * 0.22));
        if (ru <= 0) continue;
        const ra = Math.round((1 - ru) * 220);
        g.strokeColor = tower.level >= 5 ? new Color(255, 240, 140, ra) : new Color(255, 228, 130, ra);
        g.lineWidth = 2.8 - r * 0.4;
        g.ellipse(0, -22, 22 + ru * (36 + r * 10), 10 + ru * (16 + r * 4));
        g.stroke();
      }
    }

    if (tower.facility === 'barracks') {
      this.drawBarracksIdle(g, tower, cfg, t, hasLayeredArt);
    } else if (tower.facility === 'prism') {
      this.drawPrismIdle(g, tower, cfg, s, t, hasLayeredArt);
    } else if (tower.facility === 'matrix') {
      const el = tower.element ?? state.activeElement;
      this.drawMatrixIdle(g, tower.level, el, cfg, s, t, hasLayeredArt);
    } else if (tower.facility === 'superweapon') {
      this.drawSuperweaponIdle(
        g,
        state.activeSuperweapon,
        cfg,
        state.superweaponCooldown <= 0,
        state.superweaponCooldown,
        t,
        hasLayeredArt,
      );
    }
  }

  private drawBarracksIdle(
    g: Graphics,
    tower: TowerInstance,
    cfg: TowerLevelVisualConfig,
    t: number,
    hasLayeredArt: boolean,
  ): void {
    const level = tower.level;
    const heroId = tower.heroId;
    const heroCfg = heroId ? ConfigStore.getHero(heroId) : undefined;
    const themeCol = heroCfg ? hexToColor(heroCfg.colorHex) : new Color(255, 195, 92, 255);

    if (!hasLayeredArt) {
      const wave = Math.sin(t * 4.2) * 3.2;
      const flutter = Math.cos(t * 6.5) * 1.6;
      const flagCol = heroCfg ? themeCol : level >= 3 ? new Color(235, 68, 52, 235) : new Color(56, 136, 225, 235);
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

    // Twin hero-tinted doorway lantern/sconce glows (Lv.1+)
    const flickL = 0.5 + 0.5 * Math.sin(t * 14.5);
    const flickR = 0.5 + 0.5 * Math.cos(t * 13.0 + 1.1);
    const lanternCol = heroCfg
      ? new Color(
          Math.min(255, Math.round(themeCol.r * 0.72 + 70)),
          Math.min(255, Math.round(themeCol.g * 0.72 + 65)),
          Math.min(255, Math.round(themeCol.b * 0.72 + 55)),
          255,
        )
      : new Color(255, 165, 58, 255);
    for (const [tx, fl] of [[-11, flickL], [11, flickR]] as const) {
      g.fillColor = new Color(lanternCol.r, lanternCol.g, lanternCol.b, Math.round(68 + 62 * fl));
      g.circle(tx, -14, 3.8 + fl * 1.4);
      g.fill();
      g.fillColor = new Color(255, 244, 210, Math.round(145 + 65 * fl));
      g.circle(tx, -14, 1.8);
      g.fill();
    }

    // Hero-specific architectural idle flourish
    if (heroId === 'claude') {
      // Rising workshop chimney puffs over left chimney stack (-20, 26)
      for (let i = 0; i < 2; i++) {
        const u = (t * 0.6 + i * 0.5) % 1;
        g.fillColor = new Color(235, 224, 208, Math.round((1 - u) * 95));
        g.circle(-20 + Math.sin(t * 2.4 + i) * 3, 25 + u * 20, 2.8 + u * 3.6);
        g.fill();
      }
    } else if (heroId === 'gemini') {
      // Twinkling star sparkles around the twin armillary rings
      for (let i = 0; i < 2; i++) {
        const a = t * 2.1 + i * Math.PI;
        const p = 0.5 + 0.5 * Math.sin(t * 5.4 + i * 2);
        g.fillColor = new Color(230, 205, 255, Math.round(135 + p * 95));
        g.circle(Math.cos(a) * 14, 25 + Math.sin(a) * 4, 1.8);
        g.fill();
      }
    } else if (heroId === 'doubao') {
      // Drifting frost motes near the shrine eaves
      for (let i = 0; i < 2; i++) {
        const u = (t * 0.5 + i * 0.5) % 1;
        g.fillColor = new Color(210, 248, 255, Math.round(Math.sin(u * Math.PI) * 185));
        g.circle(-16 + i * 32 + Math.sin(t * 3 + i) * 3, 18 - u * 24, 1.7);
        g.fill();
      }
    } else if (heroId === 'deepseek') {
      // Tiny azure sea-spark on roof lightning crest
      if (Math.floor(t * 7) % 3 === 0) {
        g.fillColor = new Color(135, 238, 255, 210);
        g.circle(0, 1, 2.5);
        g.fill();
      }
    } else if (heroId === 'chatgpt') {
      // Emerald ward glint at gatehouse shield keystone
      const gl = 0.5 + 0.5 * Math.sin(t * 4.0);
      g.fillColor = new Color(110, 235, 180, Math.round(70 + gl * 90));
      g.circle(0, -1, 3.2 + gl);
      g.fill();
    } else {
      const sCycle = (t * 0.55) % 1;
      g.fillColor = new Color(228, 226, 218, Math.round((1 - sCycle) * 75));
      g.circle(13 + Math.sin(t * 2) * 3, 24 + sCycle * 22, 3.0 + sCycle * 3.8);
      g.fill();
    }

    // Lv.3+: doorway brazier rising themed sparks
    if (cfg.idle.brazierSparks) {
      for (let i = 0; i < 3; i++) {
        const u = (t * 1.15 + i * 0.33) % 1;
        const bx = (i - 1) * 11 + Math.sin(t * 4.5 + i * 2) * 2.5;
        const by = -18 + u * 20;
        g.fillColor = new Color(lanternCol.r, lanternCol.g, lanternCol.b, Math.round((1 - u) * 225));
        g.circle(bx, by, 1.6 + (1 - u) * 0.9);
        g.fill();
      }
    }

    // Lv.4~5: warm themed shimmer & drifting falling light dust
    if (cfg.idle.goldDust) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.8);
      g.fillColor = new Color(themeCol.r, themeCol.g, themeCol.b, Math.round(cfg.idle.auraAlpha * 0.25 + pulse * 18));
      g.ellipse(0, 2, 26, 20);
      g.fill();
      for (let i = 0; i < cfg.idle.sparkCount; i++) {
        const u = (t * 0.5 + i * (1 / cfg.idle.sparkCount)) % 1;
        const gx = Math.sin(t * 1.6 + i * 2.1) * 24;
        const gy = 26 - u * 50;
        g.fillColor = new Color(
          Math.min(255, themeCol.r + 75),
          Math.min(255, themeCol.g + 75),
          Math.min(255, themeCol.b + 55),
          Math.round(Math.sin(u * Math.PI) * 215),
        );
        g.circle(gx, gy, 1.8);
        g.fill();
      }
    }
  }

  private drawPrismIdle(
    g: Graphics,
    tower: TowerInstance,
    cfg: TowerLevelVisualConfig,
    s: TowerAnimState,
    t: number,
    hasLayeredArt: boolean,
  ): void {
    const bob = Math.sin(t * 3.1) * 3.0;
    const feeders = tower.linkedFeeders.length;
    const charge = s.preCharge;
    const recoilFlash = s.attackAge < 0.16 ? 1 - s.attackAge / 0.16 : 0;
    const cy = 21 + bob - charge * 2.6;
    const radius = (8.2 + feeders * 1.0) * (1 - charge * 0.14);

    const role = tower.prismRole ?? 'idle';
    const isActive = role === 'active' || tower.isPrismMain;
    const isSupport = role === 'support';
    const netSize = tower.prismNetworkSize ?? 1;
    const pulse = 0.5 + 0.5 * Math.sin(t * 4.8);

    // Lv.3+: vertical stone-seam cyan conduit glow & rising photonic motes
    if (cfg.idle.stoneGlow) {
      const shaftAlpha = Math.round(
        Math.min(235, 58 + (netSize - 1) * 14 + (isSupport ? 50 : 0) + (isActive ? 70 : 0) + charge * 90),
      );
      g.strokeColor = new Color(72, 232, 255, Math.round(shaftAlpha * 0.45));
      g.lineWidth = 4.4 + charge * 2.0;
      g.moveTo(0, -18);
      g.lineTo(0, cy - 10);
      g.stroke();
      g.strokeColor = new Color(215, 252, 255, shaftAlpha);
      g.lineWidth = 1.6 + charge * 1.0;
      g.moveTo(0, -18);
      g.lineTo(0, cy - 10);
      g.stroke();
      for (let m = 0; m < 2; m++) {
        const u = (t * (1.25 + (isActive || isSupport ? 0.8 : 0)) + m * 0.5) % 1;
        const my = -17 + u * (cy + 7);
        g.fillColor = new Color(225, 255, 255, Math.round(Math.sin(u * Math.PI) * 225));
        g.circle(0, my, 2.0 + charge * 0.8);
        g.fill();
      }
    }

    const drawArcSeg = (rx: number, ry: number, startRad: number, spanRad: number, steps: number) => {
      g.moveTo(Math.cos(startRad) * rx, cy + Math.sin(startRad) * ry);
      for (let i = 1; i <= steps; i++) {
        const ang = startRad + (spanRad * i) / steps;
        g.lineTo(Math.cos(ang) * rx, cy + Math.sin(ang) * ry);
      }
      g.stroke();
    };

    // Lv.2+: single rotating cyan energy ring; Lv.3+: dual counter-rotating energy rings
    if (cfg.idle.ringCount >= 1) {
      const outerRx = 22 + feeders * 1.1;
      const outerRy = 8.5;
      const outerRot = t * (cfg.idle.ringSpeed + (isSupport || isActive ? 1.5 : 0) + charge * 3.5);
      g.strokeColor = new Color(72, 235, 255, Math.round(115 + pulse * 50 + charge * 70));
      g.lineWidth = 2.0;
      for (let k = 0; k < 3; k++) {
        drawArcSeg(outerRx, outerRy, outerRot + k * ((Math.PI * 2) / 3), (80 * Math.PI) / 180, 8);
      }
    }
    if (cfg.idle.ringCount >= 2) {
      const innerScale = 1 - charge * 0.35;
      const innerRx = (14.5 + feeders * 0.6) * innerScale;
      const innerRy = 5.8 * innerScale;
      const innerRot = -t * (cfg.idle.ringSpeed * 1.35 + (isSupport || isActive ? 1.8 : 0) + charge * 4.2);
      g.strokeColor = new Color(210, 252, 255, Math.round(145 + charge * 90 + recoilFlash * 60));
      g.lineWidth = 1.6;
      for (let k = 0; k < 2; k++) {
        drawArcSeg(innerRx, innerRy, innerRot + k * Math.PI, (110 * Math.PI) / 180, 10);
      }
    }

    // Lv.4+: crackling occasional electric arc flashes around levitating core
    if (cfg.idle.arcFlash && (Math.floor(t * 6) % 3 === 0 || charge > 0.1)) {
      const step = Math.floor(t * 10);
      const a0 = ((step * 83) % 628) / 100;
      const a1 = a0 + 1.9;
      g.strokeColor = new Color(180, 248, 255, 200);
      g.lineWidth = 1.4;
      g.moveTo(Math.cos(a0) * 16, cy + Math.sin(a0) * 8);
      g.lineTo(Math.cos(a0 + 0.8) * 7, cy + Math.sin(a0 + 0.8) * 4);
      g.lineTo(Math.cos(a1) * 16, cy + Math.sin(a1) * 8);
      g.stroke();
    }

    // Lv.4 (2 satellites) -> Lv.5 (3 orbiting sub-prisms with converging charge filaments)
    const satCount = cfg.idle.satelliteCount;
    if (satCount > 0) {
      const mirrorRx = 19 * (1 - charge * 0.3);
      const mirrorRy = 7.8 * (1 - charge * 0.3);
      const mirrorRot = t * (2.2 + charge * 3.2);
      const linkMirrors = isSupport || isActive || charge > 0.05 || recoilFlash > 0 || tower.level >= 5;
      for (let i = 0; i < satCount; i++) {
        const a = mirrorRot + i * ((Math.PI * 2) / satCount);
        const nx = Math.cos(a) * mirrorRx;
        const ny = cy + Math.sin(a) * mirrorRy;
        if (linkMirrors) {
          g.strokeColor = new Color(135, 245, 255, Math.round(120 + charge * 110 + recoilFlash * 100));
          g.lineWidth = 1.2 + charge * 1.1;
          g.moveTo(nx, ny);
          g.lineTo(0, cy);
          g.stroke();
        }
        g.fillColor = new Color(225, 255, 255, 235);
        g.moveTo(nx, ny + 3.8);
        g.lineTo(nx + 3.0, ny);
        g.lineTo(nx, ny - 3.8);
        g.lineTo(nx - 3.0, ny);
        g.close();
        g.fill();
      }
    }

    // Prismatic core bloom + optical flare
    g.fillColor = new Color(
      112,
      245,
      255,
      Math.round(Math.min(220, cfg.idle.auraAlpha + feeders * 16 + pulse * 26 + charge * 85 + recoilFlash * 90)),
    );
    g.circle(0, cy, radius * (1.55 + recoilFlash * 0.45));
    g.fill();

    if (tower.level >= 2 || charge > 0.05 || recoilFlash > 0) {
      const flareLen = (8 + tower.level * 1.6 + feeders * 1.8 + charge * 12 + recoilFlash * 16) * (isActive ? 1.18 : 1);
      g.strokeColor = new Color(235, 255, 255, Math.round(135 + pulse * 55 + charge * 60));
      g.lineWidth = 1.5 + charge * 1.1;
      g.moveTo(-flareLen, cy);
      g.lineTo(flareLen, cy);
      g.moveTo(0, cy - flareLen * 0.85);
      g.lineTo(0, cy + flareLen * 0.85);
      g.stroke();
    }

    if (recoilFlash > 0) {
      const expand = 1 - recoilFlash;
      g.strokeColor = new Color(195, 252, 255, Math.round(recoilFlash * 225));
      g.lineWidth = 2.4 * recoilFlash + 0.8;
      g.ellipse(0, cy, 12 + expand * 28, 5.5 + expand * 12);
      g.stroke();
    }

    if (!hasLayeredArt) {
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
  }

  private drawMatrixIdle(
    g: Graphics,
    level: number,
    el: ElementType,
    cfg: TowerLevelVisualConfig,
    s: TowerAnimState,
    t: number,
    hasLayeredArt: boolean,
  ): void {
    const bob = Math.sin(t * 2.8) * 2.6;
    const charge = s.preCharge;
    const recoilFlash = s.attackAge < 0.18 ? 1 - s.attackAge / 0.18 : 0;
    const cy = 21 + bob - charge * 2.2;
    const elColor = hexToColor(ConfigStore.elements[el].colorHex);
    const hiColor = new Color(
      Math.min(255, Math.round(elColor.r * 0.45 + 140)),
      Math.min(255, Math.round(elColor.g * 0.45 + 140)),
      Math.min(255, Math.round(elColor.b * 0.45 + 140)),
      255,
    );
    const pulse = 0.5 + 0.5 * Math.sin(t * 4.5);

    // Lv.1+: luminous vertical elemental spire conduit + rising motes (matching Prism stature)
    if (cfg.idle.stoneGlow) {
      const shaftAlpha = Math.round(Math.min(230, 58 + level * 14 + charge * 85 + recoilFlash * 70));
      g.strokeColor = new Color(elColor.r, elColor.g, elColor.b, Math.round(shaftAlpha * 0.42));
      g.lineWidth = 4.2 + charge * 2.0;
      g.moveTo(0, -18);
      g.lineTo(0, cy - 9);
      g.stroke();
      g.strokeColor = new Color(hiColor.r, hiColor.g, hiColor.b, shaftAlpha);
      g.lineWidth = 1.6 + charge * 0.9;
      g.moveTo(0, -18);
      g.lineTo(0, cy - 9);
      g.stroke();
      const moteCount = level >= 3 ? 2 : 1;
      for (let m = 0; m < moteCount; m++) {
        const u = (t * (1.2 + level * 0.15) + m * 0.5) % 1;
        g.fillColor = new Color(hiColor.r, hiColor.g, hiColor.b, Math.round(Math.sin(u * Math.PI) * 220));
        g.circle(0, -17 + u * (cy + 7), 1.9 + charge * 0.7);
        g.fill();
      }
    }

    // Lv.2+: converging ground lattice lines around the stepped pedestal
    if (cfg.idle.groundLink) {
      const linkAlpha = Math.round(62 + charge * 150 + recoilFlash * 80);
      g.strokeColor = new Color(elColor.r, elColor.g, elColor.b, linkAlpha);
      g.lineWidth = 1.3 + charge * 1.1;
      g.moveTo(-16, -24);
      g.lineTo(0, -31);
      g.lineTo(16, -24);
      g.lineTo(0, -16);
      g.lineTo(-16, -24);
      g.stroke();
    }

    const drawArcSeg = (rx: number, ry: number, startRad: number, spanRad: number, steps: number) => {
      g.moveTo(Math.cos(startRad) * rx, cy + Math.sin(startRad) * ry);
      for (let i = 1; i <= steps; i++) {
        const ang = startRad + (spanRad * i) / steps;
        g.lineTo(Math.cos(ang) * rx, cy + Math.sin(ang) * ry);
      }
      g.stroke();
    };

    // Lv.2+: single rotating elemental ring; Lv.3+: dual counter-rotating segmented energy rings (Prism-parity!)
    if (cfg.idle.ringCount >= 1) {
      const outerRx = 22 + level * 0.8;
      const outerRy = 8.4;
      const outerRot = t * (cfg.idle.ringSpeed + charge * 3.4);
      g.strokeColor = new Color(elColor.r, elColor.g, elColor.b, Math.round(125 + pulse * 50 + charge * 65));
      g.lineWidth = 2.0;
      for (let k = 0; k < 3; k++) {
        drawArcSeg(outerRx, outerRy, outerRot + k * ((Math.PI * 2) / 3), (82 * Math.PI) / 180, 8);
      }
    }
    if (cfg.idle.ringCount >= 2) {
      const innerScale = 1 - charge * 0.34;
      const innerRx = 14.8 * innerScale;
      const innerRy = 5.8 * innerScale;
      const innerRot = -t * (cfg.idle.ringSpeed * 1.35 + charge * 4.0);
      g.strokeColor = new Color(hiColor.r, hiColor.g, hiColor.b, Math.round(150 + charge * 85 + recoilFlash * 60));
      g.lineWidth = 1.6;
      for (let k = 0; k < 2; k++) {
        drawArcSeg(innerRx, innerRy, innerRot + k * Math.PI, (110 * Math.PI) / 180, 10);
      }
    }

    // Lv.4+: crackling elemental energy arcs around the upper crown
    if (cfg.idle.arcFlash && (Math.floor(t * 6) % 3 === 0 || charge > 0.1)) {
      const step = Math.floor(t * 10);
      const a0 = ((step * 83) % 628) / 100;
      const a1 = a0 + 1.9;
      g.strokeColor = new Color(hiColor.r, hiColor.g, hiColor.b, 205);
      g.lineWidth = 1.5;
      g.moveTo(Math.cos(a0) * 16, cy + Math.sin(a0) * 8);
      g.lineTo(Math.cos(a0 + 0.8) * 7, cy + Math.sin(a0 + 0.8) * 4);
      g.lineTo(Math.cos(a1) * 16, cy + Math.sin(a1) * 8);
      g.stroke();
    }

    // Lv.3 (2 satellites) -> Lv.4 (3) -> Lv.5 (4) orbiting elemental prism-shards with charge filaments
    const satCount = cfg.idle.satelliteCount;
    if (satCount > 0) {
      const mirrorRx = 19.5 * (1 - charge * 0.28);
      const mirrorRy = 7.8 * (1 - charge * 0.28);
      const mirrorRot = t * (2.1 + charge * 3.0);
      const linkSats = charge > 0.05 || recoilFlash > 0 || level >= 5;
      for (let i = 0; i < satCount; i++) {
        const a = mirrorRot + i * ((Math.PI * 2) / satCount);
        const nx = Math.cos(a) * mirrorRx;
        const ny = cy + Math.sin(a) * mirrorRy;
        if (linkSats) {
          g.strokeColor = new Color(elColor.r, elColor.g, elColor.b, Math.round(120 + charge * 110 + recoilFlash * 95));
          g.lineWidth = 1.2 + charge * 1.1;
          g.moveTo(nx, ny);
          g.lineTo(0, cy);
          g.stroke();
        }
        g.fillColor = new Color(hiColor.r, hiColor.g, hiColor.b, 235);
        g.moveTo(nx, ny + 3.6);
        g.lineTo(nx + 2.9, ny);
        g.lineTo(nx, ny - 3.6);
        g.lineTo(nx - 2.9, ny);
        g.close();
        g.fill();
      }
    }

    // Core aura bloom & Lv.2+ optical star flare + firing shock-ripple
    const coreRad = (8.4 + level * 0.9) * (1 - charge * 0.14);
    g.fillColor = new Color(
      elColor.r,
      elColor.g,
      elColor.b,
      Math.round(Math.min(220, cfg.idle.auraAlpha * 0.85 + pulse * 26 + charge * 85 + recoilFlash * 85)),
    );
    g.circle(0, cy, coreRad * (1.42 + recoilFlash * 0.42));
    g.fill();

    if (level >= 2 || charge > 0.05 || recoilFlash > 0) {
      const flareLen = 7.5 + level * 1.7 + charge * 11 + recoilFlash * 15;
      g.strokeColor = new Color(hiColor.r, hiColor.g, hiColor.b, Math.round(140 + pulse * 55 + charge * 60));
      g.lineWidth = 1.5 + charge * 1.0;
      g.moveTo(-flareLen, cy);
      g.lineTo(flareLen, cy);
      g.moveTo(0, cy - flareLen * 0.85);
      g.lineTo(0, cy + flareLen * 0.85);
      g.stroke();
    }

    if (recoilFlash > 0) {
      const expand = 1 - recoilFlash;
      g.strokeColor = new Color(hiColor.r, hiColor.g, hiColor.b, Math.round(recoilFlash * 225));
      g.lineWidth = 2.4 * recoilFlash + 0.8;
      g.ellipse(0, cy, 12 + expand * 28, 5.5 + expand * 12);
      g.stroke();
    }

    // Element-specific signature motion around the tower body
    if (el === 'fire') {
      for (let i = 0; i < cfg.idle.sparkCount; i++) {
        const a = t * 2.8 + i * ((Math.PI * 2) / cfg.idle.sparkCount);
        const e = (t * 1.25 + i / cfg.idle.sparkCount) % 1;
        g.fillColor = new Color(255, 182, 74, Math.round((1 - e) * 220));
        g.circle(Math.cos(a) * 12, cy - 8 + e * 24, 1.8);
        g.fill();
      }
    } else if (el === 'ice') {
      if (cfg.idle.floatingCore) {
        const rot = t * 1.4;
        g.strokeColor = new Color(185, 244, 255, 155);
        g.lineWidth = 1.2;
        for (let k = 0; k < 3; k++) {
          const a = rot + k * (Math.PI / 3);
          g.moveTo(Math.cos(a) * 15, cy + Math.sin(a) * 6);
          g.lineTo(-Math.cos(a) * 15, cy - Math.sin(a) * 6);
        }
        g.stroke();
      }
      for (let k = 0; k < cfg.idle.sparkCount; k++) {
        const a = -t * 2.2 + k * ((Math.PI * 2) / cfg.idle.sparkCount);
        g.fillColor = new Color(220, 250, 255, 215);
        g.circle(Math.cos(a) * 15, cy + Math.sin(a) * 6, 1.8);
        g.fill();
      }
    } else if (el === 'electric') {
      // High-voltage arc snaps between the 3 copper Tesla coil tiers
      const step = Math.floor(t * 9);
      g.strokeColor = new Color(220, 248, 255, 225);
      g.lineWidth = 1.5;
      const coilYs = [-12, -3, 5];
      for (let k = 0; k < (level >= 3 ? 2 : 1); k++) {
        const cy0 = coilYs[(step + k) % coilYs.length];
        const side = ((step + k) % 2 ? 1 : -1) * 13;
        g.moveTo(side * 0.4, cy0 - 2);
        g.lineTo(side, cy0 + 4);
        g.lineTo(side * 0.5, cy0 + 9);
      }
      g.stroke();
    } else if (el === 'poison') {
      for (let k = 0; k < Math.min(4, cfg.idle.sparkCount); k++) {
        const bu = (t * 0.85 + k * 0.25) % 1;
        const bx = (k - 1.5) * 6;
        g.strokeColor = new Color(165, 255, 134, Math.round((1 - bu) * 215));
        g.lineWidth = 1.4;
        g.circle(bx, cy - 10 + bu * 22, 1.8 + bu * 2.0);
        g.stroke();
      }
    } else {
      for (let i = 0; i < cfg.idle.sparkCount; i++) {
        const a = t * 2.5 + i * ((Math.PI * 2) / cfg.idle.sparkCount);
        const inward = 1 - ((t * 1.15 + i / cfg.idle.sparkCount) % 1);
        g.fillColor = new Color(220, 155, 255, 220);
        g.circle(Math.cos(a) * (3 + inward * 13), cy + Math.sin(a) * (2.5 + inward * 8), 1.9);
        g.fill();
      }
    }

    // Lv.5: swirling elemental particles rising around the tower silhouette
    if (cfg.idle.groundSigil) {
      for (let i = 0; i < 6; i++) {
        const u = (t * 0.65 + i * (1 / 6)) % 1;
        const a = t * 1.8 + i * ((Math.PI * 2) / 6);
        g.fillColor = new Color(hiColor.r, hiColor.g, hiColor.b, Math.round(Math.sin(u * Math.PI) * 215));
        g.circle(Math.cos(a) * 22, -20 + u * 54, 1.9);
        g.fill();
      }
    }

    if (!hasLayeredArt) {
      g.fillColor = elColor;
      g.moveTo(0, cy + 10);
      g.lineTo(7, cy);
      g.lineTo(0, cy - 10);
      g.lineTo(-7, cy);
      g.close();
      g.fill();
    }
  }

  private drawSuperweaponIdle(
    g: Graphics,
    swType: SuperweaponType,
    cfg: TowerLevelVisualConfig,
    ready: boolean,
    cooldown: number,
    t: number,
    hasLayeredArt: boolean,
  ): void {
    if (!hasLayeredArt) {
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

    const coreY = swType === 'mind_control' ? 22 : swType === 'nuke' ? -10 : -13;
    const themeCol =
      swType === 'nuke'
        ? new Color(255, 148, 62, 255)
        : swType === 'mind_control'
          ? new Color(224, 128, 255, 255)
          : new Color(120, 240, 255, 255);

    const ringSpeed = ready ? cfg.idle.ringSpeed * 1.45 : cfg.idle.ringSpeed * 0.55;
    const drawArc = (rx: number, ry: number, startRad: number, spanRad: number) => {
      g.moveTo(Math.cos(startRad) * rx, coreY + Math.sin(startRad) * ry);
      for (let i = 1; i <= 8; i++) {
        const ang = startRad + (spanRad * i) / 8;
        g.lineTo(Math.cos(ang) * rx, coreY + Math.sin(ang) * ry);
      }
      g.stroke();
    };
    g.strokeColor = new Color(themeCol.r, themeCol.g, themeCol.b, ready ? 215 : 115);
    g.lineWidth = 1.8;
    for (let k = 0; k < 2; k++) drawArc(20, 8, t * ringSpeed + k * Math.PI, Math.PI * 0.65);
    if (cfg.idle.ringCount >= 2) {
      g.strokeColor = new Color(255, 232, 145, ready ? 220 : 105);
      g.lineWidth = 1.5;
      for (let k = 0; k < 2; k++) drawArc(13, 5.5, -t * ringSpeed * 1.3 + k * Math.PI, Math.PI * 0.65);
    }

    if (ready && cfg.idle.arcFlash) {
      for (let i = 0; i < Math.min(5, cfg.idle.sparkCount); i++) {
        const a = t * 3.4 + i * ((Math.PI * 2) / Math.min(5, cfg.idle.sparkCount));
        g.fillColor = new Color(255, 245, 200, 225);
        g.circle(Math.cos(a) * 18, coreY + Math.sin(a) * 7.5, 1.8);
        g.fill();
      }
    }

    if (ready && cfg.idle.beaconPillar) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 4.5);
      g.fillColor = new Color(themeCol.r, themeCol.g, themeCol.b, Math.round(52 + pulse * 36));
      g.fillRect(-5.5, coreY, 11, 78);
      g.fillColor = new Color(255, 248, 220, Math.round(95 + pulse * 55));
      g.fillRect(-1.8, coreY, 3.6, 82);
      g.strokeColor = new Color(themeCol.r, themeCol.g, themeCol.b, Math.round(145 + pulse * 60));
      g.lineWidth = 2.0;
      g.ellipse(0, coreY + 4, 22 + pulse * 4, 8.5 + pulse * 2);
      g.stroke();
    }

    if (swType === 'nuke') {
      const pulse = 0.5 + 0.5 * Math.sin(t * 5.2);
      g.fillColor = new Color(255, 125, 52, Math.round(ready ? 115 + pulse * 100 : 65));
      g.circle(0, coreY, 7 + pulse * 2.5);
      g.fill();
      for (let i = 0; i < 3; i++) {
        const u = (t * 0.9 + i * 0.33) % 1;
        g.fillColor = new Color(255, 196, 92, Math.round((1 - u) * 215));
        g.circle(Math.sin(t * 3 + i * 2) * 8, coreY - 2 + u * 22, 1.8);
        g.fill();
      }
    } else if (swType === 'mind_control') {
      const u1 = (t * 0.95) % 1;
      const u2 = (t * 0.95 + 0.5) % 1;
      for (const u of [u1, u2]) {
        g.strokeColor = new Color(224, 128, 255, Math.round((1 - u) * (ready ? 230 : 120)));
        g.lineWidth = 1.8;
        g.ellipse(0, coreY, 8 + u * 24, 4 + u * 10);
        g.stroke();
      }
    }

    if (ready) {
      const u = (t * 0.85) % 1;
      g.strokeColor = new Color(themeCol.r, themeCol.g, themeCol.b, Math.round((1 - u) * 210));
      g.lineWidth = 2.2;
      g.ellipse(0, -18, 20 + u * 26, 9 + u * 12);
      g.stroke();
    } else if (cooldown > 0) {
      g.fillColor = new Color(255, 152, 72, 175);
      g.circle(0, coreY, 3.6);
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
