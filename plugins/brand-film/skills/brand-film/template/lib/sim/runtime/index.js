// The 3D runtime behind GFX.sim: openflow3d on a canvas in the film's own page.
// `npm run sim` bundles this file with the engine into sim/build/sim.js, which
// sets window.SIM_RUNTIME; lib/motion.js does the rest (time, shots, callouts).
//
// It draws one exact moment when asked (draw), so a frame depends only on the
// simulation second and the camera it is given, never on the frames before it.
// It can also run by itself (play), for the live part of the player.
import { Box3, DefaultLoadingManager, Group, Matrix4, Vector3, WebGLRenderer } from 'three';
import { scenarioTimeline } from 'openflow3d';
import { FlowView, loadModels, peopleSlot } from 'openflow3d/three';
import { CameraPath, applyCinemaScript, applyQuality, pickQuality, qualityPixelRatio, recordTargets, shotTargets } from 'openflow3d/cinema';
import { defineSim, keepInside } from '../site.mjs';
import { balance, environment, finishing, surfaces, themeFrom } from './look.js';
import { dressScene, markTexture } from './dress.js';
import { brandTheme, docksOf, followCamera, shownKpi, siteAssets } from './site.js';

const DATA = () => globalThis.SIM_DATA ?? { sims: {}, files: {} };
const PRE = 'sim-file:';
// Models are read from the page itself: nothing is fetched, so a film works offline and over file://.
DefaultLoadingManager.setURLModifier((url) => { const i = url.indexOf(PRE); return i < 0 ? url : DATA().files[url.slice(i + PRE.length)] ?? url; });

/** Can this browser draw it at all? */
export function supported() {
  try { const c = document.createElement('canvas'); const gl = c.getContext('webgl2'); const ok = Boolean(gl); gl?.getExtension('WEBGL_lose_context')?.loseContext(); return ok; } catch { return false; }
}

/** The definition of a simulation with these settings: a starter's, or the film's own files. */
function definition(id, params) {
  const d = DATA().sims[id];
  if (!d) throw new Error(`no simulation "${id}" in sims.json (it has ${Object.keys(DATA().sims).join(', ') || 'none'}); run npm run sim`);
  return defineSim(d, params);
}

export const tourOf = (id) => definition(id).tour;
export const controlsOf = (id) => definition(id).controls;

const loaded = new Map();
/** The models a simulation names, loaded once per page. Slots of our own: people, tractor, forklift, prop:<name>. */
function modelsFor(id) {
  if (loaded.has(id)) return loaded.get(id);
  const job = (async () => {
    const slots = {}, own = {}, files = DATA().files, spec = DATA().sims[id].placed ?? {};
    for (const [slot, m] of Object.entries(spec)) {
      const s = m.people ? peopleSlot(PRE) : { ...m, src: PRE + m.src };
      if (slot === 'people') { slots.operator = s; own.people = 'operator'; } else if (/^(tractor|forklift|prop:)/.test(slot)) own[slot] = s; else slots[slot] = s;
    }
    const lib = Object.keys(slots).length ? await loadModels(slots) : null, out = { lib };
    if (own.people) out.people = lib.get('operator');
    const props = Object.entries(own).filter(([k]) => k !== 'people');
    if (props.length) {
      // Loaded as plain objects: these are placed by us, not by the engine's slots.
      const extra = await loadModels(Object.fromEntries(props.map(([k, s]) => [`load:${k}`, { tint: false, ...s, fit: 'none' }])));
      for (const [k] of props) { const m = extra.get(`load:${k}`); out[k] = m.instantiate(); if (k.startsWith('prop:')) out[`make:${k}`] = () => ({ object: m.instantiate(), animations: m.animations ?? [] }); }
      if (out.tractor) out.tractor = tractorFrom(out.tractor);
    }
    return Object.keys(files).length ? out : { lib: null };
  })();
  loaded.set(id, job);
  return job;
}
/**
 * The tractor of the sample truck, turned to face +x with its rear bogie where
 * the engine steers from, and each wheel on its own pivot so it can roll.
 */
