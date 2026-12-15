/**
 * Extruded-silhouette mesh and a small perspective camera for the
 * hero-object scene (a CPU-only, canvas 2D "3D" product shot).
 *
 * buildMesh(path, viewBox, depth) flattens SVG path data into closed
 * rings (a bounded number of points), normalises them so the silhouette's
 * larger side is one unit (x right, y up, centred on the viewBox), and gives
 * each ring edge an outward side normal. The solid is the front cap at
 * z = +depth/2, the back cap at z = -depth/2 and one side quad per ring edge.
 *
 * camera({ yaw, pitch, distance, focal, cx, cy, lift }) turns the object about
 * its vertical axis (yaw), tilts the world toward a camera above it (pitch),
 * and projects perspectively onto the canvas. Everything here is pure maths:
 * no canvas, no clocks.
 *
 * Original code (no third-party source).
 */
import { parsePath, parseViewBox } from '../../core/svgpath.mjs';

/** Hard cap on side quads (= ring points across all rings). */
export const MAX_QUADS = 1200;

const cubicAt = (s, t) => {
  const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return [a * s[0][0] + b * s[1][0] + c * s[2][0] + d * s[3][0], a * s[0][1] + b * s[1][1] + c * s[2][1] + d * s[3][1]];
};
const hullLength = s => Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]) + Math.hypot(s[2][0] - s[1][0], s[2][1] - s[1][1]) + Math.hypot(s[3][0] - s[2][0], s[3][1] - s[2][1]);
/** A cubic whose handles lie on its chord is drawn as one straight segment. */
function straight(s) {
  const dx = s[3][0] - s[0][0], dy = s[3][1] - s[0][1], len = Math.hypot(dx, dy);
  if (len === 0) return hullLength(s) === 0;
  const off = p => Math.abs((p[0] - s[0][0]) * dy - (p[1] - s[0][1]) * dx) / len;
  return off(s[1]) <= 1e-6 * len && off(s[2]) <= 1e-6 * len;
}

export function signedArea(pts) {
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}
export function inside(pt, pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** Flattens a shape of cubic subpaths into closed rings with at most `budget` points in all. */
export function flattenShape(shape, budget = MAX_QUADS) {
  const segs = shape.flat(), total = segs.reduce((n, s) => n + (straight(s) ? 0 : hullLength(s)), 0) || 1;
  const curved = segs.filter(s => !straight(s)).length, lines = segs.length - curved;
  // Points: one per straight segment, the rest of the budget shared by curve length.
  const spare = Math.max(0, budget - lines - curved);
  let rings = shape.map(sp => {
    const pts = [];
    for (const s of sp) {
      const n = straight(s) ? 1 : 1 + Math.min(32, Math.floor((spare * hullLength(s)) / total));
      for (let i = 0; i < n; i++) pts.push(cubicAt(s, i / n));
    }
    const end = sp[sp.length - 1][3];
    pts.push(end.slice());
    // Drop repeated points and the closing duplicate.
    const out = [];
    for (const p of pts) { const q = out[out.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-9) out.push(p); }
    while (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= 1e-9) out.pop();
    return out;
  }).filter(r => r.length >= 3 && Math.abs(signedArea(r)) > 1e-12);
  // More segments than the budget: thin each ring evenly, then drop the smallest rings.
  let count = rings.reduce((n, r) => n + r.length, 0);
  if (count > budget) {
    const keep = budget / count;
    rings = rings.map(r => { const n = Math.max(3, Math.floor(r.length * keep)); return Array.from({ length: n }, (_, i) => r[Math.floor((i * r.length) / n)]); });
    rings.sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)));
    count = 0; rings = rings.filter(r => (count += r.length) <= budget);
  }
  return rings;
}

/**
 * Builds the extrusion. Returns { rings: [{ x, y, nx, ny }] (Float64Arrays; edge i
 * runs from point i to point i+1 and n is its outward normal), half (half depth),
 * minY, maxY, radius (largest distance from the vertical axis), quads }.
 */
