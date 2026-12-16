// The furnished site: what is true of every simulation drawn with the engine's
// own buildings, yards, interiors, people and light (openflow3d's cinema
// script), worked out without a browser so that the build, the page, lint and
// the tests agree.
//
// A cinema script that uses none of SITE_FIELDS is drawn as film 1.6 drew it
// (runtime/look.js and dress.js): a film made then looks the same now.
import { SAMPLES } from './samples.mjs';
import { buildStarter } from './starters.mjs';

export { PEOPLE, SAMPLES } from './samples.mjs';

export const SITE_FIELDS = ['look', 'theme', 'yard', 'interior', 'people', 'loaders', 'models', 'xray'];
export const isSite = (c) => Boolean(c) && (c.building?.style === 'warehouse' || SITE_FIELDS.some((k) => c[k] !== undefined));

/** Names sims.json may use for a part, and the script's own. */
const NAMES = { people: 'person', operator: 'person', 'vehicle:forklift': 'forklift', 'load:pallet': 'pallet', 'load:case': 'case' };

/** Where a model or picture is kept in sim/build/data.js: "sample:x" is the engine's, "private:x" the client's, else the film's. */
export const fileName = (ref) => (/^sample:people\//.test(ref) ? ref.slice(14) || 'people/' : ref.startsWith('sample:') ? `${ref.slice(7)}.glb` : `film/${ref.replace(/^private:/, '')}`);

/** A sims.json model as the script takes it. `null` leaves a part out (the engine's built-in shape stands in). */
function modelSpec(key, m) {
  const given = typeof m === 'string' ? { src: m } : { ...m };
  if (given.people || given.src === 'sample:people') return { ...SAMPLES.person };
  const sample = SAMPLES[key];
  if (sample && given.src === sample.src) return { ...sample, ...given };
  // A bare file for the tractor faces the way the sample does, as in film 1.6; say { src, rotateY, … } for any other.
  return key === 'tractor' && typeof m === 'string' ? { src: m, rotateY: 180 } : given;
}

/** A film's 1.6 `dress` for a starter, in the script's own words; what has none (props, vehicles) is returned in `rest`. */
function adoptDress(cinema, dress = {}) {
  const { people, racks, sign, doors, seeThrough, yard, ...rest } = dress, c = cinema;
  if (people) c.people = people.map((p) => ({ ...p }));
  if (racks) c.interior = { ...c.interior, racks: racks.map((r) => ({ x0: r.x, x1: r.x + r.length, z0: r.z - 0.55, z1: r.z - 0.55 + (r.depth ?? 1) * 1.25, along: 'x', levels: r.levels ?? 4 })) };
  if (sign !== undefined) c.building = { ...c.building, sign: sign ? { at: sign.at } : false };
  if (doors) c.building = { ...c.building, openings: doors.map((x) => c.building.openings?.find((o) => Math.abs(o.at - x) < 0.5) ?? { wall: 'z1', at: x, width: 3.2, height: 3.4, kind: 'dock' }) };
  if (seeThrough) c.xray = Object.values(seeThrough)[0];
  if (yard === false) delete c.yard;
  return rest;
}

const merged = (a, b) => (b && typeof b === 'object' && !Array.isArray(b) && a && typeof a === 'object' && !Array.isArray(a) ? Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, k in b ? merged(a[k], b[k]) : a[k]])) : b ?? a);

/** Sets nodes.<id>.<field…> in a scenario (what a custom simulation's what-if controls change). */
function assign(scenario, path, v) {
  const [head, id, ...rest] = path.split('.');
  let o = head === 'nodes' ? scenario.nodes.find((n) => n.id === id) : null;
  if (!o) throw new Error(`what-if: "${path}" is not nodes.<id>.<field>`);
  while (rest.length > 1) o = o[rest.shift()];
  o[rest[0]] = v;
}

