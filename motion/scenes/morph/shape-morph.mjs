/**
 * shape-morph: one vector shape (the brand's own mark or an icon, given as
 * SVG path data) turns smoothly into another.
 *
 * Port of Manim's Transform (manim/animation/transform.py: Transform.begin,
 * interpolate_submobject, path_arc / path_func) on top of
 * VMobject.align_points and the path functions in core/bezier.mjs:
 * both shapes are aligned to the same subpath and curve counts, then every
 * control point travels along the chosen path function. Fill and stroke
 * colours interpolate too (Manim's VMobject.interpolate_color), between two of
 * the brand's palette roles (ink, accent, muted, …). Manim Community
 * v0.22.1 (https://github.com/ManimCommunity/manim), MIT licence:
 *     Copyright (c) 2018 3Blue1Brown LLC
 *     Copyright (c) 2024, the Manim Community Developers
 * Full licence text: motion/NOTICE.md.
 *
 * Pure and seekable: the parsed and aligned geometry is memoised by the
 * from/to path data only, so a jump and a step draw the same frame.
 */
import { alignShapes, morphShape, straightPath, pathAlongArc } from '../../core/bezier.mjs';
import { parsePath, parseViewBox } from '../../core/svgpath.mjs';
import { ease, easingNames, squish } from '../../core/easing.mjs';

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
/** The palette roles a shape may be painted in: colours always come from the brand. */
export const ROLES = Object.freeze(['ink', 'accent', 'fill', 'muted', 'second', 'rule']);
// A role, or "none"; `fillTo` / `strokeTo` give the role the shape ends on (a colour morph).
const colorSchema = { enum: [...ROLES, 'none'] }, endColorSchema = { enum: ROLES };
/** The palette's colours by role, for style(). */
export const roleColors = (T) => ({ ink: T.ink, accent: T.accent, fill: T.fill, muted: T.muted, second: T.second, rule: T.rule });
/** A role (or "none") as the colour value colorAt reads; `to` makes it a pair that interpolates. */
export const rolePair = (colors, from, to) => {
  const c = (r) => (r === 'none' ? 'none' : colors?.[r]);
  return to === undefined ? c(from) : [c(from), c(to)];
};

/** Maps viewBox coordinates onto the frame: centred, uniformly scaled to `fill` of the smaller side. */
export function fitViewBox(viewBox, width, height, fill = 0.7) {
  const [minX, minY, w, h] = viewBox, scale = Math.min((width * fill) / w, (height * fill) / h);
  const ox = (width - w * scale) / 2 - minX * scale, oy = (height - h * scale) / 2 - minY * scale;
  return { scale, map: ([x, y]) => [ox + x * scale, oy + y * scale] };
}

/** Adds a shape to the current canvas path; subpaths that end on their start are closed. */
export function traceShape(ctx, shape, map) {
  for (const sp of shape) {
    if (!sp.length) continue;
    const s = map(sp[0][0]);
    ctx.moveTo(s[0], s[1]);
    for (const [, h1, h2, p] of sp) { const a = map(h1), b = map(h2), c = map(p); ctx.bezierCurveTo(a[0], a[1], b[0], b[1], c[0], c[1]); }
    const end = sp[sp.length - 1][3], start = sp[0][0];
    if (Math.abs(end[0] - start[0]) < 1e-9 && Math.abs(end[1] - start[1]) < 1e-9) ctx.closePath();
  }
}

/** A colour param: '#rrggbb', 'none', or a [from, to] pair that interpolates. Returns a function of alpha. */
export function colorAt(value, fallback) {
  const v = value ?? fallback;
  if (v === 'none') return () => null;
  if (typeof v === 'string' && HEX_RE.test(v)) return () => v.toLowerCase();
  if (Array.isArray(v) && v.length === 2 && v.every(c => typeof c === 'string' && HEX_RE.test(c))) {
    const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), a = rgb(v[0]), b = rgb(v[1]);
    return t => (t <= 0 ? v[0].toLowerCase() : t >= 1 ? v[1].toLowerCase() : `#${a.map((x, i) => Math.round(x + (b[i] - x) * t).toString(16).padStart(2, '0')).join('')}`);
  }
  throw Error(`Colour refused: use "#rrggbb", "none" or a pair ["#rrggbb", "#rrggbb"], not ${JSON.stringify(v)}.`);
}

