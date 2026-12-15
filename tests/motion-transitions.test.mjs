// Camera and reveal transitions: the contract for every option, and the
// motion each one promises.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { checkTransition, fixedColours, drawParams, drawOnce } from './lib/harness.mjs';
import camera, { whipPan, pushThrough, portal } from '../motion/transitions/camera-transitions.mjs';
import reveal, { clipWipe, lightSweep, wipeFront, sweepBrightness, WIPE_CURVES } from '../motion/transitions/reveal-transitions.mjs';

const src = (f) => fileURLToPath(new URL(`../motion/transitions/${f}`, import.meta.url));
const withExample = (t, example) => ({ ...t, example });
const overlayOf = (t) => ({ ...t.overlay, style: t.style ?? t.overlay.style ?? (() => ({})), ground: 'stage' });
const fillRects = (t, example, phase) => drawOnce(overlayOf(t), { params: drawParams({ ...overlayOf(t), example }), phase }).tape.filter((op) => op[0] === 'fillRect');

for (const [list, file] of [[camera, 'camera-transitions.mjs'], [reveal, 'reveal-transitions.mjs']]) {
  for (const t of list) {
    test(`${t.id}: conforms, and its overlay paints only brand colours or light`, () => {
      assert.deepEqual(checkTransition(t, { sourcePath: src(file) }), []);
      if (t.overlay) assert.deepEqual(fixedColours({ ...overlayOf(t), example: t.example }, { phases: [0.2, 0.4, 0.5, 0.6, 0.8] }), []);
    });
  }
}

test('whip-pan: every direction conforms; motion is fastest mid-pan', () => {
  for (const direction of ['left', 'right', 'up', 'down']) assert.deepEqual(checkTransition(withExample(whipPan, { ...whipPan.example, direction })), [], direction);
  const x = (p) => whipPan.composite(p, whipPan.example).outgoing.x;
  assert.ok(Math.abs(x(0.55) - x(0.45)) > 10 * Math.abs(x(0.1) - x(0)), 'speed-scaled');
  const mid = whipPan.composite(0.5, whipPan.example);
  assert.ok(Math.abs(Math.abs(mid.outgoing.x - mid.incoming.x) - 1) < 1e-9, 'the scenes stay edge to edge');
});

test('whip-pan streaks: drawn only while moving, under 30 ms a frame', (tc) => {
  let worst = 0, mid = 0;
  for (let i = 0; i <= 60; i++) {
    const s = process.hrtime.bigint(), n = fillRects(whipPan, whipPan.example, i / 60).length;
    worst = Math.max(worst, Number(process.hrtime.bigint() - s) / 1e6);
    if (i === 30) mid = n;
    if (i === 0 || i === 60) assert.equal(n, 0);
  }
  tc.diagnostic(`whip-pan streaks worst frame ${worst.toFixed(2)} ms`);
  assert.equal(mid, 18); assert.ok(worst < 30);
});

test('push-through scales through the outgoing scene; portal opens a circle from its focus', () => {
  const a = pushThrough.composite(0.5, pushThrough.example);
  assert.ok(a.outgoing.scale > 1.5 && a.order === 'outgoing-over');
  const p = portal.composite(0.5, portal.example);
  assert.equal(p.incoming.clip.kind, 'circle'); assert.equal(p.incoming.clip.cx, 0.62);
  const r = (q) => portal.composite(q, portal.example).incoming.clip.r;
  for (let i = 1; i < 40; i++) assert.ok(r(i / 40) >= r((i - 1) / 40), 'the portal only grows');
  assert.equal(r(0), 0);
  const end = portal.composite(1, portal.example);
  assert.deepEqual(end.incoming, { opacity: 1, x: 0, y: 0, scale: 1, rotate: 0 }); assert.equal(end.outgoing.opacity, 0);
});

test('clip-wipe: every direction and curve conforms; the front only advances', () => {
  for (const direction of ['left', 'right', 'up', 'down']) for (const curve of WIPE_CURVES) {
    assert.deepEqual(checkTransition(withExample(clipWipe, { ...clipWipe.example, direction, curve })), [], `${direction} ${curve}`);
  }
  for (let i = 1; i <= 40; i++) assert.ok(wipeFront(i / 40, clipWipe.example) >= wipeFront((i - 1) / 40, clipWipe.example));
  const mid = clipWipe.composite(0.5, { direction: 'left' });
  assert.equal(mid.incoming.opacity, 1); assert.equal(mid.outgoing.opacity, 1, 'nothing fades');
  assert.ok(Math.abs(mid.incoming.clip.left - 0.5) < 1e-9 && mid.incoming.clip.right === 0, 'revealed from the right, front moving left');
  assert.ok(clipWipe.composite(0.5, { direction: 'down' }).incoming.clip.bottom > 0);
  assert.equal(clipWipe.composite(1, clipWipe.example).incoming.clip, undefined, 'the last frame is the plain incoming scene');
});

test('clip-wipe edge: one line on the front, none when edgeWidth is 0', () => {
  const [rect] = fillRects(clipWipe, clipWipe.example, 0.5);
  assert.ok(Math.abs(rect[1] + rect[3] / 2 - 640) < 1e-6, 'centred on the front');
  assert.equal(fillRects(clipWipe, { ...clipWipe.example, edgeWidth: 0 }, 0.5).length, 0);
});

test('light-sweep: the swap lands under the brightest moment, or cross-fades under it', () => {
  const k = (p, params = lightSweep.example) => lightSweep.composite(p, params).incoming.opacity;
  assert.equal(k(0.49), 0); assert.equal(k(0.5), 1);
  assert.equal(sweepBrightness(0.5), 1); assert.equal(sweepBrightness(0), 0);
  const fade = { ...lightSweep.example, swap: 'fade', fade: 0.1 };
  assert.deepEqual(checkTransition(withExample(lightSweep, fade)), []);
  assert.equal(k(0.44, fade), 0); assert.equal(k(0.56, fade), 1); assert.ok(k(0.5, fade) > 0.4 && k(0.5, fade) < 0.6);
  for (let i = 1; i <= 40; i++) assert.ok(k(i / 40, fade) >= k((i - 1) / 40, fade));
  for (const direction of ['left', 'right']) assert.deepEqual(checkTransition(withExample(lightSweep, { ...lightSweep.example, direction })), [], direction);
  assert.equal(fillRects(lightSweep, lightSweep.example, 0.5).length, 2, 'band and bloom at the peak');
  assert.equal(fillRects(lightSweep, lightSweep.example, 0.2).length, 1, 'band only away from the peak');
  const ink = { ...lightSweep.example, light: 'ink' };
  assert.deepEqual(fixedColours({ ...overlayOf(lightSweep), example: ink }, { phases: [0.3, 0.5] }), [], 'ink light is the brand\'s ink');
});
