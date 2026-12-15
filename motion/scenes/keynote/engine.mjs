/**
 * Keynote drawing engine: the shared primitives behind the keynote-* scenes
 * (gradient ground, thin-line grid, soft glows, rounded UI panels, one brand
 * accent, light-sweep reveal, scrambled rolling digits, glowing caret).
 *
 * Ported from styles/dark-keynote/demo/engine.js and the small helpers it
 * imports from core/lib.js in Lemo-Opuscar
 * (https://github.com/lemomo-ai/lemo-opuscar), commit
 * 439b98af08b04400f8fd8a8dd19cd773c0c96532.
 * MIT, Copyright (c) 2026 SecondFirst Pty Ltd, trading as LemoLab.
 * Only MIT code was used; no Lemo-Opuscar Markdown guide, font or image.
 *
 * What changed from the original:
 * - No module-level mutable state and no colours of its own. `PAL` and
 *   `setAccent` became `palette(T)`: every colour is mixed from the brand
 *   palette (motion/tokens.mjs) and handed to each primitive on every draw.
 *   The only literals left are white and black, used as light and shadow.
 * - No offscreen canvases (`buf` used document.createElement). `lightReveal`
 *   composited a masked copy of the picture; `lightRevealText` gets the same
 *   look for text in one pass by painting the text with a gradient whose stops
 *   encode the lit/unlit mask, plus the leading-edge glint in 'lighter'.
 * - `bg` no longer resets the transform: it fills the visible rectangle in the
 *   1920×1080 design space that `stage()` maps onto any canvas size.
 * - `letterSpacing` is always assigned instead of feature-tested (reading
 *   drawing state the draw did not set is a shared-context leak).
 * - `scramble` takes a CSS font string and an optional `rolling(i, frame)`
 *   callback so a counter can drive the unlocked digits; Path2D-based helpers
 *   (litShape, sparklePath) and the demo-specific UI props (app icons, file
 *   icons, photos, windows, storage bar, snap grid, perspective strips, the
 *   2.5D camera) were not ported.
 * - Faces come from the brand's tokens (`families(T)`); no font is bundled.
 * - The Lemo `spring`/`back`/`eo` helpers are kept verbatim where the original
 *   motion depends on their exact shape (check pop, digit drop).
 */
export const W = 1920, H = 1080, TAU = Math.PI * 2;

// ── core/lib.js helpers (verbatim) ──
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const seg = (t, a, b) => clamp((t - a) / (b - a));
export const ss = t => { t = clamp(t); return t * t * (3 - 2 * t); };
export const eio = t => { t = clamp(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
export const eo = t => 1 - Math.pow(1 - clamp(t), 3);
export const ei = t => Math.pow(clamp(t), 3);
export const back = (t, s = 1.8) => { t = clamp(t) - 1; return 1 + t * t * ((s + 1) * t + s); };
import { legible, mix } from '../../color.mjs';
export const hash = n => { n = Math.sin(n * 127.1 + 311.7) * 43758.5453; return n - Math.floor(n); };

// ── palette (was PAL + setAccent) ──
/**
 * The engine palette from brand palette T (one ground): surfaces are the ground
 * lifted toward the ink, text is the ink, the accent is the brand accent for
 * that ground, the cool light is the brand fill. Secondary text keeps 4.5:1 on
 * the lightest surface text sits on (surf3).
 */
export function palette(T) {
  const lift = k => mix(T.ground, T.ink, k), light = T.dark ? '255,255,255' : '0,0,0';
  const P = {
    bg0: T.ground, bg1: lift(0.07), surf: lift(0.05), surf2: lift(0.09), surf3: lift(0.13),
    line: `rgba(${light},.09)`, light,
    text: T.ink, dim: T.muted, mute: mix(T.muted, T.ground, 0.3),
    accent: T.accent, cool: T.fill,
  };
  return { ...P, muteText: legible(P.mute, P.surf3, 4.5), dimText: legible(P.dim, P.surf3, 4.5) };
}
/** Faces from the brand palette: ui (body), disp (headline), mono (label). */
export const families = T => ({ ui: T.font.body, disp: T.font.headline, mono: T.font.label });
/** What every keynote scene's style() returns: the engine palette and the faces. */
export const keynoteStyle = T => ({ keynote: palette(T), faces: families(T) });
export const font = (fams, px, wt = 500, fam = 'ui') => `${wt} ${px}px ${fams[fam] ?? fam}`;

export function rgba(hex, a) {
  if (hex.startsWith('rgba')) return hex;
  const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
}
export function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); }

