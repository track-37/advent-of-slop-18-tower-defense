/** Core game state and simulation for Garden Stand. */

import {
  BEST_KEY,
  FIRST_LULL,
  FOUNTAIN,
  LULL,
  MILESTONE_T,
  RUSH_RATE,
  START_DEW,
  START_WATER,
  rng,
} from './constants';
import { GNOMES } from './gnomes';
import { PATHS, pointAt } from './path';
import { buildWave, hpScale, speedScale, waveSummary } from './waves';
import type { Fx, Gnome, GnomeKind, Phase, Shot, SpawnEvent, Tower, WaveState } from './types';

export type GameEvent =
  | { type: 'toast'; text: string; tone: 'info' | 'good' | 'bad' }
  | { type: 'wave'; n: number }
  | { type: 'milestone' }
  | { type: 'over' }
  | { type: 'splash'; water: number }
  | { type: 'shatter'; kind: GnomeKind };

export interface BestRun {
  time: number;
  wave: number;
  shatters: number;
}

export interface PreviewChip {
  kind: GnomeKind;
  count: number;
}

function loadBest(): BestRun | null {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as BestRun;
    if (typeof v.time !== 'number') return null;
    return v;
  } catch {
    return null;
  }
}

function saveBest(b: BestRun): void {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(b));
  } catch {
    /* private mode etc. */
  }
}

export class Game {
  phase: Phase = 'title';
  /** survived seconds (sim time) */
  time = 0;
  water = START_WATER;
  dew = START_DEW;
  /** last wave that started (0 before the first) */
  wave = 0;
  waveState: WaveState = 'lull';
  /** lull countdown */
  nextIn = FIRST_LULL;
  /** seconds since the current wave started */
  waveT = 0;
  pending: SpawnEvent[] = [];
  gnomes: Gnome[] = [];
  towers: Tower[] = [];
  shots: Shot[] = [];
  fx: Fx[] = [];
  shake = 0;
  shatters = 0;
  leaks = 0;
  speed: 1 | 2 = 1;
  paused = false;
  milestoneDone = false;
  best: BestRun | null = loadBest();
  private nextId = 1;
  private listeners: ((ev: GameEvent) => void)[] = [];
  private previewWave = -1;
  private previewCache: PreviewChip[] = [];

  on(fn: (ev: GameEvent) => void): void {
    this.listeners.push(fn);
  }

  emit(ev: GameEvent): void {
    for (const fn of this.listeners) fn(ev);
  }

  toast(text: string, tone: 'info' | 'good' | 'bad' = 'info'): void {
    this.emit({ type: 'toast', text, tone });
  }

  /** Preview of the upcoming wave (cached per wave number). */
  preview(): PreviewChip[] {
    const n = this.wave + 1;
    if (this.previewWave !== n) {
      this.previewWave = n;
      this.previewCache = waveSummary(n);
    }
    return this.previewCache;
  }

  start(): void {
    this.reset();
    this.phase = 'playing';
    this.toast('Hold the fountain. The gnomes are coming.', 'info');
  }

  reset(): void {
    this.phase = 'title';
    this.time = 0;
    this.water = START_WATER;
    this.dew = START_DEW;
    this.wave = 0;
    this.waveState = 'lull';
    this.nextIn = FIRST_LULL;
    this.waveT = 0;
    this.pending = [];
    this.gnomes = [];
    this.towers = [];
    this.shots = [];
    this.fx = [];
    this.shake = 0;
    this.shatters = 0;
    this.leaks = 0;
    this.speed = 1;
    this.paused = false;
    this.milestoneDone = false;
    this.best = loadBest();
    this.previewWave = -1;
  }

  /** Call the next wave early for bonus dew. */
  rush(): void {
    if (this.phase !== 'playing' || this.waveState !== 'lull') return;
    const bonus = Math.max(1, Math.round(this.nextIn * RUSH_RATE));
    this.dew += bonus;
    this.toast(`Called wave ${this.wave + 1} early: +${bonus} dew`, 'good');
    this.nextIn = 0.001;
  }

  /** Spawn a gnome right now, regardless of wave state (debug/tests). */
  spawnNow(kind: GnomeKind, path = 0): void {
    this.spawn({ t: 0, kind, path });
  }

  private startWave(n: number): void {
    this.wave = n;
    this.waveState = 'spawning';
    this.waveT = 0;
    const plan = buildWave(n);
    this.pending = plan.events;
    for (const note of plan.notes) this.toast(note, 'bad');
    this.emit({ type: 'wave', n });
  }

