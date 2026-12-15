/**
 * Bézier geometry: evaluation, partial curves, subdivision, point
 * alignment and morph path functions for vector shapes in scene renderers.
 *
 * Plain representation, no classes:
 *   point    = [x, y]
 *   segment  = [p0, h1, h2, p3]           (one cubic Bézier)
 *   subpath  = segment[]                  (consecutive, each starts where the previous ended)
 *   shape    = subpath[]
 * Every export is a pure function of its arguments and never mutates its inputs.
 *
 * Ported code and its licences. Ports of Manim Community v0.22.1
 * (https://github.com/ManimCommunity/manim), MIT licence:
 *     Copyright (c) 2018 3Blue1Brown LLC
 *     Copyright (c) 2024, the Manim Community Developers
 *   - manim/utils/bezier.py: bezier, partial_bezier_points, split_bezier,
 *     subdivide_bezier, bezier_remap, interpolate, integer_interpolate,
 *     get_smooth_cubic_bezier_handle_points (with
 *     get_smooth_open_cubic_bezier_handle_points and
 *     get_smooth_closed_cubic_bezier_handle_points), is_closed.
 *   - manim/utils/paths.py: straight_path, path_along_arc, clockwise_path,
 *     counterclockwise_path, spiral_path (2D, rotation axis fixed to OUT).
 *   - manim/mobject/types/vectorized_mobject.py: VMobject.align_points,
 *     insert_n_curves_to_point_list, pointwise_become_partial,
 *     consider_points_equals.
 * The licence texts are in motion/NOTICE.md.
 *
 * Deliberate differences from Manim: points are 2D; partial curves use the
 * blossom form of de Casteljau (same curve as Manim's explicit matrices, any
 * degree); align_points always aligns subpath by subpath (Manim skips
 * alignment when the total point counts already match, which its own TODO
 * calls over-eager); morphShape pins alpha 0 and 1 to exact copies of the
 * source and target (Manim's Transform does the same in clean_up).
 */

const lerp = (a, b, t) => (1 - t) * a + t * b;
/** Manim's interpolate for numbers and points: (1 - alpha) * start + alpha * end. */
export function interpolate(start, end, alpha) {
  if (typeof start === 'number') return lerp(start, end, alpha);
  return start.map((s, i) => lerp(s, end[i], alpha));
}

/**
 * Manim's integer_interpolate: an integer between start and end and the
 * residue toward the next one. integerInterpolate(0, 10, 0.46) → [4, 0.6].
 */
export function integerInterpolate(start, end, alpha) {
  if (alpha >= 1) return [Math.trunc(end - 1), 1];
  if (alpha <= 0) return [Math.trunc(start), 0];
  const value = Math.trunc(lerp(start, end, alpha));
  const r = ((end - start) * alpha) % 1;
  return [value, r < 0 ? r + 1 : r];
}

/** de Casteljau with a different parameter at each level (the polar form / blossom). */
function blossom(points, ts) {
  let pts = points;
  for (let level = 0; level < points.length - 1; level++) {
    const t = ts[level], next = [];
    for (let i = 0; i < pts.length - 1; i++) next.push(interpolate(pts[i], pts[i + 1], t));
    pts = next;
  }
  return pts[0].slice();
}

/** Manim's bezier(points): the curve as a function of t. Any degree. */
export function bezier(points) {
  const degree = points.length - 1;
  return t => blossom(points, new Array(degree).fill(t));
}
export const bezierPoint = (points, t) => bezier(points)(t);

/**
 * Manim's partial_bezier_points: the control points of the portion of the
 * curve with t in [a, b]. Endpoints are exact: a = 0 returns points[0] and
 * b = 1 returns the last point, bit for bit.
 */
export function partialBezierPoints(points, a, b) {
  const d = points.length - 1, out = [];
  for (let i = 0; i <= d; i++) out.push(blossom(points, [...new Array(d - i).fill(a), ...new Array(i).fill(b)]));
  return out;
}

/** Manim's split_bezier: the two curves on [0, t] and [t, 1]. */
export function splitBezier(points, t) {
  return [partialBezierPoints(points, 0, t), partialBezierPoints(points, t, 1)];
}

/** Manim's subdivide_bezier: n curves of equal parameter length that trace the original. */
export function subdivideBezier(points, n) {
  n = Math.max(1, Math.floor(n));
  if (n === 1) return [points.map(p => p.slice())];
  const out = [];
  for (let i = 0; i < n; i++) out.push(partialBezierPoints(points, i / n, (i + 1) / n));
  return out;
}

/**
 * Manim's bezier_remap: subdivides curves until there are `newCount` of them,
 * spreading the extra cuts evenly (10 → 15 splits every other curve in two).
 */
export function bezierRemap(curves, newCount) {
  const current = curves.length;
  if (newCount < current) throw Error('bezierRemap can only add curves.');
  const splitFactors = new Array(current).fill(0);
  for (let i = 0; i < newCount; i++) splitFactors[Math.floor((i * current) / newCount)]++;
  const out = [];
  curves.forEach((curve, i) => out.push(...subdivideBezier(curve, splitFactors[i])));
  return out;
}

