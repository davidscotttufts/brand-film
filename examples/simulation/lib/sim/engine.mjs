// The 3D simulation engine, resolved in one place.
//
// Simulation scenes (GFX.sim, references/simulation.md) are drawn by
// openflow3d, an open-source (Apache-2.0) material-flow simulator. A film
// without simulations never needs it, so it is not in package.json: `npm run
// sim -- setup` gets it, `npm run doctor` says whether it is there.
//
// ENGINE is the only line to change when the engine moves:
//   { commit: '<sha>' }       built from that public commit, once, in a cache folder
//   { npm: 'openflow3d@x.y' } installed into the film folder from npm
// The sample models (people, a forklift, a truck) are read from the pinned
// commit either way: the npm package doesn't carry them.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const ENGINE = { commit: 'eb9a17875c8e42a634a83f1f5620876b07a62771' };
export const REPO = 'https://github.com/davidscotttufts/openflow3d.git';
/** The commit the sample models come from (with ENGINE.npm, keep the one whose models you reviewed). */
export const MODELS_COMMIT = ENGINE.commit ?? 'eb9a17875c8e42a634a83f1f5620876b07a62771';

export const cacheRoot = (env = process.env) => env.BRAND_FILM_CACHE || join(env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'brand-film');
const checkout = (commit, env) => join(cacheRoot(env), `openflow3d-${commit.slice(0, 12)}`);

/** A package folder that has the parts a film needs, or why not. */
function usable(dir) {
  const pkg = join(dir, 'package.json');
  if (!existsSync(pkg)) return { ok: false, why: 'not installed' };
  const { version, exports: ex } = JSON.parse(readFileSync(pkg, 'utf8'));
  if (!ex?.['./cinema']) return { ok: false, why: `openflow3d ${version} has no "cinema" module` };
  if (!existsSync(join(dir, 'dist/cinema/index.js'))) return { ok: false, why: 'not built' };
  return { ok: true, version };
}

/**
 * Where the engine is: { dir, version, from, samples } or { dir: null, why }.
 * `OPENFLOW3D_DIR` (a built checkout) wins, for working on the engine itself.
 */
export function resolveEngine(filmDir, env = process.env) {
  const samplesOf = (d) => [d && join(d, 'examples/assets'), join(checkout(MODELS_COMMIT, env), 'examples/assets')].find((p) => p && existsSync(p)) ?? null;
  const found = (dir, from) => ({ dir, from, version: usable(dir).version, samples: samplesOf(dir) });
  if (env.OPENFLOW3D_DIR) {
    const u = usable(env.OPENFLOW3D_DIR);
    return u.ok ? found(env.OPENFLOW3D_DIR, 'OPENFLOW3D_DIR') : { dir: null, why: `OPENFLOW3D_DIR: ${u.why}` };
  }
  const tries = [];
  const local = join(filmDir, 'node_modules/openflow3d'), l = usable(local);
  if (l.ok) return found(local, 'node_modules');
  if (l.why !== 'not installed') tries.push(l.why);
  if (ENGINE.commit) {
    const c = checkout(ENGINE.commit, env), u = usable(c);
    if (u.ok) return found(c, `commit ${ENGINE.commit.slice(0, 7)}`);
    tries.push(`the pinned build is ${u.why}`);
  }
  return { dir: null, why: tries.join('; ') || 'not installed' };
}

/** How to get it, for doctor and every error. */
export const howTo = () => (ENGINE.npm
  ? `run: npm run sim -- setup   (installs ${ENGINE.npm} and esbuild in this folder)`
  : `run: npm run sim -- setup   (builds openflow3d from its public commit ${ENGINE.commit.slice(0, 7)} into ${cacheRoot()}; about a minute, once per machine)`);

/** esbuild and three.js as the engine sees them: its own checkout's, else the film's. */
export function engineTools(engine, filmDir) {
  for (const base of [engine.dir, filmDir]) {
    try { const r = createRequire(join(base, 'package.json')); return { esbuild: r('esbuild'), three: join(dirname(r.resolve('three')), '..') }; } catch { /* try the next */ }
  }
  throw new Error(`esbuild or three is missing next to openflow3d: ${howTo()}`);
}

const run = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, stdio: ['ignore', 'inherit', 'inherit'], shell: process.platform === 'win32' && cmd === 'npm' });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed`);
};

/** A shallow checkout of one public commit in the cache, finished or not there at all. */
function fetchCommit(commit, { build }) {
  const dest = checkout(commit), tmp = `${dest}.part-${process.pid}`;
  if (existsSync(dest) && (!build || usable(dest).ok)) return dest;
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  try {
    run('git', ['init', '-q'], tmp);
    run('git', ['fetch', '-q', '--depth', '1', REPO, commit], tmp);
    run('git', ['checkout', '-q', 'FETCH_HEAD'], tmp);
    // Install scripts stay off: the build needs none of them.
    if (build) { run('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund', '--silent'], tmp); run('npm', ['run', 'build', '--silent'], tmp); }
    rmSync(dest, { recursive: true, force: true });
    renameSync(tmp, dest);
  } catch (e) { rmSync(tmp, { recursive: true, force: true }); throw e; }
  return dest;
}

/** Gets the engine (and its sample models). Safe to run again: it does nothing when all is there. */
export function setupEngine(filmDir) {
  const now = resolveEngine(filmDir);
  if (now.dir && now.samples) return now;
  if (ENGINE.npm) {
    run('npm', ['install', '--save-optional', '--no-audit', '--no-fund', ENGINE.npm, 'three', 'esbuild'], filmDir);
    fetchCommit(MODELS_COMMIT, { build: false });
  } else fetchCommit(ENGINE.commit, { build: true });
  const done = resolveEngine(filmDir);
  if (!done.dir) throw new Error(done.why);
  return done;
}
