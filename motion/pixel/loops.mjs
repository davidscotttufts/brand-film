/**
 * Ambient pixel loops behind a title card: pixelfx weather loops as scenes
 * (fireflies, aurora, cherry-blossoms, clouds).
 *
 * These pixelfx effects are pure (drawn from t alone), so each draw evaluates
 * effect time directly: t = (phase × durationSeconds) mod the loop length.
 * durationSeconds defaults to one loop, so phase 0 and phase 1 are the same frame.
 * The 320×180 frame is stretched to the canvas with nearest-neighbour runs
 * (core.mjs blit), in the brand's colours; transparent sky lets the card's own
 * ground show through.
 */
import { pureRGBA, blit, paintState, effectOptions, branded, pixelStyle, seedSchema, clamp01 } from './core.mjs';
import * as fireflies from '../vendor/pixelfx/src/fx/weather/fireflies.js';
import * as aurora from '../vendor/pixelfx/src/fx/weather/aurora.js';
import * as cherryBlossoms from '../vendor/pixelfx/src/fx/weather/cherry-blossoms.js';
import * as clouds from '../vendor/pixelfx/src/fx/weather/clouds.js';

function loop(name, mod, title, summary) {
  const D = mod.meta.duration, [w, h] = mod.meta.size;
  return {
    id: name, title, summary,
    context: '2d', fit: 'fill', ground: 'stage',
    style: pixelStyle,
    params: {
      type: 'object', additionalProperties: false,
      properties: { seed: seedSchema, durationSeconds: { type: 'number', minimum: 0.1, maximum: 600 } },
    },
    example: {},
    init(ctx) {
      const buf = {};
      return {
        draw({ phase, params: p, width, height }) {
          const dur = Number(p?.durationSeconds) > 0 ? Number(p.durationSeconds) : D;
          const t = (clamp01(phase) * dur) % D;
          const rgba = branded(pureRGBA(mod, effectOptions(p), t, buf), p, buf);
          ctx.save(); paintState(ctx);
          blit(ctx, rgba, w, h, 0, 0, width / w, height / h);
          ctx.restore();
        },
        dispose() { buf.frame = buf.out = buf.mapped = null; },
      };
    },
    text: () => '',
  };
}

export const loops = [
  loop('fireflies', fireflies, 'Fireflies', 'Fireflies drift and pulse in the dark, a quiet loop behind a title.'),
  loop('aurora', aurora, 'Aurora', 'Curtains of light ripple slowly across the sky, a calm loop behind a title.'),
  loop('cherry-blossoms', cherryBlossoms, 'Cherry blossoms', 'Petals drift down and across, a soft loop behind a title.'),
  loop('clouds', clouds, 'Clouds', 'Pixel clouds drift past, a light loop behind a title.'),
];
export const byId = Object.fromEntries(loops.map(r => [r.id, r]));
export default loops;