/** Manim's is_closed: first and last anchors within a relative tolerance. */
export function isClosed(points) {
  const a = points[0], b = points[points.length - 1];
  return a.every((v, i) => Math.abs(v - b[i]) <= 1e-8 + 1e-5 * Math.abs(b[i]));
}

/**
 * Manim's get_smooth_cubic_bezier_handle_points: handles that make the cubic
 * spline through `anchors` smooth (C2). Closed anchor loops wrap smoothly.
 * Returns [h1[], h2[]], one handle pair per curve.
 */
export function smoothCubicHandles(anchors) {
  const n = anchors.length;
  if (n < 2) return [[], []];
  if (n === 2) return [[interpolate(anchors[0], anchors[1], 1 / 3)], [interpolate(anchors[0], anchors[1], 2 / 3)]];
  return isClosed(anchors) ? smoothClosed(anchors) : smoothOpen(anchors);
}
const add = (a, b) => a.map((v, i) => v + b[i]);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const mul = (k, a) => a.map(v => k * v);

function smoothOpen(A) {
  const N = A.length - 1, cp = [0.5];
  for (let i = 1; i < N - 1; i++) cp[i] = 1 / (4 - cp[i - 1]);
  const Dp = [add(mul(0.5, A[0]), A[1])];
  for (let i = 1; i < N - 1; i++) Dp[i] = mul(cp[i], sub(add(mul(4, A[i]), mul(2, A[i + 1])), Dp[i - 1]));
  Dp[N - 1] = mul(1 / (7 - 2 * cp[N - 2]), sub(add(mul(8, A[N - 1]), A[N]), mul(2, Dp[N - 2])));
  const H1 = Dp.slice();
  for (let i = N - 2; i >= 0; i--) H1[i] = sub(Dp[i], mul(cp[i], H1[i + 1]));
  const H2 = [];
  for (let i = 0; i < N - 1; i++) H2[i] = sub(mul(2, A[i + 1]), H1[i + 1]);
  H2[N - 1] = mul(0.5, add(A[N], H1[N - 1]));
  return [H1, H2];
}

function smoothClosed(A) {
  const N = A.length - 1, cp = [1 / 3], up = [1 / 3];
  for (let i = 1; i < N - 1; i++) { cp[i] = 1 / (4 - cp[i - 1]); up[i] = -cp[i] * up[i - 1]; }
  const cpLast = 1 / (3 - cp[N - 2]), upLast = cpLast * (1 - up[N - 2]);
  const q = []; q[N - 1] = upLast;
  for (let i = N - 2; i >= 0; i--) q[i] = up[i] - cp[i] * q[i + 1];
  const AUX = []; for (let i = 0; i < N; i++) AUX[i] = add(mul(4, A[i]), mul(2, A[i + 1]));
  const Dp = [mul(1 / 3, AUX[0])];
  for (let i = 1; i < N - 1; i++) Dp[i] = mul(cp[i], sub(AUX[i], Dp[i - 1]));
  Dp[N - 1] = mul(cpLast, sub(AUX[N - 1], Dp[N - 2]));
  const Y = Dp.slice();
  for (let i = N - 2; i >= 0; i--) Y[i] = sub(Dp[i], mul(cp[i], Y[i + 1]));
  const k = 1 / (1 + q[0] + q[N - 1]), y0yN = add(Y[0], Y[N - 1]);
  const H1 = Y.map((y, i) => sub(y, mul(k * q[i], y0yN)));
  const H2 = [];
  for (let i = 0; i < N - 1; i++) H2[i] = sub(mul(2, A[i + 1]), H1[i + 1]);
  H2[N - 1] = sub(mul(2, A[N]), H1[0]);
  return [H1, H2];
}

/** A smooth subpath through the given anchors (Manim's VMobject.set_points_smoothly). */
export function smoothSubpath(anchors) {
  const [h1, h2] = smoothCubicHandles(anchors);
  return h1.map((h, i) => [anchors[i].slice(), h, h2[i], anchors[i + 1].slice()]);
}

// ---- Path functions (manim/utils/paths.py), 2D with the axis fixed to OUT ----

const STRAIGHT_PATH_THRESHOLD = 0.01;
const rotate = ([x, y], angle) => { const c = Math.cos(angle), s = Math.sin(angle); return [x * c - y * s, x * s + y * c]; };

/** Each point moves in a straight line to its destination. */
export const straightPath = () => interpolate;

/**
 * Each point moves along a circular arc of `arcAngle` radians to its
 * destination. In SVG / canvas coordinates (y down) a positive angle turns
 * clockwise on screen.
 */
