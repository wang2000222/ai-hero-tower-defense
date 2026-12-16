import { Color, Graphics } from 'cc';
import { EnemyInstance, Point2D } from '../../config/GameTypes';

export type StatusTag =
  | 'freeze'
  | 'stun'
  | 'slow'
  | 'burn'
  | 'poison'
  | 'shock'
  | 'darkMark'
  | 'armorShred'
  | 'commanderMark'
  | 'haste'
  | 'frenzy';

/** Highest control priority first, capped at 3 simultaneous status layers per enemy */
export function getPrioritizedStatuses(e: EnemyInstance, isShocked: boolean = false): StatusTag[] {
  const out: StatusTag[] = [];
  if (e.freezeTimer > 0) out.push('freeze');
  if ((e.stunTimer ?? 0) > 0) out.push('stun');
  if (out.length < 3 && (e.slowTimer > 0 || (e.slowEffects && e.slowEffects.length > 0))) {
    out.push('slow');
  }
  if (out.length < 3 && e.burnTimer > 0) out.push('burn');
  if (out.length < 3 && isShocked) out.push('shock');
  if (out.length < 3 && e.poisonStacks > 0) out.push('poison');
  if (out.length < 3 && e.darkMarkTimer > 0) out.push('darkMark');
  if (out.length < 3 && e.armorShredTimer > 0) out.push('armorShred');
  if (out.length < 3 && e.commanderMarkTimer > 0) out.push('commanderMark');
  if (out.length < 3 && e.hasteTimer > 0) out.push('haste');
  if (out.length < 3 && e.frenzy) out.push('frenzy');
  return out;
}

/**
 * HP-bar-safe status renderer inspired by patch-gg/pixelfx:
 *  - Enemy HP bar is drawn at y = +35 above foot anchor.
 *  - All foot/body effects (freeze block, slow frost, burn flames, shock arcs,
 *    poison bubbles, armor-shred flank badge) stay strictly BELOW y = +28.
 *  - Overhead marks (commanderMark focus reticle, darkMark sigil, stun stars)
 *    sit cleanly at y = +46 ABOVE the HP bar with zero overlap.
 */
export class StatusEffectSystem {
  private readonly scratch = new Color(255, 255, 255, 255);

  private col(r: number, g: number, b: number, a: number): Color {
    this.scratch.r = r;
    this.scratch.g = g;
    this.scratch.b = b;
    this.scratch.a = Math.max(0, Math.min(255, Math.round(a)));
    return this.scratch;
  }

  public drawStatuses(
    g: Graphics,
    enemies: readonly EnemyInstance[],
    mapToScreen: (x: number, y: number) => Point2D,
    clock: number,
    shockedMap?: ReadonlyMap<number, number>,
  ): void {
    g.clear();
    const step10Hz = Math.floor(clock * 10);

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.dead) continue;
      const shocked = shockedMap ? (shockedMap.get(e.uid) ?? 0) > 0 : false;
      const tags = getPrioritizedStatuses(e, shocked);
      if (tags.length === 0) continue;

      const p = mapToScreen(e.x, e.y);
      const lift = e.unitDomain === 'flying' ? (e.flyHeight ?? 36) * 0.48 : 0;
      const sx = p.x;
      const sy = p.y + lift;

