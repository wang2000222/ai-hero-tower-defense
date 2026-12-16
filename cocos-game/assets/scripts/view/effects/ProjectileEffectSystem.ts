import { Color, Graphics } from 'cc';
import { Point2D } from '../../config/GameTypes';
import { getTowerVisualConfig } from '../../config/TowerVisualConfig';
import { GameState } from '../../core/GameState';
import { hexToColor } from '../BattleRenderer';

export class ProjectileEffectSystem {
  private clock = 0;

  private classifyColor(hex: string, beam: boolean): 'fire' | 'ice' | 'electric' | 'poison' | 'dark' | 'arrow' {
    const c = hexToColor(hex);
    if (beam && c.b >= 200 && c.r < 190) return 'electric';
    if (c.g > 180 && c.r < 175 && c.b < 150) return 'poison';
    if (c.r > 150 && c.b > 175 && c.g < 165) return 'dark';
    if (c.b > 205 && c.g > 175 && c.r < 185) return 'ice';
    if (c.r > 215 && c.g >= 85 && c.g <= 205 && c.b < 130) return 'fire';
    return 'arrow';
  }

  public drawShots(
    g: Graphics,
    state: GameState,
    mapToScreen: (mx: number, my: number) => Point2D,
    mapScale: number,
  ): void {
    g.clear();
    this.clock = state.elapsedTime;

    for (const f of state.flights) {
      const a = mapToScreen(f.from.x, f.from.y);
      const b = mapToScreen(f.to.x, f.to.y - 13);
      const u = Math.max(0, Math.min(1, f.age / Math.max(0.01, f.duration)));
      const v = f.beam ? 0 : Math.max(0, u - 0.24);
      const y = (s: number) => a.y + (b.y - a.y) * s + 4 * f.arc * s * (1 - s) * mapScale;

      const curX = a.x + (b.x - a.x) * u;
      const curY = y(u);
      const tailX = a.x + (b.x - a.x) * v;
      const tailY = y(v);

      // Height-aware ground shadow for arcing projectiles
      if (f.arc > 6) {
        const arcH = 4 * f.arc * u * (1 - u);
        const shadowScale = Math.max(0.4, 1 - arcH / 180);
        const gy = a.y + (b.y - a.y) * u - 10;
        g.fillColor = new Color(18, 22, 18, Math.round(78 * shadowScale));
        g.ellipse(curX, gy, 6 * shadowScale, 2.8 * shadowScale);
        g.fill();
      }

      const style = this.classifyColor(f.color, f.beam);
      const mCfg = getTowerVisualConfig('matrix', f.level ?? 1);
      const pScale = mCfg.attack.projectileScale;

      if (mCfg.attack.helixTrail && style !== 'electric') {
        // Lv.4+ double-helix dual-strand spiral trail wrapping cleanly around the trajectory
        const txLen = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
        const nx = -(b.y - a.y) / txLen;
        const ny = (b.x - a.x) / txLen;
        const startS = Math.max(0, u - 0.3);
        const steps = 8;
        const col = hexToColor(f.color, 185);
        const hi = new Color(255, 248, 224, 205);
        for (const [sign, strokeC] of [[1, col], [-1, hi]] as const) {
          g.strokeColor = strokeC;
          g.lineWidth = sign > 0 ? 2.2 : 1.5;
          for (let sIdx = 0; sIdx <= steps; sIdx++) {
            const s = startS + ((u - startS) * sIdx) / steps;
            const px = a.x + (b.x - a.x) * s;
            const py = y(s);
            const phase = s * 18 + this.clock * 12;
            const amp = Math.sin(((s - startS) / Math.max(0.01, u - startS)) * Math.PI) * 5.2 * pScale;
            const sx = px + nx * Math.sin(phase) * sign * amp;
            const sy = py + ny * Math.sin(phase) * sign * amp;
            if (sIdx === 0) g.moveTo(sx, sy);
            else g.lineTo(sx, sy);
          }
          g.stroke();
        }
      }

      if (style === 'electric') {
        this.drawBranchingLightning(g, a.x, a.y, curX, curY, f.color);
      } else if (style === 'fire') {
        this.drawFireball(g, tailX, tailY, curX, curY, 5.4 * pScale);
      } else if (style === 'ice') {
        this.drawFrostLance(g, tailX, tailY, curX, curY, 4.8 * pScale);
      } else if (style === 'poison') {
        this.drawPoisonGlob(g, tailX, tailY, curX, curY, 4.8 * pScale);
      } else if (style === 'dark') {
        this.drawDarkOrb(g, tailX, tailY, curX, curY, 5.0 * pScale);
      } else {
        this.drawArrowBolt(g, tailX, tailY, curX, curY, f.color, 4.2 * pScale);
      }

      if (u < 0.36 && style !== 'electric') {
        g.strokeColor = hexToColor(f.color, mCfg.attack.novaBurst ? 235 : 195);
        g.lineWidth = mCfg.attack.novaBurst ? 2.4 : 1.8;
        g.circle(a.x, a.y, 4 + u * 16 * pScale);
        g.stroke();
      }
    }

    for (const p of state.projectiles) {
      const a = mapToScreen(p.x, p.y - 15);
      const b = mapToScreen(p.targetX, p.targetY - 15);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const k = 22 / Math.max(1, Math.hypot(dx, dy));
      const tx = a.x - dx * k;
      const ty = a.y - dy * k;
      if (p.kind === 'cannon') {
        // Claude 【燧火工匠】: blazing ember-spark projectile
        this.drawFireball(g, tx, ty, a.x, a.y, 6.0);
      } else if (p.kind === 'frost') {
        // Doubao 【霜铃术士】: frost-blue crystal orb with trailing ice shards
        this.drawFrostOrb(g, tx, ty, a.x, a.y, 5.4);
      } else if (p.kind === 'star') {
        // Gemini 【星轨技师】: astral-purple energy star-bolt with 4-point glint
        this.drawStarBolt(g, tx, ty, a.x, a.y, 5.2);
      } else {
        // DeepSeek 【奔雷斥候】 electric-blue spark trail or general bolt
        const c = hexToColor(p.colorHex);
        if (c.b >= 200 && c.r < 120) {
          this.drawElectricBolt(g, tx, ty, a.x, a.y, 4.6);
        } else {
          this.drawArrowBolt(g, tx, ty, a.x, a.y, p.colorHex, 4.4);
        }
      }
    }
  }