/**
 * One simulation of sims.json, complete: { params, controls, scenario, cinema,
 * dress, tour, site }. `params` are what-if settings on top of the film's own.
 */
export function defineSim(d, params = {}) {
  let out;
  if (d.starter) out = buildStarter(d.starter, { ...d.params, ...params });
  else {
    out = { controls: structuredClone(d.controls ?? []), params: {}, scenario: structuredClone(d.scenario), cinema: { cinema: 1, captions: false, ...structuredClone(d.cinema ?? {}) }, dress: d.dress ?? {}, tour: d.tour ?? [] };
    for (const c of out.controls) { const v = params[c.key] ?? c.value; out.params[c.key] = v; c.value = v; for (const path of c.sets ?? []) assign(out.scenario, path, v); }
  }
  const { cinema } = out;
  for (const k of ['look', 'theme']) if (d[k] !== undefined) cinema[k] = typeof d[k] === 'string' ? { ...(typeof cinema[k] === 'object' ? cinema[k] : {}), preset: d[k] } : merged(cinema[k] === true ? {} : cinema[k], d[k]);
  out.site = isSite(cinema);
  if (d.starter) out.dress = adoptDress(cinema, { ...out.dress, ...d.dress });
  if (!out.site) return out;
  const models = { ...cinema.models };
  for (const [slot, m] of Object.entries(d.models ?? {})) {
    if (slot.startsWith('prop:')) continue;
    const key = NAMES[slot] ?? slot;
    if (m === null) delete models[key]; else models[key] = modelSpec(key, m);
  }
  cinema.models = models;
  return out;
}

/** Every file a script names: its models, its logo, its surfaces. */
export const scriptFiles = (c) => [
  ...Object.values(c.models ?? {}).flatMap((m) => (typeof m === 'string' ? [m] : [m.src].flat())),
  c.theme?.logo?.src, ...Object.values(c.theme?.surfaces ?? {}).map((s) => s?.map),
].filter(Boolean);

// ---- light from where the camera is
export const smooth = (k) => { const x = Math.min(1, Math.max(0, k)); return x * x * (3 - 2 * x); };
const mix = (a, b, k) => a + (b - a) * k;
export const keyed = (v, t) => {
  if (!Array.isArray(v)) return v;
  if (t <= v[0][0]) return v[0][1];
  for (let i = 1; i < v.length; i++) if (t < v[i][0]) { const [a, x] = v[i - 1], [b, y] = v[i]; return x + (y - x) * smooth((t - a) / (b - a || 1)); }
  return v.at(-1)[1];
};
/** How far inside the hall a point is: 0 at the walls or outside, 1 from a metre and a half in. */
export const insideHall = (b, p) => smooth(Math.min(p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z, (b.height ?? 10) - p.y) / 1.5);
/** How far inside a trailer standing at one of these docks a point is, 0 to 1. `docks`: [{ x, z, yaw }], yaw in degrees pointing into the hall. */
export const insideTrailer = (docks, p) => Math.max(0, ...docks.map((d) => {
  const a = (d.yaw * Math.PI) / 180, dx = p.x - d.x, dz = p.z - d.z, out = -(dx * Math.cos(a) + dz * Math.sin(a)), side = Math.abs(-dx * Math.sin(a) + dz * Math.cos(a));
  return side < 1.35 && p.y < 3.2 && out > -1 && out < 13.3 ? smooth(Math.min((1.35 - side) / 0.2, (3.2 - p.y) / 0.3, out + 1, (13.3 - out) / 0.2)) : 0;
}));
/**
 * A camera moved back for a narrow picture must not back out through a wall:
 * one that was directed inside a hall or a trailer stops short of it.
 */
