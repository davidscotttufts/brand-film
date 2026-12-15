/**
 * draw-on: the brand's mark or an icon (SVG path data) draws itself:
 * the outline is traced, then the fill fades in, path after path.
 *
 * Port of Manim's Create, DrawBorderThenFill and Write
 * (manim/animation/creation.py: ShowPartial.interpolate_submobject,
 * Create._get_bounds, DrawBorderThenFill.interpolate_submobject and
 * get_outline, Write._set_default_config_from_length) with
 * VMobject.pointwise_become_partial (partialShape in core/bezier.mjs)
 * and Animation.get_sub_alpha (lagged in core/easing.mjs).
 * Manim Community v0.22.1 (https://github.com/ManimCommunity/manim), MIT licence:
 *     Copyright (c) 2018 3Blue1Brown LLC
 *     Copyright (c) 2024, the Manim Community Developers
 * Full licence text: motion/NOTICE.md. The stroke and fill are palette roles.
 *
 * Each entry of `paths` is one submobject, as an SVG <path> element is in
 * Manim's SVGMobject. Each gets its own progress, lagged by Write's default
 * lag ratio min(4 / n, 0.2). With a fill, the first half of an entry's
 * progress traces its outline (all its subpaths as one partial curve) and the
 * second half fades the fill in while the outline thins to `finalStrokeWidth`
 * (DrawBorderThenFill). With fill "none" the whole progress traces (Create).
 */
import { partialShape, integerInterpolate, interpolate } from '../../core/bezier.mjs';
import { parsePath, parseViewBox, MAX_SEGMENTS } from '../../core/svgpath.mjs';
import { lagged, writeLagRatio, easingNames } from '../../core/easing.mjs';
import { fitViewBox, traceShape, colorAt, resetState, ROLES, roleColors, rolePair } from './shape-morph.mjs';

const MAX_PATHS = 64;
const END = 0.9;  // the finished drawing rests for the last tenth of the scene

export default {
  id: 'draw-on',
  title: 'Draw-on',
  summary: 'A mark or an icon draws itself: each outline is traced, then its fill fades in, path after path.',
  context: '2d',
  fit: 'fill',
  ground: 'stage',
  params: {
    type: 'object', additionalProperties: false, required: ['paths', 'viewBox'],
    properties: {
      paths: { type: 'array', minItems: 1, maxItems: MAX_PATHS, items: { type: 'string', maxLength: 20000 } },
      viewBox: { type: 'string', maxLength: 200, pattern: '^\\s*-?[\\d.]+([ ,]+-?[\\d.]+){3}\\s*$' },
      stroke: { enum: ROLES },
      fill: { enum: [...ROLES, 'none'] },
      strokeWidth: { type: 'number', minimum: 0, maximum: 1000 },
      finalStrokeWidth: { type: 'number', minimum: 0, maximum: 1000 },
      easing: { enum: easingNames },
      label: { type: 'string', maxLength: 200 },
    },
  },
  example: {
    paths: ['M4 20 L12 4 L20 20 Z', 'M12 13 m-3 0 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0'],
    viewBox: '0 0 24 24', stroke: 'accent', fill: 'ink', strokeWidth: 0.6, easing: 'linear',
    label: 'Triangle mark',
  },
  style: (T) => ({ colors: roleColors(T) }),
  events: () => [{ name: 'done', phase: END }],
  init(ctx) {
    let memo = null;
    const geometry = paths => {
      const key = JSON.stringify(paths);
      if (!memo || memo.key !== key) {
        if (!Array.isArray(paths) || !paths.length || paths.length > MAX_PATHS) throw Error(`paths refused: give 1 to ${MAX_PATHS} SVG path strings.`);
        const shapes = paths.map(parsePath);
        if (shapes.reduce((n, s) => n + s.reduce((m, sp) => m + sp.length, 0), 0) > MAX_SEGMENTS) throw Error(`paths refused: more than ${MAX_SEGMENTS} segments in total.`);
        memo = { key, shapes };
      }
      return memo.shapes;
    };
    return {
      draw({ phase, params, width, height }) {
        const shapes = geometry(params.paths), viewBox = parseViewBox(params.viewBox);
        const stroke = colorAt(rolePair(params.colors, params.stroke ?? 'ink'), 'none')(0), fill = colorAt(rolePair(params.colors, params.fill ?? 'none'), 'none')(0);
        const { scale, map } = fitViewBox(viewBox, width, height);
        const outline = (params.strokeWidth ?? Math.max(viewBox[2], viewBox[3]) / 100) * scale;
        const final = (params.finalStrokeWidth ?? (fill ? 0 : params.strokeWidth ?? Math.max(viewBox[2], viewBox[3]) / 100)) * scale;
        const t = Math.min(1, Math.max(0, phase / END)), lag = writeLagRatio(shapes.length), easing = params.easing ?? 'linear';
        ctx.save();
        resetState(ctx);
        ctx.strokeStyle = stroke ?? params.colors.ink;
        shapes.forEach((shape, i) => {
          const sub = lagged(t, i, shapes.length, lag, easing);
          if (sub <= 0) return;
          let traced = shape, fillAlpha = 0, lineWidth = outline;
          if (fill) {
            const [index, residue] = integerInterpolate(0, 2, sub);
            if (index === 0) traced = partialShape(shape, 0, residue);
            else { fillAlpha = residue; lineWidth = interpolate(outline, final, residue); }
          } else traced = partialShape(shape, 0, sub);
          if (!traced.length) return;
          ctx.beginPath();
          traceShape(ctx, traced, map);
          if (fillAlpha > 0) { ctx.globalAlpha = fillAlpha; ctx.fillStyle = fill; ctx.fill(); }
          if (stroke && lineWidth > 0) { ctx.globalAlpha = 1; ctx.lineWidth = lineWidth; ctx.stroke(); }
        });
        ctx.restore();
      },
      dispose() { memo = null; },
    };
  },
  text(params) { return params.label ?? ''; },
};
