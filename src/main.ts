/** Boot: canvas, loop, input, debug handle. */

import './style.css';
import { FOUNTAIN, START_WATER, SUBSTEP, WORLD_H, WORLD_W } from './constants';
import { GNOMES } from './gnomes';
import { renderGarden } from './garden';
import { PATHS, pointAt } from './path';
import { drawFrame, fitView, toWorld, type View } from './render';
import { Game } from './state';
import { SOUTH_GATE_WAVE } from './waves';
import { buildUi } from './ui';
import { attachAudio, makeAudio } from './audio';
import type { GnomeKind, TowerKind } from './types';

const app = document.querySelector<HTMLElement>('#app');
if (app === null) throw new Error('Missing #app in index.html');

const game = new Game();
const bus = makeAudio();
attachAudio(game, bus);

const canvas = document.createElement('canvas');
canvas.id = 'board';
app.appendChild(canvas);
const ctx2d = canvas.getContext('2d');
if (ctx2d === null) throw new Error('No 2d context');
// TS7: narrowing does not carry into closures; alias it.
const ctx: CanvasRenderingContext2D = ctx2d;

let view: View = fitView(1, 1);
let cw = 1;
let ch = 1;

/** Landscape centres the board; portrait anchors it under the HUD and reserves the dock strip. */
function computeView(): void {
  const rootStyle = document.documentElement.style;
  if (ch <= cw) {
    view = fitView(cw, ch);
    rootStyle.setProperty('--board-bottom', `${ch}px`);
    rootStyle.setProperty('--dock-top', `${Math.max(0, ch - 118)}px`);
    return;
  }
  const hudEl = document.querySelector<HTMLElement>('#hud');
  const hudH = hudEl === null ? 0 : hudEl.offsetHeight;
  const top = 32 + hudH + 8;
  const scale = Math.min(cw / WORLD_W, (ch - top - 8) / WORLD_H);
  const ox = (cw - WORLD_W * scale) / 2;
  const oy = top;
  view = { scale, ox, oy };
  // The dock hangs off the board's bottom edge in portrait.
  rootStyle.setProperty('--board-bottom', `${oy + WORLD_H * scale}px`);
  rootStyle.setProperty('--dock-top', `${oy + WORLD_H * scale + 8}px`);
}

function resize(): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  cw = canvas.clientWidth || window.innerWidth;
  ch = canvas.clientHeight || window.innerHeight;
  canvas.width = Math.max(1, Math.round(cw * dpr));
  canvas.height = Math.max(1, Math.round(ch * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  computeView();
}

new ResizeObserver(resize).observe(canvas);
resize();

let garden = renderGarden(false);
let southOpen = false;

const ui = buildUi(game, {
  onStart: () => {
    bus.resume();
    game.start();
  },
  onRetry: () => {
    southOpen = false;
    garden = renderGarden(false);
    bus.resume();
    game.start();
  },
  onRush: () => game.rush(),
  onPause: () => {
    game.paused = !game.paused;
  },
  onSpeed: () => {
    game.speed = game.speed === 1 ? 2 : 1;
  },
  onMute: () => {
    bus.setMuted(!bus.muted());
    ui.setMuteIcon(bus.muted());
  },
  onArm: (kind) => {
    game.arm(game.armed === kind ? null : kind);
    ui.hideInspector();
  },
  onUpgrade: () => game.upgradeSelected(),
  onSell: () => game.sellSelected(),
  onTarget: () => game.cycleTarget(),
  onClose: () => game.select(null),
});

game.on((ev) => ui.handleEvent(ev));

// The HUD exists now; re-measure the view against it.
new ResizeObserver(resize).observe(document.querySelector<HTMLElement>('#hud')!);
resize();
ui.setMuteIcon(bus.muted());

// Taps: place armed towers, select towers, inspect gnomes, poke the fountain.
canvas.addEventListener('pointerdown', (e) => {
  bus.resume();
  if (game.phase !== 'playing') return;
  const rect = canvas.getBoundingClientRect();
  const w = toWorld(view, e.clientX - rect.left, e.clientY - rect.top);
  if (game.armed !== null) {
    game.place(w.x, w.y);
    return;
  }
  const t = game.towers.find((tw) => Math.hypot(tw.x - w.x, tw.y - w.y) < 24);
  if (t !== undefined) {
    game.select(t.id);
    ui.hideInspector();
    return;
  }
  const gn = game.gnomes.find(
    (g) =>
      !g.dead &&
      g.splashing <= 0 &&
      Math.hypot(g.x - w.x, g.y - 10 - w.y) < GNOMES[g.kind].r + 10,
  );
  if (gn !== undefined) {
    const sx = view.ox + gn.x * view.scale;
    const sy = view.oy + gn.y * view.scale;
    ui.showInspector(gn, sx, sy);
    game.select(null);
    return;
  }
  if (Math.hypot(w.x - FOUNTAIN.x, w.y - FOUNTAIN.y) < FOUNTAIN.r + 12) {
    game.toast(`The fountain holds ${game.water} of ${START_WATER} splashes.`, 'info');
  }
  game.select(null);
  ui.hideInspector();
});

canvas.addEventListener('pointermove', (e) => {
  if (game.armed === null || game.phase !== 'playing') return;
  const rect = canvas.getBoundingClientRect();
  const w = toWorld(view, e.clientX - rect.left, e.clientY - rect.top);
  game.setGhost(w.x, w.y);
});

canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  game.arm(null);
});

