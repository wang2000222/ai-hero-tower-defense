import { Point2D } from '../config/GameTypes';

export function dist(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return Math.sqrt(dx * dx + dy * dy);
}

export function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const nearest = nearestPointOnSegment(px, py, ax, ay, bx, by);
  return dist(px, py, nearest.x, nearest.y);
}

export function nearestPointOnSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): Point2D {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 1e-6) {
    return { x: ax, y: ay };
  }
  const t = clamp(((px - ax) * abx + (py - ay) * aby) / lenSq, 0, 1);
  return { x: ax + t * abx, y: ay + t * aby };
}

export function pointInPolygon(
  x: number,
  y: number,
  polygon: [number, number][],
): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i][0];
    const yi = polygon[i][1];
    const xj = polygon[j][0];
    const yj = polygon[j][1];

    const intersect =
      yi > y !== yj > y &&
      x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) {
      inside = !inside;
    }
  }
  return inside;
}

export function isPointWalkable(
  x: number,
  y: number,
  polygons: [number, number][][],
): boolean {
  for (let i = 0; i < polygons.length; i++) {
    if (pointInPolygon(x, y, polygons[i])) {
      return true;
    }
  }
  return false;
}

/**
 * If (x, y) is outside all walkable polygons, project it to the nearest point
 * on any polygon boundary (nudged slightly inward) so player taps always move
 * the commander as close as possible.
 */
export function clampToWalkable(
  x: number,
  y: number,
  polygons: [number, number][][],
): Point2D {
  if (polygons.length === 0 || isPointWalkable(x, y, polygons)) {
    return { x, y };
  }

  let bestPoint: Point2D = { x, y };
  let bestDistSq = Number.POSITIVE_INFINITY;
  let bestPolyIdx = 0;

  for (let p = 0; p < polygons.length; p++) {
    const poly = polygons[p];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const candidate = nearestPointOnSegment(x, y, a[0], a[1], b[0], b[1]);
      const dSq = distSq(x, y, candidate.x, candidate.y);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestPoint = candidate;
        bestPolyIdx = p;
      }
    }
  }

  const poly = polygons[bestPolyIdx];
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i++) {
    cx += poly[i][0];
    cy += poly[i][1];
  }
  cx /= poly.length;
  cy /= poly.length;
  const dx = cx - bestPoint.x;
  const dy = cy - bestPoint.y;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len > 1e-4) {
    const nudged = {
      x: bestPoint.x + (dx / len) * 2,
      y: bestPoint.y + (dy / len) * 2,
    };
    if (isPointWalkable(nudged.x, nudged.y, polygons)) {
      return nudged;
    }
  }
  return bestPoint;
}