function tractorFrom(truck) {
  const t = truck.getObjectByName('tractor') ?? truck, out = new Group(), box = new Box3();
  truck.updateMatrixWorld(true);
  const centre = (o) => box.setFromObject(o).getCenter(new Vector3()), wheels = [];
  t.traverse((o) => { if (/tire|wheel/.test(o.name)) wheels.push(o); });
  const rear = wheels.filter((w) => /rear/.test(w.name)), mid = rear.length ? rear.reduce((s, w) => s + centre(w).x, 0) / rear.length : centre(t).x;
  const body = new Group(); body.add(t); body.position.x = -mid; out.add(body);
  body.updateMatrixWorld(true);
  for (const w of wheels) { const c = centre(w), pivot = new Group(); pivot.name = /front/.test(w.name) ? 'roll-steer' : 'roll'; pivot.position.copy(c); out.add(pivot); pivot.updateMatrixWorld(true); pivot.attach(w); }
  t.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  const turned = new Group(); turned.add(out); out.rotation.y = Math.PI; turned.position.x = -0.25; turned.name = 'tractor-model';
  return turned;
}

/**
 * A simulation on the stage.
 *   create(el, id, { colors, fonts, logo, params, quality, until, shots, reduced })
 * `shots` are the engine's camera shots in FILM seconds and `clock(t)` maps a
 * film second to a simulation second: the path reads named targets through it.
 */
export async function create(el, id, o) {
  const def = definition(id, o.params), models = await modelsFor(id), mark = await markTexture({ ...o.logo, font: o.fonts.headline, color: o.colors.stage });
  const theme = def.site ? brandTheme(o.colors, def.cinema.theme, mark) : null;
  const assets = def.site ? await siteAssets({ ...def.cinema, theme }, DATA().files, mark) : null;
  return new Stage(el, id, { ...o, models, mark, theme, assets });
}

class Stage {
  constructor(el, id, o) {
    Object.assign(this, { el, id, o, params: { ...o.params }, live: false, pickers: [] });
    this.quality = o.quality ?? pickQuality();
    this.mount();
  }

  mount() {
    const { el, o } = this, def = (this.def = definition(this.id, this.params)), site = (this.site = def.site);
    this.level = o.finish ?? (this.quality === 'phone' || this.quality === 'draft' ? 'none' : 'full');
    const phone = this.quality === 'phone', low = phone || this.quality === 'draft'; // low: no shadows, one pixel a pixel
    const renderer = (this.renderer = new WebGLRenderer({ antialias: !phone && this.level === 'none', preserveDrawingBuffer: true, powerPreference: phone ? 'low-power' : 'high-performance' }));
    const raw = renderer.render.bind(renderer);
    // Every draw of the view goes through the finishing passes; while a moment is being set up, none is drawn.
    let busy = false, quiet = true;
    renderer.render = (scene, camera) => {
      // (A target, such as the light's map, is not the screen: that is always drawn.)
      if (quiet && !busy && !renderer.getRenderTarget()) return undefined;
      if (site || busy || !this.view || scene !== this.view.scene) return raw(scene, camera);
      busy = true;
      try { this.balance?.(); this.dressing?.after(); this.finish.draw(raw); } finally { busy = false; }
      return undefined;
    };
    this.hush = (fn) => { quiet = true; try { fn(); } finally { quiet = false; } };
    const spec = def.scenario, T = spec.duration;
    this.timeline = scenarioTimeline(spec, { checkpoints: { every: Math.max(20, T / 10), keep: 10, horizon: T } });
    this.view = new FlowView({ container: el, source: this.timeline, renderer, models: models(o), theme: themeFrom(o.colors), autoplay: false, quality: low ? 'low' : 'high', tooltip: true, keyboard: false, strings: { keyboardHelp: '' }, reducedMotion: o.reduced, batch: false });
    const { view } = this;
    view.scene.add(view.perspective);
    const script = { ...def.cinema, quality: this.quality, ...(site ? { theme: o.theme } : {}) };
    delete script.camera;
    const follow = site ? followCamera(script, spec) : null;
    // A site is lit and finished by the engine; a plain script the way film 1.6 drew it.
    if (!site) this.off = environment(renderer, view.scene);
    const film = (this.film = applyCinemaScript(view, script, { scenario: spec, assets: o.assets, capture: true, reducedMotion: o.reduced }));
    if (!site) { surfaces(view); this.balance = balance(view); }
    this.finish = site ? { draw: (d) => d(view.scene, view.perspective), size() {}, dispose() {} } : finishing(renderer, view.scene, view.perspective, this.level);
    this.dressing = dressScene(view, { dress: site ? { props: def.dress.props, vehicles: def.dress.vehicles } : def.dress, cinema: def.cinema, building: site ? null : film.building, site, colors: o.colors, mark: o.mark, font: o.fonts.headline, models: o.models });
    this.aim();
    // The camera is set here, inside the engine's own frame, after its orbit controls and before walls fade.
    film.cinema.add((t) => {
      this.dressing.update(t);
      const p = this.pose;
      const cam = view.perspective;
      if (!p || this.live) { follow?.(t, cam.position, view.controls.target); return; }
      cam.position.set(p.position.x, p.position.y, p.position.z); cam.up.set(0, 1, 0); cam.lookAt(p.target.x, p.target.y, p.target.z);
      if (cam.fov !== p.fov) { cam.fov = p.fov; cam.updateProjectionMatrix(); }
      cam.updateMatrixWorld(true);
      view.controls.target.set(p.target.x, p.target.y, p.target.z);
      follow?.(t, p.position, p.target);
    });
    this.sized = '';
    this.fit();
    quiet = false;
    renderer.domElement.addEventListener('webglcontextlost', () => o.onLost?.());
    renderer.domElement.style.pointerEvents = 'none';
    view.on('frame', () => { if (this.live) this.onFrame?.(); });
    view.on('pick', (a) => { if (this.live) for (const f of this.pickers) f(a); });
    view.on('select', (l) => { if (this.live && l) for (const f of this.pickers) f({ kind: 'load', id: String(l.id), label: l.kind ?? 'load' }); });
  }

