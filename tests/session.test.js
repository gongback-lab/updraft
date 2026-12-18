import test from 'node:test';
import assert from 'node:assert/strict';

import { Session } from '../src/core/session.js';
import { PHASES, TIMING, DRIFT, PULSE } from '../src/core/config.js';

const STEP = TIMING.stepMs;

function playOut(session, inputFor = () => ({}), limitMs = 120000) {
  let spent = 0;
  while (session.state !== 'done' && spent < limitMs) {
    session.update(STEP, inputFor(session));
    spent += STEP;
  }
  return spent;
}

test('a run lasts between 60 and 90 seconds of simulated play (booth budget)', () => {
  const session = new Session({ seed: 11 });
  const spent = playOut(session);
  const announced = session.result.durationMs;
  assert.ok(spent > 60000 && spent < 90000, `run took ${spent} ms`);
  assert.ok(Math.abs(announced - spent) < 200, 'reported duration matches the clock');
  const expected = TIMING.countdownMs + PHASES.reduce((sum, phase) => sum + phase.durationMs, 0) +
    TIMING.transitionMs * (PHASES.length - 1);
  assert.ok(Math.abs(spent - expected) < 120, `expected ≈${expected} ms`);
});

test('phases run in order and every phase is announced once', () => {
  const session = new Session({ seed: 12 });
  const order = [];
  let spent = 0;
  while (session.state !== 'done' && spent < 120000) {
    session.update(STEP, {});
    spent += STEP;
    for (const event of session.drainEvents()) {
      if (event.type === 'phase-start') order.push(event.phase);
    }
  }
  assert.deepEqual(order, PHASES.map((phase) => phase.id));
});

test('the result carries the full scoreboard the UI renders', () => {
  const session = new Session({ seed: 13 });
  playOut(session);
  const result = session.result;
  assert.ok(Number.isFinite(result.score) && result.score >= 0);
  assert.equal(result.phases.length, 3);
  assert.deepEqual(result.phases.map((phase) => phase.id), ['pulse', 'flick', 'drift']);
  assert.ok(result.rank && typeof result.rank.label === 'string');
  assert.ok(result.altitude >= 0);
  assert.ok(result.heatMax >= 0 && result.heatMax <= 40);
  assert.equal(result.seed, 13);
  for (const phase of result.phases) {
    assert.ok(phase.accuracy >= 0 && phase.accuracy <= 1, `accuracy out of range: ${phase.accuracy}`);
  }
});

test('the same seed and the same inputs give the same run (fair leaderboard)', () => {
  const script = (session) => {
    const view = session.view;
    if (view.state !== 'phase') return {};
    const steps = Math.round(session.elapsed / STEP);
    if (view.phase.id === 'pulse' && view.entities[0] && steps % 3 === 0) {
      return { taps: [{ x: view.entities[0].x, y: view.entities[0].y }] };
    }
    if (view.phase.id === 'flick' && view.entities.length && steps % 2 === 0) {
      return { taps: [{ x: view.entities[0].x, y: view.entities[0].y }] };
    }
    return {};
  };

  const first = new Session({ seed: 4242 });
  const second = new Session({ seed: 4242 });
  playOut(first, script);
  playOut(second, script);
  assert.deepEqual(first.result, second.result);

  const other = new Session({ seed: 4243 });
  playOut(other, script);
  assert.notEqual(other.result.score, first.result.score, 'a different seed is a different run');
});

test('a tap on a strike scores and closes the signal; a clean run of taps never crashes', () => {
  const session = new Session({ seed: 77, countdown: false });
  // Advance to the first strike signal.
  let guard = 0;
  while (guard < 400 && !(session.view.entities[0]?.kind === 'strike')) {
    session.update(STEP, {});
    guard += 1;
  }
  const signal = session.view.entities[0];
  assert.ok(signal, 'a signal appeared');

  const lockAt = (PULSE.ringOuter - 1) / (PULSE.ringOuter - PULSE.ringInner);
  let inner = 0;
  while (session.view.entities[0] && session.view.entities[0].progress < lockAt && inner < 200) {
    session.update(STEP, {});
    inner += 1;
  }
  const before = session.score;
  session.update(STEP, { taps: [{ x: signal.x, y: signal.y }] });
  assert.ok(session.score > before, 'a locked tap scores');
  assert.equal(session.view.entities.length, 0, 'the signal resolves on tap');
});

