// Builds sim/build/: what a film's simulation scenes load in the page.
//
//   sim/build/sim.js    openflow3d, three.js and lib/sim/runtime, as one plain script
//   sim/build/data.js   the simulations of sims.json, their models, the brand's mark,
//                       and the narrated words that shots can be anchored to
//
// Both are generated and git-ignored; render, preview and player rebuild them
// when a source has changed. Nothing in the page is fetched from a network.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { engineTools, howTo, resolveEngine } from './engine.mjs';
import { buildStarter, starterIds } from './starters.mjs';
import { PRIVATE, isPrivate, privateAsset, privateUse } from './private.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
const MIME = { '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml' };
const dataUrl = (file) => `data:${MIME[extname(file).toLowerCase()] ?? 'application/octet-stream'};base64,${readFileSync(file).toString('base64')}`;
const js = (v) => JSON.stringify(v).replace(/</g, '\\u003c');

/** The engine's sample models, by the name sims.json uses ("sample:forklift"). Their credits are read from the files. */
const PEOPLE = ['human-male.glb', 'human-female.glb', ...['african', 'asian', 'european', 'medium'].flatMap((s) => [`skin-female-${s}.webp`, `skin-male-${s}.webp`])];
export const SAMPLE_MODELS = {
  people: { people: true },
  tractor: { src: 'sample:semi-truck' },
  forklift: { src: 'sample:forklift' },
  'vehicle:forklift': { src: 'sample:forklift' },
  'load:case': { src: 'sample:case', tint: false },
  'load:pallet': { src: 'sample:pallet-load', tint: false },
  'load:tote': { src: 'sample:eurobox', tint: true },
};
/** What each starter is drawn with unless sims.json says otherwise ("models": { "people": null } leaves one out). */
const DEFAULTS = { 'truck-dock': ['people', 'tractor', 'vehicle:forklift', 'load:pallet'], 'distribution-centre': ['people', 'tractor', 'forklift', 'load:case', 'load:pallet'], 'picking-station': ['people', 'load:tote'], 'pallet-flow': ['people', 'tractor', 'vehicle:forklift', 'load:case', 'load:pallet'] };
const modelDefaults = (starter) => Object.fromEntries((DEFAULTS[starter] ?? []).map((k) => [k, SAMPLE_MODELS[k]]));

/** The credit a GLB carries in asset.extras.credit or asset.copyright, or null. */
export function glbCredit(file) {
  const b = readFileSync(file);
  if (b.toString('latin1', 0, 4) !== 'glTF') return null;
  const j = JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)));
  return j.asset?.extras?.credit ?? j.asset?.copyright ?? null;
}

export const hasSims = (dir) => existsSync(join(dir, 'sims.json'));
/** Checked sims.json: { sims: { <id>: { starter, params? } | { scenario, cinema?, … } } }. */
export function readSims(dir) {
  const cfg = readJson(join(dir, 'sims.json')), out = {};
  for (const [id, s] of Object.entries(cfg.sims ?? {})) {
    if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new Error(`sims.json: "${id}" must be lower-case words joined by hyphens`);
    const extra = Object.keys(s).filter((k) => !['starter', 'params', 'scenario', 'cinema', 'dress', 'models', 'tour', 'controls'].includes(k));
    if (extra.length) throw new Error(`sims.json ${id}: unknown setting ${extra.join(', ')}`);
    if (Boolean(s.starter) === Boolean(s.scenario)) throw new Error(`sims.json ${id}: give a starter (${starterIds.join(', ')}) or a scenario file`);
    out[id] = s;
  }
  if (!Object.keys(out).length) throw new Error('sims.json defines no simulation');
  return out;
}

/** The film's own file, or one named in the private manifest. */
const filmFile = (dir, ref) => {
  if (isPrivate(ref)) return privateAsset(dir, ref).path;
  const p = resolve(dir, ref);
  if (relative(dir, p).startsWith('..')) throw new Error(`${ref}: keep a simulation's files inside the film folder`);
  if (!existsSync(p)) throw new Error(`${ref} is not in the film folder`);
  return p;
};

