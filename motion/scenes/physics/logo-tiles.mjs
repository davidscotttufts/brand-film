/**
 * logo-tiles: a block mark assembled from tiles.
 *
 * The mark is a grid of rectangular tiles (optionally a shape: `cells` rows of
 * "1" for a tile and "0" for a gap) cut from the brand's accent fill or from a
 * simple drawn pattern of it (gradient, checker or stripes; no SVG, no images). Each
 * tile starts from a seeded scatter above the frame, flies ballistically with
 * spin, then a critically damped spring pulls it onto its slot
 * (`tumbleToTarget`, core/physics.mjs). The landing pose is exact, so the
 * finished mark is pixel-identical to a static one. The brand name is wiped in
 * under the mark after the last tile lands.
 */
import { tumbleToTarget } from '../../core/physics.mjs';
import { mulberry32, easeOutCubic } from '../../core/easing.mjs';
import { mix } from '../../color.mjs';
import { clamp, finite, resetState, shade, seconds } from './common.mjs';

const DEFAULTS = { name: 'Your brand', font: 'sans-serif', cols: 4, rows: 4, gap: 0.06, seed: 11, duration: 4, pattern: { kind: 'gradient' } };
const KINDS = ['solid', 'gradient', 'checker', 'stripes'];

/** Mark geometry and every tile's motion; exported for tests. */
export function tileLayout(rawParams, width, height) {
  const p = { ...DEFAULTS, ...rawParams };
  const shape = Array.isArray(p.cells) && p.cells.length ? p.cells.slice(0, 8).map(r => String(r).slice(0, 8)) : null;
  const cols = shape ? Math.max(1, ...shape.map(r => r.length)) : clamp(Math.floor(finite(p.cols, 4)), 1, 8);
  const rows = shape ? shape.length : clamp(Math.floor(finite(p.rows, 4)), 1, 8);
  const side = Math.min(width, height) * 0.34, cell = side / Math.max(cols, rows), markW = cell * cols, markH = cell * rows;
  const left = (width - markW) / 2, top = height * 0.42 - markH / 2;
  const rand = mulberry32(finite(p.seed, 11)), g = height * 1.6, tiles = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (shape && shape[r][c] !== '1') continue;  // a gap in the mark
    const to = { x: left + (c + 0.5) * cell, y: top + (r + 0.5) * cell, angle: 0 };
    const from = { x: width * (-0.15 + 1.3 * rand()), y: -height * (0.15 + 0.35 * rand()), angle: (rand() - 0.5) * Math.PI * 2 };
    const flight = 0.5 + 0.25 * rand(), aim = 0.8 + 0.12 * rand(), delay = 0.4 * rand();
    // Aim the throw at the slot but fall a little short; the spring does the rest.
    const velocity = { x: ((to.x - from.x) / flight) * aim, y: ((to.y - from.y - (g * flight * flight) / 2) / flight) * aim, angle: (rand() - 0.5) * 9 };
    const motion = tumbleToTarget({ from, velocity, to, gravity: g, flight, settle: 0.65, omega: 9 });
    tiles.push({ row: r, col: c, to, delay, motion, landAt: delay + motion.landTime });
  }
  const landed = tiles.reduce((m, t) => Math.max(m, t.landAt), 0);
  return { cols, rows, cell, left, top, markW, markH, tiles, landed, nameAt: landed + 0.15 };
}

/** Pose of every tile at a phase (pixels, radians). */
export function tilePoses(params, phase, width, height) {
  const L = tileLayout(params, width, height), t = seconds(phase, Math.max(1, finite({ ...DEFAULTS, ...params }.duration, 4)));
  return { layout: L, poses: L.tiles.map(tile => tile.motion.at(t - tile.delay)), t };
}

