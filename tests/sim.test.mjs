// Simulation scenes (GFX.sim): film time to simulation time, shots on narrated
// words, callouts, the player's hand-over, the starters, and private assets.
// No engine, no browser: scripts/test-sim.mjs draws them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cameraShots, checkedPins, frameFor, kpiText, pinLayout, planShots, shotAt, simEnd, simTime, timeKeys, wordTime } from '../motion/sim.mjs';
import { HANDS_KEYS, handsKeyAction, initialState, keyAction, reduce, simAt } from '../motion/nav.mjs';
import { KINDS, blockProblems, blockText, checkedBlocks, partCues, structureFit } from '../motion/blocks.mjs';

const T = join(dirname(fileURLToPath(import.meta.url)), '../plugins/brand-film/skills/brand-film/template');
const { STARTERS, buildStarter, starterIds } = await import(join(T, 'lib/sim/starters.mjs'));
const { manifestProblems, privateAsset, privateUse } = await import(join(T, 'lib/sim/private.mjs'));
const { ENGINE, howTo, resolveEngine } = await import(join(T, 'lib/sim/engine.mjs'));
const { asksCredit, creditProblem, creditsToShow, defineSim, insideHall, insideTrailer, isSite, keepInside, lightFor, scriptFiles, shortCredit } = await import(join(T, 'lib/sim/site.mjs'));
const { readSims } = await import(join(T, 'lib/sim/build.mjs'));
const { webglArgs } = await import(join(T, 'lib/stage.mjs'));
const orbit = { kind: 'orbit', around: [0, 0, 0], radius: 10, height: 4 };

test('time: a shot maps its film seconds to simulation seconds, speeds up, and holds', () => {
  const plan = planShots([{ at: 2, sim: [10, 50], camera: orbit }, { at: 6, speed: 2, camera: orbit }, { at: 8, speed: 0, camera: orbit }], { at: 2, until: 12 });
  assert.equal(simTime(plan, 2), 10); assert.equal(simTime(plan, 4), 30);
  assert.equal(simTime(plan, 7), 52, 'speed goes on from where the last shot ended');
  assert.equal(simTime(plan, 9), 54); assert.equal(simTime(plan, 11.9), 54, 'speed 0 holds the world');
  assert.equal(simTime(plan, 0), 10, 'before the scene: its first moment'); assert.equal(simTime(plan, 99), 54);
  assert.equal(simEnd(plan), 54); assert.equal(shotAt(plan, 7).index, 1);
});

test('time: the same film second gives the same simulation second from either direction', () => {
  const plan = planShots([{ sim: [0, 33.3], d: 3, camera: orbit }, { speed: 0.25, d: 2, camera: orbit }], { at: 1, until: 7 });
  const ts = Array.from({ length: 180 }, (_, i) => 1 + i / 30), f = ts.map((t) => simTime(plan, t)), b = [...ts].reverse().map((t) => simTime(plan, t)).reverse();
  assert.deepEqual(f, b);
  for (let i = 1; i < f.length; i++) assert.ok(f[i] >= f[i - 1], 'never runs back by itself');
});

test('time: keys replace the shots\' own clocks, and must go forward in film time', () => {
  const plan = planShots([{ sim: [0, 1], camera: orbit }], { at: 0, until: 10 }), keys = timeKeys([[0, 5], [4, 45], [10, 45]]);
  assert.equal(simTime(plan, 2, keys), 25); assert.equal(simTime(plan, 8, keys), 45);
  assert.throws(() => timeKeys([[0, 1], [0, 2]]), /must increase/);
});

test('shots: anchored to a narrated word, with a fallback before the film has a voice', () => {
  const words = [{ take: 'a', text: 'It', start: 1, end: 1.2 }, { take: 'a', text: 'reverses,', start: 4.5, end: 5 }, { take: 'b', text: 'Reverses', start: 8, end: 8.4 }];
  assert.equal(wordTime({ word: 'reverses' }, words), 4.5);
  assert.equal(wordTime({ word: 'reverses', nth: 2 }, words), 8);
  assert.equal(wordTime({ word: 'reverses', take: 'b', edge: 'end', offset: 0.1 }, words), 8.5);
  assert.equal(wordTime({ word: 'reverses', or: 6 }, []), 6);
  assert.throws(() => wordTime({ word: 'reverses' }, []), /no narrated words/);
  assert.throws(() => wordTime({ word: 'forklift', or: 6 }, words), /does not say "forklift"/, 'a wrong word is an error, not the fallback');
  const plan = planShots([{ at: 0, sim: [0, 9], camera: orbit }, { at: { word: 'reverses' }, sim: [9, 20], camera: orbit }], { at: 0, until: 10, words });
  assert.equal(plan[0].end, 4.5);
});

