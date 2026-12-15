/**
 * Reveal transitions. Same conventions as camera-transitions.mjs: composites
 * are pure functions of progress in the closed vocabulary { opacity, x, y,
 * scale, rotate?, clip? }; inset clips are fractions of the frame; continuity
 * holds at 0 and 1.
 *
 *   clip-wipe   — the incoming scene is revealed by an inset clip whose edge
 *                 travels across the frame in `direction`. Nothing fades. An
 *                 overlay draws a thin line in the brand's accent on the wipe
 *                 front (`edgeWidth` 0 turns it off).
 *   light-sweep — a soft, angled band of light crosses the frame (through
 *                 black, for dark product shots). The scenes swap while the
 *                 band is at its brightest, in the middle of the frame, under a
 *                 short full-frame bloom: by an opacity step (`swap: 'step'`) or
 *                 a short cross-fade of `fade` of the transition (`swap: 'fade'`).
 *                 The light is white, or the brand's ink with `light: 'ink'`.
 */
import { ease, smootherstep, easeInOutSine } from '../core/easing.mjs';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const finite = (v, d = 0) => (Number.isFinite(v) ? v : d);
const layer = (opacity, extra = {}) => ({ opacity, x: 0, y: 0, scale: 1, rotate: 0, ...extra });

/** Curves the wipe front may follow: monotone and inside [0, 1], so the edge never backs up. */
export const WIPE_CURVES = Object.freeze(['linear', 'smooth', 'ease-in-out', 'ease-out', 'rush-from', 'slow-into']);
const WIPE_DIRECTIONS = ['left', 'right', 'up', 'down'];

/** Where the wipe front is, as the revealed fraction k ∈ [0, 1] of the frame. */
export function wipeFront(progress, params = {}) {
  const p = clamp(finite(progress));
  if (p === 0 || p === 1) return p;
  return clamp(ease(WIPE_CURVES.includes(params.curve) ? params.curve : 'ease-in-out', p));
}
/**
 * The incoming scene's inset clip. `direction` is the way the front travels:
 * 'left' sweeps from the right edge to the left, so the revealed part sits on
 * the right of the front.
 */
function wipeClip(k, direction) {
  const r = 1 - k, clip = { kind: 'inset', top: 0, right: 0, bottom: 0, left: 0 };
  clip[{ left: 'left', right: 'right', up: 'top', down: 'bottom' }[direction] ?? 'left'] = r;
  return clip;
}

// One schema per transition, shared with its overlay: GFX.transition passes the transition's params to both.
const WIPE_PARAMS = {
  type: 'object', additionalProperties: false,
  properties: { direction: { enum: WIPE_DIRECTIONS }, curve: { enum: [...WIPE_CURVES] }, edgeWidth: { type: 'number', minimum: 0, maximum: 0.02 } },
};

const edgeOverlay = {
  id: 'clip-wipe-edge',
  title: 'Clip wipe (edge)', summary: 'The accent line on a clip wipe\'s front.',
  context: '2d', fit: 'fill', ground: 'stage',
  params: WIPE_PARAMS,
  example: { direction: 'left', curve: 'ease-in-out', edgeWidth: 0.006 },
  style: T => ({ edgeColor: T.fill }),
  init(ctx) {
    return {
      draw({ phase, params, width, height }) {
        const p = clamp(finite(phase)), w = clamp(finite(params?.edgeWidth, 0.006), 0, 0.02);
        if (p <= 0 || p >= 1 || w === 0) return;  // continuity: nothing at the ends
        const k = wipeFront(p, params), dir = WIPE_DIRECTIONS.includes(params?.direction) ? params.direction : 'left';
        const horizontal = dir === 'left' || dir === 'right', along = horizontal ? width : height, thick = Math.max(1, w * Math.min(width, height));
        // Position of the front in px along the travel axis.
        const front = dir === 'left' || dir === 'up' ? (1 - k) * along : k * along;
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none'; ctx.shadowBlur = 0; ctx.shadowColor = 'rgba(0,0,0,0)';
        ctx.fillStyle = params.edgeColor;
        if (horizontal) ctx.fillRect(front - thick / 2, 0, thick, height); else ctx.fillRect(0, front - thick / 2, width, thick);
        ctx.restore();
      },
      dispose() {},
    };
  },
  text: () => '',
};