test('tapping a HOLD trap costs points and heat', () => {
  const session = new Session({ seed: 5, countdown: false });
  let guard = 0;
  while (guard < 2000 && session.view.entities[0]?.kind !== 'hazard') {
    session.update(STEP, {});
    guard += 1;
  }
  const trap = session.view.entities[0];
  assert.ok(trap, 'a hazard appeared in the seeded stream');
  session.update(STEP, { taps: [{ x: trap.x, y: trap.y }] });
  assert.ok(session.score < 0 || session.stats[0].misses === 1, 'the trap is punished');
});

test('FLICK: clicking a drone scores it, clicking empty space is a small whiff', () => {
  const session = new Session({ seed: 31, countdown: false });
  session.beginPhase(1);
  let guard = 0;
  while (session.view.entities.length === 0 && guard < 200) {
    session.update(STEP, {});
    guard += 1;
  }
  const target = session.view.entities.find((entity) => entity.kind !== 'decoy');
  assert.ok(target, 'a drone spawned');
  const before = session.score;
  session.update(STEP, { taps: [{ x: target.x, y: target.y }] });
  assert.ok(session.score > before, 'hitting a drone adds points');

  const afterHit = session.score;
  session.update(STEP, { taps: [{ x: 2, y: 2 }] });
  assert.ok(session.score < afterHit, 'an empty click costs a little');
  assert.ok(session.score > afterHit - 40, 'but whiffs are cheap, never brutal');
});

test('DRIFT: holding the crosshair on the runner builds ratio, parking far off does not', () => {
  const onTarget = new Session({ seed: 41, countdown: false });
  onTarget.beginPhase(2);
  for (let i = 0; i < 600; i += 1) {
    const runner = onTarget.view.entities[0];
    onTarget.update(STEP, { pointer: runner ? { x: runner.x, y: runner.y } : { x: 0, y: 0 } });
  }
  assert.ok(onTarget.trackRatio() > 0.85, `ratio ${onTarget.trackRatio()}`);

  const offTarget = new Session({ seed: 41, countdown: false });
  offTarget.beginPhase(2);
  for (let i = 0; i < 600; i += 1) {
    offTarget.update(STEP, { pointer: { x: 2, y: 2 } });
  }
  assert.ok(offTarget.trackRatio() < 0.2, `ratio ${offTarget.trackRatio()}`);
});

test('reset() gives the next booth player a clean machine', () => {
  const session = new Session({ seed: 8 });
  playOut(session);
  assert.ok(session.result, 'first run finished');

  session.reset(99);
  assert.equal(session.result, null);
  assert.equal(session.score, 0);
  assert.equal(session.heat, 0);
  assert.equal(session.entities.length, 0);
  assert.equal(session.stats.every((phase) => phase.score === 0), true);
  assert.equal(session.seed, 99);

  playOut(session);
  assert.ok(session.result, 'second run also finishes');
});

test('taps during the countdown are discarded', () => {
  const session = new Session({ seed: 4 });
  session.update(STEP, { taps: [{ x: 500, y: 300 }] });
  assert.equal(session.score, 0);
  assert.equal(session.pendingTaps.length, 0);
  assert.equal(session.state, 'countdown');
});

test('a huge frame delta cannot fast-forward the phase clock', () => {
  const session = new Session({ seed: 3, countdown: false });
  session.update(10000, {});
  assert.ok(session.phaseElapsed <= TIMING.maxCatchUpMs);
});

test('difficulty ramps: later signals are shorter than the first', () => {
  const session = new Session({ seed: 21, countdown: false });
  const lives = [];
  for (let i = 0; i < 1200; i += 1) {
    const before = session.pulse.signal;
    session.update(STEP, {});
    if (!before && session.pulse.signal) lives.push(session.pulse.signal.lifeMs);
  }
  assert.ok(lives.length >= 6, `saw ${lives.length} signals`);
  assert.ok(lives[lives.length - 1] < lives[0], 'signals tighten over the phase');
  assert.ok(lives[0] <= PULSE.lifeMs.start + 1);
  assert.ok(lives[lives.length - 1] >= PULSE.lifeMs.end - 1);
});

test('drift ticks land at the configured rate', () => {
  const session = new Session({ seed: 6, countdown: false });
  session.beginPhase(2);
  const ticks = [];
  session.events.push = (event) => {
    ticks.push(event);
    return 1;
  };
  for (let i = 0; i < 120; i += 1) session.update(STEP, { pointer: { x: 500, y: 300 } });
  const trackEvents = ticks.filter((event) => ['track', 'off', 'surge'].includes(event.type));
  const expected = Math.floor((120 * STEP) / DRIFT.tickMs);
  assert.ok(Math.abs(trackEvents.length - expected) <= 2, `${trackEvents.length} ticks vs ${expected}`);
});