test('shots: problems are named', () => {
  const bad = (s, re) => assert.throws(() => planShots(s, { at: 0, until: 10 }), re);
  bad([], /at least one shot/);
  bad([{ sim: [0, 1], speed: 2, camera: orbit }], /sim or speed, not both/);
  bad([{ camera: { kind: 'zoom' } }], /camera.kind must be one of/);
  bad([{ zoom: 1, camera: orbit }], /"zoom" is not a setting/);
  bad([{ at: 0, camera: orbit }, { at: 12, camera: orbit }], /inside 0–10s/);
  bad([{ at: 0, camera: orbit }, { camera: orbit }], /no "at"/);
});

test('camera: a tall stage uses the shot\'s tall settings, and keeps the subject by a wider lens then distance', () => {
  const plan = planShots([{ sim: [0, 1], camera: orbit, tall: { radius: 20 } }], { at: 0, until: 4 });
  assert.equal(cameraShots(plan)[0].radius, 10); assert.equal(cameraShots(plan, 9 / 16)[0].radius, 20);
  const pose = { position: { x: 0, y: 0, z: 10 }, target: { x: 0, y: 0, z: 0 }, fov: 40 };
  assert.deepEqual(frameFor(pose, 16 / 9), pose);
  const tall = frameFor(pose, 9 / 16); assert.equal(tall.fov, 54); assert.ok(tall.position.z > 10);
});

test('callouts: placed beside their object, inside the stage and clear of the figures', () => {
  const card = { width: 300, height: 90 }, stage = { width: 1920, height: 1080 };
  const a = pinLayout({ x: 400, y: 500 }, card, stage); assert.ok(a.right && a.x > 400 && a.y < 500);
  assert.equal(pinLayout({ x: 1700, y: 500 }, card, stage).right, false);
  const c = pinLayout({ x: 1300, y: 160 }, card, stage, { side: 'right', avoid: [{ x: 1500, y: 60, w: 340, h: 110 }] });
  assert.ok(c.y >= 170, 'moves below the figures');
  assert.throws(() => checkedPins([{ on: 'door', text: 'x' }], { at: 0, until: 1 }), /a point \[x, y, z\]/);
  assert.throws(() => checkedPins([{ on: [0, 0, 0], text: 'x', colour: 'red' }], { at: 0, until: 1 }), /unknown setting colour/);
});

test('figures: shares as percent, thousands grouped, nothing invented for a missing value', () => {
  assert.equal(kpiText(0.42, 'percent'), '42%'); assert.equal(kpiText(12345.6, 'perHour'), '12,346'); assert.equal(kpiText(undefined, 'count'), '–');
});

test('player: taking control stops the film, and giving it back returns to the same moment', () => {
  const ctx = { duration: 40, chapters: [{ at: 0, title: 'a' }, { at: 20, title: 'b' }], branches: [], sims: [{ id: 'yard', from: [5, 15] }] };
  assert.equal(keyAction({ key: 't' }), 'take'); assert.equal(simAt(ctx.sims, 4.9), null); assert.equal(simAt(ctx.sims, 5).id, 'yard');
  let s = initialState({ t: 7.25, playing: true });
  s = reduce(s, 'take', ctx); assert.deepEqual([s.hands, s.playing, s.t], ['yard', false, 7.25]);
  for (const a of ['play', 'next', { type: 'tick', dt: 3 }, 'blackout', 'detail', 'chapter:2']) assert.deepEqual(reduce(s, a, ctx), s, 'the film stands still');
  const help = reduce(s, 'help', ctx); assert.equal(reduce(help, 'return', ctx).hands, 'yard', 'Esc closes the help first');
  s = reduce(s, 'return', ctx); assert.deepEqual([s.hands, s.playing, s.t], [null, true, 7.25]);
  assert.equal(reduce(initialState({ t: 30 }), 'take', ctx).hands, null, 'nothing to take outside a simulation');
  assert.equal(handsKeyAction({ key: 'Escape' }), 'return'); assert.equal(handsKeyAction({ key: 'ArrowLeft' }), 'sim:left'); assert.equal(handsKeyAction({ key: 'r', metaKey: true }), null);
  assert.ok(HANDS_KEYS.length > 5);
});

