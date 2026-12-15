/**
 * swiss-grid: Swiss grid typography: an accent rule cuts across the
 * frame, twelve grid columns grow up and down from it one after another, a
 * caption row rules in along the top, the headline snaps up word by word from
 * below its baseline, an optional giant numeral rises in four steps, and the
 * supporting lines snap in under a hairline rule. Every coordinate sits on a
 * 12-column grid (margin 96, column 122, gutter 24); the only curve is the
 * precise ease cubic-bezier(.7, 0, .2, 1) (or linear).
 *
 * Ported from styles/swiss-motion/demo/film.js (frame grid, font, revealText,
 * drawOpening, captionRow, drawNumeral, drawRuleNotes) and
 * styles/swiss-motion/demo/ease.js (cubicBezier, E, seg, lin, steps, BEAT/E8/E16)
 * of Lemo-Opuscar (https://github.com/lemomo-ai/lemo-opuscar), commit
 * 439b98af08b04400f8fd8a8dd19cd773c0c96532.
 * MIT, Copyright (c) 2026 SecondFirst Pty Ltd, trading as LemoLab.
 *
 * What changed: Lemo's time t (seconds) is phase × durationSeconds (default 4,
 * the demo's opening; compressed if the copy needs longer); the staggered
 * entrances use `lagged` (core/easing.mjs) (linear sub-progress, then the Swiss ease)
 * instead of fixed sixteenth-note offsets; all copy (headline, three captions,
 * numeral, supporting lines) is params, and the accent (the demo's red), ink,
 * page colour, column tint and typeface come from the brand's palette; the headline wraps onto up to three grid lines and the
 * rule/notes block follows it; the numeral's height is capped to stay under the
 * rule; supporting lines are set at 30 px (the demo's notes were 19 px) for
 * slide legibility; nothing exits (a scene holds its last frame); the layout
 * is a 1920×1080 design space fitted to the canvas. The poster, score, circle,
 * camera and wall sequences of the demo were not ported (film-specific).
 */
import { lagged } from '../../core/easing.mjs';
import { mix } from '../../color.mjs';

// ── ease.js (verbatim) ──
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const seg = (t, a, b) => clamp((t - a) / (b - a));
function cubicBezier(x1, y1, x2, y2) {
  const bx = u => 3 * (1 - u) * (1 - u) * u * x1 + 3 * (1 - u) * u * u * x2 + u * u * u;
  const by = u => 3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u * u * u;
  return t => {
    if (t <= 0) return 0; if (t >= 1) return 1;
    let lo = 0, hi = 1, u = t;
    for (let i = 0; i < 30; i++) { const x = bx(u); if (Math.abs(x - t) < 1e-6) break; if (x < t) lo = u; else hi = u; u = (lo + hi) / 2; }
    return by(u);
  };
}
export const E = cubicBezier(.7, 0, .2, 1);     // the only ease
const BPM = 120, BEAT = 60 / BPM, E8 = BEAT / 2, E16 = BEAT / 4;
const snap = (t, t1, d = E8) => E(seg(t, t1 - d, t1));
const lin = (t, a, b) => seg(t, a, b);
function steps(t, a, b, n) {
  const p = seg(t, a, b) * n, i = Math.floor(p);
  if (i >= n) return 1;
  return (i + E(p - i)) / n;
}
/** Staggered Swiss entrance: item i of n over a window starting at a, each item `run` seconds, overlap `lag`. */
const stagger = (t, a, run, i, n, lag) => E(lagged(seg(t, a, a + run * ((n - 1) * lag + 1)), i, n, lag, 'linear'));
const span = (run, n, lag) => run * ((Math.max(n, 1) - 1) * lag + 1);

// ── frame grid: 12 columns, margin 96, gutter 24 ──
const W = 1920, H = 1080, FM = 96, FG = 24, FC = 122;
const fx = i => FM + i * (FC + FG);

function font(g, weight, size, fam) {
  g.font = `${weight} ${size}px ${fam}`;
  g.letterSpacing = size >= 90 ? `${(-size * 0.022).toFixed(1)}px` : '0px';
}
const textW = (g, s) => g.measureText(s).width;
// a run of text that snaps in from below the baseline (p: 0→1 enters; q: 0→1 flips away upward)
function revealText(g, s, x, y, size, p, q = 0) {
  if (p <= 0 || q >= 1) return;
  const w = textW(g, s) + size * .1;
  g.save(); g.beginPath(); g.rect(x - 2, y - size * 1.02, w + 4, size * 1.30); g.clip();
  g.fillText(s, x, y + (1 - p) * size * 1.05 - q * size * 1.3);
  g.restore();
}

