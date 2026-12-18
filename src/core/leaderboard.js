/**
 * UPDRAFT — local leaderboard.
 *
 * Requirements that shaped this module:
 *  - booth runs offline, so the board lives in localStorage and never needs Wi-Fi;
 *  - the board is shared with a second monitor, so it is a plain data model that
 *    any screen can read and any change can be broadcast;
 *  - a kiosk is touched by hundreds of strangers, so every read validates: a
 *    half-written or hand-edited storage blob must not break the attract loop.
 */

import { LEADERBOARD } from './config.js';

/** Unicode-aware display sanitiser: letters, digits, space, dash, dot, underscore. */
export function sanitizeName(raw) {
  const text = typeof raw === 'string' ? raw : '';
  const stripped = text.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim();
  const capped = Array.from(stripped).slice(0, LEADERBOARD.nameMaxLength).join('');
  const name = capped.trim();
  return name.length > 0 ? name : LEADERBOARD.defaultName;
}

/** Local calendar day key, e.g. 2026-12-18. Booth runs are per-day contests. */export function dayKey(timestamp) {
  const date = new Date(timestamp);
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function safeScore(value) {  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return 0;
  return Math.round(number);
}

/** Escape a name for the board screen (names are user-typed). */
export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Keeps storage honest: any record that cannot be read becomes a valid one. */
export function normalizeEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const timestamp = Number(raw.ts);
  const entry = {
    id: typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 40) : `e${Math.abs(timestamp) || 0}`,
    name: sanitizeName(raw.name),
    score: safeScore(raw.score),
    rank: typeof raw.rank === 'string' ? raw.rank.slice(0, 24) : '',
    accuracy: Number.isFinite(Number(raw.accuracy)) ? Math.round(Number(raw.accuracy) * 1000) / 1000 : 0,
    ts: Number.isFinite(timestamp) ? timestamp : 0,
  };
  entry.day = typeof raw.day === 'string' ? raw.day.slice(0, 10) : dayKey(entry.ts);
  return entry;
}

/** Higher score first; equal scores keep the earlier run ahead. */
export function compareEntries(a, b) {
  if (b.score !== a.score) return b.score - a.score;
  return a.ts - b.ts;
}

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, value),
    removeItem: (key) => map.delete(key),
  };
}

/** localStorage can throw (private mode, quota, disabled storage). Never fatal. */
export function resolveStorage(candidate) {
  if (candidate) {
    try {
      const probe = '__updraft_probe__';
      candidate.setItem(probe, '1');
      candidate.removeItem(probe);
      return candidate;
    } catch {
      /* fall through */
    }
  }
  if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
    try {
      const probe = '__updraft_probe__';
      globalThis.localStorage.setItem(probe, '1');
      globalThis.localStorage.removeItem(probe);
      return globalThis.localStorage;
    } catch {
      /* fall through */
    }
  }
  return createMemoryStorage();
}

export class Leaderboard {
  constructor({ storage = null, key = LEADERBOARD.storageKey, now = () => Date.now() } = {}) {
    this.storage = resolveStorage(storage);
    this.key = key;
    this.now = now;
    this.entries = this.load();
  }

  load() {
    let raw = null;
    try {
      raw = this.storage.getItem(this.key);
    } catch {
      raw = null;
    }
    if (!raw) return [];
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return [];
    }
    const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.entries) ? parsed.entries : [];
    return list
      .map(normalizeEntry)
      .filter(Boolean)
      .sort(compareEntries)
      .slice(0, LEADERBOARD.maxEntries);
  }

  save() {
    try {
      this.storage.setItem(this.key, JSON.stringify({ version: 1, entries: this.entries }));
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Record a finished run.
   * @returns {{entry:object, position:number, isBest:boolean, isDailyBest:boolean, duplicate:boolean}}
   */
  submit({ name, score, rank = '', accuracy = 0, ts = this.now() }) {
    const cleanScore = safeScore(score);
    const clean = { name: sanitizeName(name), score: cleanScore, rank, accuracy, ts };
    const duplicate = this.entries.find(
      (entry) =>
        entry.name === clean.name &&
        entry.score === clean.score &&
        Math.abs(entry.ts - clean.ts) <= LEADERBOARD.duplicateWindowMs,
    );

    if (duplicate) {
      return {
        entry: duplicate,
        position: this.positionOf(duplicate.id),
        isBest: false,
        isDailyBest: false,
        duplicate: true,
      };
    }

    const entry = normalizeEntry({ ...clean, id: `${clean.ts.toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}` });
    const previousBest = this.best()?.score ?? -1;
    const previousDaily = this.dailyBest(dayKey(clean.ts))?.score ?? -1;

    this.entries = [...this.entries, entry].sort(compareEntries).slice(0, LEADERBOARD.maxEntries);
    this.save();

    return {
      entry,
      position: this.positionOf(entry.id),
      isBest: entry.score > previousBest,
      isDailyBest: entry.score > previousDaily,
      duplicate: false,
    };
  }

  /** Rename an existing run (the kiosk saves first, then the player types a name). */
  rename(id, name) {
    const entry = this.entries.find((row) => row.id === id);
    if (!entry) return false;
    entry.name = sanitizeName(name);
    this.save();
    return true;
  }

  positionOf(id) {
    const index = this.entries.findIndex((entry) => entry.id === id);
    return index === -1 ? -1 : index + 1;
  }

  top(count = LEADERBOARD.visibleEntries) {
    return this.entries.slice(0, Math.max(0, count));
  }

  best() {
    return this.entries.length > 0 ? this.entries[0] : null;
  }

  dailyBest(day = dayKey(this.now())) {
    const found = this.entries.filter((entry) => entry.day === day);
    return found.length > 0 ? found[0] : null;
  }

  clear() {
    this.entries = [];
    this.save();
  }

  export() {
    return JSON.stringify({ version: 1, exportedAt: this.now(), entries: this.entries }, null, 2);
  }

  /** Merge an exported board (e.g. from yesterday's booth laptop). */
  import(json) {
    let parsed;
    try {
      parsed = JSON.parse(json);
    } catch {
      return { added: 0, error: 'unreadable' };
    }
    const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.entries) ? parsed.entries : [];
    const known = new Set(this.entries.map((entry) => `${entry.name}|${entry.score}|${entry.ts}`));
    let added = 0;
    for (const raw of list) {
      const entry = normalizeEntry(raw);
      if (!entry) continue;
      const key = `${entry.name}|${entry.score}|${entry.ts}`;
      if (known.has(key)) continue;
      known.add(key);
      this.entries.push(entry);
      added += 1;
    }
    this.entries.sort(compareEntries);
    this.entries = this.entries.slice(0, LEADERBOARD.maxEntries);
    this.save();
    return { added, error: null };
  }
}
