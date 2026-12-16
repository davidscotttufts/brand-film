// 3D simulation scenes: the engine, the starters and the build.
//
//   npm run sim                                 # build sim/build/ from sims.json (render, preview and player do it too)
//   npm run sim -- setup                        # get the 3D engine, once per machine
//   npm run sim -- starters                     # the ready-made simulations, and what to say to ask for one
//   npm run sim -- new truck-dock --id arrival --set doors=5   # add one to sims.json, and print its scene code
//   npm run sim -- show arrival                 # what a scene can use: figures, names to pin to, settings, shots (--json: all of it, to start your own from)
//
// A simulation scene is GFX.sim in scene.html (references/simulation.md). It is
// drawn live by the film's own page, so the MP4 has every frame exactly and the
// player lets a viewer take control of it.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { howTo, resolveEngine, setupEngine } from './lib/sim/engine.mjs';
import { defineSim } from './lib/sim/site.mjs';
import { STARTERS, buildStarter, starterIds } from './lib/sim/starters.mjs';
import { ensureSims, hasSims, readSims } from './lib/sim/build.mjs';
import { isPrivate, privateAsset } from './lib/sim/private.mjs';

const here = dirname(fileURLToPath(import.meta.url)), args = process.argv.slice(2), cmd = args[0] && !args[0].startsWith('--') ? args[0] : 'build';
const opt = (k) => { const i = args.indexOf(k); return i > -1 ? args[i + 1] : null; };
const all = (k) => args.flatMap((a, i) => (a === k ? [args[i + 1]] : []));
const fail = (m) => { console.error(`[sim] FAIL ${m}`); process.exit(1); };
const list = (c) => c.map((x) => `${x.key}=${x.value} (${x.label.toLowerCase()}, ${x.min}–${x.max}${x.unit ? ` ${x.unit}` : ''})`).join(', ');
const TAGS = ['sim/build/data.js', 'sim/build/sim.js'];

try {
  if (cmd === 'setup') {
    const e = setupEngine(here);
    console.log(`[sim] openflow3d ${e.version} is ready (${e.from}) in ${e.dir}`);
  } else if (cmd === 'starters') {
    for (const id of starterIds) { const s = STARTERS[id]; console.log(`\n${id}  ${s.title}\n  ${s.summary}\n  ask for: ${s.ask.join('; ')}\n  settings: ${list(s.controls)}`); }
    console.log('\nAdd one: npm run sim -- new <starter> --id <name>');
  } else if (cmd === 'new') {
    const starter = args[1], id = opt('--id') ?? starter;
    const params = Object.fromEntries(all('--set').map((x) => { const [k, v] = x.split('='); return [k, Number(v)]; }));
    buildStarter(starter, params); // checks the name and the settings
    const file = join(here, 'sims.json'), cfg = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { sims: {} };
    if (cfg.sims[id]) fail(`sims.json already has "${id}"; choose another --id`);
    cfg.sims[id] = { starter, ...(Object.keys(params).length ? { params } : {}) };
    writeFileSync(file, `${JSON.stringify(cfg, null, 2)}\n`); readSims(here);
    const total = Math.round(buildStarter(starter, params).tour.reduce((s, x) => s + x.d, 0));
    console.log(`[sim] added "${id}" to sims.json. In scene.html:\n\n  <!-- after lib/motion.js -->\n${TAGS.map((t) => `  <script src="${t}"></script>`).join('\n')}\n\n  <div id="${id}" style="position:absolute; inset:0"></div>\n\n  // its own camera tour, ${total} seconds; give "shots" to direct it yourself\n  const ${id.replace(/-(\w)/g, (_, c) => c.toUpperCase())} = GFX.sim($('${id}'), '${id}', { at: 0, until: ${total} });\n  // in window.render:  ${id.replace(/-(\w)/g, (_, c) => c.toUpperCase())}(t);\n`);
    if (!resolveEngine(here).dir) console.log(`[sim] the 3D engine is not here yet: ${howTo()}`);
  } else if (cmd === 'show') {
    const id = args[1], s = readSims(here)[id];
    if (!s) fail(`no simulation "${id}" in sims.json (it has ${Object.keys(readSims(here)).join(', ')})`);
    const at = (v) => (typeof v === 'string' ? JSON.parse(readFileSync(isPrivate(v) ? privateAsset(here, v).path : join(here, v), 'utf8')) : v);
    const d = defineSim({ ...s, scenario: at(s.scenario), cinema: at(s.cinema), dress: at(s.dress), tour: at(s.tour) });
    if (args.includes('--json')) { console.log(JSON.stringify({ scenario: d.scenario, cinema: d.cinema, dress: d.dress, tour: d.tour }, null, 2)); process.exit(0); }
    const { nodes, kpis = [], duration } = d.scenario;
    console.log(`${id}: ${duration} simulated seconds\n  figures (hud, pins): ${kpis.map((k) => `"${k.name}"`).join(', ')}\n  names (pins, follow shots): ${nodes.flatMap((n) => [`node:${n.id}`, ...(n.type === 'dock' ? [`truck:${n.id}`, ...(d.cinema.loaders?.includes(n.id) ? [`loader:${n.id}`] : [])] : []), ...(n.type === 'fleet' ? Array.from({ length: n.vehicles ?? 1 }, (_, i) => `vehicle:${n.id}/${i}`) : [])]).join(', ')}\n  settings: ${list(d.controls) || 'none'}`);
    const doors = d.dress?.doors ?? (d.cinema.building?.openings ?? []).filter((x) => x.wall === 'z1' && x.kind === 'dock').map((x) => x.at).sort((a, b) => a - b);
    const where = nodes.filter((n) => Array.isArray(n.position) || n.position?.x !== undefined).map((n) => { const p = Array.isArray(n.position) ? n.position : [n.position.x, n.position.y ?? 0, n.position.z], door = doors.findIndex((x) => n.type === 'dock' && Math.abs(x - p[0]) < 0.1); return `${n.id} [${p.map((v) => +v.toFixed(1)).join(', ')}]${door > -1 ? ` (door ${door + 1} on the wall)` : ''}`; });
    if (where.length) console.log(`    ${where.join('\n    ')}`.replace(/^/, '  positions, in metres [x, y, z]:\n'));
    console.log('  shots:');
    for (const x of d.tour) console.log(`    { id: '${x.id}', d: ${x.d}, sim: ${JSON.stringify(x.sim)}, title: '${x.title}', camera: ${JSON.stringify(x.camera)} }`);
  } else if (cmd === 'build') {
    if (!hasSims(here)) { console.log('[sim] this film has no sims.json: npm run sim -- new <starter> adds a simulation (npm run sim -- starters lists them)'); process.exit(0); }
    const r = await ensureSims(here, { log: (m) => console.log(`[sim] ${m}`), force: args.includes('--force') });
    if (!r.built) console.log('[sim] sim/build is up to date');
    for (const c of r.credits) console.log(`[sim] credit: ${c.credit}`);
    const html = join(here, 'scene.html');
    if (existsSync(html)) for (const t of TAGS) if (!readFileSync(html, 'utf8').includes(t)) console.warn(`[sim] scene.html does not load ${t} yet: add <script src="${t}"></script> after lib/motion.js`);
  } else fail(`unknown command "${cmd}": setup, build, starters, new or show`);
} catch (e) { fail(e.message); }
