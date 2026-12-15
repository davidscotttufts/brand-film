/**
 * Celebratory pixel accents: pixelfx UI one-shots as scenes (pixel-confetti,
 * achievement, coin-collect, quest-complete).
 *
 * Effect time is phase × durationSeconds (default: the effect's own duration, so
 * the whole effect plays over the scene); past the effect's end it is finished and
 * draws nothing. The simulation is replayed from t = 0 in fixed 1/30 s steps
 * (core.mjs), so a seek draws exactly what stepping draws.
 *
 * Placement: one effect pixel is (height / 180) × size device pixels, the same grid
 * as the 320×180 transitions; the effect's native frame is centred on (x, y),
 * fractions of the canvas. Short words (achievement, quest complete) are drawn
 * in pixelfx's bitmap font: keep them generic; the brand's own copy stays in the
 * scene's DOM text, in the brand's faces. Drawn in the brand's colours (core.mjs).
 */
import { Replay, blit, paintState, effectOptions, branded, pixelStyle, seedSchema, clamp01, FPS } from './core.mjs';
import * as confetti from '../vendor/pixelfx/src/fx/ui/confetti.js';
import * as achievement from '../vendor/pixelfx/src/fx/ui/achievement.js';
import * as coinCollect from '../vendor/pixelfx/src/fx/ui/coin-collect.js';
import * as questComplete from '../vendor/pixelfx/src/fx/ui/quest-complete.js';

const WORD = { type: 'string', maxLength: 16, pattern: "^[A-Za-z0-9 +\\-!?.,:/%*'()<>=_#]*$" };
const base = {
  seed: seedSchema,
  x: { type: 'number', minimum: 0, maximum: 1 }, y: { type: 'number', minimum: 0, maximum: 1 },
  size: { type: 'number', minimum: 0.25, maximum: 4 },
  durationSeconds: { type: 'number', minimum: 0.1, maximum: 60 },
};
const word = v => (typeof v === 'string' && new RegExp(WORD.pattern).test(v) ? v.slice(0, 16) : undefined);

function accent(name, mod, { title, summary, extra = {}, options = () => ({}), words = () => '' } = {}) {
  const D = mod.meta.duration, frames = Math.round(D * FPS);
  const timeOf = (p, phase) => clamp01(phase) * (Number(p?.durationSeconds) > 0 ? Number(p.durationSeconds) : D);
  const opts = p => {
    const o = effectOptions(p);
    for (const [k, v] of Object.entries(options(p ?? {}))) if (v !== undefined) o[k] = v;
    return o;
  };
  return {
    id: name, title, summary,
    context: '2d', fit: 'fill', ground: 'stage',
    style: pixelStyle,
    params: { type: 'object', additionalProperties: false, properties: { ...base, ...extra } },
    example: { x: 0.5, y: 0.5, size: 1 },
    init(ctx) {
      let replay = null, key = null;
      const buf = {};
      return {
        draw({ phase, params: p, width, height }) {
          const t = timeOf(p, phase);
          if (t >= D) return;  // finished: pixelfx effects end empty
          const o = opts(p), k = JSON.stringify(o);
          if (k !== key) { replay = new Replay(mod, o); key = k; }
          const rgba = branded(replay.rgba(Math.min(frames, Math.round(t * FPS))), p, buf);
          const px = (height / 180) * (Number(p?.size) > 0 ? Number(p.size) : 1);
          const cx = width * (Number.isFinite(p?.x) ? p.x : 0.5), cy = height * (Number.isFinite(p?.y) ? p.y : 0.5);
          ctx.save(); paintState(ctx);
          blit(ctx, rgba, replay.w, replay.h, Math.round(cx - (replay.w * px) / 2), Math.round(cy - (replay.h * px) / 2), px, px);
          ctx.restore();
        },
        dispose() { replay = null; key = null; buf.mapped = null; },
      };
    },
    text(p, phase) { const t = timeOf(p, phase); return t >= D ? '' : words(opts(p), t, D, mod.meta.options); },
  };
}

const shownWords = (keys, from, tail) => (o, t, D, defaults) => (t >= from && t < D - tail ? keys.map(k => o[k] ?? defaults[k]).join(' ') : '');

export const accents = [
  accent('pixel-confetti', confetti, { title: 'Pixel confetti', summary: 'A burst of pixel confetti in the brand\'s colours, for a milestone.' }),
  accent('achievement', achievement, {
    title: 'Achievement', summary: 'A pixel badge drops in with a short word or two, glints and leaves.',
    extra: { title: WORD, text: WORD },
    options: p => ({ title: word(p.title), text: word(p.text) }),
    words: shownWords(['title', 'text'], 0.2, 0.3),
  }),
  accent('coin-collect', coinCollect, {
    title: 'Coin collect', summary: 'Pixel coins arc into a counter that ticks up, one per coin.',
    extra: { count: { type: 'integer', minimum: 1, maximum: 12 }, from: { type: 'integer', minimum: 0, maximum: 9999 } },
    options: p => ({ count: Number.isInteger(p.count) ? p.count : undefined, from: Number.isInteger(p.from) ? p.from : undefined }),
  }),
  accent('quest-complete', questComplete, {
    title: 'Quest complete', summary: 'A pixel ribbon unfurls with a short word and sparkles.',
    extra: { text: WORD },
    options: p => ({ text: word(p.text) }),
    words: shownWords(['text'], 0.4, 0.3),
  }),
];
export const byId = Object.fromEntries(accents.map(r => [r.id, r]));
export default accents;
