/**
 * Shared plumbing for the pixel effects: runs a vendored pixelfx effect to a
 * frame index and paints its low-resolution RGBA buffer onto a scene canvas
 * with nearest-neighbour scaling, in the brand's colours.
 *
 * Time. pixelfx effects either draw straight from t (weather loops: pure) or are
 * simulations stepped by update(dt) (transitions, accents). Simulations are
 * replayed from t = 0 in fixed 1/30 s steps (pixelfx's createFx sub-steps each one
 * at 120 Hz), so the buffer for frame i depends only on (options, i). A Replay
 * keeps the live simulation and steps forward when the next request is later, and
 * starts again from 0 when it is earlier: a memo of a pure function, never state
 * that can change what is drawn. Seek therefore equals step by construction.
 *
 * Colour. Pixel art is drawn in the brand's colours. The effects are given a
 * palette built from the brand, and because some effects keep a few colours of
 * their own (sparks, flames), every pixel is then mapped through the brand ramp
 * before it is painted: its brightness picks a colour on ground → fill → accent →
 * ink, and its alpha is kept. Bright stays bright and dark stays dark, so the
 * effect reads the same, but no hue on screen is anything the brand did not
 * define (tests/motion-scenes.test.mjs draws every effect for two brands).
 *
 * Scaling. Where OffscreenCanvas exists (every browser), blit() puts the mapped
 * buffer into a private canvas and draws it once with nearest-neighbour scaling,
 * which honours globalAlpha and compositing. In Node (the tape tests) it emits one
 * fillRect per run of equal pixels in a row, merging identical consecutive rows;
 * rect edges are rounded to whole device pixels from the source grid, so runs
 * meet exactly. Transparent pixels draw nothing.
 */
import { createFrame, clearFrame, createFx, composite } from '../vendor/pixelfx/src/core/index.js';

export const FPS = 30, STEP = 1 / FPS;
export const seedSchema = { type: 'integer', minimum: 0, maximum: 2147483647 };
const HEX = /^#[0-9a-fA-F]{6}$/;
const isHex = v => typeof v === 'string' && HEX.test(v);

/** The brand ramp a pixel effect is drawn in: dark to bright, from palette T. */
export const brandRamp = T => [T.ground, T.fill, T.accent, T.ink];
/** What style(T) gives every pixel part: the ramp, and the fill as the effect's cover colour. */
export const pixelStyle = T => ({ ramp: brandRamp(T), color: T.fill });

/** Hex ramp stops resampled to n colours (linear in sRGB), dark to bright. */
export function rampColours(stops, n) {
  const rgb = stops.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
  return Array.from({ length: n }, (_, i) => {
    const u = (i / Math.max(1, n - 1)) * (rgb.length - 1), k = Math.min(rgb.length - 2, Math.floor(u)), f = u - k;
    return '#' + rgb[k].map((v, j) => Math.round(v + (rgb[k + 1][j] - v) * f).toString(16).padStart(2, '0')).join('');
  });
}

/** pixelfx options from params: the brand palette and cover colour from style(T), and the seed. */
export function effectOptions(params = {}, extra = {}) {
  const o = { ...extra };
  if (Array.isArray(params.ramp) && params.ramp.length >= 2 && params.ramp.every(isHex)) o.palette = rampColours(params.ramp, 8);
  if (isHex(params.color)) o.color = params.color;
  if (Number.isInteger(params.seed)) o.seed = params.seed;
  return o;
}

const luts = new Map(); // ramp key → Uint8Array(256 × 3): a pure memo
/** Brightness (0–255) → [r, g, b] on the brand ramp. */
export function rampLut(stops) {
  const key = stops.join(',');
  let lut = luts.get(key);
  if (!lut) {
    const cols = rampColours(stops, 256);
    lut = new Uint8Array(256 * 3);
    cols.forEach((h, i) => { lut[i * 3] = parseInt(h.slice(1, 3), 16); lut[i * 3 + 1] = parseInt(h.slice(3, 5), 16); lut[i * 3 + 2] = parseInt(h.slice(5, 7), 16); });
    if (luts.size > 64) luts.clear();
    luts.set(key, lut);
  }
  return lut;
}

/** `src` RGBA mapped onto the brand ramp by brightness, alpha kept, into `out` (same length). */
export function toBrand(src, out, stops) {
  const lut = rampLut(stops);
  for (let i = 0; i < src.length; i += 4) {
    const a = src[i + 3];
    if (!a) { out[i] = out[i + 1] = out[i + 2] = out[i + 3] = 0; continue; }
    const y = Math.min(255, Math.round(0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2])) * 3;
    out[i] = lut[y]; out[i + 1] = lut[y + 1]; out[i + 2] = lut[y + 2]; out[i + 3] = a;
  }
  return out;
}
/** Maps `rgba` for `params.ramp` into the scratch buffer `buf.mapped` and returns it. */
export function branded(rgba, params, buf) {
  if (!buf.mapped || buf.mapped.length !== rgba.length) buf.mapped = new Uint8ClampedArray(rgba.length);
  return toBrand(rgba, buf.mapped, params.ramp);
}

