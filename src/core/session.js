/**
 * UPDRAFT — the simulation.
 *
 * The whole game runs here: three phases, one fixed-step clock, seeded
 * randomness and no browser APIs. The renderer only reads `session.view`,
 * the input layer only calls `session.update(dt, input)`, and the tests drive
 * exactly the same object. That split is deliberate — a booth game has to be
 * provably deterministic and resettable between players.
 */

import { ARENA, TIMING, PHASES, PULSE, FLICK, DRIFT } from './config.js';
import { mulberry32, between, lerp } from './rng.js';
import {
  pulseTap,
  pulseExpire,
  flickHit,
  flickExpire,
  flickAccuracyBonus,
  driftTick,
  driftRatioBonus,
  rankFor,
  altitudeFor,
  multiplierFor,
} from './scoring.js';

const TWO_PI = Math.PI * 2;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export class Session {
  /**
   * @param {{seed?:number, arena?:{w:number,h:number}, countdown?:boolean}} options
   */
  constructor({ seed = 1, arena = ARENA.landscape, countdown = true } = {}) {
    this.arena = arena;
    this.countdownEnabled = countdown;
    this.reset(seed);
  }

  /** Start a fresh run. Kiosk mode calls this between players. */
  reset(seed = this.seed || 1) {
    this.seed = seed >>> 0;
    this.random = mulberry32(this.seed);
    this.state = this.countdownEnabled ? 'countdown' : 'phase';
    this.phaseIndex = this.countdownEnabled ? -1 : 0;
    this.timer = this.countdownEnabled ? TIMING.countdownMs : PHASES[0].durationMs;
    this.phaseElapsed = 0;
    this.elapsed = 0;
    this.score = 0;
    this.heat = 0;
    this.heatMax = 0;
    this.pendingTaps = [];
    this.entities = [];
    this.events = [];
    this.result = null;
    this.stats = PHASES.map((phase) => ({
      id: phase.id,
      label: phase.label,
      score: 0,
      hits: 0,
      misses: 0,
      specials: 0,
    }));
    this.track = { ticks: 0, onTicks: 0 };
    this.pulse = { nextSpawnAt: 0, signal: null };
    this.flick = { nextSpawnAt: 0, spawned: 0 };
    this.drift = { tickAcc: 0, runner: this.runnerPosition(0) };
    if (!this.countdownEnabled) this.beginPhase(0);
  }

  /* ------------------------------------------------------------- geometry */

  get minSide() {
    return Math.min(this.arena.w, this.arena.h);
  }

  runnerPosition(phaseTime) {
    const p = DRIFT.path;
    const ramp = lerp(DRIFT.speed.start, DRIFT.speed.end, phaseTime / PHASES[2].durationMs);
    const t = (phaseTime / 1000) * ramp;
    const cx = this.arena.w / 2;
    const cy = this.arena.h / 2;
    return {
      x: cx + Math.sin((t * TWO_PI) / (p.periodA / 1000)) * p.ax * this.arena.w +
        Math.sin((t * TWO_PI) / (p.periodB / 1000) + 1.7) * p.bx * this.arena.w,
      y: cy + Math.cos((t * TWO_PI) / ((p.periodA * 1.23) / 1000)) * p.ay * this.arena.h +
        Math.cos((t * TWO_PI) / (p.periodB / 1000) + 0.4) * p.by * this.arena.h,
    };
  }

  /* ---------------------------------------------------------------- clock */

  /**
   * Advance the simulation.
   * @param {number} dtMs elapsed real time
   * @param {{pointer?:{x:number,y:number}, down?:boolean, taps?:Array<{x:number,y:number}>}} input
   */
  update(dtMs, input = {}) {
    if (this.state === 'done') return this.result;
    const dt = clamp(Number.isFinite(dtMs) ? dtMs : 0, 0, TIMING.maxCatchUpMs);
    this.input = {
      pointer: input.pointer || this.input?.pointer || { x: this.arena.w / 2, y: this.arena.h / 2 },
      down: Boolean(input.down),
    };
    if (Array.isArray(input.taps)) {
      for (const tap of input.taps) this.pendingTaps.push({ x: tap.x, y: tap.y });
    }

    if (this.state === 'countdown') {
      this.timer -= dt;
      this.elapsed += dt;
      this.pendingTaps.length = 0; // taps during the countdown are pre-flight
      if (this.timer <= 0) this.beginPhase(0);
      return null;
    }

    if (this.state === 'transition') {
      this.timer -= dt;
      this.elapsed += dt;
      this.pendingTaps.length = 0;
      if (this.timer <= 0) this.beginPhase(this.phaseIndex + 1);
      return null;
    }

    // Playing.
    this.elapsed += dt;
    const phase = PHASES[this.phaseIndex];
    const phaseTime = this.phaseElapsed;

    if (phase.id === 'pulse') this.stepPulse(phaseTime, dt);
    else if (phase.id === 'flick') this.stepFlick(phaseTime, dt);
    else this.stepDrift(phaseTime, dt);

    this.pendingTaps.length = 0;
    this.phaseElapsed += dt;
    this.timer -= dt;

    if (this.timer <= 0) this.endPhase();
    return null;
  }

  beginPhase(index) {
    this.phaseIndex = index;
    const phase = PHASES[index];
    if (!phase) {
      this.finish();
      return;
    }
    this.state = 'phase';
    this.timer = phase.durationMs;
    this.phaseElapsed = 0;
    this.entities = [];
    this.pendingTaps.length = 0;
    this.pulse = { nextSpawnAt: 120, signal: null };
    this.flick = { nextSpawnAt: 160, spawned: 0 };
    this.drift = { tickAcc: 0, runner: this.runnerPosition(0) };
    this.track = { ticks: 0, onTicks: 0 };
    this.phaseStartScore = this.score;
    this.events.push({ type: 'phase-start', phase: phase.id, label: phase.label });
  }

  endPhase() {
    const phase = PHASES[this.phaseIndex];
    const stat = this.stats[this.phaseIndex];
    let bonus = 0;
    if (phase.id === 'flick') {
      const accuracy = this.flickAccuracy();
      const result = flickAccuracyBonus({
        hits: stat.hits,
        misses: stat.misses,
        decoyHits: stat.decoyHits || 0,
        heat: this.heat,
      });
      bonus += result.points;
      stat.accuracy = accuracy;
    } else if (phase.id === 'drift') {
      const ratio = this.trackRatio();
      bonus += driftRatioBonus({ ratio, heat: this.heat }).points;
      stat.accuracy = ratio;
    } else {
      stat.accuracy = stat.hits + stat.misses === 0 ? 0 : stat.hits / (stat.hits + stat.misses);
    }
    if (bonus > 0) {
      this.score += bonus;
      stat.bonus = bonus;
    }
    stat.score = this.score - this.phaseStartScore;
    this.events.push({ type: 'phase-end', phase: phase.id, bonus });

    if (this.phaseIndex >= PHASES.length - 1) {
      this.finish();
    } else {
      this.state = 'transition';
      this.timer = TIMING.transitionMs;
      this.entities = [];
    }
  }

  finish() {
    this.state = 'done';
    this.entities = [];
    this.result = {
      score: Math.max(0, Math.round(this.score)),
      heatMax: this.heatMax,
      rank: rankFor(this.score),
      altitude: altitudeFor(this.score),
      durationMs: Math.round(this.elapsed),
      seed: this.seed,
      phases: this.stats.map((stat) => ({
        id: stat.id,
        label: stat.label,
        score: Math.max(0, Math.round(stat.score || 0)),
        hits: stat.hits,
        misses: stat.misses,
        accuracy: stat.accuracy || 0,
        bonus: stat.bonus || 0,
      })),
    };
    this.events.push({ type: 'result', result: this.result });
  }

  /* --------------------------------------------------------------- helpers */

  addPoints(points, heatDelta) {
    this.score += points;
    this.heat = clamp(this.heat + heatDelta, 0, 40);
    if (this.heat > this.heatMax) this.heatMax = this.heat;
  }

  flickAccuracy() {
    const stat = this.stats[1];
    const total = stat.hits + stat.misses + (stat.decoyHits || 0);
    return total === 0 ? 0 : stat.hits / total;
  }

  trackRatio() {
    return this.track.ticks === 0 ? 0 : this.track.onTicks / this.track.ticks;
  }

  pointOf(tap) {
    return tap || this.input.pointer;
  }

  /* ----------------------------------------------------------------- pulse */

  stepPulse(phaseTime, dt) {
    const crawl = phaseTime / PHASES[0].durationMs;
    const pulse = this.pulse;

    if (pulse.signal) {
      const age = phaseTime - pulse.signal.bornAt;
      const signal = pulse.signal;
      this.processPulseTaps(signal, age);
      if (this.pulse.signal && age >= signal.lifeMs) {
        const outcome = pulseExpire({ kind: signal.kind, heat: this.heat });
        this.addPoints(outcome.points, outcome.heatDelta);
        const stat = this.stats[0];
        if (signal.kind === 'hazard') stat.specials += 1;
        else {
          stat.misses += 1;
          this.pushEvent('miss', signal, outcome);
        }
        pulse.signal = null;
        pulse.nextSpawnAt = phaseTime + this.gapFor(crawl);
      }
      return;
    }

    if (phaseTime >= pulse.nextSpawnAt) {
      pulse.signal = this.spawnPulseSignal(phaseTime, crawl);
      this.events.push({ type: 'signal', kind: pulse.signal.kind, x: pulse.signal.x, y: pulse.signal.y });
    }
  }

  gapFor(crawl) {
    return lerp(PULSE.gapMs.start, PULSE.gapMs.end, crawl);
  }

  spawnPulseSignal(phaseTime, crawl) {
    const core = this.minSide * PULSE.coreRate;
    const kind = this.random() < lerp(PULSE.hazardChance.start, PULSE.hazardChance.end, crawl)
      ? 'hazard'
      : 'strike';
    // Keep the whole collapsing ring inside the playfield, not just the core.
    const margin = core * PULSE.ringOuter + 4;
    return {
      kind,
      core,
      x: between(this.random, margin + core, this.arena.w - margin - core),
      y: between(this.random, margin + core, this.arena.h - margin - core),
      bornAt: phaseTime,
      lifeMs: lerp(PULSE.lifeMs.start, PULSE.lifeMs.end, crawl),
    };
  }

  processPulseTaps(signal, age) {
    while (this.pendingTaps.length > 0 && this.pulse.signal) {
      this.pendingTaps.shift();
      const lockAt = signal.lifeMs * ((PULSE.ringOuter - 1) / (PULSE.ringOuter - PULSE.ringInner));
      const deltaRatio = Math.abs(age - lockAt) / signal.lifeMs;
      const outcome = pulseTap({ kind: signal.kind, deltaRatio, heat: this.heat });
      this.addPoints(outcome.points, outcome.heatDelta);
      const stat = this.stats[0];
      if (outcome.outcome === 'hazard') {
        stat.misses += 1;
      } else if (outcome.outcome === 'perfect' || outcome.outcome === 'good') {
        stat.hits += 1;
        stat.specials += outcome.outcome === 'perfect' ? 1 : 0;
      } else {
        stat.misses += 1;
      }
      this.pushEvent(outcome.outcome, signal, outcome);
      this.pulse.signal = null;
      this.pulse.nextSpawnAt = this.phaseElapsed + this.gapFor(this.phaseElapsed / PHASES[0].durationMs);
    }
  }

  /* ----------------------------------------------------------------- flick */

  stepFlick(phaseTime, dt) {
    const crawl = phaseTime / PHASES[1].durationMs;
    const flick = this.flick;

    this.processFlickTaps(phaseTime);

    const maxConcurrent = Math.round(lerp(FLICK.maxConcurrent.start, FLICK.maxConcurrent.end, crawl));
    if (phaseTime >= flick.nextSpawnAt && this.entities.length < maxConcurrent) {
      this.entities.push(this.spawnFlickTarget(phaseTime, crawl));
      flick.spawned += 1;
      flick.nextSpawnAt = phaseTime + lerp(FLICK.spawnMs.start, FLICK.spawnMs.end, crawl);
    }

    for (let i = this.entities.length - 1; i >= 0; i -= 1) {
      const target = this.flickTargetAt(i);
      if (target && phaseTime - target.bornAt >= target.lifeMs) {
        const outcome = flickExpire({ kind: target.kind, heat: this.heat });
        this.addPoints(outcome.points, outcome.heatDelta);
        if (target.kind !== 'decoy') this.stats[1].misses += 1;
        this.entities.splice(i, 1);
        this.events.push({ type: 'expire', kind: target.kind, x: target.x, y: target.y });
      }
    }
  }

  flickTargetAt(index) {
    return this.entities[index] || null;
  }

  spawnFlickTarget(phaseTime, crawl) {
    const base = this.minSide * FLICK.targetRate;
    const roll = this.random();
    const decoyChance = lerp(FLICK.decoyChance.start, FLICK.decoyChance.end, crawl);
    const priorityChance = lerp(FLICK.priorityChance.start, FLICK.priorityChance.end, crawl);
    let kind = 'normal';
    if (roll < decoyChance) kind = 'decoy';
    else if (roll < decoyChance + priorityChance) kind = 'priority';

    const radius = kind === 'priority' ? base * FLICK.priorityScale
      : kind === 'decoy' ? base * FLICK.decoyScale
      : base;
    const life = lerp(FLICK.lifeMs.start, FLICK.lifeMs.end, crawl) *
      (kind === 'priority' ? FLICK.priorityLifeScale : 1);

    let best = null;
    const margin = radius * 1.6;
    for (let attempt = 0; attempt < FLICK.spawnTries; attempt += 1) {
      const candidate = {
        x: between(this.random, margin, this.arena.w - margin),
        y: between(this.random, margin, this.arena.h - margin),
      };
      const clear = this.entities.every((other) => {
        const dx = other.x - candidate.x;
        const dy = other.y - candidate.y;
        const need = (other.r + radius) * FLICK.minGapFactor * 0.5;
        return dx * dx + dy * dy > need * need;
      });
      best = candidate;
      if (clear) break;
    }

    return {
      kind,
      x: best.x,
      y: best.y,
      r: radius,
      bornAt: phaseTime,
      lifeMs: life,
    };
  }

  processFlickTaps(phaseTime) {
    while (this.pendingTaps.length > 0) {
      const tap = this.pendingTaps.shift();
      let hitIndex = -1;
      let hitDistance = Infinity;
      for (let i = this.entities.length - 1; i >= 0; i -= 1) {
        const target = this.entities[i];
        const dx = target.x - tap.x;
        const dy = target.y - tap.y;
        const distance = Math.hypot(dx, dy);
        if (distance <= target.r && distance < hitDistance) {
          hitIndex = i;
          hitDistance = distance;
        }
      }

      if (hitIndex === -1) {
        // Air shot: small, flat cost. Keeps spray-and-pray from beating aim.
        this.addPoints(-10, -2);
        this.stats[1].misses += 1;
        this.events.push({ type: 'whiff', x: tap.x, y: tap.y });
        continue;
      }

      const target = this.entities[hitIndex];
      const headshot = hitDistance <= target.r * FLICK.headshotFraction;
      const outcome = flickHit({ kind: target.kind, headshot, heat: this.heat });
      this.addPoints(outcome.points, outcome.heatDelta);
      const stat = this.stats[1];
      if (outcome.outcome === 'decoy') {
        stat.decoyHits = (stat.decoyHits || 0) + 1;
        stat.misses += 1;
      } else {
        stat.hits += 1;
        if (headshot) stat.specials += 1;
      }
      this.entities.splice(hitIndex, 1);
      this.pushEvent(outcome.outcome, target, outcome);
      void phaseTime;
    }
  }

  /* ----------------------------------------------------------------- drift */

  stepDrift(phaseTime, dt) {
    const crawl = phaseTime / PHASES[2].durationMs;
    this.drift.runner = this.runnerPosition(phaseTime);
    this.drift.tickAcc += dt;
    const pointer = this.input.pointer;
    const runner = this.drift.runner;
    const radius = this.minSide * DRIFT.runnerRate;
    const surge = phaseTime % DRIFT.surgeEveryMs < DRIFT.surgeMs;
    this.drift.surge = surge;
    this.drift.radius = radius;

    while (this.drift.tickAcc >= DRIFT.tickMs) {
      this.drift.tickAcc -= DRIFT.tickMs;
      const distance = Math.hypot(pointer.x - runner.x, pointer.y - runner.y);
      const onTarget = distance <= radius;
      const outcome = driftTick({ onTarget, surge, heat: this.heat });
      this.addPoints(outcome.points, outcome.heatDelta);
      this.track.ticks += 1;
      if (onTarget) this.track.onTicks += 1;
      this.events.push({
        type: onTarget ? (surge ? 'surge' : 'track') : 'off',
        x: runner.x,
        y: runner.y,
        points: outcome.points,
      });
      void crawl;
    }
  }

  pushEvent(outcomeType, entity, outcome) {
    this.events.push({
      type: outcomeType,
      x: entity.x,
      y: entity.y,
      points: outcome.points,
      heatDelayed: outcome.heatDelta,
    });
  }

  /* ------------------------------------------------------------------ view */

  /** Everything the renderer needs, in arena coordinates. */
  get view() {
    const phase = PHASES[this.phaseIndex] || PHASES[0];
    const remaining = this.state === 'phase' ? Math.max(0, this.timer) : 0;
    const view = {
      state: this.state,
      phase,
      phaseIndex: this.phaseIndex,
      score: Math.max(0, Math.round(this.score)),
      heat: this.heat,
      multiplier: multiplierFor(this.heat),
      remainingMs: remaining,
      countdownMs: this.state === 'countdown' ? Math.max(0, this.timer) : 0,
      transitionMs: this.state === 'transition' ? Math.max(0, this.timer) : 0,
      entities: [],
      pointer: this.input?.pointer || { x: this.arena.w / 2, y: this.arena.h / 2 },
      arena: this.arena,
      result: this.result,
    };

    if (this.state === 'phase' && phase.id === 'pulse' && this.pulse.signal) {
      const signal = this.pulse.signal;
      const p = clamp((this.phaseElapsed - signal.bornAt) / signal.lifeMs, 0, 1);
      const ring = signal.core * lerp(PULSE.ringOuter, PULSE.ringInner, p);
      const lockAt = (PULSE.ringOuter - 1) / (PULSE.ringOuter - PULSE.ringInner);
      const inWindow = Math.abs(p - lockAt) <= PULSE.goodWindow;
      view.entities.push({
        kind: signal.kind,
        x: signal.x,
        y: signal.y,
        r: ring,
        core: signal.core,
        progress: p,
        window: inWindow,
      });
    }

    if (this.state === 'phase' && phase.id === 'flick') {
      for (const target of this.entities) {
        const p = clamp((this.phaseElapsed - target.bornAt) / target.lifeMs, 0, 1);
        view.entities.push({
          kind: target.kind,
          x: target.x,
          y: target.y,
          r: target.r,
          progress: p,
          headshot: target.r * FLICK.headshotFraction,
        });
      }
    }

    if (this.state === 'phase' && phase.id === 'drift') {
      const runner = this.drift.runner;
      view.entities.push({
        kind: 'runner',
        x: runner.x,
        y: runner.y,
        r: this.drift.radius || this.minSide * DRIFT.runnerRate,
        surge: Boolean(this.drift.surge),
      });
      view.trackRatio = this.trackRatio();
      view.trail = [1, 2, 3, 4, 5].map((step) =>
        this.runnerPosition(Math.max(0, this.phaseElapsed - step * 42)),
      );
    }

    return view;
  }

  drainEvents() {
    const events = this.events;
    this.events = [];
    return events;
  }
}

export { PHASES };
