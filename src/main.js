/**
 * UPDRAFT — app shell.
 *
 * Owns the loop, the DOM screens, input capture and leaderboard wiring. The
 * game itself lives in src/core/session.js and stays scriptable for tests; this
 * file is the only place that touches the browser.
 */

import { Session } from './core/session.js';
import { Renderer } from './ui/renderer.js';
import { AudioKit } from './ui/audio.js';
import {
  ARENA,
  PHASES,
  TIMING,
  LEADERBOARD,
  PULSE,
  FLICK,
  VERSION,
} from './core/config.js';
import { Leaderboard, sanitizeName, escapeHtml } from './core/leaderboard.js';
import { formatAltitude, formatScore, multiplierFor, nextRankFor, rankFor } from './core/scoring.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const KIOSK = params.get('kiosk') === '1';
const BOARD_ONLY = params.get('screen') === 'board';
const BOT = params.get('bot') === '1';
const FORCED_SEED = params.has('seed') ? Number(params.get('seed')) : null;

const els = {
  app: $('app'),
  canvas: $('stage'),
  hud: $('hud'),
  hudPhase: $('hud-phase'),
  hudSub: $('hud-sub'),
  hudScore: $('hud-score'),
  hudHeat: $('hud-heat'),
  hudMult: $('hud-mult'),
  hudClock: $('hud-clock'),
  hudHint: $('hud-hint'),
  attract: $('screen-attract'),
  result: $('screen-result'),
  board: $('screen-board'),
  banner: $('banner'),
  toast: $('toast'),
};

const state = {
  mode: 'attract',
  session: null,
  lastEntry: null,
  lastResult: null,
  kioskTimer: null,
  kioskDeadline: 0,
  lastTickSecond: 0,
  input: { pointer: { x: 500, y: 300 }, down: false, taps: [] },
  keys: new Set(),
};

const renderer = new Renderer(els.canvas);
const audio = new AudioKit();
const board = new Leaderboard();
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('updraft-board') : null;

/* ------------------------------------------------------------------ utils */

function arenaForViewport() {
  const forced = params.get('layout');
  if (forced === 'portrait') return ARENA.portrait;
  if (forced === 'landscape') return ARENA.landscape;
  const portrait = window.innerHeight > window.innerWidth * 1.05;
  return portrait ? ARENA.portrait : ARENA.landscape;
}

function setScreen(name) {
  els.app.dataset.screen = name;
  if (name !== 'play') els.hudHint.textContent = '';
  els.attract.classList.toggle('is-hidden', name !== 'attract');
  els.result.classList.toggle('is-hidden', name !== 'result');
  els.board.classList.toggle('is-hidden', name !== 'board');
  els.hud.classList.toggle('is-hidden', name !== 'play');
}

function banner(big, small, ms = 900) {
  els.banner.innerHTML = `<span class="banner__big">${big}</span><span class="banner__small">${small || ''}</span>`;
  els.banner.classList.remove('is-hidden');
  clearTimeout(banner.timer);
  banner.timer = setTimeout(() => els.banner.classList.add('is-hidden'), ms);
}

function toast(text, ms = 1800) {
  els.toast.textContent = text;
  els.toast.classList.remove('is-hidden');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => els.toast.classList.add('is-hidden'), ms);
}

function broadcast() {
  channel?.postMessage({ type: 'board-updated' });
}

/* -------------------------------------------------------------- rendering */

function refreshChips() {
  const daily = board.dailyBest();
  const best = board.best();
  $('chip-daily-value').textContent = daily ? `${formatScore(daily.score)} · ${daily.name}` : '—';
  $('chip-alltime-value').textContent = best ? `${formatScore(best.score)} · ${best.name}` : '—';
}

function renderBoard() {
  const rows = board.top(LEADERBOARD.visibleEntries);
  const body = $('board-body');
  body.innerHTML = '';
  const daily = board.dailyBest();
  $('board-daily').textContent = daily ? formatScore(daily.score) : '—';
  $('board-count').textContent = String(board.entries.length);
  $('board-empty').classList.toggle('is-hidden', rows.length > 0);
  $('board-url').textContent = `${location.pathname}?screen=board`;

  const newestId = state.lastEntry?.id || rows[0]?.id;
  rows.forEach((entry, index) => {
    const tr = document.createElement('tr');
    if (entry.id === newestId) tr.className = 'is-latest';
    const tier = rankFor(entry.score);
    const cells = [
      `<td class="board__rank">${String(index + 1).padStart(2, '0')}</td>`,
      `<td class="board__name">${escapeHtml(entry.name)}</td>`,
      `<td>${formatScore(entry.score)}</td>`,
      `<td class="board__alt">${formatAltitude(entry.score * 0.47)}</td>`,
      `<td class="board__tier">${escapeHtml(tier.label)}</td>`,
    ];
    tr.innerHTML = cells.join('');
    body.appendChild(tr);
  });
}

