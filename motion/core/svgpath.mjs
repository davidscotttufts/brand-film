/**
 * A small, strict SVG path-data parser for the morph and hero scenes.
 *
 * parsePath(d) → shape (see bezier.mjs): an array of subpaths, each an array of
 * cubic segments [[x, y] × 4]. Every command of SVG 1.1 / SVG 2 path data is
 * supported, absolute and relative: M L H V C S Q T A Z. Lines, quadratics and
 * elliptical arcs are converted to cubics (arcs in pieces of at most 90°, the
 * standard 4/3·tan(θ/4) handle length). Z adds a closing line when the pen is
 * not already on the subpath's start.
 *
 * Strict by design: the input must be a string of at most 20 000 characters
 * that yields at most 2 000 cubic segments; anything that is not well-formed
 * path data (unknown characters, missing or extra numbers, bad arc flags, a
 * first command other than M, non-finite numbers) is refused with an error
 * naming the problem. Nothing is partially parsed or silently skipped.
 *
 * brand-film's own code (no third-party source). The arc conversion follows the
 * endpoint-to-centre formulas of the W3C SVG specification, implementation
 * notes B.2.4 / F.6.5.
 */

export const MAX_PATH_CHARS = 20000;
export const MAX_SEGMENTS = 2000;

const ARITY = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/;

function refuse(message) { throw Error(`SVG path data refused: ${message}`); }

/** Splits path data into [command, numbers[]] groups. Arc flags may be written without separators ("a1 1 0 00 1 1"). */
function tokenize(d) {
  const groups = []; let i = 0, current = null, comma = false;
  // Whitespace and at most one comma between numbers; no comma next to a command letter.
  const skip = () => {
    comma = false;
    while (i < d.length && /[\s,]/.test(d[i])) {
      if (d[i] === ',') { if (comma) refuse(`two commas in a row at character ${i}.`); comma = true; }
      i++;
    }
  };
  skip();
  if (comma) refuse('path data may not start with a comma.');
  while (i < d.length) {
    const ch = d[i];
    if (/[MLHVCSQTAZ]/i.test(ch)) {
      if (comma) refuse(`a comma before command "${ch}" at character ${i}.`);
      current = { cmd: ch, args: [], at: i }; groups.push(current); i++; skip();
      if (comma) refuse(`a comma after command "${ch}" at character ${i - 1}.`);
      continue;
    }
    if (!current) refuse(`path data must start with a command (M or m), found "${ch}" at character ${i}.`);
    const upper = current.cmd.toUpperCase();
    if (upper === 'Z') refuse(`"${current.cmd}" takes no numbers (character ${i}).`);
    const slot = current.args.length % ARITY[upper];
    if (upper === 'A' && (slot === 3 || slot === 4)) {
      if (ch !== '0' && ch !== '1') refuse(`arc flags must be 0 or 1, found "${ch}" at character ${i}.`);
      current.args.push(ch === '1' ? 1 : 0); i++; skip(); continue;
    }
    const m = NUMBER.exec(d.slice(i, i + 64));
    if (!m) refuse(`unexpected "${ch}" at character ${i}.`);
    const v = Number(m[0]);
    if (!Number.isFinite(v)) refuse(`number "${m[0]}" at character ${i} is out of range.`);
    current.args.push(v); i += m[0].length; skip();
  }
  if (comma) refuse('path data may not end with a comma.');
  return groups;
}

/** Elliptical arc from p0 to p (SVG endpoint parameterisation) as cubic segments. */
export function arcToCubics(p0, rx, ry, phiDeg, largeArc, sweep, p) {
  const [x1, y1] = p0, [x2, y2] = p;
  if (x1 === x2 && y1 === y2) return [];
  rx = Math.abs(rx); ry = Math.abs(ry);
  if (rx === 0 || ry === 0) return [line(p0, p)];
  const phi = (((phiDeg % 360) + 360) % 360) * Math.PI / 180, cos = Math.cos(phi), sin = Math.sin(phi);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
  const x1p = cos * dx + sin * dy, y1p = -sin * dx + cos * dy;
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) { const s = Math.sqrt(lambda); rx *= s; ry *= s; }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p, den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  let coef = Math.sqrt(Math.max(0, num / den));
  if (largeArc === sweep) coef = -coef;
  const cxp = (coef * rx * y1p) / ry, cyp = (-coef * ry * x1p) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2, cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const angle = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const theta1 = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dtheta = angle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && dtheta > 0) dtheta -= 2 * Math.PI;
  if (sweep && dtheta < 0) dtheta += 2 * Math.PI;
  const pieces = Math.max(1, Math.ceil(Math.abs(dtheta) / (Math.PI / 2) - 1e-9)), step = dtheta / pieces;
  const k = (4 / 3) * Math.tan(step / 4);
  const at = t => [cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos];
  const deriv = t => [-rx * Math.sin(t) * cos - ry * Math.cos(t) * sin, -rx * Math.sin(t) * sin + ry * Math.cos(t) * cos];
  const out = [];
  let start = [x1, y1];
  for (let i = 0; i < pieces; i++) {
    const t0 = theta1 + i * step, t1 = t0 + step;
    const end = i === pieces - 1 ? [x2, y2] : at(t1), d0 = deriv(t0), d1 = deriv(t1);
    out.push([start, [start[0] + k * d0[0], start[1] + k * d0[1]], [end[0] - k * d1[0], end[1] - k * d1[1]], end]);
    start = end;
  }
  return out;
}

