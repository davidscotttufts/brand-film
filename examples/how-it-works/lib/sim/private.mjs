// A client's own models and layouts, kept out of git and out of public films.
//
// assets/private/ is git-ignored. Its manifest.json names each file, says what
// it is and where it came from:
//   { "assets": { "tractor": { "file": "models/tractor.glb", "kind": "model",
//       "credit": "Supplied by the client", "licence": "client", "expires": "2027-01-31" } } }
// A film refers to one as "private:tractor" (in sims.json, scene.html or
// clips.json), and only a film whose film.json says "visibility": "private" may.
// npm run lint, npm run sim and npm run render all refuse anything else: a
// finished film and a player folder carry the model's shape in them.
import { existsSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

export const PRIVATE = 'private:';
export const PRIVATE_DIR = 'assets/private';
export const KINDS = ['model', 'layout', 'animation', 'image'];
export const isPrivate = (ref) => typeof ref === 'string' && ref.startsWith(PRIVATE);

/** Every problem with a manifest as plain strings. */
export function manifestProblems(m, exists = () => true, today = new Date().toISOString().slice(0, 10)) {
  const out = [];
  if (!m || typeof m.assets !== 'object' || Array.isArray(m.assets)) return [`${PRIVATE_DIR}/manifest.json needs an "assets" object`];
  for (const [id, a] of Object.entries(m.assets)) {
    const at = `${PRIVATE_DIR}/manifest.json "${id}"`;
    if (!/^[a-z][a-z0-9-]*$/.test(id)) out.push(`${at}: names are lower-case words joined by hyphens`);
    if (typeof a?.file !== 'string' || !a.file || a.file.startsWith('/') || a.file.split(/[\\/]/).includes('..')) out.push(`${at}: file is a path inside ${PRIVATE_DIR}`);
    else if (!exists(a.file)) out.push(`${at}: ${a.file} is not there`);
    if (!KINDS.includes(a?.kind)) out.push(`${at}: kind is one of ${KINDS.join(', ')}`);
    for (const k of ['credit', 'licence']) if (typeof a?.[k] !== 'string' || !a[k].trim()) out.push(`${at}: ${k} is required (for a client's own file: "Supplied by the client" and "client")`);
    if (a?.expires !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(a.expires)) out.push(`${at}: expires is a date, YYYY-MM-DD`);
    else if (a?.expires && a.expires < today) out.push(`${at}: the permission to use it ended on ${a.expires}`);
  }
  return out;
}

export function readManifest(dir) {
  const p = join(dir, PRIVATE_DIR, 'manifest.json');
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
}

/** One private asset: { id, path, kind, credit, licence }. */
export function privateAsset(dir, ref) {
  const id = ref.slice(PRIVATE.length), m = readManifest(dir), a = m?.assets?.[id];
  if (!m) throw new Error(`"${ref}": there is no ${PRIVATE_DIR}/manifest.json (references/simulation.md, "A client's own assets")`);
  if (!a) throw new Error(`"${ref}" is not in ${PRIVATE_DIR}/manifest.json (it has ${Object.keys(m.assets ?? {}).join(', ') || 'nothing'})`);
  const root = resolve(dir, PRIVATE_DIR), path = resolve(root, a.file);
  if (relative(root, path).startsWith('..') || !existsSync(path)) throw new Error(`"${ref}": ${a.file} is not in ${PRIVATE_DIR}`);
  return { id, path, kind: a.kind, credit: a.credit, licence: a.licence };
}

const SOURCES = ['sims.json', 'scene.html', 'clips.json', 'film.json', 'narration.json'];
/** Which private assets a film uses, and why it may not: { refs, problems }. */
export function privateUse(dir, film = {}) {
  const refs = new Set(), problems = [];
  for (const f of [...new Set([...SOURCES, ...(film.scene ? [film.scene] : [])])]) {
    const p = join(dir, f); if (!existsSync(p)) continue;
    const text = readFileSync(p, 'utf8'), here = new Set();
    for (const m of text.matchAll(/["'`(]private:([a-z][a-z0-9-]*)/g)) here.add(`${PRIVATE}${m[1]}`);
    if (text.includes(`${PRIVATE_DIR}/`)) problems.push(`${f} names a file in ${PRIVATE_DIR} directly: refer to it as "private:<name>", from the manifest`);
    for (const r of here) refs.add(r);
    if (here.size && film.visibility !== 'private') problems.push(`${f} uses ${[...here].join(', ')}, and film.json does not say "visibility": "private": a public film cannot carry a client's asset`);
  }
  if (!['public', 'private', undefined].includes(film.visibility)) problems.push(`film.json visibility is "public" or "private", not ${JSON.stringify(film.visibility)}`);
  const m = readManifest(dir);
  if (m) problems.push(...manifestProblems(m, (f) => existsSync(join(dir, PRIVATE_DIR, f))));
  for (const r of refs) if (!m?.assets?.[r.slice(PRIVATE.length)]) problems.push(`"${r}" is not in ${PRIVATE_DIR}/manifest.json`);
  return { refs: [...refs], problems };
}