/** Every input gathered: what data.js will hold, plus the credits and the files read (for the stale check). */
export async function gather(dir, engine) {
  const sims = readSims(dir), files = {}, credits = new Map(), read = [join(dir, 'sims.json')], out = {};
  const film = existsSync(join(dir, 'film.json')) ? readJson(join(dir, 'film.json')) : {};
  const use = privateUse(dir, film);
  if (use.problems.length) throw new Error(use.problems.join('\n'));
  const sample = (name) => { if (!engine.samples) throw new Error(`the sample models are not here: ${howTo()}`); return join(engine.samples, name); };
  const add = (ref) => {
    const path = ref.startsWith('sample:') ? sample(`${ref.slice(7)}.glb`) : filmFile(dir, ref);
    if (!existsSync(path)) throw new Error(`no model "${ref}"`);
    const name = ref.startsWith('sample:') ? `${ref.slice(7)}.glb` : `film/${isPrivate(ref) ? ref.slice(PRIVATE.length) : ref}`;
    if (!files[name]) {
      files[name] = dataUrl(path); read.push(path);
      const own = isPrivate(ref) ? privateAsset(dir, ref) : null, credit = own ? own.credit : glbCredit(path);
      if (credit) credits.set(ref, { id: ref, credit, licence: own?.licence ?? /CC BY 4\.0|CC0 1\.0/.exec(credit)?.[0] ?? 'see credit', source: /https?:\/\/[^\s)]+/.exec(credit)?.[0] ?? null });
      else if (!ref.startsWith('sample:')) throw new Error(`${ref}: no credit in the file (asset.copyright); say where it is from in the private manifest, or add one`);
    }
    return name;
  };
  const load = (v, what) => { if (v === undefined || typeof v === 'object') return v; const p = filmFile(dir, v); read.push(p); try { return readJson(p); } catch (e) { throw new Error(`${what} ${v}: ${e.message}`); } };
  const core = await import(pathToFileURL(join(engine.dir, 'dist/core/index.js')).href), cin = await import(pathToFileURL(join(engine.dir, 'dist/cinema/script.js')).href);
  for (const [id, s] of Object.entries(sims)) {
    const def = s.starter ? { starter: s.starter, params: s.params ?? {}, dress: load(s.dress, id) } : { scenario: load(s.scenario, id), cinema: load(s.cinema, id) ?? {}, dress: load(s.dress, id), tour: load(s.tour, id), controls: s.controls };
    const full = s.starter ? buildStarter(s.starter, s.params) : { scenario: def.scenario, cinema: { cinema: 1, ...def.cinema } };
    const bad = [...core.validateScenario(full.scenario).map((i) => `scenario ${i.path}: ${i.message}`), ...cin.validateCinema(full.cinema, { scenario: full.scenario }).map((i) => `cinema ${i.path}: ${i.message}`)];
    if (bad.length) throw new Error(`sims.json ${id}:\n  ${bad.join('\n  ')}`);
    def.models = {};
    for (const [slot, m] of Object.entries({ ...(s.starter ? modelDefaults(s.starter) : {}), ...s.models })) {
      if (m === null) continue;
      const spec = typeof m === 'string' ? (m === 'sample:people' ? { people: true } : { src: m }) : { ...m };
      if (spec.people) { for (const f of PEOPLE) if (!files[f]) { files[f] = dataUrl(sample(f)); if (f.endsWith('.glb')) credits.set(f, { id: `sample:${f.slice(0, -4)}`, credit: glbCredit(sample(f)), licence: 'CC0 1.0', source: null }); } def.models[slot] = { people: true }; continue; }
      spec.src = add(spec.src);
      def.models[slot] = spec;
    }
    out[id] = def;
  }
  const brand = existsSync(join(dir, 'brand-tokens.resolved.json')) ? readJson(join(dir, 'brand-tokens.resolved.json')).brand ?? {} : {};
  const logoFile = brand.logo?.onCard ?? brand.logo?.onStage, logo = logoFile && existsSync(join(dir, logoFile)) ? dataUrl(join(dir, logoFile)) : null;
  if (logo) read.push(join(dir, logoFile));
  const man = join(dir, 'narration/manifest.json');
  let words = [];
  if (existsSync(man)) { read.push(man); words = (readJson(man).takes ?? []).flatMap((t) => (t.words ?? []).map((w) => ({ take: t.id, text: w.text, start: w.start, end: w.end }))); }
  return { sims: out, files, logo: { logo, name: brand.name ?? film.title ?? 'Brand' }, words, credits: [...credits.values()], read };
}

