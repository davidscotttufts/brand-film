/**
 * hero-object: the product hero shot. The product or logo silhouette (SVG path
 * data) as a solid, lit extrusion turning slowly on a studio floor, with
 * a floor reflection, a contact shadow, a strip-light highlight sweeping the
 * front face, and an optional ultra-thin headline once the turn settles.
 *
 * CPU-only 2D canvas (no GPU needed): our own projection in
 * mesh.mjs, painter's-sorted side quads with back-face culling, Lambert key +
 * accent rim + ambient + Blinn specular per quad, a gradient front cap.
 * Bounded: at most 1 200 side quads (MAX_QUADS), mesh memoised by its params.
 * Pure and seekable: everything is a function of phase and params. The body,
 * rim light, studio and headline colours all come from the brand's palette.
 */
import { buildMesh, camera, visibleSides, visibleCap } from './mesh.mjs';
import { easeInOutSine, easeInOutCubic, easeOutCubic } from '../../core/easing.mjs';
import { mix as mixHex } from '../../color.mjs';

const HEX = '^#[0-9a-fA-F]{6}$';
const clamp = (t, a = 0, b = 1) => Math.min(b, Math.max(a, t));
const rad = d => (d * Math.PI) / 180;
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const css = (c, a = 1) => {
  const [r, g, b] = c.map(v => Math.round(clamp(v) * 255));
  return a >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${Math.round(clamp(a) * 1000) / 1000})`;
};
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const luminance = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const norm3 = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Shading constants per material. */
export const MATERIALS = Object.freeze({
  matte: { ambient: 0.22, diffuse: 0.9, spec: 0.06, shine: 8, rim: 0.45, strip: 0.16, edge: 0.18, reflect: 0.12, metal: false },
  gloss: { ambient: 0.22, diffuse: 0.74, spec: 0.55, shine: 48, rim: 0.6, strip: 0.42, edge: 0.32, reflect: 0.2, metal: false },
  metal: { ambient: 0.3, diffuse: 0.6, spec: 0.85, shine: 22, rim: 0.7, strip: 0.55, edge: 0.45, reflect: 0.26, metal: true },
});

// A rounded-square mark with an off-centre round cut-out (neutral example data).
const EXAMPLE_PATH = 'M60 20H180A40 40 0 0 1 220 60V180A40 40 0 0 1 180 220H60A40 40 0 0 1 20 180V60A40 40 0 0 1 60 20Z'
  + 'M138 92A34 34 0 1 0 138 160A34 34 0 1 0 138 92Z';

const meshes = new Map();
/** Pure memo: the mesh depends only on path, viewBox and depth. */
function meshFor(path, viewBox, depth) {
  const key = `${depth}|${viewBox}|${path}`;
  let m = meshes.get(key);
  if (!m) { m = buildMesh(path, viewBox, depth); if (meshes.size >= 16) meshes.delete(meshes.keys().next().value); meshes.set(key, m); }
  return m;
}

/** The scene's colours from the brand palette T: a body tinted from ink toward the ground, the accent as rim light. */
export const heroStyle = (T) => ({
  colour: mixHex(T.ink, T.ground, 0.18), accent: T.fill, background: T.ground, ink: T.ink, font: T.font.headline,
});

/** When the turn settles and the headline fades in, as phases. */
export function timing(params = {}) {
  const headline = params.headline ?? '', duration = clamp(Number(params.durationSeconds ?? 5), 1, 20);
  // The turn settles before the headline; the last 0.8 s hold on it.
  const headlineAt = headline ? clamp(1 - 1.4 / duration, 0.45, 0.85) : 1, fade = Math.min(0.6 / duration, 0.97 - headlineAt);
  return { duration, headlineAt, fade, turnEnd: headline ? headlineAt : 0.92 };
}

/** Resolved params with defaults; refuses what the schema refuses. Colours come from style() (heroStyle). */
export function settings(params = {}) {
  const hex = (v, name) => { if (!new RegExp(HEX).test(v ?? '')) throw Error(`hero-object: ${name} "${v}" is not a #rrggbb colour (it comes from the brand palette).`); return v; };
  const material = params.material ?? 'gloss';
  if (!MATERIALS[material]) throw Error(`hero-object: material must be matte, gloss or metal, not "${material}".`);
  const headline = params.headline ?? '';
  if (typeof headline !== 'string' || headline.length > 60) throw Error('hero-object: headline must be a string of at most 60 characters.');
  const background = hex(params.background, 'background'), bg = rgb(background);
  const { duration, headlineAt, fade, turnEnd } = timing(params);
  return {
    path: params.path ?? EXAMPLE_PATH, viewBox: params.viewBox ?? '0 0 240 240', depth: clamp(Number(params.depth ?? 0.24), 0.02, 1),
    material, mat: MATERIALS[material], colour: rgb(hex(params.colour, 'colour')), accent: rgb(hex(params.accent, 'accent')), bg,
    ink: rgb(hex(params.ink, 'ink')),
    turn: rad(clamp(Number(params.turn ?? 70), -720, 720)), tilt: rad(clamp(Number(params.tilt ?? 12), -30, 60)),
    light: rad(clamp(Number(params.lightAngle ?? 28), -90, 90)), strips: params.strips ?? true,
    headline, font: params.font ?? 'sans-serif', duration, headlineAt, fade,
    turnEnd,
  };
}

