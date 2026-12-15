import { Color, Graphics } from 'cc';
import { ElementType, Point2D } from '../../config/GameTypes';
import { LandscapeLife } from '../LandscapeLife';
import { scenes } from '../SceneData';

export type TerrainSurface = 'water' | 'grass' | 'dirt' | 'snow';

interface EnvEffect {
  x: number;
  y: number;
  radius: number;
  age: number;
  duration: number;
  surface: TerrainSurface;
  seed: number;
  r: number;
  g: number;
  b: number;
}

export class EnvironmentReaction {
  private readonly effects: EnvEffect[] = [];
  private ambientFlashTimer = 0;
  private ambientFlashDuration = 0.22;
  private ambientColor = new Color(255, 165, 68, 0);
  private currentStage = 1;
  private roadSamples: Point2D[] = [];
  private seq = 1;

  constructor(
    private readonly life: LandscapeLife,
    private readonly mapToScreen: (mx: number, my: number) => Point2D,
  ) {}

  public reset(): void {
    this.effects.length = 0;
    this.ambientFlashTimer = 0;
  }

  public setStageContext(stage: number, roads: [number, number][][]): void {
    if (this.currentStage === stage && this.roadSamples.length > 0) return;
    this.currentStage = stage;
    this.roadSamples = [];
    for (const lane of roads) {
      if (!lane) continue;
      for (let i = 0; i < lane.length; i++) {
        this.roadSamples.push({ x: lane[i][0], y: lane[i][1] });
        if (i + 1 < lane.length) {
          this.roadSamples.push({
            x: (lane[i][0] + lane[i + 1][0]) * 0.5,
            y: (lane[i][1] + lane[i + 1][1]) * 0.5,
          });
        }
      }
    }
  }

  /**
   * Resolves the real terrain surface under battlefield coordinates (mx, my):
   * - Water: near stage river curve or swamp pool
   * - Snow: frost/ice impact or cold crystalline zone
   * - Dirt: rocky/mine/fortress stages (6, 11, 14, 15) or on dirt enemy road
   * - Grass: forest & meadow terrain off-road
   */
  public resolveSurface(mx: number, my: number, element?: ElementType | 'prism'): TerrainSurface {
    const sc = scenes[this.currentStage];
    if (sc) {
      if (sc.river > 0) {
        const riverY =
          this.currentStage === 5
            ? sc.river
            : sc.river +
              16 * Math.sin(mx / 104) +
              (this.currentStage === 9 && mx < 300
                ? 45 * (1 - Math.cos((Math.PI * (300 - mx)) / 300))
                : this.currentStage === 9 && mx > 820
                  ? 52.5 * (1 - Math.cos((Math.PI * (mx - 820)) / 232))
                  : 0);
        if (Math.abs(my - riverY) <= 68) {
          return 'water';
        }
      }
      for (const sw of sc.swamps) {
        const dx = mx - sw[0];
        const dy = my - sw[1];
        if (dx * dx + dy * dy <= 76 * 76) return 'water';
      }
    }
    if (element === 'ice') return 'snow';
    if (this.currentStage === 6 || this.currentStage === 11 || this.currentStage === 14 || this.currentStage === 15) {
      return 'dirt';
    }
    for (const rp of this.roadSamples) {
      const dx = mx - rp.x;
      const dy = my - rp.y;
      if (dx * dx + dy * dy <= 44 * 44) return 'dirt';
    }
    return 'grass';
  }

  public getActiveCount(): number {
    return this.effects.length;
  }

  public triggerImpact(
    mx: number,
    my: number,
    radius: number,
    element?: ElementType | 'prism',
    startleWildlife = false,
  ): TerrainSurface {
    if (startleWildlife) {
      this.life.startleNear(mx, my, Math.max(150, radius));
    }
    const surface = this.resolveSurface(mx, my, element);
    const p = this.mapToScreen(mx, my);
    if (this.effects.length >= 20) this.effects.shift();

    let r = 135;
    let g = 212;
    let b = 96;
    if (surface === 'water') {
      r = 162; g = 238; b = 255;
    } else if (surface === 'snow') {
      r = 212; g = 244; b = 255;
    } else if (surface === 'dirt') {
      r = 198; g = 166; b = 122;
    }

    if (element === 'fire') {
      this.triggerAmbientFlash(255, 138, 52, 0.2);
    } else if (element === 'electric') {
      this.triggerAmbientFlash(175, 228, 255, 0.14);
    }

    this.effects.push({
      x: p.x,
      y: p.y,
      radius: Math.max(22, radius * 0.42),
      age: 0,
      duration: surface === 'water' ? 0.62 : 0.48,
      surface,
      seed: this.seq++,
      r,
      g,
      b,
    });
    return surface;
  }