  /** DeepSeek electric-blue jagged spark trail projectile */
  private drawElectricBolt(g: Graphics, tx: number, ty: number, hx: number, hy: number, size: number): void {
    const dx = hx - tx;
    const dy = hy - ty;
    const len = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;
    const jit = Math.sin(this.clock * 26 + hx * 0.2) * 3.8;
    const mx = (tx + hx) * 0.5 + nx * jit;
    const my = (ty + hy) * 0.5 + ny * jit;

    g.strokeColor = new Color(36, 76, 178, 170);
    g.lineWidth = size * 1.45;
    g.moveTo(tx, ty);
    g.lineTo(mx, my);
    g.lineTo(hx, hy);
    g.stroke();

    g.strokeColor = new Color(84, 212, 255, 240);
    g.lineWidth = size * 0.72;
    g.moveTo(tx, ty);
    g.lineTo(mx, my);
    g.lineTo(hx, hy);
    g.stroke();

    g.strokeColor = new Color(255, 255, 255, 255);
    g.lineWidth = 1.6;
    g.moveTo(mx, my);
    g.lineTo(hx, hy);
    g.stroke();

    // 4-point electric head spark
    g.fillColor = new Color(225, 250, 255, 255);
    g.moveTo(hx, hy + size * 1.35);
    g.lineTo(hx + size * 0.42, hy);
    g.lineTo(hx, hy - size * 1.35);
    g.lineTo(hx - size * 0.42, hy);
    g.close();
    g.fill();
  }