// ── layout + timeline (pure functions of params) ──
const HEAD = { size: 120, first: 168, lead: 108, maxW: fx(11) + FC - fx(0) };
const NOTE = { size: 30, lead: 40, col: 4 };
const T = { line: 0, lineRun: 0.5, cols: 0.5, colRun: E16, cap: 0.5, head: 1.0, headRun: E8, headLag: 0.5, numeral: 1.0, noteRun: E8, noteLag: 0.5 };
/** Headline words placed on grid lines (word wrap by measured width, at most 3 lines). */
function layout(g, params) {
  const fam = params.font;
  font(g, 700, HEAD.size, fam);
  const words = String(params.headline).split(/\s+/).filter(Boolean), placed = [];
  let line = 0, x = fx(0);
  for (const w of words) {
    const ww = textW(g, w);
    if (x > fx(0) && x + ww > fx(0) + HEAD.maxW && line < 2) { line++; x = fx(0); }
    placed.push({ w, x, y: HEAD.first + line * HEAD.lead });
    x += textW(g, w + ' ');
  }
  const ruleY = HEAD.first + line * HEAD.lead + 24;
  return { fam, placed, ruleY };
}
function timeline(params) {
  const nWords = String(params.headline).split(/\s+/).filter(Boolean).length, nLines = (params.lines ?? []).length;
  const headEnd = T.head + span(T.headRun, nWords, T.headLag);
  const notesAt = headEnd, notesEnd = nLines ? notesAt + E16 + span(T.noteRun, nLines, T.noteLag) : headEnd;
  const end = Math.max(notesEnd, T.cols + 12 * T.colRun, params.numeral ? T.numeral + BEAT : 0) + 0.25;
  return { nWords, nLines, headEnd, notesAt, end };
}