/* ------------------------------------------------------------------ flows */

function showAttract() {
  clearInterval(state.kioskTimer);
  state.mode = 'attract';
  setScreen('attract');
  refreshChips();
}

function goBoard() {
  clearInterval(state.kioskTimer);
  state.mode = 'board';
  renderBoard();
  setScreen('board');
}

function startGame() {
  if (state.mode === 'play') return;
  clearInterval(state.kioskTimer);
  audio.ensure();
  const seed = FORCED_SEED !== null && Number.isFinite(FORCED_SEED)
    ? FORCED_SEED
    : (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0;
  const arena = arenaForViewport();
  state.session = new Session({ seed, arena, countdown: true });
  state.input.pointer = { x: arena.w / 2, y: arena.h / 2 };
  state.lastTickSecond = 0;
  state.input.taps.length = 0;
  state.mode = 'play';
  setScreen('play');
  banner('READY', 'THREE PHASES · 75 SECONDS', 1200);
}

function finishRun(result) {
  state.mode = 'result';
  state.lastResult = result;
  setScreen('result');
  audio.result(result.rank.key);

  $('result-eyebrow').textContent = 'RUN COMPLETE';
  $('result-altitude').textContent = formatAltitude(result.altitude);
  const rank = $('result-rank');
  rank.textContent = result.rank.label;
  rank.style.color = result.rank.color;
  $('result-score').textContent = formatScore(result.score);
  $('result-heat').textContent = String(result.heatMax);

  const maxPhase = Math.max(...result.phases.map((phase) => phase.score), 1);
  const bars = $('result-bars');
  bars.innerHTML = '';
  result.phases.forEach((phase) => {
    const wrap = document.createElement('div');
    wrap.className = 'bar';
    const accuracy = phase.accuracy > 0 ? `${Math.round(phase.accuracy * 100)}%` : '';
    wrap.innerHTML = `
      <span class="bar__name">${phase.label}</span>
      <span class="bar__track"><span class="bar__fill" style="width:0%"></span></span>
      <span class="bar__value">${formatScore(phase.score)}<span class="bar__acc">${accuracy}</span></span>`;
    bars.appendChild(wrap);
    requestAnimationFrame(() => {
      const fill = wrap.querySelector('.bar__fill');
      if (fill) fill.style.width = `${Math.max(2, Math.round((phase.score / maxPhase) * 100))}%`;
    });
  });

  const next = nextRankFor(result.score);
  const note = $('result-note');
  if (next) {
    note.textContent = `${formatScore(next.min - result.score)} points to ${next.label}`;
  } else {
    note.textContent = 'Top of the atmosphere. Nothing left to climb.';
  }

  if (BOT) {
    $('save-status').textContent = 'Preview run (bot) — not saved.';
    $('name-input').value = '';
  } else {
    const saved = board.submit({
      name: lastSavedName(),
      score: result.score,
      rank: result.rank.key,
      accuracy: result.phases[1].accuracy,
    });
    state.lastEntry = saved.entry;
    $('name-input').value = saved.entry.name;
    if (saved.isBest) $('save-status').textContent = 'New all-time best — saved.';
    else if (saved.isDailyBest) $('save-status').textContent = 'New best of the day — saved.';
    else $('save-status').textContent = saved.duplicate
      ? 'Already on the board.'
      : `Saved at #${saved.position}.`;
    broadcast();
  }

  if (KIOSK) {
    $('kiosk-note').classList.remove('is-hidden');
    state.kioskDeadline = performance.now() + TIMING.resultAutoResetMs;
    clearInterval(state.kioskTimer);
    state.kioskTimer = setInterval(() => {
      const left = Math.max(0, Math.ceil((state.kioskDeadline - performance.now()) / 1000));
      $('kiosk-countdown').textContent = String(left);
      if (left <= 0) {
        clearInterval(state.kioskTimer);
        showAttract();
      }
    }, 250);
  } else {
    $('kiosk-note').classList.add('is-hidden');
  }
}

function lastSavedName() {
  try {
    const stored = localStorage.getItem('updraft.lastName');
    return sanitizeName(stored || LEADERBOARD.defaultName);
  } catch {
    return LEADERBOARD.defaultName;
  }
}

function rememberName(name) {
  try {
    localStorage.setItem('updraft.lastName', sanitizeName(name));
  } catch {
    /* storage is optional */
  }
}

/* ------------------------------------------------------------------- input */

function translatePointer(event) {
  const view = state.session?.view ?? { arena: arenaForViewport() };
  return renderer.toArena(event.clientX, event.clientY, view.arena);
}

function pushTap(point) {
  state.input.taps.push(point);
  if (state.input.taps.length > 8) state.input.taps.shift();
}

window.addEventListener('pointermove', (event) => {
  state.input.pointer = translatePointer(event);
}, { passive: true });

window.addEventListener('pointerdown', (event) => {
  audio.ensure();
  const point = translatePointer(event);
  state.input.pointer = point;
  state.input.down = true;
  if (state.mode === 'play') {
    pushTap(point);
    event.preventDefault();
    return;
  }
  const interactive = event.target.closest?.('button, input, a, label');
  if (state.mode === 'attract' && !interactive) startGame();
}, { passive: false });

window.addEventListener('pointerup', () => {
  state.input.down = false;
});

window.addEventListener('keydown', (event) => {
  const key = event.key;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(key)) event.preventDefault();
  state.keys.add(key);

  if (key === 'm' || key === 'M') {
    const muted = audio.toggleMuted();
    toast(muted ? 'SOUND OFF' : 'SOUND ON', 900);
    return;
  }
  if (key === 'r' || key === 'R') {
    if (state.mode === 'play' || state.mode === 'result') startGame();
    return;
  }
  if (key === 'Escape') {
    showAttract();
    return;
  }
  if (key === ' ' || key === 'Enter') {
    audio.ensure();
    if (state.mode === 'attract') {
      startGame();
      return;
    }
    if (state.mode === 'play') {
      pushTap(state.input.pointer);
      return;
    }
    if (state.mode === 'result') {
      startGame();
      return;
    }
    if (state.mode === 'board') {
      goBoard();
    }
  }
});

