/**
 * UPDRAFT — audio.
 *
 * Every sound is synthesised with Web Audio at runtime. That keeps the booth
 * build dependency-free (no sample licensing, no asset loading, works offline
 * from a USB stick) and lets us pitch effects with the HEAT multiplier.
 */

const STORAGE_KEY = 'updraft.audio.v1';

export class AudioKit {
  constructor({ muted = null } = {}) {
    this.ctx = null;
    this.master = null;
    this.muted = muted === null ? this.readMuted() : Boolean(muted);
    this.volume = 0.55;
  }

  readMuted() {
    try {
      return globalThis.localStorage?.getItem(STORAGE_KEY) === 'muted';
    } catch {
      return false;
    }
  }

  persist() {
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, this.muted ? 'muted' : 'on');
    } catch {
      /* storage is optional */
    }
  }

  setMuted(value) {
    this.muted = Boolean(value);
    this.persist();
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume;
    return this.muted;
  }

  toggleMuted() {
    return this.setMuted(!this.muted);
  }

  /** Created lazily on the first gesture, per browser autoplay policy. */
  ensure() {
    if (typeof window === 'undefined') return null;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(this.ctx.destination);
    return this.ctx;
  }

  tone({ freq = 440, duration = 0.14, type = 'sine', gain = 0.3, sweep = 0, delay = 0 }) {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (sweep !== 0) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + sweep), now + duration);
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), now + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(amp);
    amp.connect(this.master);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  noise({ duration = 0.18, gain = 0.22, band = 900, delay = 0 }) {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    const now = ctx.currentTime + delay;
    const frames = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / frames) ** 2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = band;
    filter.Q.value = 0.9;
    const amp = ctx.createGain();
    amp.gain.value = gain;
    src.connect(filter);
    filter.connect(amp);
    amp.connect(this.master);
    src.start(now);
  }

  /* ------------------------------------------------------------- one-shots */

  perfect(heat = 0) {
    const lift = 1 + Math.min(heat, 40) * 0.012;
    this.tone({ freq: 880 * lift, duration: 0.09, type: 'triangle', gain: 0.26 });
    this.tone({ freq: 1320 * lift, duration: 0.12, type: 'sine', gain: 0.18, delay: 0.05 });
  }

  good() {
    this.tone({ freq: 660, duration: 0.08, type: 'triangle', gain: 0.2 });
  }

  hit() {
    this.tone({ freq: 520, duration: 0.07, type: 'square', gain: 0.14, sweep: 120 });
    this.noise({ duration: 0.08, gain: 0.1, band: 1600 });
  }

  headshot() {
    this.tone({ freq: 940, duration: 0.1, type: 'square', gain: 0.18, sweep: 260 });
    this.noise({ duration: 0.1, gain: 0.12, band: 2600 });
  }

  miss() {
    this.tone({ freq: 200, duration: 0.13, type: 'sawtooth', gain: 0.12, sweep: -90 });
  }

  hazard() {
    this.tone({ freq: 150, duration: 0.28, type: 'sawtooth', gain: 0.2, sweep: -60 });
    this.noise({ duration: 0.24, gain: 0.16, band: 420 });
  }

  surge() {
    this.tone({ freq: 1120, duration: 0.06, type: 'sine', gain: 0.1 });
  }

  phaseIn() {
    this.tone({ freq: 380, duration: 0.2, type: 'triangle', gain: 0.14, sweep: 320 });
    this.tone({ freq: 760, duration: 0.22, type: 'sine', gain: 0.1, delay: 0.06 });
  }

  countdown(final = false) {
    this.tone({ freq: final ? 1050 : 620, duration: final ? 0.22 : 0.1, type: 'sine', gain: 0.16 });
  }

  result(rank = 'ground') {
    const base = { ground: 392, climber: 440, ridgeline: 494, jetstream: 523, stratos: 587, ninth: 659 }[rank] || 392;
    [0, 0.12, 0.24, 0.4].forEach((offset, index) => {
      this.tone({
        freq: base * [1, 1.25, 1.5, 2][index],
        duration: 0.22,
        type: 'triangle',
        gain: 0.16,
        delay: offset,
      });
    });
  }

  ui() {
    this.tone({ freq: 720, duration: 0.05, type: 'sine', gain: 0.12 });
  }
}