// ── contract plumbing (new) ──
/** Sets every piece of drawing state these primitives paint with, so nothing is inherited from an earlier draw. */
export function resetState(g) {
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.filter = 'none';
  g.shadowBlur = 0; g.shadowColor = 'rgba(0,0,0,0)'; g.shadowOffsetX = 0; g.shadowOffsetY = 0;
  g.fillStyle = '#000000'; g.strokeStyle = '#000000'; g.lineWidth = 1; g.lineCap = 'butt'; g.lineJoin = 'miter'; g.miterLimit = 10;
  g.font = '10px sans-serif'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.letterSpacing = '0px';
  g.setLineDash([]);
}
/** Maps the 1920×1080 design space onto the canvas (uniform fit, centred). Returns the visible rectangle in design units. */
export function stage(g, width, height) {
  const s = Math.min(width / W, height / H), ox = (width - W * s) / 2, oy = (height - H * s) / 2;
  g.translate(ox, oy); g.scale(s, s);
  return { x: -ox / s, y: -oy / s, w: width / s, h: height / s };
}
/** Scene seconds at `phase`. A choreography longer than `durationSeconds` is compressed to fit, so phase 1 is always the settled frame. */
export const sceneTime = (phase, durationSeconds, choreographySeconds) => clamp(phase) * Math.max(durationSeconds, choreographySeconds);
/** Greedy word wrap by measured width, at most `maxLines` lines (the last line keeps the overflow). */
export function wrap(g, text, maxWidth, maxLines = 2) {
  const words = String(text).split(/\s+/).filter(Boolean), lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && g.measureText(next).width > maxWidth && lines.length < maxLines - 1) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

