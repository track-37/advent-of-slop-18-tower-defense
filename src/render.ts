/** Frame renderer: garden, fountain, gnomes, fx. All vector, all procedural. */

import { FOUNTAIN, START_WATER, WORLD_H, WORLD_W } from './constants';
import { GNOMES } from './gnomes';
import { PATHS, pointAt } from './path';
import { PLACEMENT_R, TOWERS, canPlace, towerStats } from './towers';
import type { Game } from './state';
import type { Fx, Gnome, Shot, Tower, TowerKind, Vec2 } from './types';

export interface View {
  scale: number;
  ox: number;
  oy: number;
}

/** Fit the fixed world into the canvas (contain, centered). No scrolling. */
export function fitView(cw: number, ch: number): View {
  const scale = Math.min(cw / WORLD_W, ch / WORLD_H);
  return { scale, ox: (cw - WORLD_W * scale) / 2, oy: (ch - WORLD_H * scale) / 2 };
}

export function toWorld(v: View, px: number, py: number): Vec2 {
  return { x: (px - v.ox) / v.scale, y: (py - v.oy) / v.scale };
}

const TAU = Math.PI * 2;

function ell(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
}

// ---- gnomes ---------------------------------------------------------------

const HAT: Record<string, string> = {
  chip: '#5a6d8c',
  cracked: '#77688a',
  painted: '#a04a4a',
  elder: '#4a3a63',
};