export function buildMesh(path, viewBox, depth) {
  const [minX, minY, w, h] = parseViewBox(viewBox), s = 1 / Math.max(w, h), cx = minX + w / 2, cy = minY + h / 2;
  if (!(Number.isFinite(depth) && depth > 0)) throw Error('depth must be a positive number.');
  const flat = flattenShape(parsePath(path)).map(r => r.map(([x, y]) => [(x - cx) * s, -(y - cy) * s]));
  if (!flat.length) throw Error('path data encloses no area.');
  let lo = Infinity, hi = -Infinity, radius = depth / 2, quads = 0;
  const rings = flat.map((pts, i) => {
    // Outer rings (even nesting) wind counter-clockwise for (dy, -dx) to point out; holes the other way.
    const nest = flat.reduce((n, other, j) => n + (j !== i && inside(pts[0], other) ? 1 : 0), 0);
    const sign = (signedArea(pts) > 0) === (nest % 2 === 0) ? 1 : -1, n = pts.length;
    const r = { x: new Float64Array(n), y: new Float64Array(n), nx: new Float64Array(n), ny: new Float64Array(n) };
    for (let k = 0; k < n; k++) {
      const p = pts[k], q = pts[(k + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy) || 1;
      r.x[k] = p[0]; r.y[k] = p[1]; r.nx[k] = (sign * dy) / len; r.ny[k] = (-sign * dx) / len;
      lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); radius = Math.max(radius, Math.hypot(p[0], depth / 2));
    }
    quads += n;
    return r;
  });
  return { rings, half: depth / 2, minY: lo, maxY: hi, radius, quads };
}

/**
 * A perspective camera at (0, 0, distance) looking down -z at the object.
 * world = Ry(yaw)·model + (0, lift, 0); view = Rx(pitch)·world (positive pitch
 * shows the top); screen = (cx + x·k, cy - y·k) with k = focal / (distance - z).
 */
export function camera({ yaw = 0, pitch = 0, distance = 3.2, focal = 1000, cx = 0, cy = 0, lift = 0 }) {
  const cyw = Math.cos(yaw), syw = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const world = (x, y, z) => [x * cyw + z * syw, y + lift, -x * syw + z * cyw];
  const rotN = (x, y, z) => [x * cyw + z * syw, y, -x * syw + z * cyw];
  const view = (x, y, z) => [x, y * cp - z * sp, y * sp + z * cp];
  const project = (x, y, z) => { const k = focal / (distance - z); return [cx + x * k, cy - y * k, z]; };
  return {
    world, rotN, view, project,
    /** Model point → [screenX, screenY, viewZ]. `mirrorAt` reflects the world point in the floor plane y = mirrorAt. */
    point(x, y, z, mirrorAt) { const w = world(x, y, z); if (mirrorAt !== undefined) w[1] = 2 * mirrorAt - w[1]; const v = view(w[0], w[1], w[2]); return project(v[0], v[1], v[2]); },
    /** World point → screen. */
    worldPoint(x, y, z) { const v = view(x, y, z); return project(v[0], v[1], v[2]); },
    /** True when a face with world normal n through world point p faces the camera. */
    facing(n, p) { const nv = view(n[0], n[1], n[2]), pv = view(p[0], p[1], p[2]); return nv[0] * -pv[0] + nv[1] * -pv[1] + nv[2] * (distance - pv[2]) > 1e-12; },
    /** Unit vector from the object toward the camera, in world space. */
    eye: [0, sp, cp],
  };
}

/**
 * The side quads facing the camera, sorted far to near (painter's order) by the
 * mean view-space depth of their four corners. With `mirrorAt` the solid is
 * reflected in the floor plane y = mirrorAt. Each entry: { ring, i, j, z, n
 * (world normal of the drawn face), below (how far under the floor its centre is) }.
 */
export function visibleSides(mesh, cam, mirrorAt) {
  const list = [], m = mirrorAt !== undefined;
  mesh.rings.forEach((r, ring) => {
    const n = r.x.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, nw = cam.rotN(r.nx[i], r.ny[i], 0), pw = cam.world((r.x[i] + r.x[j]) / 2, (r.y[i] + r.y[j]) / 2, 0);
      if (m) { nw[1] = -nw[1]; pw[1] = 2 * mirrorAt - pw[1]; }
      if (!cam.facing(nw, pw)) continue;
      let z = 0;
      for (const [k, zz] of [[i, mesh.half], [j, mesh.half], [j, -mesh.half], [i, -mesh.half]]) z += cam.point(r.x[k], r.y[k], zz, mirrorAt)[2];
      list.push({ ring, i, j, z: z / 4, n: nw, below: m ? mirrorAt - pw[1] : 0 });
    }
  });
  return list.sort((a, b) => a.z - b.z);
}

/** Which cap faces the camera: 'front' (z = +half) or 'back', with its world normal. */
export function visibleCap(mesh, cam, mirrorAt) {
  const nz = cam.rotN(0, 0, 1), centre = cam.world(0, (mesh.minY + mesh.maxY) / 2, mesh.half);
  if (mirrorAt !== undefined) centre[1] = 2 * mirrorAt - centre[1];
  const front = cam.facing(nz, centre);
  return { side: front ? 'front' : 'back', n: front ? nz : nz.map(v => -v) };
}