// ── background / grid / glow ──
/** Gradient ground + cool light patch (the brand fill). o.lift brightens the top, o.cool cool-light strength, o.dark overall darkening 0..1 */
export function bg(g, P, view, o = {}) {
  const { lift = 1, cool = 1, dark = 0, cx = W * 0.5, cy = H * 0.34 } = o;
  g.save();
  g.fillStyle = P.bg0; g.fillRect(view.x, view.y, view.w, view.h);
  const gr = g.createRadialGradient(cx, cy, 0, cx, cy, W * 0.75);
  gr.addColorStop(0, rgba(P.bg1, 0.95 * lift)); gr.addColorStop(1, rgba(P.bg0, 0));
  g.fillStyle = gr; g.fillRect(view.x, view.y, view.w, view.h);
  if (cool > 0) glow(g, W * 0.78, H * 0.12, 900, P.cool, 0.08 * cool);
  if (dark > 0) { g.fillStyle = `rgba(0,0,0,${dark})`; g.fillRect(view.x, view.y, view.w, view.h); }
  g.restore();
}
/** Soft radial glow */
export function glow(g, x, y, r, color, a) {
  if (a <= 0 || r <= 0) return;
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, rgba(color, a)); gr.addColorStop(0.45, rgba(color, a * 0.35)); gr.addColorStop(1, rgba(color, 0));
  g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
}
/** Thin-line grid: ox/oy/scale make it follow a push-in. module in world units */
export function grid(g, o = {}) {
  const { ox = 0, oy = 0, scale = 1, module = 48, alpha = 1, major = 4, rect = [0, 0, W, H], color = '255,255,255' } = o;
  const step = module * scale; if (step < 4 || alpha <= 0) return;
  const [rx, ry, rw, rh] = rect;
  g.save(); g.beginPath(); g.rect(rx, ry, rw, rh); g.clip(); g.lineWidth = 1;
  const i0 = Math.floor((rx - ox) / step), i1 = Math.ceil((rx + rw - ox) / step);
  const j0 = Math.floor((ry - oy) / step), j1 = Math.ceil((ry + rh - oy) / step);
  for (let pass = 0; pass < 2; pass++) {
    g.strokeStyle = `rgba(${color},${(pass ? 0.06 : 0.032) * alpha})`; g.beginPath();
    for (let i = i0; i <= i1; i++) { if ((i % major === 0) !== !!pass) continue; const x = Math.round(ox + i * step) + 0.5; g.moveTo(x, ry); g.lineTo(x, ry + rh); }
    for (let j = j0; j <= j1; j++) { if ((j % major === 0) !== !!pass) continue; const y = Math.round(oy + j * step) + 0.5; g.moveTo(rx, y); g.lineTo(rx + rw, y); }
    g.stroke();
  }
  g.restore();
}
export function vignette(g, view, a = 0.55) {
  const gr = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 1.05);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(0,0,0,${a})`);
  g.fillStyle = gr; g.fillRect(view.x, view.y, view.w, view.h);
}

// ── panels ──
/** Rounded UI panel: soft shadow + top-lit gradient + 1px stroke + inner highlight on the top edge. o.cheap uses a cheap shadow */
export function panel(g, P, x, y, w, h, o = {}) {
  const { r = 14, fill = P.surf, fill2 = null, stroke = P.line, shadow = 1, cheap = false, hi = 1, alpha = 1 } = o;
  g.save(); g.globalAlpha *= alpha;
  if (shadow > 0) {
    if (cheap) { g.fillStyle = `rgba(0,0,0,${0.35 * shadow})`; rr(g, x + 2, y + h * 0.06 + 4, w, h, r); g.fill(); }
    else { g.shadowColor = `rgba(0,0,0,${0.55 * shadow})`; g.shadowBlur = Math.min(90, 18 + h * 0.18); g.shadowOffsetY = Math.min(40, 6 + h * 0.06); g.fillStyle = fill; rr(g, x, y, w, h, r); g.fill(); g.shadowColor = 'transparent'; }
  }
  const gr = g.createLinearGradient(0, y, 0, y + h);
  gr.addColorStop(0, fill2 || mix(fill, P.text, 0.06)); gr.addColorStop(Math.min(1, 60 / Math.max(h, 1)), fill); gr.addColorStop(1, fill);
  g.fillStyle = gr; rr(g, x, y, w, h, r); g.fill();
  g.lineWidth = 1; g.strokeStyle = stroke; rr(g, x + 0.5, y + 0.5, w - 1, h - 1, r); g.stroke();
  if (hi > 0) { g.strokeStyle = `rgba(${P.light},${0.07 * hi})`; g.beginPath(); g.moveTo(x + r, y + 1.5); g.lineTo(x + w - r, y + 1.5); g.stroke(); }
  g.restore();
}
/** Accent check badge that pops in with an overshoot (from the demo's sidebar checks). ca 0..1 */
export function check(g, P, x, y, ca, r = 11) {
  if (ca <= 0) return;
  const s = back(ca, 2.2);
  g.save(); g.translate(x, y); g.scale(s, s);
  g.fillStyle = P.accent; g.shadowColor = rgba(P.accent, 0.7); g.shadowBlur = 12; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill(); g.shadowColor = 'transparent';
  const k = r / 11;
  g.strokeStyle = P.bg0; g.lineWidth = 2.6 * k; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(-5 * k, 0); g.lineTo(-1.5 * k, 4 * k); g.lineTo(5 * k, -4 * k); g.stroke();
  g.restore();
}

// ── caret ──
/** Caret: centre anchor. o.sx/o.sy squash and stretch, o.on brightness (blink), o.glow glow multiplier */
export function caret(g, P, x, y, h, o = {}) {
  const { sx = 1, sy = 1, on = 1, glow: gl = 1, color = P.accent, alpha = 1, wr = 1 / 14 } = o;
  if (on <= 0.001 || alpha <= 0) return;
  const w = Math.max(2, h * wr) * sx, hh = h * sy;
  g.save(); g.globalAlpha *= alpha * on;
  if (gl > 0) { glow(g, x, y, hh * 0.9 * gl, color, 0.22 * gl); g.shadowColor = rgba(color, 0.9); g.shadowBlur = hh * 0.22 * gl; }
  g.fillStyle = color; rr(g, x - w / 2, y - hh / 2, w, hh, Math.min(w / 2, 4 + h * 0.01)); g.fill();
  g.shadowColor = 'transparent'; g.restore();
}

// ── light-sweep reveal ──
/**
 * Light-sweep reveal for lines of text (adapted from lightReveal). p 0..1 light-band position over the
 * box (dx,dy,dw,dh): where the light has swept the text is lit and stays lit, a narrow highlight rides
 * the leading edge, unswept text keeps only the base brightness. `drawText(fillStyle)` paints the text.
 */
export function lightRevealText(g, color, dx, dy, dw, dh, p, drawText, o = {}) {
  const { base = 0.07, angle = 0.62, soft = 260, band = 90, glint = 0.5, keep = 1 } = o;
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const L = Math.abs(dw * ca) + Math.abs(dh * sa);
  const front = -soft + p * (L + soft * 2);
  const cx = dx + dw / 2, cy = dy + dh / 2;
  const p0 = [cx - ca * L / 2, cy - sa * L / 2], at = d => [p0[0] + ca * d, p0[1] + sa * d];
  // Base layer + lit layer (src × mask) composited source-over = one gradient: alpha base + (1 − base)·mask
  const lit = base + (1 - base) * keep;
  const A = at(front - soft), B = at(front);
  const gr = g.createLinearGradient(A[0], A[1], B[0], B[1]);
  gr.addColorStop(0, rgba(color, lit)); gr.addColorStop(1, rgba(color, base));
  g.save(); drawText(gr); g.restore();
  // Leading-edge highlight: only where the text has pixels
  if (glint > 0 && p > 0 && p < 1) {
    const A2 = at(front - band * 1.6), B2 = at(front + band * 0.4);
    const g2 = g.createLinearGradient(A2[0], A2[1], B2[0], B2[1]);
    g2.addColorStop(0, 'rgba(255,255,255,0)'); g2.addColorStop(0.7, `rgba(255,255,255,${glint})`); g2.addColorStop(1, 'rgba(255,255,255,0)');
    g.save(); g.globalCompositeOperation = 'lighter'; drawText(g2); g.restore();
  }
}
/** The slanted light band that crosses the background in sync with a sweep (from the product reveal). */
export function sweepBand(g, P, t, reveal) {
  if (!(t > reveal - 0.2 && t < reveal + 2.4)) return;
  const x = lerp(-600, W + 600, eio(clamp((t - reveal + 0.1) / 1.9)));
  g.save(); g.globalCompositeOperation = 'lighter'; g.translate(x, H / 2); g.rotate(0.62);
  const gr = g.createLinearGradient(-300, 0, 300, 0); gr.addColorStop(0, `rgba(${P.light},0)`); gr.addColorStop(0.5, `rgba(${P.light},.045)`); gr.addColorStop(1, `rgba(${P.light},0)`);
  g.fillStyle = gr; g.fillRect(-300, -1400, 600, 2800); g.restore();
}

// ── scrambled rolling digits ──
const GLYPH = '0123456789#%/*+=<>?$&@ABCDEFXZ';
/** Width of `text` with per-character tracking (em fraction), as scramble lays it out. */
export function trackedWidth(g, text, fontStr, tracking, px) {
  g.font = fontStr;
  return [...text].reduce((a, c) => a + g.measureText(c).width + tracking * px, 0) - tracking * px;
}
/**
 * Scramble that rolls into the answer: each character of text has its own lock time locks[i] (seconds).
 * Before locking a digit jumps at `fps` (with a vertical motion-blur trail); on locking it drops into place.
 * Non-digits appear when they lock. (x,y) is the left end of the baseline. o.rolling(i, frame) may supply
 * the unlocked character (default: a scrambled glyph).
 */
export function scramble(g, text, x, y, t, locks, o = {}) {
  const { px = 200, font: fontStr, color, colorOf = null, tracking = -0.04, start = -1e9, fps = 24, rolling = null } = o;
  g.save(); g.font = fontStr; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  const chars = [...text], tw = chars.map(c => g.measureText(c).width);
  const adv = tw.map(w => w + tracking * px), total = adv.reduce((a, b) => a + b, 0) - tracking * px;
  let cx = x;
  const f = Math.floor(t * fps);
  chars.forEach((ch, i) => {
    const lk = locks[i] ?? locks[locks.length - 1], col = colorOf ? colorOf(i) : color;
    if (t < start) { cx += adv[i]; return; }
    const isDigit = /[0-9]/.test(ch);
    if (t < lk && isDigit) {
      const gch = rolling ? rolling(i, f) : GLYPH[Math.floor(hash(f * 13.7 + i * 91.3) * GLYPH.length)];
      g.fillStyle = col;
      for (let k = 0; k < 3; k++) { g.globalAlpha = [0.85, 0.3, 0.14][k]; g.fillText(gch, cx + (tw[i] - g.measureText(gch).width) / 2, y - k * px * 0.09); }
      g.globalAlpha = 1;
    } else if (t >= lk) {
      const d = t - lk, dy = d < 0.3 ? -px * 0.12 * Math.exp(-d * 14) * Math.cos(d * 40) : 0;
      g.fillStyle = col; g.globalAlpha = clamp(d * 30 + 0.4); g.fillText(ch, cx, y + dy); g.globalAlpha = 1;
    }
    cx += adv[i];
  });
  g.restore();
  return total;
}
