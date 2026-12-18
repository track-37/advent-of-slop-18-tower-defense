/** All-synth WebAudio for Garden Stand: no samples, nothing to download. */

import type { Game, GameEvent } from './state';

const MUTE_KEY = 'gardenstand.mute.v1';

export interface AudioBus {
  resume(): void;
  setMuted(m: boolean): void;
  muted(): boolean;
  state(): string | null;
  forEvent(ev: GameEvent): void;
  tick(dt: number, playing: boolean): void;
}

export function makeAudio(): AudioBus {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let muted = false;
  try {
    muted = localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    muted = false;
  }
  const last: Record<string, number> = {};

  const ensure = (): AudioContext | null => {
    if (muted) return null;
    if (ctx === null) {
      const AC = window.AudioContext;
      if (AC === undefined) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      const len = Math.floor(ctx.sampleRate * 0.5);
      noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  };

  const throttle = (name: string, ms: number): boolean => {
    const now = performance.now();
    if ((last[name] ?? -1e9) + ms > now) return false;
    last[name] = now;
    return true;
  };

  const tone = (
    type: OscillatorType,
    f0: number,
    f1: number,
    t0: number,
    dur: number,
    peak: number,
  ): void => {
    if (ctx === null || master === null) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + Math.min(0.02, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(master);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  };

  const hiss = (
    t0: number,
    dur: number,
    peak: number,
    filterType: BiquadFilterType,
    f0: number,
    f1: number,
    q = 1,
  ): void => {
    if (ctx === null || master === null || noise === null) return;
    const s = ctx.createBufferSource();
    s.buffer = noise;
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t0);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f).connect(g).connect(master);
    s.start(t0);
    s.stop(t0 + dur + 0.02);
  };

  // --- individual voices -------------------------------------------------

  const shatter = (big: boolean): void => {
    const c = ensure();
    if (c === null || !throttle(big ? 'shatterBig' : 'shatter', 60)) return;
    const t = c.currentTime;
    hiss(t, big ? 0.3 : 0.16, big ? 0.5 : 0.32, 'highpass', 2400, 900);
    const n = big ? 6 : 3;
    for (let i = 0; i < n; i++) {
      tone('sine', 1600 + Math.random() * 2600, 900, t + i * 0.015, 0.12 + Math.random() * 0.1, 0.12);
    }
    if (big) tone('sine', 160, 60, t, 0.35, 0.4);
  };

  const splash = (): void => {
    const c = ensure();
    if (c === null || !throttle('splash', 90)) return;
    const t = c.currentTime;
    hiss(t, 0.3, 0.4, 'lowpass', 1400, 260);
    tone('sine', 320, 90, t, 0.22, 0.25);
  };

  const flick = (): void => {
    const c = ensure();
    if (c === null || !throttle('flick', 70)) return;
    const t = c.currentTime;
    tone('square', 240, 90, t, 0.08, 0.1);
    hiss(t, 0.05, 0.08, 'bandpass', 3000, 1800, 2);
  };

  const drop = (): void => {
    const c = ensure();
    if (c === null || !throttle('drop', 90)) return;
    const t = c.currentTime;
    tone('sine', 480, 950, t, 0.09, 0.12);
  };

  const gaze = (): void => {
    const c = ensure();
    if (c === null || !throttle('gaze', 200)) return;
    const t = c.currentTime;
    tone('sine', 140, 140, t, 0.3, 0.1);
    tone('sine', 210, 210, t, 0.3, 0.07);
    tone('sine', 840, 620, t, 0.22, 0.04);
  };

  const rustle = (): void => {
    const c = ensure();
    if (c === null || !throttle('rustle', 240)) return;
    const t = c.currentTime;
    hiss(t, 0.09, 0.06, 'bandpass', 3200, 2200, 1.5);
  };

  const horn = (): void => {
    const c = ensure();
    if (c === null) return;
    const t = c.currentTime;
    tone('sawtooth', 110, 165, t, 0.5, 0.12);
    tone('sawtooth', 220, 330, t, 0.5, 0.05);
  };

  const fanfare = (): void => {
    const c = ensure();
    if (c === null) return;
    const t = c.currentTime;
    [523, 659, 784].forEach((f, i) => tone('triangle', f, f, t + i * 0.13, 0.22, 0.14));
  };

  const dirge = (): void => {
    const c = ensure();
    if (c === null) return;
    const t = c.currentTime;
    tone('sine', 220, 110, t, 0.9, 0.16);
    tone('sine', 165, 82, t + 0.25, 0.9, 0.12);
    hiss(t, 0.6, 0.1, 'lowpass', 800, 200);
  };

  let birdIn = 3;
  const birds = (dt: number, playing: boolean): void => {
    if (!playing || muted) return;
    birdIn -= dt;
    if (birdIn > 0) return;
    birdIn = 4 + Math.random() * 6;
    const c = ensure();
    if (c === null) return;
    const t0 = c.currentTime;
    const chirps = 2 + Math.floor(Math.random() * 3);
    const base = 1900 + Math.random() * 1400;
    for (let i = 0; i < chirps; i++) {
      const t = t0 + i * 0.11;
      tone('sine', base, base * (1.2 + Math.random() * 0.5), t, 0.07, 0.035);
    }
  };

  return {
    resume: () => {
      void ensure();
    },
    setMuted(m: boolean): void {
      muted = m;
      try {
        localStorage.setItem(MUTE_KEY, m ? '1' : '0');
      } catch {
        /* ignore */
      }
      if (m && ctx !== null) void ctx.suspend();
      if (!m) void ensure();
    },
    muted: () => muted,
    state: () => (ctx === null ? null : ctx.state),
    forEvent(ev: GameEvent): void {
      switch (ev.type) {
        case 'shatter':
          shatter(ev.kind === 'elder');
          break;
        case 'splash':
          splash();
          break;
        case 'wave':
          horn();
          break;
        case 'milestone':
          fanfare();
          break;
        case 'over':
          dirge();
          break;
        case 'fire':
          if (ev.kind === 'frog') flick();
          else if (ev.kind === 'sprinkler') drop();
          else if (ev.kind === 'statue') gaze();
          break;
        case 'rustle':
          rustle();
          break;
        default:
          break;
      }
    },
    tick(dt: number, playing: boolean): void {
      birds(dt, playing);
    },
  };
}

/** Wire a game's events into the bus. */
export function attachAudio(game: Game, bus: AudioBus): void {
  game.on((ev) => bus.forEvent(ev));
}