export const clipWipe = {
  id: 'clip-wipe',
  title: 'Clip wipe', summary: 'A hard-edged wipe reveals the next scene, with a thin accent line on the front.',
  params: WIPE_PARAMS,
  example: edgeOverlay.example,
  style: edgeOverlay.style,
  composite(progress, params = {}) {
    const p = clamp(finite(progress)), k = wipeFront(p, params);
    // A hard reveal: the incoming scene is fully opaque inside the clip from the first frame; the outgoing stays put underneath.
    return {
      outgoing: layer(p < 1 ? 1 : 0),
      // At the end the incoming layer is plain, with no clip (the wipe already shows all of it).
      incoming: p >= 1 ? layer(1) : layer(p > 0 ? 1 : 0, { clip: wipeClip(k, params.direction) }),
      order: 'incoming-over',
    };
  },
  overlay: edgeOverlay,
};

/** Light-sweep envelope: 0 at the ends, 1 when the band crosses the frame centre (p = 0.5). */
export const sweepBrightness = p => { p = clamp(finite(p)); return Math.sin(Math.PI * p) ** 2; };
/** Bloom: a narrow full-frame wash centred on p = 0.5 that covers the swap. */
const bloomAt = (p, width = 0.12) => { const d = Math.abs(clamp(finite(p)) - 0.5) / width; return d >= 1 ? 0 : smootherstep(1 - d); };

const SWEEP_PARAMS = {
  type: 'object', additionalProperties: false,
  properties: {
    angle: { type: 'number', minimum: -45, maximum: 45 }, width: { type: 'number', minimum: 0.05, maximum: 0.6 }, light: { enum: ['white', 'ink'] },
    intensity: { type: 'number', minimum: 0, maximum: 1 }, bloom: { type: 'number', minimum: 0, maximum: 1 },
    direction: { enum: ['left', 'right'] }, swap: { enum: ['step', 'fade'] }, fade: { type: 'number', minimum: 0.02, maximum: 0.3 },
  },
};

const sweepOverlay = {
  id: 'light-sweep-band',
  title: 'Light sweep (band)', summary: 'The band of light and bloom over a light sweep.',
  context: '2d', fit: 'fill', ground: 'stage',
  params: SWEEP_PARAMS,
  example: { angle: 20, width: 0.22, light: 'white', intensity: 0.85, bloom: 0.5, direction: 'right', swap: 'step', fade: 0.1 },
  style: (T, params = {}) => ({ color: params.light === 'ink' ? T.ink : '#ffffff' }),
  init(ctx) {
    return {
      draw({ phase, params, width, height }) {
        const p = clamp(finite(phase));
        if (p <= 0 || p >= 1) return;  // continuity: nothing at the ends
        const a = (clamp(finite(params?.angle, 20), -45, 45) * Math.PI) / 180, bw = clamp(finite(params?.width, 0.22), 0.05, 0.6) * width;
        const I = clamp(finite(params?.intensity, 0.85)), env = sweepBrightness(p), color = typeof params?.color === 'string' ? params.color : '#ffffff'; // light, not colour
        const dir = params?.direction === 'left' ? -1 : 1;
        // The band starts and ends fully off frame: half its width plus the slant over half the height.
        const ext = bw / 2 + (height / 2) * Math.abs(Math.tan(a)) + 2, u = easeInOutSine(p);
        const cx = width / 2 + dir * (u - 0.5) * (width + 2 * ext), cy = height / 2, reach = Math.hypot(width, height);
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = 'screen'; ctx.filter = 'none'; ctx.shadowBlur = 0; ctx.shadowColor = 'rgba(0,0,0,0)';
        ctx.translate(cx, cy); ctx.rotate(a);
        const g = ctx.createLinearGradient(-bw / 2, 0, bw / 2, 0);
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, color); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalAlpha = clamp(I * env);
        ctx.fillStyle = g;
        ctx.fillRect(-bw / 2, -reach, bw, 2 * reach);
        const bloom = clamp(finite(params?.bloom, 0.5)) * bloomAt(p);
        if (bloom > 0) {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalAlpha = clamp(bloom * I);
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, width, height);
        }
        ctx.restore();
      },
      dispose() {},
    };
  },
  text: () => '',
};

export const lightSweep = {
  id: 'light-sweep',
  title: 'Light sweep', summary: 'A soft band of light crosses the frame; the scenes swap under its brightest moment.',
  params: SWEEP_PARAMS,
  example: sweepOverlay.example,
  style: sweepOverlay.style,
  composite(progress, params = {}) {
    const p = clamp(finite(progress));
    let k;
    if (p === 0 || p === 1) k = p;
    else if (params.swap === 'fade') { const h = clamp(finite(params.fade, 0.1), 0.02, 0.3) / 2; k = smootherstep(clamp((p - (0.5 - h)) / (2 * h))); }
    else k = p >= 0.5 ? 1 : 0;  // the step lands under the band's peak and the bloom
    return { outgoing: layer(1 - k), incoming: layer(k), order: 'incoming-over' };
  },
  overlay: sweepOverlay,
};

export default [clipWipe, lightSweep];
