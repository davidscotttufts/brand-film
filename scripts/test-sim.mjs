// Draws a small film with a 3D simulation in headless Chrome: the engine's
// build, a short render, the same pixels from both directions, the player's
// hand-over and exact return, the picture a browser without WebGL shows, and
// the refusal to render a private asset publicly. Used by test-render.sh.
//
//   node test-sim.mjs <scaffolded film dir> [--gpu]
//
// Headless Chrome draws WebGL on the processor, so the stage is 480 × 270, the
// film 1.5 s and the drawing "draft": what is tested is when and what it
// draws, not how finely.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = resolve(process.argv[2]), gpu = process.argv.includes('--gpu') ? ['--gpu'] : [];
const run = (...args) => { const r = spawnSync(process.execPath, args, { cwd: dir, encoding: 'utf8' }); return { ok: r.status === 0, text: r.stdout + r.stderr }; };
const must = (...args) => { const r = run(...args); assert.ok(r.ok, `${args.join(' ')}:\n${r.text}`); return r.text; };
const json = (f) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
const save = (f, v) => writeFileSync(join(dir, f), typeof v === 'string' ? v : JSON.stringify(v, null, 2));

must('sim.mjs', 'setup');
must('sim.mjs', 'new', 'pallet-flow', '--id', 'line', '--set', 'layers=2');
save('film.json', { ...json('film.json'), basename: 'sim', aspects: ['16:9'], burnCaptions: [], cuts: [], posters: [] });
save('narration.json', { ...json('narration.json'), takes: [{ id: 'a', at: 0.1, until: 1.4, scene: 'a pallet is built', text: 'A pallet is built.' }] });
save('scene.html', `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>sim</title><link rel="stylesheet" href="brand-tokens.css">
<style>body { margin: 0 } #stage { position: relative; width: 480px; height: 270px; overflow: hidden } #line { position: absolute; inset: 0 }</style></head><body>
<div id="stage"><div id="line"></div></div>
<script src="lib/gfx.js"></script><script src="lib/motion.js"></script><script src="sim/build/data.js"></script><script src="sim/build/sim.js"></script>
<script>
const DURATION = 1.5, FPS = 8, CAPTIONS = [[0.1, 1.4, 'A pallet is built.']];
const line = GFX.sim(document.getElementById('line'), 'line', {
  at: 0, until: 1.5,
  shots: [
    { id: 'build', at: 0, sim: [60, 75], camera: { kind: 'orbit', around: [2.4, 1.2, 11], radius: 8.5, height: 2.6, from: 128, to: 100 } },
    { id: 'load', at: { word: 'built', or: 0.8 }, sim: [150, 158], title: 'Loaded', camera: { kind: 'orbit', around: [2.5, 0.5, 18.5], radius: 20, height: 10, from: 74, to: 60 } },
  ],
  pins: [{ on: 'node:wrapper', text: 'Wrapper', from: 0, until: 0.7 }], hud: [{ kpi: 'Pallets built' }],
});
const render = (t) => line(t);
Object.assign(window, { DURATION, FPS, CAPTIONS, render });
render(Number(new URLSearchParams(location.search).get('t') ?? 0));
</script></body></html>`);
must('tokens.mjs');

