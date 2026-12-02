/**
 * DOM UI layer: menus, HUD, pause, results, upgrades, settings.
 *
 * Keeping this out of Phaser means crisp text at any resolution, real
 * accessibility (buttons, focus rings) and layouts that adapt to portrait
 * phones without rewriting the game.
 */

import Phaser from 'phaser';
import { bus } from './game/events';
import { Save } from './game/save';
import { audio } from './game/audio';
import { UPGRADES } from './game/config';
import { Portal } from './game/portal';
import portraitUrl from './assets/char/shadow-portrait.png?url';
import avatarUrl from './assets/char/shadow-avatar.png?url';

let game: Phaser.Game | null = null;

const $ = <T extends HTMLElement = HTMLElement>(id: string): T =>
  document.getElementById(id) as T;

const fmt = (n: number): string => Math.floor(n).toLocaleString('en-US');

type ScreenName =
  | 'loading'
  | 'menu'
  | 'pause'
  | 'over'
  | 'upgrades'
  | 'settings'
  | 'howto'
  | 'character';

const SCREENS: ScreenName[] = [
  'loading',
  'menu',
  'pause',
  'over',
  'upgrades',
  'settings',
  'howto',
  'character',
];

let current: ScreenName | null = 'loading';
let toastTimer = 0;

function show(name: ScreenName | null): void {
  current = name;
  for (const s of SCREENS) {
    $(`screen-${s}`).classList.toggle('hidden', s !== name);
  }
  const showHud = name === null || name === 'pause';
  $('hud').classList.toggle('hidden', !showHud);
  if (name !== null) $('touch-controls').classList.add('hidden');
  else $('touch-controls').classList.remove('hidden');
}

function toast(text: string): void {
  const el = $('toast');
  el.textContent = text;
  el.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('show'), 850);
}

/* ------------------------------------------------------------------ */
/* run control                                                        */
/* ------------------------------------------------------------------ */

function artFromRegistry(): { art: unknown; custom: boolean } {
  const reg = game?.registry;
  return { art: reg?.get('art'), custom: !!reg?.get('customArt') };
}

function startRun(): void {
  if (!game) return;
  audio.init();
  audio.play('ui');
  const { art, custom } = artFromRegistry();
  show(null);
  game.scene.stop('MenuScene');
  game.scene.stop('GameScene');
  game.scene.start('GameScene', { art, custom });
}

function goMenu(): void {
  if (!game) return;
  game.scene.stop('GameScene');
  game.scene.start('MenuScene');
  refreshMenuStats();
  show('menu');
}

function openPauseScreen(): void {
  $('pause-stats').textContent = `${fmt(distance)}m · ${fmt(fragments)} fragments`;
  syncToggles();
  show('pause');
}

/** Emits the pause request; the scene answers by stopping the clock. */
function requestPause(): void {
  audio.play('ui');
  bus.emit('run:pause', undefined);
}

function resumeRun(): void {
  audio.play('ui');
  bus.emit('run:resume', undefined);
  show(null);
}

/* ------------------------------------------------------------------ */
/* menu / stats                                                       */
/* ------------------------------------------------------------------ */

let distance = 0;
let fragments = 0;

function refreshMenuStats(): void {
  $('menu-best').textContent = fmt(Save.data.bestScore);
  $('menu-fragments').textContent = fmt(Save.data.totalFragments);
  $('menu-distance').textContent = `${fmt(Save.data.bestDistance)}m`;
}

/* ------------------------------------------------------------------ */
/* upgrades                                                           */
/* ------------------------------------------------------------------ */

function renderUpgrades(): void {
  const list = $('upgrade-list');
  list.innerHTML = '';
  $('upg-balance').textContent = fmt(Save.data.totalFragments);

  for (const def of UPGRADES) {
    const level = Save.data.upgrades[def.key];
    const maxed = level >= def.maxLevel;
    const cost = maxed ? 0 : def.costs[level];
    const affordable = !maxed && Save.data.totalFragments >= cost;

    const row = document.createElement('div');
    row.className = 'upgrade';

    const pips = Array.from({ length: def.maxLevel })
      .map((_, i) => `<span class="pip${i < level ? ' on' : ''}"></span>`)
      .join('');

    row.innerHTML = `
      <div class="upgrade-info">
        <div class="upgrade-name">${def.name}</div>
        <div class="upgrade-desc">${def.desc}</div>
        <div class="pips">${pips}</div>
      </div>
      <button class="upgrade-buy${maxed ? ' maxed' : ''}" ${
        maxed || !affordable ? 'disabled' : ''
      }>${maxed ? 'MAX' : fmt(cost)}</button>
    `;

    const btn = row.querySelector('button') as HTMLButtonElement;
    btn.addEventListener('click', () => {
      audio.init();
      if (Save.buy(def.key)) {
        audio.play('buy');
        renderUpgrades();
        refreshMenuStats();
      } else {
        audio.play('deny');
      }
    });

    list.appendChild(row);
  }
}

/* ------------------------------------------------------------------ */
/* settings                                                           */
/* ------------------------------------------------------------------ */

function syncToggles(): void {
  const s = Save.settings;
  const map: Record<string, boolean> = {
    'set-music': s.music,
    'set-sfx': s.sfx,
    'set-shake': s.screenShake,
    'set-effects': s.effects,
    'pause-music': s.music,
    'pause-sfx': s.sfx,
  };
  for (const [id, on] of Object.entries(map)) {
    const el = document.getElementById(id);
    if (el) el.dataset.on = String(on);
  }
  audio.setMusic(s.music);
  audio.setSfx(s.sfx);
}

