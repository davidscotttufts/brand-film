// The dressing: what makes a layout read as a real place. Racking with stock,
// closed doors with numbers, the brand's sign and trailer livery, people and
// trucks going about the floor, yard markings. None of it is simulated or
// counted, all of it is generic, and everything that moves reads the time.
import {
  AnimationMixer, BoxGeometry, CanvasTexture, Color, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Vector3, Quaternion,
} from 'three';
import { makePerson } from 'openflow3d/cinema';
import { drawn, hex, mixed, seeded } from './look.js';

const unit = new BoxGeometry(1, 1, 1);
const solid = (color, o = {}) => new MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1, ...o });
function block(to, m, w, h, d, x, y, z, name = '') {
  const b = new Mesh(unit, m);
  b.scale.set(w, h, d); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; b.name = name;
  to.add(b);
  return b;
}
/** Many boxes as one draw call: [[w, h, d, x, y, z, colour?], …]. */
function boxes(to, m, list, name) {
  if (!list.length) return null;
  const mesh = new InstancedMesh(unit, m, list.length), at = new Matrix4(), p = new Vector3(), s = new Vector3(), q = new Quaternion();
  list.forEach(([w, h, d, x, y, z, c], i) => { mesh.setMatrixAt(i, at.compose(p.set(x, y, z), q, s.set(w, h, d))); if (c) mesh.setColorAt(i, c); });
  mesh.castShadow = mesh.receiveShadow = true; mesh.name = name;
  mesh.computeBoundingSphere();
  to.add(mesh);
  return mesh;
}

