/**
 * keynote-stage — keynote stage: UI panels unfold from a glowing
 * accent edge, then a slanted light sweep reveals the headline; each panel's
 * accent check pops in last.
 *
 * Ported from styles/dark-keynote/demo/engine.js (bg, grid, glow, panel,
 * lightReveal, vignette) and the product-reveal and insert-shot choreography in
 * styles/dark-keynote/demo/film.js (sceneProduct: sweep timing, background light
 * band and halo; renderFilm inserts: a rounded clip that expands from a small
 * source rectangle; drawChrome: the accent check pop) of Lemo-Opuscar
 * (https://github.com/lemomo-ai/lemo-opuscar), commit
 * 439b98af08b04400f8fd8a8dd19cd773c0c96532.
 * MIT, Copyright (c) 2026 SecondFirst Pty Ltd, trading as LemoLab.
 *
 * What changed: Lemo's time t (seconds) is phase × durationSeconds (compressed
 * if the choreography is longer); the demo's app window became a row of brand
 * panels from params, each expanding rightwards from its own accent edge, with
 * the stagger from core/easing.mjs `lagged`; the headline, kicker and panel
 * copy come from params and every colour and face from the brand's tokens; the
 * sweep lights text directly (no offscreen canvas); layout is in a 1920×1080
 * design space fitted to the canvas.
 */
import { lagged } from '../../core/easing.mjs';
import { W, H, clamp, lerp, seg, ss, eo, rgba, rr, keynoteStyle, font, resetState, stage, sceneTime, wrap, bg, glow, grid, vignette, panel, check, lightRevealText, sweepBand } from './engine.mjs';

const X0 = 180, X1 = W - 180, PANEL_Y = 640, PANEL_H = 220, GAP = 32;
const K = { edge: 0.2, edgeRun: 0.45, open: 0.45, openRun: 0.7, reveal: 1.5, sweep: 1.3, kicker: 1.3, checks: 3.0, checkStep: 0.25 };
const lag = n => (n > 1 ? 0.35 : 0);
/** Window over which the n panels unfold one after another (lagged with ratio 0.35). */
const span = (run, n) => run * ((n - 1) * lag(n) + 1);
function timeline(params) {
  const n = (params.panels ?? []).length;
  const end = n ? K.checks + (n - 1) * K.checkStep + 0.25 : K.reveal + K.sweep;
  return { n, end: Math.max(end, K.reveal + K.sweep) };
}
const edgeAt = (t, i, n) => lagged(seg(t, K.edge, K.edge + span(K.edgeRun, n)), i, n, lag(n), 'ease-out');
const openAt = (t, i, n) => lagged(seg(t, K.open, K.open + span(K.openRun, n)), i, n, lag(n), 'ease-out');
const checkAt = (t, i) => clamp((t - (K.checks + i * K.checkStep)) / 0.18);
const sweepAt = t => clamp((t - K.reveal) / K.sweep);

const panelSchema = { type: 'object', additionalProperties: false, required: ['value'], properties: { label: { type: 'string', maxLength: 32 }, value: { type: 'string', maxLength: 40 } } };

