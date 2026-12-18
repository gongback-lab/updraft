import test from 'node:test';
import assert from 'node:assert/strict';

import {
  Leaderboard,
  sanitizeName,
  normalizeEntry,
  compareEntries,
  dayKey,
  escapeHtml,
  resolveStorage,
} from '../src/core/leaderboard.js';
import { LEADERBOARD } from '../src/core/config.js';

function memoryStorage() {
  const map = new Map();
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, value),
    removeItem: (key) => map.delete(key),
  };
}

test('names are display-safe: no markup, no control characters, capped length', () => {
  assert.equal(sanitizeName('<script>alert(1)</script>'), 'scriptalert1', 'markup is stripped, then the name is capped');
  assert.equal(sanitizeName('  a   b  '), 'a b');
  assert.equal(sanitizeName(''), LEADERBOARD.defaultName);
  assert.equal(sanitizeName('   '), LEADERBOARD.defaultName);
  assert.equal(sanitizeName(null), LEADERBOARD.defaultName);
  assert.equal(Array.from(sanitizeName('ABCDEFGHIJKLMNOP')).length, LEADERBOARD.nameMaxLength);
  assert.equal(sanitizeName('한상'), '한상', 'Korean names survive');
  assert.equal(sanitizeName('a\nb'), 'ab');
});

test('escapeHtml neutralises injected markup for the board screen', () => {
  assert.equal(escapeHtml('<img src=x onerror=1>'), '&lt;img src=x onerror=1&gt;');
  assert.equal(escapeHtml(`O'Brien & "co"`), 'O&#39;Brien &amp; &quot;co&quot;');
});

test('entries sort by score, then by who got there first', () => {
  const list = [
    { name: 'A', score: 100, ts: 200 },
    { name: 'B', score: 300, ts: 300 },
    { name: 'C', score: 300, ts: 100 },
  ].sort(compareEntries);
  assert.deepEqual(list.map((entry) => entry.name), ['C', 'B', 'A']);
});

test('a submitted run reports its position and best flags', () => {
  const storage = memoryStorage();
  const board = new Leaderboard({ storage, now: () => 1000 });

  const first = board.submit({ name: 'HANEUL', score: 4200, rank: 'ridgeline' });
  assert.equal(first.duplicate, false);
  assert.equal(first.position, 1);
  assert.equal(first.isBest, true);
  assert.equal(first.isDailyBest, true);

  const second = board.submit({ name: 'MIN', score: 9000, rank: 'stratos', ts: 2000 });
  assert.equal(second.position, 1);
  assert.equal(second.isBest, true);

  const third = board.submit({ name: 'ZED', score: 1200, ts: 3000 });
  assert.equal(third.position, 3);
  assert.equal(third.isBest, false);
});

test('double taps on the result screen do not create duplicate rows', () => {
  const board = new Leaderboard({ storage: memoryStorage(), now: () => 5000 });
  board.submit({ name: 'PLAYER', score: 1500 });
  const again = board.submit({ name: 'PLAYER', score: 1500 });
  assert.equal(again.duplicate, true);
  assert.equal(board.entries.length, 1);

  const later = board.submit({ name: 'PLAYER', score: 1500, ts: 5000 + LEADERBOARD.duplicateWindowMs + 1 });
  assert.equal(later.duplicate, false);
  assert.equal(board.entries.length, 2, 'a genuinely separate run still lands');
});

test('the board persists and reloads through storage', () => {
  const storage = memoryStorage();
  const first = new Leaderboard({ storage, now: () => 100 });
  first.submit({ name: 'A', score: 2000 });

  const reloaded = new Leaderboard({ storage });
  assert.equal(reloaded.entries.length, 1);
  assert.equal(reloaded.best().score, 2000);
  assert.equal(reloaded.best().name, 'A');
});

test('a corrupt storage blob degrades to an empty board instead of throwing', () => {
  const storage = memoryStorage();
  storage.setItem(LEADERBOARD.storageKey, '{not json');
  const board = new Leaderboard({ storage });
  assert.deepEqual(board.entries, []);
  board.submit({ name: 'X', score: 10 });
  assert.equal(board.entries.length, 1);
});