  /** The camera path for these shots, with every named target recorded first so following is smooth and seekable. */
  aim(shots = this.o.shots, clock = this.o.clock) {
    this.o.shots = shots; this.o.clock = clock;
    const ours = (n) => n !== 'selected' && !n.startsWith('loader:');
    const names = shotTargets(shots).filter(ours);
    const pins = (this.o.pins ?? []).filter((p) => typeof p === 'string' && ours(p));
    const all = [...new Set([...names, ...pins])];
    const trucks = this.film.trucks;
    const rec = all.length ? recordTargets(this.def.scenario, all, { until: Math.min(this.def.scenario.duration, this.o.until + 2), step: 0.1, find: trucks?.targetIn }) : () => null;
    this.recorded = (name, t) => this.film.loaders?.resolve(name, t) ?? rec(name, t);
    this.path = new CameraPath(shots, { resolve: undefined });
    this.path.setResolver((name, t) => this.recorded(name, clock(t)));
  }

  fit() {
    const w = this.el.clientWidth || 1920, h = this.el.clientHeight || 1080, ratio = qualityPixelRatio(this.quality, this.o.pixelRatio ?? globalThis.devicePixelRatio ?? 1), key = `${w}x${h}@${ratio}`;
    if (key === this.sized) return;
    this.sized = key; this.width = w; this.height = h;
    this.hush?.(() => this.view.resize());
    this.renderer.setPixelRatio(ratio);
    this.finish.size(w, h, ratio);
  }

  /** The camera at film second t (the engine's own path), before it is framed for the stage's shape. */
  poseAt(t) { return this.path.at(t, { reduced: this.o.reduced }); }

  /** A pose framed for this stage's shape, kept on the side of the wall it was directed on. */
  within(from, framed) { return this.site ? { ...framed, position: keepInside({ building: this.def.cinema.building, docks: docksOf(this.def.scenario) }, from.position, framed.position) } : framed; }

  /** Draw simulation second `sim` from `pose`. Returns once the frame is on the canvas. */
  draw(sim, pose) {
    this.pose = pose; this.fit();
    // Twice: on the frame a person goes from standing to working, the engine times the
    // new movement by the old one's length. The second pass has the right one, so the
    // pose is the same whichever frame was drawn before.
    const { cinema } = this.film;
    if (!this.site) {
      this.hush(() => { cinema.renderAt(sim); cinema.renderAt(sim); });
      this.renderer.render(this.view.scene, this.view.perspective);
      return;
    }
    // The first pass only sets the moment up, without the engine's lens.
    const lens = cinema.lensOn;
    cinema.lensOn = false;
    try { this.hush(() => cinema.renderAt(sim)); } finally { cinema.lensOn = lens; }
    cinema.renderAt(sim);
  }