/** The camera move at a phase: yaw, pitch, push-in scale and float, all pure in phase. */
export function cameraAt(s, phase) {
  const p = clamp(phase), endYaw = rad(-24);
  const turn = 0.9 * easeInOutCubic(clamp(p / s.turnEnd)) + 0.1 * p;  // never fully still: a slow creep continues
  return {
    yaw: endYaw - s.turn * (1 - turn),
    pitch: s.tilt + rad(5) * (1 - easeInOutSine(p)),
    push: 0.94 + 0.06 * easeInOutSine(p),
    lift: 0.012 * Math.sin(2 * Math.PI * p),
  };
}

export default {
  id: 'hero-object',
  title: 'Hero object',
  summary: 'The product or logo silhouette as a solid, lit extrusion turning slowly on a studio floor, with a headline once it settles.',
  context: '2d',
  fit: 'fill',
  ground: 'stage',
  params: {
    type: 'object', additionalProperties: false, required: ['path', 'viewBox'],
    properties: {
      path: { type: 'string', maxLength: 20000 },
      viewBox: { type: 'string', maxLength: 200 },
      depth: { type: 'number', minimum: 0.02, maximum: 1 },
      material: { enum: ['matte', 'gloss', 'metal'] },
      turn: { type: 'number', minimum: -720, maximum: 720 },
      tilt: { type: 'number', minimum: -30, maximum: 60 },
      lightAngle: { type: 'number', minimum: -90, maximum: 90 },
      strips: { type: 'boolean' },
      headline: { type: 'string', maxLength: 60 },
      durationSeconds: { type: 'number', minimum: 1, maximum: 20 },
    },
  },
  example: {
    path: EXAMPLE_PATH, viewBox: '0 0 240 240', depth: 0.24, material: 'gloss',
    turn: 70, tilt: 12, lightAngle: 28, headline: 'Made to be held.', durationSeconds: 5,
  },
  style: (T) => heroStyle(T),
  events: (params) => { const t = timing(params); return [{ name: 'settle', phase: t.turnEnd }, ...(params.headline ? [{ name: 'headline', phase: t.headlineAt }] : [])]; },
  init(ctx) {
    return {
      draw({ phase, params, width, height }) {
        const s = settings(params), m = s.mat, mesh = meshFor(s.path, s.viewBox, s.depth), mv = cameraAt(s, phase);
        const H = Math.min(height, width * 0.75), cx = width / 2, cy = height * (s.headline ? 0.57 : 0.52) + 0.04 * H;
        const cam = camera({ yaw: mv.yaw, pitch: mv.pitch, distance: 3.4, focal: 3.4 * H * 0.58 * mv.push, cx, cy, lift: mv.lift });
        const floorY = mesh.minY - 0.05;
        // Studio lights, fixed in the world; the object turns under them.
        const key = norm3([-Math.sin(s.light) * 0.77, 0.64, Math.cos(s.light) * 0.77]), fillL = norm3([0.7, 0.1, 0.7]);
        const rim = norm3([Math.sin(s.light) * 0.8 + 0.35, 0.3, -0.75]), half = norm3(key.map((v, i) => v + cam.eye[i]));
        const specCol = m.metal ? mix(s.colour, [1, 1, 1], 0.35) : [1, 1, 1];
        const shade = n => {
          const d = Math.max(0, dot(n, key)), f = Math.max(0, dot(n, fillL)), r = Math.max(0, dot(n, rim)) ** 1.5 * (1 - 0.5 * Math.abs(dot(n, cam.eye)));
          const sp = Math.max(0, dot(n, half)) ** m.shine * m.spec, lit = m.ambient + m.diffuse * d + 0.16 * f;
          return s.colour.map((c, i) => c * lit + specCol[i] * sp + s.accent[i] * r * m.rim);
        };

        ctx.save();
        ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none'; ctx.shadowBlur = 0; ctx.shadowColor = 'rgba(0,0,0,0)';
        ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.setLineDash([]);

        // Studio sweep: a soft pool of light behind and under the object, a vignette at the edges.
        const lift = luminance(s.bg) > 0.5 ? 0.06 : 0.1;
        ctx.fillStyle = css(s.bg); ctx.fillRect(0, 0, width, height);
        const glow = ctx.createRadialGradient(cx, cy - H * 0.12, 0, cx, cy - H * 0.12, H * 0.75);
        glow.addColorStop(0, css(mix(s.bg, [1, 1, 1], lift))); glow.addColorStop(1, css(s.bg, 0));
        ctx.fillStyle = glow; ctx.fillRect(0, 0, width, height);
        const vignette = ctx.createRadialGradient(cx, height / 2, H * 0.45, cx, height / 2, Math.hypot(width, height) * 0.62);
        vignette.addColorStop(0, 'rgba(0,0,0,0)'); vignette.addColorStop(1, `rgba(0,0,0,${luminance(s.bg) > 0.5 ? 0.12 : 0.4})`);
        ctx.fillStyle = vignette; ctx.fillRect(0, 0, width, height);

        // Project every ring point once per pass (object, then its reflection).
        const pass = mirror => {
          const out = [];
          for (const r of mesh.rings) {
            const n = r.x.length, f = new Float64Array(n * 3), b = new Float64Array(n * 3);
            for (let i = 0; i < n; i++) {
              const pf = cam.point(r.x[i], r.y[i], mesh.half, mirror), pb = cam.point(r.x[i], r.y[i], -mesh.half, mirror);
              f[i * 3] = pf[0]; f[i * 3 + 1] = pf[1]; f[i * 3 + 2] = pf[2]; b[i * 3] = pb[0]; b[i * 3 + 1] = pb[1]; b[i * 3 + 2] = pb[2];
            }
            out.push({ r, f, b, n });
          }
          return out;
        };
        /** Visible side quads, far to near, with their shade (a reflection keeps the shade of what it mirrors). */
        const sides = (proj, mirror) => visibleSides(mesh, cam, mirror).map(q => {
          const p = proj[q.ring];
          return { f: p.f, b: p.b, i: q.i * 3, j: q.j * 3, below: q.below, c: shade(mirror === undefined ? q.n : [q.n[0], -q.n[1], q.n[2]]) };
        });
        const quad = q => { ctx.beginPath(); ctx.moveTo(q.f[q.i], q.f[q.i + 1]); ctx.lineTo(q.f[q.j], q.f[q.j + 1]); ctx.lineTo(q.b[q.j], q.b[q.j + 1]); ctx.lineTo(q.b[q.i], q.b[q.i + 1]); ctx.closePath(); };
        /** The visible cap: front when it faces the camera, else back. */
        const capOf = mirror => { const v = visibleCap(mesh, cam, mirror); return { key: v.side === 'front' ? 'f' : 'b', n: v.n, c: shade(v.n) }; };
        const capPath = (proj, k) => {
          ctx.beginPath();
          for (const p of proj) { const a = p[k]; ctx.moveTo(a[0], a[1]); for (let i = 1; i < p.n; i++) ctx.lineTo(a[i * 3], a[i * 3 + 1]); ctx.closePath(); }
        };
        const bbox = (proj, k) => {
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          for (const p of proj) for (let i = 0; i < p.n; i++) { const x = p[k][i * 3], y = p[k][i * 3 + 1]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
          return [x0, y0, x1, y1];
        };

        // Floor reflection: the mirrored solid, fading with distance below the floor.
        const floor = cam.worldPoint(0, floorY, 0), fadeLen = 0.55 * (mesh.maxY - mesh.minY);
        const mproj = pass(floorY);
        for (const q of sides(mproj, floorY)) {
          const a = m.reflect * clamp(1 - q.below / fadeLen) * 0.8;
          if (a <= 0.004) continue;
          quad(q); ctx.fillStyle = css(q.c, a); ctx.fill();
        }
        const mcap = capOf(floorY), [, my0, , my1] = bbox(mproj, mcap.key);
        const rg = ctx.createLinearGradient(0, Math.min(floor[1], my0), 0, Math.min(my1, floor[1] + fadeLen * H * 0.5 * 1.4));
        rg.addColorStop(0, css(mcap.c, m.reflect)); rg.addColorStop(1, css(mcap.c, 0));
        capPath(mproj, mcap.key); ctx.fillStyle = rg; ctx.fill('evenodd');

        // Contact shadow: a soft ellipse on the floor under the object.
        const ex = cam.worldPoint(mesh.radius, floorY, 0), ez = cam.worldPoint(0, floorY, mesh.radius);
        const rx = Math.max(4, Math.abs(ex[0] - floor[0]) * 1.05), ry = Math.max(3, Math.abs(ez[1] - floor[1]) * 1.1 + H * 0.012);
        ctx.save();
        ctx.translate(floor[0], floor[1]); ctx.scale(1, ry / rx);
        const sh = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
        sh.addColorStop(0, `rgba(0,0,0,${luminance(s.bg) > 0.5 ? 0.32 : 0.6})`); sh.addColorStop(0.55, 'rgba(0,0,0,0.18)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = sh; ctx.beginPath(); ctx.arc(0, 0, rx, 0, 2 * Math.PI); ctx.fill();
        ctx.restore();

        // The object: sides far to near (stroked in their own colour to close anti-aliasing seams), then the cap.
        const proj = pass(undefined);
        ctx.lineWidth = 1;
        for (const q of sides(proj, undefined)) { const c = css(q.c); quad(q); ctx.fillStyle = c; ctx.fill(); ctx.strokeStyle = c; ctx.stroke(); }
        const cap = capOf(undefined), [x0, y0, x1, y1] = bbox(proj, cap.key), w = x1 - x0, h = y1 - y0;
        const lx = key[0] * w * 0.5, mx = x0 + w / 2, cg = ctx.createLinearGradient(mx + lx, y0, mx - lx, y1);
        cg.addColorStop(0, css(cap.c.map(v => v * 1.08 + 0.02))); cg.addColorStop(1, css(cap.c.map(v => v * 0.7)));
        capPath(proj, cap.key); ctx.fillStyle = cg; ctx.fill('evenodd');
        // Strip lights: one sweep across the face during the turn, and a chamfer catch-light on its edge.
        if (s.strips) {
          const q = easeOutCubic(clamp((phase - 0.08) / Math.max(0.2, s.turnEnd - 0.1))), u = x0 - 0.35 * w + q * 1.7 * w, band = Math.max(8, w * 0.16), lean = h * 0.35;
          ctx.save();
          capPath(proj, cap.key); ctx.clip('evenodd');
          const pl = Math.hypot(h, 2 * lean) || 1, px = (h / pl) * band, py = ((2 * lean) / pl) * band, ym = (y0 + y1) / 2;
          const sg = ctx.createLinearGradient(u - px, ym - py, u + px, ym + py);
          const a = m.strip * Math.sin(Math.PI * clamp(q * 1.05));
          sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, `rgba(255,255,255,${Math.round(a * 1000) / 1000})`); sg.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = sg; ctx.beginPath(); ctx.moveTo(u - band - lean, y1); ctx.lineTo(u - band + lean, y0); ctx.lineTo(u + band + lean, y0); ctx.lineTo(u + band - lean, y1); ctx.closePath(); ctx.fill();
          ctx.restore();
        }
        const eg = ctx.createLinearGradient(x0, y0, x1, y1);
        eg.addColorStop(0, `rgba(255,255,255,${m.edge})`); eg.addColorStop(0.5, `rgba(255,255,255,${m.edge * 0.25})`); eg.addColorStop(1, css(s.accent, m.edge * 0.8));
        capPath(proj, cap.key); ctx.strokeStyle = eg; ctx.lineWidth = Math.max(1, H * 0.0022); ctx.stroke();

        // Headline: ultra-thin, wide tracked, upper third, after the turn.
        const ha = s.headline ? easeInOutSine(clamp((phase - s.headlineAt) / Math.max(1e-6, s.fade))) : 0;
        if (ha > 0) {
          // Ultra-thin and wide tracked, shrunk to keep a long headline inside a narrow frame.
          let size = Math.round(H * 0.075);
          ctx.font = `200 ${size}px ${s.font}`; ctx.letterSpacing = '0px';
          const wide = ctx.measureText(s.headline).width + size * 0.14 * s.headline.length;
          if (wide > width * 0.9) size = Math.max(8, Math.floor((size * width * 0.9) / wide));
          ctx.globalAlpha = ha; ctx.font = `200 ${size}px ${s.font}`; ctx.letterSpacing = `${Math.round(size * 0.14)}px`;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = css(s.ink);
          ctx.fillText(s.headline, cx, height * 0.17 + (1 - ha) * H * 0.02);
        }
        ctx.restore();
      },
      dispose() {},
    };
  },
  text(params, phase) {
    const headline = params.headline ?? '', t = timing(params);
    return headline && phase >= t.headlineAt + t.fade / 2 ? headline : '';
  },
};