  /** Gemini astral-purple star-bolt projectile with 4-point star head */
  private drawStarBolt(g: Graphics, tx: number, ty: number, hx: number, hy: number, size: number): void {
    g.strokeColor = new Color(76, 34, 152, 165);
    g.lineWidth = size * 1.6;
    g.moveTo(tx, ty);
    g.lineTo(hx, hy);
    g.stroke();

    g.strokeColor = new Color(188, 134, 255, 235);
    g.lineWidth = size * 0.75;
    g.moveTo(tx, ty);
    g.lineTo(hx, hy);
    g.stroke();

    // 4-point astral star crest
    const arm = size * 1.6;
    g.strokeColor = new Color(246, 234, 255, 255);
    g.lineWidth = 1.8;
    g.moveTo(hx - arm, hy);
    g.lineTo(hx + arm, hy);
    g.moveTo(hx, hy - arm);
    g.lineTo(hx, hy + arm);
    g.stroke();
    g.fillColor = new Color(255, 252, 255, 255);
    g.circle(hx, hy, size * 0.65);
    g.fill();
  }

  /** Doubao frost-blue crystal orb with crisp outer dark rim & ice sparkle tail */
  private drawFrostOrb(g: Graphics, tx: number, ty: number, hx: number, hy: number, size: number): void {
    g.strokeColor = new Color(46, 138, 212, 155);
    g.lineWidth = size * 1.5;
    g.moveTo(tx, ty);
    g.lineTo(hx, hy);
    g.stroke();
    g.strokeColor = new Color(195, 246, 255, 225);
    g.lineWidth = size * 0.65;
    g.moveTo((tx + hx) * 0.5, (ty + hy) * 0.5);
    g.lineTo(hx, hy);
    g.stroke();

    g.fillColor = new Color(34, 108, 168, 235);
    g.circle(hx, hy, size * 1.25);
    g.fill();
    g.fillColor = new Color(128, 232, 255, 245);
    g.circle(hx, hy, size * 0.92);
    g.fill();
    g.fillColor = new Color(255, 255, 255, 255);
    g.circle(hx - 1.2, hy + 1.2, size * 0.42);
    g.fill();
  }

  /** Directional arrow shaft + translucent tapered wind slipstream + crisp arrowhead */
  private drawArrowBolt(g: Graphics, tx: number, ty: number, hx: number, hy: number, color: string, size: number): void {
    const dx = hx - tx;
    const dy = hy - ty;
    const len = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;

    // Tapered air wind-streak behind arrow
    g.strokeColor = new Color(235, 248, 255, 110);
    g.lineWidth = size * 0.9;
    g.moveTo(tx - ux * 8, ty - uy * 8);
    g.lineTo(hx, hy);
    g.stroke();

    // Side slipstream wisps
    g.strokeColor = new Color(255, 255, 255, 78);
    g.lineWidth = 1.1;
    g.moveTo(tx + nx * 3.5, ty + ny * 3.5);
    g.lineTo(hx - ux * 4 + nx * 1.6, hy - uy * 4 + ny * 1.6);
    g.moveTo(tx - nx * 3.5, ty - ny * 3.5);
    g.lineTo(hx - ux * 4 - nx * 1.6, hy - uy * 4 - ny * 1.6);
    g.stroke();

    // Crisp arrow shaft
    g.strokeColor = hexToColor(color, 255);
    g.lineWidth = 2.4;
    g.moveTo(hx - ux * 14, hy - uy * 14);
    g.lineTo(hx, hy);
    g.stroke();

    // Sharp pointed metallic/glowing arrowhead
    g.fillColor = new Color(255, 252, 232, 255);
    g.moveTo(hx + ux * 5, hy + uy * 5);
    g.lineTo(hx - ux * 3 + nx * 3.2, hy - uy * 3 + ny * 3.2);
    g.lineTo(hx - ux * 3 - nx * 3.2, hy - uy * 3 - ny * 3.2);
    g.close();
    g.fill();
  }