test('starters: each builds, from its smallest settings to its largest, with a tour inside its run', () => {
  assert.deepEqual(starterIds, ['truck-dock', 'distribution-centre', 'picking-station', 'pallet-flow']);
  for (const id of starterIds) for (const pick of ['min', 'value', 'max']) {
    const d = buildStarter(id, Object.fromEntries(STARTERS[id].controls.map((c) => [c.key, c[pick]])));
    const plan = planShots(d.tour, { at: 0, until: 20 }), ids = d.scenario.nodes.map((n) => n.id);
    assert.equal(new Set(ids).size, ids.length); assert.ok(d.scenario.kpis.length >= 2);
    assert.ok(simEnd(plan) <= d.scenario.duration, `${id}: the tour ends inside the run`);
    for (const s of d.tour) { const m = /^(truck|vehicle|node):([^/]+)/.exec(s.camera.target); if (m) assert.ok(ids.includes(m[2]), `${id}: follows ${s.camera.target}`); }
  }
  assert.throws(() => buildStarter('truck-dock', { doors: 99 }), /from 3 to 8/);
  assert.throws(() => buildStarter('truck-dock', { colour: 1 }), /no setting "colour"/);
  assert.throws(() => buildStarter('airport'), /choose one of/);
});

test('site: a starter is furnished; its look, theme and models can be changed from sims.json', () => {
  for (const id of starterIds) { const d = defineSim({ starter: id }); assert.ok(d.site && d.cinema.building.style === 'warehouse' && d.cinema.interior && d.cinema.people.length && (d.cinema.yard || id === 'picking-station'), id); }
  const d = defineSim({ starter: 'truck-dock', look: 'crisp', theme: { colors: { band: '#112233' }, logo: { src: 'assets/sign.png' } }, models: { 'vehicle:forklift': 'models/truck.glb', people: null } });
  assert.equal(d.cinema.look.preset, 'crisp'); assert.equal(d.cinema.theme.colors.band, '#112233');
  assert.equal(d.cinema.models.forklift.src, 'models/truck.glb'); assert.equal(d.cinema.models.person, undefined, 'null leaves the sample out');
  assert.ok(d.cinema.models.tractor.src.startsWith('sample:'), 'the others stay');
  const files = scriptFiles(d.cinema); assert.ok(files.includes('models/truck.glb') && files.includes('assets/sign.png'));
  assert.equal(defineSim({ starter: 'truck-dock' }, { doors: 4 }).params.doors, 4, 'a what-if setting');
  assert.notEqual(defineSim({ starter: 'truck-dock' }).cinema, defineSim({ starter: 'truck-dock' }).cinema, 'nothing is shared between two builds');
});

test('site: what a 1.6 film said still works', () => {
  const plain = defineSim({ scenario: { nodes: [{ id: 'a', type: 'source' }] }, cinema: { building: { x0: 0, x1: 9, z0: 0, z1: 9 } }, dress: { sign: { at: 3 } } });
  assert.equal(plain.site, false, 'a custom scenario with none of the new parts is drawn as it was'); assert.deepEqual(plain.dress, { sign: { at: 3 } }); assert.equal(plain.cinema.models, undefined);
  assert.ok(isSite({ yard: {} }) && !isSite({ building: {} }) && !isSite(undefined));
  const d = defineSim({ starter: 'truck-dock', dress: { sign: { at: 3 }, racks: [{ x: 1, z: 2, length: 8 }], people: [], props: [{ model: 'prop:arm' }] } });
  assert.deepEqual(d.cinema.building.sign, { at: 3 }); assert.deepEqual(d.cinema.people, []); assert.deepEqual([d.cinema.interior.racks.length, d.cinema.interior.racks[0].x1], [1, 9]);
  assert.deepEqual(Object.keys(d.dress), ['props'], 'the page still places the props');
});

test('site: the light is the hall\'s indoors and the sky\'s outside, from the camera alone', () => {
  const building = { x0: -20, x1: 20, z0: -20, z1: 20, height: 10 }, docks = [{ x: 0, z: 20, yaw: -90 }], base = { exposure: 1, warmth: 0.2 }, p = (x, y, z) => ({ x, y, z });
  assert.equal(insideHall(building, p(0, 2, 0)), 1); assert.equal(insideHall(building, p(0, 2, 25)), 0); assert.equal(insideHall(building, p(0, 12, 0)), 0);
  assert.equal(insideTrailer(docks, p(0, 2, 26)), 1); assert.equal(insideTrailer(docks, p(3, 2, 26)), 0); assert.equal(insideTrailer(docks, p(0, 2, 34)), 0, 'past the nose');
  const site = { building, docks }, inside = lightFor(site, p(0, 2, 0), p(0, 1, 2), base), outside = lightFor(site, p(0, 2, 60), p(0, 1, 30), base);
  assert.deepEqual([inside.interior, inside.exposure], [1, 0.7]); assert.deepEqual([outside.interior, outside.exposure, outside.blur], [0, 1, 0]); assert.ok(inside.blur > 0.3);
  const to = keepInside(site, p(0, 2, 10), p(0, 2, 40)); assert.ok(to.z > 15 && insideHall(building, to) > 0.9, 'a narrow picture does not back out through the wall');
  const van = keepInside(site, p(0, 2, 30), p(0, 2, 40)); assert.ok(van.z > 30 && van.z < 33.4);
  assert.deepEqual(keepInside(site, p(0, 2, 30), p(0, 2, 31)), p(0, 2, 31)); assert.deepEqual(keepInside(site, p(0, 9, 60), p(0, 9, 90)), p(0, 9, 90));
});

