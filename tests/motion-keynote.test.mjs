// The keynote scenes (motion/scenes/keynote), beyond the shared contract in
// motion-scenes.test.mjs: what each one paints at its first and last frame,
// that the accent and ink come from the brand, and the text it reports.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { scanSource, drawParams, drawOnce } from './lib/harness.mjs';
import { palette as brandPalette, TEST_TOKENS } from '../motion/tokens.mjs';
import { rgba } from '../motion/scenes/keynote/engine.mjs';
import stage from '../motion/scenes/keynote/keynote-stage.mjs';
import digits from '../motion/scenes/keynote/keynote-digits.mjs';
import caret from '../motion/scenes/keynote/keynote-caret.mjs';

const engine = fileURLToPath(new URL('../motion/scenes/keynote/engine.mjs', import.meta.url));
const tapeAt = (scene, phase, params = scene.example, tokens = TEST_TOKENS[0]) =>
  drawOnce(scene, { params: drawParams(scene, params, tokens), phase }).tape;
const texts = (tape) => tape.filter((op) => op[0] === 'fillText').map((op) => op[1]);
const fills = (tape) => tape.filter((op) => op[0] === '=' && op[1] === 'fillStyle').map((op) => op[2]);

test('the shared engine passes the forbidden-source scan', () => assert.deepEqual(scanSource(engine), []));

test('keynote-stage: nothing of the panels at phase 0, everything settled at phase 1', () => {
  const p0 = tapeAt(stage, 0);
  assert.deepEqual(texts(p0), [], 'no copy painted at phase 0');
  assert.ok(!p0.some((op) => op[0] === 'roundRect'), 'no panel geometry at phase 0');
  const p1 = tapeAt(stage, 1), words = texts(p1);
  assert.ok(words.includes('Your headline here') && words.includes('YOUR KICKER') && words.filter((w) => w === 'Supporting copy').length === 3);
  // Fully lit: the headline gradient's lit stop is the brand ink at full strength.
  const ink = brandPalette(TEST_TOKENS[0], 'stage').ink;
  assert.ok(p1.some((op) => op[0] === 'addColorStop' && op[3] === rgba(ink, 1)));
  assert.equal(stage.text(stage.example, 0), '');
  assert.match(stage.text(stage.example, 1), /^YOUR KICKER\nYour headline here\nFirst point: Supporting copy/);
});

test('keynote-stage: the accent comes from the brand (was setAccent)', () => {
  const [a, b] = TEST_TOKENS.map((t) => brandPalette(t, 'stage').accent);
  assert.notEqual(a, b);
  assert.ok(fills(tapeAt(stage, 1, stage.example, TEST_TOKENS[0])).includes(a));
  const other = fills(tapeAt(stage, 1, stage.example, TEST_TOKENS[1]));
  assert.ok(other.includes(b) && !other.includes(a));
});

test('keynote-stage: draws on a card ground too', () => {
  const params = drawParams(stage, stage.example, TEST_TOKENS[0], 'card');
  const tape = drawOnce(stage, { params, phase: 1 }).tape;
  assert.ok(fills(tape).includes(brandPalette(TEST_TOKENS[0], 'card').ground));
});

test('keynote-digits: locks onto the exact figure', () => {
  const final = texts(tapeAt(digits, 1));
  assert.equal(['1', '2', ',', '4', '0', '8'].every((c) => final.includes(c)), true);
  assert.equal(digits.text(digits.example, 1), 'YOUR LABEL\n12,408 units.\nYour caption with 80% highlighted.');
  assert.equal(digits.text(digits.example, 0), '');
  const counted = { ...digits.example, roll: 'count', counter: { to: 4.2, decimals: 1, prefix: '$', suffix: 'M' } };
  const r = drawOnce(digits, { params: drawParams(digits, counted), phase: 0.3 });
  assert.equal(r.balanced, true);
  assert.deepEqual(r.leaks, []);
  assert.match(digits.text(counted, 1), /^YOUR LABEL\n\$4\.2M units\./);
});

test('keynote-digits: the highlighted phrase is painted in the brand accent', () => {
  const tape = tapeAt(digits, 1), accent = brandPalette(TEST_TOKENS[0], 'stage').accent;
  const i = tape.findIndex((op) => op[0] === 'fillText' && op[1] === '80%');
  assert.ok(i > 0);
  const last = tape.slice(0, i).filter((op) => op[0] === '=' && op[1] === 'fillStyle').at(-1);
  assert.equal(last[2], accent);
});

test('keynote-caret: types the line and shows the end card', () => {
  assert.equal(caret.text(caret.example, 0), '');
  assert.equal(caret.text(caret.example, 1), 'Your line here.\nYour title\nYour supporting line');
  assert.ok(texts(tapeAt(caret, 1)).includes('Your line here.'));
  const mid = caret.text(caret.example, 0.3);
  assert.ok(mid.length > 0 && 'Your line here.'.startsWith(mid));
});