/** Resets every piece of drawing state a paint reads, so nothing leaks in from an earlier draw. */
export function resetState(ctx) {
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none'; ctx.shadowBlur = 0; ctx.shadowColor = 'rgba(0,0,0,0)';
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.miterLimit = 10;
}

const PATHS = ['straight', 'arc', 'clockwise', 'counterclockwise'];
function pathFunction(kind = 'straight', arcAngle = 90) {
  if (!PATHS.includes(kind)) throw Error(`path refused: choose one of ${PATHS.join(', ')}.`);
  if (!Number.isFinite(arcAngle) || Math.abs(arcAngle) > 360) throw Error('arcAngle refused: give degrees between -360 and 360.');
  if (kind === 'straight') return straightPath();
  if (kind === 'clockwise') return pathAlongArc(Math.PI);  // y points down on screen, so +π turns clockwise
  if (kind === 'counterclockwise') return pathAlongArc(-Math.PI);
  return pathAlongArc((arcAngle * Math.PI) / 180);
}

const HOLD = [0.1, 0.9];  // the shape rests a moment before and after the morph
const progress = (params, phase) => squish(t => ease(params.easing ?? 'smooth', t), HOLD[0], HOLD[1])(phase);

export default {
  id: 'shape-morph',
  title: 'Shape morph',
  summary: 'One vector shape (a mark or an icon) turns smoothly into another, its colour moving between two palette roles.',
  context: '2d',
  fit: 'fill',
  ground: 'stage',
  params: {
    type: 'object', additionalProperties: false, required: ['from', 'to', 'viewBox'],
    properties: {
      from: { type: 'string', maxLength: 20000 },
      to: { type: 'string', maxLength: 20000 },
      viewBox: { type: 'string', maxLength: 200, pattern: '^\\s*-?[\\d.]+([ ,]+-?[\\d.]+){3}\\s*$' },
      fill: colorSchema, fillTo: endColorSchema,
      stroke: colorSchema, strokeTo: endColorSchema,
      strokeWidth: { type: 'number', minimum: 0, maximum: 1000 },
      path: { enum: PATHS },
      arcAngle: { type: 'number', minimum: -360, maximum: 360 },
      easing: { enum: easingNames },
      label: { type: 'string', maxLength: 200 },
    },
  },
  example: {
    from: 'M12 2 A10 10 0 1 1 11.99 2 Z',
    to: 'M3 3 H21 V21 H3 Z',
    viewBox: '0 0 24 24', fill: 'fill', fillTo: 'ink', stroke: 'none', path: 'arc', arcAngle: 90, easing: 'smooth',
    label: 'A circle becomes a square',
  },
  style: (T) => ({ colors: roleColors(T) }),
  events: () => [{ name: 'start', phase: HOLD[0] }, { name: 'done', phase: HOLD[1] }],
  init(ctx) {
    let memo = null;
    const geometry = params => {
      const key = `${params.from}\u0000${params.to}`;
      if (!memo || memo.key !== key) memo = { key, aligned: alignShapes(parsePath(params.from), parsePath(params.to)) };
      return memo.aligned;
    };
    return {
      draw({ phase, params, width, height }) {
        const [a, b] = geometry(params), viewBox = parseViewBox(params.viewBox);
        const alpha = progress(params, phase), shape = morphShape(a, b, alpha, pathFunction(params.path, params.arcAngle ?? 90));
        const fill = colorAt(rolePair(params.colors, params.fill ?? 'ink', params.fillTo), 'none')(alpha), stroke = colorAt(rolePair(params.colors, params.stroke ?? 'none', params.strokeTo), 'none')(alpha);
        const { scale, map } = fitViewBox(viewBox, width, height);
        const lineWidth = (params.strokeWidth ?? Math.max(viewBox[2], viewBox[3]) / 100) * scale;
        ctx.save();
        resetState(ctx);
        ctx.beginPath();
        traceShape(ctx, shape, map);
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
        if (stroke && lineWidth > 0) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
        ctx.restore();
      },
      dispose() { memo = null; },
    };
  },
  text(params) { return params.label ?? ''; },
};
