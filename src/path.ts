/** Fixed paths through the garden: Catmull-Rom smoothed, arc-length parameterised. */

import { FOUNTAIN, PATH_WIDTH } from './constants';
import type { Vec2 } from './types';

export interface PathData {
  /** dense polyline samples (~3 px apart) */
  pts: Vec2[];
  /** cumulative arc length at each sample */
  cum: number[];
  length: number;
  /** distance along the path where gnomes reach the fountain rim */
  reach: number;
}

/** Waypoints per gate. Last waypoint is the fountain centre. */
const GATES: Vec2[][] = [
  // North-west gate: sweeps down, across, back up, then down to the fountain.
  [
    { x: -40, y: 140 },
    { x: 240, y: 140 },
    { x: 240, y: 452 },
    { x: 540, y: 452 },
    { x: 540, y: 168 },
    { x: 770, y: 168 },
    { x: FOUNTAIN.x, y: FOUNTAIN.y },
  ],
  // South gate (opens later in the run).
  [
    { x: 430, y: 640 },
    { x: 430, y: 528 },
    { x: 624, y: 528 },
    { x: 770, y: 470 },
    { x: FOUNTAIN.x, y: FOUNTAIN.y },
  ],
];

/** Straight runs with rounded corners (quadratic fillets): no Catmull-Rom bulge. */
function roundedPolyline(points: Vec2[], radius: number): Vec2[] {
  const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
  const norm = (v: Vec2): Vec2 => {
    const l = Math.hypot(v.x, v.y) || 1;
    return { x: v.x / l, y: v.y / l };
  };
  const pts: Vec2[] = [points[0]!];
  const pushTo = (target: Vec2): void => {
    const last = pts[pts.length - 1]!;
    const d = Math.hypot(target.x - last.x, target.y - last.y);
    const steps = Math.max(1, Math.ceil(d / 6));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      pts.push({ x: last.x + (target.x - last.x) * t, y: last.y + (target.y - last.y) * t });
    }
  };
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1]!;
    const cur = points[i]!;
    const next = points[i + 1]!;
    const inDir = norm(sub(cur, prev));
    const outDir = norm(sub(next, cur));
    const a = { x: cur.x - inDir.x * radius, y: cur.y - inDir.y * radius };
    const b = { x: cur.x + outDir.x * radius, y: cur.y + outDir.y * radius };
    pushTo(a);
    // Quadratic bezier a -> cur -> b, sampled.
    for (let j = 1; j <= 10; j++) {
      const t = j / 10;
      const mt = 1 - t;
      pts.push({
        x: mt * mt * a.x + 2 * mt * t * cur.x + t * t * b.x,
        y: mt * mt * a.y + 2 * mt * t * cur.y + t * t * b.y,
      });
    }
  }
  pushTo(points[points.length - 1]!);
  return pts;
}

/** Build one path: filleted corners, resampled to ~3 px, arc length accumulated. */
function buildPath(waypoints: Vec2[]): PathData {
  const smooth = roundedPolyline(waypoints, 48);
  const STEP = 3;
  const pts: Vec2[] = [smooth[0]!];
  // Distance from the current vertex to the next emission point.
  let remaining = STEP;
  for (let i = 1; i < smooth.length; i++) {
    const a = smooth[i - 1]!;
    const b = smooth[i]!;
    const segLen = Math.hypot(b.x - a.x, b.y - a.y);
    if (segLen <= 0) continue;
    let toNext = remaining;
    while (toNext <= segLen) {
      const t = toNext / segLen;
      pts.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      toNext += STEP;
    }
    remaining = toNext - segLen;
  }
  // Arc lengths.
  const cum: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    cum.push(cum[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const length = cum[cum.length - 1] ?? 0;
  // Gnomes stop at the basin rim, not the centre.
  const reach = Math.max(0, length - (FOUNTAIN.r - 14));
  return { pts, cum, length, reach };
}

export const PATHS: PathData[] = GATES.map(buildPath);

/** Position + heading at distance d along a path (clamped). */
export function pointAt(p: PathData, d: number): { x: number; y: number; angle: number } {
  const dd = Math.max(0, Math.min(d, p.length));
  // Binary search cum.
  let lo = 0;
  let hi = p.cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (p.cum[mid]! < dd) lo = mid + 1;
    else hi = mid;
  }
  const i = Math.max(1, lo);
  const a = p.pts[i - 1]!;
  const b = p.pts[i]!;
  const segLen = p.cum[i]! - p.cum[i - 1]!;
  const t = segLen > 0 ? (dd - p.cum[i - 1]!) / segLen : 0;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: Math.atan2(b.y - a.y, b.x - a.x),
  };
}

/** Shortest distance from a point to the path centreline (placement guard). */
export function distToPath(p: PathData, x: number, y: number): number {
  let best = Infinity;
  for (let i = 1; i < p.pts.length; i++) {
    const a = p.pts[i - 1]!;
    const b = p.pts[i]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    let t = len2 > 0 ? ((x - a.x) * dx + (y - a.y) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const px = a.x + dx * t;
    const py = a.y + dy * t;
    const d = Math.hypot(x - px, y - py);
    if (d < best) best = d;
  }
  return best;
}

export const PATH_HALF = PATH_WIDTH / 2;