  private spawn(ev: SpawnEvent): void {
    const def = GNOMES[ev.kind];
    const hp = Math.round(def.hp * hpScale(this.wave));
    const path = PATHS[ev.path] ?? PATHS[0]!;
    const p = pointAt(path, 0);
    const r = rng(this.nextId * 7919 + this.wave);
    this.gnomes.push({
      id: this.nextId++,
      kind: ev.kind,
      path: ev.path,
      dist: 0,
      hp,
      maxHp: hp,
      speed: def.speed * speedScale(this.wave),
      slow: 1,
      slowT: 0,
      x: p.x,
      y: p.y,
      angle: p.angle,
      flip: Math.cos(p.angle) < 0 ? -1 : 1,
      wob: r() * Math.PI * 2,
      seed: Math.floor(r() * 1e9),
      dead: false,
      splashing: 0,
    });
  }

  /** Apply damage; handles death, bounty and the Elder's shard swarm. */
  hurt(g: Gnome, dmg: number): void {
    if (g.dead || g.splashing > 0) return;
    g.hp -= dmg;
    if (g.hp > 0) return;
    g.dead = true;
    this.shatters++;
    const def = GNOMES[g.kind];
    this.dew += def.bounty;
    this.emit({ type: 'shatter', kind: g.kind });
    this.addShards(g.x, g.y - 10, def.boss ? 26 : 10, g.seed);
    this.addText(g.x, g.y - 26, `+${def.bounty}`, '#eaf6ff');
    if (def.boss) {
      // The Elder shatters into a swarm of chips at its position.
      this.shake = Math.min(this.shake + 6, 10);
      const path = PATHS[g.path] ?? PATHS[0]!;
      const rr = rng(g.seed);
      for (let i = 0; i < 6; i++) {
        const d = Math.max(0, g.dist - 10 - i * 14 - rr() * 8);
        const hp = Math.round(GNOMES.chip.hp * hpScale(this.wave));
        const p = pointAt(path, d);
        this.gnomes.push({
          id: this.nextId++,
          kind: 'chip',
          path: g.path,
          dist: d,
          hp,
          maxHp: hp,
          speed: GNOMES.chip.speed * speedScale(this.wave),
          slow: 1,
          slowT: 0,
          x: p.x,
          y: p.y,
          angle: p.angle,
          flip: Math.cos(p.angle) < 0 ? -1 : 1,
          wob: rr() * Math.PI * 2,
          seed: Math.floor(rr() * 1e9),
          dead: false,
          splashing: 0,
        });
      }
      this.toast('Elder Bore shattered — the shards are alive!', 'bad');
    }
  }

  private splashIn(g: Gnome): void {
    const def = GNOMES[g.kind];
    g.splashing = 1.0;
    this.leaks++;
    this.water = Math.max(0, this.water - def.splash);
    this.shake = Math.min(this.shake + (def.boss ? 8 : 3), 12);
    // Splash at the rim, on the gnome's side of the basin.
    const path = PATHS[g.path] ?? PATHS[0]!;
    const p = pointAt(path, path.reach);
    this.addSplash(p.x, p.y);
    this.fx.push({
      kind: 'ripple',
      x: FOUNTAIN.x,
      y: FOUNTAIN.y,
      vx: 0,
      vy: 0,
      life: 0.9,
      maxLife: 0.9,
      size: FOUNTAIN.waterR,
      color: 'rgba(120,200,235,0.8)',
    });
    this.emit({ type: 'splash', water: this.water });
    if (this.water === 3) this.toast('The fountain is low: 3 splashes left.', 'bad');
    if (this.water === 1) this.toast('One splash left!', 'bad');
    if (this.water <= 0) this.gameOver();
  }

  private gameOver(): void {
    this.phase = 'over';
    const run: BestRun = { time: this.time, wave: this.wave, shatters: this.shatters };
    if (this.best === null || run.time > this.best.time) {
      this.best = run;
      saveBest(run);
      this.toast('A new longest hold!', 'good');
    }
    this.emit({ type: 'over' });
  }

  // ---- fx helpers -------------------------------------------------------