/** A carton's faces: board, tape and a small label. */
const cartonSkin = () => drawn([256, 256], (g, w, h) => {
  const r = seeded(3);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(90,60,30,${0.05 * r()})`; g.fillRect(0, r() * h, w, 1); }
  g.fillStyle = 'rgba(120,84,48,.32)'; g.fillRect(w * 0.46, 0, w * 0.08, h);
  g.fillStyle = 'rgba(70,45,20,.28)'; g.fillRect(0, 0, w, 3); g.fillRect(0, h - 3, w, 3); g.fillRect(0, 0, 3, h); g.fillRect(w - 3, 0, 3, h);
  g.fillStyle = '#f7f6f2'; g.fillRect(w * 0.62, h * 0.56, w * 0.26, h * 0.2); g.fillStyle = '#4a4a4a';
  for (let i = 0; i < 12; i++) g.fillRect(w * (0.645 + i * 0.018), h * 0.6, 1 + (i % 3), h * 0.09);
}, { repeat: false });

/** Pallet racking along x, stocked from a seed: some bays are empty, as they are in life. */
function racking(to, racks, c) {
  const upright = solid(mixed(c.accent, '#2d3740', 0.62), { metalness: 0.35, roughness: 0.45 }), beam = solid(hex(c.accent), { metalness: 0.2, roughness: 0.45 });
  const wood = solid('#a98258', { roughness: 0.9 }), goods = solid('#ffffff', { map: cartonSkin(), roughness: 0.88, metalness: 0 });
  const U = [], B = [], W = [], G = [];
  racks.forEach((r, ri) => {
    const rnd = seeded(101 + ri * 17), bay = 2.8, n = Math.floor(r.length / bay), deep = 1.05, H = 1.75, levels = r.levels ?? 4;
    for (let row = 0; row < (r.depth ?? 1); row++) {
      const z = r.z + row * (deep + 0.2);
      for (let i = 0; i <= n; i++) for (const dz of [-deep / 2, deep / 2]) U.push([0.1, levels * H + 0.4, 0.09, r.x + i * bay, (levels * H + 0.4) / 2, z + dz]);
      for (let i = 0; i < n; i++) for (let l = 0; l < levels; l++) {
        const y = l * H, cx = r.x + (i + 0.5) * bay;
        if (l) for (const dz of [-deep / 2, deep / 2]) B.push([bay - 0.1, 0.12, 0.05, cx, y, z + dz]);
        for (const side of [-0.66, 0.66]) {
          if (rnd() < 0.16) continue;
          const base = y + (l ? 0.06 : 0);
          W.push([1.2, 0.13, 0.98, cx + side, base + 0.07, z]);
          const tone = new Color('#c9a67c').lerp(new Color(rnd() < 0.16 ? '#eeebe4' : '#a5835c'), rnd() * 0.8), tall = 0.62 + rnd() * 0.72;
          if (rnd() < 0.5) G.push([1.12, tall, 0.92, cx + side, base + 0.13 + tall / 2, z, tone]);
          else { const rows = rnd() < 0.5 ? 2 : 3; for (let k = 0; k < rows; k++) for (const dx of [-0.29, 0.29]) for (const dz of [-0.24, 0.24]) G.push([0.55, tall / rows - 0.015, 0.45, cx + side + dx, base + 0.13 + (k + 0.5) * (tall / rows), z + dz, tone.clone().offsetHSL(0, 0, (rnd() - 0.5) * 0.07)]); }
        }
      }
    }
  });
  boxes(to, upright, U, 'rack-uprights'); boxes(to, beam, B, 'rack-beams'); boxes(to, wood, W, 'rack-pallets'); boxes(to, goods, G, 'rack-goods');
}

/** The brand's mark as a texture: the supplied file, else its name in the headline face. */
export async function markTexture({ logo, name, font, color }) {
  if (logo) {
    const img = new Image(); img.src = logo; await img.decode();
    const w = 1024, h = Math.max(64, Math.round((w * (img.naturalHeight || 1)) / (img.naturalWidth || 4)));
    const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h);
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 16;
    return { texture: t, ratio: w / h };
  }
  const c = document.createElement('canvas'), g = c.getContext('2d'), face = `700 180px ${font}`;
  g.font = face; c.width = Math.ceil(g.measureText(name).width) + 40; c.height = 240;
  g.font = face; g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(name, 20, 126);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 16;
  return { texture: t, ratio: c.width / c.height };
}
const decal = (mark, width, o = {}) => {
  const m = new Mesh(new PlaneGeometry(width, width / mark.ratio), new MeshStandardMaterial({ map: mark.texture, transparent: true, roughness: 0.5, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, ...o }));
  m.name = 'brand-mark'; m.renderOrder = 3; m.receiveShadow = true;
  return m;
};

/** The building: cladding, a brand band, its sign, the doors and their numbers. */
function facade(view, building, spec, dress, c, mark, font) {
  if (!building) return () => {};
  const H = spec.height ?? 10, wallColor = mixed('#e9eaea', c.card, 0.35), clad = drawn([256, 8], (g, w, h) => { for (let x = 0; x < w; x++) { const v = 128 + 70 * Math.sin((x / w) * Math.PI * 16) ** 3; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, 0, 1, h); } }, { color: false });
  for (const w of building.walls) {
    const alongX = w.geometry.parameters.width > w.geometry.parameters.depth, L = alongX ? w.geometry.parameters.width : w.geometry.parameters.depth;
    const m = w.material; m.color.copy(wallColor); m.roughness = 0.55; m.metalness = 0.25; m.bumpMap = clad; m.bumpScale = 1.5;
    const uv = w.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * L) / 3.2);
  }
  building.roof.traverse((o) => { if (o.isMesh) { o.material.color.set('#b9bec2'); o.material.roughness = 0.8; } });
  const out = new Group(); out.name = 'facade';
  const side = building.sides.find((s) => s.name === 'side:z1') ?? building.group, z = spec.z1 + (spec.thickness ?? 0.25) / 2;
  side.add(out);
  const parts = [], keep = (o) => { o.traverse?.((x) => { if (x.isMesh) parts.push(x); }); return o; };
  const band = solid(hex(c.accent), { roughness: 0.5, transparent: true }); keep(block(out, band, spec.x1 - spec.x0 + 0.5, 0.5, 0.06, (spec.x0 + spec.x1) / 2, H - 0.55, z + 0.03, 'brand-band'));
  if (dress.sign && mark) { const s = decal(mark, Math.min(dress.sign.width ?? 10, 3 * mark.ratio)); s.position.set(dress.sign.at, dress.sign.y ?? H * 0.7, z + 0.06); out.add(s); parts.push(s); }
  const docks = [...view.sim.nodes].filter((n) => n.constructor.name && n.trailer && n.frame).map((n) => n.frame.origin.x);
  const foam = solid('#1e2022', { roughness: 0.95, transparent: true }), panel = solid('#d6d9db', { roughness: 0.6, transparent: true }), line = solid('#a9aeb2', { transparent: true });
  (dress.doors ?? []).forEach((x, i) => {
    for (const s of [-1, 1]) keep(block(out, foam, 0.42, 4.5, 0.5, x + s * 1.78, 2.25, z + 0.25, 'shelter'));
    keep(block(out, foam, 4, 0.5, 0.5, x, 4.4, z + 0.25, 'shelter'));
    if (!docks.some((d) => Math.abs(d - x) < 0.5)) { keep(block(out, panel, 3.2, 4.2, 0.08, x, 2.1, z - 0.02, 'door')); for (let k = 1; k < 7; k++) keep(block(out, line, 3.2, 0.03, 0.02, x, k * 0.6, z + 0.03, 'door-line')); }
    const t = drawn([256, 256], (g) => { g.fillStyle = c.accent; g.fillRect(0, 0, 256, 256); g.fillStyle = '#ffffff'; g.font = `700 170px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), 128, 138); }, { repeat: false });
    const plate = new Mesh(new PlaneGeometry(1.05, 1.05), new MeshStandardMaterial({ map: t, roughness: 0.6, transparent: true })); plate.position.set(x, 5.5, z + 0.05); plate.name = 'door-number'; out.add(plate); parts.push(plate);
  });
  // What hangs on the wall fades with it.
  const wall = building.walls.find((w) => w.name === 'wall:z1');
  return () => { const k = wall?.material.transparent ? wall.material.opacity : 1; for (const p of parts) { p.material.opacity = k; p.visible = k > 0.02; p.castShadow = k > 0.5; } };
}

