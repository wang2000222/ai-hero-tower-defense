import { Color, Graphics, Node } from 'cc';
import { createUINode } from './UiNodeUtils';

export type AmbientTheme = 'home' | 'forest' | 'frost' | 'volcano' | 'void';

interface BirdEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  flapSpeed: number;
  phase: number;
  tint: Color;
}

interface ButterflyEntity {
  anchorX: number;
  anchorY: number;
  radiusX: number;
  radiusY: number;
  speed: number;
  phase: number;
  size: number;
  wingColor: Color;
}

interface FireflyEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  phase: number;
  blinkSpeed: number;
  color: Color;
  bounds?: { minX: number; maxX: number; minY: number; maxY: number };
}

interface DriftEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  sway: number;
  color: Color;
}

interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

/**
 * Lightweight, single-Graphics procedural ambient life renderer tailored to each
 * world/background theme (birds, butterflies, fireflies, leaves, waterfall mist,
 * snowflakes, lava embers, cave bats, shooting stars & arcane wisps).
 */
export class AmbientLifeLayer {
  public readonly node: Node;
  private readonly gfx: Graphics;
  private theme: AmbientTheme;
  private elapsed = 0;

  private birds: BirdEntity[] = [];
  private butterflies: ButterflyEntity[] = [];
  private fireflies: FireflyEntity[] = [];
  private drifts: DriftEntity[] = [];
  private shootingStars: ShootingStar[] = [];
  private nextStarTimer = 1.6;

  constructor(parent: Node, theme: AmbientTheme, name = 'AmbientLifeLayer') {
    this.node = createUINode(name, 720, 1280);
    this.gfx = this.node.addComponent(Graphics);
    parent.addChild(this.node);
    this.theme = theme;
    this.populateForTheme(theme);
  }

  public setTheme(theme: AmbientTheme): void {
    if (this.theme === theme) return;
    this.theme = theme;
    this.populateForTheme(theme);
  }

  private rand(min: number, max: number): number {
    return min + Math.random() * (max - min);
  }