  /** 3-layer high-contrast fireball: dark ember contour -> orange magma wave -> white-hot solar core */
  private drawFireball(g: Graphics, tx: number, ty: number, hx: number, hy: number, size: number): void {
    const dx = hx - tx;
    const dy = hy - ty;
    const len = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;
    const wave = Math.sin(this.clock * 28 + hx * 0.1) * 3.2;

    // Layer 1: Dark crimson backing ribbon
    g.strokeColor = new Color(118, 24, 10, 145);
    g.lineWidth = size * 2.5;
    g.moveTo(tx, ty);
    g.quadraticCurveTo((tx + hx) * 0.5 + nx * wave, (ty + hy) * 0.5 + ny * wave, hx, hy);
    g.stroke();

    // Layer 2: High-saturation magma ribbon
    g.strokeColor = new Color(255, 118, 28, 215);
    g.lineWidth = size * 1.45;
    g.moveTo(tx, ty);
    g.quadraticCurveTo((tx + hx) * 0.5 + nx * wave, (ty + hy) * 0.5 + ny * wave, hx, hy);
    g.stroke();

    // Layer 3: Razor white-gold core streak
    g.strokeColor = new Color(255, 246, 196, 250);
    g.lineWidth = size * 0.58;
    g.moveTo(tx + dx * 0.35, ty + dy * 0.35);
    g.quadraticCurveTo((tx + hx) * 0.5 - nx * wave * 0.4, (ty + hy) * 0.5 - ny * wave * 0.4, hx, hy);
    g.stroke();

    // Color-over-lifetime trailing embers (orange -> dark crimson)
    for (let i = 1; i <= 3; i++) {
      const s = i * 0.28;
      const sx = hx - dx * s + nx * Math.sin(this.clock * 22 + i * 2.1) * 4.2;
      const sy = hy - dy * s + ny * Math.cos(this.clock * 20 + i * 1.7) * 3.6;
      g.fillColor = i === 1 ? new Color(255, 206, 72, 235) : new Color(172, 42, 18, 215 - i * 40);
      g.fillRect(sx - 1.8, sy - 1.8, 3.6, 3.6);
    }

    // 3-layer blazing warhead
    g.fillColor = new Color(128, 26, 10, 195);
    g.circle(hx, hy, size * 1.65);
    g.fill();
    g.fillColor = new Color(255, 126, 34, 245);
    g.circle(hx, hy, size * 1.15);
    g.fill();
    g.fillColor = new Color(255, 252, 232, 255);
    g.circle(hx, hy, size * 0.62);
    g.fill();
  }

  /** 3-layer faceted frost lance with dark ice contour -> cyan trail -> razor white spine */
  private drawFrostLance(g: Graphics, tx: number, ty: number, hx: number, hy: number, size: number): void {
    const dx = hx - tx;
    const dy = hy - ty;
    const len = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;

    // Dark ice wake -> bright frost ribbon
    g.strokeColor = new Color(24, 88, 148, 140);
    g.lineWidth = size * 1.9;
    g.moveTo(tx, ty);
    g.lineTo(hx, hy);
    g.stroke();
    g.strokeColor = new Color(128, 232, 255, 215);
    g.lineWidth = size * 0.95;
    g.moveTo(tx + dx * 0.2, ty + dy * 0.2);
    g.lineTo(hx, hy);
    g.stroke();

    // Crisp diamond lance body
    g.fillColor = new Color(32, 114, 178, 235);
    g.moveTo(hx + ux * 9.5, hy + uy * 9.5);
    g.lineTo(hx - ux * 2 + nx * 5.2, hy - uy * 2 + ny * 5.2);
    g.lineTo(hx - ux * 14, hy - uy * 14);
    g.lineTo(hx - ux * 2 - nx * 5.2, hy - uy * 2 - ny * 5.2);
    g.close();
    g.fill();

    g.fillColor = new Color(165, 244, 255, 250);
    g.moveTo(hx + ux * 8, hy + uy * 8);
    g.lineTo(hx - ux * 2 + nx * 3.8, hy - uy * 2 + ny * 3.8);
    g.lineTo(hx - ux * 12, hy - uy * 12);
    g.lineTo(hx - ux * 2 - nx * 3.8, hy - uy * 2 - ny * 3.8);
    g.close();
    g.fill();

    // Pure white crisp central spine
    g.strokeColor = new Color(255, 255, 255, 255);
    g.lineWidth = 1.6;
    g.moveTo(hx - ux * 8, hy - uy * 8);
    g.lineTo(hx + ux * 6, hy + uy * 6);
    g.stroke();

    for (let i = 1; i <= 2; i++) {
      const cx = hx - ux * (10 + i * 8) + nx * (i === 1 ? 4 : -4);
      const cy = hy - uy * (10 + i * 8) + ny * (i === 1 ? 4 : -4);
      g.fillColor = new Color(224, 252, 255, 225);
      g.fillRect(cx - 1.5, cy - 1.5, 3, 3);
    }
  }