export function pathAlongArc(arcAngle) {
  if (Math.abs(arcAngle) < STRAIGHT_PATH_THRESHOLD) return straightPath();
  const cot = arcAngle === Math.PI ? 0 : 1 / Math.tan(arcAngle / 2);
  return (start, end, alpha) => {
    const v = sub(end, start), half = mul(0.5, v);
    const center = [start[0] + half[0] - half[1] * cot, start[1] + half[1] + half[0] * cot];  // cross(OUT, v/2) = (-vy, vx)/2
    return add(center, rotate(sub(start, center), alpha * arcAngle));
  };
}
/** Manim's names assume y up: on a y-down canvas clockwisePath turns counterclockwise on screen. */
export const clockwisePath = () => pathAlongArc(-Math.PI);
export const counterclockwisePath = () => pathAlongArc(Math.PI);
/** Points spiral in toward their destination, turning `angle` radians. */
export function spiralPath(angle) {
  if (Math.abs(angle) < STRAIGHT_PATH_THRESHOLD) return straightPath();
  return (start, end, alpha) => add(start, mul(alpha, rotate(sub(end, start), (alpha - 1) * angle)));
}

// ---- VMobject point alignment and partial shapes ----

const clonePoint = p => p.slice();
const cloneSegment = s => s.map(clonePoint);
export const cloneShape = shape => shape.map(sp => sp.map(cloneSegment));
/** Manim's consider_points_equals: numpy.allclose with atol 1e-6 (rtol 1e-5). */
export const pointsEqual = (a, b, atol = 1e-6) => a.every((v, i) => Math.abs(v - b[i]) <= atol + 1e-5 * Math.abs(b[i]));
export const countCurves = shape => shape.reduce((n, sp) => n + sp.length, 0);

/** Manim's insert_n_curves_to_point_list: the same subpath traced with n more curves. */
export function insertNCurves(subpath, n) {
  if (n <= 0) return subpath.map(cloneSegment);
  return bezierRemap(subpath, subpath.length + n);
}

/**
 * Manim's VMobject.align_points: returns [a', b'] that trace the same shapes as
 * `a` and `b` but have the same number of subpaths, and matching subpaths the
 * same number of curves, so they can be interpolated point by point. Missing
 * subpaths become null curves sitting on the last point of the shape.
 */
export function alignShapes(a, b) {
  const prep = shape => {
    const subs = shape.filter(sp => sp.length > 0).map(sp => {
      // Drop trailing null curves that sit on the previous point (manim#1959).
      let path = sp;
      while (path.length > 1) {
        const last = path[path.length - 1], prev = path[path.length - 2][3];
        if (last.every(p => pointsEqual(p, prev))) path = path.slice(0, -1); else break;
      }
      return path;
    });
    return subs;
  };
  const s1 = prep(a), s2 = prep(b), n = Math.max(s1.length, s2.length, 1);
  const nth = (list, i) => {
    if (i < list.length) return list[i];
    const p = list.length ? list[list.length - 1].at(-1)[3] : [0, 0];
    return [[p.slice(), p.slice(), p.slice(), p.slice()]];
  };
  const out1 = [], out2 = [];
  for (let i = 0; i < n; i++) {
    const sp1 = nth(s1, i), sp2 = nth(s2, i);
    out1.push(insertNCurves(sp1, sp2.length - sp1.length));
    out2.push(insertNCurves(sp2, sp1.length - sp2.length));
  }
  return [out1, out2];
}

/**
 * Interpolates two aligned shapes point by point along `pathFn` (Manim's
 * Mobject.interpolate with a path_func). alpha 0 and 1 return exact copies.
 */
export function morphShape(a, b, alpha, pathFn = straightPath()) {
  if (a.length !== b.length || a.some((sp, i) => sp.length !== b[i].length)) throw Error('morphShape needs aligned shapes: call alignShapes first.');
  if (alpha <= 0) return cloneShape(a);
  if (alpha >= 1) return cloneShape(b);
  return a.map((sp, i) => sp.map((seg, j) => seg.map((p, k) => pathFn(p, b[i][j][k], alpha))));
}

/**
 * Manim's pointwise_become_partial: the part of the shape with parameter in
 * [a, b], counting every curve of every subpath as an equal share, in order.
 * Subpaths that fall outside the range are left out.
 */
export function partialShape(shape, a, b) {
  const total = countCurves(shape);
  if (a <= 0 && b >= 1) return cloneShape(shape);
  if (total === 0 || b <= a) return [];
  const [lowerIndex, lowerResidue] = integerInterpolate(0, total, a);
  const [upperIndex, upperResidue] = integerInterpolate(0, total, b);
  const out = []; let index = 0;
  for (const sp of shape) {
    const kept = [];
    for (const seg of sp) {
      if (index >= lowerIndex && index <= upperIndex) {
        const lo = index === lowerIndex ? lowerResidue : 0, hi = index === upperIndex ? upperResidue : 1;
        kept.push(lo === 0 && hi === 1 ? cloneSegment(seg) : partialBezierPoints(seg, lo, hi));
      }
      index++;
    }
    if (kept.length) out.push(kept);
  }
  return out;
}
