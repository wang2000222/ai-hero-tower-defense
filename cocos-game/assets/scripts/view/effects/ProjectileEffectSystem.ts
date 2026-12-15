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
      const k = 18 / Math.max(1, Math.hypot(dx, dy));
      const tx = a.x - dx * k;
      const ty = a.y - dy * k;
      if (p.kind === 'cannon') {
        this.drawFireball(g, tx, ty, a.x, a.y, 6.2);
      } else if (p.kind === 'frost') {
        this.drawFrostLance(g, tx, ty, a.x, a.y, 5.0);
      } else {
        this.drawArrowBolt(g, tx, ty, a.x, a.y, p.colorHex, 4.4);
      }
    }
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

  /** Rolling fireball with wavy flame tongue trail and drifting ember sparks */
  private drawFireball(g: Graphics, tx: number, ty: number, hx: number, hy: number, size: number): void {
    const dx = hx - tx;
    const dy = hy - ty;
    const len = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;
    const wave = Math.sin(this.clock * 28 + hx * 0.1) * 3.2;

    // Outer molten flame ribbon
    g.strokeColor = new Color(255, 102, 28, 125);
    g.lineWidth = size * 2.1;
    g.moveTo(tx, ty);
    g.quadraticCurveTo((tx + hx) * 0.5 + nx * wave, (ty + hy) * 0.5 + ny * wave, hx, hy);
    g.stroke();

    // Inner bright gold flame tongue
    g.strokeColor = new Color(255, 206, 76, 220);
    g.lineWidth = size * 0.95;
    g.moveTo(tx + dx * 0.25, ty + dy * 0.25);
    g.quadraticCurveTo((tx + hx) * 0.5 - nx * wave * 0.5, (ty + hy) * 0.5 - ny * wave * 0.5, hx, hy);
    g.stroke();

    // Trailing sparks
    for (let i = 1; i <= 3; i++) {
      const s = i * 0.28;
      const sx = hx - dx * s + nx * Math.sin(this.clock * 22 + i * 2.1) * 4.2;
      const sy = hy - dy * s + ny * Math.cos(this.clock * 20 + i * 1.7) * 3.6;
      g.fillColor = new Color(255, 178, 62, 215 - i * 45);
      g.circle(sx, sy, Math.max(1.2, 2.8 - i * 0.5));
      g.fill();
    }

    // Blazing core
    g.fillColor = new Color(255, 118, 34, 170);
    g.circle(hx, hy, size * 1.45);
    g.fill();
    g.fillColor = new Color(255, 245, 185, 255);
    g.circle(hx, hy, size * 0.72);
    g.fill();
  }

  /** Faceted frost lance aligned to flight tangent with sparkling crystal shards */
  private drawFrostLance(g: Graphics, tx: number, ty: number, hx: number, hy: number, size: number): void {
    const dx = hx - tx;
    const dy = hy - ty;
    const len = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy;
    const ny = ux;

    // Cold vapor wake
    g.strokeColor = new Color(138, 228, 255, 105);
    g.lineWidth = size * 1.6;
    g.moveTo(tx, ty);
    g.lineTo(hx, hy);
    g.stroke();

    // Faceted elongated diamond ice shard
    g.fillColor = new Color(175, 244, 255, 245);
    g.moveTo(hx + ux * 8, hy + uy * 8);
    g.lineTo(hx - ux * 2 + nx * 4.5, hy - uy * 2 + ny * 4.5);
    g.lineTo(hx - ux * 13, hy - uy * 13);
    g.lineTo(hx - ux * 2 - nx * 4.5, hy - uy * 2 - ny * 4.5);
    g.close();
    g.fill();
    g.strokeColor = new Color(240, 252, 255, 255);
    g.lineWidth = 1.3;
    g.stroke();

    // Trailing frost crystals
    for (let i = 1; i <= 2; i++) {
      const cx = hx - ux * (10 + i * 8) + nx * (i === 1 ? 4 : -4);
      const cy = hy - uy * (10 + i * 8) + ny * (i === 1 ? 4 : -4);
      g.fillColor = new Color(210, 248, 255, 200);
      g.circle(cx, cy, 2.0);
      g.fill();
    }
  }

  /** Rate-limited jagged branching lightning bolt with blue-white glow & crisp white core */
  private drawBranchingLightning(g: Graphics, ax: number, ay: number, bx: number, by: number, color: string): void {
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;
    // Step jitter at ~12 Hz to keep crisp readability without epileptic flicker
    const tick = Math.floor(this.clock * 12);
    const segs = Math.max(3, Math.min(7, Math.round(len / 28)));
    const pts: Point2D[] = [{ x: ax, y: ay }];
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      const hash = Math.sin(tick * 13.7 + i * 5.3 + ax * 0.05) * Math.cos(i * 2.9 + by * 0.04);
      const offset = hash * 12;
      pts.push({ x: ax + dx * t + nx * offset, y: ay + dy * t + ny * offset });
    }
    pts.push({ x: bx, y: by });

    const strokePath = (w: number, col: Color) => {
      g.strokeColor = col;
      g.lineWidth = w;
      g.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
      g.stroke();
    };

    strokePath(9.0, hexToColor(color, 72));
    strokePath(4.2, new Color(138, 224, 255, 220));
    strokePath(1.8, new Color(255, 255, 255, 255));

    // Secondary forked micro-branch off midpoint
    if (pts.length >= 3) {
      const mid = pts[Math.floor(pts.length / 2)];
      const sign = (tick % 2 === 0 ? 1 : -1);
      const fx = mid.x + dx * 0.16 + nx * sign * 16;
      const fy = mid.y + dy * 0.16 + ny * sign * 16;
      g.strokeColor = new Color(175, 240, 255, 185);
      g.lineWidth = 1.6;
      g.moveTo(mid.x, mid.y);
      g.lineTo(fx, fy);
      g.stroke();
    }

    // Impact flash core
    g.fillColor = new Color(220, 250, 255, 210);
    g.circle(bx, by, 7.5);
    g.fill();
  }

  /** Glistening toxic acid globule with stretched droplet tail & rising green bubbles */
  private drawPoisonGlob(g: Graphics, tx: number, ty: number, hx: number, hy: number, size: number): void {
    const dx = hx - tx;
    const dy = hy - ty;
    g.strokeColor = new Color(96, 222, 82, 130);
    g.lineWidth = size * 1.4;
    g.moveTo(tx, ty);
    g.lineTo(hx, hy);
    g.stroke();

    // Trailing dripping toxic droplets
    for (let i = 1; i <= 3; i++) {
      const s = i * 0.3;
      const ox = Math.sin(this.clock * 14 + i * 2) * 3;
      g.fillColor = new Color(118, 240, 96, 200 - i * 40);
      g.circle(hx - dx * s + ox, hy - dy * s - i * 2, Math.max(1.4, size * 0.52 - i * 0.4));
      g.fill();
    }

    g.fillColor = new Color(72, 198, 66, 235);
    g.circle(hx, hy, size * 1.25);
    g.fill();
    g.fillColor = new Color(195, 255, 148, 245);
    g.circle(hx - 1.5, hy + 1.5, size * 0.48);
    g.fill();
  }

  /** Homing dark arcane orb with lagging violet afterimages and dark void core */
  private drawDarkOrb(g: Graphics, tx: number, ty: number, hx: number, hy: number, size: number): void {
    const dx = hx - tx;
    const dy = hy - ty;
    // 3 ghostly lagging afterimages
    for (let i = 3; i >= 1; i--) {
      const s = i * 0.32;
      g.fillColor = new Color(158, 76, 235, 135 - i * 32);
      g.circle(hx - dx * s, hy - dy * s, size * (1.15 - i * 0.2));
      g.fill();
    }
    // Outer violet halo + dark void center
    g.fillColor = new Color(196, 118, 255, 195);
    g.circle(hx, hy, size * 1.35);
    g.fill();
    g.fillColor = new Color(46, 16, 78, 245);
    g.circle(hx, hy, size * 0.72);
    g.fill();
    g.strokeColor = new Color(235, 190, 255, 230);
    g.lineWidth = 1.4;
    g.circle(hx, hy, size * 0.92);
    g.stroke();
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
