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
import {
  TOWERS,
  canPlace,
  sellValue,
  towerStats,
  upgradeCost,
} from './towers';
import { buildWave, hpScale, speedScale, waveSummary } from './waves';
import type { Fx, Gnome, GnomeKind, Phase, Shot, SpawnEvent, TargetMode, Tower, TowerKind, WaveState } from './types';

export type GameEvent =
  | { type: 'toast'; text: string; tone: 'info' | 'good' | 'bad' }
  | { type: 'wave'; n: number }
  | { type: 'milestone' }
  | { type: 'over' }
  | { type: 'splash'; water: number }
  | { type: 'shatter'; kind: GnomeKind }
  | { type: 'fire'; kind: 'frog' | 'sprinkler' | 'statue' }
  | { type: 'rustle' };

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
  /** tower kind armed for placement, null when idle */
  armed: TowerKind | null = null;
  /** ghost position while placing */
  ghost: { x: number; y: number } | null = null;
  /** selected tower id */
  selected: number | null = null;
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
    this.armed = null;
    this.ghost = null;
    this.selected = null;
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
      flash: 0,
      seed: Math.floor(r() * 1e9),
      dead: false,
      splashing: 0,
    });
  }

  /** Apply damage; handles death, bounty, kill attribution and the Elder's shard swarm. */
  hurt(g: Gnome, dmg: number, src = 0): void {
    if (g.dead || g.splashing > 0) return;
    g.hp -= dmg;
    g.flash = 0.1;
    if (g.hp > 0) return;
    g.dead = true;
    this.shatters++;
    const def = GNOMES[g.kind];
    this.dew += def.bounty;
    if (src > 0) {
      const tw = this.towers.find((t) => t.id === src);
      if (tw !== undefined) tw.kills++;
    }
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
          flash: 0,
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
        const bonus = 24 + this.wave * 6;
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
      if (g.flash > 0) g.flash -= dt;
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
          this.hurt(target, s.dmg, s.src);
          if (s.splash > 0) {
            for (const g of this.gnomes) {
              if (g === target || g.dead || g.splashing > 0) continue;
              if (Math.hypot(g.x - s.tx, g.y - s.ty) <= s.splash) this.hurt(g, s.dmg * 0.6, s.src);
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

  /** Targeting: filter to range, then pick by the tower's priority mode. */
  private pickTarget(t: Tower, range: number): Gnome | null {
    let best: Gnome | null = null;
    let bestScore = -Infinity;
    for (const g of this.gnomes) {
      if (g.dead || g.splashing > 0) continue;
      const d = Math.hypot(g.x - t.x, g.y - t.y);
      if (d > range + 8) continue;
      let score: number;
      switch (t.target) {
        case 'last':
          score = -g.dist;
          break;
        case 'strongest':
          score = g.hp;
          break;
        case 'weakest':
          score = -g.hp;
          break;
        case 'closest':
          score = -d;
          break;
        default:
          score = g.dist; // 'first': furthest along the path — the leak-stopper
      }
      if (score > bestScore) {
        bestScore = score;
        best = g;
      }
    }
    return best;
  }

  /** Towers: vine auras tick, shooters fire, statues pierce. */
  private updateTowers(dt: number): void {
    for (const t of this.towers) {
      t.t += dt;
      const st = towerStats(t.kind, t.level);
      if (t.kind === 'vine') {
        t.rustleT -= dt;
        let touched = false;
        for (const g of this.gnomes) {
          if (g.dead || g.splashing > 0) continue;
          if (Math.hypot(g.x - t.x, g.y - t.y) <= st.range) {
            if (st.slow < g.slow) g.slow = st.slow;
            g.slowT = Math.max(g.slowT, 0.3);
            this.hurt(g, st.dot * dt, t.id);
            touched = true;
          }
        }
        if (touched && t.rustleT <= 0) {
          t.rustleT = 0.6;
          this.emit({ type: 'rustle' });
        }
        continue;
      }
      t.cd -= dt;
      if (t.cd > 0) continue;
      const target = this.pickTarget(t, st.range);
      if (target === null) continue;
      t.cd = 1 / st.rate;
      const oy = t.y - (t.kind === 'statue' ? 22 : 14);
      t.aim = Math.atan2(target.y - 8 - oy, target.x - t.x);
      if (st.pierce) {
        const ex = t.x + Math.cos(t.aim) * st.range;
        const ey = oy + Math.sin(t.aim) * st.range;
        this.emit({ type: 'fire', kind: 'statue' });
        for (const g of this.gnomes) {
          if (g.dead || g.splashing > 0) continue;
          if (segDist(t.x, oy, ex, ey, g.x, g.y - 8) < 12) {
            this.hurt(g, st.dmg, t.id);
            this.fx.push({
              kind: 'spark',
              x: g.x,
              y: g.y - 8,
              vx: 0,
              vy: 0,
              life: 0.25,
              maxLife: 0.25,
              size: 7,
              color: '#eaf6ff',
            });
          }
        }
        this.fx.push({
          kind: 'beam',
          x: t.x,
          y: oy,
          vx: ex,
          vy: ey,
          life: 0.16,
          maxLife: 0.16,
          size: 3,
          color: '#dff3ff',
        });
      } else {
        this.emit({ type: 'fire', kind: t.kind === 'frog' ? 'frog' : 'sprinkler' });
        this.shots.push({
          kind: t.kind === 'frog' ? 'tongue' : 'drop',
          x: t.x,
          y: oy,
          tx: target.x,
          ty: target.y - 8,
          speed: t.kind === 'frog' ? 460 : 280,
          dmg: st.dmg,
          target: target.id,
          splash: st.splash,
          life: 1.4,
          src: t.id,
        });
      }
    }
  }

  // ---- placement ---------------------------------------------------------

  arm(kind: TowerKind | null): void {
    this.armed = kind;
    if (kind !== null) this.selected = null;
    if (kind === null) this.ghost = null;
  }

  setGhost(x: number | null, y = 0): void {
    this.ghost = x === null ? null : { x, y };
  }

  place(x: number, y: number): boolean {
    if (this.armed === null) return false;
    const kind = this.armed;
    const def = TOWERS[kind];
    if (this.dew < def.cost) {
      this.toast('Not enough dew for that.', 'bad');
      return false;
    }
    if (!canPlace(x, y, this.towers)) {
      this.toast('Not there — keep the path and the fountain clear.', 'bad');
      return false;
    }
    this.dew -= def.cost;
    this.towers.push({
      id: this.nextId++,
      kind,
      x,
      y,
      level: 1,
      cd: 0,
      kills: 0,
      aim: -Math.PI / 2,
      t: 0,
      target: 'first',
      invested: def.cost,
      rustleT: 0,
    });
    this.fx.push({
      kind: 'poof',
      x,
      y,
      vx: 0,
      vy: 0,
      life: 0.35,
      maxLife: 0.35,
      size: 14,
      color: 'rgba(255,255,255,0.6)',
    });
    this.arm(null);
    return true;
  }

  /** Debug/balance helper: place ignoring dew. */
  forcePlace(kind: TowerKind, x: number, y: number): void {
    this.towers.push({
      id: this.nextId++,
      kind,
      x,
      y,
      level: 1,
      cd: 0,
      kills: 0,
      aim: -Math.PI / 2,
      t: 0,
      target: 'first',
      invested: TOWERS[kind].cost,
      rustleT: 0,
    });
  }

  select(id: number | null): void {
    this.selected = id;
    if (id !== null) this.arm(null);
  }

  upgradeSelected(): void {
    const t = this.towers.find((tw) => tw.id === this.selected);
    if (t === undefined || t.level >= 3) return;
    const cost = upgradeCost(t.kind, t.level);
    if (this.dew < cost) {
      this.toast('Not enough dew to upgrade.', 'bad');
      return;
    }
    this.dew -= cost;
    t.invested += cost;
    t.level++;
    this.addText(t.x, t.y - 26, `level ${t.level}`, '#ffe9a8');
    this.fx.push({
      kind: 'poof',
      x: t.x,
      y: t.y - 10,
      vx: 0,
      vy: 0,
      life: 0.35,
      maxLife: 0.35,
      size: 12,
      color: 'rgba(255,233,168,0.7)',
    });
  }

  sellSelected(): void {
    const i = this.towers.findIndex((tw) => tw.id === this.selected);
    if (i < 0) return;
    const t = this.towers[i]!;
    const v = sellValue(t);
    this.dew += v;
    this.towers.splice(i, 1);
    this.selected = null;
    this.addText(t.x, t.y - 20, `+${v}`, '#eaf6ff');
    this.fx.push({
      kind: 'poof',
      x: t.x,
      y: t.y - 8,
      vx: 0,
      vy: 0,
      life: 0.3,
      maxLife: 0.3,
      size: 12,
      color: 'rgba(255,255,255,0.55)',
    });
  }

  cycleTarget(): void {
    const t = this.towers.find((tw) => tw.id === this.selected);
    if (t === undefined) return;
    const order: TargetMode[] = ['first', 'last', 'closest', 'strongest', 'weakest'];
    const i = order.indexOf(t.target);
    t.target = order[(i + 1) % order.length]!;
  }
}

/** Point-segment distance, for the statue's piercing line. */
function segDist(ax: number, ay: number, bx: number, by: number, px: number, py: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}