// A private asset cannot be in a public film.
const own = json('sims.json');
save('sims.json', { sims: { line: { ...own.sims.line, models: { 'prop:arm': 'private:arm' } } } });
for (const f of ['lint.mjs', 'render.mjs', 'player.mjs']) { const r = run(f); assert.equal(r.ok, false, `${f} let a private asset through`); assert.match(r.text, /a public film cannot carry a client's asset/); }
save('sims.json', own);

assert.match(must('lint.mjs'), /asks for a credit/, 'lint names the makers of the models');
save('film.json', { ...json('film.json'), publish: { ...json('film.json').publish, credits: 'description' } });
assert.doesNotMatch(must('lint.mjs'), /asks for a credit/);
const said = must('render.mjs', '--quality', 'draft', ...gpu);
assert.match(said, /verified: 12 frames/);
assert.ok(json('out/sim.publish.json').credits.some((c) => /Forklift.*CC BY 4\.0/.test(c.credit)), 'the models are credited');
must('player.mjs', '--quality', 'draft', ...gpu);
assert.ok(existsSync(join(dir, 'out/sim.player/sim/posters/0-1.jpg')));

const { chromium } = createRequire(join(dir, 'package.json'))('playwright-core');
const { chromePath, openStage, webglArgs } = await import(pathToFileURL(join(dir, 'lib/stage.mjs')).href);
process.argv.push('--quality', 'draft');
const film = await openStage({ chromium, scene: join(dir, 'scene.html') });
try {
  const ts = [0.1, 0.5, 0.85, 1.4], shots = async (list) => { const o = {}; for (const t of list) o[t] = (await film.shot(t, { type: 'png' })).toString('base64'); return o; };
  const f = await shots(ts), b = await shots([...ts].reverse());
  for (const t of ts) assert.ok(f[t] === b[t], `the frame at ${t}s depends on how it was reached`);
  assert.ok(new Set(Object.values(f)).size === ts.length, 'every moment is a different picture');
  const seen = await film.page.evaluate(() => { const c = SIMS[0].stage.renderer.domElement, to = document.createElement('canvas'); to.width = 48; to.height = 27; const g = to.getContext('2d'); g.drawImage(c, 0, 0, 48, 27); const d = g.getImageData(0, 0, 48, 27).data, s = new Set(); for (let i = 0; i < d.length; i += 4) s.add(`${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`); return s.size; });
  assert.ok(seen > 12, `the 3D picture is not blank (${seen} colours)`);
} finally { await film.browser.close(); }

const browser = await chromium.launch({ executablePath: chromePath(), args: webglArgs({ sims: true }) }), errors = [];
const open = async (init) => { const p = await browser.newPage({ viewport: { width: 640, height: 420 } }); p.setDefaultTimeout(240_000); if (init) await p.addInitScript(init); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(`${pathToFileURL(join(dir, 'out/sim.player/player.html')).href}?t=0&quality=draft#t=0.5`); await p.evaluate(() => GFX.simsReady()); return p; };
try {
  const p = await open(), pic = async () => (await p.locator('#stage').screenshot()).toString('base64'), state = () => p.evaluate(() => ({ hands: SIMS[0].hands, time: SIMS[0].stage.time, hash: location.hash }));
  await p.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent === 'Take control' && b.style.display !== 'none'));
  const before = await pic(), at = (await state()).hash;
  await p.keyboard.press('t'); assert.equal((await state()).hands, true, 'T takes control');
  await p.keyboard.press(' '); assert.deepEqual(await p.evaluate(() => [SIMS[0].hands, SIMS[0].stage.playing]), [true, false], 'Space stops the simulation, and does not leave it');
  const t0 = (await state()).time; await p.keyboard.press('.'); assert.ok(Math.abs((await state()).time - t0 - 5) < 1.1, 'the simulation moves by itself');
  await p.keyboard.press('ArrowLeft');
  await p.evaluate(() => { const r = [...document.querySelectorAll('label')].find((l) => l.textContent.startsWith('Layers')).querySelector('input'); r.value = 4; r.dispatchEvent(new Event('change')); });
  await p.keyboard.press('Escape');
  const s = await state(); assert.deepEqual([s.hands, s.hash], [false, at]);
  assert.ok(before === await pic(), 'the film is back at the exact frame'); await p.close();
  const off = await open(() => { window.SIM_OFF = true; });
  assert.equal(await off.evaluate(() => { const i = document.querySelector('#line img'); return i.style.display !== 'none' && i.naturalWidth > 0; }), true, 'a browser without WebGL shows the poster');
  await off.keyboard.press('t'); assert.equal(await off.evaluate(() => SIMS[0].hands), false);
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
console.log('ok simulation: 12 frames, the same both ways; the player hands over and returns; a poster without WebGL; private assets refused');
