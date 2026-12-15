/**
 * confetti: a milestone confetti burst in the brand's colours.
 *
 * Seeded particles from `confetti` in core/physics.mjs: closed-form
 * linear-drag flight with the terminal velocity of paper, a seeded flutter that
 * wobbles each flake and narrows it as it turns edge-on, a fade at the end of
 * each life and culling afterwards. Any frame is computed directly from time,
 * so a seek shows exactly the frame playback shows.
 */
import { confetti } from '../../core/physics.mjs';
import { easeOutBack } from '../../core/easing.mjs';
import { mix } from '../../color.mjs';
import { clamp, finite, resetState, seconds } from './common.mjs';

const DEFAULTS = { seed: 5, count: 160, origin: { x: 0.5, y: 0.78 }, spread: 80, duration: 3.5, burstAt: 0.05, font: 'sans-serif' };

/** The flake colours from the brand palette: accent fill, second colour, ink and two tints between them. */
export function confettiPalette(T) {
  const all = [T.fill, T.second, mix(T.fill, T.ground, 0.45), T.ink, mix(T.second, T.fill, 0.5)];
  return all.filter((c, i) => typeof c === 'string' && all.indexOf(c) === i);
}

/** The burst for a frame size; memoised per params and size (a pure cache). */
function makeBurst(p, width, height) {
  return confetti({
    seed: finite(p.seed, 5), count: clamp(Math.floor(finite(p.count, 160)), 0, 400),
    origin: { x: clamp(finite(p.origin?.x, 0.5)) * width, y: clamp(finite(p.origin?.y, 0.78)) * height },
    direction: -90, spread: clamp(finite(p.spread, 80), 0, 180), speed: [height * 0.9, height * 1.75],
    gravity: height * 1.3, terminal: height * 0.2, life: Math.max(0.5, finite(p.duration, 3.5) * 0.85),
    size: [height * 0.011, height * 0.02], palette: (Array.isArray(p.palette) && p.palette.length ? p.palette : ['#000000']).slice(0, 8), sway: height * 0.02,
  });
}

export default {
  id: 'confetti',
  title: 'Confetti',
  summary: 'A seeded burst of paper confetti in the brand colours celebrates a milestone line, then flutters down and fades.',
  context: '2d',
  fit: 'fill',
  ground: 'stage',
  params: {
    type: 'object', additionalProperties: false,
    properties: {
      seed: { type: 'integer' }, count: { type: 'integer', minimum: 0, maximum: 400 },
      origin: { type: 'object', additionalProperties: false, properties: { x: { type: 'number', minimum: 0, maximum: 1 }, y: { type: 'number', minimum: 0, maximum: 1 } } },
      spread: { type: 'number', minimum: 0, maximum: 180 }, duration: { type: 'number', minimum: 1, maximum: 20 }, burstAt: { type: 'number', minimum: 0, maximum: 0.9 },
      label: { type: 'string', maxLength: 60 },
    },
  },
  example: { seed: 5, count: 160, label: '10,000 customers' },
  style: (T) => ({ palette: confettiPalette(T), ink: T.ink, font: T.font.headline }),
  events: (params) => [{ name: 'burst', phase: clamp(finite({ ...DEFAULTS, ...params }.burstAt, 0.05), 0, 0.9) }],
  init(ctx) {
    let cacheKey = '', cached = null;
    return {
      draw({ phase, params, width, height }) {
        const p = { ...DEFAULTS, ...params }, D = Math.max(1, finite(p.duration, 3.5));
        const key = JSON.stringify([p.seed, p.count, p.origin, p.spread, p.duration, p.palette, width, height]);
        if (key !== cacheKey) { cached = makeBurst(p, width, height); cacheKey = key; }
        const t = seconds(phase, D) - clamp(finite(p.burstAt, 0.05), 0, 0.9) * D;
        ctx.save();
        resetState(ctx);
        if (p.label) {
          const k = clamp(t / 0.45);
          let base = Math.min(width, height) * 0.11;
          ctx.font = `800 ${Math.round(base)}px ${p.font}`;
          const wide = ctx.measureText(p.label).width * 1.05;  // room for the overshoot of the pop
          if (wide > width * 0.88) base = (base * width * 0.88) / wide;
          const size = Math.max(6, Math.round(base * (0.85 + 0.15 * easeOutBack(k))));
          ctx.globalAlpha = clamp(k * 2); ctx.fillStyle = p.ink; ctx.font = `800 ${size}px ${p.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(p.label, width / 2, height * 0.42);
        }
        for (const f of cached.at(t)) {
          if (f.y > height + f.width || f.x < -f.width || f.x > width + f.width) continue;
          const c = Math.cos(f.angle), s = Math.sin(f.angle);
          ctx.setTransform(c * f.widthScale, s * f.widthScale, -s, c, f.x, f.y);
          ctx.globalAlpha = f.alpha; ctx.fillStyle = f.color;
          ctx.fillRect(-f.width / 2, -f.height / 2, f.width, f.height);
        }
        ctx.restore();
      },
      dispose() { cached = null; cacheKey = ''; },
    };
  },
  text(params, phase) {
    const p = { ...DEFAULTS, ...params }, D = Math.max(1, finite(p.duration, 3.5));
    return p.label && seconds(phase, D) > clamp(finite(p.burstAt, 0.05), 0, 0.9) * D ? String(p.label) : '';
  },
};
