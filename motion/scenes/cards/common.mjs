/**
 * Shared helpers for the title / quote / CTA cards (paper-card, iso-card,
 * bubble-card): design-space framing, schema pieces, word wrap and
 * the word-by-word reveal schedule that both draw() and text() read, so what
 * text() reports is exactly what the frame shows.
 */
import { lagged } from '../../core/easing.mjs';

export const W = 1920, H = 1080;
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
/** Progress of phase through the window [a, b], clamped to [0, 1]. */
export const win = (phase, a, b) => clamp((phase - a) / (b - a));

export const HEX = { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' };
// A required text (min > 0) must hold a visible character (the params schema has no minLength).
export const str = (max, min = 0) => ({ type: 'string', maxLength: max, ...(min ? { pattern: '\\S' } : {}) });
/** Copy fields every card accepts. */
export const COPY = {
  headline: str(90, 1), kicker: str(40), attribution: str(60), cta: str(48),
  quote: { type: 'boolean' },
  durationSeconds: { type: 'number', minimum: 2, maximum: 30 },
  seed: { type: 'integer', minimum: 0, maximum: 2147483647 },
};

export const words = s => String(s ?? '').split(/\s+/).filter(Boolean);

/** Every piece of drawing state a card paints with, set to known values, so no draw depends on state left on a shared context. */
export function resetState(g, ink) {
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.filter = 'none';
  g.shadowBlur = 0; g.shadowColor = 'rgba(0,0,0,0)'; g.shadowOffsetX = 0; g.shadowOffsetY = 0;
  g.fillStyle = ink; g.strokeStyle = ink; g.lineWidth = 1; g.lineCap = 'butt'; g.lineJoin = 'miter'; g.miterLimit = 10;
  g.lineDashOffset = 0; g.setLineDash([]); g.font = '20px sans-serif'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.letterSpacing = '0px'; g.direction = 'ltr'; g.imageSmoothingEnabled = true;
}

/** Fits the 1920 × 1080 design into width × height (letterboxed, centred) and clips to it. Call inside save(). */
export function designFrame(g, width, height) {
  const s = Math.min(width / W, height / H);
  g.translate((width - W * s) / 2, (height - H * s) / 2); g.scale(s, s);
  g.beginPath(); g.rect(0, 0, W, H); g.clip();
}

/**
 * Greedy word wrap by measured width (tolerant: the tape and the browser
 * measure differently). Returns lines of { word, index, x, w } plus each
 * line's width; x is relative to the line's left edge.
 */
export function layoutWords(g, list, font, maxW, spacing = 0) {
  g.save(); g.font = font; g.letterSpacing = `${spacing}px`;
  const space = g.measureText(' ').width + spacing, lines = [];
  let cur = null;
  list.forEach((word, index) => {
    const w = g.measureText(word).width + spacing * Math.max(0, [...word].length - 1);
    if (!cur || (cur.items.length && cur.width + space + w > maxW)) { cur = { items: [], width: 0 }; lines.push(cur); }
    const x = cur.items.length ? cur.width + space : 0;
    cur.items.push({ word, index, x, w }); cur.width = x + w;
  });
  g.restore();
  return lines;
}

/** Reveal progress of word i of n across the window [a, b] (0 = hidden). */
export const wordProgress = (phase, [a, b], i, n, easing = 'ease-out', lag = 0.35) => lagged(win(phase, a, b), i, n, lag, easing);

/** The words of `s` that are on screen at `phase` (progress > 0). */
export function shownWords(s, phase, span, easing, lag) {
  const list = words(s);
  return list.filter((_, i) => wordProgress(phase, span, i, list.length, easing, lag) > 0).join(' ');
}

/** Builds text() output from [string, visible] pairs. */
export const joinText = parts => parts.filter(([s, on]) => on && s).map(([s]) => s).join(' ').replace(/\s+/g, ' ').trim().slice(0, 1000);

/** Rounded-rectangle path with quadratic corners (portable to every canvas and to the SVG preview). */
export function roundedRect(g, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r); g.lineTo(x + w, y + h - r);
  g.quadraticCurveTo(x + w, y + h, x + w - r, y + h); g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
}