test('credits: CC BY models are named on screen, or lint says who is missing', () => {
  const cc = { licence: 'CC BY 4.0', credit: '"Fork_lift" by Ann (https://example.com), CC BY 4.0, scaled' }, free = { licence: 'CC0 1.0', credit: 'Cartons' };
  assert.ok(asksCredit(cc) && !asksCredit(free)); assert.equal(shortCredit(cc), '“Fork lift” by Ann'); assert.deepEqual(creditsToShow([cc, free]), [{ text: '“Fork lift” by Ann', licence: 'CC BY 4.0' }]);
  assert.match(creditProblem([cc], '<div></div>'), /asks for a credit.*by Ann/); assert.equal(creditProblem([free], ''), null);
  assert.equal(creditProblem([cc], 'GFX.credits(el)'), null); assert.equal(creditProblem([cc], '<p>Forklift: Ann</p>'), null); assert.equal(creditProblem([cc], '', { publish: { credits: 'description' } }), null);
});

const folder = (files) => { const d = mkdtempSync(join(tmpdir(), 'bf-sim-')); for (const [f, v] of Object.entries(files)) { mkdirSync(dirname(join(d, f)), { recursive: true }); writeFileSync(join(d, f), typeof v === 'string' ? v : JSON.stringify(v)); } return d; };
const manifest = { assets: { arm: { file: 'models/arm.glb', kind: 'model', credit: 'Supplied by the client', licence: 'client' } } };
const sims = { sims: { line: { starter: 'pallet-flow', models: { 'prop:arm': 'private:arm' } } } };