/* ------------------------------------------------------------------ */
/* wiring                                                             */
/* ------------------------------------------------------------------ */

function on(id: string, fn: () => void): void {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.init();
    fn();
  });
}

export function initUI(g: Phaser.Game): void {
  game = g;

  const coarse =
    window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window;
  document.body.classList.toggle('touch', !!coarse);

  /* ---- buttons ---- */
  on('btn-play', startRun);
  on('btn-retry', startRun);
  on('btn-restart', startRun);
  on('btn-resume', resumeRun);
  on('btn-quit', goMenu);
  on('btn-over-menu', goMenu);
  on('btn-pause', requestPause);

  on('btn-upgrades', () => {
    renderUpgrades();
    show('upgrades');
  });
  on('btn-settings', () => {
    syncToggles();
    show('settings');
  });
  on('btn-character', () => show('character'));
  on('btn-howto', () => show('howto'));

  const portrait = document.getElementById('char-portrait') as HTMLImageElement | null;
  if (portrait) portrait.src = portraitUrl;
  const avatar = document.getElementById('menu-char-thumb') as HTMLImageElement | null;
  if (avatar) avatar.src = avatarUrl;

  document.querySelectorAll<HTMLElement>('[data-close]').forEach((el) => {
    el.addEventListener('click', () => {
      audio.init();
      audio.play('ui');
      show(Save.data.bestScore > 0 ? 'menu' : 'menu');
      refreshMenuStats();
    });
  });

  /* ---- settings toggles ---- */
  const toggleSetting = (id: string, key: 'music' | 'sfx' | 'screenShake' | 'effects') => {
    const el = document.getElementById(id);
    el?.addEventListener('click', () => {
      audio.init();
      const next = !Save.settings[key];
      Save.setSetting(key, next);
      audio.play('ui');
      syncToggles();
    });
  };
  toggleSetting('set-music', 'music');
  toggleSetting('set-sfx', 'sfx');
  toggleSetting('set-shake', 'screenShake');
  toggleSetting('set-effects', 'effects');
  toggleSetting('pause-music', 'music');
  toggleSetting('pause-sfx', 'sfx');

  /* ---- touch buttons ---- */
  document.querySelectorAll<HTMLElement>('.touch-btn').forEach((el) => {
    const action = el.dataset.action;
    const fire = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      el.classList.add('active');
      window.setTimeout(() => el.classList.remove('active'), 110);
      const scene = game?.scene.getScene('GameScene') as
        | { dispatchInput?: (a: string) => void }
        | undefined;
      scene?.dispatchInput?.(action === 'slide' ? 'slide' : 'jump');
    };
    el.addEventListener('touchstart', fire, { passive: false });
    el.addEventListener('mousedown', fire);
  });

  /* ---- keyboard shortcuts for menus ---- */
  window.addEventListener('keydown', (e) => {
    if (
      e.key === 'Escape' &&
      (current === 'settings' ||
        current === 'howto' ||
        current === 'upgrades' ||
        current === 'character')
    ) {
      show('menu');
      return;
    }
    if ((e.code === 'Space' || e.code === 'Enter') && current === 'menu') {
      e.preventDefault();
      startRun();
    }
    if ((e.code === 'Space' || e.code === 'Enter') && current === 'over') {
      e.preventDefault();
      startRun();
    }
  });

  /* ---- bus ---- */
  bus.on('boot:progress', (v) => {
    $('loader-fill').style.width = `${Math.round(v * 100)}%`;
  });

  bus.on('boot:done', () => {
    refreshMenuStats();
    syncToggles();
    show('menu');
  });

  bus.on('run:start', () => {
    distance = 0;
    fragments = 0;
    show(null);
  });

  bus.on('run:hud', (d) => {
    distance = d.distance;
    fragments = d.fragments;
    $('hud-score').textContent = fmt(d.score);
    $('hud-distance').innerHTML = `${fmt(d.distance)}<span class="unit">m</span>`;
    $('hud-fragments').textContent = fmt(d.fragments);
    $('threat-fill').style.width = `${Math.round(d.threat * 100)}%`;
    $('threat-label').textContent = d.stage;
  });

  bus.on('run:powerup', (p) => {
    const el = $('powerup');
    if (!p) {
      el.classList.add('hidden');
      return;
    }
    el.classList.remove('hidden');
    $('powerup-timer').textContent = `${p.kind.toUpperCase()} ${p.remaining.toFixed(1)}s`;
  });

  bus.on('run:toast', (text) => toast(text));

  bus.on('run:pause', () => {
    if (current !== 'pause') openPauseScreen();
  });

  bus.on('run:over', async (r) => {
    distance = r.distance;
    fragments = r.fragments;

    $('over-kicker').textContent = r.isBest ? 'ORION LOST YOUR TRAIL' : 'SIGNAL LOST';
    $('over-score').textContent = fmt(r.score);
    $('over-distance').textContent = `${fmt(r.distance)}m`;
    $('over-fragments').textContent = `+${fmt(r.fragments)}`;
    $('over-best').textContent = fmt(r.best);
    $('over-newbest').classList.toggle('show', r.isBest);

    await Portal.commercialBreak();

    show('over');
    refreshMenuStats();
  });

  bus.on('save:changed', () => {
    if (current === 'menu') refreshMenuStats();
  });

  /* ---- first interaction unlocks audio ---- */
  const unlock = () => {
    audio.init();
    syncToggles();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);

  /* ---- pause when the tab is hidden ---- */
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && current === null) {
      const scene = game?.scene.getScene('GameScene') as { phase?: string } | undefined;
      if (scene?.phase === 'running') requestPause();
    }
  });

  syncToggles();
  refreshMenuStats();
}
