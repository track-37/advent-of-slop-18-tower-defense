/** Wave generation: data-driven, escalating, telegraphed. */

import type { GnomeKind, SpawnEvent } from './types';

export interface WavePlan {
  events: SpawnEvent[];
  /** announcement toasts when the wave starts */
  notes: string[];
}

/** HP growth: geometric ~1.12x per wave (the 1.1–1.2 balancing band). */
export function hpScale(n: number): number {
  return Math.pow(1.12, n - 1);
}

/** Speed growth: small and capped — speed is a leak-risk multiplier. */
export function speedScale(n: number): number {
  return Math.min(1 + 0.012 * (n - 1), 1.4);
}

/** The south gate opens at this wave (telegraphed one wave earlier). */
export const SOUTH_GATE_WAVE = 7;

export function buildWave(n: number): WavePlan {
  const events: SpawnEvent[] = [];
  const notes: string[] = [];
  const south = n >= SOUTH_GATE_WAVE;

  const chipCount = Math.min(4 + Math.floor(n * 1.4), 22);
  const chipGap = Math.max(0.55, 1.5 - n * 0.05);
  const crackedCount = n >= 3 ? Math.min(1 + Math.floor((n - 3) / 2), 6) : 0;
  const paintedCount = n >= 7 ? Math.min(2 + Math.floor((n - 7) / 2), 8) : 0;
  const bossCount = n >= 5 && n % 5 === 0 ? 1 + Math.floor(n / 15) : 0;

  // Groups start staggered; the boss leads, then the swarm.
  const groups: { kind: GnomeKind; count: number; gap: number; t0: number; path: number }[] = [];
  if (bossCount > 0) groups.push({ kind: 'elder', count: bossCount, gap: 6, t0: 0, path: 0 });
  // Chips mostly north; once the south gate is open a third of them go round it.
  const chipMain = south ? Math.ceil((chipCount * 2) / 3) : chipCount;
  groups.push({ kind: 'chip', count: chipMain, gap: chipGap, t0: bossCount > 0 ? 2 : 0.5, path: 0 });
  if (crackedCount > 0)
    groups.push({ kind: 'cracked', count: crackedCount, gap: 3.2, t0: 3.5, path: 0 });
  if (paintedCount > 0)
    groups.push({ kind: 'painted', count: paintedCount, gap: 2.2, t0: 5, path: 0 });
  if (south && chipMain > 6)
    groups.push({ kind: 'chip', count: Math.floor(chipCount / 3), gap: chipGap * 1.2, t0: 4, path: 1 });

  for (const g of groups) {
    for (let j = 0; j < g.count; j++) {
      events.push({ t: g.t0 + j * g.gap, kind: g.kind, path: g.path });
    }
  }
  events.sort((a, b) => a.t - b.t);

  // Telegraph new threats and structural changes (total information).
  if (n === 3) notes.push('New threat: Cracked gnome — heavy, slow porcelain.');
  if (n === 6) notes.push('The south hedge stirs — a second gate opens next wave.');
  if (n === 7) {
    notes.push('A second gate opens in the south hedge!');
    notes.push('New threat: Painted gnome — it regrows its chips.');
  }
  if (n === SOUTH_GATE_WAVE) notes.push('A second gate opens in the south hedge!');
  if (bossCount > 0) notes.push('Elder Bore approaches. Mind the shards.');

  return { events, notes };
}

/** Composition summary for the next-wave preview chips. */
export function waveSummary(n: number): { kind: GnomeKind; count: number }[] {
  const plan = buildWave(n);
  const counts = new Map<GnomeKind, number>();
  for (const e of plan.events) counts.set(e.kind, (counts.get(e.kind) ?? 0) + 1);
  return [...counts.entries()].map(([kind, count]) => ({ kind, count }));
}
