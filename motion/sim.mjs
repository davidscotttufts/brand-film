/**
 * Simulation scenes, the pure part: which simulation second and which camera
 * each film second shows. GFX.sim (dom side: sim-mount.mjs) draws them with the
 * 3D runtime that `npm run sim` builds; this module needs neither.
 *
 * A scene runs on two clocks. The camera, captions and callouts read FILM time;
 * the trucks, people and loads read SIMULATION time, mapped from it here. So a
 * shot can run a minute of work in five seconds, slow a docking down, or stop
 * the world while the camera keeps moving.
 *
 *   shots: [
 *     { at: 2,  sim: [0, 40],  camera: { kind: 'orbit', … } },       40 simulated seconds over this shot
 *     { at: 9,  speed: 2,      camera: { kind: 'follow', … } },      go on from 40 s, twice real time
 *     { at: { word: 'stops' }, speed: 0, camera: { kind: 'orbit' } }, hold; anchored to a narrated word
 *   ]
 *
 * A shot lasts until the next one starts (the last, until the scene ends).
 * `time: [[film, sim], …]` replaces every shot's own clock when a scene needs
 * one curve across its cuts.
 */
export const SHOT_KINDS = Object.freeze(['keys', 'orbit', 'dolly', 'crane', 'follow', 'hold']);
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const clean = (w) => String(w).toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * The film second a narrated word starts (or ends) at. `words` is
 * [{ take, text, start, end }] in film seconds (npm run sim writes it from
 * narration/manifest.json as window.SIM_WORDS).
 *   anchor: { word, take?, nth? (1), edge? ('start' | 'end'), offset? (0), or? }
 * `or` is the time to use when the film has no narration yet. A word that the
 * narration does not say is an error, never a guess.
 */
export function wordTime(anchor, words = []) {
  if (num(anchor)) return anchor;
  if (!anchor || typeof anchor.word !== 'string' || !anchor.word.trim()) throw new Error('a time is a number of film seconds, or { word, take?, nth?, offset?, or? }');
  const want = anchor.word.trim().split(/\s+/).map(clean), off = anchor.offset ?? 0;
  const pool = words.filter((w) => !anchor.take || w.take === anchor.take);
  if (!pool.length) {
    if (num(anchor.or)) return anchor.or + off;
    throw new Error(`no narrated words${anchor.take ? ` in take "${anchor.take}"` : ''} to anchor "${anchor.word}" to: narrate the film, run npm run sim, or give the anchor an "or" time`);
  }
  let left = anchor.nth ?? 1;
  for (let i = 0; i + want.length <= pool.length; i++) {
    if (!want.every((x, j) => clean(pool[i + j].text) === x && pool[i + j].take === pool[i].take)) continue;
    if (--left === 0) return (anchor.edge === 'end' ? pool[i + want.length - 1].end : pool[i].start) + off;
  }
  throw new Error(`the narration${anchor.take ? ` of "${anchor.take}"` : ''} does not say "${anchor.word}"${(anchor.nth ?? 1) > 1 ? ` ${anchor.nth} times` : ''}`);
}

/** Every problem with a scene's shots as plain strings (empty when they are fine). */
export function shotProblems(shots) {
  if (!Array.isArray(shots) || !shots.length) return ['a simulation scene needs at least one shot'];
  const out = [];
  shots.forEach((s, i) => {
    const at = `shot ${i + 1}${s?.id ? ` ("${s.id}")` : ''}`;
    if (!s || typeof s !== 'object') { out.push(`${at} is not an object`); return; }
    for (const k of Object.keys(s)) if (!['id', 'at', 'd', 'sim', 'speed', 'camera', 'tall', 'square', 'title', 'note'].includes(k)) out.push(`${at}: "${k}" is not a setting of a shot`);
    if (s.sim !== undefined && s.speed !== undefined) out.push(`${at}: give sim or speed, not both`);
    if (s.sim !== undefined && !(Array.isArray(s.sim) && s.sim.length === 2 && s.sim.every((x) => num(x) && x >= 0))) out.push(`${at}: sim is [from, to] in simulation seconds`);
    if (s.speed !== undefined && !num(s.speed)) out.push(`${at}: speed is simulated seconds per film second (0 holds)`);
    if (!s.camera || !SHOT_KINDS.includes(s.camera.kind)) out.push(`${at}: camera.kind must be one of ${SHOT_KINDS.join(', ')}`);
    else for (const k of ['start', 'end']) if (k in s.camera) out.push(`${at}: the camera's ${k} comes from the shot's own "at"`);
  });
  return out;
}

