/**
 * keynote-caret — keynote type-on: a glowing accent caret blinks,
 * types the line one character per sixteenth note (staying lit while it types),
 * resumes blinking, then a small end card fades in underneath.
 *
 * Ported from styles/dark-keynote/demo/engine.js (caret, glow, bg, vignette) and
 * the typing / echo end scene in styles/dark-keynote/demo/film.js (typeTimes,
 * typed, blinkOn, sceneEnd) and timeline.js (S16) of Lemo-Opuscar
 * (https://github.com/lemomo-ai/lemo-opuscar), commit
 * 439b98af08b04400f8fd8a8dd19cd773c0c96532.
 * MIT, Copyright (c) 2026 SecondFirst Pty Ltd, trading as LemoLab.
 *
 * What changed: Lemo's time t (seconds) is phase × durationSeconds (compressed
 * if the line takes longer to type); the typed line and end-card lines are
 * params (the demo's title, credits and film names were not copied); every
 * colour and face comes from the brand's tokens; the line
 * is centred and shrinks to fit instead of starting at a fixed x; the caret no
 * longer switches off or slides back at the end (a scene holds its last frame).
 */
import { W, clamp, seg, ss, keynoteStyle, font, resetState, stage, sceneTime, bg, grid, vignette, caret } from './engine.mjs';

const S16 = 0.125, K = { type: 0.75, card: 0.5, cardRun: 0.6 };
const blinkOn = t => (Math.floor(t / 0.5) % 2 === 0 ? 1 : 0);
function timeline(params) {
  const chars = [...params.text], typedEnd = K.type + chars.length * S16 + 0.2;
  const end = typedEnd + (params.lines?.length ? K.card + K.cardRun + 0.4 : 0.4);
  return { chars, typedEnd, end };
}
const typedAt = (chars, t) => chars.slice(0, clamp(Math.floor((t - K.type) / S16) + 1, 0, chars.length)).join('');

export default {
  id: 'keynote-caret',
  title: 'Keynote caret',
  summary: 'A glowing accent caret types one line, then a small end card fades in beneath it.',
  context: '2d',
  fit: 'design',
  ground: 'stage',
  params: {
    type: 'object', additionalProperties: false, required: ['text'],
    properties: {
      text: { type: 'string', pattern: '\\S', maxLength: 48 },
      lines: { type: 'array', maxItems: 3, items: { type: 'string', maxLength: 72 } },
      durationSeconds: { type: 'number', minimum: 1, maximum: 30 },
    },
  },
  example: { text: 'Your line here.', lines: ['Your title', 'Your supporting line'], durationSeconds: 5 },
  style: T => keynoteStyle(T),
  init(ctx) {
    return {
      draw({ phase, params, width, height }) {
        const P = params.keynote, F = params.faces, { chars, typedEnd, end } = timeline(params);
        const t = sceneTime(phase, params.durationSeconds ?? 5, end);
        ctx.save(); resetState(ctx);
        const view = stage(ctx, width, height);
        bg(ctx, P, view, { lift: 0.9, cool: 0.7 });
        grid(ctx, { ox: W / 2, oy: 540, alpha: 0.35, color: P.light, rect: [view.x, view.y, view.w, view.h] });
        // Size: the demo's 4.81× close-up of a 30 px line with a 38 px caret, shrunk to fit 1500 px
        let px = 30 * 4.81;
        ctx.font = font(F, px, 500); ctx.letterSpacing = '0px'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        const full = ctx.measureText(params.text).width, k = Math.min(1, 1500 / Math.max(full, 1));
        px *= k; const ch = 38 * 4.81 * k, cy = 535, base = cy + 11 * 4.81 * k, x0 = W / 2 - full * k / 2;
        ctx.font = font(F, px, 500); ctx.fillStyle = P.text;
        const s = typedAt(chars, t);
        if (s) ctx.fillText(s, x0, base);
        const st = t < K.type ? blinkOn(t) : t < typedEnd ? 1 : blinkOn(t - typedEnd);
        caret(ctx, P, x0 + ctx.measureText(s).width + 3 * 4.81 * k, cy, ch, { on: st, glow: 1 });
        // End card
        const ea = ss(seg(t, typedEnd + K.card, typedEnd + K.card + K.cardRun));
        if (ea > 0 && params.lines?.length) {
          ctx.globalAlpha = ea; let y = base + 120;
          params.lines.forEach((line, i) => {
            ctx.font = i === 0 ? font(F, 34, 600) : font(F, 24, 500, 'mono'); ctx.fillStyle = i === 0 ? P.text : P.dim;
            ctx.fillText(line, x0, y); y += i === 0 ? 56 : 38;
          });
          ctx.globalAlpha = 1;
        }
        vignette(ctx, view, 0.5);
        ctx.restore();
      },
      dispose() {},
    };
  },
  text(params, phase) {
    const { chars, typedEnd, end } = timeline(params), t = sceneTime(phase, params.durationSeconds ?? 5, end);
    const out = [typedAt(chars, t)];
    if (params.lines?.length && t >= typedEnd + K.card) out.push(...params.lines);
    return out.filter(Boolean).join('\n').slice(0, 1000);
  },
};
