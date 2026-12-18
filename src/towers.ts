/** Defender (tower) definitions, level curves and placement rules. */

import { FOUNTAIN, WORLD_H, WORLD_W } from './constants';
import { PATHS, PATH_HALF, distToPath } from './path';
import type { Tower, TowerKind } from './types';

export interface TowerDef {
  name: string;
  cost: number;
  range: number;
  /** damage per shot / beam tick */
  dmg: number;
  /** shots per second (0 = aura tower) */
  rate: number;
  /** splash radius on impact */
  splash: number;
  /** speed multiplier applied while in the aura (1 = none) */
  slow: number;
  /** damage per second while in the aura */
  dot: number;
  /** statue: the gaze pierces everything on its line */
  pierce: boolean;
  blurb: string;
}

export const TOWERS: Record<TowerKind, TowerDef> = {
  frog: {
    name: 'Frog',
    cost: 70,
    range: 115,
    dmg: 7,
    rate: 2.2,
    splash: 0,
    slow: 1,
    dot: 0,
    pierce: false,
    blurb: 'Lily-pad turret. Fast tongue flicks at one gnome at a time — the cheap workhorse.',
  },
  vine: {
    name: 'Vine',
    cost: 60,
    range: 85,
    dmg: 0,
    rate: 0,
    splash: 0,
    slow: 0.55,
    dot: 3,
    pierce: false,
    blurb: 'Snaring patch. Slows everything in range to 55% and gnaws 3 hp/s. Plant it on corners.',
  },
  sprinkler: {
    name: 'Sprinkler',
    cost: 110,
    range: 105,
    dmg: 10,
    rate: 0.9,
    splash: 48,
    slow: 1,
    dot: 0,
    pierce: false,
    blurb: 'Water bursts that splash 48px. The answer to chip swarms and Elder shards.',
  },
  statue: {
    name: 'Statue',
    cost: 180,
    range: 195,
    dmg: 34,
    rate: 0.55,
    splash: 0,
    slow: 1,
    dot: 0,
    pierce: true,
    blurb: 'Marble gaze: a piercing beam down its whole line of sight. Slow, expensive, brutal.',
  },
};

export const TOWER_ORDER: TowerKind[] = ['frog', 'vine', 'sprinkler', 'statue'];

/** Per-level multipliers (index = level - 1). */
const LVL_DMG = [1, 1.45, 2.1];
const LVL_RANGE = [1, 1.1, 1.2];
const LVL_SLOW = [0.55, 0.45, 0.35];

export interface TowerStats {
  range: number;
  dmg: number;
  rate: number;
  splash: number;
  slow: number;
  dot: number;
  pierce: boolean;
  dps: number;
}

export function towerStats(kind: TowerKind, level: number): TowerStats {
  const d = TOWERS[kind];
  const li = Math.max(0, Math.min(2, level - 1));
  const dmg = d.dmg * LVL_DMG[li]!;
  const rate = d.rate * (1 + li * 0.08);
  return {
    range: d.range * LVL_RANGE[li]!,
    dmg,
    rate,
    splash: d.splash * (1 + li * 0.15),
    slow: kind === 'vine' ? LVL_SLOW[li]! : d.slow,
    dot: d.dot * LVL_DMG[li]!,
    pierce: d.pierce,
    dps: kind === 'vine' ? d.dot * LVL_DMG[li]! : dmg * rate,
  };
}

/** Cost to go from `level` to level+1 (level 1..2 only). */
export function upgradeCost(kind: TowerKind, level: number): number {
  const d = TOWERS[kind];
  if (level >= 3) return 0;
  return Math.round(d.cost * (level === 1 ? 0.9 : 1.4));
}

/** 70% of what went in. */
export function sellValue(t: Tower): number {
  return Math.round(t.invested * 0.7);
}

const TOWER_R = 20;

/** Placement rules: off the paths, off the fountain, off the hedge, off other towers. */
export function canPlace(x: number, y: number, towers: Tower[]): boolean {
  if (x < 34 || x > WORLD_W - 34 || y < 34 || y > WORLD_H - 34) return false;
  if (Math.hypot(x - FOUNTAIN.x, y - FOUNTAIN.y) < FOUNTAIN.r + TOWER_R + 6) return false;
  for (const p of PATHS) {
    if (distToPath(p, x, y) < PATH_HALF + TOWER_R + 4) return false;
  }
  for (const t of towers) {
    if (Math.hypot(x - t.x, y - t.y) < TOWER_R * 2 + 2) return false;
  }
  return true;
}

export const PLACEMENT_R = TOWER_R;
