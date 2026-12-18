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

function catmullRom(points: Vec2[], perSeg: number): Vec2[] {
  const pts: Vec2[] = [];
  const n = points.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[Math.min(n - 1, i + 2)]!;
    for (let j = 0; j < perSeg; j++) {
      const t = j / perSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      pts.push({ x, y });
    }
  }
  pts.push(points[n - 1]!);
  return pts;
}

/** Build one path: smooth, resample to ~3 px, accumulate arc length. */
function buildPath(waypoints: Vec2[]): PathData {
  const smooth = catmullRom(waypoints, 24);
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