export default {
  id: 'keynote-stage',
  title: 'Keynote stage',
  summary: 'Brand panels unfold from glowing accent edges, then a light sweep reveals the headline.',
  context: '2d',
  fit: 'design',
  ground: 'stage',
  params: {
    type: 'object', additionalProperties: false, required: ['headline'],
    properties: {
      headline: { type: 'string', pattern: '\\S', maxLength: 80 },
      kicker: { type: 'string', maxLength: 48 },
      panels: { type: 'array', maxItems: 4, items: panelSchema },
      durationSeconds: { type: 'number', minimum: 1, maximum: 30 },
    },
  },
  example: {
    headline: 'Your headline here',
    kicker: 'YOUR KICKER',
    panels: [{ label: 'First point', value: 'Supporting copy' }, { label: 'Second point', value: 'Supporting copy' }, { label: 'Third point', value: 'Supporting copy' }],
    durationSeconds: 5,
  },
  style: T => keynoteStyle(T),
  init(ctx) {
    return {
      draw({ phase, params, width, height }) {
        const P = params.keynote, F = params.faces, { n, end } = timeline(params);
        const t = sceneTime(phase, params.durationSeconds ?? 5, end), sweepP = sweepAt(t);
        ctx.save(); resetState(ctx);
        const view = stage(ctx, width, height);
        bg(ctx, P, view, { lift: 0.9, cool: 0.7 });
        grid(ctx, { ox: W / 2, oy: H / 2, alpha: 0.7, color: P.light, rect: [view.x, view.y, view.w, view.h] });
        sweepBand(ctx, P, t, K.reveal);
        glow(ctx, W / 2, 360, 1100 * 0.8, P.cool, 0.10 * clamp(sweepP * 1.5));

        // Panels: the accent edge grows from its centre, then the panel unfolds from it (rounded clip, as the inserts did).
        const pw = n ? (X1 - X0 - GAP * (n - 1)) / n : 0;
        (params.panels ?? []).forEach((item, i) => {
          const e = edgeAt(t, i, n), p = openAt(t, i, n), x = X0 + i * (pw + GAP), y = PANEL_Y;
          if (e <= 0) return;
          if (p > 0) {
            const w = lerp(8, pw, p);
            ctx.save(); rr(ctx, x, y, w, PANEL_H, lerp(4, 18, p)); ctx.clip();
            panel(ctx, P, x, y, pw, PANEL_H, { r: 18, fill: P.surf });
            ctx.globalAlpha = ss(seg(p, 0.45, 1));
            ctx.font = font(F, 22, 600, 'mono'); ctx.letterSpacing = '3px'; ctx.fillStyle = P.muteText; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
            if (item.label) ctx.fillText(item.label, x + 40, y + 70);
            ctx.letterSpacing = '0px'; ctx.font = font(F, 36, 600); ctx.fillStyle = P.text;
            ctx.fillText(item.value, x + 40, y + 150);
            ctx.restore();
          }
          // The accent edge: a glowing bar on the panel's left side (stays as the panel's brand edge)
          const eh = PANEL_H * e;
          ctx.save(); ctx.fillStyle = P.accent; ctx.shadowColor = rgba(P.accent, 0.8 * (1 - 0.6 * p)); ctx.shadowBlur = 24;
          rr(ctx, x, y + (PANEL_H - eh) / 2, 4, eh, 2); ctx.fill(); ctx.restore();
          check(ctx, P, x + pw - 44, y + 52, checkAt(t, i), 13);
        });

        // Kicker (the big-number scene's top label)
        const ka = ss(seg(t, K.kicker, K.kicker + 0.4));
        ctx.font = font(F, 22, 600, 'mono'); ctx.letterSpacing = '5px'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        if (params.kicker && ka > 0) { ctx.globalAlpha = ka; ctx.fillStyle = P.muteText; ctx.fillText(params.kicker, X0 + 4, 300); ctx.globalAlpha = 1; }
        ctx.letterSpacing = '0px';

        // Headline: before the reveal it fades up to the base brightness, then the light sweep lights it.
        const px = 104;
        ctx.font = font(F, px, 600, 'disp'); ctx.letterSpacing = `${-0.03 * px}px`;
        const lines = wrap(ctx, params.headline, X1 - X0, 2), lh = px * 1.08, top = 330;
        const boxW = Math.max(...lines.map(l => ctx.measureText(l).width)), boxH = lh * lines.length + px * 0.3;
        const fadeIn = ss(seg(t, 0.1, 0.6));
        if (fadeIn > 0) {
          const paint = style => { ctx.font = font(F, px, 600, 'disp'); ctx.letterSpacing = `${-0.03 * px}px`; ctx.fillStyle = style; lines.forEach((l, i) => ctx.fillText(l, X0, top + px + i * lh)); };
          if (t < K.reveal) { ctx.save(); ctx.globalAlpha = fadeIn; paint(rgba(P.text, 0.07)); ctx.restore(); }
          else lightRevealText(ctx, P.text, X0, top, boxW, boxH, sweepP, paint, { base: 0.07, soft: 420, band: 200, glint: 0.45 });
        }
        ctx.letterSpacing = '0px';
        vignette(ctx, view, 0.55);
        ctx.restore();
      },
      dispose() {},
    };
  },
  text(params, phase) {
    const { n, end } = timeline(params), t = sceneTime(phase, params.durationSeconds ?? 5, end), out = [];
    if (params.kicker && t >= K.kicker) out.push(params.kicker);
    if (sweepAt(t) > 0) out.push(params.headline);
    (params.panels ?? []).forEach((p, i) => { if (openAt(t, i, n) >= 0.5) out.push([p.label, p.value].filter(Boolean).join(': ')); });
    return out.join('\n').slice(0, 1000);
  },
};
