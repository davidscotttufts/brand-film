/**
 * keynote-digits — keynote big number: the figure scrambles and
 * locks digit by digit from right to left (each drops into place), the unit
 * rises in beside it, then a caption with one accent-highlighted phrase and an
 * optional accent ruler (a 0–max scale whose glowing segment grows to the value).
 *
 * Ported from styles/dark-keynote/demo/engine.js (scramble, bg, grid, glow,
 * vignette) and sceneNumber in styles/dark-keynote/demo/film.js of Lemo-Opuscar
 * (https://github.com/lemomo-ai/lemo-opuscar), commit
 * 439b98af08b04400f8fd8a8dd19cd773c0c96532.
 * MIT, Copyright (c) 2026 SecondFirst Pty Ltd, trading as LemoLab.
 *
 * What changed: Lemo's time t (seconds) is phase × durationSeconds (default 3.5,
 * the demo's number scene; compressed if shorter than the choreography); the
 * figure is a counter (core/counter.mjs) so formatting, prefix and
 * suffix follow the figure as written; lock times are derived from the digit count
 * (right to left, 0.125 s apart, as in the demo) instead of a fixed table;
 * `roll: 'count'` lets the counter value drive the unlocked digits instead of
 * scrambled glyphs; label, unit, caption, highlight and ruler are params and every
 * colour and face comes from the brand's tokens; the figure shrinks to fit long values.
 */
import { checkedCounter, counterText, counterValue, formatNumber, counterSchema } from '../../core/counter.mjs';
import { W, H, clamp, seg, ss, eo, rgba, keynoteStyle, font, resetState, stage, sceneTime, bg, glow, grid, vignette, scramble, trackedWidth } from './engine.mjs';

const K = { label: 0.1, locks: 0.5, lockStep: 0.125, unit: 1.0, line2: 2.0, end: 3.5 };
const TRACK = -0.045;
/** Lock time per character: digits lock right to left; a non-digit locks with the nearest digit to its right (or left, at the end). */
function lockTimes(text) {
  const chars = [...text], locks = new Array(chars.length);
  let r = 0;
  for (let i = chars.length - 1; i >= 0; i--) if (/[0-9]/.test(chars[i])) locks[i] = K.locks + K.lockStep * r++;
  let next = null;
  for (let i = chars.length - 1; i >= 0; i--) { if (locks[i] !== undefined) next = locks[i]; else locks[i] = next; }
  const first = locks.find(v => v !== null) ?? K.locks;
  return locks.map(v => v ?? first);
}
function timeline(params) {
  const spec = checkedCounter(params.counter), final = counterText(spec, 1).final, locks = lockTimes(final);
  const lastLock = Math.max(...locks);
  const end = Math.max(K.end, lastLock + 0.5, params.caption ? K.line2 + 1.0 : 0);
  return { spec, final, locks, lastLock, end };
}
const ruler = { type: 'object', additionalProperties: false, required: ['value'], properties: { value: { type: 'number', minimum: 0, maximum: 1 }, startLabel: { type: 'string', maxLength: 12 }, endLabel: { type: 'string', maxLength: 12 }, valueLabel: { type: 'string', maxLength: 12 } } };

