/** Static garden backdrop, pre-rendered to an offscreen canvas. */

import { FOUNTAIN, PATH_WIDTH, WORLD_H, WORLD_W, rng } from './constants';
import { PATHS, PATH_HALF, distToPath } from './path';

export interface GardenArt {
  canvas: HTMLCanvasElement;
}

const GRASS_A = '#83b452';
const GRASS_B = '#79a94a';
const FLECK_DARK = '#699a3e';
const FLECK_LIGHT = '#95c563';
const PATH_EDGE = '#a9834f';
const PATH_FILL = '#d9ba89';
const PEBBLE_A = '#c8a678';
const PEBBLE_B = '#ead7b0';
const HEDGE_DARK = '#2c6527';
const HEDGE_MID = '#37792f';
const HEDGE_LIGHT = '#48923c';
const SOIL = '#6d4a2e';
const WOOD = '#7a4f2c';
const WOOD_LIGHT = '#9a6a3d';

function blob(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function flower(ctx: CanvasRenderingContext2D, x: number, y: number, petal: string, center: string, r: number): void {
  ctx.strokeStyle = '#4d8a38';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x, y + r * 2.2);
  ctx.quadraticCurveTo(x + r * 0.6, y + r, x, y);
  ctx.stroke();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    blob(ctx, x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.75, petal);
  }
  blob(ctx, x, y, r * 0.6, center);
}

function mushroom(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.fillStyle = '#efe6d2';
  ctx.beginPath();
  ctx.ellipse(x, y - s * 0.5, s * 0.42, s * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c94f43';
  ctx.beginPath();
  ctx.ellipse(x, y - s * 0.95, s, s * 0.62, 0, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f6efe0';
  blob(ctx, x - s * 0.4, y - s * 1.1, s * 0.14, '#f6efe0');
  blob(ctx, x + s * 0.3, y - s * 1.25, s * 0.12, '#f6efe0');
}

function flowerBed(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, seed: number): void {
  const r = rng(seed);
  ctx.fillStyle = 'rgba(0,0,0,0.10)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 3, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = SOIL;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#8a6a44';
  ctx.lineWidth = 3;
  ctx.stroke();
  const petals = ['#e4574f', '#f2b135', '#f5f0e6', '#9a6fd0', '#e88fb4'];
  const n = Math.floor(rx * ry * 0.02) + 6;
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r());
    const x = cx + Math.cos(a) * rx * 0.82 * d;
    const y = cy + Math.sin(a) * ry * 0.82 * d;
    flower(ctx, x, y, petals[Math.floor(r() * petals.length)]!, '#f7d75e', 3 + r() * 2);
  }
}

