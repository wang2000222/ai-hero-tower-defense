import { Color, Graphics } from 'cc';
import { EnemyInstance, Point2D } from '../../config/GameTypes';

export type StatusTag =
  | 'freeze'
  | 'stun'
  | 'slow'
  | 'burn'
  | 'poison'
  | 'darkMark'
  | 'armorShred'
  | 'commanderMark'
  | 'haste'
  | 'frenzy';

/** Highest control priority first, capped at 3 simultaneous status layers per enemy */
export function getPrioritizedStatuses(e: EnemyInstance): StatusTag[] {
  const out: StatusTag[] = [];
  if (e.freezeTimer > 0) out.push('freeze');
  if ((e.stunTimer ?? 0) > 0) out.push('stun');
  if (out.length < 3 && (e.slowTimer > 0 || (e.slowEffects && e.slowEffects.length > 0))) {
    out.push('slow');
  }
  if (out.length < 3 && e.burnTimer > 0) out.push('burn');
  if (out.length < 3 && e.poisonStacks > 0) out.push('poison');
  if (out.length < 3 && e.darkMarkTimer > 0) out.push('darkMark');
  if (out.length < 3 && e.armorShredTimer > 0) out.push('armorShred');
  if (out.length < 3 && e.commanderMarkTimer > 0) out.push('commanderMark');
  if (out.length < 3 && e.hasteTimer > 0) out.push('haste');
  if (out.length < 3 && e.frenzy) out.push('frenzy');
  return out;
}

export class StatusEffectSystem {
  public drawStatuses(
    g: Graphics,
    enemies: readonly EnemyInstance[],
    mapToScreen: (x: number, y: number) => Point2D,
    clock: number,
  ): void {
    g.clear();
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.dead) continue;
      const tags = getPrioritizedStatuses(e);
      if (tags.length === 0) continue;

      const p = mapToScreen(e.x, e.y);
      const lift = e.unitDomain === 'flying' ? (e.flyHeight ?? 36) * 0.48 : 0;
      const sx = p.x;
      const sy = p.y + lift;

      for (let t = 0; t < tags.length; t++) {
        const tag = tags[t];
        if (tag === 'freeze') {
          g.fillColor = new Color(130, 224, 255, 86);
          g.roundRect(sx - 12, sy - 2, 24, 28, 6);
          g.fill();
          g.strokeColor = new Color(215, 248, 255, 195);
          g.lineWidth = 1.6;
          g.roundRect(sx - 12, sy - 2, 24, 28, 6);
          g.stroke();
        } else if (tag === 'stun') {
          for (let k = 0; k < 3; k++) {
            const a = clock * 4.8 + k * ((Math.PI * 2) / 3);
            g.fillColor = new Color(255, 232, 92, 235);
            g.circle(sx + Math.cos(a) * 11, sy + 28 + Math.sin(a) * 3.5, 2.3);
            g.fill();
          }
        } else if (tag === 'slow') {
          g.strokeColor = new Color(115, 212, 255, 170);
          g.lineWidth = 2.0;
          g.ellipse(sx, sy - 2, 13, 5.5);
          g.stroke();
        } else if (tag === 'burn') {
          const flick = Math.sin(clock * 14 + e.uid) * 2.5;
          g.fillColor = new Color(255, 118, 42, 210);
          g.moveTo(sx - 6, sy + 4);
          g.lineTo(sx - 1, sy + 18 + flick);
          g.lineTo(sx + 5, sy + 5);
          g.close();
          g.fill();
        } else if (tag === 'poison') {
          const b = ((clock * 1.4 + e.uid * 0.2) % 1);
          g.strokeColor = new Color(115, 242, 96, Math.round(215 * (1 - b)));
          g.lineWidth = 1.5;
          g.circle(sx + 8, sy + 4 + b * 18, 2.5 + b * 1.5);
          g.stroke();
        } else if (tag === 'darkMark') {
          const rot = clock * 3 + e.uid;
          g.strokeColor = new Color(205, 118, 255, 220);
          g.lineWidth = 1.8;
          g.circle(sx, sy + 30, 5.5);
          g.moveTo(sx + Math.cos(rot) * 7, sy + 30 + Math.sin(rot) * 7);
          g.lineTo(sx - Math.cos(rot) * 7, sy + 30 - Math.sin(rot) * 7);
          g.stroke();
        } else if (tag === 'armorShred') {
          g.strokeColor = new Color(255, 185, 86, 220);
          g.lineWidth = 1.6;
          g.moveTo(sx - 13, sy + 14);
          g.lineTo(sx - 9, sy + 18);
          g.lineTo(sx - 13, sy + 22);
          g.stroke();
        } else if (tag === 'commanderMark') {
          g.strokeColor = new Color(255, 222, 82, 220);
          g.lineWidth = 1.6;
          g.circle(sx, sy + 12, 13);
          g.stroke();
        } else if (tag === 'haste') {
          g.strokeColor = new Color(135, 255, 192, 190);
          g.lineWidth = 1.6;
          g.moveTo(sx - 14, sy + 10);
          g.lineTo(sx - 22, sy + 10);
          g.moveTo(sx - 12, sy + 16);
          g.lineTo(sx - 19, sy + 16);
          g.stroke();
        } else if (tag === 'frenzy') {
          g.strokeColor = new Color(255, 76, 76, 200);
          g.lineWidth = 1.8;
          g.ellipse(sx, sy, 15, 7);
          g.stroke();
        }
      }
    }
  }
}