function drawCracks(ctx: CanvasRenderingContext2D, r: number, seed: number): void {
  // Deterministic crazing lines on the body.
  let s = seed >>> 0;
  const rand = (): number => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  ctx.strokeStyle = '#b3ab99';
  ctx.lineWidth = 1.1;
  for (let c = 0; c < 3; c++) {
    let x = (rand() - 0.5) * r * 1.2;
    let y = -r * (0.5 + rand() * 1.1);
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let i = 0; i < 3; i++) {
      x += (rand() - 0.5) * r * 0.7;
      y += (rand() - 0.3) * r * 0.55;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function drawGnome(ctx: CanvasRenderingContext2D, g: Gnome, time: number): void {
  const def = GNOMES[g.kind];
  const r = def.r;

  let x = g.x;
  let y = g.y;
  let alpha = 1;
  let scale = 1;
  if (g.splashing > 0) {
    // Hop from the rim into the basin and fade.
    const t = 1 - g.splashing;
    const path = PATHS[g.path] ?? PATHS[0]!;
    const rim = pointAt(path, path.reach);
    x = rim.x + (FOUNTAIN.x - rim.x) * t * 0.72;
    y = rim.y + (FOUNTAIN.y - rim.y) * t * 0.72 - Math.sin(Math.PI * Math.min(1, t)) * 24;
    alpha = Math.max(0, 1 - t * 1.15);
    scale = 1 - t * 0.3;
  }

  // Shadow on the ground.
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ell(ctx, x, y + 2, r * 0.92 * scale, r * 0.34 * scale);
  ctx.fill();

  ctx.save();
  ctx.globalAlpha = alpha;
  const bob = Math.abs(Math.sin(g.wob)) * 1.4;
  ctx.translate(x, y - bob * scale);
  ctx.rotate(Math.sin(g.wob) * 0.055);
  ctx.scale(g.flip * scale, scale);

  if (def.boss) {
    // Ominous aura.
    const aura = ctx.createRadialGradient(0, -r, r * 0.4, 0, -r, r * 2.1);
    aura.addColorStop(0, 'rgba(122,74,160,0.20)');
    aura.addColorStop(1, 'rgba(122,74,160,0)');
    ctx.fillStyle = aura;
    ell(ctx, 0, -r, r * 2.1, r * 2.1);
    ctx.fill();
  }

  // Feet (little shuffle).
  const step = Math.sin(g.wob) * r * 0.22;
  ctx.fillStyle = '#3c414d';
  ell(ctx, -r * 0.42 + step, -r * 0.06, r * 0.34, r * 0.18);
  ctx.fill();
  ell(ctx, r * 0.42 - step, -r * 0.06, r * 0.34, r * 0.18);
  ctx.fill();

  // Body: porcelain blob with a glaze gradient.
  const bg = ctx.createLinearGradient(-r, -r * 2, r * 0.6, 0);
  bg.addColorStop(0, '#ffffff');
  bg.addColorStop(1, '#e7e3d5');
  ctx.fillStyle = bg;
  ell(ctx, 0, -r * 0.95, r * 0.88, r);
  ctx.fill();
  ctx.strokeStyle = 'rgba(96,86,64,0.4)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // Glaze highlight.
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ell(ctx, -r * 0.34, -r * 1.42, r * 0.2, r * 0.34);
  ctx.fill();

  // Arms.
  ctx.fillStyle = '#efece0';
  ell(ctx, -r * 0.82, -r * 0.85, r * 0.24, r * 0.3);
  ctx.fill();
  ell(ctx, r * 0.82, -r * 0.85, r * 0.24, r * 0.3);
  ctx.fill();

  if (g.kind === 'cracked') drawCracks(ctx, r, g.seed);
  if (g.kind === 'painted') {
    // Rosy painted cheeks + a flower on the hat.
    ctx.fillStyle = 'rgba(232,154,160,0.85)';
    ell(ctx, -r * 0.44, -r * 1.32, r * 0.15, r * 0.11);
    ctx.fill();
    ell(ctx, r * 0.44, -r * 1.32, r * 0.15, r * 0.11);
    ctx.fill();
    const fxp = -r * 0.52;
    const fyp = -r * 2.3;
    ctx.fillStyle = '#f2b135';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + time * 0.2;
      ell(ctx, fxp + Math.cos(a) * r * 0.12, fyp + Math.sin(a) * r * 0.12, r * 0.09, r * 0.09);
      ctx.fill();
    }
    ctx.fillStyle = '#e4574f';
    ell(ctx, fxp, fyp, r * 0.08, r * 0.08);
    ctx.fill();
  }

  // Beard.
  ctx.fillStyle = g.kind === 'elder' ? '#fbfaf5' : '#f6f4ec';
  ell(ctx, 0, -r * (g.kind === 'elder' ? 1.0 : 1.08), r * 0.62, r * (g.kind === 'elder' ? 0.78 : 0.56));
  ctx.fill();

  // Nose + eyes + angry brows.
  ctx.fillStyle = '#e0d8c2';
  ell(ctx, 0, -r * 1.44, r * 0.19, r * 0.16);
  ctx.fill();
  ctx.fillStyle = g.kind === 'elder' ? '#5c1f1f' : '#2c2c34';
  ell(ctx, -r * 0.3, -r * 1.62, r * 0.09, r * 0.1);
  ctx.fill();
  ell(ctx, r * 0.3, -r * 1.62, r * 0.09, r * 0.1);
  ctx.fill();
  ctx.strokeStyle = '#d8d2c0';
  ctx.lineWidth = r * 0.12;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-r * 0.46, -r * 1.78);
  ctx.lineTo(-r * 0.14, -r * 1.7);
  ctx.moveTo(r * 0.46, -r * 1.78);
  ctx.lineTo(r * 0.14, -r * 1.7);
  ctx.stroke();

  // Hat: brim + curved cone.
  const hat = HAT[g.kind] ?? '#5a6d8c';
  ctx.fillStyle = hat;
  ell(ctx, 0, -r * 1.78, r * 0.82, r * 0.24);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-r * 0.62, -r * 1.82);
  ctx.quadraticCurveTo(-r * 0.2, -r * 2.7, r * 0.12, -r * 3.05);
  ctx.quadraticCurveTo(r * 0.3, -r * 2.5, r * 0.62, -r * 1.82);
  ctx.closePath();
  ctx.fill();
  // Hat sheen.
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.moveTo(-r * 0.4, -r * 1.9);
  ctx.quadraticCurveTo(-r * 0.15, -r * 2.5, r * 0.02, -r * 2.8);
  ctx.quadraticCurveTo(r * 0.05, -r * 2.4, -r * 0.12, -r * 1.92);
  ctx.closePath();
  ctx.fill();
  if (def.boss) {
    // Gold band.
    ctx.fillStyle = '#d9b44a';
    ctx.fillRect(-r * 0.66, -r * 1.98, r * 1.32, r * 0.16);
  }
  // Hit flash.
  if (g.flash > 0) {
    ctx.globalAlpha = Math.min(1, g.flash * 8) * 0.75;
    ctx.fillStyle = '#ffffff';
    ell(ctx, 0, -r * 0.95, r * 0.92, r * 1.04);
    ctx.fill();
    ctx.globalAlpha = alpha;
  }

  ctx.restore();

  // Health bar (only when hurt — total information, low clutter).
  ctx.globalAlpha = alpha;
  if (g.hp < g.maxHp - 0.5 && g.splashing <= 0) {
    const w = r * 2.2;
    const hx = x - w / 2;
    const hy = y - r * 3.5 * scale - 6;
    const pct = Math.max(0, Math.min(1, g.hp / g.maxHp));
    ctx.fillStyle = 'rgba(18,24,12,0.5)';
    ctx.beginPath();
    ctx.roundRect(hx - 1, hy - 1, w + 2, 5, 2.5);
    ctx.fill();
    ctx.fillStyle = pct > 0.5 ? '#7ec850' : pct > 0.25 ? '#e8b23a' : '#e0564a';
    ctx.beginPath();
    ctx.roundRect(hx, hy, w * pct, 3, 1.5);
    ctx.fill();
  }
  // Slowed badge.
  if (g.slow < 1 && g.splashing <= 0) {
    ctx.fillStyle = '#4d8a38';
    ell(ctx, x + r * 0.9, y - r * 3.1, 3.4, 2.2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ---- fountain ---------------------------------------------------------------

function drawFountain(ctx: CanvasRenderingContext2D, game: Game, time: number): void {
  const { x, y, r } = FOUNTAIN;
  const level = Math.max(0, game.water / START_WATER);

  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ell(ctx, x, y + 9, r * 1.12, r * 0.42);
  ctx.fill();

  // Basin.
  const sg = ctx.createRadialGradient(x - r * 0.4, y - r * 0.5, r * 0.2, x, y, r * 1.15);
  sg.addColorStop(0, '#ccd1d8');
  sg.addColorStop(1, '#949ba6');
  ctx.fillStyle = sg;
  ell(ctx, x, y, r, r * 0.92);
  ctx.fill();
  ctx.strokeStyle = '#767d88';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Rim.
  ctx.strokeStyle = '#d5d9de';
  ctx.lineWidth = 7;
  ell(ctx, x, y, r - 5, (r - 5) * 0.92);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(120,128,138,0.6)';
  ctx.lineWidth = 2.5;
  ell(ctx, x, y, r - 10, (r - 10) * 0.92);
  ctx.stroke();

  // Inner bowl (wet stone).
  ctx.fillStyle = '#5b6470';
  ell(ctx, x, y, r - 13, (r - 13) * 0.92);
  ctx.fill();

  // Water.
  if (level > 0) {
    const wr = (r - 14) * (0.5 + 0.5 * level);
    const wg = ctx.createRadialGradient(x - wr * 0.3, y - wr * 0.35, wr * 0.1, x, y, wr);
    wg.addColorStop(0, '#9adcf4');
    wg.addColorStop(0.55, '#4fb0d8');
    wg.addColorStop(1, '#1f7fae');
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = wg;
    ell(ctx, x, y, wr, wr * 0.92);
    ctx.fill();
    ctx.globalAlpha = 1;
    // Foam ring at the waterline.
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ell(ctx, x, y, wr - 1.5, (wr - 1.5) * 0.92);
    ctx.stroke();
    // Slow caustic sparkles.
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 3; i++) {
      const a = time * 0.5 + (i * TAU) / 3;
      const cx = x + Math.cos(a) * wr * 0.45;
      const cy = y + Math.sin(a) * wr * 0.4;
      ctx.beginPath();
      ctx.arc(cx, cy, 5 + i * 2, a, a + 1.1);
      ctx.stroke();
    }
  } else {
    // Dry basin: cracked wet stone.
    ctx.strokeStyle = '#49525c';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + 0.4;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * 6, y + Math.sin(a) * 5);
      ctx.lineTo(x + Math.cos(a + 0.3) * (r - 20), y + Math.sin(a + 0.3) * (r - 22));
      ctx.stroke();
    }
  }

  // Centre tiers: two cylinders + an orb, standing in the water.
  const cyl = (cy: number, rx: number, h: number, side: string, top: string): void => {
    const sg2 = ctx.createLinearGradient(x - rx, 0, x + rx, 0);
    sg2.addColorStop(0, side);
    sg2.addColorStop(0.5, '#cdd2d8');
    sg2.addColorStop(1, side);
    ctx.fillStyle = sg2;
    ctx.fillRect(x - rx, cy - h, rx * 2, h);
    ctx.fillStyle = top;
    ell(ctx, x, cy - h, rx, rx * 0.36);
    ctx.fill();
    ctx.strokeStyle = 'rgba(110,118,128,0.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
  };
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ell(ctx, x, y + 2, 18, 6);
  ctx.fill();
  cyl(y - 4, 13, 14, '#9aa0a8', '#d3d7dc');
  cyl(y - 18, 8, 12, '#a6acb4', '#dcdfe3');
  ctx.fillStyle = '#e6e9ec';
  ell(ctx, x, y - 34, 4.5, 4.5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(110,118,128,0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Spout spray while there is water.
  if (level > 0) {
    ctx.fillStyle = 'rgba(190,232,248,0.9)';
    for (let k = 0; k < 3; k++) {
      const dir = k - 1;
      for (let i = 0; i < 4; i++) {
        const t = (time * 1.35 + k * 0.19 + i * 0.125) % 0.5;
        const px = x + dir * 34 * t;
        const py = y - 36 - 16 * t + 240 * t * t;
        ell(ctx, px, py, Math.max(0.6, 2 - t * 1.6), Math.max(0.8, 2.6 - t * 1.8));
        ctx.fill();
      }
    }
  }
}

// ---- shots + towers (round 2 fills these in) ---------------------------------

function drawShot(ctx: CanvasRenderingContext2D, s: Shot): void {
  if (s.kind === 'tongue') {
    ctx.strokeStyle = '#e8798f';
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(s.tx, s.ty);
    ctx.stroke();
    ctx.fillStyle = '#f2a0b0';
    ell(ctx, s.tx, s.ty, 3.4, 3.4);
    ctx.fill();
  } else {
    ctx.fillStyle = '#5db8e0';
    ell(ctx, s.x, s.y, 3.6, 3.6);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ell(ctx, s.x - 1.2, s.y - 1.2, 1.2, 1.2);
    ctx.fill();
  }
}

/** Tower art at the origin (ground = 0,0). Shared with the dock icons. */
export function drawTowerArt(
  ctx: CanvasRenderingContext2D,
  kind: TowerKind,
  level: number,
  t: number,
  aim: number,
): void {
  if (kind === 'frog') {
    ctx.fillStyle = '#4d8a38';
    ell(ctx, 0, 0, 16, 7);
    ctx.fill();
    ctx.fillStyle = '#37792f';
    ell(ctx, 0, -1, 13, 5);
    ctx.fill();
    ctx.fillStyle = '#58a83c';
    ell(ctx, 0, -8, 9, 7.5);
    ctx.fill();
    ctx.fillStyle = '#cfe6a8';
    ell(ctx, 0, -5.5, 5.5, 4);
    ctx.fill();
    ctx.fillStyle = '#58a83c';
    ell(ctx, -5, -14, 3.6, 3.6);
    ctx.fill();
    ell(ctx, 5, -14, 3.6, 3.6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ell(ctx, -5, -14.6, 2.3, 2.3);
    ctx.fill();
    ell(ctx, 5, -14.6, 2.3, 2.3);
    ctx.fill();
    ctx.fillStyle = '#20242c';
    const px = Math.cos(aim) * 0.9;
    const py = Math.sin(aim) * 0.9;
    ell(ctx, -5 + px, -14.6 + py, 1.1, 1.1);
    ctx.fill();
    ell(ctx, 5 + px, -14.6 + py, 1.1, 1.1);
    ctx.fill();
  } else if (kind === 'vine') {
    ctx.fillStyle = '#6d4a2f';
    ell(ctx, 0, 0, 14, 6);
    ctx.fill();
    ctx.strokeStyle = '#37792f';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i - 2) * 0.55;
      const sway = Math.sin(t * 2 + i * 1.7) * 0.18;
      const ex = Math.cos(a + sway) * 14;
      const ey = -10 + Math.sin(a + sway) * 5;
      ctx.beginPath();
      ctx.moveTo(0, -2);
      ctx.quadraticCurveTo(Math.cos(a) * 7, -7, ex, ey);
      ctx.stroke();
      ctx.fillStyle = '#4d8a38';
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(a + sway + 0.6);
      ell(ctx, 0, 0, 3.4, 1.8);
      ctx.fill();
      ctx.restore();
    }
  } else if (kind === 'sprinkler') {
    ctx.fillStyle = '#8a8f98';
    ctx.fillRect(-2.5, -12, 5, 12);
    ctx.fillStyle = '#6f747c';
    ell(ctx, 0, 0, 7, 3);
    ctx.fill();
    const spin = t * 5;
    ctx.strokeStyle = '#b8933a';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const a = spin + (i * TAU) / 3;
      const ex = Math.cos(a) * 9;
      const ey = -13 + Math.sin(a) * 3.5;
      ctx.beginPath();
      ctx.moveTo(0, -13);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.fillStyle = '#e8c86a';
      ell(ctx, ex, ey, 1.6, 1.6);
      ctx.fill();
    }
    ctx.fillStyle = '#d9b44a';
    ell(ctx, 0, -13, 5, 4);
    ctx.fill();
  } else {
    // statue
    ctx.fillStyle = '#aab0b8';
    ctx.fillRect(-9, -8, 18, 8);
    ctx.fillStyle = '#c2c7cd';
    ell(ctx, 0, -8, 9, 3);
    ctx.fill();
    ctx.fillStyle = '#cfd4da';
    ctx.save();
    ctx.translate(-8, -15);
    ctx.rotate(-0.5);
    ell(ctx, 0, 0, 3.6, 6);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(8, -15);
    ctx.rotate(0.5);
    ell(ctx, 0, 0, 3.6, 6);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#dcdfe3';
    ell(ctx, 0, -14, 8, 5);
    ctx.fill();
    ctx.fillStyle = '#e6e9ec';
    ell(ctx, 0, -21, 5, 5.5);
    ctx.fill();
    // faint glow in the eyes while the gaze is charged
    const charge = Math.max(0, 1 - Math.abs(((t * 0.55) % 1) - 0.5) * 6);
    if (charge > 0) {
      ctx.fillStyle = `rgba(160,220,255,${0.5 * charge})`;
      ell(ctx, -1.8, -21.5, 1, 1);
      ctx.fill();
      ell(ctx, 1.8, -21.5, 1, 1);
      ctx.fill();
    }
  }
  // Level pips.
  ctx.fillStyle = '#d9b44a';
  for (let i = 0; i < level; i++) {
    ell(ctx, -8 + i * 8, 7, 2.2, 2.2);
    ctx.fill();
  }
}