window.addEventListener('keyup', (event) => {
  state.keys.delete(event.key);
});

/** Keyboard players get a virtual crosshair: arrows move it, space fires. */
function applyKeyboardAim(dtMs) {
  if (state.mode !== 'play') return;
  const arena = state.session?.view?.arena ?? ARENA.landscape;
  const speed = (arena.w / 1000) * 760 * (dtMs / 1000);
  let dx = 0;
  let dy = 0;
  if (state.keys.has('ArrowLeft') || state.keys.has('a')) dx -= 1;
  if (state.keys.has('ArrowRight') || state.keys.has('d')) dx += 1;
  if (state.keys.has('ArrowUp') || state.keys.has('w')) dy -= 1;
  if (state.keys.has('ArrowDown') || state.keys.has('s')) dy += 1;
  if (dx === 0 && dy === 0) return;
  const length = Math.hypot(dx, dy) || 1;
  state.input.pointer = {
    x: Math.max(0, Math.min(arena.w, state.input.pointer.x + (dx / length) * speed)),
    y: Math.max(0, Math.min(arena.h, state.input.pointer.y + (dy / length) * speed)),
  };
}

/* --------------------------------------------------------------------- bot */

/** Preview bot: plays the run so a booth screen can demo itself. */
function botInput(view) {
  const taps = [];
  const pointer = { ...state.input.pointer };
  if (view.state !== 'phase') return { pointer, taps };

  if (view.phase.id === 'pulse') {
    const entity = view.entities[0];
    if (entity && entity.kind === 'strike') {
      const lockAt = (PULSE.ringOuter - 1) / (PULSE.ringOuter - PULSE.ringInner);
      if (entity.progress >= lockAt && entity.progress <= lockAt + 0.05) {
        pointer.x = entity.x;
        pointer.y = entity.y;
        taps.push({ x: entity.x, y: entity.y });
      }
    }
  } else if (view.phase.id === 'flick') {
    const targets = view.entities
      .filter((entity) => entity.kind !== 'decoy')
      .sort((a, b) => (a.kind === 'priority' ? -1 : 0) - (b.kind === 'priority' ? -1 : 0));
    if (targets.length > 0 && Math.random() < 0.35) {
      pointer.x = targets[0].x;
      pointer.y = targets[0].y;
      taps.push({ x: targets[0].x, y: targets[0].y });
    }
    void FLICK;
  } else {
    const runner = view.entities[0];
    if (runner) {
      const session = state.session;
      const lead = session ? session.runnerPosition(session.phaseElapsed + 24) : runner;
      pointer.x = lead.x;
      pointer.y = lead.y;
    }
  }
  return { pointer, taps };
}

