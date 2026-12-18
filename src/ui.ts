/** DOM overlay: HUD, title/game-over cards, toasts. */

import { RUSH_RATE, START_WATER } from './constants';
import { GNOMES } from './gnomes';
import { drawTowerArt } from './render';
import { TOWERS, TOWER_ORDER, sellValue, towerStats, upgradeCost } from './towers';
import type { Game, GameEvent } from './state';
import type { Gnome, GnomeKind, TowerKind } from './types';

export interface UiCallbacks {
  onStart(): void;
  onRetry(): void;
  onRush(): void;
  onPause(): void;
  onSpeed(): void;
  onMute(): void;
  onArm(kind: TowerKind): void;
  onUpgrade(): void;
  onSell(): void;
  onTarget(): void;
  onClose(): void;
}

export interface Ui {
  handleEvent(ev: GameEvent): void;
  update(game: Game): void;
  showInspector(gnome: Gnome, sx: number, sy: number): void;
  hideInspector(): void;
  setMuteIcon(m: boolean): void;
}

const CHIP_COLOR: Record<GnomeKind, string> = {
  chip: '#5a6d8c',
  cracked: '#77688a',
  painted: '#a04a4a',
  elder: '#4a3a63',
};

function fmtTime(t: number): string {
  const s = Math.floor(t);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function buildUi(game: Game, cb: UiCallbacks): Ui {
  const root = document.querySelector<HTMLElement>('#app');
  if (root === null) throw new Error('Missing #app');

  root.insertAdjacentHTML(
    'beforeend',
    `
    <header class="hud" id="hud">
      <div class="hud-group">
        <span class="hud-label" title="Fountain water">Fountain</span>
        <span class="drops" id="drops"></span>
      </div>
      <div class="hud-group">
        <span class="dewdrop" title="Dew"></span>
        <b id="dew">0</b>
        <span class="hud-sep">·</span>
        <span class="hud-label">Wave</span> <b id="wave">–</b>
        <span class="hud-sep">·</span>
        <b id="clock">0:00</b>
      </div>
      <div class="hud-group hud-mid">
        <span class="hud-label" id="waveStatus">Next wave in 8s</span>
        <span class="preview" id="preview"></span>
      </div>
      <div class="hud-group">
        <button class="btn rush hidden" id="rush" type="button"></button>
        <button class="btn" id="pause" type="button" title="Pause (acts allowed while paused)">⏸</button>
        <button class="btn" id="speed" type="button" title="Game speed">1×</button>
        <button class="btn" id="mute" type="button" title="Sound on/off">🔊</button>
      </div>
    </header>
    <div class="toasts" id="toasts"></div>
    <div class="banner" id="banner"></div>
    <button class="hint" id="hint" type="button">↻ Rotate for a bigger garden</button>
    <div class="dock hidden" id="dock">
      <div class="cards" id="cards"></div>
      <div class="tpanel hidden" id="tpanel">
        <div class="tp-head"><b id="tpName"></b><span class="pips" id="tpPips"></span></div>
        <div class="tp-stats" id="tpStats"></div>
        <div class="tp-btns">
          <button class="btn" id="tpUp" type="button"></button>
          <button class="btn" id="tpSell" type="button"></button>
          <button class="btn" id="tpTarget" type="button"></button>
          <button class="btn x" id="tpClose" type="button" aria-label="Close">✕</button>
        </div>
      </div>
    </div>
    <div class="inspector hidden" id="inspector"></div>
    <div class="overlay" id="overlay">
      <div class="card" id="titleCard">
        <h1>Garden Stand</h1>
        <p class="story">
          Evil porcelain gnomes are marching across the lawn to <b>play in your fountain</b>.
          Frogs, vines, sprinklers and a marble statue hold the line — you place them, upgrade
          them, and call the waves.
        </p>
        <ul class="howto">
          <li>Defenders fire on their own; place them on the grass beside the path.</li>
          <li>Gnomes that reach the fountain drink its water. <b>Dry fountain = defeat.</b></li>
          <li>Shattered gnomes pay <b>dew</b> — spend it on defenders and upgrades.</li>
          <li>Send waves early for bonus dew. Pause anytime — you can build while paused.</li>
          <li>Survive the first minute. Then survive as long as you can.</li>
        </ul>
        <button class="btn big" id="start" type="button">Start defending</button>
        <p class="best" id="bestLine"></p>
      </div>
      <div class="card hidden" id="overCard">
        <h1>The fountain ran dry</h1>
        <p class="story">The gnomes are playing in your fountain now. Respectfully, you herded them out.</p>
        <p class="stats" id="overStats"></p>
        <p class="best" id="overBest"></p>
        <button class="btn big" id="retry" type="button">Defend again</button>
      </div>
    </div>`,
  );

  const hud = root.querySelector<HTMLElement>('#hud')!;
  const dropsEl = root.querySelector<HTMLElement>('#drops')!;
  const dewEl = root.querySelector<HTMLElement>('#dew')!;
  const waveEl = root.querySelector<HTMLElement>('#wave')!;
  const clockEl = root.querySelector<HTMLElement>('#clock')!;
  const statusEl = root.querySelector<HTMLElement>('#waveStatus')!;
  const previewEl = root.querySelector<HTMLElement>('#preview')!;
  const rushBtn = root.querySelector<HTMLButtonElement>('#rush')!;
  const pauseBtn = root.querySelector<HTMLButtonElement>('#pause')!;
  const speedBtn = root.querySelector<HTMLButtonElement>('#speed')!;
  const toastsEl = root.querySelector<HTMLElement>('#toasts')!;
  const bannerEl = root.querySelector<HTMLElement>('#banner')!;
  let bannerTimer = 0;
  function showBanner(text: string): void {
    bannerEl.textContent = text;
    bannerEl.classList.remove('show');
    void bannerEl.offsetWidth;
    bannerEl.classList.add('show');
    window.clearTimeout(bannerTimer);
    bannerTimer = window.setTimeout(() => bannerEl.classList.remove('show'), 1900);
  }
  const overlayEl = root.querySelector<HTMLElement>('#overlay')!;
  const titleCard = root.querySelector<HTMLElement>('#titleCard')!;
  const overCard = root.querySelector<HTMLElement>('#overCard')!;
  const overStats = root.querySelector<HTMLElement>('#overStats')!;
  const overBest = root.querySelector<HTMLElement>('#overBest')!;
  const bestLine = root.querySelector<HTMLElement>('#bestLine')!;
  const startBtn = root.querySelector<HTMLButtonElement>('#start')!;
  const retryBtn = root.querySelector<HTMLButtonElement>('#retry')!;
  const dockEl = root.querySelector<HTMLElement>('#dock')!;
  const cardsEl = root.querySelector<HTMLElement>('#cards')!;
  const tpanelEl = root.querySelector<HTMLElement>('#tpanel')!;
  const tpName = root.querySelector<HTMLElement>('#tpName')!;
  const tpPips = root.querySelector<HTMLElement>('#tpPips')!;
  const tpStats = root.querySelector<HTMLElement>('#tpStats')!;
  const tpUp = root.querySelector<HTMLButtonElement>('#tpUp')!;
  const tpSell = root.querySelector<HTMLButtonElement>('#tpSell')!;
  const tpTarget = root.querySelector<HTMLButtonElement>('#tpTarget')!;
  const tpClose = root.querySelector<HTMLButtonElement>('#tpClose')!;
  const inspectorEl = root.querySelector<HTMLElement>('#inspector')!;
  const muteBtn = root.querySelector<HTMLButtonElement>('#mute')!;
  muteBtn.addEventListener('click', cb.onMute);

  // Tower cards with hand-drawn icons.
  const cardEls = new Map<TowerKind, HTMLButtonElement>();
  for (const kind of TOWER_ORDER) {
    const def = TOWERS[kind];
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'card-t';
    const icon = document.createElement('canvas');
    icon.width = 48;
    icon.height = 48;
    const ictx = icon.getContext('2d');
    if (ictx !== null) {
      ictx.translate(24, 38);
      ictx.scale(1.15, 1.15);
      drawTowerArt(ictx, kind, 1, 0.6, -Math.PI / 2);
    }
    const name = document.createElement('span');
    name.className = 'cname';
    name.textContent = def.name;
    const cost = document.createElement('span');
    cost.className = 'ccost';
    cost.textContent = String(def.cost);
    card.append(icon, name, cost);
    card.title = def.blurb;
    card.addEventListener('click', () => cb.onArm(kind));
    cardsEl.appendChild(card);
    cardEls.set(kind, card);
  }
  tpUp.addEventListener('click', cb.onUpgrade);
  tpSell.addEventListener('click', cb.onSell);
  tpTarget.addEventListener('click', cb.onTarget);
  tpClose.addEventListener('click', cb.onClose);

  // Inspector follows a tapped gnome until it shatters or times out.
  let inspectedId = -1;
  let inspectedUntil = 0;
  let inspectedX = 0;
  let inspectedY = 0;

  // Water drops.
  const dropEls: HTMLElement[] = [];
  for (let i = 0; i < START_WATER; i++) {
    const d = document.createElement('span');
    d.className = 'drop';
    dropsEl.appendChild(d);
    dropEls.push(d);
  }

  startBtn.addEventListener('click', cb.onStart);
  retryBtn.addEventListener('click', cb.onRetry);
  rushBtn.addEventListener('click', cb.onRush);
  pauseBtn.addEventListener('click', cb.onPause);
  speedBtn.addEventListener('click', cb.onSpeed);

  // Cached DOM writes.
  let lastWater = -1;
  let lastDew = -1;
  let lastWave = -1;
  let lastClock = '';
  let lastStatus = '';
  let lastPreview = '';
  let lastRush = '';
  let lastPhase = '';
  let splashPulse = 0;

  function toast(text: string, tone: 'info' | 'good' | 'bad'): void {
    const el = document.createElement('div');
    el.className = `toast ${tone}`;
    el.textContent = text;
    toastsEl.appendChild(el);
    while (toastsEl.children.length > 4) toastsEl.removeChild(toastsEl.firstChild!);
    window.setTimeout(() => {
      el.classList.add('bye');
      window.setTimeout(() => el.remove(), 400);
    }, 3400);
  }

  function handleEvent(ev: GameEvent): void {
    if (ev.type === 'toast') toast(ev.text, ev.tone);
    if (ev.type === 'splash') splashPulse = 0.6;
    if (ev.type === 'wave') showBanner(`WAVE ${ev.n}`);
    if (ev.type === 'milestone') showBanner('FIRST MINUTE HELD');
  }

  function update(g: Game): void {
    // Water.
    if (g.water !== lastWater) {
      lastWater = g.water;
      for (let i = 0; i < dropEls.length; i++) {
        dropEls[i]!.classList.toggle('off', i >= g.water);
      }
      if (splashPulse > 0) {
        dropsEl.classList.remove('pulse');
        void dropsEl.offsetWidth; // restart animation
        dropsEl.classList.add('pulse');
      }
    }
    if (splashPulse > 0) splashPulse -= 1 / 60;

    if (g.dew !== lastDew) {
      lastDew = g.dew;
      dewEl.textContent = String(g.dew);
    }
    if (g.wave !== lastWave) {
      lastWave = g.wave;
      waveEl.textContent = g.wave === 0 ? '–' : String(g.wave);
    }
    const clock = fmtTime(g.time);
    if (clock !== lastClock) {
      lastClock = clock;
      clockEl.textContent = clock;
    }

    // Wave status + preview.
    let status: string;
    if (g.phase !== 'playing') status = '';
    else if (g.waveState === 'lull') status = `Next wave in ${Math.max(0, Math.ceil(g.nextIn))}s`;
    else if (g.waveState === 'spawning') status = `Wave ${g.wave} — here they come`;
    else status = `Wave ${g.wave} — hold the line`;
    if (status !== lastStatus) {
      lastStatus = status;
      statusEl.textContent = status;
    }
    const chips = g.phase === 'playing' ? g.preview() : [];
    const previewKey = chips.map((c) => `${c.kind}:${c.count}`).join(',');
    if (previewKey !== lastPreview) {
      lastPreview = previewKey;
      previewEl.textContent = '';
      for (const c of chips) {
        const chip = document.createElement('span');
        chip.className = 'chip';
        const dot = document.createElement('i');
        dot.style.background = CHIP_COLOR[c.kind];
        chip.appendChild(dot);
        chip.appendChild(document.createTextNode(`${c.count}× ${GNOMES[c.kind].name}`));
        previewEl.appendChild(chip);
      }
    }

    // Buttons.
    const rushLabel =
      g.phase === 'playing' && g.waveState === 'lull'
        ? `Send wave ${g.wave + 1} (+${Math.max(1, Math.round(g.nextIn * RUSH_RATE))} dew)`
        : '';
    if (rushLabel !== lastRush) {
      lastRush = rushLabel;
      rushBtn.textContent = rushLabel;
      rushBtn.classList.toggle('hidden', rushLabel === '');
    }
    pauseBtn.textContent = g.paused ? '▶' : '⏸';
    speedBtn.textContent = `${g.speed}×`;
    speedBtn.classList.toggle('fast', g.speed === 2);

    updateDock(g);
    updateInspector(g);

    // Overlays.
    if (g.phase !== lastPhase) {
      lastPhase = g.phase;
      const playing = g.phase === 'playing';
      overlayEl.classList.toggle('hidden', playing);
      titleCard.classList.toggle('hidden', g.phase !== 'title');
      overCard.classList.toggle('hidden', g.phase !== 'over');
      hud.classList.toggle('dim', !playing);
      if (g.phase === 'title') {
        bestLine.textContent =
          g.best === null
            ? 'No holds on record yet.'
            : `Best hold: ${fmtTime(g.best.time)} · wave ${g.best.wave} · ${g.best.shatters} gnomes shattered`;
      }
      if (g.phase === 'over') {
        overStats.textContent = `Time held ${fmtTime(g.time)} · waves ${g.wave} · gnomes shattered ${g.shatters} · splashes drunk ${g.leaks}`;
        overBest.textContent =
          g.best === null
            ? ''
            : `Best hold: ${fmtTime(g.best.time)} · wave ${g.best.wave} · ${g.best.shatters} shattered`;
      }
    }
  }

  // Toasts sit below the HUD in landscape; above the dock in the portrait flow.
  const placeToasts = (): void => {
    const portrait =
      window.matchMedia('(orientation: portrait)').matches && window.innerWidth <= 900;
    if (portrait) {
      toastsEl.style.top = '';
      return;
    }
    toastsEl.style.top = `${32 + hud.offsetHeight + 8}px`;
  };
  new ResizeObserver(placeToasts).observe(hud);
  window.addEventListener('resize', placeToasts);
  placeToasts();

  // Rotate hint, dismissible for good.
  const hintEl = root.querySelector<HTMLButtonElement>('#hint')!;
  const HINT_KEY = 'gardenstand.rotatehint.v1';
  try {
    if (localStorage.getItem(HINT_KEY) === '1') hintEl.classList.add('off');
  } catch {
    /* ignore */
  }
  hintEl.addEventListener('click', () => {
    hintEl.classList.add('off');
    try {
      localStorage.setItem(HINT_KEY, '1');
    } catch {
      /* ignore */
    }
  });

  function showInspector(gnome: Gnome, sx: number, sy: number): void {
    inspectedId = gnome.id;
    inspectedUntil = performance.now() + 6000;
    inspectedX = sx;
    inspectedY = sy;
    inspectorEl.classList.remove('hidden');
  }

  function hideInspector(): void {
    inspectedId = -1;
    inspectorEl.classList.add('hidden');
  }

  function updateDock(g: Game): void {
    const playing = g.phase === 'playing';
    dockEl.classList.toggle('hidden', !playing);
    if (!playing) return;
    for (const [kind, card] of cardEls) {
      card.classList.toggle('armed', g.armed === kind);
      card.classList.toggle('poor', g.dew < TOWERS[kind].cost);
    }
    const t = g.selected === null ? undefined : g.towers.find((tw) => tw.id === g.selected);
    tpanelEl.classList.toggle('hidden', t === undefined);
    if (t === undefined) return;
    const def = TOWERS[t.kind];
    const st = towerStats(t.kind, t.level);
    tpName.textContent = def.name;
    tpPips.textContent = '●'.repeat(t.level) + '○'.repeat(3 - t.level);
    const role =
      t.kind === 'vine'
        ? `slows to ${Math.round(st.slow * 100)}% · ${st.dot.toFixed(0)} hp/s · range ${st.range.toFixed(0)}`
        : `${st.dps.toFixed(1)} dps · range ${st.range.toFixed(0)} · ${t.kills} shattered`;
    tpStats.textContent = role;
    const up = upgradeCost(t.kind, t.level);
    tpUp.textContent = t.level >= 3 ? 'Max level' : `Upgrade ${up}`;
    tpUp.disabled = t.level >= 3;
    tpSell.textContent = `Sell +${sellValue(t)}`;
    tpTarget.textContent = `Target: ${t.target}`;
  }

  function updateInspector(g: Game): void {
    if (inspectedId < 0) return;
    const gn = g.gnomes.find((x) => x.id === inspectedId && !x.dead && x.splashing <= 0);
    if (gn === undefined || performance.now() > inspectedUntil) {
      hideInspector();
      return;
    }
    const def = GNOMES[gn.kind];
    const slow = gn.slow < 1 ? ` · slowed to ${Math.round(gn.slow * 100)}%` : '';
    inspectorEl.innerHTML = '';
    const b = document.createElement('b');
    b.textContent = def.name;
    const line = document.createElement('div');
    line.textContent = `${Math.ceil(gn.hp)}/${gn.maxHp} hp · ${gn.speed.toFixed(0)} px/s${slow}`;
    const blurb = document.createElement('div');
    blurb.className = 'iblurb';
    blurb.textContent = def.blurb;
    inspectorEl.append(b, line, blurb);
    const x = Math.max(120, Math.min(window.innerWidth - 120, inspectedX));
    const y = Math.max(90, inspectedY - 14);
    inspectorEl.style.left = `${x}px`;
    inspectorEl.style.top = `${y}px`;
  }

  function setMuteIcon(m: boolean): void {
    muteBtn.textContent = m ? '🔇' : '🔊';
  }

  return { handleEvent, update, showInspector, hideInspector, setMuteIcon };
}
