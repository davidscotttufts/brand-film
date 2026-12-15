/**
 * iso-card: an isometric title, quote and CTA card: a
 * two-tier isometric plinth rises into place on the pale board with a soft
 * ground shadow, an optional small isometric icon (block, tower or house)
 * grows on top, a pin leader climbs from it, and a clean label card above
 * carries the kicker (with a legend chip), the headline in tracked capitals
 * word by word, an optional quote mark, attribution and CTA pill.
 *
 * Drawn with the iso engine (../iso/engine.mjs: projection, depth-sorted
 * boxes and roofs, three-tone faces, halo text, MIT, from Lemo-Opuscar; see
 * that file); the layout and schedule here are original to this library. Every
 * colour comes from the brand palette through isoPalette(T); the icon's colour
 * is chosen by role (tone). Pure and phase-driven.
 */
import { ease } from '../../core/easing.mjs';
import { Iso, isoPalette, TAU, back, eo } from '../iso/engine.mjs';
import { TONES, tone } from '../iso/iso-process.mjs';
import { W, H, COPY, clamp, win, words, resetState, designFrame, layoutWords, wordProgress, shownWords, joinText, roundedRect } from './common.mjs';

export const ICONS = ['none', 'block', 'tower', 'house'];

export const schema = {
  type: 'object', additionalProperties: false, required: ['headline'],
  properties: {
    ...COPY,
    icon: { type: 'string', enum: ICONS },
    tone,
  },
};

export const SCHEDULE = Object.freeze({ shadow: [0, 0.16], slab: [0.02, 0.16], tier: [0.08, 0.22], icon: [0.18, 0.32], leader: [0.24, 0.32], card: [0.28, 0.38], kicker: [0.32, 0.42], quote: [0.3, 0.4], headline: [0.34, 0.6], attribution: [0.56, 0.66], cta: [0.62, 0.72] });
const LAG = 0.3, K = 28, OX = 960, OY = 870;

export function cardModel(params) {
  if (typeof params?.headline !== 'string' || !params.headline.trim() || params.headline.length > 90) throw Error('An iso card needs a headline of 1–90 characters.');
  if (params.icon !== undefined && !ICONS.includes(params.icon)) throw Error(`Choose an icon from: ${ICONS.join(', ')}.`);
  if (params.tone !== undefined && !TONES.includes(params.tone)) throw Error(`Choose a tone from: ${TONES.join(', ')}.`);
  const P = params.pal;
  return {
    headline: params.headline.toUpperCase(), kicker: (params.kicker ?? '').toUpperCase(), attribution: params.attribution ?? '', cta: params.cta ?? '', quote: params.quote ?? false,
    icon: params.icon ?? 'block', D: params.durationSeconds ?? 5, seed: params.seed ?? 1,
    // Colours and faces come from style() (the brand palette), never from the public params.
    P, col: P ? { ground: P.bg, ink: P.ink, card: P.paper, plinth: P.stone, color: P.tone[params.tone ?? 'accent'] } : null,
    font: params.font, labelFont: params.labelFont ?? params.font,
  };
}

/** Icon on the plinth top at height z; returns its top height. */
function icon(iso, m, z, grow) {
  const c = m.col.color;
  if (m.icon === 'none' || grow <= 0.02) return z;
  if (m.icon === 'tower') { iso.box(-1, -1, z, 2, 2, 3.4 * grow, c); iso.box(-0.6, -0.6, z + 3.4 * grow, 1.2, 1.2, 0.5 * grow, m.P.cream); return z + 3.9 * grow; }
  if (m.icon === 'house') { iso.box(-1.5, -1.3, z, 3, 2.6, 1.6 * grow, m.P.cream); iso.roof(-1.5, -1.3, z + 1.6 * grow, 3, 2.6, 1.2 * grow, c, { over: 0.15 }); return z + 2.8 * grow; }
  iso.box(-1.3, -1.3, z, 2.6, 2.6, 2.6 * grow, c); return z + 2.6 * grow;
}