  addShards(x: number, y: number, n: number, seed: number): void {
    const r = rng(seed);
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const sp = 60 + r() * 160;
      this.fx.push({
        kind: 'shards',
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 90,
        life: 0.7 + r() * 0.5,
        maxLife: 1.1,
        size: 2 + r() * 3.5,
        color: r() < 0.75 ? '#f4f2ec' : '#d8d4c8',
        rot: r() * Math.PI,
        vr: (r() - 0.5) * 12,
      });
    }
    this.fx.push({
      kind: 'poof',
      x,
      y,
      vx: 0,
      vy: 0,
      life: 0.3,
      maxLife: 0.3,
      size: 16,
      color: 'rgba(255,255,255,0.7)',
    });
  }

  addSplash(x: number, y: number): void {
    const r = rng(Math.floor(x * 31 + y * 7));
    for (let i = 0; i < 14; i++) {
      const a = -Math.PI / 2 + (r() - 0.5) * 2.2;
      const sp = 70 + r() * 130;
      this.fx.push({
        kind: 'splash',
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.5 + r() * 0.4,
        maxLife: 0.9,
        size: 2 + r() * 2.5,
        color: r() < 0.5 ? '#7cc7e8' : '#a8dcf2',
      });
    }
  }

  addText(x: number, y: number, text: string, color: string): void {
    this.fx.push({
      kind: 'text',
      x,
      y,
      vx: 0,
      vy: -26,
      life: 1.0,
      maxLife: 1.0,
      size: 13,
      color,
      text,
    });
  }

  // ---- main update ------------------------------------------------------

  update(dt: number): void {
    if (this.phase !== 'playing' || this.paused) return;
    this.time += dt;

    if (!this.milestoneDone && this.time >= MILESTONE_T) {
      this.milestoneDone = true;
      this.emit({ type: 'milestone' });
      this.toast('One minute held. The garden believes in you.', 'good');
    }

    // Wave scheduling.
    if (this.waveState === 'lull') {
      this.nextIn -= dt;
      if (this.nextIn <= 0) this.startWave(this.wave + 1);
    } else {
      this.waveT += dt;
      while (this.pending.length > 0 && this.pending[0]!.t <= this.waveT) {
        this.spawn(this.pending.shift()!);
      }
      if (this.pending.length === 0) this.waveState = 'clearing';
      if (this.waveState === 'clearing' && this.gnomes.length === 0 && this.phase === 'playing') {
        const bonus = 20 + this.wave * 5;
        this.dew += bonus;
        this.waveState = 'lull';
        this.nextIn = LULL;
        this.previewWave = -1;
        this.toast(`Wave ${this.wave} held: +${bonus} dew`, 'good');
      }
    }

    // Gnomes.
    for (const g of this.gnomes) {
      if (g.splashing > 0) {
        g.splashing -= dt;
        continue;
      }
      if (g.dead) continue;
      const def = GNOMES[g.kind];
      if (g.slowT > 0) {
        g.slowT -= dt;
        if (g.slowT <= 0) g.slow = 1;
      }
      if (def.regen !== undefined && g.hp < g.maxHp) {
        g.hp = Math.min(g.maxHp, g.hp + def.regen * dt);
      }
      g.dist += g.speed * g.slow * dt;
      g.wob += dt * (5 + g.speed / 18);
      const path = PATHS[g.path] ?? PATHS[0]!;
      if (g.dist >= path.reach) {
        g.dist = path.reach;
        this.splashIn(g);
        continue;
      }
      const p = pointAt(path, g.dist);
      g.x = p.x;
      g.y = p.y;
      g.angle = p.angle;
      const cx = Math.cos(p.angle);
      if (cx < -0.25) g.flip = -1;
      else if (cx > 0.25) g.flip = 1;
    }
    this.gnomes = this.gnomes.filter((g) => !g.dead && g.splashing <= 0);

    // Shots (towers arrive next round).
    this.updateShots(dt);

    // Towers.
    this.updateTowers(dt);

    // fx + shake.
    for (const f of this.fx) {
      f.life -= dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (f.kind === 'shards') f.vy += 420 * dt;
      if (f.kind === 'splash') f.vy += 300 * dt;
      if (f.rot !== undefined && f.vr !== undefined) f.rot += f.vr * dt;
    }
    this.fx = this.fx.filter((f) => f.life > 0);
    if (this.fx.length > 420) this.fx.splice(0, this.fx.length - 420);
    this.shake = Math.max(0, this.shake - dt * 14);
  }

  private updateShots(dt: number): void {
    for (const s of this.shots) {
      s.life -= dt;
      const target = this.gnomes.find((g) => g.id === s.target && !g.dead);
      if (target) {
        s.tx = target.x;
        s.ty = target.y - 8;
      }
      const dx = s.tx - s.x;
      const dy = s.ty - s.y;
      const d = Math.hypot(dx, dy);
      const step = s.speed * dt;
      if (d <= step || s.life <= 0) {
        // Impact.
        if (target) {
          this.hurt(target, s.dmg);
          if (s.splash > 0) {
            for (const g of this.gnomes) {
              if (g === target || g.dead || g.splashing > 0) continue;
              if (Math.hypot(g.x - s.tx, g.y - s.ty) <= s.splash) this.hurt(g, s.dmg * 0.6);
            }
          }
        }
        s.life = -1;
      } else {
        s.x += (dx / d) * step;
        s.y += (dy / d) * step;
      }
    }
    this.shots = this.shots.filter((s) => s.life > 0);
  }

  /** Round 2+: targeting and firing live here. */
  private updateTowers(_dt: number): void {
    // Intentionally empty in round 1.
  }
}
