/**
 * bubble-card: a playful title and quote card: a rounded speech
 * bubble springs in from its tail (overshoot is the point here), sits on a
 * solid offset shadow in the accent, and its tail keeps a gentle wobble; the
 * bold headline pops in word by word, a kicker tab and an optional CTA pill
 * spring in, and pixel sparkles (plus shapes made of small squares) twinkle
 * around it in discrete steps.
 *
 * Original to this library. Pure and phase-driven: sparkle placement comes
 * from mulberry32 seeded from params; wobble and twinkle read phase × duration.
 * Every colour comes from the brand palette through style(): the bubble is the
 * card ground pushed toward white (toward black on a dark ground), so the ink
 * stays legible on it.
 */
import { ease, mulberry32 } from '../../core/easing.mjs';
import { mix } from '../../color.mjs';
import { W, H, COPY, clamp, win, words, resetState, designFrame, layoutWords, wordProgress, shownWords, joinText, roundedRect } from './common.mjs';

export const schema = {
  type: 'object', additionalProperties: false, required: ['headline'],
  properties: {
    ...COPY,
    tail: { type: 'string', enum: ['left', 'right', 'none'] },
    sparkles: { type: 'boolean' },
  },
};

export const SCHEDULE = Object.freeze({ bubble: [0.02, 0.24], kicker: [0.12, 0.26], quote: [0.14, 0.28], headline: [0.14, 0.42], sparkles: [0.3, 0.56], attribution: [0.44, 0.56], cta: [0.5, 0.66] });
const LAG = 0.3, CX = 960, CY = 470;

export function cardModel(params) {
  if (typeof params?.headline !== 'string' || !params.headline.trim() || params.headline.length > 90) throw Error('A bubble card needs a headline of 1–90 characters.');
  return {
    headline: params.headline, kicker: params.kicker ?? '', attribution: params.attribution ?? '', cta: params.cta ?? '', quote: params.quote ?? false,
    tail: params.tail ?? 'left', sparkles: params.sparkles ?? true, D: params.durationSeconds ?? 4, seed: params.seed ?? 1,
    // Colours and faces come from style() (the brand palette), never from the public params.
    col: { ground: params.ground, ink: params.ink, accent: params.accent, bubble: params.bubble },
    font: params.font, labelFont: params.labelFont ?? params.font,
  };
}

/** The bubble outline as one path: a rounded rectangle with the tail spliced into its bottom edge. */
function bubblePath(g, x, y, w, h, r, tail) {
  const b = y + h;
  g.beginPath();
  g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r); g.lineTo(x + w, b - r); g.quadraticCurveTo(x + w, b, x + w - r, b);
  if (tail) {
    const [b1, b2, tip] = tail;                                     // b1 right of b2; the path runs right → left along the bottom
    g.lineTo(b1, b); g.quadraticCurveTo((b1 + tip[0]) / 2 + 10, (b + tip[1]) / 2, tip[0], tip[1]); g.quadraticCurveTo((b2 + tip[0]) / 2 - 4, (b + tip[1]) / 2 - 8, b2, b);
  }
  g.lineTo(x + r, b); g.quadraticCurveTo(x, b, x, b - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
}

/** A pixel sparkle: a centre square and four arms of `arm` squares each. */
function sparkle(g, x, y, px, arm) {
  g.fillRect(x - px / 2, y - px / 2, px, px);
  for (let a = 1; a <= arm; a++) {
    const d = a * px;
    g.fillRect(x - px / 2 + d, y - px / 2, px, px); g.fillRect(x - px / 2 - d, y - px / 2, px, px);
    g.fillRect(x - px / 2, y - px / 2 + d, px, px); g.fillRect(x - px / 2, y - px / 2 - d, px, px);
  }
}

