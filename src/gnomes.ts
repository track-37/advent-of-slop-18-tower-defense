/** Gnome (enemy) definitions. All porcelain; all shatter. */

import type { GnomeKind } from './types';

export interface GnomeDef {
  name: string;
  hp: number;
  /** base px/s */
  speed: number;
  /** dew paid on shatter */
  bounty: number;
  /** fountain water drunk on leak */
  splash: number;
  /** body radius, px */
  r: number;
  boss?: boolean;
  /** hp regenerated per second (painted gnome) */
  regen?: number;
  blurb: string;
}

export const GNOMES: Record<GnomeKind, GnomeDef> = {
  chip: {
    name: 'Chip gnome',
    hp: 26,
    speed: 64,
    bounty: 9,
    splash: 1,
    r: 13,
    blurb: 'Fast, fragile, everywhere. Porcelain runts on a mission to splash.',
  },
  cracked: {
    name: 'Cracked gnome',
    hp: 130,
    speed: 38,
    bounty: 22,
    splash: 2,
    r: 16,
    blurb: 'Heavy old porcelain, crazed with cracks. Slow, but it takes a beating.',
  },
  painted: {
    name: 'Painted gnome',
    hp: 52,
    speed: 52,
    bounty: 16,
    splash: 1,
    r: 14,
    regen: 3.5,
    blurb: 'Freshly kitted glaze. Regrows 3.5 hp/s — burst it down or it walks it off.',
  },
  elder: {
    name: 'Elder Bore',
    hp: 800,
    speed: 30,
    bounty: 130,
    splash: 3,
    r: 26,
    boss: true,
    blurb: 'The oldest gnome in the garden. When it shatters, the shards come back as a swarm.',
  },
};

export const GNOME_ORDER: GnomeKind[] = ['chip', 'cracked', 'painted', 'elder'];