function drawTower(ctx: CanvasRenderingContext2D, t: Tower, time: number): void {
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ell(ctx, t.x, t.y + 3, 15, 6);
  ctx.fill();
  if (t.kind === 'vine') {
    // Aura ring: the slow zone, always visible.
    const st = towerStats(t.kind, t.level);
    ctx.strokeStyle = 'rgba(126,200,80,0.22)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 5]);
    ell(ctx, t.x, t.y, st.range, st.range);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.save();
  ctx.translate(t.x, t.y);
  drawTowerArt(ctx, t.kind, t.level, t.t, t.aim);
  ctx.restore();
  void time;
}

// ---- fx ----------------------------------------------------------------------

function ring(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  ell(ctx, x, y, r, r);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 5]);
  ell(ctx, x, y, r, r);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawFx(ctx: CanvasRenderingContext2D, f: Fx): void {
  const k = Math.max(0, f.life / f.maxLife);
  switch (f.kind) {
    case 'shards': {
      ctx.save();
      ctx.globalAlpha = Math.min(1, k * 1.6);
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot ?? 0);
      ctx.fillStyle = f.color;
      ctx.fillRect(-f.size / 2, -f.size / 2, f.size, f.size * 0.72);
      ctx.restore();
      break;
    }
    case 'splash': {
      ctx.globalAlpha = k;
      ctx.fillStyle = f.color;
      ell(ctx, f.x, f.y, f.size, f.size);
      ctx.fill();
      ctx.globalAlpha = 1;
      break;
    }
    case 'ripple': {
      ctx.globalAlpha = k * 0.8;
      ctx.strokeStyle = f.color;
      ctx.lineWidth = 2;
      const rr = 6 + f.size * (1 - k);
      ell(ctx, f.x, f.y, rr, rr * 0.8);
      ctx.stroke();
      ctx.globalAlpha = 1;
      break;
    }
    case 'text': {
      ctx.globalAlpha = Math.min(1, k * 2);
      ctx.fillStyle = f.color;
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(20,30,10,0.55)';
      ctx.lineWidth = 3;
      ctx.strokeText(f.text ?? '', f.x, f.y);
      ctx.fillText(f.text ?? '', f.x, f.y);
      ctx.globalAlpha = 1;
      break;
    }
    case 'poof': {
      ctx.globalAlpha = k * 0.5;
      ctx.fillStyle = f.color;
      const rr = f.size * (1 + (1 - k) * 1.7);
      ell(ctx, f.x, f.y, rr, rr);
      ctx.fill();
      ctx.globalAlpha = 1;
      break;
    }
    case 'beam': {
      const k = Math.max(0, f.life / f.maxLife);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = `rgba(190,230,255,${0.35 * k})`;
      ctx.lineWidth = f.size * 3.2 * k + 1;
      ctx.beginPath();
      ctx.moveTo(f.x, f.y);
      ctx.lineTo(f.vx, f.vy);
      ctx.stroke();
      ctx.strokeStyle = `rgba(240,250,255,${0.9 * k})`;
      ctx.lineWidth = f.size * k + 0.6;
      ctx.beginPath();
      ctx.moveTo(f.x, f.y);
      ctx.lineTo(f.vx, f.vy);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'spark': {
      ctx.globalAlpha = k;
      ctx.fillStyle = f.color;
      ell(ctx, f.x, f.y, f.size * k, f.size * k);
      ctx.fill();
      ctx.globalAlpha = 1;
      break;
    }
  }
}

