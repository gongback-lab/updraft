#!/usr/bin/env node
/**
 * Difficulty calibration.
 *
 * Runs synthetic players of increasing skill through the real simulation and
 * prints the score distribution. The rank thresholds in src/core/config.js were
 * set from this table, and a booth organiser can re-run it after retuning.
 *
 *   node tools/calibrate.mjs            # 5 tiers × 40 runs each
 *   node tools/calibrate.mjs 100        # more runs per tier
 */

import { Session } from '../src/core/session.js';
import { PHASES, TIMING, PULSE, DRIFT } from '../src/core/config.js';
import { rankFor } from '../src/core/scoring.js';

const STEP = TIMING.stepMs;

const TIERS = [
  { name: 'first-timer', perfect: 0.28, aim: 0.55, discipline: 0.68, tracking: 0.28 },
  { name: 'casual', perfect: 0.5, aim: 0.72, discipline: 0.85, tracking: 0.17 },
  { name: 'regular', perfect: 0.68, aim: 0.85, discipline: 0.92, tracking: 0.11 },
  { name: 'sharp', perfect: 0.85, aim: 0.94, discipline: 0.96, tracking: 0.07 },
  { name: 'pro', perfect: 0.95, aim: 0.98, discipline: 0.99, tracking: 0.035 },
];

function gauss(random) {
  return Math.sqrt(-2 * Math.log(random() + 1e-9)) * Math.cos(2 * Math.PI * random());
}

/** A synthetic player: the same loop the UI runs, with human-ish error. */
function playTier(tier, seed) {
  const session = new Session({ seed });
  const random = (() => {
    let state = seed * 1103515245 + 12345;
    return () => {
      state = (state * 1103515245 + 12345) & 0x7fffffff;
      return state / 0x7fffffff;
    };
  })();

  let desiredProgress = null;
  let nextShotAt = 0;
  const pointer = { x: 500, y: 300 };

  while (session.state !== 'done') {
    const view = session.view;
    const input = { pointer: { ...pointer }, taps: [] };

    if (view.state === 'phase' && view.phase.id === 'pulse') {
      const entity = view.entities[0];
      if (!entity) {
        desiredProgress = null;
      } else if (entity.kind === 'hazard') {
        if (random() > tier.discipline) {
          input.taps.push({ x: entity.x, y: entity.y });
        }
      } else {
        if (desiredProgress === null) {
          const lock = (PULSE.ringOuter - 1) / (PULSE.ringOuter - PULSE.ringInner);
          const spread = 0.14 * (1 - tier.perfect) + 0.02;
          desiredProgress = lock + gauss(random) * spread;
        }
        if (entity.progress >= desiredProgress) {
          input.taps.push({ x: entity.x, y: entity.y });
          desiredProgress = null;
        }
      }
    } else if (view.state === 'phase' && view.phase.id === 'flick') {
      const elapsed = session.phaseElapsed;
      if (elapsed >= nextShotAt) {
        const drones = view.entities.filter((entity) => entity.kind !== 'decoy');
        const decoys = view.entities.filter((entity) => entity.kind === 'decoy');
        const wrong = decoys.length > 0 && random() > tier.discipline;
        const pool = wrong ? decoys : drones;
        if (pool.length > 0) {
          const target = pool.sort((a, b) => (a.kind === 'priority' ? -1 : 1) - (b.kind === 'priority' ? -1 : 1))[0];
          // Humans miss: the tap lands off-centre by an amount that grows as
          // skill drops, and a tap outside the ring is a whiff.
          const jitter = 0.3 + (1 - tier.aim) * 2.1;
          pointer.x = target.x + gauss(random) * target.r * jitter;
          pointer.y = target.y + gauss(random) * target.r * jitter;
          input.taps.push({ x: pointer.x, y: pointer.y });
          nextShotAt = elapsed + 190 + (1 - tier.aim) * 1000 + random() * 140;
        } else {
          nextShotAt = elapsed + 120;
        }
      }
    } else if (view.state === 'phase' && view.phase.id === 'drift') {
      const runner = view.entities[0];
      if (runner) {
        const lag = tier.tracking;
        pointer.x += (runner.x - pointer.x) * (1 - lag);
        pointer.y += (runner.y - pointer.y) * (1 - lag);
        pointer.x += gauss(random) * runner.r * lag * 2.2;
        pointer.y += gauss(random) * runner.r * lag * 2.2;
        input.pointer = { ...pointer };
      }
    }

    session.update(STEP, input);
  }
  return session.result;
}

const runs = Number(process.argv[2]) || 40;
const rows = [];

for (const tier of TIERS) {
  const results = [];
  for (let i = 0; i < runs; i += 1) {
    results.push(playTier(tier, 1000 + i * 7919));
  }
  const pick = (list, p) => list[Math.min(list.length - 1, Math.floor(p * list.length))];
  const scores = results.map((result) => result.score).sort((a, b) => a - b);
  const phases = results[0].phases.map((phase) => ({
    id: phase.id,
    median: pick(results.map((result) => result.phases.find((row) => row.id === phase.id).score).sort((a, b) => a - b), 0.5),
  }));
  rows.push({
    tier: tier.name,
    min: scores[0],
    p25: pick(scores, 0.25),
    median: pick(scores, 0.5),
    p75: pick(scores, 0.75),
    max: scores[scores.length - 1],
    rank: rankFor(pick(scores, 0.5)).label,
    phases,
  });
}

const width = { tier: 13, num: 8 };
const header = `${'TIER'.padEnd(width.tier)}${'MIN'.padStart(width.num)}${'P25'.padStart(width.num)}${'MEDIAN'.padStart(width.num)}${'P75'.padStart(width.num)}${'MAX'.padStart(width.num)}  MEDIAN RANK`;
console.log(`UPDRAFT calibration · ${runs} runs per tier · ${PHASES.length} phases · ${TIMING.stepMs.toFixed(2)} ms step`);
console.log(header);
console.log('-'.repeat(header.length));
for (const row of rows) {
  console.log(
    row.tier.padEnd(width.tier) +
      String(row.min).padStart(width.num) +
      String(row.p25).padStart(width.num) +
      String(row.median).padStart(width.num) +
      String(row.p75).padStart(width.num) +
      String(row.max).padStart(width.num) +
      `  ${row.rank}`,
  );
}

console.log('\nMEDIAN SCORE BY PHASE');
console.log(`${'TIER'.padEnd(width.tier)}${'PULSE'.padStart(width.num)}${'FLICK'.padStart(width.num)}${'DRIFT'.padStart(width.num)}`);
console.log('-'.repeat(width.tier + width.num * 3));
for (const row of rows) {
  console.log(
    row.tier.padEnd(width.tier) +
      row.phases.map((phase) => String(phase.median).padStart(width.num)).join(''),
  );
}
console.log(`\nDRIFT target radius: ${(DRIFT.runnerRate * 600).toFixed(1)} units`);