/** One plain script of the engine and the runtime. */
async function bundle(engine, dir, outfile) {
  const { esbuild, three } = engineTools(engine, dir), exp = readJson(join(engine.dir, 'package.json')).exports;
  const stub = { '/webgpu': 'export const WebGPURenderer = undefined;', 'USDZExporter.js': 'export class USDZExporter {}', 'KTX2Loader.js': 'export class KTX2Loader { constructor() { throw new Error("KTX2 textures are not supported in a film: use WebP or PNG"); } }', 'DRACOLoader.js': 'export class DRACOLoader { constructor() { throw new Error("Draco models are not supported in a film: compress with meshopt"); } }' };
  await esbuild.build({
    entryPoints: [join(here, 'runtime/index.js')], outfile, bundle: true, format: 'iife', minify: true, target: 'es2022', legalComments: 'eof', logLevel: 'error', define: { 'import.meta.url': 'document.baseURI' },
    banner: { js: `/*! Built by npm run sim. Contains openflow3d ${engine.version} (c) 2026 David Tufts and openflow3d contributors, Apache-2.0, https://github.com/davidscotttufts/openflow3d, and three.js, MIT, https://threejs.org. The full notices are at the end of this file and in NOTICE.txt beside it. */` },
    plugins: [{ name: 'one-engine-one-three', setup(b) {
      b.onResolve({ filter: /^openflow3d(\/|$)/ }, (a) => { const e = exp[`.${a.path.slice('openflow3d'.length)}`]; return { path: join(engine.dir, e.import) }; });
      b.onResolve({ filter: /(^three\/webgpu|USDZExporter\.js|KTX2Loader\.js|DRACOLoader\.js)$/ }, (a) => ({ path: Object.keys(stub).find((k) => a.path.endsWith(k)), namespace: 'stub' }));
      b.onResolve({ filter: /^three(\/|$)/ }, (a) => ({ path: a.path === 'three' ? join(three, 'build/three.module.js') : join(three, a.path.slice(6).replace(/^addons\//, 'examples/jsm/')) }));
      b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: stub[a.path], loader: 'js' }));
    } }],
  });
  const notice = ['NOTICE', 'LICENSE'].filter((f) => existsSync(join(engine.dir, f))).map((f) => readFileSync(join(engine.dir, f), 'utf8')).join('\n\n');
  writeFileSync(join(dirname(outfile), 'NOTICE.txt'), notice);
}

const hash = (list) => { const h = createHash('sha256'); for (const f of list) h.update(f).update(existsSync(f) ? readFileSync(f) : ''); return h.digest('hex').slice(0, 24); };
const runtimeFiles = () => ['runtime/index.js', 'runtime/look.js', 'runtime/dress.js', 'starters.mjs', 'build.mjs', 'engine.mjs'].map((f) => join(here, f));

/** Builds what is missing or stale. Returns { built, credits } (nothing to do for a film without sims.json). */
export async function ensureSims(dir, { log = () => {}, force = false } = {}) {
  if (!hasSims(dir)) return { built: false, credits: [] };
  const engine = resolveEngine(dir);
  if (!engine.dir) throw new Error(`this film has simulation scenes and openflow3d is not here (${engine.why}).\n${howTo()}`);
  const out = join(dir, 'sim/build'), stampFile = join(out, 'stamp.json');
  mkdirSync(out, { recursive: true });
  const was = existsSync(stampFile) ? readJson(stampFile) : {};
  const g = await gather(dir, engine), runtime = `${hash(runtimeFiles())}:${engine.dir}:${engine.version}`, data = hash([...new Set([...g.read, ...runtimeFiles().slice(3)])]) + hash([JSON.stringify(g.logo)]);
  let built = false;
  if (force || was.runtime !== runtime || !existsSync(join(out, 'sim.js'))) { await bundle(engine, dir, join(out, 'sim.js')); built = true; }
  if (force || was.data !== data || !existsSync(join(out, 'data.js'))) {
    writeFileSync(join(out, 'data.js'), `// Built by npm run sim from sims.json. Do not edit.\nwindow.SIM_DATA = ${js({ sims: g.sims, files: g.files, logo: g.logo, credits: g.credits })};\nwindow.SIM_WORDS = ${js(g.words)};\n`);
    built = true;
  }
  if (built) {
    writeFileSync(stampFile, JSON.stringify({ runtime, data, engine: `openflow3d ${engine.version} (${engine.from})`, credits: g.credits }, null, 2));
    const kb = (f) => Math.round(readFileSync(join(out, f)).length / 1024);
    log(`built sim/build: ${Object.keys(g.sims).join(', ')} with openflow3d ${engine.version} (${kb('sim.js')} KB of code, ${kb('data.js')} KB of data)`);
  }
  return { built, credits: g.credits, engine };
}