  private triggerAmbientFlash(r: number, g: number, b: number, duration: number): void {
    this.ambientColor = new Color(r, g, b, 30);
    this.ambientFlashDuration = duration;
    this.ambientFlashTimer = duration;
  }

  public updateAndDraw(g: Graphics, dt: number): void {
    const safeDt = dt > 0 ? dt : 0;
    if (this.ambientFlashTimer > 0) {
      this.ambientFlashTimer = Math.max(0, this.ambientFlashTimer - safeDt);
      const a = Math.round((this.ambientFlashTimer / Math.max(0.01, this.ambientFlashDuration)) * 30);
      g.fillColor = new Color(this.ambientColor.r, this.ambientColor.g, this.ambientColor.b, a);
      g.fillRect(-360, -640, 720, 1280);
    }
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const ef = this.effects[i];
      ef.age += safeDt;
      if (ef.age >= ef.duration) {
        this.effects.splice(i, 1);
        continue;
      }
      const u = ef.age / ef.duration;
      const fade = 1 - u;

      if (ef.surface === 'water') {
        // Double concentric water ripple + splashing droplets
        for (let k = 0; k < 2; k++) {
          const ru = Math.max(0, Math.min(1, u * 1.25 - k * 0.22));
          if (ru <= 0) continue;
          g.strokeColor = new Color(185, 245, 255, Math.round((1 - ru) * 195));
          g.lineWidth = 2.2 - k * 0.6;
          g.ellipse(ef.x, ef.y, ef.radius * (0.25 + 0.9 * ru), ef.radius * 0.46 * (0.25 + 0.9 * ru));
          g.stroke();
        }
        for (let d = 0; d < 4; d++) {
          const ang = (ef.seed * 1.7 + d * 1.55);
          const dx = Math.cos(ang) * (8 + u * 20);
          const dy = Math.sin(u * Math.PI) * 16 + Math.sin(ang) * 4;
          g.fillColor = new Color(215, 250, 255, Math.round(fade * 215));
          g.circle(ef.x + dx, ef.y + dy, 2.2 * fade + 0.6);
          g.fill();
        }
      } else if (ef.surface === 'grass') {
        // Flying emerald grass blades & meadow leaves
        for (let b = 0; b < 5; b++) {
          const ang = ef.seed * 1.3 + b * 1.25;
          const dist = 6 + u * (18 + (b % 3) * 6);
          const bx = ef.x + Math.cos(ang) * dist;
          const by = ef.y + Math.sin(u * Math.PI) * (14 + (b % 2) * 5) + Math.sin(ang) * 5;
          g.strokeColor = new Color(96 + (b % 2) * 42, 198, 72, Math.round(fade * 225));
          g.lineWidth = 2.2;
          g.moveTo(bx, by);
          g.lineTo(bx + Math.cos(ang + u * 3) * 6, by + Math.sin(ang + u * 3) * 5);
          g.stroke();
        }
      } else if (ef.surface === 'dirt') {
        // Billowing dust puffs & tumbling pebbles
        for (let p = 0; p < 4; p++) {
          const ang = ef.seed * 0.9 + p * 1.57;
          const px = ef.x + Math.cos(ang) * (6 + u * 18);
          const py = ef.y + u * 10 + Math.sin(ang) * 4;
          g.fillColor = new Color(196, 168, 128, Math.round(fade * 145));
          g.circle(px, py, 3.8 + u * 5.2);
          g.fill();
        }
        for (let s = 0; s < 3; s++) {
          const ang = ef.seed * 2.1 + s * 2.1;
          const sx = ef.x + Math.cos(ang) * (4 + u * 22);
          const sy = ef.y + Math.sin(u * Math.PI) * 14;
          g.fillColor = new Color(122, 108, 92, Math.round(fade * 225));
          g.circle(sx, sy, 2.0);
          g.fill();
        }
      } else {
        // Snow powder clouds & glistening frost flakes
        for (let k = 0; k < 5; k++) {
          const ang = ef.seed * 1.9 + k * 1.25;
          const sx = ef.x + Math.cos(ang) * (5 + u * 22);
          const sy = ef.y + u * 14 + Math.sin(u * Math.PI) * 10;
          g.fillColor = new Color(228, 248, 255, Math.round(fade * 220));
          g.circle(sx, sy, 2.6 + (k % 2) * 1.4);
          g.fill();
        }
      }
    }
  }
}