/** A simulated effect, replayed to a frame index. frame(i) returns RGBA bytes (meta.size). */
export class Replay {
  constructor(mod, opts) {
    this.mod = mod; this.opts = opts;
    const [w, h] = mod.meta.size;
    this.w = w; this.h = h; this.frame = createFrame(w, h); this.out = new Uint8ClampedArray(w * h * 4);
    this.fx = null; this.idx = -1; this.drawn = -1;
  }
  rgba(i) {
    if (!this.fx || i < this.idx) {
      const [ox, oy] = this.mod.meta.origin;
      this.fx = createFx(this.mod, { x: ox, y: oy, ...this.opts }); this.idx = 0; this.drawn = -1;
    }
    while (this.idx < i) { this.fx.update(STEP); this.idx++; }
    if (this.drawn !== i) { this.fx.draw(clearFrame(this.frame)); composite(this.frame, this.out, null); this.drawn = i; }
    return this.out;
  }
}

/** A pure effect (draws from t alone) at effect time t. */
export function pureRGBA(mod, opts, t, buf) {
  const [w, h] = mod.meta.size, [ox, oy] = mod.meta.origin;
  buf.frame ??= createFrame(w, h); buf.out ??= new Uint8ClampedArray(w * h * 4);
  const fx = createFx(mod, { x: ox, y: oy, ...opts });
  fx.update(t);
  fx.draw(clearFrame(buf.frame));
  return composite(buf.frame, buf.out, null);
}

const styles = new Map();  // int32 colour → CSS colour (a pure memo)
const scratch = new Map(); // "w x h" → private OffscreenCanvas, fully overwritten on every blit
function styleOf(u) {
  let s = styles.get(u | 0);
  if (s === undefined) {
    const r = u & 255, g = (u >>> 8) & 255, b = (u >>> 16) & 255, a = u >>> 24;
    s = a === 255 ? `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}` : `rgba(${r},${g},${b},${Math.round((a / 255) * 1000) / 1000})`;
    if (styles.size >= 1 << 17) styles.clear();
    styles.set(u | 0, s);
  }
  return s;
}

/** Sets every piece of drawing state blit paints with. Call between save() and restore(). */
export function paintState(ctx, alpha = 1) {
  ctx.globalAlpha = alpha; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
  ctx.shadowBlur = 0; ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.imageSmoothingEnabled = false;
}

/**
 * Paints a w×h RGBA buffer with its top-left at (left, top), each source pixel
 * kx×ky device pixels. Returns the number of fillRect calls.
 */
export function blit(ctx, rgba, w, h, left, top, kx, ky) {
  // Fast path wherever OffscreenCanvas exists (every browser): one putImageData
  // into a private w×h canvas, then one nearest-neighbour drawImage, which,
  // unlike putImageData on ctx itself, honours globalAlpha and compositing.
  // Noisy effects (burn-away embers) would otherwise cost tens of thousands of
  // fillRect calls a frame. Node (the tape tests) has no OffscreenCanvas and
  // keeps the fillRect path.
  if (typeof OffscreenCanvas === 'function' && typeof ImageData === 'function') {
    const key = w + 'x' + h;
    let off = scratch.get(key);
    if (!off) { off = new OffscreenCanvas(w, h); off.getContext('2d', { willReadFrequently: false }); scratch.set(key, off); }
    off.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, w * h * 4), w, h), 0, 0);
    const x0 = Math.round(left), y0 = Math.round(top);
    ctx.drawImage(off, x0, y0, Math.round(left + w * kx) - x0, Math.round(top + h * ky) - y0);
    return 1;
  }
  const px = new Int32Array(rgba.buffer, rgba.byteOffset, w * h);
  const xs = new Int32Array(w + 1), ys = new Int32Array(h + 1);
  for (let c = 0; c <= w; c++) xs[c] = Math.round(left + c * kx);
  for (let r = 0; r <= h; r++) ys[r] = Math.round(top + r * ky);
  let style = null, last = 0, rects = 0, y = 0;
  while (y < h) {
    // rows identical to row y join its band
    const row = y * w;
    let y1 = y + 1;
    band: for (; y1 < h; y1++) { const b = y1 * w; for (let x = 0; x < w; x++) if (px[row + x] !== px[b + x]) break band; }
    const t0 = ys[y], th = ys[y1] - t0;
    for (let x = 0; x < w;) {
      const u = px[row + x];
      let x1 = x + 1;
      while (x1 < w && px[row + x1] === u) x1++;
      if (u >>> 24 && th > 0 && xs[x1] > xs[x]) {
        if (style === null || u !== last) { const s = styleOf(u); if (s !== style) { ctx.fillStyle = s; style = s; } last = u; }
        ctx.fillRect(xs[x], t0, xs[x1] - xs[x], th); rects++;
      }
      x = x1;
    }
    y = y1;
  }
  return rects;
}

export const clamp01 = t => Math.min(1, Math.max(0, t));