// Keyboard conveniences.
window.addEventListener('keydown', (e) => {
  if (e.key === 'p' || e.key === 'P') game.paused = !game.paused;
  if (e.key === 'f' || e.key === 'F') game.speed = game.speed === 1 ? 2 : 1;
  if (e.key === 'n' || e.key === 'N') game.rush();
  if (e.key === 'Escape') {
    game.arm(null);
    game.select(null);
    ui.hideInspector();
  }
  const kinds: TowerKind[] = ['frog', 'vine', 'sprinkler', 'statue'];
  const idx = ['1', '2', '3', '4'].indexOf(e.key);
  if (idx >= 0 && game.phase === 'playing') game.arm(kinds[idx] ?? null);
});

let last = performance.now();
let acc = 0;

function frame(now: number): void {
  requestAnimationFrame(frame);
  try {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.1) dt = 0.1;
    if (game.phase === 'playing' && !game.paused) {
      acc += dt * game.speed;
      while (acc >= SUBSTEP) {
        game.update(SUBSTEP);
        acc -= SUBSTEP;
      }
    } else {
      acc = 0;
    }
    if (!southOpen && game.wave >= SOUTH_GATE_WAVE) {
      southOpen = true;
      garden = renderGarden(true);
    }
    bus.tick(dt, game.phase === 'playing' && !game.paused);
    drawFrame(ctx, cw, ch, game, view, garden, now / 1000);
    ui.update(game);
  } catch (err) {
    // Never let one bad frame kill the loop silently.
    (window as unknown as Record<string, unknown>).lastFrameError =
      err instanceof Error ? err.stack : String(err);
  }
}

requestAnimationFrame(frame);

// Debug handle for headless verification.
(window as unknown as Record<string, unknown>).garden = {
  game,
  audio: bus,
  start: () => game.start(),
  addDew: (n: number) => {
    game.dew += n;
  },
  setWater: (n: number) => {
    game.water = n;
  },
  spawn: (kind: GnomeKind, path = 0) => game.spawnNow(kind, path),
  reach: (path = 0) => PATHS[path]?.reach ?? 0,
  pos: (path = 0, d = 0) => {
    const p = pointAt(PATHS[path] ?? PATHS[0]!, d);
    return { x: p.x, y: p.y };
  },
  skipLull: () => {
    game.nextIn = 0.001;
  },
  view: () => view,
  world: { W: WORLD_W, H: WORLD_H },
};