  private populateForTheme(theme: AmbientTheme): void {
    this.birds = [];
    this.butterflies = [];
    this.fireflies = [];
    this.drifts = [];
    this.shootingStars = [];
    this.nextStarTimer = this.rand(1.4, 3.2);

    if (theme === 'home') {
      // Soaring sky birds across upper clouds
      for (let i = 0; i < 5; i++) {
        const dir = i % 2 === 0 ? 1 : -1;
        this.birds.push({
          x: this.rand(-340, 340),
          y: this.rand(250, 560),
          vx: dir * this.rand(22, 42),
          vy: this.rand(-3, 4),
          size: this.rand(7, 11.5),
          flapSpeed: this.rand(5.2, 7.6),
          phase: this.rand(0, Math.PI * 2),
          tint: new Color(46, 62, 88, 195),
        });
      }
      // Meadow butterflies fluttering around the sunlit castle courtyard
      const bColors = [
        new Color(255, 222, 95, 230),
        new Color(145, 224, 255, 225),
        new Color(255, 178, 196, 220),
      ];
      for (let i = 0; i < 4; i++) {
        this.butterflies.push({
          anchorX: this.rand(-240, 240),
          anchorY: this.rand(-470, -140),
          radiusX: this.rand(36, 74),
          radiusY: this.rand(22, 46),
          speed: this.rand(0.75, 1.35),
          phase: this.rand(0, Math.PI * 2),
          size: this.rand(4.5, 6.5),
          wingColor: bColors[i % bColors.length],
        });
      }
      // Warm golden sun-motes & fireflies
      for (let i = 0; i < 18; i++) {
        this.fireflies.push({
          x: this.rand(-330, 330),
          y: this.rand(-560, 420),
          vx: this.rand(-8, 8),
          vy: this.rand(8, 22),
          radius: this.rand(1.8, 3.2),
          phase: this.rand(0, Math.PI * 2),
          blinkSpeed: this.rand(2.0, 3.8),
          color: new Color(255, 236, 152, 255),
        });
      }
      // Gentle drifting flower petals
      for (let i = 0; i < 8; i++) {
        this.drifts.push({
          x: this.rand(-340, 340),
          y: this.rand(-500, 560),
          vx: this.rand(10, 24),
          vy: this.rand(-26, -14),
          size: this.rand(3.2, 5.2),
          phase: this.rand(0, Math.PI * 2),
          sway: this.rand(10, 22),
          color: i % 2 === 0 ? new Color(255, 224, 232, 185) : new Color(255, 245, 196, 180),
        });
      }
      return;
    }

    if (theme === 'forest') {
      // Forest birds gliding over mountain valley & canopy
      for (let i = 0; i < 4; i++) {
        const dir = i % 2 === 0 ? 1 : -1;
        this.birds.push({
          x: this.rand(-330, 330),
          y: this.rand(260, 540),
          vx: dir * this.rand(24, 40),
          vy: this.rand(-3, 3),
          size: this.rand(6.5, 10),
          flapSpeed: this.rand(5.5, 7.8),
          phase: this.rand(0, Math.PI * 2),
          tint: new Color(36, 54, 48, 200),
        });
      }
      // Woodland butterflies near mushroom glade & lower meadow
      for (let i = 0; i < 3; i++) {
        this.butterflies.push({
          anchorX: this.rand(-220, 120),
          anchorY: this.rand(-360, 60),
          radiusX: this.rand(30, 62),
          radiusY: this.rand(18, 36),
          speed: this.rand(0.8, 1.3),
          phase: this.rand(0, Math.PI * 2),
          size: this.rand(4.2, 5.8),
          wingColor: i === 0 ? new Color(255, 218, 92, 225) : new Color(160, 242, 190, 220),
        });
      }
      // Forest fireflies glowing softly across woods
      for (let i = 0; i < 16; i++) {
        this.fireflies.push({
          x: this.rand(-320, 320),
          y: this.rand(-460, 260),
          vx: this.rand(-10, 10),
          vy: this.rand(5, 14),
          radius: this.rand(2.0, 3.3),
          phase: this.rand(0, Math.PI * 2),
          blinkSpeed: this.rand(2.2, 4.2),
          color: i % 3 === 0 ? new Color(175, 255, 145, 255) : new Color(255, 232, 120, 255),
        });
      }
      // Waterfall mist sparkles near the right-side stone bridge & waterfall
      for (let i = 0; i < 10; i++) {
        this.fireflies.push({
          x: this.rand(150, 290),
          y: this.rand(-230, -55),
          vx: this.rand(-6, 6),
          vy: this.rand(12, 26),
          radius: this.rand(1.8, 3.6),
          phase: this.rand(0, Math.PI * 2),
          blinkSpeed: this.rand(2.6, 4.5),
          color: new Color(220, 248, 255, 220),
          bounds: { minX: 135, maxX: 305, minY: -240, maxY: -35 },
        });
      }
      // Goblin camp bonfire embers (upper-right warcamp)
      for (let i = 0; i < 7; i++) {
        this.fireflies.push({
          x: this.rand(135, 255),
          y: this.rand(210, 355),
          vx: this.rand(-5, 8),
          vy: this.rand(16, 32),
          radius: this.rand(1.6, 2.8),
          phase: this.rand(0, Math.PI * 2),
          blinkSpeed: this.rand(4.0, 6.5),
          color: new Color(255, 138, 62, 240),
          bounds: { minX: 120, maxX: 270, minY: 205, maxY: 385 },
        });
      }
      // Drifting green/autumn forest leaves
      for (let i = 0; i < 9; i++) {
        this.drifts.push({
          x: this.rand(-330, 330),
          y: this.rand(-480, 560),
          vx: this.rand(8, 22),
          vy: this.rand(-28, -14),
          size: this.rand(3.8, 6.0),
          phase: this.rand(0, Math.PI * 2),
          sway: this.rand(14, 26),
          color: i % 3 === 0 ? new Color(230, 190, 82, 185) : new Color(118, 206, 98, 185),
        });
      }
      return;
    }

    if (theme === 'frost') {
      // Snowy owls gliding across frosty sky
      for (let i = 0; i < 3; i++) {
        const dir = i % 2 === 0 ? 1 : -1;
        this.birds.push({
          x: this.rand(-320, 320),
          y: this.rand(160, 520),
          vx: dir * this.rand(20, 34),
          vy: this.rand(-2, 2),
          size: this.rand(8, 12),
          flapSpeed: this.rand(3.8, 5.2),
          phase: this.rand(0, Math.PI * 2),
          tint: new Color(224, 246, 255, 210),
        });
      }
      // Drifting snowflakes
      for (let i = 0; i < 28; i++) {
        this.drifts.push({
          x: this.rand(-350, 350),
          y: this.rand(-600, 620),
          vx: this.rand(-18, -6),
          vy: this.rand(-42, -18),
          size: this.rand(2.0, 4.6),
          phase: this.rand(0, Math.PI * 2),
          sway: this.rand(12, 24),
          color: new Color(225, 246, 255, 210),
        });
      }
      // Shimmering cyan frost sparkles
      for (let i = 0; i < 12; i++) {
        this.fireflies.push({
          x: this.rand(-300, 300),
          y: this.rand(-420, 460),
          vx: this.rand(-6, 6),
          vy: this.rand(4, 14),
          radius: this.rand(1.8, 3.0),
          phase: this.rand(0, Math.PI * 2),
          blinkSpeed: this.rand(2.4, 4.2),
          color: new Color(120, 232, 255, 255),
        });
      }
      return;
    }

    if (theme === 'volcano') {
      // Dark volcanic bats flapping through warm smoke
      for (let i = 0; i < 3; i++) {
        const dir = i % 2 === 0 ? 1 : -1;
        this.birds.push({
          x: this.rand(-320, 320),
          y: this.rand(140, 480),
          vx: dir * this.rand(30, 48),
          vy: this.rand(-5, 5),
          size: this.rand(7.5, 11),
          flapSpeed: this.rand(8.0, 10.5),
          phase: this.rand(0, Math.PI * 2),
          tint: new Color(56, 22, 20, 215),
        });
      }
      // Rising glowing lava embers
      for (let i = 0; i < 28; i++) {
        this.fireflies.push({
          x: this.rand(-340, 340),
          y: this.rand(-620, 560),
          vx: this.rand(-12, 16),
          vy: this.rand(28, 64),
          radius: this.rand(1.8, 3.6),
          phase: this.rand(0, Math.PI * 2),
          blinkSpeed: this.rand(3.8, 6.8),
          color: i % 2 === 0 ? new Color(255, 130, 48, 255) : new Color(255, 214, 92, 255),
        });
      }
      // Falling dark volcanic ash flakes
      for (let i = 0; i < 10; i++) {
        this.drifts.push({
          x: this.rand(-340, 340),
          y: this.rand(-560, 600),
          vx: this.rand(-10, 14),
          vy: this.rand(-22, -10),
          size: this.rand(2.5, 4.2),
          phase: this.rand(0, Math.PI * 2),
          sway: this.rand(12, 20),
          color: new Color(110, 86, 80, 150),
        });
      }
      return;
    }

    // 'void': Astral stardust, arcane wisps & shooting stars
    for (let i = 0; i < 24; i++) {
      this.fireflies.push({
        x: this.rand(-340, 340),
        y: this.rand(-600, 600),
        vx: this.rand(-8, 8),
        vy: this.rand(6, 18),
        radius: this.rand(1.8, 3.4),
        phase: this.rand(0, Math.PI * 2),
        blinkSpeed: this.rand(1.8, 3.6),
        color: i % 2 === 0 ? new Color(206, 154, 255, 255) : new Color(138, 224, 255, 255),
      });
    }
    // Orbiting arcane moths/wisps
    for (let i = 0; i < 4; i++) {
      this.butterflies.push({
        anchorX: this.rand(-210, 210),
        anchorY: this.rand(-160, 380),
        radiusX: this.rand(42, 86),
        radiusY: this.rand(26, 52),
        speed: this.rand(0.65, 1.15),
        phase: this.rand(0, Math.PI * 2),
        size: this.rand(4.5, 6.8),
        wingColor: i % 2 === 0 ? new Color(214, 160, 255, 230) : new Color(130, 238, 255, 230),
      });
    }
  }