function draw(g, m, phase, width, height) {
  g.save(); resetState(g, m.col.ink);
  designFrame(g, width, height);
  g.fillStyle = m.col.ground; g.fillRect(0, 0, W, H);

  const iso = new Iso(g, W, H, m.P); iso.font = m.font;
  iso.cam = { x: 0, y: 0, z: (OY - H / 2) / K, k: K };          // world origin lands at (OX, OY)

  // Soft shadow: stacked translucent diamonds, offset away from the light, growing as the plinth rises.
  const sh = ease('smooth', win(phase, ...SCHEDULE.shadow));
  if (sh > 0) {
    g.save(); g.fillStyle = m.col.ink;
    for (let i = 0; i < 4; i++) {
      const r = 5 + i * 0.55, dx = 0.9 + i * 0.25, pts = [[-r + dx, -r + dx], [r + dx, -r + dx], [r + dx, r + dx], [-r + dx, r + dx]].map(([x, y]) => iso.P(x, y, 0));
      g.globalAlpha = 0.05 * sh; g.beginPath(); pts.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill();
    }
    g.restore();
  }

  // Plinth: a wide low slab, then the upper tier, each growing up with a little overshoot.
  const s1 = back(win(phase, ...SCHEDULE.slab), 1.4), s2 = back(win(phase, ...SCHEDULE.tier), 1.4);
  const h1 = 0.6 * Math.max(0, s1), h2 = 1.2 * Math.max(0, s2);
  if (h1 > 0.01) iso.box(-5, -5, 0, 10, 10, h1, m.col.plinth, { cull: false });
  if (h2 > 0.01) iso.box(-3.8, -3.8, h1, 7.6, 7.6, h2, m.P.cream, { cull: false, bias: 1 });
  const ig = back(win(phase, ...SCHEDULE.icon), 1.6), topZ = icon(iso, m, h1 + h2, ig);
  iso.flush();

  // Card geometry: fit to the copy, centred over the plinth.
  const hl = words(m.headline), track = 6, hfont = `600 64px ${m.font}`;
  let lines = layoutWords(g, hl, hfont, 1240, track);
  const longest = Math.max(...lines.map(l => l.width), m.kicker.length * 15 + 60, m.cta ? m.cta.length * 14 + 140 : 0, 560);
  const cw = Math.min(1440, longest + 200), lh = 80, pad = 64;
  const ch = pad + (m.kicker ? 64 : 0) + lines.length * lh + (m.attribution ? 64 : 0) + (m.cta ? 100 : 0) + pad - 16;
  const [ax, ay] = iso.P(0, 0, (m.icon === 'none' ? h1 + h2 : Math.max(topZ, h1 + h2 + 2.4)));
  const bottom = Math.min(ay - 70, 650), cx = OX - cw / 2, cy = Math.max(48, bottom - ch);

  // Pin leader from the plinth top to the card.
  const lp = eo(win(phase, ...SCHEDULE.leader));
  if (lp > 0) {
    g.save(); g.globalAlpha = 1; g.strokeStyle = m.col.ink; g.lineWidth = 2.5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax, ay - (ay - (cy + ch)) * lp); g.stroke();
    g.beginPath(); g.arc(ax, ay, 7, 0, TAU); g.fillStyle = m.col.card; g.fill(); g.stroke();
    g.beginPath(); g.arc(ax, ay, 3, 0, TAU); g.fillStyle = m.col.color[1]; g.fill();
    g.restore();
  }

  // The card: pops up from its bottom edge.
  const cp = back(win(phase, ...SCHEDULE.card), 1.3);
  if (cp > 0) {
    g.save();
    g.translate(OX, cy + ch); g.scale(1, Math.max(0.001, cp)); g.translate(-OX, -(cy + ch));
    g.globalAlpha = 0.1; g.fillStyle = m.col.ink; g.beginPath(); roundedRect(g, cx + 10, cy + 14, cw, ch, 20); g.fill();
    g.globalAlpha = 1; g.fillStyle = m.col.card; g.beginPath(); roundedRect(g, cx, cy, cw, ch, 20); g.fill();
    g.strokeStyle = m.col.ink; g.lineWidth = 3; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke();
    g.restore();
  }
  if (cp >= 0.6) {
    let y = cy + pad;
    const tx = cx + 100;
    // Kicker with a legend chip in the icon colour.
    const kp = eo(win(phase, ...SCHEDULE.kicker));
    if (m.kicker) {
      if (kp > 0) {
        g.save(); g.globalAlpha = kp; g.fillStyle = m.col.color[1]; g.fillRect(tx, y + 8 - 22 * kp, 22, 22 * kp);
        g.font = `600 26px ${m.labelFont}`; g.letterSpacing = '5px'; g.fillStyle = m.col.ink; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
        g.fillText(m.kicker, tx + 40, y + 8); g.restore();
      }
      y += 64;
    }
    // Quote mark hanging in the margin.
    const qp = back(win(phase, ...SCHEDULE.quote), 2);
    if (m.quote && qp > 0) {
      g.save(); g.globalAlpha = clamp(qp); g.font = `700 ${Math.round(150 * qp)}px ${m.font}`; g.fillStyle = m.col.color[1]; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.letterSpacing = '0px';
      g.fillText('“', cx + 52, y + 96); g.restore();
    }
    // Headline in tracked capitals, word by word.
    g.save(); g.font = hfont; g.letterSpacing = `${track}px`; g.fillStyle = m.col.ink; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    lines.forEach((line, li) => line.items.forEach(({ word, index, x }) => {
      const k = wordProgress(phase, SCHEDULE.headline, index, hl.length, 'overshoot', LAG);
      if (k <= 0) return;
      g.globalAlpha = clamp(k * 1.5); g.fillText(word, tx + x, y + 52 + li * lh + (1 - k) * 16);
    }));
    g.restore();
    y += lines.length * lh;
    const ap = eo(win(phase, ...SCHEDULE.attribution));
    if (m.attribution) {
      if (ap > 0) {
        g.save(); g.globalAlpha = ap; g.strokeStyle = m.col.ink; g.lineWidth = 2.5; g.lineCap = 'round';
        g.beginPath(); g.moveTo(tx, y + 26); g.lineTo(tx + 32, y + 26); g.stroke();
        g.font = `500 28px ${m.labelFont}`; g.letterSpacing = '2px'; g.fillStyle = m.col.ink; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
        g.fillText(m.attribution, tx + 48, y + 36); g.restore();
      }
      y += 64;
    }
    const tp = back(win(phase, ...SCHEDULE.cta), 1.8);
    if (m.cta && tp > 0) {
      g.save(); g.font = `600 30px ${m.font}`; g.letterSpacing = '2px';
      const bw = g.measureText(m.cta).width + 2 * m.cta.length + 120, bh = 64, by = y + 12;
      g.translate(tx, by + bh / 2); g.scale(Math.max(0.001, tp), Math.max(0.001, tp)); g.translate(-tx, -(by + bh / 2));
      g.globalAlpha = 1; g.fillStyle = m.col.ink; g.beginPath(); roundedRect(g, tx, by, bw, bh, bh / 2); g.fill();
      g.fillStyle = m.col.card; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(m.cta, tx + 36, by + 43);
      g.strokeStyle = m.col.card; g.lineWidth = 4; g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(tx + bw - 56, by + 22); g.lineTo(tx + bw - 44, by + 32); g.lineTo(tx + bw - 56, by + 42); g.stroke();
      g.restore();
    }
  }
  g.restore();
}