/* -------------------------------------------------------------------- loop */

let previous = performance.now();

function frame(now) {
  const dt = Math.min(now - previous, 120);
  previous = now;

  if (state.mode === 'play' && state.session) {
    applyKeyboardAim(dt);
    let input = state.input;
    if (BOT) input = botInput(state.session.view);
    state.session.update(dt, input);
    state.input.taps.length = 0;
    state.input.pointer = input.pointer;

    const view = state.session.view;
    updateHud(view);
    handleEvents(state.session.drainEvents());
    renderer.draw(view, dt);

    if (view.state === 'done' && view.result) {
      finishRun(view.result);
    }
  } else {
    // Idle: the backdrop fills the window instead of the letterboxed playfield.
    const arena = { w: renderer.viewport.w, h: renderer.viewport.h };
    const idleView = {
      state: 'idle',
      phase: PHASES[0],
      arena,
      entities: [],
      pointer: { x: -100, y: -100 },
      score: 0,
      heat: 0,
    };
    renderer.draw(idleView, dt, { showCrosshair: false });
  }

  /**
 * Booth staff tools, reachable from the console: read the live session and add a
 * corrected score (e.g. a run that ended when the laptop's lid closed).
 */
function submitScore({ name, score }) {
  const value = Math.max(0, Math.round(Number(score) || 0));
  const saved = board.submit({ name: name || 'STAFF', score: value, rank: rankFor(value).key });
  state.lastEntry = saved.entry;
  broadcast();
  refreshChips();
  if (state.mode === 'board') renderBoard();
  return saved;
}

// Debug handle: lets the booth crew (or a judge) read the live session from the console.
window.__updraft = {
  version: VERSION,
  get session() {
    return state.session;
  },
  get mode() {
    return state.mode;
  },
  board,
  state,
  submitScore,
  /** Jump to a phase (0-2) — used to set up previews and screenshots. */
  skipTo(index) {
    const session = state.session;
    if (!session || !Number.isInteger(index)) return false;
    const target = Math.max(0, Math.min(PHASES.length - 1, index));
    session.beginPhase(target);
    return session.phaseIndex === target;
  },
  clearBoard() {
    board.clear();
    broadcast();
    refreshChips();
    renderBoard();
  },
};

requestAnimationFrame(frame);
}

function updateHud(view) {
  els.hudPhase.textContent = view.phase.label;
  els.hudSub.textContent = view.phase.sub;
  els.hudScore.textContent = formatScore(view.score);
  els.hudHeat.style.width = `${Math.round((view.heat / 40) * 100)}%`;
  els.hudMult.textContent = `×${multiplierFor(view.heat).toFixed(2)}`;
  const ratio = view.state === 'phase' ? Math.max(0, Math.min(1, view.remainingMs / view.phase.durationMs)) : 0;
  els.hudClock.style.transform = `scaleX(${ratio})`;
  if (els.hudHint.textContent !== view.phase.hint) els.hudHint.textContent = view.phase.hint;
}

let lastBannerPhase = null;

function handleEvents(events) {
  for (const event of events) {
    switch (event.type) {
      case 'signal':
        break;
      case 'perfect':
        audio.perfect(state.session.heat);
        renderer.burst(event.x, event.y, '#4df0a8', 18, 1.1);
        renderer.floater(event.x, event.y - 30, `+${event.points}`, '#4df0a8', 1.15);
        break;
      case 'good':
        audio.good();
        renderer.burst(event.x, event.y, '#4dd8ff', 10, 0.8);
        renderer.floater(event.x, event.y - 26, `+${event.points}`, '#4dd8ff');
        break;
      case 'discipline':
        audio.good();
        renderer.floater(event.x, event.y - 34, 'HELD', '#4dd8ff', 0.9);
        break;
      case 'hit':
        audio.hit();
        renderer.burst(event.x, event.y, '#5aa9ff', 12, 0.9);
        renderer.floater(event.x, event.y - 26, `+${event.points}`, '#9fd4ff');
        break;
      case 'headshot':
        audio.headshot();
        renderer.burst(event.x, event.y, '#ffcf5c', 18, 1.2);
        renderer.floater(event.x, event.y - 30, `+${event.points}`, '#ffcf5c', 1.1);
        break;
      case 'decoy':
        audio.hazard();
        renderer.kick(9, 0.2);
        renderer.burst(event.x, event.y, '#ff4d6d', 20, 1.2);
        renderer.floater(event.x, event.y - 26, `${event.points}`, '#ff4d6d');
        break;
      case 'hazard':
        audio.hazard();
        renderer.kick(10, 0.24);
        renderer.burst(event.x, event.y, '#ff4d6d', 22, 1.3);
        renderer.floater(event.x, event.y - 30, 'TRAP', '#ff4d6d');
        break;
      case 'miss':
        audio.miss();
        renderer.floater(event.x, event.y - 24, event.points ? `${event.points}` : 'MISS', '#ff8fa3', 0.95);
        break;
      case 'whiff':
        renderer.burst(event.x, event.y, '#8ea0c0', 5, 0.5);
        break;
      case 'expire':
        renderer.burst(event.x, event.y, '#48628a', 6, 0.5);
        break;
      case 'track':
        break;
      case 'surge':
        if (Math.random() < 0.12) audio.surge();
        break;
      case 'phase-start':
        if (lastBannerPhase !== event.phase) {
          lastBannerPhase = event.phase;
          audio.phaseIn();
          banner(event.label, PHASES.find((phase) => phase.id === event.phase)?.brief ?? '', 1200);
        }
        break;
      case 'phase-end':
        if (event.bonus > 0) renderer.floater(500, 240, `BONUS +${event.bonus}`, '#ffcf5c', 1.2);
        break;
      case 'result':
        break;
      default:
        break;
    }
  }
}