  /** High-frequency midpoint-displaced jagged branching lightning with 3-pass glow & 0.08s afterimage look */
  private drawBranchingLightning(g: Graphics, ax: number, ay: number, bx: number, by: number, color: string): void {
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;
    const tick = Math.floor(this.clock * 16);
    const segs = Math.max(4, Math.min(8, Math.round(len / 24)));
    const pts: Point2D[] = [{ x: ax, y: ay }];
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      const hash = Math.sin(tick * 17.3 + i * 6.1 + ax * 0.05) * Math.cos(i * 3.3 + by * 0.04);
      pts.push({ x: ax + dx * t + nx * hash * 15, y: ay + dy * t + ny * hash * 15 });
    }
    pts.push({ x: bx, y: by });

    const strokePath = (w: number, col: Color) => {
      g.strokeColor = col;
      g.lineWidth = w;
      g.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
      g.stroke();
    };

    // Pass 1: deep indigo halo, Pass 2: saturated electric cyan-blue, Pass 3: crisp pure white core
    strokePath(9.6, new Color(36, 42, 165, 130));
    strokePath(4.8, new Color(86, 198, 255, 235));
    strokePath(1.9, new Color(255, 255, 255, 255));

    // Twin forked sub-branches
    if (pts.length >= 4) {
      for (const bIdx of [Math.floor(pts.length * 0.35), Math.floor(pts.length * 0.65)]) {
        const mid = pts[bIdx];
        const sign = (bIdx + tick) % 2 === 0 ? 1 : -1;
        const fx = mid.x + dx * 0.16 + nx * sign * 18;
        const fy = mid.y + dy * 0.16 + ny * sign * 18;
        g.strokeColor = new Color(175, 240, 255, 200);
        g.lineWidth = 1.6;
        g.moveTo(mid.x, mid.y);
        g.lineTo(fx, fy);
        g.stroke();
      }
    }

