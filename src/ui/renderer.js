/**
 * UPDRAFT — canvas renderer.
 *
 * WebGL would be overkill for a booth game that has to run on whatever laptop
 * or tablet the venue hands you; Canvas 2D with a single letterboxed playfield
 * stays at 60 fps on integrated graphics and reads the same on every screen.
 *
 * The renderer never mutates game state: it receives `session.view` and `dt`.
 */

import { FLICK, PULSE, DRIFT } from '../core/config.js';

const COLORS = {
  void0: '#05070f',
  void1: '#0a1020',
  grid: 'rgba(90, 130, 200, 0.16)',
  edge: 'rgba(110, 200, 255, 0.30)',
  cyan: '#4dd8ff',
  magenta: '#ff5cc8',
  gold: '#ffcf5c',
  green: '#4df0a8',
  hazard: '#ff4d6d',
  white: '#eaf2ff',
  muted: '#8ea0c0',
  drone: '#5aa9ff',
};

const TAU = Math.PI * 2;

function rgba(hex, alpha) {
  const value = hex.replace('#', '');
  const bigint = parseInt(value.length === 3 ? value.split('').map((c) => c + c).join('') : value, 16);
  const r = (bigint >> 16) & 255;
  const g = (bigint >> 8) & 255;
  const b = bigint & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.particles = [];
    this.floaters = [];
    this.shake = 0;
    this.flash = 0;
    this.time = 0;
    // Rising embers: the "updraft" of the title, drifting upward behind the arena.
    this.dust = Array.from({ length: 70 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.6 + Math.random() * 1.8,
      speed: 0.012 + Math.random() * 0.05,
      alpha: 0.12 + Math.random() * 0.35,
      tint: Math.random() > 0.74 ? 'magenta' : 'cyan',
    }));
    this.dpr = 1;
    this.viewport = { w: 1, h: 1, scale: 1, ox: 0, oy: 0 };
    this.resize();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.viewport.w = w;
    this.viewport.h = h;
  }

  /** Arena units → device pixels. */
  fit(view) {
    const { w, h } = this.viewport;
    const scale = Math.min(w / view.arena.w, h / view.arena.h);
    const ox = (w - view.arena.w * scale) / 2;
    const oy = (h - view.arena.h * scale) / 2;
    this.viewport.scale = scale;
    this.viewport.ox = ox;
    this.viewport.oy = oy;
    return { scale, ox, oy };
  }

  /** Screen point (CSS px inside the canvas) → arena units. */
  toArena(clientX, clientY, arena) {
    const rect = this.canvas.getBoundingClientRect();
    const { scale, ox, oy } = this.viewport.scale
      ? this.viewport
      : { scale: 1, ox: 0, oy: 0 };
    const x = (clientX - rect.left - ox) / (scale || 1);
    const y = (clientY - rect.top - oy) / (scale || 1);
    return {
      x: Math.max(0, Math.min(arena.w, x)),
      y: Math.max(0, Math.min(arena.h, y)),
    };
  }

  burst(x, y, color, count = 12, power = 1) {
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * TAU + Math.random() * 0.4;
      const speed = (60 + Math.random() * 220) * power;
      this.particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1,
        decay: 1.6 + Math.random() * 1.2,
        color,
        size: 1.4 + Math.random() * 2.4,
      });
    }
    if (this.particles.length > 260) this.particles.splice(0, this.particles.length - 260);
  }

  floater(x, y, text, color, scale = 1) {
    this.floaters.push({ x, y, text, color, life: 1, scale });
    if (this.floaters.length > 40) this.floaters.shift();
  }

  kick(amount = 6, flashAmount = 0.18) {
    this.shake = Math.max(this.shake, amount);
    this.flash = Math.max(this.flash, flashAmount);
  }

  /* ------------------------------------------------------------------ frame */

  draw(view, dt, opts = {}) {
    const ctx = this.ctx;
    this.time += dt;
    const { scale, ox, oy } = this.fit(view);
    const cssW = this.viewport.w;
    const cssH = this.viewport.h;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = COLORS.void0;
    ctx.fillRect(0, 0, cssW, cssH);

    const shakeX = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    const shakeY = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;

    ctx.save();
    ctx.translate(ox + shakeX, oy + shakeY);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.rect(0, 0, view.arena.w, view.arena.h);
    ctx.clip();

    this.drawBackdrop(view);

    if (view.state === 'phase' || view.state === 'transition') {
      if (view.phase.id === 'pulse') this.drawPulse(view);
      if (view.phase.id === 'flick') this.drawFlick(view);
      if (view.phase.id === 'drift') this.drawDrift(view);
    }

    this.drawParticles(dt);
    this.drawFloaters(dt);
    if (opts.showCrosshair !== false) this.drawCrosshair(view);

    ctx.restore();

    if (view.state !== 'idle') this.drawFrameEdges(scale, ox, oy, view);

    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255, 90, 120, ${this.flash * 0.5})`;
      ctx.fillRect(0, 0, cssW, cssH);
      this.flash = Math.max(0, this.flash - dt * 1.8);
    }
    this.shake = Math.max(0, this.shake - dt * 42);
  }

  drawBackdrop(view) {
    const ctx = this.ctx;
    const { w, h } = view.arena;
    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, '#0a1226');
    gradient.addColorStop(0.55, COLORS.void1);
    gradient.addColorStop(1, '#070b16');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);

    // Sunrise glow that drifts with the altitude metaphor.
    const bloom = ctx.createRadialGradient(w * 0.5, h * 1.08, 0, w * 0.5, h * 1.08, h * 0.95);
    bloom.addColorStop(0, 'rgba(80, 180, 255, 0.20)');
    bloom.addColorStop(0.45, 'rgba(120, 90, 255, 0.08)');
    bloom.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = bloom;
    ctx.fillRect(0, 0, w, h);

    // Perspective grid: cheap, iconic, and it sells "arena".
    ctx.save();
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    const horizon = h * 0.52;
    const drift = (this.time * 14) % 60;
    ctx.beginPath();
    for (let i = 0; i <= 12; i += 1) {
      const xTop = w * 0.5 + (i - 6) * w * 0.13;
      const xBottom = w * 0.5 + (i - 6) * w * 0.55;
      ctx.moveTo(xTop, horizon);
      ctx.lineTo(xBottom, h);
    }
    for (let i = 0; i < 14; i += 1) {
      const t = (i + drift / 60) / 14;
      const y = horizon + (h - horizon) * t * t;
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
    ctx.restore();

    // Rising dust.
    this.drawDust(w, h);

    // Vignette keeps focus in the middle where the action is.
    const vignette = ctx.createRadialGradient(w / 2, h / 2, h * 0.25, w / 2, h / 2, h * 0.95);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);
  }

  drawDust(w, h) {
    const ctx = this.ctx;
    ctx.save();
    for (const mote of this.dust) {
      const y = (((mote.y - this.time * mote.speed) % 1) + 1) % 1;
      const x = mote.x * w + Math.sin(this.time * 0.6 + mote.y * 12) * 10;
      ctx.beginPath();
      ctx.arc(x, y * h, mote.r, 0, TAU);
      ctx.fillStyle = rgba(mote.tint === 'magenta' ? COLORS.magenta : COLORS.cyan, mote.alpha * 0.6);
      ctx.fill();
    }
    ctx.restore();
  }

  drawPulse(view) {
    const ctx = this.ctx;
    const entity = view.entities[0];
    if (!entity) return;
    const { x, y, r, core, kind, window: inWindow, progress } = entity;
    const isHazard = kind === 'hazard';
    const tint = isHazard ? COLORS.hazard : inWindow ? COLORS.green : COLORS.cyan;

    ctx.save();
    ctx.translate(x, y);

    // Signal halo
    const halo = ctx.createRadialGradient(0, 0, core * 0.2, 0, 0, core * 2.6);
    halo.addColorStop(0, rgba(isHazard ? COLORS.hazard : COLORS.cyan, 0.22));
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, core * 2.6, 0, TAU);
    ctx.fill();

    if (isHazard) {
      // Hatched core: readable even for colour-blind players.
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, -core);
      ctx.lineTo(core, 0);
      ctx.lineTo(0, core);
      ctx.lineTo(-core, 0);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 77, 109, 0.16)';
      ctx.fill();
      ctx.strokeStyle = COLORS.hazard;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.clip();
      ctx.strokeStyle = 'rgba(255, 120, 140, 0.55)';
      ctx.lineWidth = 1.6;
      for (let i = -core; i < core * 2; i += 9) {
        ctx.beginPath();
        ctx.moveTo(-core + i, -core);
        ctx.lineTo(-core + i - core * 2, core);
        ctx.stroke();
      }
      ctx.restore();
      ctx.fillStyle = COLORS.hazard;
      ctx.font = `600 ${Math.round(core * 0.42)}px ui-monospace, "SF Mono", Menlo, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('HOLD', 0, core * 1.55);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, core, 0, TAU);
      ctx.fillStyle = rgba(COLORS.cyan, 0.14);
      ctx.fill();
      ctx.strokeStyle = rgba(COLORS.white, 0.85);
      ctx.lineWidth = 2;
      ctx.stroke();

      // Collapsing ring — the timing cue.
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.strokeStyle = tint;
      ctx.lineWidth = inWindow ? 6 : 3;
      ctx.shadowColor = tint;
      ctx.shadowBlur = inWindow ? 24 : 10;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // Progress arc on the outer boundary so the player reads the clock.
    ctx.beginPath();
    ctx.arc(0, 0, core * 2.5, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - progress));
    ctx.strokeStyle = 'rgba(200, 225, 255, 0.16)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.restore();
  }

  drawFlick(view) {
    const ctx = this.ctx;
    for (const entity of view.entities) {
      const { x, y, r, kind, progress } = entity;
      const life = 1 - progress;
      const scale = 0.82 + life * 0.18;
      const color = kind === 'priority' ? COLORS.gold : kind === 'decoy' ? COLORS.hazard : COLORS.drone;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);

      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.8);
      glow.addColorStop(0, rgba(color, 0.30));
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.8, 0, TAU);
      ctx.fill();

      ctx.beginPath();
      if (kind === 'decoy') {
        // Hexagonal shield: "do not shoot" reads instantly.
        for (let i = 0; i < 6; i += 1) {
          const angle = (i / 6) * TAU - Math.PI / 2;
          const px = Math.cos(angle) * r;
          const py = Math.sin(angle) * r;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(255, 77, 109, 0.18)';
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-r * 0.45, 0);
        ctx.lineTo(r * 0.45, 0);
        ctx.strokeStyle = rgba(COLORS.hazard, 0.85);
        ctx.lineWidth = 3;
        ctx.stroke();
      } else {
        ctx.arc(0, 0, r, 0, TAU);
        ctx.fillStyle = rgba(color, kind === 'priority' ? 0.22 : 0.16);
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = kind === 'priority' ? 4 : 3;
        ctx.shadowColor = color;
        ctx.shadowBlur = 14;
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Headshot core — hitting it is the skill flex.
        ctx.beginPath();
        ctx.arc(0, 0, r * FLICK.headshotFraction, 0, TAU);
        ctx.strokeStyle = rgba(COLORS.white, 0.55);
        ctx.lineWidth = 1.4;
        ctx.stroke();

        if (kind === 'priority') {
          ctx.beginPath();
          for (let i = 0; i < 3; i += 1) {
            const angle = (i / 3) * TAU - Math.PI / 2;
            const px = Math.cos(angle) * r * 0.42;
            const py = Math.sin(angle) * r * 0.42;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fillStyle = rgba(COLORS.gold, 0.9);
          ctx.fill();
        }
      }

      // Remaining-life ring.
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.35, -Math.PI / 2, -Math.PI / 2 + TAU * life);
      ctx.strokeStyle = rgba(color, 0.42);
      ctx.lineWidth = 2.4;
      ctx.stroke();

      ctx.restore();
    }
  }

  drawDrift(view) {
    const ctx = this.ctx;
    const runner = view.entities[0];
    if (!runner) return;
    const { x, y, r, surge } = runner;
    const tint = surge ? COLORS.magenta : COLORS.green;

    ctx.save();
    // Trail: exact past positions of the runner path, so the smear reads as
    // motion instead of decoration.
    const trail = view.trail || [];
    for (let i = trail.length - 1; i >= 0; i -= 1) {
      const point = trail[i];
      const fade = (trail.length - i) / (trail.length + 1);
      ctx.beginPath();
      ctx.arc(point.x, point.y, r * (0.45 + 0.45 * fade), 0, TAU);
      ctx.fillStyle = rgba(tint, 0.10 * fade);
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = rgba(tint, surge ? 0.22 : 0.14);
    ctx.fill();
    ctx.strokeStyle = tint;
    ctx.lineWidth = surge ? 5 : 3;
    ctx.shadowColor = tint;
    ctx.shadowBlur = surge ? 28 : 14;
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.beginPath();
    ctx.arc(x, y, r * 0.34, 0, TAU);
    ctx.fillStyle = rgba(COLORS.white, 0.9);
    ctx.fill();

    if (surge) {
      ctx.beginPath();
      ctx.arc(x, y, r * (1.5 + Math.sin(this.time * 8) * 0.12), 0, TAU);
      ctx.strokeStyle = rgba(COLORS.magenta, 0.5);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
    void DRIFT;
    void PULSE;
  }

  drawCrosshair(view) {
    const ctx = this.ctx;
    const { x, y } = view.pointer;
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = 'rgba(230, 242, 255, 0.9)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-18, 0); ctx.lineTo(-6, 0);
    ctx.moveTo(6, 0); ctx.lineTo(18, 0);
    ctx.moveTo(0, -18); ctx.lineTo(0, -6);
    ctx.moveTo(0, 6); ctx.lineTo(0, 18);
    ctx.stroke();
    ctx.restore();
  }

  drawParticles(dt) {
    const ctx = this.ctx;
    const seconds = dt / 1000;
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life -= p.decay * seconds;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * seconds;
      p.y += p.vy * seconds;
      p.vx *= 0.96;
      p.vy *= 0.96;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * p.life, 0, TAU);
      ctx.fillStyle = rgba(p.color, Math.max(0, p.life) * 0.85);
      ctx.fill();
    }
  }

  drawFloaters(dt) {
    const ctx = this.ctx;
    const seconds = dt / 1000;
    for (let i = this.floaters.length - 1; i >= 0; i -= 1) {
      const f = this.floaters[i];
      f.life -= seconds * 1.35;
      f.y -= seconds * 44;
      if (f.life <= 0) {
        this.floaters.splice(i, 1);
        continue;
      }
      const alpha = Math.max(0, Math.min(1, f.life * 1.6));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = f.color;
      ctx.font = `700 ${Math.round(22 * f.scale)}px ui-monospace, "SF Mono", Menlo, monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  }

  drawFrameEdges(scale, ox, oy, view) {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = COLORS.edge;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(ox, oy, view.arena.w * scale, view.arena.h * scale);
    ctx.restore();
  }
}

export { COLORS };