function draw(g, m, phase, width, height) {
  g.save(); resetState(g, m.col.ink);
  designFrame(g, width, height);
  g.fillStyle = m.col.ground; g.fillRect(0, 0, W, H);
  const sec = phase * m.D;

  // Geometry from the copy.
  const list = words(m.headline);
  let size = 104, font = `800 ${size}px ${m.font}`, lines = layoutWords(g, list, font, 1300);
  if (lines.length > 3) { size = 84; font = `800 ${size}px ${m.font}`; lines = layoutWords(g, list, font, 1400); }
  const lh = size * 1.12, padX = 96, padY = 84;
  const bw = clamp(Math.max(...lines.map(l => l.width)) + 2 * padX, 900, 1640), bh = lines.length * lh + 2 * padY - size * 0.25;
  const bx = CX - bw / 2, by = clamp(CY - bh / 2, 90, 600), bottom = by + bh;

  // Tail: anchored on the bottom edge, its tip wobbling on a slow sine.
  const side = m.tail === 'right' ? 1 : -1, base = CX + side * bw * 0.26;
  const wob = Math.sin(sec * Math.PI * 1.6) * 14 + Math.sin(sec * Math.PI * 3.1 + 1) * 5;
  const tip = [base + side * 70 + wob, bottom + 120 + Math.sin(sec * Math.PI * 1.6 + 0.8) * 6];
  const tail = m.tail === 'none' ? null : [base + 40, base - 40, tip];
  const pivot = tail ? tip : [CX, bottom];

  // Sparkles behind the bubble edge, appearing one after another, twinkling in pixel steps.
  if (m.sparkles) {
    const R = mulberry32(m.seed * 2654435761 + 11), n = 8;
    g.save();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + R() * 0.5, rx = bw / 2 + 80 + R() * 90, ry = bh / 2 + 70 + R() * 60, px = 10 + Math.floor(R() * 3) * 2, off = R() * 4;
      const x = clamp(CX + Math.cos(a) * rx, 60, W - 60), y = clamp(by + bh / 2 + Math.sin(a) * ry, 50, H - 50);
      const k = wordProgress(phase, SCHEDULE.sparkles, i, n, 'linear', 0.3);
      if (k <= 0) continue;
      const step = Math.floor(sec * 5 + off) % 3, arm = k < 0.5 ? 0 : step === 0 ? 1 : step === 1 ? 2 : 1;
      g.globalAlpha = 1; g.fillStyle = i % 3 === 1 ? m.col.ink : m.col.accent;
      sparkle(g, x, y, px, arm);
    }
    g.restore();
  }

  // The bubble springs in about the tail tip.
  const pop = ease('spring', win(phase, ...SCHEDULE.bubble));
  if (pop > 0) {
    g.save();
    g.translate(pivot[0], pivot[1]); g.rotate((1 - pop) * -0.12 * side); g.scale(pop, pop); g.translate(-pivot[0], -pivot[1]);
    g.save(); g.translate(16, 18); g.fillStyle = m.col.accent; g.globalAlpha = 1; bubblePath(g, bx, by, bw, bh, 64, tail); g.fill(); g.restore();
    g.fillStyle = m.col.bubble; g.globalAlpha = 1; bubblePath(g, bx, by, bw, bh, 64, tail); g.fill();
    g.strokeStyle = m.col.ink; g.lineWidth = 7; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke();
    g.restore();
  }

  // Quote mark tucked into the top-right corner (the kicker tab sits top-left).
  const qp = ease('overshoot', win(phase, ...SCHEDULE.quote));
  if (m.quote && qp > 0) {
    g.save(); g.translate(bx + bw - 40, by + 20); g.scale(qp, qp); g.rotate(0.12);
    g.font = `900 220px ${m.font}`; g.fillStyle = m.col.accent; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.globalAlpha = 1; g.letterSpacing = '0px';
    g.fillText('“', 0, 120); g.restore();
  }

  // Headline: each word pops with overshoot about its own centre.
  g.save(); g.font = font; g.fillStyle = m.col.ink; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.letterSpacing = '0px'; g.globalAlpha = 1;
  lines.forEach((line, li) => {
    const lx = CX - line.width / 2, ly = by + padY + size * 0.78 + li * lh;
    line.items.forEach(({ word, index, x, w }) => {
      const k = wordProgress(phase, SCHEDULE.headline, index, list.length, 'overshoot', LAG);
      if (k <= 0) return;
      const ox = lx + x + w / 2, oy = ly - size * 0.35;
      g.save(); g.translate(ox, oy); g.scale(k, k); g.fillText(word, -w / 2, size * 0.35); g.restore();
    });
  });
  g.restore();

  // Kicker tab on the bubble's top edge.
  const kp = ease('overshoot', win(phase, ...SCHEDULE.kicker));
  if (m.kicker && kp > 0) {
    g.save(); g.font = `800 34px ${m.labelFont}`; g.letterSpacing = '1px';
    const tw = g.measureText(m.kicker).width + m.kicker.length + 56, tx = bx + 90, ty = by - 30;
    g.translate(tx + tw / 2, ty + 30); g.scale(kp, kp); g.rotate(-0.03); g.translate(-(tx + tw / 2), -(ty + 30));
    g.globalAlpha = 1; g.fillStyle = m.col.accent; g.beginPath(); roundedRect(g, tx, ty, tw, 60, 30); g.fill();
    g.strokeStyle = m.col.ink; g.lineWidth = 5; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke();
    g.fillStyle = m.col.ink; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText(m.kicker, tx + tw / 2, ty + 42);
    g.restore();
  }

  // Attribution beside the tail tip.
  const ap = ease('overshoot', win(phase, ...SCHEDULE.attribution));
  if (m.attribution && ap > 0) {
    const ax = tail ? tip[0] - side * 40 : CX, ay = (tail ? tip[1] : bottom + 80) + 20;
    g.save(); g.font = `700 40px ${m.labelFont}`; g.letterSpacing = '1px'; g.fillStyle = m.col.ink; g.globalAlpha = clamp(ap);
    g.textAlign = tail ? (side < 0 ? 'left' : 'right') : 'center'; g.textBaseline = 'alphabetic';
    g.fillText(`— ${m.attribution}`, ax, ay + (1 - ap) * 20); g.restore();
  }

  // CTA pill, springing in on the opposite side from the tail.
  const cp = ease('spring', win(phase, ...SCHEDULE.cta));
  if (m.cta && cp > 0) {
    g.save(); g.font = `800 44px ${m.font}`; g.letterSpacing = '0px';
    const tw = g.measureText(m.cta).width + 88, th = 84, tx = side < 0 ? bx + bw - tw - 40 : bx + 40, ty = bottom + 60;
    g.translate(tx + tw / 2, ty + th / 2); g.scale(cp, cp); g.translate(-(tx + tw / 2), -(ty + th / 2));
    g.globalAlpha = 1; g.fillStyle = m.col.ink; g.beginPath(); roundedRect(g, tx + 8, ty + 10, tw, th, th / 2); g.fill();
    g.fillStyle = m.col.accent; g.beginPath(); roundedRect(g, tx, ty, tw, th, th / 2); g.fill();
    g.strokeStyle = m.col.ink; g.lineWidth = 6; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke();
    g.fillStyle = m.col.ink; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText(m.cta, tx + tw / 2, ty + 57);
    g.restore();
  }
  g.restore();
}