/**
 * Shots on the film's clock: [{ id, start, end, sim: [a, b], camera, … }].
 * With every `at` left out, the shots share [at, until] by their `d` weights
 * (a starter's own tour is written that way, so it fits any window).
 */
export function planShots(shots, { at, until, words = [] } = {}) {
  const p = shotProblems(shots);
  if (p.length) throw new Error(`simulation shots: ${p.join('; ')}`);
  if (!(until > at)) throw new Error(`a simulation scene needs at and until (film seconds), until after at; got ${at} and ${until}`);
  const free = shots.every((s) => s.at === undefined);
  const total = shots.reduce((sum, s) => sum + (s.d ?? 1), 0);
  let t = at, sim = 0;
  const starts = shots.map((s, i) => {
    if (free) { const now = t; t += ((s.d ?? 1) / total) * (until - at); return now; }
    if (s.at === undefined && i > 0) throw new Error(`shot ${i + 1} has no "at": give every shot one, or none`);
    return s.at === undefined ? at : wordTime(s.at, words);
  });
  return shots.map((s, i) => {
    const start = starts[i], end = i + 1 < shots.length ? starts[i + 1] : until;
    if (start < at - 1e-6 || !(end > start)) throw new Error(`shot ${i + 1}${s.id ? ` ("${s.id}")` : ''} runs from ${start.toFixed(2)}s to ${end.toFixed(2)}s: shots must be in order, inside ${at}–${until}s`);
    const range = s.sim ?? [sim, sim + (s.speed ?? 1) * (end - start)];
    if (range[1] < 0) throw new Error(`shot ${i + 1} runs the simulation back past its start`);
    sim = range[1];
    return { ...s, index: i, start, end, sim: range };
  });
}

/** The simulation second at film second t: a pure function, so any frame can be drawn first. */
export function simTime(plan, t, keys = null) {
  if (keys) {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) { const [a, x] = keys[i - 1], [b, y] = keys[i]; return x + ((y - x) * (t - a)) / (b - a); }
    return keys.at(-1)[1];
  }
  const s = shotAt(plan, t), k = clamp((t - s.start) / (s.end - s.start), 0, 1);
  return Math.max(0, s.sim[0] + (s.sim[1] - s.sim[0]) * k);
}

/** Checked `time` keys, or null. */
export function timeKeys(keys, words = []) {
  if (keys === undefined || keys === null) return null;
  if (!Array.isArray(keys) || keys.length < 2) throw new Error('time must be a list of at least two [film, simulation] pairs');
  const out = keys.map((k) => { if (!Array.isArray(k) || !num(k[1]) || k[1] < 0) throw new Error('time: each key is [film second or word anchor, simulation second]'); return [wordTime(k[0], words), k[1]]; });
  for (let i = 1; i < out.length; i++) if (!(out[i][0] > out[i - 1][0])) throw new Error('time: film seconds must increase');
  return out;
}

/** The shot on screen at film second t (the first before the scene, the last after). */
export function shotAt(plan, t) {
  let cur = plan[0];
  for (const s of plan) if (s.start <= t + 1e-9) cur = s;
  return cur;
}

/** The last simulation second a plan shows (what has to be recorded for follow shots). */
export const simEnd = (plan, keys = null) => Math.max(0, ...(keys ? keys.map((k) => k[1]) : plan.flatMap((s) => s.sim)));

/** The engine's camera shots for a stage of this shape: a shot's `tall` (9:16, 4:5) or `square` settings replace its own. */
export function cameraShots(plan, aspect = 16 / 9) {
  return plan.map((s) => ({ ...s.camera, ...(aspect < 0.95 ? s.tall : aspect < 1.2 ? s.square ?? s.tall : null), start: s.start, end: s.end }));
}

/**
 * Reframes a pose made for 16:9 on a narrower stage, where the same vertical
 * field of view would cut the sides off. It keeps `keep` of the 16:9 width in
 * view: first by a wider lens (up to 14° more), then by standing further back.
 */