/** White lines between the doors, out in the yard. */
function yardLines(scene, dress, spec) {
  if (!dress.yard || !spec) return;
  const paint = solid('#eceae4', { roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -60 }), list = [], xs = dress.doors ?? [];
  const mids = xs.slice(1).map((x, i) => (x + xs[i]) / 2).concat(xs.length ? [xs[0] - 2.75, xs.at(-1) + 2.75] : []);
  for (const x of mids) list.push([0.14, 0.012, 17, x, 0.035, spec.z1 + 10.5]);
  for (let x = spec.x0 - 10; x < spec.x1 + 26; x += 5) list.push([2.6, 0.012, 0.16, x, 0.035, spec.z1 + 42]);
  const m = boxes(scene, paint, list, 'yard-lines'); if (m) m.castShadow = false;
}

/** The truck at each door: the sample tractor on the engine's steering, brand colours, and walls that clear to show the load. */
function livery(view, dress, c, mark, models) {
  const trucks = new Map(), cab = models.tractor;
  return (t) => {
    view.scene.traverse((o) => { if (o.name === 'truck:tractor-trailer' && !trucks.has(o)) trucks.set(o, null); });
    for (const [g, done] of trucks) {
      if (done) continue;
      const find = (n) => { const l = []; g.traverse((o) => { if (o.name === n) l.push(o); }); return l; };
      const walls = [...find('wall-left'), ...find('wall-right'), ...find('nose'), ...find('rear-door')], roof = find('roof')[0], stripes = find('stripe');
      const skin = walls[0].material; skin.color.set('#f4f5f5'); skin.roughness = 0.35; skin.metalness = 0.15;
      for (const s of stripes) s.visible = false;
      const wheels = [], turning = []; g.traverse((o) => { if (o.name === 'wheel') turning.push(o); });
      const body = g.getObjectByName('body'), L = walls[0].geometry.parameters.width, marks = [];
      const bar = solid(hex(c.accent), { transparent: true, roughness: 0.4 });
      for (const s of [-1, 1]) {
        marks.push(block(body, bar, L, 0.22, 0.012, L / 2, 1.42, s * 1.285, 'livery'));
        if (mark) { const d = decal(mark, Math.min(6.2, 1.5 * mark.ratio)); d.position.set(L / 2, 2.75, s * 1.292); if (s < 0) d.rotation.y = Math.PI; body.add(d); marks.push(d); }
      }
      const tractor = g.getObjectByName('tractor');
      if (cab && tractor) {
        for (const o of tractor.children) o.visible = false;
        const copy = cab.clone(true); tractor.add(copy);
        copy.traverse((o) => { if (o.name === 'roll' || o.name === 'roll-steer') wheels.push(o); });
      } else if (tractor) tractor.traverse((o) => { if (o.name === 'cab' || o.name === 'hood') o.material.color.copy(hex(c.accent)); });
      let dock = g.parent; while (dock && !/^dock:/.test(dock.name)) dock = dock.parent;
      trucks.set(g, { walls, roof, skin, marks, wheels, turning, id: dock?.name.slice(5) });
    }
    for (const tr of trucks.values()) {
      if (!tr) continue;
      const keys = dress.seeThrough?.[tr.id], k = keys === undefined ? 0 : typeof keys === 'number' ? keys : keyed(keys, t), solidness = 1 - 0.88 * k;
      tr.skin.opacity = solidness; tr.skin.depthWrite = k < 0.02; tr.skin.transparent = k >= 0.02;
      for (const w of tr.walls) { w.castShadow = k < 0.5; w.renderOrder = k < 0.02 ? 0 : 2; }
      if (tr.roof) { tr.roof.visible = k < 0.98; tr.roof.castShadow = k < 0.5; }
      // The sample tractor's wheels follow the engine's own: how far it has rolled, and how it steers.
      const spin = (-(tr.turning[0]?.rotation.y ?? 0) * 0.5) / 0.58, steer = tr.turning.at(-1)?.parent.rotation.y ?? 0;
      for (const w of tr.wheels) w.rotation.set(0, w.name === 'roll-steer' ? steer : 0, spin);
      for (const m of tr.marks) { m.material.opacity = 1 - 0.8 * k; m.castShadow = false; }
    }
  };
}
export const keyed = (keys, t) => { if (t <= keys[0][0]) return keys[0][1]; for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) { const [a, x] = keys[i - 1], [b, y] = keys[i], u = (t - a) / (b - a || 1); return x + (y - x) * u * u * (3 - 2 * u); } return keys.at(-1)[1]; };