  public tick(dt: number): void {
    if (!this.gfx.isValid) return;
    const step = Math.min(0.05, dt);
    this.elapsed += step;

    const g = this.gfx;
    g.clear();

    // 1. Update & draw glowing fireflies / embers / mist / stardust
    for (const f of this.fireflies) {
      f.x += (f.vx + Math.sin(this.elapsed * 1.5 + f.phase) * 9) * step;
      f.y += f.vy * step;
      const b = f.bounds;
      if (b) {
        if (f.y > b.maxY) {
          f.y = b.minY;
          f.x = this.rand(b.minX, b.maxX);
        }
        if (f.x < b.minX) f.x = b.maxX;
        if (f.x > b.maxX) f.x = b.minX;
      } else {
        if (f.y > 650) {
          f.y = -650;
          f.x = this.rand(-340, 340);
        }
        if (f.x < -365) f.x = 365;
        if (f.x > 365) f.x = -365;
      }

      const pulse = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(this.elapsed * f.blinkSpeed + f.phase));
      const c = f.color;
      // Soft outer halo
      g.fillColor = new Color(c.r, c.g, c.b, Math.round(75 * pulse));
      g.circle(f.x, f.y, f.radius * 2.4);
      g.fill();
      // Bright core
      g.fillColor = new Color(
        Math.min(255, c.r + 35),
        Math.min(255, c.g + 35),
        Math.min(255, c.b + 35),
        Math.round(230 * pulse),
      );
      g.circle(f.x, f.y, f.radius);
      g.fill();
    }

