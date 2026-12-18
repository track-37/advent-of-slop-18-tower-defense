/** World and tuning constants for Garden Stand. */

/** The garden is one fixed world; the canvas fits it (no scrolling, no panning). */
export const WORLD_W = 960;
export const WORLD_H = 600;

/** Path corridor width, px. */
export const PATH_WIDTH = 46;

/** The fountain is the base. Gnomes that reach it splash in and drink. */
export const FOUNTAIN = { x: 770, y: 372, r: 74, waterR: 58 };

/** Fountain water = lives. Each splash drinks some. */
export const START_WATER = 10;

/** Starting dew (currency). */
export const START_DEW = 130;

/** Seconds of lull between waves; the first wave waits this long after start. */
export const FIRST_LULL = 8;
export const LULL = 11;

/** Early-call bonus: dew per lull-second skipped. */
export const RUSH_RATE = 2;

/** Physics substep. */
export const SUBSTEP = 1 / 120;

/** Milestone: survive the first minute. */
export const MILESTONE_T = 60;

/** Best-run storage key. */
export const BEST_KEY = 'gardenstand.best.v1';

/** Seeded RNG (mulberry32) for deterministic decoration. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
