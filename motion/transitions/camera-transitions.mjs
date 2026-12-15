/**
 * Camera transitions: each is a pure function of progress → two layer
 * composites in the closed vocabulary { opacity, x, y, scale, rotate?, clip? }.
 * x and y are fractions of the frame (x = −1 is one frame width to the left),
 * scale is about the frame centre, clip circles are fractions of the frame.
 * Continuity: at 0 the outgoing scene shows unchanged and the incoming is
 * invisible; at 1 the reverse.
 *
 *   whip-pan     — both scenes slide past on a quint in-out curve; an overlay
 *                  paints directional speed streaks whose length and opacity
 *                  follow the pan's speed (white light, `streaks: 0` for none).
 *   push-through — the camera pushes through the outgoing scene (it grows past
 *                  the lens and fades) into the incoming.
 *   portal       — the incoming scene opens through a growing circle from a
 *                  focus point.
 */
import { easeInOutQuint, easeInOutCubic, easeOutCubic, smootherstep, mulberry32 } from '../core/easing.mjs';
import { whipSpeed } from '../core/camera.mjs';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const finite = (v, d = 0) => (Number.isFinite(v) ? v : d);
const ramp = (p, a, b) => smootherstep(clamp((p - a) / (b - a)));
const DIRS = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
const layer = (opacity, x = 0, y = 0, scale = 1, extra = {}) => ({ opacity, x: x || 0, y: y || 0, scale, rotate: 0, ...extra });

// One schema for the whip pan and its streak overlay: GFX.transition passes the transition's params to both.
const WHIP_PARAMS = { type: 'object', additionalProperties: false, properties: { direction: { enum: Object.keys(DIRS) }, streaks: { type: 'integer', minimum: 0, maximum: 48 }, seed: { type: 'integer', minimum: 0, maximum: 2147483647 } } };

const streaks = {
  id: 'whip-pan-streaks',
  title: 'Whip pan (streaks)', summary: 'Speed streaks over a whip pan.',
  context: '2d', fit: 'fill', ground: 'stage',
  params: WHIP_PARAMS,
  example: { direction: 'left', streaks: 18, seed: 7 },
  style: () => ({}),
  init(ctx) {
    return {
      draw({ phase, params, width, height }) {
        const speed = whipSpeed(phase);
        if (!(speed > 0.02) || params?.streaks === 0) return;  // nothing at the ends
        const [dx, dy] = DIRS[params?.direction] ?? DIRS.left, horizontal = dx !== 0;
        const n = clamp(Math.floor(finite(params?.streaks, 18)), 1, 48), rand = mulberry32(finite(params?.seed, 7));
        const along = horizontal ? width : height, across = horizontal ? height : width;
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none'; ctx.shadowBlur = 0; ctx.shadowColor = 'rgba(0,0,0,0)';
        ctx.fillStyle = '#ffffff'; // light, not colour
        for (let i = 0; i < n; i++) {
          const pos = rand() * across, thick = across * (0.002 + rand() * 0.006), len = along * (0.15 + rand() * 0.45) * speed;
          const start = (rand() * 1.4 - 0.2) * along - (horizontal ? dx : dy) * phase * along * 0.6;
          ctx.globalAlpha = clamp(speed * (0.12 + rand() * 0.28));
          if (horizontal) ctx.fillRect(start, pos, len, thick); else ctx.fillRect(pos, start, thick, len);
        }
        ctx.restore();
      },
      dispose() {},
    };
  },
  text: () => '',
};

export const whipPan = {
  id: 'whip-pan',
  title: 'Whip pan', summary: 'A fast pan: both scenes slide past, blurred by speed streaks, fastest in the middle.',
  params: WHIP_PARAMS,
  example: streaks.example,
  composite(progress, params = {}) {
    const p = clamp(finite(progress)), [dx, dy] = DIRS[params.direction] ?? DIRS.left, u = easeInOutQuint(p);
    // Speed-scaled motion: displacement follows the quint curve, so the frames are nearly still at the ends and fastest mid-pan.
    return {
      outgoing: layer(1 - ramp(p, 0.8, 1), dx * u, dy * u),
      incoming: layer(ramp(p, 0, 0.2), -dx * (1 - u), -dy * (1 - u)),
      order: 'incoming-over',
    };
  },
  overlay: streaks,
};

export const pushThrough = {
  id: 'push-through',
  title: 'Push through', summary: 'The camera pushes through the outgoing scene into the one behind it.',
  params: { type: 'object', additionalProperties: false, properties: { focus: { type: 'object', additionalProperties: false, properties: { x: { type: 'number', minimum: 0, maximum: 1 }, y: { type: 'number', minimum: 0, maximum: 1 } } }, depth: { type: 'number', minimum: 1.2, maximum: 6 } } },
  example: { focus: { x: 0.5, y: 0.5 }, depth: 3 },
  composite(progress, params = {}) {
    const p = clamp(finite(progress)), depth = clamp(finite(params.depth, 3), 1.2, 6);
    const fx = clamp(finite(params.focus?.x, 0.5)) - 0.5, fy = clamp(finite(params.focus?.y, 0.5)) - 0.5;
    // Outgoing: zoom about the focus point (scale s about the centre, shifted so the focus stays put).
    // The incoming scene lies behind it: it grows from 0.75 to 1 and is mostly there before the outgoing has gone.
    const so = depth ** easeInOutCubic(p), inScale = p >= 1 ? 1 : 0.75 + 0.25 * easeOutCubic(clamp(p / 0.8));
    return {
      outgoing: layer(1 - ramp(p, 0.3, 0.75), -(so - 1) * fx, -(so - 1) * fy, so),
      incoming: layer(ramp(p, 0.3, 0.7), -(inScale - 1) * fx, -(inScale - 1) * fy, inScale),
      order: 'outgoing-over',
    };
  },
};

export const portal = {
  id: 'portal',
  title: 'Portal', summary: 'The next scene opens through a growing circle from a focus point.',
  params: { type: 'object', additionalProperties: false, properties: { focus: { type: 'object', additionalProperties: false, properties: { x: { type: 'number', minimum: 0, maximum: 1 }, y: { type: 'number', minimum: 0, maximum: 1 } } } } },
  example: { focus: { x: 0.62, y: 0.45 } },
  composite(progress, params = {}) {
    const p = clamp(finite(progress)), cx = clamp(finite(params.focus?.x, 0.5)), cy = clamp(finite(params.focus?.y, 0.5));
    const full = Math.hypot(Math.max(cx, 1 - cx), Math.max(cy, 1 - cy)), k = easeInOutCubic(p);
    const r = p >= 1 ? full : full * k;
    const s = p >= 1 ? 1 : 1 + 0.08 * (1 - k);
    // At the end the incoming layer is plain, with no clip: the circle already covers
    // the frame, so nothing visible changes, and the scene is left exactly as it was.
    if (p >= 1) return { outgoing: layer(0, 0, 0, 1), incoming: layer(1, 0, 0, 1), order: 'incoming-over' };
    return {
      outgoing: layer(1 - ramp(p, 0.9, 1), 0, 0, 1 + 0.04 * k),
      incoming: { ...layer(ramp(p, 0, 0.06), -(s - 1) * (cx - 0.5), -(s - 1) * (cy - 0.5), s), clip: { kind: 'circle', cx, cy, r } },
      order: 'incoming-over',
    };
  },
};

export default [whipPan, pushThrough, portal];
