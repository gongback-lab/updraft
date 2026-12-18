/**
 * UPDRAFT — scoring rules.
 *
 * Pure functions only: no DOM, no timers, no randomness. Everything the game
 * awards can be recomputed here, which is what the scoring tests exercise.
 *
 * Model in one paragraph: every correct action adds a *base* value multiplied
 * by the current HEAT multiplier; every mistake subtracts a flat penalty and
 * burns heat. Heat is a bounded integer so the multiplier never runs away
 * (1.0× → 3.0×) and a bad player never drops below zero score.
 */

import { HEAT_MAX } from './constants.js';
import { PULSE, FLICK, DRIFT, RANKS, ALTITUDE } from './config.js';

/** 1.00 at heat 0, 3.00 at heat 40. */
export function multiplierFor(heat) {
  const clamped = heat < 0 ? 0 : heat > HEAT_MAX ? HEAT_MAX : heat;
  return 1 + clamped * 0.05;
}

/** Clamp a heat value into [0, HEAT_MAX]. */
export function applyHeat(heat, delta) {
  const next = heat + delta;
  if (next < 0) return 0;
  if (next > HEAT_MAX) return HEAT_MAX;
  return next;
}

/** Positive awards scale with heat; penalties stay flat so they always sting. */
export function award(base, heat) {
  if (base <= 0) return Math.round(base);
  return Math.round(base * multiplierFor(heat));
}

function score(heat, base, heatDelta, outcome) {
  return {
    points: award(base, heat),
    heatDelta,
    outcome,
    heatAfter: applyHeat(heat, heatDelta),
  };
}

function penalty(heat, points, heatDelta, outcome) {
  return {
    points,
    heatDelta,
    outcome,
    heatAfter: applyHeat(heat, heatDelta),
  };
}

/* ------------------------------------------------------------------ PULSE */

/**
 * Player tapped during a PULSE signal.
 * @param {{kind:'strike'|'hazard', deltaRatio:number, heat:number}} input
 *   deltaRatio = |tapTime - lockTime| / signalLife (0 = perfectly on the lock).
 */
export function pulseTap({ kind, deltaRatio, heat }) {
  if (kind === 'hazard') {
    return penalty(heat, PULSE.hazardPenalty, PULSE.hazardHeat, 'hazard');
  }
  if (deltaRatio <= PULSE.perfectWindow) {
    return score(heat, PULSE.perfectBase, PULSE.perfectHeat, 'perfect');
  }
  if (deltaRatio <= PULSE.goodWindow) {
    return score(heat, PULSE.goodBase, PULSE.goodHeat, 'good');
  }
  return penalty(heat, PULSE.missPenalty, PULSE.missHeat, 'miss');
}

/** A signal timed out untouched. */
export function pulseExpire({ kind, heat }) {
  if (kind === 'hazard') {
    return score(heat, PULSE.disciplineBase, PULSE.disciplineHeat, 'discipline');
  }
  return penalty(heat, PULSE.expirePenalty, PULSE.missHeat, 'miss');
}

/* ------------------------------------------------------------------ FLICK */

/** Player clicked a drone. `headshot` adds a share of the base value. */
export function flickHit({ kind, headshot = false, heat }) {
  if (kind === 'decoy') {
    return penalty(heat, FLICK.decoyPenalty, FLICK.decoyHeat, 'decoy');
  }
  const base = kind === 'priority' ? FLICK.priorityBase : FLICK.normalBase;
  const withBonus = headshot ? base * (1 + FLICK.headshotRate) : base;
  return score(heat, withBonus, FLICK.hitHeat, headshot ? 'headshot' : 'hit');
}

/** A drone faded before it was popped. */
export function flickExpire({ kind, heat }) {
  if (kind === 'decoy') {
    return { points: 0, heatDelta: 0, outcome: 'neutral', heatAfter: heat };
  }
  return penalty(heat, 0, FLICK.expireHeat, 'miss');
}

/** End-of-phase accuracy bonus (0 when the player is under the threshold). */
export function flickAccuracyBonus({ hits, misses, decoyHits, heat }) {
  const total = hits + misses + decoyHits;
  const accuracy = total === 0 ? 0 : hits / total;
  const points =
    accuracy >= FLICK.accuracyBonusAt ? award(FLICK.accuracyBonusRate * accuracy, heat) : 0;
  return { accuracy, points };
}

/* ------------------------------------------------------------------ DRIFT */

/** One tracking tick (every DRIFT.tickMs). */
export function driftTick({ onTarget, surge, heat }) {
  if (!onTarget) {
    return penalty(heat, 0, DRIFT.offHeat, 'off');
  }
  const base = DRIFT.tickBase * (surge ? DRIFT.surgeRate : 1);
  return score(heat, base, DRIFT.onHeat, surge ? 'surge' : 'track');
}

/** End-of-phase sustained-tracking bonus. */
export function driftRatioBonus({ ratio, heat }) {
  const points = ratio >= DRIFT.ratioBonusAt ? award(DRIFT.ratioBonusRate * ratio, heat) : 0;
  return { points };
}

/* ------------------------------------------------------------------- RANK */

export function rankFor(scoreValue) {
  let current = RANKS[0];
  for (const rank of RANKS) {
    if (scoreValue >= rank.min) current = rank;
  }
  return current;
}

/** Next rank up, or null when the player already holds the top rank. */
export function nextRankFor(scoreValue) {
  for (const rank of RANKS) {
    if (scoreValue < rank.min) return rank;
  }
  return null;
}

export function altitudeFor(scoreValue) {
  return Math.max(0, Math.round(scoreValue * ALTITUDE.metresPerPoint));
}

/** "8,420 m" — the booth reads altitude, not points. */
export function formatAltitude(metres) {
  const safe = Number.isFinite(metres) ? Math.round(metres) : 0;
  return `${safe.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')} m`;
}

export function formatScore(scoreValue) {
  const safe = Number.isFinite(scoreValue) ? Math.round(scoreValue) : 0;
  return safe.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