export default {
  id: 'keynote-digits',
  title: 'Keynote digits',
  summary: 'A big figure scrambles and locks digit by digit, then a caption with one accent phrase and an optional ruler.',
  context: '2d',
  fit: 'design',
  ground: 'stage',
  params: {
    type: 'object', additionalProperties: false, required: ['counter'],
    properties: {
      counter: counterSchema,
      unit: { type: 'string', maxLength: 24 },
      label: { type: 'string', maxLength: 48 },
      caption: { type: 'string', maxLength: 60 },
      highlight: { type: 'string', maxLength: 24 },
      ruler,
      roll: { type: 'string', enum: ['scramble', 'count'] },
      durationSeconds: { type: 'number', minimum: 1, maximum: 30 },
    },
  },
  example: {
    counter: { to: 12408, easing: 'ease-out-expo' },
    unit: 'units.', label: 'YOUR LABEL', caption: 'Your caption with 80% highlighted.', highlight: '80%',
    ruler: { value: 0.8, startLabel: '0', endLabel: '100', valueLabel: '80' },
    durationSeconds: 3.5,
  },
  style: T => keynoteStyle(T),
  init(ctx) {
    return {
      draw({ phase, params, width, height }) {
        const P = params.keynote, F = params.faces, { spec, final, locks, lastLock, end } = timeline(params);
        const t = sceneTime(phase, params.durationSeconds ?? K.end, end), lt = t;
        ctx.save(); resetState(ctx);
        const view = stage(ctx, width, height);
        bg(ctx, P, view, { lift: 1, cool: 0.8 });
        const pull = 1.035 - 0.035 * eo(clamp(lt / 3.5));
        grid(ctx, { ox: W / 2, oy: H / 2, scale: pull, alpha: 0.7, color: P.light, rect: [view.x, view.y, view.w, view.h] });
        glow(ctx, W / 2, 480, 760, P.cool, 0.05);
        ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(pull, pull); ctx.translate(-W / 2, -H / 2);
        // Measure the full line width (figure + unit), shrink to fit, centre it
        let px = 360, upx = 120;
        let nw = trackedWidth(ctx, final, font(F, px, 600, 'disp'), TRACK, px);
        ctx.font = font(F, upx, 500, 'disp'); ctx.letterSpacing = '0px';
        let fw = params.unit ? ctx.measureText(params.unit).width : 0;
        const fit = Math.min(1, 1640 / (nw + (params.unit ? 40 : 0) + fw));
        px *= fit; upx *= fit; nw *= fit; fw *= fit;
        const total = nw + (params.unit ? 40 * fit : 0) + fw, x0 = W / 2 - total / 2, base = 560;
        // Top label
        ctx.font = font(F, 22, 600, 'mono'); ctx.fillStyle = P.muteText; ctx.letterSpacing = '5px'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        const la0 = ss(seg(t, K.label, K.label + 0.4));
        if (params.label && la0 > 0) { ctx.globalAlpha = la0; ctx.fillText(params.label, x0 + 8, base - 300 * Math.max(fit, 0.6)); ctx.globalAlpha = 1; }
        ctx.letterSpacing = '0px';
        // The figure (locks from right to left)
        let rolling = null;
        if (params.roll === 'count') {
          const live = formatNumber(counterValue(spec, seg(t, K.locks - 0.4, lastLock)), spec), shift = [...final].length - [...live].length, lc = [...live];
          rolling = i => { const c = lc[i - shift]; return c && /[0-9]/.test(c) ? c : '0'; };
        }
        scramble(ctx, final, x0, base, t, locks, { px, font: font(F, px, 600, 'disp'), color: P.text, tracking: TRACK, rolling });
        const fa = seg(t, K.unit, K.unit + 0.22);
        if (params.unit && fa > 0) { ctx.globalAlpha = fa; ctx.font = font(F, upx, 500, 'disp'); ctx.fillStyle = P.dim; ctx.fillText(params.unit, x0 + nw + 40 * fit, base - (1 - eo(fa)) * 18); ctx.globalAlpha = 1; }
        // Caption with an accent phrase + ruler
        const la = seg(t, K.line2, K.line2 + 0.3);
        if (params.caption && la > 0) {
          ctx.globalAlpha = eo(la); const y = base + 170 + (1 - eo(la)) * 18;
          ctx.font = font(F, 84, 500, 'ui');
          const cap = params.caption, hl = params.highlight, at = hl ? cap.indexOf(hl) : -1;
          const parts = at < 0 ? [[cap, P.text]] : [[cap.slice(0, at), P.text], [hl, P.accent], [cap.slice(at + hl.length), P.text]];
          let lw = 0; parts.forEach(([s]) => lw += ctx.measureText(s).width);
          const cf = Math.min(1, 1640 / lw); ctx.font = font(F, 84 * cf, 500, 'ui');
          let x = W / 2 - lw * cf / 2;
          parts.forEach(([s, c]) => { if (!s) return; ctx.fillStyle = c; if (c === P.accent) { ctx.shadowColor = rgba(P.accent, 0.55); ctx.shadowBlur = 34; } ctx.fillText(s, x, y); ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; x += ctx.measureText(s).width; });
          const R = params.ruler;
          if (R) {
            const rx = W / 2 - 360, rw = 720, ry = y + 92, fill = eo(seg(t, K.line2 + 0.1, K.line2 + 0.9));
            ctx.fillStyle = rgba(P.text, 0.12); ctx.fillRect(rx, ry, rw, 2);
            for (let i = 0; i <= 10; i++) { ctx.fillStyle = rgba(P.text, i % 5 ? 0.12 : 0.3); ctx.fillRect(rx + rw * i / 10 - 0.5, ry - (i % 5 ? 6 : 12), 1, i % 5 ? 6 : 12); }
            ctx.fillStyle = P.accent; ctx.shadowColor = rgba(P.accent, 0.8); ctx.shadowBlur = 14; ctx.fillRect(rx, ry - 1, rw * R.value * fill, 4); ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0;
            ctx.font = font(F, 22, 500, 'mono'); ctx.fillStyle = P.muteText; ctx.textAlign = 'center';
            if (R.startLabel) ctx.fillText(R.startLabel, rx, ry + 36);
            if (R.endLabel) ctx.fillText(R.endLabel, rx + rw, ry + 36);
            if (R.valueLabel) { ctx.fillStyle = P.accent; ctx.globalAlpha *= clamp((fill - 0.95) * 20); ctx.fillText(R.valueLabel, rx + rw * R.value, ry + 36); }
            ctx.textAlign = 'left';
          }
          ctx.globalAlpha = 1;
        }
        ctx.restore();
        vignette(ctx, view, 0.5);
        ctx.restore();
      },
      dispose() {},
    };
  },
  text(params, phase) {
    const { final, lastLock, end } = timeline(params), t = sceneTime(phase, params.durationSeconds ?? K.end, end), out = [];
    if (params.label && t >= K.label) out.push(params.label);
    const fig = [t >= lastLock ? final : '', params.unit && t >= K.unit ? params.unit : ''].filter(Boolean).join(' ');
    if (fig) out.push(fig);
    if (params.caption && t >= K.line2) out.push(params.caption);
    return out.join('\n').slice(0, 1000);
  },
};
