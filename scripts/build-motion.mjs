// Builds the template's lib/motion.js from the motion library's ES modules in
// motion/. A scene runs over file://, where a browser refuses ES modules, so
// the film folder gets one plain script (like lib/gfx.js) that adds the motion
// parts to window.GFX. Node tests import the modules themselves.
//
//   npm run build:motion            # write lib/motion.js
//   npm run build:motion -- --check # exit 1 when lib/motion.js is stale
//
// This is not a general bundler. It handles the module forms the library uses
// (relative imports; named, default and namespace imports; export function,
// const, let, class, default, export * and export { a as b } [from]), wraps
// each module in a function in dependency order, and keeps every file's own
// comments, licence headers included. tests/motion-bundle.test.mjs checks the
// bundle draws exactly what the modules draw.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const ENTRY = join(root, 'motion/index.mjs');
export const OUT = join(root, 'plugins/brand-film/skills/brand-film/template/lib/motion.js');

const IMPORT = /^[ \t]*import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;?[ \t]*$/gm;
const EXPORT_FROM = /^[ \t]*export\s+(\*|\{[\s\S]*?\})\s+from\s+(['"])([^'"]+)\2\s*;?[ \t]*$/gm;

/** Every module reachable from the entry, dependencies first. */
function collect(entry) {
  const order = [], seen = new Set(), stack = new Set();
  const visit = (file) => {
    if (seen.has(file)) return;
    if (stack.has(file)) throw new Error(`import cycle through ${relative(root, file)}`);
    stack.add(file);
    const src = readFileSync(file, 'utf8');
    for (const re of [IMPORT, EXPORT_FROM]) {
      re.lastIndex = 0;
      for (const m of src.matchAll(re)) {
        const spec = m[3];
        if (!spec.startsWith('.')) throw new Error(`${relative(root, file)}: only relative imports can be bundled ("${spec}")`);
        const dep = resolve(dirname(file), spec);
        if (!existsSync(dep)) throw new Error(`${relative(root, file)}: "${spec}" does not exist`);
        visit(dep);
      }
    }
    stack.delete(file); seen.add(file); order.push(file);
  };
  visit(entry);
  return order;
}

const names = (list) => list.replace(/[{}]/g, '').split(',').map((s) => s.trim()).filter(Boolean)
  .map((s) => { const [a, b] = s.split(/\s+as\s+/); return [a.trim(), (b ?? a).trim()]; });

/**
 * The names a `const|let|var` statement declares, starting at `i` (just after
 * the keyword): each top-level declarator's name, up to the statement's `;`.
 * Skips nested brackets, strings, template literals and comments.
 */
function declarators(src, i) {
  const names = [];
  let depth = 0, expectName = true;
  while (i < src.length) {
    const c = src[i];
    if (expectName) {
      const m = /^\s*([A-Za-z_$][\w$]*)/.exec(src.slice(i, i + 200));
      if (!m) throw new Error('the bundler handles only plain names in an exported declaration (no destructuring)');
      names.push(m[1]); i += m[0].length; expectName = false; continue;
    }
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 2; continue; }
    if (c === '"' || c === "'" || c === '`') {
      const q = c; i++;
      while (i < src.length && src[i] !== q) { if (src[i] === '\\') i++; i++; }
      i++; continue;
    }
    if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) depth--;
    else if (depth === 0 && c === ';') break;
    else if (depth === 0 && c === ',') expectName = true;
    else if (depth === 0 && c === '\n' && !/[,=(\[{+\-*/?:&|.]\s*$/.test(src.slice(Math.max(0, i - 40), i)) && !/^\s*[.,?:)\]}+\-*/&|=]/.test(src.slice(i + 1, i + 40))) break;
    i++;
  }
  return names;
}