export default {
  id: 'swiss-grid',
  title: 'Swiss grid',
  summary: 'An accent rule cuts across a 12-column grid; the headline snaps up word by word, a numeral rises in steps, supporting lines rule in.',
  context: '2d',
  fit: 'design',
  ground: 'card',
  params: {
    type: 'object', additionalProperties: false, required: ['headline'],
    properties: {
      headline: { type: 'string', pattern: '\\S', maxLength: 60 },
      captions: { type: 'array', maxItems: 3, items: { type: 'string', maxLength: 40 } },
      numeral: { type: 'string', maxLength: 2 },
      lines: { type: 'array', maxItems: 4, items: { type: 'string', maxLength: 60 } },
      columns: { type: 'boolean' },
      durationSeconds: { type: 'number', minimum: 1, maximum: 30 },
    },
  },
  example: {
    headline: 'Your headline here',
    captions: ['Your caption', 'Section 01', 'Topic'],
    numeral: '1',
    lines: ['First supporting line', 'Second supporting line', 'Third supporting line'],
    durationSeconds: 4,
  },
  style: (T) => ({ ink: T.ink, accent: T.fill, page: T.ground, column: mix(T.ground, T.ink, 0.06), font: T.font.headline }),
  events: (params) => { const tl = timeline(params), d = Math.max(params.durationSeconds ?? 4, tl.end); return [{ name: 'rule', phase: 0 }, { name: 'headline', phase: T.head / d }]; },
  init(ctx) {
    return {
      draw({ phase, params, width, height }) {
        const ink = params.ink, red = params.accent, page = params.page;
        const tl = timeline(params), t = clamp(phase) * Math.max(params.durationSeconds ?? 4, tl.end);
        ctx.save();
        ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none'; ctx.shadowBlur = 0; ctx.shadowColor = 'rgba(0,0,0,0)';
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.letterSpacing = '0px'; ctx.font = `500 19px ${params.font}`;
        const s = Math.min(width / W, height / H), ox = (width - W * s) / 2, oy = (height - H * s) / 2;
        ctx.translate(ox, oy); ctx.scale(s, s);
        ctx.fillStyle = page; ctx.fillRect(-ox / s, -oy / s, width / s, height / s);
        const { fam, placed, ruleY: Y } = layout(ctx, params);

        // grid columns: grow up and down at once from the accent rule, one after another
        if (params.columns !== false) for (let c = 0; c < 12; c++) {
          const p = stagger(t, T.cols, T.colRun, c, 12, 1);
          if (p > 0) { ctx.fillStyle = params.column; ctx.fillRect(fx(c), Y - Y * p, FC, Y * p + (H - Y) * p); }
        }
        // the accent rule draws across, linear
        const pr = lin(t, T.line, T.line + T.lineRun);
        if (pr > 0) { ctx.fillStyle = red; ctx.fillRect(0, Y, W * pr, 3); }

        // caption row: hairline + three captions on columns 0, 2 and 4
        const caps = params.captions ?? [];
        if (caps.length) {
          const p = snap(t, T.cap + E8, E8);
          ctx.fillStyle = ink; ctx.fillRect(fx(0), 36, (fx(5) + FC - fx(0)) * p, 1);
          font(ctx, 500, 22, fam);  // captions: ≥ the Swiss rubric's 21 px floor (the demo set them at 19)
          caps.forEach((cap, i) => revealText(ctx, cap, fx(2 * i), 66, 22, stagger(t, T.cap, E8, i, caps.length, 0.5)));
        }

        // giant numeral: rises in four steps, clipped at the baseline, optical left alignment
        if (params.numeral && steps(t, T.numeral, T.numeral + BEAT, 4) > 0) {
          // Sits on a baseline that leaves the numeral's em box (a quarter of its height below the baseline) inside the frame.
          const h = Math.min(700, (H - 4 - (Y + 60)) / 1.25), base = Y + 60 + h;
          font(ctx, 700, 100, fam);
          const asc = (ctx.measureText(params.numeral).actualBoundingBoxAscent || 72) / 100, size = Math.round(h / asc);
          const up = steps(t, T.numeral, T.numeral + BEAT, 4);
          ctx.save(); ctx.beginPath(); ctx.rect(0, base - h - 40, fx(4) - FG, h + 40); ctx.clip();
          font(ctx, 700, size, fam); ctx.fillStyle = ink;
          const lsb = -(ctx.measureText(params.numeral).actualBoundingBoxLeft ?? 0);
          ctx.fillText(params.numeral, fx(0) - lsb, base + (1 - up) * (h + 40));
          ctx.restore();
        }

        // headline: words snap up from below the baseline, staggered
        font(ctx, 700, HEAD.size, fam); ctx.fillStyle = ink;
        placed.forEach(({ w, x, y }, i) => revealText(ctx, w, x, y, HEAD.size, stagger(t, T.head, T.headRun, i, placed.length, T.headLag)));

        // supporting lines under a hairline rule, on column 4 (or 0 without a numeral)
        const lines = params.lines ?? [];
        if (lines.length) {
          const nx = fx(params.numeral ? NOTE.col : 0), ry = Y + 96, nw = fx(11) + FC - nx;
          ctx.fillStyle = ink; ctx.fillRect(nx, ry, nw * snap(t, tl.notesAt + E8, E8), 1);
          font(ctx, 500, NOTE.size, fam); ctx.fillStyle = ink;
          lines.forEach((l, i) => revealText(ctx, l, nx, ry + 48 + i * NOTE.lead, NOTE.size, stagger(t, tl.notesAt + E16, T.noteRun, i, lines.length, T.noteLag)));
        }
        ctx.restore();
      },
      dispose() {},
    };
  },
  text(params, phase) {
    const tl = timeline(params), t = clamp(phase) * Math.max(params.durationSeconds ?? 4, tl.end), out = [];
    const caps = params.captions ?? [];
    const capsOn = caps.filter((_, i) => stagger(t, T.cap, E8, i, caps.length, 0.5) > 0);
    if (capsOn.length) out.push(capsOn.join(' · '));
    if (params.numeral && steps(t, T.numeral, T.numeral + BEAT, 4) > 0) out.push(params.numeral);
    const words = String(params.headline).split(/\s+/).filter(Boolean).filter((_, i, a) => stagger(t, T.head, T.headRun, i, a.length, T.headLag) > 0);
    if (words.length) out.push(words.join(' '));
    (params.lines ?? []).forEach((l, i, a) => { if (stagger(t, tl.notesAt + E16, T.noteRun, i, a.length, T.noteLag) > 0) out.push(l); });
    return out.join('\n').slice(0, 1000);
  },
};