export function frameFor(pose, aspect, { fov = 40, keep } = {}) {
  const base = pose.fov ?? fov;
  if (aspect >= 16 / 9 - 0.01) return { ...pose, fov: base };
  const share = keep ?? (aspect < 0.95 ? 0.5 : 0.74);
  const half = (d) => Math.tan((d * Math.PI) / 360), need = half(base) * (16 / 9) * share;
  const wide = (Math.atan(need / aspect) * 360) / Math.PI;
  const lens = clamp(wide, base, base + 14), back = Math.max(1, need / (half(lens) * aspect));
  const { position: p, target: q } = pose;
  return { ...pose, fov: lens, position: { x: q.x + (p.x - q.x) * back, y: q.y + (p.y - q.y) * back, z: q.z + (p.z - q.z) * back } };
}

const PIN_KEYS = ['id', 'on', 'text', 'note', 'from', 'until', 'lift', 'side', 'kpi'];
/** Checked callouts: { on: [x, y, z] | 'truck:<dock>' | 'node:<id>' | 'vehicle:<fleet>/<i>', text, note?, from, until, lift?, side? }. */
export function checkedPins(pins = [], { at, until, words = [] }) {
  return pins.map((p, i) => {
    const bad = Object.keys(p).filter((k) => !PIN_KEYS.includes(k));
    if (bad.length) throw new Error(`callout ${i + 1}: unknown setting ${bad.join(', ')} (use ${PIN_KEYS.join(', ')})`);
    if (!(typeof p.on === 'string' && /^(node|truck|vehicle|load):.+/.test(p.on)) && !(Array.isArray(p.on) && p.on.length === 3 && p.on.every(num))) throw new Error(`callout ${i + 1}: "on" is a point [x, y, z] in metres, or a name such as "truck:door-1"`);
    if (typeof p.text !== 'string' || !p.text.trim() || p.text.length > 60) throw new Error(`callout ${i + 1}: text of 1–60 characters`);
    if (p.note !== undefined && (typeof p.note !== 'string' || p.note.length > 90)) throw new Error(`callout ${i + 1}: note up to 90 characters`);
    const from = wordTime(p.from ?? at, words), to = wordTime(p.until ?? until, words);
    if (!(to > from)) throw new Error(`callout ${i + 1} ("${p.text}") ends before it starts`);
    return { lift: 2.2, side: 'auto', ...p, from, until: to };
  });
}

/**
 * Where a callout's card goes, in px: above its anchor, on the side with more
 * room, inside the safe area, and clear of the rectangles in `avoid` (the
 * figures). Pure, so the card never jitters between renders.
 */
export function pinLayout(anchor, card, stage, { side = 'auto', margin = 48, gap = 44, avoid = [] } = {}) {
  const right = side === 'right' || (side === 'auto' && anchor.x < stage.width * 0.56);
  const x = clamp(right ? anchor.x + gap : anchor.x - gap - card.width, margin, Math.max(margin, stage.width - margin - card.width));
  let y = clamp(anchor.y - card.height - gap, margin, Math.max(margin, stage.height - margin - card.height));
  for (const r of avoid) if (x < r.x + r.w + 16 && x + card.width + 16 > r.x && y < r.y + r.h + 16 && y + card.height + 16 > r.y) y = r.y + r.h + 16;
  return { x, y, right, elbow: { x: right ? x : x + card.width, y: y + card.height } };
}

/** A simulation figure as text: percent figures are shares (0.42 → 42%), counts are whole. Never guesses a unit. */
export function kpiText(value, unit, { decimals, prefix = '', suffix = '' } = {}) {
  if (!num(value)) return '–';
  const v = unit === 'percent' ? value * 100 : value;
  const d = decimals ?? (unit === undefined ? 1 : 0);
  return `${prefix}${v.toFixed(d).replace(/\B(?=(\d{3})+(?!\d))/g, (m, _, i, s) => (s.lastIndexOf('.', i) >= 0 ? '' : ','))}${unit === 'percent' ? '%' : ''}${suffix}`;
}

/** Checked what-if controls: { key, label, min, max, step, value, unit? }. */
export function checkedControls(list = []) {
  return list.map((c) => {
    if (!c?.key || !c.label || ![c.min, c.max, c.step, c.value].every(num) || !(c.max > c.min) || !(c.step > 0)) throw new Error(`what-if "${c?.key ?? '?'}": needs key, label, min, max, step and value`);
    return { unit: '', ...c, value: clamp(c.value, c.min, c.max) };
  });
}