// ---- frame ---------------------------------------------------------------------

/** Dark wood the garden diorama sits on (fills the letterbox bands). */
function drawTable(ctx: CanvasRenderingContext2D, cw: number, ch: number): void {
  ctx.fillStyle = '#221809';
  ctx.fillRect(0, 0, cw, ch);
  const plank = 52;
  for (let i = 0; i * plank < ch; i++) {
    const y = i * plank;
    ctx.fillStyle = i % 2 === 0 ? '#281c0d' : '#241a0c';
    ctx.fillRect(0, y, cw, plank);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y + plank);
    ctx.lineTo(cw, y + plank);
    ctx.stroke();
    // grain
    ctx.strokeStyle = 'rgba(90,62,28,0.16)';
    ctx.lineWidth = 1;
    for (let k = 0; k < 3; k++) {
      const gy = y + 10 + k * 14 + ((i * 7 + k * 13) % 6);
      ctx.beginPath();
      ctx.moveTo(0, gy);
      for (let x = 0; x <= cw; x += 90) {
        ctx.quadraticCurveTo(x + 45, gy + (((i + k) % 2 === 0) ? 3 : -3), x + 90, gy);
      }
      ctx.stroke();
    }
  }
  // Soft light pooled around the board.
  const g = ctx.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.2, cw / 2, ch / 2, Math.max(cw, ch) * 0.75);
  g.addColorStop(0, 'rgba(255,240,200,0.07)');
  g.addColorStop(1, 'rgba(0,0,0,0.30)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, cw, ch);
}

