// The brand's scene library: motion parts that worked in one film, kept for
// the next. An entry is a reviewed copy of one part (a canvas scene with its
// params, a block list, a transition or a camera move), never a whole film.
// It lives beside the house style (scene-library.json in the same folder), so
// every film of the brand shares it. Pure functions; motion.mjs does the I/O.
//
//   npm run motion -- save <name> <spec.json> ["note"]   # add or replace an entry
//   npm run motion -- library                            # list the entries
//   npm run motion -- insert <name>                      # print it as scene.html code, with fresh ids
export const LIMITS = Object.freeze({ entries: 200, name: 48, note: 300, spec: 20000 });
export const KINDS = Object.freeze(['scene', 'blocks', 'transition', 'camera']);
export const EMPTY = Object.freeze({ version: 1, entries: [] });
const NAME = /^[a-z0-9][a-z0-9-]{0,47}$/;

/** Problems with one spec, as plain-language strings. */
export function specProblems(spec) {
  const out = [];
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return ['a spec is an object: { kind, … }'];
  if (!KINDS.includes(spec.kind)) return [`kind must be one of ${KINDS.join(', ')}`];
  const extra = (keys) => { for (const k of Object.keys(spec)) if (!['kind', ...keys].includes(k)) out.push(`"${k}" is not part of a ${spec.kind} spec`); };
  if (spec.kind === 'scene') { extra(['id', 'params', 'ground', 'seconds']); if (typeof spec.id !== 'string') out.push('a scene spec names its scene: id'); }
  if (spec.kind === 'transition') { extra(['id', 'params', 'd']); if (typeof spec.id !== 'string') out.push('a transition spec names its transition: id'); }
  if (spec.kind === 'camera') { extra(['move', 'opts', 'seconds']); if (typeof spec.move !== 'string') out.push('a camera spec names its move'); }
  if (spec.kind === 'blocks') { extra(['blocks', 'stagger']); if (!Array.isArray(spec.blocks) || !spec.blocks.length) out.push('a blocks spec has a list of blocks'); }
  if (JSON.stringify(spec).length > LIMITS.spec) out.push(`a spec is at most ${LIMITS.spec} characters of JSON`);
  if (/https?:\/\//i.test(JSON.stringify(spec))) out.push('a library entry keeps no links: copy the values it needs');
  return out;
}

/** The library with `entry` added (or replacing the one of the same name). */
export function saveEntry(library, { name, spec, note = '', from = '' }, date) {
  if (!NAME.test(name ?? '')) throw new Error('a library name is lower-case words joined by hyphens (up to 48 characters)');
  const p = specProblems(spec);
  if (p.length) throw new Error(`library entry "${name}": ${p.join('; ')}`);
  if (note.length > LIMITS.note) throw new Error(`a note is at most ${LIMITS.note} characters`);
  const lib = { ...EMPTY, ...library, entries: [...(library?.entries ?? [])] };
  const entry = { name, spec: structuredClone(spec), note, from, saved: date };
  const i = lib.entries.findIndex((e) => e.name === name);
  if (i >= 0) lib.entries[i] = entry; else lib.entries.push(entry);
  if (lib.entries.length > LIMITS.entries) throw new Error(`the library holds at most ${LIMITS.entries} entries; remove some first`);
  lib.entries.sort((a, b) => a.name.localeCompare(b.name));
  return lib;
}

/**
 * The entry ready to paste into a film: a copy with fresh block ids (`<id>-<suffix>`)
 * so it cannot collide with the film's own, and a comment saying where it came from.
 */
export function insertEntry(library, name, suffix) {
  const e = library?.entries?.find((x) => x.name === name);
  if (!e) throw new Error(`no library entry "${name}"; npm run motion -- library lists them`);
  if (!/^[a-z0-9]{1,8}$/.test(suffix)) throw new Error('the id suffix is 1–8 lower-case letters or digits');
  const spec = structuredClone(e.spec);
  if (spec.kind === 'blocks') spec.blocks = spec.blocks.map((b) => ({ ...b, id: `${b.id}-${suffix}`.slice(0, 32) }));
  const v = (x) => JSON.stringify(x);
  const code = {
    scene: () => `GFX.scene($('ELEMENT'), ${v(spec.id)}, ${v(spec.params ?? {})}, { at: AT, until: AT + ${spec.seconds ?? 4}${spec.ground ? `, ground: ${v(spec.ground)}` : ''} })`,
    blocks: () => `GFX.blocks($('ELEMENT'), ${v(spec.blocks)}, { at: AT${spec.stagger ? `, stagger: ${spec.stagger}` : ''} })`,
    transition: () => `GFX.transition($('OUT'), $('IN'), ${v(spec.id)}, { at: AT${spec.d ? `, d: ${spec.d}` : ''}, params: ${v(spec.params ?? {})} })`,
    camera: () => `GFX.camera($('ELEMENT'), ${v(spec.move)}, { at: AT, until: AT + ${spec.seconds ?? 6}, ...${v(spec.opts ?? {})} })`,
  }[spec.kind]();
  return { spec, code: `// From the scene library: "${e.name}"${e.from ? ` (first used in ${e.from})` : ''}, saved ${e.saved}.${e.note ? ` ${e.note}` : ''}\nconst ${name.replace(/-(\w)/g, (_, c) => c.toUpperCase())} = ${code};` };
}
