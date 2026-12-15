// lib/motion.js, the plain script a film loads, is built from motion/ by
// scripts/build-motion.mjs. These tests hold it to the modules: it is current,
// and every part it carries draws exactly what the module draws.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { build, OUT } from '../scripts/build-motion.mjs';
import { scenes, transitions } from '../motion/registry.mjs';
import { createTapeContext } from './lib/tape.mjs';
import { drawParams } from './lib/harness.mjs';

const lib = new URL('../plugins/brand-film/skills/brand-film/template/lib/', import.meta.url);
const load = () => {
  const ctx = { structuredClone };
  vm.runInNewContext(readFileSync(new URL('gfx.js', lib), 'utf8'), ctx);
  vm.runInNewContext(readFileSync(new URL('motion.js', lib), 'utf8'), ctx);
  return ctx.GFX;
};
const G = load();

test('lib/motion.js is current (npm run build:motion)', () => {
  assert.equal(readFileSync(OUT, 'utf8'), build(), 'lib/motion.js is stale: run npm run build:motion');
});

test('it extends GFX without replacing the graphics kit', () => {
  for (const k of ['counter', 'barChart', 'titleCard', 'ramp', 'win']) assert.equal(typeof G[k], 'function', k);
  assert.equal(G.ease(0.5), 0.5, 'GFX.ease(v) still eases');
  assert.equal(G.ease.curves.easeOutBounce(0.5), 0.765625);
  assert.equal(G.ease.get('bounce')(1), 1);
  for (const k of ['scene', 'transition', 'camera', 'blocks', 'cue', 'player']) assert.equal(typeof G[k], 'function', k);
  for (const k of ['beat', 'count', 'reading', 'nav', 'physics']) assert.equal(typeof G[k], 'object', k);
  assert.deepEqual([...G.scene.ids], scenes.map((s) => s.id));
  assert.deepEqual([...G.transition.ids], transitions.map((t) => t.id));
  assert.ok(G.camera.moves.includes('push-in'));
});

// Draw a sequence on one instance (stepping), as a film does, through the module and through the bundle.
const sequence = (part, params) => {
  const t = createTapeContext(640, 360), inst = part.init(t.ctx, { pixelRatio: 1 }), out = [];
  for (const p of [0, 0.1, 0.3, 0.5, 0.6, 0.75, 0.9, 1]) { t.begin(); inst.draw({ phase: p, params, width: 640, height: 360 }); out.push(JSON.stringify(t.tape())); }
  return out;
};

for (const s of scenes) {
  test(`bundle draws ${s.id} exactly as the module does`, () => {
    const b = G.motion.part(s.id), params = drawParams(s);
    assert.deepEqual(sequence(b, JSON.parse(JSON.stringify(params))), sequence(s, params));
  });
}
for (const tr of transitions) {
  test(`bundle runs ${tr.id} exactly as the module does`, () => {
    const b = G.motion.part(tr.id), params = drawParams(tr);
    for (let i = 0; i <= 20; i++) assert.deepEqual(JSON.parse(JSON.stringify(b.composite(i / 20, params))), tr.composite(i / 20, params));
    if (tr.overlay) assert.deepEqual(sequence(b.overlay, JSON.parse(JSON.stringify(params))), sequence(tr.overlay, params));
  });
}