      for (let t = 0; t < tags.length; t++) {
        const tag = tags[t];

        if (tag === 'freeze') {
          // pixelfx/ice/freeze.js faceted translucent crystal block strictly below HP bar (y: -2..26)
          // 1. Grounded 2.5D frost rim
          g.fillColor = this.col(82, 198, 248, 86);
          g.ellipse(sx, sy - 2, 16, 16 * 0.62);
          g.fill();
          // 2. Faceted angular ice-block silhouette
          g.fillColor = this.col(108, 214, 255, 118);
          g.moveTo(sx - 13, sy);
          g.lineTo(sx - 11, sy + 21);
          g.lineTo(sx - 4, sy + 27);
          g.lineTo(sx + 6, sy + 26);
          g.lineTo(sx + 13, sy + 18);
          g.lineTo(sx + 12, sy);
          g.close();
          g.fill();
          // 3. Bright top-left crystal highlight pane
          g.fillColor = this.col(216, 248, 255, 138);
          g.moveTo(sx - 11, sy + 20);
          g.lineTo(sx - 4, sy + 26);
          g.lineTo(sx + 2, sy + 15);
          g.lineTo(sx - 9, sy + 11);
          g.close();
          g.fill();
          // 4. Deep ice-blue crisp outline + fracture crack lines + white glint
          g.strokeColor = this.col(34, 112, 172, 225);
          g.lineWidth = 1.8;
          g.moveTo(sx - 13, sy);
          g.lineTo(sx - 11, sy + 21);
          g.lineTo(sx - 4, sy + 27);
          g.lineTo(sx + 6, sy + 26);
          g.lineTo(sx + 13, sy + 18);
          g.lineTo(sx + 12, sy);
          g.close();
          g.stroke();
          g.strokeColor = this.col(245, 253, 255, 235);
          g.lineWidth = 1.2;
          g.moveTo(sx - 4, sy + 26);
          g.lineTo(sx + 2, sy + 14);
          g.lineTo(sx + 9, sy + 9);
          g.moveTo(sx - 7, sy + 16);
          g.lineTo(sx + 2, sy + 14);
          g.stroke();
          // White specular diamond glint
          const glint = 0.55 + 0.45 * Math.sin(clock * 6 + e.uid);
          g.fillColor = this.col(255, 255, 255, 240 * glint);
          g.fillRect(sx - 7, sy + 20, 2.8, 2.8);
        } else if (tag === 'stun') {
          // Orbiting golden 4-point stars cleanly ABOVE HP bar (y = +45)
          for (let k = 0; k < 3; k++) {
            const a = clock * 4.8 + k * ((Math.PI * 2) / 3);
            const ox = sx + Math.cos(a) * 11;
            const oy = sy + 45 + Math.sin(a) * 3.4;
            g.fillColor = this.col(122, 66, 14, 225);
            g.circle(ox, oy, 3.0);
            g.fill();
            g.fillColor = this.col(255, 236, 108, 250);
            g.circle(ox, oy, 2.0);
            g.fill();
          }
        } else if (tag === 'slow') {
          // 2.5D frost mist ring at feet + tiny drifting ice flecks
          g.fillColor = this.col(82, 198, 248, 52);
          g.ellipse(sx, sy - 2, 14, 14 * 0.62);
          g.fill();
          g.strokeColor = this.col(168, 238, 255, 195);
          g.lineWidth = 1.8;
          g.ellipse(sx, sy - 2, 14, 14 * 0.62);
          g.stroke();
          const f0 = (clock * 1.1 + e.uid * 0.17) % 1;
          g.fillColor = this.col(225, 250, 255, 210 * Math.sin(f0 * Math.PI));
          g.fillRect(sx - 9 + f0 * 4, sy + 1 + f0 * 10, 2.4, 2.4);
          g.fillRect(sx + 7 - f0 * 3, sy + 3 + ((f0 + 0.5) % 1) * 10, 2.2, 2.2);
        } else if (tag === 'burn') {
          // Foot & lower-body stepped pixel flames + rising mini embers (strictly y: 0..22)
          const flick = Math.sin(clock * 15 + e.uid) * 2.2;
          // Dark flame outline
          g.fillColor = this.col(142, 34, 14, 210);
          g.moveTo(sx - 8, sy + 1);
          g.lineTo(sx - 3, sy + 16 + flick);
          g.lineTo(sx + 1, sy + 10);
          g.lineTo(sx + 5, sy + 19 - flick * 0.6);
          g.lineTo(sx + 9, sy + 1);
          g.close();
          g.fill();
          // Mid orange-gold flame
          g.fillColor = this.col(255, 138, 42, 235);
          g.moveTo(sx - 6, sy + 2);
          g.lineTo(sx - 2, sy + 13 + flick);
          g.lineTo(sx + 1, sy + 8);
          g.lineTo(sx + 4, sy + 15 - flick * 0.6);
          g.lineTo(sx + 7, sy + 2);
          g.close();
          g.fill();
          // Hot yellow-white core ember
          const eu = (clock * 1.9 + e.uid * 0.23) % 1;
          g.fillColor = this.col(255, 244, 178, 240 * (1 - eu));
          g.fillRect(sx - 3 + Math.sin(clock * 8 + e.uid) * 5, sy + 8 + eu * 14, 2.5, 2.5);
        } else if (tag === 'shock') {
          // Jumping cyan-white volt filaments around torso (rate-limited 10Hz, y: 5..24)
          const seed = step10Hz + e.uid * 7;
          const x0 = sx - 11 + ((seed * 13) % 5);
          const y0 = sy + 6 + ((seed * 7) % 6);
          const mx = sx + ((seed % 2 === 0 ? 1 : -1) * 4);
          const my = sy + 14 + ((seed * 3) % 5);
          const x1 = sx + 10 - ((seed * 11) % 5);
          const y1 = sy + 21 - ((seed * 5) % 6);
          g.strokeColor = this.col(54, 96, 224, 195);
          g.lineWidth = 3.2;
          g.moveTo(x0, y0);
          g.lineTo(mx, my);
          g.lineTo(x1, y1);
          g.stroke();
          g.strokeColor = this.col(225, 250, 255, 250);
          g.lineWidth = 1.4;
          g.moveTo(x0, y0);
          g.lineTo(mx, my);
          g.lineTo(x1, y1);
          g.stroke();
        } else if (tag === 'poison') {
          // 2 staggered rising toxic-green bubbles with bright glint dot (y: 2..26)
          for (let bIdx = 0; bIdx < 2; bIdx++) {
            const b = (clock * 1.35 + e.uid * 0.21 + bIdx * 0.5) % 1;
            const bx = sx + (bIdx === 0 ? 8 : -7) + Math.sin(clock * 4 + bIdx * 2) * 2.2;
            const by = sy + 3 + b * 20;
            const br = 2.0 + b * 1.8;
            const ba = 225 * (1 - b);
            g.strokeColor = this.col(28, 98, 30, ba * 0.9);
            g.lineWidth = 2.0;
            g.circle(bx, by, br);
            g.stroke();
            g.strokeColor = this.col(138, 250, 108, ba);
            g.lineWidth = 1.1;
            g.circle(bx, by, br);
            g.stroke();
            g.fillColor = this.col(236, 255, 206, ba);
            g.circle(bx - br * 0.3, by + br * 0.3, 0.9);
            g.fill();
          }
        } else if (tag === 'darkMark') {
          // Rotating violet hex crest cleanly ABOVE HP bar (y = +46)
          const my = sy + 46;
          const rot = clock * 3.0 + e.uid;
          g.strokeColor = this.col(52, 18, 92, 225);
          g.lineWidth = 3.0;
          g.circle(sx, my, 5.2);
          g.stroke();
          g.strokeColor = this.col(212, 134, 255, 245);
          g.lineWidth = 1.5;
          g.circle(sx, my, 5.2);
          g.moveTo(sx + Math.cos(rot) * 7, my + Math.sin(rot) * 7);
          g.lineTo(sx - Math.cos(rot) * 7, my - Math.sin(rot) * 7);
          g.stroke();
        } else if (tag === 'armorShred') {
          // Cracked golden-amber shield chevron on left flank (never overlaps HP bar)
          const ax = sx - 16;
          const ay = sy + 15;
          g.fillColor = this.col(116, 54, 14, 225);
          g.moveTo(ax, ay + 6);
          g.lineTo(ax + 5, ay + 3);
          g.lineTo(ax + 4, ay - 3);
          g.lineTo(ax, ay - 6);
          g.lineTo(ax - 4, ay - 3);
          g.lineTo(ax - 5, ay + 3);
          g.close();
          g.fill();
          g.strokeColor = this.col(255, 204, 88, 245);
          g.lineWidth = 1.4;
          g.moveTo(ax - 2, ay + 4);
          g.lineTo(ax + 1, ay);
          g.lineTo(ax - 1, ay - 4);
          g.stroke();
        } else if (tag === 'commanderMark') {
          // DeepSeek 【鲸跃追猎】 crisp golden-cyan focus-fire target reticle cleanly ABOVE HP bar (y = +46)
          const my = sy + 46;
          const pulse = 1 + 0.14 * Math.sin(clock * 9);
          const rr = 5.6 * pulse;
          g.strokeColor = this.col(24, 62, 118, 225);
          g.lineWidth = 3.0;
          g.circle(sx, my, rr);
          g.stroke();
          g.strokeColor = this.col(255, 228, 92, 250);
          g.lineWidth = 1.6;
          g.circle(sx, my, rr);
          g.moveTo(sx - rr - 3, my);
          g.lineTo(sx - rr + 2, my);
          g.moveTo(sx + rr - 2, my);
          g.lineTo(sx + rr + 3, my);
          g.moveTo(sx, my - rr - 3);
          g.lineTo(sx, my - rr + 2);
          g.moveTo(sx, my + rr - 2);
          g.lineTo(sx, my + rr + 3);
          g.stroke();
        } else if (tag === 'haste') {
          g.strokeColor = this.col(135, 255, 192, 205);
          g.lineWidth = 1.6;
          g.moveTo(sx - 14, sy + 10);
          g.lineTo(sx - 22, sy + 10);
          g.moveTo(sx - 12, sy + 16);
          g.lineTo(sx - 19, sy + 16);
          g.stroke();
        } else if (tag === 'frenzy') {
          g.strokeColor = this.col(255, 76, 76, 215);
          g.lineWidth = 2.0;
          g.ellipse(sx, sy - 1, 15, 15 * 0.62);
          g.stroke();
        }
      }
    }
  }
}