/** Render the whole static garden. `southOpen` decides the second gate's look. */
export function renderGarden(southOpen: boolean): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = WORLD_W;
  cv.height = WORLD_H;
  const ctx = cv.getContext('2d')!;
  const r = rng(20261218);

  // --- grass -----------------------------------------------------------
  ctx.fillStyle = GRASS_A;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  // Mowing stripes.
  ctx.globalAlpha = 0.55;
  for (let y = 0; y < WORLD_H; y += 88) {
    ctx.fillStyle = GRASS_B;
    ctx.fillRect(0, y, WORLD_W, 44);
  }
  ctx.globalAlpha = 1;
  // Flecks.
  for (let i = 0; i < 1700; i++) {
    const x = r() * WORLD_W;
    const y = r() * WORLD_H;
    ctx.fillStyle = r() < 0.5 ? FLECK_DARK : FLECK_LIGHT;
    ctx.globalAlpha = 0.18 + r() * 0.2;
    ctx.fillRect(x, y, 1.6 + r() * 1.6, 1.6 + r() * 1.4);
  }
  ctx.globalAlpha = 1;

  // --- path -------------------------------------------------------------
  const strokePath = (width: number, color: string): void => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const p of PATHS) {
      ctx.beginPath();
      ctx.moveTo(p.pts[0]!.x, p.pts[0]!.y);
      for (let i = 1; i < p.pts.length; i += 4) ctx.lineTo(p.pts[i]!.x, p.pts[i]!.y);
      ctx.lineTo(p.pts[p.pts.length - 1]!.x, p.pts[p.pts.length - 1]!.y);
      ctx.stroke();
    }
  };
  strokePath(PATH_WIDTH + 8, PATH_EDGE);
  strokePath(PATH_WIDTH, PATH_FILL);
  // Inner wear line.
  ctx.globalAlpha = 0.35;
  strokePath(PATH_WIDTH * 0.45, '#e6cda2');
  ctx.globalAlpha = 1;
  // Pebbles + edge tufts.
  for (const p of PATHS) {
    for (let d = 10; d < p.length - 30; d += 17) {
      const i = Math.min(p.cum.length - 1, Math.floor(d / 3));
      const pt = p.pts[i]!;
      const nx = p.pts[Math.min(i + 1, p.pts.length - 1)]!;
      const ang = Math.atan2(nx.y - pt.y, nx.x - pt.x) + Math.PI / 2;
      const off = (r() - 0.5) * 2 * (PATH_HALF - 12);
      const x = pt.x + Math.cos(ang) * off;
      const y = pt.y + Math.sin(ang) * off;
      ctx.fillStyle = r() < 0.5 ? PEBBLE_A : PEBBLE_B;
      ctx.globalAlpha = 0.5 + r() * 0.4;
      ctx.beginPath();
      ctx.ellipse(x, y, 1.6 + r() * 2.2, 1.2 + r() * 1.6, r() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
      // Tuft on the edge.
      if (r() < 0.5) {
        const side = r() < 0.5 ? 1 : -1;
        const tx = pt.x + Math.cos(ang) * side * (PATH_HALF + 3);
        const ty = pt.y + Math.sin(ang) * side * (PATH_HALF + 3);
        ctx.strokeStyle = FLECK_DARK;
        ctx.globalAlpha = 0.8;
        ctx.lineWidth = 1.4;
        for (let k = -1; k <= 1; k++) {
          ctx.beginPath();
          ctx.moveTo(tx + k * 2, ty + 2);
          ctx.quadraticCurveTo(tx + k * 3, ty - 3, tx + k * 4.5, ty - 5);
          ctx.stroke();
        }
      }
    }
  }
  ctx.globalAlpha = 1;

  // --- hedge ring (gaps fall out of the path-distance test) --------------
  const inset = 18;
  const nearPath = (x: number, y: number): boolean => {
    for (const p of PATHS) if (distToPath(p, x, y) < PATH_HALF + 16) return true;
    return false;
  };
  const hedgeBlob = (x: number, y: number): void => {
    if (nearPath(x, y)) return;
    const rr = 13 + r() * 7;
    blob(ctx, x, y + 3, rr, 'rgba(0,0,0,0.18)');
    blob(ctx, x, y, rr, HEDGE_DARK);
    blob(ctx, x - rr * 0.25, y - rr * 0.3, rr * 0.62, HEDGE_MID);
    blob(ctx, x - rr * 0.35, y - rr * 0.42, rr * 0.3, HEDGE_LIGHT);
  };
  for (let x = inset; x <= WORLD_W - inset; x += 19) {
    hedgeBlob(x, inset);
    hedgeBlob(x, WORLD_H - inset);
  }
  for (let y = inset; y <= WORLD_H - inset; y += 19) {
    hedgeBlob(inset, y);
    hedgeBlob(WORLD_W - inset, y);
  }

  // --- gate posts + sign --------------------------------------------------
  const gatePost = (x: number, y: number): void => {
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(x, y + 4, 9, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = WOOD;
    ctx.fillRect(x - 4, y - 26, 8, 30);
    ctx.fillStyle = WOOD_LIGHT;
    ctx.fillRect(x - 4, y - 26, 3, 30);
    blob(ctx, x, y - 28, 5, WOOD_LIGHT);
  };
  gatePost(26, 140 - PATH_HALF - 8);
  gatePost(26, 140 + PATH_HALF + 8);
  // Sign near the north gate.
  ctx.fillStyle = WOOD;
  ctx.fillRect(74, 94, 5, 22);
  ctx.fillStyle = '#e9dcc0';
  ctx.strokeStyle = WOOD;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(38, 66, 78, 28, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#5a4632';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 9px system-ui, sans-serif';
  ctx.fillText('FOUNTAIN', 77, 76);
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillText('→', 77, 87);

  // South gate: flowerpots block it until it opens.
  if (!southOpen) {
    gatePost(430 - PATH_HALF - 8, WORLD_H - 26);
    gatePost(430 + PATH_HALF + 8, WORLD_H - 26);
    const pot = (x: number, y: number): void => {
      ctx.fillStyle = '#b0603f';
      ctx.beginPath();
      ctx.moveTo(x - 9, y - 12);
      ctx.lineTo(x + 9, y - 12);
      ctx.lineTo(x + 6, y + 4);
      ctx.lineTo(x - 6, y + 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#c9744e';
      ctx.fillRect(x - 10, y - 15, 20, 5);
      blob(ctx, x, y - 18, 6, HEDGE_MID);
      blob(ctx, x - 4, y - 21, 4, HEDGE_LIGHT);
    };
    pot(430 - 12, WORLD_H - 30);
    pot(430 + 12, WORLD_H - 30);
    ctx.fillStyle = 'rgba(20,40,12,0.55)';
    ctx.beginPath();
    ctx.roundRect(430 - 34, WORLD_H - 64, 68, 16, 4);
    ctx.fill();
    ctx.fillStyle = '#f0e6cd';
    ctx.font = '700 9px system-ui, sans-serif';
    ctx.fillText('CLOSED', 430, WORLD_H - 56);
  } else {
    gatePost(430 - PATH_HALF - 8, WORLD_H - 26);
    gatePost(430 + PATH_HALF + 8, WORLD_H - 26);
  }

  // --- flower beds + mushrooms -------------------------------------------
  flowerBed(ctx, 196, 56, 62, 24, 11);
  flowerBed(ctx, 880, 120, 46, 30, 22);
  flowerBed(ctx, 120, 520, 66, 26, 33);
  flowerBed(ctx, 880, 520, 44, 26, 44);
  flowerBed(ctx, 640, 84, 40, 20, 55);
  mushroom(ctx, 118, 306, 9);
  mushroom(ctx, 138, 318, 6.5);
  mushroom(ctx, 100, 322, 5);
  mushroom(ctx, 660, 128, 7);
  mushroom(ctx, 676, 136, 5);

  // --- stones near the fountain -------------------------------------------
  for (const [sx, sy, sr] of [
    [FOUNTAIN.x - 86, FOUNTAIN.y + 40, 9],
    [FOUNTAIN.x - 70, FOUNTAIN.y + 58, 6],
    [FOUNTAIN.x + 78, FOUNTAIN.y - 44, 7],
  ] as const) {
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    ctx.beginPath();
    ctx.ellipse(sx, sy + 2, sr + 1, sr * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#a9aeb6';
    ctx.beginPath();
    ctx.ellipse(sx, sy, sr, sr * 0.72, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c2c7cd';
    ctx.beginPath();
    ctx.ellipse(sx - sr * 0.2, sy - sr * 0.2, sr * 0.55, sr * 0.35, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // --- vignette -------------------------------------------------------------
  const vg = ctx.createRadialGradient(
    WORLD_W / 2, WORLD_H / 2, Math.min(WORLD_W, WORLD_H) * 0.42,
    WORLD_W / 2, WORLD_H / 2, Math.max(WORLD_W, WORLD_H) * 0.72,
  );
  vg.addColorStop(0, 'rgba(10,25,5,0)');
  vg.addColorStop(1, 'rgba(10,25,5,0.34)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);

  return cv;
}
