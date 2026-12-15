// Scene-specific checks for the isometric scenes (iso-process, iso-card) and
// the bubble card, beyond the shared contract in motion-scenes.test.mjs:
// variants (every shape, icon, tone and walker), step sequencing, text()
// agreeing with what is painted, and the plain-language errors.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkScene, fixedColours, drawParams, drawOnce, scanSource } from './lib/harness.mjs';
import { TEST_TOKENS } from '../motion/tokens.mjs';
import iso, { processModel, stepTimes, SHAPES, ICONS, TONES } from '../motion/scenes/iso/iso-process.mjs';
import isoCard, { ICONS as CARD_ICONS } from '../motion/scenes/cards/iso-card.mjs';
import bubbleCard from '../motion/scenes/cards/bubble-card.mjs';

const path = (rel) => fileURLToPath(new URL(`../motion/scenes/${rel}`, import.meta.url));
const SOURCES = ['iso/engine.mjs', 'iso/iso-process.mjs', 'cards/iso-card.mjs', 'cards/bubble-card.mjs', 'cards/common.mjs'];

const six = {
  steps: ['One', 'Two', 'Three', 'Four', 'Five', 'Six'].map((label, i) => ({ label, figure: String(i + 1), icon: ICONS[i], count: 4 + i, shape: SHAPES[i], tone: TONES[i % TONES.length] })),
  inset: { step: 5, caption: 'Caption' }, walker: 'sphere',
};

/** Every string painted with fillText when `scene` draws `params` at `phase`. */
const painted = (scene, params, phase, size = [1280, 720]) =>
  drawOnce(scene, { params: drawParams(scene, params), phase, size }).tape.filter((op) => op[0] === 'fillText').map((op) => op[1]);
const tokens = (s) => s.split(/\s+/).filter(Boolean).map((x) => x.toLowerCase());

test('sources: no clocks or randomness, and no fixed colours beyond white and black', () => {
  for (const rel of SOURCES) {
    assert.deepEqual(scanSource(path(rel)), []);
    const src = readFileSync(path(rel), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
    const hexes = (src.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) ?? []).filter((h) => !/^#(fff|000)(fff|000)?$/i.test(h));
    assert.deepEqual(hexes, [], rel);
    const rgbs = (src.match(/\brgba?\(\s*\d[^)]*\)/g) ?? []).filter((c) => !/^rgba?\((0,0,0|255,255,255)(,[\d.]+)?\)$/.test(c.replace(/\s+/g, '')));
    assert.deepEqual(rgbs, [], `${rel}: a literal rgb() colour`);
  }
});

test('iso-process: one step, six steps and every shape, icon, tone and walker conform', () => {
  for (const params of [{ steps: [{ label: 'Only step' }] }, six, { ...six, walker: 'person', scenery: false }, { ...six, walker: 'none', inset: undefined }]) {
    const scene = { ...iso, example: JSON.parse(JSON.stringify(params)) };
    assert.deepEqual(checkScene(scene), [], JSON.stringify(params));
    for (const ground of ['stage', 'card']) assert.deepEqual(fixedColours(scene, { ground, phases: [0.1, 0.35, 0.6, 0.75, 0.9] }), [], `${ground}: ${JSON.stringify(params)}`);
  }
});

test('iso-process: steps appear in sequence', () => {
  const m = processModel(iso.example), labels = iso.example.steps.map((s) => s.label.toUpperCase());
  for (let i = 0; i < m.n; i++) {
    const words = iso.text(iso.example, stepTimes(m, i).pin[1]);
    assert.ok(words.includes(labels[i]), `step ${i} is labelled once its pin is out`);
    if (i + 1 < m.n) assert.ok(!words.includes(labels[i + 1]), `step ${i + 1} waits for step ${i}`);
  }
});

test('iso-process: every label, figure and the inset caption are on screen at the end', () => {
  const drawn = painted(iso, iso.example, 1), words = iso.text(iso.example, 1);
  for (const s of iso.example.steps) for (const w of [s.label.toUpperCase(), s.figure, s.unit]) { assert.ok(drawn.includes(w), w); assert.ok(words.includes(w), w); }
  assert.ok(drawn.includes(iso.example.inset.caption) && words.endsWith(iso.example.inset.caption));
  assert.equal(iso.text(iso.example, 0), '');
});

test('iso-process: rejects steps it cannot lay out', () => {
  assert.throws(() => processModel({ steps: [] }), /1–6 steps/);
  assert.throws(() => processModel({ steps: Array(7).fill({ label: 'x' }) }), /1–6 steps/);
  assert.throws(() => processModel({ steps: [{ label: 'x'.repeat(25) }] }), /1–24/);
  assert.throws(() => processModel({ steps: [{ label: 'x', count: 25 }] }), /0 to 24/);
  assert.throws(() => processModel({ steps: [{ label: 'x', tone: 'red' }] }), /tone/);
  assert.throws(() => processModel({ steps: [{ label: 'x' }], inset: { step: 1 } }), /inset/);
});

test('iso-process: a step tone changes the colours, for each brand', () => {
  for (const t of TEST_TOKENS) {
    const colours = (tone) => JSON.stringify(drawOnce(iso, { params: drawParams(iso, { steps: [{ label: 'One', tone, shape: 'block' }] }, t), phase: 0.6 }).tape.filter((op) => op[0] === '=' && op[1] === 'fillStyle'));
    assert.notEqual(colours('accent'), colours('muted'));
  }
});

const CARDS = [isoCard, bubbleCard];
const COPY = ['kicker', 'headline', 'attribution', 'cta'];
for (const card of CARDS) {
  test(`${card.id}: variants conform (quote on/off, minimal copy, a long headline, every icon and tone)`, () => {
    const long = 'A considerably longer headline that has to wrap across several lines of type';
    const variants = [{ ...card.example, quote: !card.example.quote }, { headline: 'Only a headline' }, { ...card.example, headline: long }];
    if (card === isoCard) for (const icon of CARD_ICONS) for (const tone of TONES) variants.push({ ...card.example, icon, tone });
    if (card === bubbleCard) variants.push({ ...card.example, tail: 'right' }, { ...card.example, tail: 'none', sparkles: false });
    for (const params of variants) {
      const scene = { ...card, example: params };
      assert.deepEqual(checkScene(scene, { phases: [0, 0.3, 0.6, 1], steps: 6 }), [], JSON.stringify(params));
      assert.deepEqual(fixedColours(scene), [], JSON.stringify(params));
    }
  });

  test(`${card.id}: the final frame shows all copy and text() matches it`, () => {
    const final = card.text(card.example, 1), shown = new Set(tokens(painted(card, card.example, 1).join(' ')));
    for (const key of COPY) for (const word of tokens(card.example[key])) assert.ok(tokens(final).includes(word), `${key}: "${word}" missing from text()`);
    for (const word of tokens(final)) assert.ok(shown.has(word), `text() reports "${word}" but the frame does not paint it`);
    assert.equal(card.text(card.example, 0), '', 'nothing is on screen at phase 0');
    for (const p of [0.2, 0.35, 0.5]) {
      const now = new Set(tokens(painted(card, card.example, p).join(' ')));
      for (const word of tokens(card.text(card.example, p))) assert.ok(now.has(word), `phase ${p}: "${word}"`);
    }
  });

  test(`${card.id}: the schema is strict and bounded`, () => {
    assert.equal(card.params.additionalProperties, false);
    assert.deepEqual(card.params.required, ['headline']);
    assert.equal(card.params.properties.headline.maxLength, 90);
    assert.throws(() => card.text({ headline: '' }, 1), /headline/);
  });
}