  /** Where a point in metres, or a named thing at simulation second `sim`, is on the stage (px), and whether it is in front of the camera. */
  project(on, sim, lift = 0) {
    const p = typeof on === 'string' ? this.recorded(on, sim) : { x: on[0], y: on[1], z: on[2] };
    if (!p) return null;
    const cam = this.view.perspective, v = new Vector3(p.x, p.y + lift, p.z).applyMatrix4(new Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const depth = new Vector3(p.x, p.y + lift, p.z).applyMatrix4(cam.matrixWorldInverse).z;
    return { x: ((v.x + 1) / 2) * this.width, y: ((1 - v.y) / 2) * this.height, front: depth < 0, inside: Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && depth < 0 };
  }

  kpis() { const { sim } = this.view; return this.timeline.context.kpis.map((k) => ({ name: k.name, unit: k.unit, value: shownKpi(this.def.scenario.kpis?.find((x) => x.name === k.name), k.value(sim), this.film.loaders, sim.time) })); }

  // ---- live: the viewer has it
  get time() { return this.view.time; }
  get duration() { return this.def.scenario.duration; }
  takeOver(on) {
    this.live = on;
    const c = this.renderer.domElement;
    c.style.pointerEvents = on ? 'auto' : 'none';
    this.view.pause();
    this.view.controls.enabled = on;
    if (on) { this.view.controls.update(); this.view.renderAt(this.view.time); } else if (this.view.view !== 'orbit') this.view.setView('orbit');
  }
  play(speed) { if (speed !== undefined) this.view.speed = speed; this.view.play(); }
  pause() { this.view.pause(); }
  seek(t) { this.view.seek(Math.min(this.duration, Math.max(0, t))); }
  get playing() { return this.view.playing; }
  redraw() { if (!this.view.playing) this.view.renderAt(this.view.time); }
  /** Turn the free camera by angles in radians, from the keyboard. */
  turn(a, b) {
    const { position: p } = this.view.perspective, q = this.view.controls.target, x = p.x - q.x, y = p.y - q.y, z = p.z - q.z, r = Math.hypot(x, y, z);
    const az = Math.atan2(x, z) + a, el = Math.min(1.5, Math.max(0.06, Math.acos(Math.min(1, Math.max(-1, y / r))) + b));
    this.move({ x: q.x + r * Math.sin(el) * Math.sin(az), y: q.y + r * Math.cos(el), z: q.z + r * Math.sin(el) * Math.cos(az) }, { ...q });
  }
  zoom(k) { const { position: p } = this.view.perspective, q = this.view.controls.target; this.move({ x: q.x + (p.x - q.x) * k, y: Math.max(0.4, q.y + (p.y - q.y) * k), z: q.z + (p.z - q.z) * k }, { ...q }); }
  home() { if (this.pose) this.move(this.pose.position, this.pose.target); }
  move(at, to) { this.view.setCamera(at, to); this.redraw(); }
  /** What a picked thing is doing now, in words. */
  describe(a) {
    if (a.kind === 'load') return `${a.label}: a load on its way through`;
    if (a.kind === 'rider') return `${a.label}: a person or a vehicle at work`;
    let n; try { n = this.view.sim.node(a.id); } catch { n = null; }
    const spec = this.def.scenario.nodes.find((x) => x.id === a.id), what = { source: 'where goods come in', track: 'a conveyor', station: 'a workstation', palletizer: 'builds pallets', aisle: 'automated storage', dock: 'a dock door', fleet: 'a fleet of trucks' }[spec?.type] ?? a.kind;
    const bits = [`${a.label ?? a.id}: ${what}`];
    const now = n && this.view.describeNode?.(n, this.view.sim); if (now) bits.push(String(now).replace(/\n+/g, '. '));
    return bits.join('. ');
  }
  onPick(fn) { this.pickers.push(fn); }
  /** Rebuild with other settings at the same moment, from the same place. */
  set(params) {
    const t = this.view.time, cam = this.view.perspective, at = { ...cam.position }, to = { ...this.view.controls.target }, fov = cam.fov, playing = this.view.playing, live = this.live;
    this.params = { ...this.params, ...params };
    this.tear(); this.mount();
    this.view.perspective.fov = fov; this.view.perspective.updateProjectionMatrix();
    this.live = live;
    if (live) { this.view.setCamera(at, to); this.takeOver(true); this.view.seek(Math.min(t, this.duration)); if (playing) this.view.play(); }
  }
  setQuality(q) { this.quality = q; const keep = this.live; this.set({}); this.live = keep; }
  tear() { this.off?.(); this.film.dispose(); this.finish.dispose(); this.view.dispose(); this.renderer.dispose(); this.renderer.domElement.remove(); }
  dispose() { this.tear(); }
}
const models = (o) => o.models.lib ?? undefined;

globalThis.SIM_RUNTIME = { create, supported, tourOf, controlsOf, pickQuality, applyQuality };