/* ---------------------------------------------------------------- wiring */

$('btn-play').addEventListener('click', () => startGame());
$('btn-board').addEventListener('click', () => goBoard());
$('btn-again').addEventListener('click', () => startGame());
$('btn-result-board').addEventListener('click', () => goBoard());
$('btn-board-back').addEventListener('click', () => showAttract());
$('btn-board-play').addEventListener('click', () => startGame());

$('save-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const name = sanitizeName($('name-input').value);
  rememberName(name);
  if (!state.lastEntry) return;
  board.rename(state.lastEntry.id, name);
  state.lastEntry = board.entries.find((entry) => entry.id === state.lastEntry.id) || state.lastEntry;
  $('name-input').value = state.lastEntry.name;
  $('save-status').textContent = 'Name saved to the board.';
  audio.ui();
  broadcast();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.mode === 'play') {
    // Booth staff walking away should not leave a half run frozen mid-air.
    showAttract();
  }
});

window.addEventListener('resize', () => {
  renderer.resize();
});

channel?.addEventListener('message', (event) => {
  if (event.data?.type === 'board-updated') {
    board.entries = board.load();
    if (state.mode === 'board') renderBoard();
    refreshChips();
  }
});
window.addEventListener('storage', (event) => {
  if (event.key === LEADERBOARD.storageKey) {
    board.entries = board.load();
    if (state.mode === 'board') renderBoard();
    refreshChips();
  }
});

setInterval(() => {
  if (state.mode === 'board') {
    board.entries = board.load();
    renderBoard();
  }
}, 5000);

/* ------------------------------------------------------------------ boot */

renderer.resize();
refreshChips();
renderBoard();
if (BOARD_ONLY) {
  els.app.classList.add('is-display');
  goBoard();
  $('btn-board-play').classList.add('is-hidden');
  $('btn-board-back').classList.add('is-hidden');
} else if (KIOSK) {
  showAttract();
  $('btn-board').classList.toggle('is-hidden', false);
} else {
  showAttract();
}
if (BOT) {
  state.mode = 'attract';
  setTimeout(startGame, 400);
}
/**
 * Booth staff tools, reachable from the console: read the live session and add a
 * corrected score (e.g. a run that ended when the laptop's lid closed).
 */
function submitScore({ name, score }) {
  const value = Math.max(0, Math.round(Number(score) || 0));
  const saved = board.submit({ name: name || 'STAFF', score: value, rank: rankFor(value).key });
  state.lastEntry = saved.entry;
  broadcast();
  refreshChips();
  if (state.mode === 'board') renderBoard();
  return saved;
}

// Debug handle: lets the booth crew (or a judge) read the live session from the console.
window.__updraft = {
  version: VERSION,
  get session() {
    return state.session;
  },
  get mode() {
    return state.mode;
  },
  board,
  state,
  submitScore,
  /** Jump to a phase (0-2) — used to set up previews and screenshots. */
  skipTo(index) {
    const session = state.session;
    if (!session || !Number.isInteger(index)) return false;
    const target = Math.max(0, Math.min(PHASES.length - 1, index));
    session.beginPhase(target);
    return session.phaseIndex === target;
  },
  clearBoard() {
    board.clear();
    broadcast();
    refreshChips();
    renderBoard();
  },
};

requestAnimationFrame(frame);