test('private assets: refused in a public film, allowed through the manifest in a private one', () => {
  const d = folder({ 'sims.json': sims, 'assets/private/manifest.json': manifest, 'assets/private/models/arm.glb': 'glTF' });
  assert.match(privateUse(d, {}).problems.join(), /a public film cannot carry a client's asset/);
  assert.match(privateUse(d, { visibility: 'public' }).problems.join(), /public film/);
  assert.deepEqual(privateUse(d, { visibility: 'private' }), { refs: ['private:arm'], problems: [] });
  assert.equal(privateAsset(d, 'private:arm').credit, 'Supplied by the client');
  assert.throws(() => privateAsset(d, 'private:crane'), /is not in assets\/private\/manifest.json/);
});

test('private assets: a path into the folder, an unlisted name and a bad manifest are refused too', () => {
  const direct = folder({ 'scene.html': '<img src="assets/private/plan.png">' });
  assert.match(privateUse(direct, { visibility: 'private' }).problems.join(), /names a file in assets\/private directly/);
  const unlisted = folder({ 'sims.json': sims }); assert.match(privateUse(unlisted, { visibility: 'private' }).problems.join(), /is not in assets\/private\/manifest.json/);
  assert.match(privateUse(folder({}), { visibility: 'secret' }).problems.join(), /"public" or "private"/);
  const bad = (a, re) => assert.match(manifestProblems({ assets: { x: { file: 'a.glb', kind: 'model', credit: 'c', licence: 'l', ...a } } }, undefined, '2026-06-01').join(), re);
  bad({ file: '../a.glb' }, /a path inside/); bad({ credit: '' }, /credit is required/); bad({ kind: 'sound' }, /kind is one of/); bad({ expires: '2026-05-31' }, /ended on 2026-05-31/);
  assert.deepEqual(manifestProblems(manifest), []);
});

test('private assets: git never sees them, and the player never copies them', () => {
  assert.match(readFileSync(join(T, '.gitignore'), 'utf8'), /^assets\/private\/$/m);
  assert.match(readFileSync(join(T, '.gitignore'), 'utf8'), /^sim\/build\/$/m);
  assert.match(readFileSync(join(T, 'player.mjs'), 'utf8'), /'assets\/private', 'lib\/sim'/);
});

test('sims.json: mistakes are named', () => {
  const read = (s) => () => readSims(folder({ 'sims.json': { sims: s } }));
  assert.throws(read({}), /defines no simulation/); assert.throws(read({ Yard: { starter: 'truck-dock' } }), /lower-case/);
  assert.throws(read({ yard: {} }), /give a starter/); assert.throws(read({ yard: { starter: 'truck-dock', colour: 1 } }), /unknown setting colour/);
});

test('engine: one pinned place, optional, with instructions when it is missing', () => {
  assert.ok(/^[0-9a-f]{40}$/.test(ENGINE.commit ?? '') || /^openflow3d@/.test(ENGINE.npm ?? ''));
  const none = resolveEngine(folder({}), { BRAND_FILM_CACHE: folder({}) }); assert.equal(none.dir, null); assert.match(howTo(), /npm run sim -- setup/);
  // A release from before the cinema module is not used, and says why.
  const old = folder({ 'node_modules/openflow3d/package.json': { version: '1.0.0', exports: { '.': {} } } });
  assert.match(resolveEngine(old, { BRAND_FILM_CACHE: folder({}) }).why, /has no "cinema" module/);
  assert.equal(JSON.stringify(JSON.parse(readFileSync(join(T, 'package.json'), 'utf8'))).includes('openflow3d'), false);
});

test('Chrome: no WebGL flags for a film without simulations; the processor unless --gpu', () => {
  assert.deepEqual(webglArgs({ sims: false, gpu: true }), []);
  assert.ok(webglArgs({ sims: true, gpu: false }).includes('--use-angle=swiftshader'));
  assert.ok(webglArgs({ sims: true, gpu: true, platform: 'darwin' }).includes('--use-angle=metal'));
});

// ── table and flow blocks ──
const table = { id: 't', kind: 'table', columns: [{ label: 'Plan' }, { label: 'Price', align: 'end' }], rows: [['Basic', '10'], ['Team', '30']], source: 'price list', date: '2026-01-02' };
const flow = { id: 'f', kind: 'flow', direction: 'right', steps: [{ label: 'Brief' }, { label: 'Draft', note: 'In a day' }, { label: 'Film' }] };
test('blocks: a table and a flow are checked, and nothing is filled in', () => {
  assert.ok(KINDS.includes('table') && KINDS.includes('flow')); assert.deepEqual(blockProblems([table, flow]), []); checkedBlocks([table, flow]);
  const says = (b, re) => assert.match(blockProblems([b]).join('; '), re);
  says({ ...table, rows: [['Basic']] }, /one cell for each of the 2 columns/); says({ ...table, rows: [['Basic', '']] }, /is empty/);
  assert.deepEqual(blockProblems([{ ...table, rows: [['Basic', '']], allowBlank: true }]), []);
  says({ ...table, columns: [{ label: 'A' }, { label: 'a' }] }, /two columns are headed/); says({ ...table, source: undefined }, /source|date needs/);
  says({ ...flow, direction: 'left' }, /right or down/); says({ ...flow, steps: [{ label: 'One' }] }, /2–6 steps/); says({ ...flow, steps: [{ label: 'One' }, { label: 'one' }] }, /two steps are called/);
});
test('blocks: a table or flow too small to read is refused, with what to do', () => {
  assert.deepEqual(structureFit(table, { w: 1600, h: 400 }), []); assert.deepEqual(structureFit(flow, { w: 1600, h: 300 }), []);
  assert.match(structureFit(table, { w: 1600, h: 90 }).join(), /use fewer rows/); assert.match(structureFit({ ...table, rows: [['A cell of rather a lot of text', 'x']] }, { w: 400, h: 400 }).join(), /fit \d+ each here/);
  assert.match(structureFit({ ...flow, steps: [...flow.steps, { label: 'Internationalisation' }] }, { w: 700, h: 400 }).join(), /use direction "down"/);
});
test('blocks: rows and steps appear in turn, and read as text', () => {
  assert.deepEqual(partCues(flow, 2, 0.5).map((c) => [c.id, c.t]), [['f:step-1', 2], ['f:step-2', 2.5], ['f:step-3', 3]]);
  assert.equal(partCues(table, 0).length, 2); assert.equal(blockText(flow), '1 Brief → 2 Draft (In a day) → 3 Film');
  assert.match(blockText(table), /Plan: Basic, Price: 10\. .*Source: price list, 2026-01-02/);
});