export function onScreenText(params, phase) {
  const m = cardModel(params), open = back(win(phase, ...SCHEDULE.card), 1.3) >= 0.6;
  return joinText([
    [m.kicker, open && win(phase, ...SCHEDULE.kicker) > 0],
    [shownWords(m.headline, phase, SCHEDULE.headline, 'overshoot', LAG), open],
    [m.attribution, open && win(phase, ...SCHEDULE.attribution) > 0],
    [m.cta, open && win(phase, ...SCHEDULE.cta) > 0],
  ]);
}

export default {
  id: 'iso-card',
  title: 'Isometric card',
  summary: 'An isometric plinth rises with a small building on top, a pin leader climbs to a label card, and the headline lands word by word in tracked capitals.',
  context: '2d',
  fit: 'design',
  ground: 'card',
  params: schema,
  example: {
    headline: 'A headline for the board', kicker: 'Kicker', attribution: 'Source or speaker', cta: 'Next step',
    icon: 'house', tone: 'second', durationSeconds: 5, seed: 1,
  },
  style: (T) => ({ pal: isoPalette(T), font: T.font.headline, labelFont: T.font.label }),
  init(ctx) {
    return {
      draw({ phase, params, width, height }) { draw(ctx, cardModel(params), clamp(phase), width, height); },
      dispose() {},
    };
  },
  text(params, phase) { return onScreenText(params, clamp(phase)); },
};
