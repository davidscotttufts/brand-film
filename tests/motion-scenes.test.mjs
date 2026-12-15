// Every canvas scene and transition in the motion library, checked in Node on
// a recording canvas: the contract (seek equality, no hidden state, purity,
// no clocks or randomness), token-only colour (drawn for two brands), text
// inside the frame at 16:9, 9:16 and 1:1, and the params schema.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scenes, transitions, SOURCES } from '../motion/registry.mjs';
import { checkScene, checkTransition, fixedColours, textOutside, drawParams, drawOnce } from './lib/harness.mjs';
import { problems } from '../motion/schema.mjs';
import { TEST_TOKENS } from '../motion/tokens.mjs';

const motion = join(dirname(fileURLToPath(import.meta.url)), '..', 'motion');
const source = (x) => join(motion, SOURCES.find(([p]) => p === x)[1]);
const ONLY = process.env.MOTION_ONLY ? new RegExp(process.env.MOTION_ONLY) : null;
const pick = (list) => list.filter((x) => !ONLY || ONLY.test(x.id));
const ASPECTS = { '16:9': [1280, 720], '9:16': [720, 1280], '1:1': [960, 960] };

for (const scene of pick(scenes)) {
  test(`scene ${scene.id}: contract`, () => assert.deepEqual(checkScene(scene, { sourcePath: source(scene) }), []));
  test(`scene ${scene.id}: every hue comes from the brand`, () => {
    for (const ground of ['stage', 'card']) assert.deepEqual(fixedColours(scene, { ground }), [], `on the ${ground}`);
  });
  test(`scene ${scene.id}: text stays inside the frame at every aspect`, () => {
    for (const [name, size] of Object.entries(ASPECTS)) {
      // A design scene keeps its 16:9 design and is centred in its box, so a 9:16 stage gives it a 16:9 box.
      const box = scene.fit === 'design' && name !== '16:9' ? [size[0], Math.round(size[0] * 9 / 16)] : size;
      assert.deepEqual(textOutside(scene, box), [], `${name} (${box.join('×')})`);
    }
  });
  test(`scene ${scene.id}: refuses colour params and unknown settings`, () => {
    assert.ok(problems(scene.params, { ...scene.example, ink: '#ff0000' }).some((p) => /brand's tokens/.test(p)));
    assert.ok(problems(scene.params, { ...scene.example, nonsense: 1 }).length > 0);
  });
  test(`scene ${scene.id}: the same time and seed draw the same frame, for each brand`, () => {
    for (const tokens of TEST_TOKENS) {
      const p = drawParams(scene, scene.example, tokens);
      assert.deepEqual(drawOnce(scene, { params: p, phase: 0.37 }).tape, drawOnce(scene, { params: p, phase: 0.37 }).tape);
    }
  });
}

for (const t of pick(transitions)) {
  test(`transition ${t.id}: contract`, () => assert.deepEqual(checkTransition(t, { sourcePath: source(t) }), []));
  if (t.overlay) test(`transition ${t.id}: the overlay's hues come from the brand`, () => {
    const ov = { ...t.overlay, style: t.style ?? t.overlay.style ?? (() => ({})), example: t.example, ground: 'stage' };
    assert.deepEqual(fixedColours(ov, { phases: [0.2, 0.4, 0.5, 0.6, 0.8] }), []);
  });
}