const line = (a, b) => [a.slice(), [a[0] + (b[0] - a[0]) / 3, a[1] + (b[1] - a[1]) / 3], [a[0] + (2 * (b[0] - a[0])) / 3, a[1] + (2 * (b[1] - a[1])) / 3], b.slice()];
const quad = (a, q, b) => [a.slice(), [a[0] + (2 / 3) * (q[0] - a[0]), a[1] + (2 / 3) * (q[1] - a[1])], [b[0] + (2 / 3) * (q[0] - b[0]), b[1] + (2 / 3) * (q[1] - b[1])], b.slice()];

/** Parses SVG path data into a shape of cubic segments. Throws on anything outside the grammar or the limits. */
export function parsePath(d) {
  if (typeof d !== 'string') refuse('path data must be a string.');
  if (d.length > MAX_PATH_CHARS) refuse(`path data is ${d.length} characters; the limit is ${MAX_PATH_CHARS}.`);
  const groups = tokenize(d);
  if (!groups.length) refuse('path data is empty.');
  if (groups[0].cmd !== 'M' && groups[0].cmd !== 'm') refuse(`path data must start with M or m, not "${groups[0].cmd}".`);
  const shape = []; let sub = null, count = 0;
  let pen = [0, 0], start = [0, 0], lastCubic = null, lastQuad = null;
  const push = seg => {
    if (++count > MAX_SEGMENTS) refuse(`path data has more than ${MAX_SEGMENTS} segments.`);
    if (!sub) { sub = []; shape.push(sub); }
    sub.push(seg); pen = seg[3].slice();
  };
  for (const { cmd, args, at } of groups) {
    const upper = cmd.toUpperCase(), rel = cmd !== upper, n = ARITY[upper];
    if (upper === 'Z') {
      if (sub && sub.length && (pen[0] !== start[0] || pen[1] !== start[1])) push(line(pen, start));
      pen = start.slice(); sub = null; lastCubic = lastQuad = null; continue;  // drawing after Z starts again at the subpath start
    }
    if (!args.length) refuse(`"${cmd}" at character ${at} has no numbers.`);
    if (args.length % n) refuse(`"${cmd}" at character ${at} needs numbers in groups of ${n}, got ${args.length}.`);
    for (let g = 0; g < args.length; g += n) {
      const a = args.slice(g, g + n), ox = rel ? pen[0] : 0, oy = rel ? pen[1] : 0;
      const P = (i) => [a[i] + ox, a[i + 1] + oy];
      let kind = upper;
      if (upper === 'M' && g > 0) kind = 'L';  // extra pairs after a moveto are implicit linetos
      switch (kind) {
        case 'M': pen = P(0); start = pen.slice(); sub = null; lastCubic = lastQuad = null; break;
        case 'L': push(line(pen, P(0))); lastCubic = lastQuad = null; break;
        case 'H': push(line(pen, [a[0] + ox, pen[1]])); lastCubic = lastQuad = null; break;
        case 'V': push(line(pen, [pen[0], a[0] + oy])); lastCubic = lastQuad = null; break;
        case 'C': { const c1 = P(0), c2 = P(2), e = P(4); push([pen.slice(), c1, c2, e]); lastCubic = c2; lastQuad = null; break; }
        case 'S': {
          const c1 = lastCubic ? [2 * pen[0] - lastCubic[0], 2 * pen[1] - lastCubic[1]] : pen.slice(), c2 = P(0), e = P(2);
          push([pen.slice(), c1, c2, e]); lastCubic = c2; lastQuad = null; break;
        }
        case 'Q': { const q = P(0), e = P(2); push(quad(pen, q, e)); lastQuad = q; lastCubic = null; break; }
        case 'T': {
          const q = lastQuad ? [2 * pen[0] - lastQuad[0], 2 * pen[1] - lastQuad[1]] : pen.slice(), e = P(0);
          push(quad(pen, q, e)); lastQuad = q; lastCubic = null; break;
        }
        case 'A': {
          const e = [a[5] + ox, a[6] + oy];
          for (const seg of arcToCubics(pen, a[0], a[1], a[2], a[3], a[4], e)) push(seg);
          pen = e; lastCubic = lastQuad = null; break;
        }
        default: refuse(`unsupported command "${cmd}".`);
      }
    }
  }
  if (!count) refuse('path data draws nothing (no segments).');
  return shape;
}

/** Parses an SVG viewBox ("minX minY width height" or a 4-number array) with a positive size. */
export function parseViewBox(v) {
  const nums = Array.isArray(v) ? v : typeof v === 'string' && v.length <= 200 ? v.trim().split(/[\s,]+/).map(Number) : null;
  if (!nums || nums.length !== 4 || !nums.every(Number.isFinite) || !(nums[2] > 0) || !(nums[3] > 0)) {
    throw Error('viewBox refused: give four numbers "minX minY width height" with a positive width and height.');
  }
  return nums.slice();
}