export function keepInside({ building: b, docks }, from, to) {
  const roomy = { hall: (p) => b && insideHall({ ...b, x0: b.x0 + 1.4, x1: b.x1 - 1.4, z0: b.z0 + 1.4, z1: b.z1 - 1.4 }, p) > 0, van: (p) => insideTrailer(docks, p) > 0.5 };
  const stay = ['hall', 'van'].find((k) => roomy[k](from));
  if (!stay || roomy[stay](to)) return to;
  const at = (k) => ({ x: mix(from.x, to.x, k), y: mix(from.y, to.y, k), z: mix(from.z, to.z, k) });
  let lo = 0, hi = 1;
  for (let i = 0; i < 14; i++) { const k = (lo + hi) / 2; if (roomy[stay](at(k))) lo = k; else hi = k; }
  return at(lo);
}
/**
 * The light for a camera: a hall's lamps when it is indoors, the sky's when it
 * is not, with the exposure, the colour and the focus to match. It is a
 * function of the camera and the second only, so a frame never depends on the
 * ones before it. Only what the script's `look` leaves unsaid is filled in.
 */
export function lightFor({ building: b, docks, open = 0, fade = 0 }, camera, target, base) {
  const hall = b ? insideHall(b, camera) : 0, van = insideTrailer(docks, camera), indoors = Math.max(hall, van);
  // Looking in from outside: through a wall that has cleared the hall keeps its lamps; with the roof off the sky comes in.
  const looking = b ? insideHall(b, target) * Math.max(0.5 * open, fade * (1 - open)) : 0, k = Math.max(indoors, looking);
  const away = Math.hypot(camera.x - target.x, camera.y - target.y, camera.z - target.z);
  return { hall, van, interior: k, exposure: mix(base.exposure, 0.7, k), warmth: mix(base.warmth, 0.04, k), blur: indoors * mix(0.42, 0, smooth((away - 3.5) / 8)) };
}

// ---- credits
const ASKS = /\bBY\b/i; // CC BY, CC BY-SA, …
/** Whether a licence asks for a credit where the work is shown. */
export const asksCredit = (c) => ASKS.test(c.licence ?? '') || /CC[ -]BY/i.test(c.credit ?? '');
/** The short credit for the screen: who made what, from the full one a model file carries. */
export function shortCredit(c) {
  if (c.short) return c.short;
  const works = [...String(c.credit ?? '').matchAll(/"([^"]+)" by ([^(,]+?)\s*(?:\(|,|\.)/g)];
  return works.length ? works.map((m) => `“${m[1].replaceAll('_', ' ')}” by ${m[2]}`).join(', ') : String(c.credit ?? '').split(/[.;]\s/)[0];
}
/**
 * What lint says about the credits of a film's models, or null: they are met by
 * GFX.credits on screen, by naming every maker in the scene, or by film.json
 * publish.credits: "description" (the place it is shown carries the description
 * of out/<basename>.publish.json, which lists them).
 */
export function creditProblem(credits, scene, film = {}) {
  const need = creditsToShow(credits);
  if (!need.length || /\bcredits\(/.test(scene) || film.publish?.credits === 'description') return null;
  const makers = [...new Set(need.flatMap((c) => [...c.text.matchAll(/” by ([^,]+)/g)].map((m) => m[1])))], text = `${scene} ${film.publish?.description ?? ''}`;
  if (makers.length && makers.every((m) => text.includes(m))) return null;
  return `the film shows 3D models whose licence (${[...new Set(need.map((c) => c.licence))].join(', ')}) asks for a credit, and nothing shows one: put GFX.credits(el) on the end card, or say "credits": "description" in film.json publish when the description goes with the film. They are by ${makers.join(', ') || need.map((c) => c.text).join('; ')}`;
}
/** The credits a film must show with its simulations, for GFX.credits: [{ text, licence }]. */
export const creditsToShow = (credits) => credits.filter(asksCredit).map((c) => ({ text: shortCredit(c), licence: /CC BY[A-Z-]* ?[\d.]*\d/.exec(`${c.licence} ${c.credit}`)?.[0] ?? c.licence }));