/** A hand trolley with cartons on it; its handles are where the engine's people put their hands. */
function trolley(c) {
  const g = new Group(), steel = solid('#9aa2aa', { metalness: 0.6, roughness: 0.35 }), board = solid('#ffffff', { map: cartonSkin(), roughness: 0.9 });
  const deck = solid(hex(c.accent), { roughness: 0.5 });
  block(g, deck, 0.95, 0.05, 0.6, 0.15, 0.22, 0); block(g, deck, 0.95, 0.05, 0.6, 0.15, 0.75, 0);
  for (const x of [-0.31, 0.6]) for (const z of [-0.27, 0.27]) block(g, steel, 0.035, x < 0 ? 0.9 : 0.6, 0.035, x, x < 0 ? 0.55 : 0.4, z);
  block(g, steel, 0.035, 0.035, 0.58, -0.35, 1, 0);
  for (const [w, h, d, x, y, z, k] of [[0.42, 0.3, 0.4, -0.02, 0.93, 0, '#b98653'], [0.34, 0.24, 0.42, 0.39, 0.9, 0, '#c99a66'], [0.5, 0.28, 0.42, 0.15, 0.39, 0, '#a97845']]) { const b = block(g, board.clone(), w, h, d, x, y, z); b.material.color.set(k); }
  return g;
}

