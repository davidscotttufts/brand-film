/**
 * The builder behind the pixel transitions (transitions.mjs), with no effect
 * imported.
 *
 * The pixelfx effect plays over the whole transition: effect time is
 * progress × the effect's own duration, stretched to the transition's length.
 * Each effect covers the screen, holds, then uncovers. The scenes swap by an
 * opacity step at `cut`, the middle of the fully covered window (the frames at
 * 30 fps where every one of the 320×180 overlay pixels is opaque;
 * tests/motion-pixel.test.mjs re-measures it), so the overlay hides the swap.
 * `seconds` is the effect's own duration: the length GFX.transition uses when a
 * film does not set one.
 */
import { Replay, blit, paintState, effectOptions, branded, pixelStyle, seedSchema, clamp01, FPS } from './core.mjs';

// name → [pixelfx file under vendor/pixelfx/src/fx/transitions/, first fully covered frame, last] at 30 fps, pinned commit.
export const COVERED = Object.freeze({
  iris: ['iris.js', 30, 36], 'star-iris': ['star-iris.js', 26, 39], blinds: ['blinds.js', 18, 35], diamond: ['diamond-wipe.js', 22, 37],
  dissolve: ['pixel-dissolve.js', 26, 35], 'crt-off': ['crt-off.js', 17, 31], glitch: ['glitch-wipe.js', 24, 33], slash: ['slash-wipe.js', 14, 32],
  shatter: ['shatter-wipe.js', 31, 48], 'burn-away': ['burn-away.js', 36, 53],
});

const params = { type: 'object', additionalProperties: false, properties: { seed: seedSchema } };
const example = { seed: 1 };
const SHOW = Object.freeze({ opacity: 1, x: 0, y: 0, scale: 1 }), HIDE = Object.freeze({ opacity: 0, x: 0, y: 0, scale: 1 });

export function make(name, mod, first, last, { title, summary }) {
  const frames = Math.round(mod.meta.duration * FPS), cutFrame = Math.floor((first + last) / 2), cut = cutFrame / frames;
  const overlay = {
    id: `${name}-overlay`,
    title: `${title} (overlay)`, summary,
    context: '2d', fit: 'fill', ground: 'stage', params, example,
    style: pixelStyle,
    init(ctx) {
      let replay = null, key = null;
      const buf = {};
      return {
        draw({ phase, params: p, width, height }) {
          const progress = clamp01(phase);
          if (progress <= 0 || progress >= 1) return; // continuity: nothing at the ends
          const o = effectOptions(p), k = JSON.stringify(o);
          if (k !== key) { replay = new Replay(mod, o); key = k; }
          const rgba = branded(replay.rgba(Math.round(progress * frames)), p, buf);
          ctx.save(); paintState(ctx);
          blit(ctx, rgba, replay.w, replay.h, 0, 0, width / replay.w, height / replay.h);
          ctx.restore();
        },
        dispose() { replay = null; key = null; buf.mapped = null; },
      };
    },
    text: () => '',
  };
  return {
    id: name, title, summary, params, example,
    style: pixelStyle,
    cut, seconds: mod.meta.duration, coveredFrames: [first, last], frames,
    composite(progress) {
      const incoming = progress >= cut;
      return { outgoing: incoming ? HIDE : SHOW, incoming: incoming ? SHOW : HIDE, order: 'incoming-over' };
    },
    overlay,
  };
}
