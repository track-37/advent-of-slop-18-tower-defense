/** Shared types for Garden Stand. */

export interface Vec2 {
  x: number;
  y: number;
}

/** Gnome (enemy) kinds. All porcelain; all shatter. */
export type GnomeKind = 'chip' | 'cracked' | 'painted' | 'elder';

/** Defender (tower) kinds. */
export type TowerKind = 'frog' | 'vine' | 'sprinkler' | 'statue';

/** Per-tower target priority. */
export type TargetMode = 'first' | 'last' | 'strongest' | 'weakest' | 'closest';

export type Phase = 'title' | 'playing' | 'over';

export type WaveState = 'lull' | 'spawning' | 'clearing';

/** One scheduled spawn inside the current wave. */
export interface SpawnEvent {
  /** seconds after wave start */
  t: number;
  kind: GnomeKind;
  /** which path gate they enter from */
  path: number;
}

/** A live gnome walking a path. */
export interface Gnome {
  id: number;
  kind: GnomeKind;
  path: number;
  /** distance travelled along the path, px */
  dist: number;
  hp: number;
  maxHp: number;
  /** base speed px/s (already wave-scaled) */
  speed: number;
  /** current slow multiplier, 1 = normal (vines) */
  slow: number;
  /** slow remaining seconds */
  slowT: number;
  x: number;
  y: number;
  angle: number;
  /** facing: 1 right, -1 left (sticky, so vertical stretches don't flicker) */
  flip: number;
  /** walk-cycle phase */
  wob: number;
  /** white hit-flash timer */
  flash: number;
  /** per-gnome deterministic seed for crack patterns etc. */
  seed: number;
  dead: boolean;
  /** reached the fountain: plays the splash-in animation */
  splashing: number;
}

/** A placed defender. */
export interface Tower {
  id: number;
  kind: TowerKind;
  x: number;
  y: number;
  level: number;
  /** cooldown seconds until next shot */
  cd: number;
  /** total damage dealt (for the info card) */
  kills: number;
  /** aim angle for drawing */
  aim: number;
  /** animation phase */
  t: number;
  /** target priority */
  target: TargetMode;
  /** dew invested (base + upgrades), for the sell refund */
  invested: number;
  /** rustle sound throttle for vine auras */
  rustleT: number;
}

/** Transient visual effect. */
export interface Fx {
  kind: 'shards' | 'splash' | 'ripple' | 'text' | 'poof' | 'spark' | 'beam';
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  text?: string;
  rot?: number;
  vr?: number;
}

/** A projectile (tongue, water burst). */
export interface Shot {
  kind: 'tongue' | 'drop';
  x: number;
  y: number;
  tx: number;
  ty: number;
  speed: number;
  dmg: number;
  target: number;
  splash: number;
  life: number;
  /** tower id that fired it (kill attribution) */
  src: number;
}
