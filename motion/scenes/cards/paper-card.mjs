/**
 * paper-card — a title, quote and CTA card on paper: the same
 * warm paper sheet as the annotated chart (dot grid, fibres, plus a seeded
 * graphite grain), a mono kicker, a serif headline set word by word, an
 * optional hanging quote mark and attribution, a hand-drawn pencil underline
 * that draws on under the headline's last line (a cubic with seeded wobble,
 * then a short return stroke), and an optional CTA line led by a pencil arrow.
 *
 * Paper and pencil come from the chart engine (../dataviz/engine.mjs); the
 * layout and schedule here are new. Colours and faces come from the brand's
 * tokens (style): paper is the ground, the pencil is the accent. Pure and
 * phase-driven: the only randomness is mulberry32 seeded from params.
 */
import { ease, mulberry32 } from '../../core/easing.mjs';
import { paperColors, drawPaper, pencilStroke } from '../dataviz/engine.mjs';
import { W, H, COPY, clamp, lerp, win, words, resetState, designFrame, layoutWords, wordProgress, shownWords, joinText } from './common.mjs';

export const schema = {
  type: 'object', additionalProperties: false, required: ['headline'],
  properties: {
    ...COPY,
    texture: { type: 'boolean' },
  },
};

// Schedule, as fractions of the scene.
export const SCHEDULE = Object.freeze({ quote: [0, 0.12], kicker: [0.02, 0.14], headline: [0.06, 0.46], underline: [0.48, 0.62], underline2: [0.6, 0.68], attribution: [0.5, 0.62], arrow: [0.6, 0.7], cta: [0.62, 0.76] });
const LAG = 0.35, LEFT = 220;

export function cardModel(params) {
  if (typeof params?.headline !== 'string' || !params.headline.trim() || params.headline.length > 90) throw Error('A paper card needs a headline of 1–90 characters.');
  if (!params.col) throw Error('The paper card needs the brand palette (style) to draw.');
  return {
    headline: params.headline, kicker: (params.kicker ?? '').toUpperCase(), attribution: params.attribution ?? '', cta: params.cta ?? '', quote: params.quote ?? false,
    D: params.durationSeconds ?? 5, seed: params.seed ?? 1, texture: params.texture ?? true,
    col: params.col, fonts: params.faces,
  };
}

/** Seeded graphite grain: fine specks over the sheet. */
function grain(g, m) {
  const R = mulberry32(m.seed * 7919 + 17);
  g.save(); g.fillStyle = m.col.ink;
  for (let i = 0; i < 360; i++) {
    const x = R() * W, y = R() * H, r = 0.6 + R() * 1.1;
    g.globalAlpha = 0.03 + R() * 0.07; g.fillRect(x, y, r, r);
  }
  g.restore();
}

/** A hand-ruled line from (x0, y) to (x1, y): a cubic whose control points wobble by seed, sampled with a little tremor. */
function wobblyLine(x0, x1, y, seed, sag = 10) {
  const R = mulberry32(seed * 104729 + 3), w = x1 - x0;
  const c1 = [x0 + w * 0.3, y + (R() - 0.5) * sag * 2], c2 = [x0 + w * 0.68, y + (R() - 0.5) * sag * 2], end = [x1, y + (R() - 0.3) * sag];
  const n = 48, out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t, jitter = (R() - 0.5) * 1.4;
    out.push([u ** 3 * x0 + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t ** 3 * end[0], u ** 3 * y + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t ** 3 * end[1] + jitter]);
  }
  return out;
}

