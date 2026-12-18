import test from 'node:test';
import assert from 'node:assert/strict';

import {
  multiplierFor,
  applyHeat,
  award,
  pulseTap,
  pulseExpire,
  flickHit,
  flickExpire,
  flickAccuracyBonus,
  driftTick,
  driftRatioBonus,
  rankFor,
  nextRankFor,
  altitudeFor,
  formatScore,
  formatAltitude,
} from '../src/core/scoring.js';
import { PULSE, FLICK, DRIFT, RANKS } from '../src/core/config.js';

test('heat multiplier is linear, capped and floored', () => {
  assert.equal(multiplierFor(0), 1);
  assert.equal(multiplierFor(20), 2);
  assert.equal(multiplierFor(40), 3);
  assert.equal(multiplierFor(400), 3, 'never exceeds 3x');
  assert.equal(multiplierFor(-10), 1, 'never below 1x');
});

test('applyHeat clamps to the 0..40 band', () => {
  assert.equal(applyHeat(0, -20), 0);
  assert.equal(applyHeat(39, 5), 40);
  assert.equal(applyHeat(10, 5), 15);
});

test('awards scale with heat, penalties never do', () => {
  assert.equal(award(100, 0), 100);
  assert.equal(award(100, 20), 200);
  assert.equal(award(100, 40), 300);
  assert.equal(award(-85, 40), -85, 'penalty stays flat at full heat');
});

test('PULSE: perfect, good, late and early taps', () => {
  const perfect = pulseTap({ kind: 'strike', deltaRatio: PULSE.perfectWindow * 0.5, heat: 0 });
  assert.equal(perfect.outcome, 'perfect');
  assert.equal(perfect.points, PULSE.perfectBase);
  assert.equal(perfect.heatAfter, PULSE.perfectHeat);

  const good = pulseTap({ kind: 'strike', deltaRatio: PULSE.perfectWindow * 2, heat: 0 });
  assert.equal(good.outcome, 'good');
  assert.equal(good.points, PULSE.goodBase);

  const late = pulseTap({ kind: 'strike', deltaRatio: PULSE.goodWindow * 1.4, heat: 20 });
  assert.equal(late.outcome, 'miss');
  assert.equal(late.points, PULSE.missPenalty, 'penalty is flat regardless of heat');
  assert.equal(late.heatAfter, 12);
});

test('PULSE: hazard taps cost, hazard holds pay', () => {
  const tapped = pulseTap({ kind: 'hazard', deltaRatio: 0, heat: 30 });
  assert.equal(tapped.outcome, 'hazard');
  assert.equal(tapped.points, PULSE.hazardPenalty);
  assert.equal(tapped.heatAfter, 14);

  const held = pulseExpire({ kind: 'hazard', heat: 10 });
  assert.equal(held.outcome, 'discipline');
  assert.equal(held.points, Math.round(PULSE.disciplineBase * 1.5), 'holding at heat 10 pays the multiplier');
  assert.equal(held.heatAfter, 13);
});

test('PULSE: an untouched strike is a miss', () => {
  const missed = pulseExpire({ kind: 'strike', heat: 4 });
  assert.equal(missed.outcome, 'miss');
  assert.equal(missed.points, PULSE.expirePenalty);
  assert.equal(missed.heatAfter, 0);
});

test('FLICK: normal, priority, headshot and decoy', () => {
  const normal = flickHit({ kind: 'normal', heat: 0 });
  assert.equal(normal.points, FLICK.normalBase);

  const priority = flickHit({ kind: 'priority', heat: 0 });
  assert.equal(priority.points, FLICK.priorityBase);
  assert.ok(priority.points > normal.points * 2, 'gold must be worth chasing');

  const headshot = flickHit({ kind: 'normal', headshot: true, heat: 0 });
  assert.equal(headshot.points, Math.round(FLICK.normalBase * (1 + FLICK.headshotRate)));
  assert.equal(headshot.outcome, 'headshot');

  const decoy = flickHit({ kind: 'decoy', heat: 20 });
  assert.equal(decoy.outcome, 'decoy');
  assert.equal(decoy.points, FLICK.decoyPenalty);
  assert.equal(decoy.heatAfter, 4);
});

test('FLICK: expired decoys are free, expired drones break the streak', () => {
  assert.equal(flickExpire({ kind: 'decoy', heat: 20 }).points, 0);
  assert.equal(flickExpire({ kind: 'decoy', heat: 20 }).heatAfter, 20);
  const expired = flickExpire({ kind: 'normal', heat: 10 });
  assert.equal(expired.heatAfter, 6);
  assert.equal(expired.points, 0);
});

test('FLICK: accuracy bonus only above the threshold', () => {
  const weak = flickAccuracyBonus({ hits: 5, misses: 5, decoyHits: 0, heat: 0 });
  assert.equal(weak.points, 0);
  assert.equal(weak.accuracy, 0.5);

  const sharp = flickAccuracyBonus({ hits: 19, misses: 1, decoyHits: 0, heat: 0 });
  assert.ok(sharp.points > 0);
  assert.ok(sharp.points <= FLICK.accuracyBonusRate);
});

test('DRIFT: on-target ticks score, surge doubles, off-target burns heat', () => {
  const normal = driftTick({ onTarget: true, surge: false, heat: 0 });
  assert.equal(normal.points, DRIFT.tickBase);
  assert.equal(normal.heatAfter, DRIFT.onHeat);

  const surge = driftTick({ onTarget: true, surge: true, heat: 0 });
  assert.equal(surge.points, DRIFT.tickBase * DRIFT.surgeRate);

  const off = driftTick({ onTarget: false, surge: true, heat: 3 });
  assert.equal(off.points, 0);
  assert.equal(off.heatAfter, 0);
});

test('DRIFT: sustained tracking bonus respects the ratio floor', () => {
  assert.equal(driftRatioBonus({ ratio: 0.3, heat: 0 }).points, 0);
  assert.ok(driftRatioBonus({ ratio: 0.9, heat: 0 }).points > 400);
});

test('ranks climb in order and never overflow', () => {
  assert.equal(rankFor(0).key, RANKS[0].key);
  assert.equal(rankFor(RANKS[3].min).key, RANKS[3].key);
  assert.equal(rankFor(10 ** 9).key, RANKS[RANKS.length - 1].key);
  assert.equal(nextRankFor(0).key, RANKS[1].key);
  assert.equal(nextRankFor(10 ** 9), null);
});

test('altitude and number formatting', () => {
  assert.equal(altitudeFor(1000), 500);
  assert.equal(altitudeFor(-50), 0);
  assert.equal(formatScore(12345), '12,345');
  assert.equal(formatAltitude(8420), '8,420 m');
  assert.equal(formatAltitude(Number.NaN), '0 m');
});