export function drawFrame(
  ctx: CanvasRenderingContext2D,
  cw: number,
  ch: number,
  game: Game,
  view: View,
  garden: HTMLCanvasElement,
  time: number,
): void {
  // Table + letterbox.
  drawTable(ctx, cw, ch);

  const sh = game.shake;
  const shx = sh > 0 ? Math.sin(time * 61) * sh : 0;
  const shy = sh > 0 ? Math.cos(time * 53) * sh * 0.7 : 0;

  ctx.save();
  ctx.translate(view.ox + shx, view.oy + shy);
  ctx.scale(view.scale, view.scale);
  // Drop shadow so the board sits on the table.
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = '#0c1506';
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  ctx.restore();
  ctx.beginPath();
  ctx.rect(0, 0, WORLD_W, WORLD_H);
  ctx.clip();

  ctx.drawImage(garden, 0, 0);
  drawFountain(ctx, game, time);

  // Selected tower's range ring.
  if (game.selected !== null) {
    const sel = game.towers.find((tw) => tw.id === game.selected);
    if (sel !== undefined) ring(ctx, sel.x, sel.y, towerStats(sel.kind, sel.level).range);
  }

  // Depth-sorted actors.
  const actors: { y: number; draw: () => void }[] = [];
  for (const g of game.gnomes) actors.push({ y: g.y, draw: () => drawGnome(ctx, g, time) });
  for (const t of game.towers) actors.push({ y: t.y, draw: () => drawTower(ctx, t, time) });
  actors.sort((a, b) => a.y - b.y);
  for (const a of actors) a.draw();

  // Placement ghost.
  if (game.armed !== null && game.ghost !== null) {
    const gh = game.ghost;
    const ok = canPlace(gh.x, gh.y, game.towers) && game.dew >= TOWERS[game.armed].cost;
    ctx.fillStyle = ok ? 'rgba(126,200,80,0.30)' : 'rgba(224,86,74,0.30)';
    ell(ctx, gh.x, gh.y, PLACEMENT_R, PLACEMENT_R * 0.62);
    ctx.fill();
    ring(ctx, gh.x, gh.y, towerStats(game.armed, 1).range);
    ctx.save();
    ctx.globalAlpha = 0.72;
    ctx.translate(gh.x, gh.y);
    drawTowerArt(ctx, game.armed, 1, time, -Math.PI / 2);
    ctx.restore();
  }

  for (const s of game.shots) drawShot(ctx, s);
  for (const f of game.fx) drawFx(ctx, f);

  ctx.restore();
}