    // 2. Update & draw drifting petals / leaves / snowflakes / ash
    for (const d of this.drifts) {
      d.x += (d.vx + Math.sin(this.elapsed * 1.8 + d.phase) * d.sway) * step;
      d.y += d.vy * step;
      if (d.y < -650) {
        d.y = 650;
        d.x = this.rand(-340, 340);
      }
      if (d.x > 370) d.x = -370;
      if (d.x < -370) d.x = 370;

      g.fillColor = d.color;
      if (this.theme === 'frost') {
        g.circle(d.x, d.y, d.size);
        g.fill();
      } else {
        const tilt = Math.sin(this.elapsed * 3.0 + d.phase);
        const rx = d.size * (0.65 + 0.35 * Math.abs(tilt));
        const ry = d.size * 0.48;
        g.ellipse(d.x, d.y, rx, ry);
        g.fill();
      }
    }

    // 3. Update & draw flapping butterflies / arcane wisps
    for (const bf of this.butterflies) {
      const ang = this.elapsed * bf.speed + bf.phase;
      const x = bf.anchorX + Math.sin(ang) * bf.radiusX;
      const y = bf.anchorY + Math.sin(ang * 2) * bf.radiusY * 0.5;
      const wingSpan = 0.3 + 0.7 * Math.abs(Math.sin(this.elapsed * 12 + bf.phase));
      const s = bf.size;
      const c = bf.wingColor;

      if (this.theme === 'void') {
        g.fillColor = new Color(c.r, c.g, c.b, 55);
        g.circle(x, y, s * 2.2);
        g.fill();
      }
      g.fillColor = c;
      // Left & right fluttering wings
      g.ellipse(x - s * 0.75 * wingSpan, y + 1, s * 0.85 * wingSpan, s * 0.65);
      g.fill();
      g.ellipse(x + s * 0.75 * wingSpan, y + 1, s * 0.85 * wingSpan, s * 0.65);
      g.fill();
      // Tiny dark body
      g.fillColor = new Color(40, 28, 22, 200);
      g.ellipse(x, y, 1.3, s * 0.55);
      g.fill();
    }

    // 4. Update & draw soaring birds / snowy owls / volcanic bats
    for (const b of this.birds) {
      b.x += b.vx * step;
      b.y += (b.vy + Math.sin(this.elapsed * 1.2 + b.phase) * 5) * step;
      if (b.vx > 0 && b.x > 395) {
        b.x = -395;
        b.y = this.rand(180, 560);
      } else if (b.vx < 0 && b.x < -395) {
        b.x = 395;
        b.y = this.rand(180, 560);
      }

      const flap = Math.sin(this.elapsed * b.flapSpeed + b.phase);
      const wingY = flap * b.size * 0.65;
      const s = b.size;
      g.lineWidth = Math.max(1.8, s * 0.22);
      g.strokeColor = b.tint;
      // Graceful curved V-wing gull silhouette
      g.moveTo(b.x - s * 1.25, b.y + wingY);
      g.quadraticCurveTo(b.x - s * 0.5, b.y + Math.abs(wingY) * 0.45 + 2, b.x, b.y);
      g.quadraticCurveTo(b.x + s * 0.5, b.y + Math.abs(wingY) * 0.45 + 2, b.x + s * 1.25, b.y + wingY);
      g.stroke();
    }

    // 5. Shooting stars for the Astral Void world
    if (this.theme === 'void') {
      this.nextStarTimer -= step;
      if (this.nextStarTimer <= 0) {
        this.nextStarTimer = this.rand(2.0, 4.4);
        this.shootingStars.push({
          x: this.rand(-260, 320),
          y: this.rand(220, 580),
          vx: -this.rand(240, 360),
          vy: -this.rand(140, 220),
          life: 0,
          maxLife: this.rand(0.55, 0.9),
        });
      }
      for (const st of this.shootingStars) {
        st.life += step;
        st.x += st.vx * step;
        st.y += st.vy * step;
        const alpha = Math.max(0, 1 - st.life / st.maxLife);
        g.lineWidth = 2.2;
        g.strokeColor = new Color(215, 240, 255, Math.round(220 * alpha));
        g.moveTo(st.x, st.y);
        g.lineTo(st.x - st.vx * 0.14, st.y - st.vy * 0.14);
        g.stroke();
        g.fillColor = new Color(255, 255, 255, Math.round(240 * alpha));
        g.circle(st.x, st.y, 2.6);
        g.fill();
      }
      this.shootingStars = this.shootingStars.filter((s) => s.life < s.maxLife);
    }
  }
}