    g.fillColor = new Color(92, 204, 255, 195);
    g.circle(bx, by, 8.5);
    g.fill();
    g.fillColor = new Color(255, 255, 255, 255);
    g.circle(bx, by, 4.2);
    g.fill();
  }

  /** 3-layer viscous toxic globule with dark outline -> neon green mantle -> specular white core */
  private drawPoisonGlob(g: Graphics, tx: number, ty: number, hx: number, hy: number, size: number): void {
    const dx = hx - tx;
    const dy = hy - ty;
    g.strokeColor = new Color(22, 86, 26, 150);
    g.lineWidth = size * 1.9;
    g.moveTo(tx, ty);
    g.lineTo(hx, hy);
    g.stroke();
    g.strokeColor = new Color(118, 244, 92, 220);
    g.lineWidth = size * 0.9;
    g.moveTo(tx + dx * 0.25, ty + dy * 0.25);
    g.lineTo(hx, hy);
    g.stroke();

    for (let i = 1; i <= 3; i++) {
      const s = i * 0.3;
      const ox = Math.sin(this.clock * 14 + i * 2) * 3;
      g.fillColor = new Color(148, 255, 108, 215 - i * 40);
      g.circle(hx - dx * s + ox, hy - dy * s - i * 2, Math.max(1.5, size * 0.56 - i * 0.4));
      g.fill();
    }

    g.fillColor = new Color(22, 92, 28, 240);
    g.circle(hx, hy, size * 1.42);
    g.fill();
    g.fillColor = new Color(102, 232, 84, 248);
    g.circle(hx, hy, size * 1.05);
    g.fill();
    g.fillColor = new Color(240, 255, 210, 255);
    g.circle(hx - 1.5, hy + 1.5, size * 0.46);
    g.fill();
  }

  /** Inverted Matrix-Dark singularity orb: pitch-black void core + razor magenta event horizon */
  private drawDarkOrb(g: Graphics, tx: number, ty: number, hx: number, hy: number, size: number): void {
    const dx = hx - tx;
    const dy = hy - ty;
    // Lagging purple-magenta gravitational afterimages
    for (let i = 3; i >= 1; i--) {
      const s = i * 0.32;
      g.fillColor = new Color(168, 48, 236, 155 - i * 35);
      g.circle(hx - dx * s, hy - dy * s, size * (1.22 - i * 0.2));
      g.fill();
    }
    // Outer deep violet backing -> ultra-bright magenta event horizon -> pitch-black singularity core
    g.fillColor = new Color(92, 18, 148, 215);
    g.circle(hx, hy, size * 1.55);
    g.fill();
    g.strokeColor = new Color(255, 86, 224, 255);
    g.lineWidth = 2.2;
    g.circle(hx, hy, size * 1.08);
    g.stroke();
    g.fillColor = new Color(8, 3, 14, 255);
    g.circle(hx, hy, size * 0.84);
    g.fill();
  }

  /**
   * 7-layer Dynamic Prism Laser Beam:
   * - Main laser thickness, glow intensity, core brightness & impact shockwave scale dynamically
   *   with distributed `power` (K=1 full-network focus = thickest/brightest; larger K = sleeker beam).
   * - Idle support towers emit thinner focused cyan energy-feed beams into their nearest active shooter.
   */
  public drawPrismLaser(
    g: Graphics,
    a: Point2D,
    b: Point2D,
    feeders: Point2D[],
    power: number,
    fade: number,
    t: number,
    color: Color,
    level: number = 1,
  ): void {
    const pCfg = getTowerVisualConfig('prism', level);
    const white = new Color(255, 252, 244, 255);
    const supportCyan = new Color(92, 236, 255, 255);
    const pClamped = Math.max(0.7, Math.min(6, power || 1));
    const intensity = Math.max(0.72, Math.min(1.35, 0.72 + (pClamped - 1) * 0.21));
    const ink = (alpha: number, c = color) =>
      new Color(c.r, c.g, c.b, Math.min(255, Math.round(alpha * fade * intensity)));
    const line = (p0: Point2D, p1: Point2D, w: number, c: Color) => {
      g.strokeColor = c;
      g.lineWidth = w;
      g.moveTo(p0.x, p0.y);
      g.lineTo(p1.x, p1.y);
      g.stroke();
    };

    // Thin support-tower energy-transfer beams flowing into this active shooter
    for (let i = 0; i < feeders.length; i++) {
      const f = feeders[i];
      line(f, a, 3.6, new Color(supportCyan.r, supportCyan.g, supportCyan.b, Math.round(92 * fade)));
      line(f, a, 1.4, new Color(230, 252, 255, Math.round(220 * fade)));
      const p = Math.min(1, t * 2.8);
      g.fillColor = new Color(235, 255, 255, Math.round(245 * fade));
      g.circle(f.x + (a.x - f.x) * p, f.y + (a.y - f.y) * p, 3.0);
      g.fill();
    }

    // Main laser thickness combines network power (N/K) and tower level bonus
    const width = 4.2 + pClamped * 2.9 + pCfg.attack.beamWidthBonus;
    const outerGlowW = width + 7 + pClamped * 2.4;
    // 1. Translucent outer glow + electric-cyan plasma sheath
    line(a, b, outerGlowW, ink(42 + Math.min(48, pClamped * 10)));
    line(a, b, width + 4.4, ink(72, supportCyan));
    // 2. Colored beam mantle
    line(a, b, width + 1.6, ink(196));
    // 2b. Lv.5 chromatic spectral flanking edges around white core
    if (pCfg.attack.chromaticEdge) {
      const len = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
      const nx = -(b.y - a.y) / len;
      const ny = (b.x - a.x) / len;
      const off = width * 0.42;
      line(
        { x: a.x + nx * off, y: a.y + ny * off },
        { x: b.x + nx * off, y: b.y + ny * off },
        1.8,
        ink(210, new Color(84, 240, 255, 255)),
      );
      line(
        { x: a.x - nx * off, y: a.y - ny * off },
        { x: b.x - nx * off, y: b.y - ny * off },
        1.8,
        ink(210, new Color(255, 195, 115, 255)),
      );
    }
    // 3. Hot incandescent core
    line(a, b, Math.max(2.0, width * 0.45), new Color(255, 254, 246, Math.round(255 * fade)));

    // 4. Muzzle optical star flare + twin concentric diffraction rings
    const flareR = 11 + pClamped * 3.8 + pCfg.attack.beamWidthBonus * 1.4;
    g.strokeColor = new Color(220, 254, 255, Math.round(240 * fade));
    g.lineWidth = 2.0;
    g.moveTo(a.x - flareR, a.y);
    g.lineTo(a.x + flareR, a.y);
    g.moveTo(a.x, a.y - flareR);
    g.lineTo(a.x, a.y + flareR);
    g.stroke();

    g.strokeColor = ink(225, supportCyan);
    g.lineWidth = 1.8 + Math.min(2.4, pClamped * 0.45);
    g.circle(a.x, a.y, 5 + (10 + pClamped * 3.2) * t);
    g.stroke();
    g.strokeColor = new Color(240, 255, 255, Math.round(210 * fade));
    g.lineWidth = 1.3;
    g.circle(a.x, a.y, 3 + (6 + pClamped * 2.0) * t);
    g.stroke();

    // 5. Impact shock ring (+ Lv.5 prism refraction afterglow rays fanning behind impact)
    g.strokeColor = new Color(255, 252, 240, Math.round(230 * fade));
    g.lineWidth = 1.8 + Math.min(2.6, pClamped * 0.45);
    g.circle(b.x, b.y, 4 + (16 + pClamped * 5.0) * t);
    g.stroke();
    if (pCfg.attack.refractionGlow) {
      const baseAng = Math.atan2(b.y - a.y, b.x - a.x);
      for (const delta of [-0.42, 0, 0.42]) {
        const rayLen = (24 + pClamped * 6) * (0.4 + 0.6 * t);
        const rx = b.x + Math.cos(baseAng + delta) * rayLen;
        const ry = b.y + Math.sin(baseAng + delta) * rayLen;
        line(b, { x: rx, y: ry }, 2.2, ink(195, delta === 0 ? white : supportCyan));
      }
    }

    // 6. Directional impact sparks
    const sparkCount = pClamped >= 2.5 ? 8 : 5;
    for (let i = 0; i < sparkCount; i++) {
      const ang = i * ((Math.PI * 2) / sparkCount) + 0.4;
      const dist = (18 + pClamped * 4.5) * t;
      const sx = b.x + Math.cos(ang) * dist;
      const sy = b.y + Math.sin(ang) * dist;
      g.fillColor = ink(230, i % 2 === 0 ? white : color);
      g.circle(sx, sy, (1.8 + Math.min(2.0, pClamped * 0.35)) * fade + 0.5);
      g.fill();
    }
  }
}