export function onScreenText(params, phase) {
  const m = cardModel(params);
  return joinText([
    [m.kicker, win(phase, ...SCHEDULE.kicker) > 0],
    [shownWords(m.headline, phase, SCHEDULE.headline, 'overshoot', LAG), true],
    [m.attribution && `— ${m.attribution}`, win(phase, ...SCHEDULE.attribution) > 0],
    [m.cta, win(phase, ...SCHEDULE.cta) > 0],
  ]);
}

export default {
  id: 'bubble-card',
  title: 'Speech-bubble card',
  summary: 'A speech bubble springs in from its tail on an offset accent shadow, the headline pops in word by word and pixel sparkles twinkle around it.',
  context: '2d',
  fit: 'design',
  ground: 'card',
  params: schema,
  example: {
    headline: 'A friendly headline goes here', kicker: 'Kicker', attribution: 'Source or speaker', cta: 'Try it',
    quote: true, durationSeconds: 4, seed: 5,
  },
  style: (T) => ({
    ground: T.ground, ink: T.ink, accent: T.fill, bubble: mix(T.ground, T.dark ? '#000000' : '#ffffff', 0.85),
    font: T.font.headline, labelFont: T.font.body,
  }),
  init(ctx) {
    return {
      draw({ phase, params, width, height }) { draw(ctx, cardModel(params), clamp(phase), width, height); },
      dispose() {},
    };
  },
  text(params, phase) { return onScreenText(params, clamp(phase)); },
};