/** One module as a function body that returns its exports. */
function transform(file, idOf) {
  let src = readFileSync(file, 'utf8');
  const exported = []; // [local, exportedName]
  const reexports = []; // statements run before the return
  src = src.replace(IMPORT, (_, what, __, spec) => {
    const dep = idOf(resolve(dirname(file), spec));
    const parts = [];
    let rest = what.trim();
    const ns = /^\*\s+as\s+(\w+)$/.exec(rest);
    if (ns) return `const ${ns[1]} = __m[${dep}];`;
    const def = /^(\w+)\s*(?:,\s*([\s\S]*))?$/.exec(rest);
    if (def) { parts.push(`const ${def[1]} = __m[${dep}].default;`); rest = def[2] ?? ''; }
    if (rest.trim()) parts.push(`const { ${names(rest).map(([a, b]) => (a === b ? a : `${a}: ${b}`)).join(', ')} } = __m[${dep}];`);
    return parts.join(' ');
  });
  src = src.replace(EXPORT_FROM, (_, what, __, spec) => {
    const dep = idOf(resolve(dirname(file), spec));
    if (what === '*') { reexports.push(`for (const k of Object.keys(__m[${dep}])) if (k !== 'default') __x[k] = __m[${dep}][k];`); return ''; }
    for (const [a, b] of names(what)) reexports.push(`__x.${b} = __m[${dep}].${a};`);
    return '';
  });
  src = src.replace(/^([ \t]*)export\s+default\s+/m, (_, ind) => { exported.push(['__default', 'default']); return `${ind}const __default = `; });
  src = src.replace(/^([ \t]*)export\s+(async\s+function\*?|function\*?|class)\s+(\w+)/gm, (_, ind, kw, name) => { exported.push([name, name]); return `${ind}${kw} ${name}`; });
  // export const a = 1, b = 2; exports every declarator, not only the first.
  src = src.replace(/^([ \t]*)export\s+(const|let|var)\s+(?=[\w$])/gm, (m, ind, kw, offset, whole) => {
    for (const name of declarators(whole, offset + m.length)) exported.push([name, name]);
    return `${ind}${kw} `;
  });
  // const { a, b } = … destructuring exports are not used by the library.
  src = src.replace(/^[ \t]*export\s+\{([^}]*)\}\s*;?[ \t]*$/gm, (_, list) => { for (const [a, b] of names(list)) exported.push([a, b]); return ''; });
  if (/^\s*export\s/m.test(src)) throw new Error(`${relative(root, file)}: an export form the bundler does not handle`);
  const body = [...reexports, ...exported.map(([a, b]) => `__x[${JSON.stringify(b)}] = ${a};`)].join('\n');
  return `${src.trimEnd()}\n${body}\nreturn __x;`;
}

export function build() {
  const files = collect(ENTRY);
  const ids = new Map(files.map((f, i) => [f, i]));
  const idOf = (f) => { if (!ids.has(f)) throw new Error(`not collected: ${f}`); return ids.get(f); };
  const notice = readFileSync(join(root, 'motion/NOTICE.md'), 'utf8').trim().split('\n').map((l) => ` * ${l}`.trimEnd()).join('\n');
  const mods = files.map((f) => `// ── ${relative(join(root, 'motion'), f)} ${'─'.repeat(Math.max(3, 70 - relative(join(root, 'motion'), f).length))}\n__m[${ids.get(f)}] = (function () {\n'use strict';\nconst __x = {};\n${transform(f, idOf)}\n})();`);
  return `/*\n * brand-film motion library: lib/motion.js, built by \`npm run build:motion\`\n * from motion/ in the brand-film repository. Do not edit this file; edit the\n * modules and rebuild. Load it after lib/gfx.js:\n *   <script src="lib/gfx.js"></script>\n *   <script src="lib/motion.js"></script>\n * See references/motion.md.\n *\n${notice}\n */\n(function () {\n'use strict';\nconst __m = [];\n${mods.join('\n\n')}\n\n// Adds the motion parts to window.GFX (lib/gfx.js loads first).\n__m[${ids.get(ENTRY)}].install(typeof window !== 'undefined' ? window : globalThis);\n})();\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = build();
  if (process.argv.includes('--check')) {
    const now = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
    if (now !== out) { console.error('lib/motion.js is stale: run npm run build:motion'); process.exit(1); }
    console.log('lib/motion.js is up to date');
  } else {
    writeFileSync(OUT, out);
    console.log(`wrote ${relative(root, OUT)} (${(out.length / 1024).toFixed(0)} KB)`);
  }
}