/** People and trucks along their paths, there and back again. */
function movers(view, dress, c, models) {
  const out = [], { scene } = view, figures = models.people;
  if (figures) (dress.people ?? []).forEach((p, i) => {
    const { object, model } = figures.copyFor(1000 + i * 7), carry = p.action === 'carry';
    const who = makePerson({ object, animations: model.animations ?? [], path: p.path.map(([x, z]) => ({ x, z })), start: p.start ?? -20 - i * 13, speed: p.speed ?? (p.action === 'push' ? 1 : 1.25), loop: true, action: p.action ?? 'walk', box: { length: 0.4, width: 0.5 }, cart: p.action === 'push' ? trolley(c) : null });
    who.group.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; } });
    scene.add(who.group);
    const box = carry ? block(scene, solid('#ffffff', { map: cartonSkin(), color: '#bb8957' }), 0.4, 0.3, 0.5, 0, 0, 0) : null;
    out.push((t) => { who.update(t); if (box) { const a = who.at(t); box.position.set(a.x + Math.cos(a.yaw) * 0.42, 1.08, a.z - Math.sin(a.yaw) * 0.42); box.rotation.y = a.yaw; } });
  });
  // A film's own equipment, standing where it is put; a clip in its file plays on simulation time.
  for (const p of dress.props ?? []) {
    const made = models[`make:prop:${p.model.replace(/^prop:/, '')}`]?.();
    if (!made) throw new Error(`dress.props: no model "${p.model}" (name it under "models" as "prop:<name>")`);
    const [x, y, z] = p.at.length === 3 ? p.at : [p.at[0], 0, p.at[1]], o = made.object;
    o.position.set(x, y, z); o.rotation.y = ((p.yaw ?? 0) * Math.PI) / 180;
    o.traverse((m) => { if (m.isMesh) m.castShadow = m.receiveShadow = true; }); scene.add(o);
    if (!p.clip) continue;
    const clip = made.animations.find((c) => c.name === p.clip);
    if (!clip) throw new Error(`dress.props: "${p.model}" has no animation "${p.clip}" (it has ${made.animations.map((c) => c.name).join(', ') || 'none'})`);
    const mixer = new AnimationMixer(o); mixer.clipAction(clip).play();
    out.push((t) => mixer.setTime(Math.max(0, (t - (p.start ?? 0)) * (p.speed ?? 1))));
  }
  for (const v of dress.vehicles ?? []) {
    const src = models[v.model]; if (!src) continue;
    const o = src.clone(true); o.traverse((m) => { if (m.isMesh) m.castShadow = m.receiveShadow = true; }); scene.add(o);
    const [a, b] = v.path, L = Math.hypot(b[0] - a[0], b[1] - a[1]), speed = v.speed ?? 2, turn = 3;
    out.push((t) => {
      // Out, a three-second turn, back, and another turn.
      const leg = L / speed, T = 2 * (leg + turn), u = (((t + (v.start ?? 0)) % T) + T) % T, back = u >= leg + turn, w = back ? u - leg - turn : u;
      const k = Math.min(1, w / leg), s = back ? 1 - k : k, h = Math.atan2(-(b[1] - a[1]), b[0] - a[0]), spin = w > leg ? ((w - leg) / turn) ** 2 * (3 - (2 * (w - leg)) / turn) : 0;
      o.position.set(a[0] + (b[0] - a[0]) * s, 0, a[1] + (b[1] - a[1]) * s); o.rotation.y = h + (back ? Math.PI : 0) + spin * Math.PI;
    });
  }
  return out;
}

/** Dresses the view. Returns the function that poses everything for a simulation second. */
export function dressScene(view, { dress = {}, cinema, building, colors, mark, font, models, site = false }) {
  if (site) { const acts = movers(view, dress, colors, models); return { update: (t) => { for (const a of acts) a(t); }, after() {} }; }
  const group = new Group(); group.name = 'dressing'; view.scene.add(group);
  if (dress.racks?.length) racking(group, dress.racks, colors);
  const wall = facade(view, building, cinema.building ?? {}, dress, colors, mark, font);
  yardLines(group, dress, cinema.building);
  const acts = [livery(view, dress, colors, mark, models), ...movers(view, dress, colors, models)];
  return { update: (t) => { for (const a of acts) a(t); }, after: wall };
}