function tileFill(ctx, p, L, tile, size) {
  const kind = KINDS.includes(p.pattern?.kind) ? p.pattern.kind : 'solid';
  const [a, b] = [p.color, p.tone ?? shade(p.color, -0.35)];
  // Local coordinates: the tile centre is the origin, so mark point P sits at P − slot centre.
  const ox = L.left - tile.to.x, oy = L.top - tile.to.y;
  if (kind === 'gradient') {
    const gr = ctx.createLinearGradient(ox, oy, ox + L.markW, oy + L.markH);
    gr.addColorStop(0, a); gr.addColorStop(1, b); ctx.fillStyle = gr;
  } else ctx.fillStyle = kind === 'checker' && (tile.row + tile.col) % 2 ? b : a;
  ctx.fillRect(-size / 2, -size / 2, size, size);
  if (kind === 'stripes') {
    ctx.save(); ctx.beginPath(); ctx.rect(-size / 2, -size / 2, size, size); ctx.clip();
    ctx.fillStyle = b;
    const band = L.cell * 0.35, span = L.markW + L.markH;
    for (let s = 0; s < span; s += band * 2) {
      // Diagonal band of the mark: points with s ≤ (x + y) − (left + top) < s + band.
      const x0 = ox + s;
      ctx.beginPath(); ctx.moveTo(x0, oy); ctx.lineTo(x0 + band, oy); ctx.lineTo(x0 + band - L.markH, oy + L.markH); ctx.lineTo(x0 - L.markH, oy + L.markH); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
}

export default {
  id: 'logo-tiles',
  title: 'Logo tiles',
  summary: 'Tiles tumble in from above, spin and spring onto their slots to assemble a block mark; the brand name wipes in beneath.',
  context: '2d',
  fit: 'fill',
  ground: 'stage',
  params: {
    type: 'object', additionalProperties: false, required: ['name'],
    properties: {
      name: { type: 'string', maxLength: 40 },
      cells: { type: 'array', minItems: 1, maxItems: 8, items: { type: 'string', pattern: '^[01]{1,8}$' } },
      cols: { type: 'integer', minimum: 1, maximum: 8 }, rows: { type: 'integer', minimum: 1, maximum: 8 }, gap: { type: 'number', minimum: 0, maximum: 0.3 },
      seed: { type: 'integer' }, duration: { type: 'number', minimum: 2, maximum: 20 },
      pattern: { type: 'object', additionalProperties: false, properties: { kind: { enum: KINDS } } },
    },
  },
  example: { name: 'Your brand', cols: 4, rows: 4, seed: 11, pattern: { kind: 'gradient' } },
  style: (T) => ({ color: T.fill, tone: mix(T.fill, T.ink, 0.45), ink: T.ink, font: T.font.headline }),
  events: (params) => {
    const p = { ...DEFAULTS, ...params }, L = tileLayout(p, 1280, 720), D = Math.max(1, finite(p.duration, 4));
    return [{ name: 'landed', phase: clamp(L.landed / D) }, ...(p.name ? [{ name: 'name', phase: clamp(L.nameAt / D) }] : [])];
  },
  init(ctx) {
    return {
      draw({ phase, params, width, height }) {
        const p = { ...DEFAULTS, ...params }, { layout: L, poses, t } = tilePoses(p, phase, width, height);
        const size = L.cell * (1 - clamp(finite(p.gap, 0.06), 0, 0.3));
        ctx.save();
        resetState(ctx);
        for (let i = 0; i < poses.length; i++) {
          const pose = poses[i], tile = L.tiles[i];
          if (pose.y < -size || pose.y > height + size || pose.x < -size || pose.x > width + size) continue;  // off frame
          const c = Math.cos(pose.angle), s = Math.sin(pose.angle);
          ctx.setTransform(c, s, -s, c, pose.x, pose.y);
          tileFill(ctx, p, L, tile, size);
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const k = easeOutCubic(clamp((t - L.nameAt) / 0.7));
        if (k > 0 && p.name) {
          let fontPx = Math.round(Math.min(width, height) * 0.1);
          ctx.font = `700 ${fontPx}px ${p.font}`;
          const wide = ctx.measureText(p.name).width;
          if (wide > width * 0.86) { fontPx = Math.max(6, Math.floor((fontPx * width * 0.86) / wide)); ctx.font = `700 ${fontPx}px ${p.font}`; }
          const y = L.top + L.markH + Math.min(width, height) * 0.06 + (1 - k) * height * 0.015; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillStyle = p.ink;
          const w = ctx.measureText(p.name).width + fontPx;
          ctx.save(); ctx.beginPath(); ctx.rect(width / 2 - w / 2, y - fontPx * 0.2, w * k, fontPx * 1.5); ctx.clip();
          ctx.globalAlpha = clamp(k * 1.5); ctx.fillText(p.name, width / 2, y);
          ctx.restore();
        }
        ctx.restore();
      },
      dispose() {},
    };
  },
  text(params, phase) {
    const p = { ...DEFAULTS, ...params }, L = tileLayout(p, 1280, 720);
    return seconds(phase, Math.max(1, finite(p.duration, 4))) > L.nameAt ? String(p.name).slice(0, 1000) : '';
  },
};
