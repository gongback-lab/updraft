import test from 'node:test';
import assert from 'node:assert/strict';

import { mulberry32, seedFromString, between, lerp } from '../src/core/rng.js';

test('same seed reproduces the same stream', () => {
  const a = mulberry32(12345);
  const b = mulberry32(12345);
  for (let i = 0; i < 50; i += 1) {
    assert.equal(a(), b(), `diverged at draw ${i}`);
  }
});

test('different seeds diverge', () => {
  const a = mulberry32(1);
  const b = mulberry32(2);
  const first = Array.from({ length: 10 }, () => a());
  const second = Array.from({ length: 10 }, () => b());
  assert.notDeepEqual(first, second);
});

test('draws stay inside [0, 1)', () => {
  const random = mulberry32(999);
  for (let i = 0; i < 5000; i += 1) {
    const value = random();
    assert.ok(value >= 0 && value < 1, `out of range: ${value}`);
  }
});

test('between() respects its bounds', () => {
  const random = mulberry32(7);
  for (let i = 0; i < 1000; i += 1) {
    const value = between(random, -5, 5);
    assert.ok(value >= -5 && value < 5);
  }
});

test('lerp clamps outside the 0..1 window', () => {
  assert.equal(lerp(10, 20, 0), 10);
  assert.equal(lerp(10, 20, 1), 20);
  assert.equal(lerp(10, 20, 0.5), 15);
  assert.equal(lerp(10, 20, -4), 10);
  assert.equal(lerp(10, 20, 9), 20);
});

test('seedFromString is stable across runs', () => {
  assert.equal(seedFromString('booth-day-1'), seedFromString('booth-day-1'));
  assert.notEqual(seedFromString('booth-day-1'), seedFromString('booth-day-2'));
});