function draw(g, m, phase, width, height) {
  g.save(); resetState(g, m.col.ink);
  designFrame(g, width, height);
  drawPaper(g, { paper: m.col.paper, dot: m.col.dot, fibre: m.col.ink, sheen: m.col.sheen, dots: m.texture ? 0.6 : 0, fibres: m.texture ? 90 : 0, seed: m.seed });
  if (m.texture) grain(g, m);

  // A slow push-in on the sheet (the paper itself stays put).
  const push = 1 + 0.02 * ease('smooth', phase);
  g.translate(W / 2, H / 2); g.scale(push, push); g.translate(-W / 2, -H / 2);

  // Layout: headline wraps at 1440 (shrinks for long lines); the block is centred above the CTA line.
  const list = words(m.headline), italic = m.quote ? 'italic ' : '';
  let size = 104, font = `${italic}500 ${size}px ${m.fonts.serif}`, lines = layoutWords(g, list, font, 1440);
  if (lines.length > 3) { size = 80; font = `${italic}500 ${size}px ${m.fonts.serif}`; lines = layoutWords(g, list, font, 1500); }
  const lh = size * 1.12, kickerH = m.kicker ? 80 : 0, attrH = m.attribution ? 96 : 0;
  const blockH = kickerH + lines.length * lh + 40 + attrH, top = clamp(500 - blockH / 2, 60, 700), first = top + kickerH + size * 0.86;
  const lastBase = first + (lines.length - 1) * lh;

  // Kicker: a short rule and tracked mono capitals.
  const kp = ease('ease-out-expo', win(phase, ...SCHEDULE.kicker));
  if (m.kicker && kp > 0) {
    g.save(); g.globalAlpha = kp; g.strokeStyle = m.col.ink; g.lineWidth = 2; g.lineCap = 'butt';
    g.beginPath(); g.moveTo(LEFT, top + 16); g.lineTo(LEFT + 48 * kp, top + 16); g.stroke();
    g.font = `500 26px ${m.fonts.type}`; g.letterSpacing = '4px'; g.fillStyle = m.col.muted; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillText(m.kicker, LEFT + 68 + (1 - kp) * 16, top + 25);
    g.restore();
  }

  // Hanging quote mark.
  const qp = ease('ease-out-expo', win(phase, ...SCHEDULE.quote));
  if (m.quote && qp > 0) {
    g.save(); g.globalAlpha = 0.9 * qp; g.font = `italic 400 ${Math.round(size * 2.9)}px ${m.fonts.serif}`; g.fillStyle = m.col.pencil;
    g.textAlign = 'right'; g.textBaseline = 'alphabetic'; g.fillText('“', LEFT - 18, first + size * 1.25 - (1 - qp) * 20);
    g.restore();
  }

  // Headline, word by word: each word fades up and settles.
  g.save(); g.font = font; g.fillStyle = m.col.ink; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.letterSpacing = '0px';
  lines.forEach((line, li) => line.items.forEach(({ word, index, x }) => {
    const k = wordProgress(phase, SCHEDULE.headline, index, list.length, 'ease-out', LAG);
    if (k <= 0) return;
    g.globalAlpha = clamp(k * 1.4); g.fillText(word, LEFT + x, first + li * lh + (1 - k) * size * 0.22);
  }));
  g.restore();

  // Pencil underline under the last line, then a short return stroke.
  const last = lines[lines.length - 1], uy = lastBase + size * 0.24;
  const up = win(phase, ...SCHEDULE.underline), up2 = win(phase, ...SCHEDULE.underline2);
  if (up > 0) pencilStroke(g, wobblyLine(LEFT - 8, LEFT + last.width + 14, uy, m.seed), { color: m.col.pencil, width: 4.4, progress: ease('ease-in-out', up), seed: m.seed + 3, wobble: 0.5 });
  if (up2 > 0) pencilStroke(g, wobblyLine(LEFT + last.width + 4, lerp(LEFT + last.width, LEFT, 0.62), uy + 11, m.seed + 1, 6), { color: m.col.pencil, width: 3, progress: ease('ease-out', up2), seed: m.seed + 4, wobble: 0.5, alpha: 0.8 });

  // Attribution: an ink dash and the name in mono.
  const ap = ease('ease-out-expo', win(phase, ...SCHEDULE.attribution));
  if (m.attribution && ap > 0) {
    const ay = uy + 86;
    g.save(); g.globalAlpha = ap; g.strokeStyle = m.col.muted; g.lineWidth = 2.5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(LEFT, ay - 10); g.lineTo(LEFT + 40, ay - 10); g.stroke();
    g.font = `400 30px ${m.fonts.type}`; g.letterSpacing = '1px'; g.fillStyle = m.col.muted; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillText(m.attribution, LEFT + 58 + (1 - ap) * 12, ay);
    g.restore();
  }

  // CTA: a pencil arrow, then the line word by word.
  if (m.cta) {
    const cy = 968, arrow = win(phase, ...SCHEDULE.arrow);
    if (arrow > 0) {
      const shaft = [[LEFT, cy - 14], [LEFT + 36, cy - 16], [LEFT + 72, cy - 13]];
      pencilStroke(g, shaft, { color: m.col.pencil, width: 3.6, progress: clamp(arrow * 1.6), seed: m.seed + 6, wobble: 0.4 });
      const head = win(arrow, 0.6, 1);
      if (head > 0) pencilStroke(g, [[LEFT + 54, cy - 30], [LEFT + 74, cy - 13], [LEFT + 52, cy + 2]], { color: m.col.pencil, width: 3.4, progress: head, seed: m.seed + 7, wobble: 0.3, taper: false });
    }
    const cl = words(m.cta), cfont = `500 46px ${m.fonts.serif}`, [cline] = layoutWords(g, cl, cfont, 4000);
    g.save(); g.font = cfont; g.fillStyle = m.col.ink; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.letterSpacing = '0px';
    cline.items.forEach(({ word, index, x }) => {
      const k = wordProgress(phase, SCHEDULE.cta, index, cl.length, 'ease-out', LAG);
      if (k > 0) { g.globalAlpha = clamp(k * 1.4); g.fillText(word, LEFT + 100 + x, cy + (1 - k) * 10); }
    });
    g.restore();
  }
  g.restore();
}

export function onScreenText(params, phase) {
  const m = cardModel(params);
  return joinText([
    [m.kicker, win(phase, ...SCHEDULE.kicker) > 0],
    [shownWords(m.headline, phase, SCHEDULE.headline, 'ease-out', LAG), true],
    [m.attribution, win(phase, ...SCHEDULE.attribution) > 0],
    [shownWords(m.cta, phase, SCHEDULE.cta, 'ease-out', LAG), true],
  ]);
}

export default {
  id: 'paper-card',
  title: 'Paper card',
  summary: 'A title, quote or call-to-action card on paper: a headline set word by word, a pencil underline, an attribution and a CTA led by a pencil arrow.',
  context: '2d',
  fit: 'design',
  ground: 'card',
  params: schema,
  example: {
    headline: 'A headline that frames the question', kicker: 'Kicker', attribution: 'Source or speaker', cta: 'One line that says what to do next',
    quote: false, durationSeconds: 5, seed: 2,
  },
  style: (T) => {
    const c = paperColors(T);
    return {
      col: { paper: c.paper, dot: c.dot, sheen: c.sheen, ink: T.ink, muted: T.muted, pencil: T.accent },
      faces: { serif: T.font.headline, type: T.font.label },
    };
  },
  init(ctx) {
    return {
      draw({ phase, params, width, height }) { draw(ctx, cardModel(params), clamp(phase), width, height); },
      dispose() {},
    };
  },
  text(params, phase) { return onScreenText(params, clamp(phase)); },
};