test('hand-edited rows are coerced into valid entries', () => {
  const storage = memoryStorage();
  storage.setItem(
    LEADERBOARD.storageKey,
    JSON.stringify({
      entries: [
        { name: '<b>bad</b>', score: '1200', ts: '1600' },
        { name: null, score: -5, ts: 'x' },
        null,
      ],
    }),
  );
  const board = new Leaderboard({ storage });
  assert.equal(board.entries.length, 2);
  assert.equal(board.entries[0].score, 1200);
  assert.equal(board.entries[1].score, 0);
  assert.equal(board.entries[1].name, LEADERBOARD.defaultName);
});

test('storage that throws falls back to memory instead of breaking the booth', () => {
  const hostile = {
    getItem() {
      throw new Error('denied');
    },
    setItem() {
      throw new Error('quota');
    },
    removeItem() {
      throw new Error('denied');
    },
  };
  const resolved = resolveStorage(hostile);
  assert.ok(resolved, 'a storage is always returned');
  const board = new Leaderboard({ storage: hostile, now: () => 1 });
  const saved = board.submit({ name: 'OFFLINE', score: 700 });
  assert.equal(saved.duplicate, false);
  assert.equal(board.entries.length, 1);
});

test('the table shows the top N and the board caps its memory', () => {
  const board = new Leaderboard({ storage: memoryStorage(), now: () => 0 });
  for (let i = 1; i <= 40; i += 1) {
    board.submit({ name: `P${i}`, score: i * 100, ts: i * 10000 });
  }
  assert.equal(board.top().length, LEADERBOARD.visibleEntries);
  assert.equal(board.top(3).length, 3);
  assert.equal(board.best().score, 4000);
  assert.equal(board.entries.length, 40);
});

test('daily best tracks the local calendar day', () => {
  const board = new Leaderboard({ storage: memoryStorage(), now: () => new Date(2026, 11, 18, 10, 0, 0).getTime() });
  const today = new Date(2026, 11, 18, 11, 0, 0).getTime();
  const yesterday = new Date(2026, 11, 17, 23, 0, 0).getTime();
  board.submit({ name: 'OLD', score: 9000, ts: yesterday });
  board.submit({ name: 'NEW', score: 3000, ts: today });

  assert.equal(board.dailyBest().name, 'NEW');
  assert.equal(dayKey(today), '2026-12-18');
  assert.equal(board.best().name, 'OLD', 'the all-time board still keeps the better run');
});

test('renaming keeps the entry and its position', () => {
  const board = new Leaderboard({ storage: memoryStorage(), now: () => 1 });
  const saved = board.submit({ name: 'PLAYER', score: 2500 });
  assert.equal(board.rename(saved.entry.id, 'HANEUL'), true);
  assert.equal(board.best().name, 'HANEUL');
  assert.equal(board.best().score, 2500);
  assert.equal(board.rename('missing-id', 'NOBODY'), false);
});

test('export and import move a day of scores between machines', () => {
  const monday = new Leaderboard({ storage: memoryStorage(), now: () => 10 });
  monday.submit({ name: 'A', score: 1000, ts: 10 });
  monday.submit({ name: 'B', score: 2000, ts: 20 });
  const payload = monday.export();

  const tuesday = new Leaderboard({ storage: memoryStorage(), now: () => 30 });
  const merged = tuesday.import(payload);
  assert.equal(merged.added, 2);
  assert.equal(tuesday.entries.length, 2);
  assert.equal(tuesday.import(payload).added, 0, 'importing twice changes nothing');
  assert.equal(tuesday.import('nope').error, 'unreadable');
});

test('normalizeEntry always answers with a usable record', () => {
  const entry = normalizeEntry({ name: 'ok', score: 10.6, ts: 500 });
  assert.equal(entry.score, 11);
  assert.equal(entry.day, dayKey(500));
  assert.equal(normalizeEntry(undefined), null);
  assert.equal(normalizeEntry('string'), null);
});
