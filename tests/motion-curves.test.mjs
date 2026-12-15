// Motion curves, counters and reading time (motion/core): every curve starts at 0 and
// lands exactly on 1, counters never show a figure outside their range, and text must
// stay up long enough to read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../motion/core/easing.mjs';
import { checkedCounter, counterText, counterValue, formatNumber } from '../motion/core/counter.mjs';
import { readingReport, readingIssues, readingSeconds } from '../motion/core/readability.mjs';

test('every catalog easing starts at 0 and ends exactly at 1, and is pure', () => {
  for (const name of E.easingNames) {
    assert.equal(E.ease(name, 0), 0, name); assert.equal(E.ease(name, 1), 1, name);
    assert.equal(E.ease(name, -3), 0, name); assert.equal(E.ease(name, 9), 1, name); assert.equal(E.ease(name, NaN), 0, name);
    for (let i = 1; i < 20; i++) { const t = i / 20; assert.equal(E.ease(name, t), E.ease(name, t), name); assert.ok(Number.isFinite(E.ease(name, t)), name); }
  }
  assert.throws(() => E.ease('wobble', 0.5), /Unknown easing/);
});

test('ported Manim curves match reference values', () => {
  assert.ok(Math.abs(E.smooth(0.5) - 0.5) < 1e-12);
  assert.ok(Math.abs(E.smoothstep(0.25) - 0.15625) < 1e-12);
  assert.ok(E.runningStart(0.2) < 0, 'running start pulls back first');
  assert.ok(E.easeOutBack(0.6) > 1, 'overshoot passes the target');
  assert.equal(E.thereAndBack(0.5), 1); assert.equal(E.thereAndBack(1), 0);
  assert.equal(E.thereAndBackWithPause(0.5), 1);
  assert.equal(E.squish(E.linear, 0.25, 0.75)(0.5), 0.5);
  assert.ok(Math.abs(E.easeOutBounce(0.5) - 0.765625) < 1e-12);
});

test('spring rebounds but lands exactly on its mark', () => {
  const values = Array.from({ length: 101 }, (_, i) => E.spring(i / 100));
  assert.ok(Math.max(...values) > 1, 'it overshoots');
  assert.equal(values[100], 1);
  assert.ok(Math.abs(values[99] - 1) < 0.02);
});

test('lagged items start in order and all finish together at t = 1', () => {
  const at = t => [0, 1, 2, 3].map(i => E.lagged(t, i, 4, 0.3, 'linear'));
  assert.deepEqual(at(0), [0, 0, 0, 0]);
  assert.deepEqual(at(1), [1, 1, 1, 1]);
  const mid = at(0.4); assert.ok(mid[0] > mid[1] && mid[1] > mid[2] && mid[2] >= mid[3]);
  assert.deepEqual(E.sequenceTimings([1, 2, 1], 0.5), [{ start: 0, end: 1 }, { start: 0.5, end: 2.5 }, { start: 1.5, end: 2.5 }]);
  assert.equal(E.writeLagRatio(40), 0.1); assert.equal(E.writeLagRatio(3), 0.2);
});

test('monotone keyframes never overshoot between keys', () => {
  const f = E.monotone([[0, 0], [1, 10], [2, 10], [3, 0]]);
  for (let t = 0; t <= 3; t += 0.01) { const v = f(t); assert.ok(v >= -1e-9 && v <= 10 + 1e-9, `t=${t} v=${v}`); }
  assert.equal(f(1), 10); assert.throws(() => E.monotone([[1, 0], [1, 1]]), /increase/);
  assert.deepEqual(E.track([[0, [0, 0]], [1, [2, 4]]])(1), [2, 4]);
});

test('mulberry32 is seeded and repeatable', () => {
  const a = E.mulberry32(42), b = E.mulberry32(42);
  for (let i = 0; i < 5; i++) assert.equal(a(), b());
});

test('counters format identically everywhere and never show an unapproved figure', () => {
  assert.equal(formatNumber(4200000), '4,200,000');
  assert.equal(formatNumber(-0.0001, { decimals: 2 }), '0.00');
  assert.equal(formatNumber(1234.5, { decimals: 1, groupSeparator: '.', decimalSeparator: ',', suffix: ' €' }), '1.234,5 €');
  assert.equal(formatNumber(12, { sign: true, suffix: '%' }), '+12%');
  assert.equal(formatNumber(-12, { prefix: '$' }), '−$12');
  const spec = checkedCounter({ to: 4.2, decimals: 1, prefix: '$', suffix: 'M', easing: 'spring' });
  for (let i = 0; i <= 100; i++) { const v = counterValue(spec, i / 100); assert.ok(v >= 0 && v <= 4.2, `t=${i / 100} v=${v}`); }
  assert.equal(counterText(spec, 1).text, '$4.2M'); assert.equal(counterText(spec, 0).text, '$0.0M');
  assert.throws(() => checkedCounter({ to: 1, easing: 'nope' }), /Unknown easing/);
  assert.throws(() => checkedCounter({ to: Infinity }), /finite/);
  assert.throws(() => checkedCounter({ to: 1, groupSeparator: '.', decimalSeparator: '.' }), /differ/);
});

test('reading check flags text that leaves too soon or never fits', () => {
  assert.equal(readingSeconds('a'), 1.5 + 1 / 15);
  const box = { x0: 100, y0: 100, x1: 900, y1: 200 };
  const textsAt = t => [
    ...(t < 1.2 ? [{ id: 'quick', text: 'Revenue grew forty percent this year', ...box }] : []),
    { id: 'title', text: 'Q4', ...box },
    ...(t > 0.5 ? [{ id: 'edge', text: 'cut off', x0: 1800, y0: 0, x1: 2100, y1: 50 }] : []),
    { id: 'legal', text: 'Fine print', pass: true, ...box },
  ];
  const r = readingReport(textsAt, 4);
  assert.equal(r.ok, false);
  const quick = r.blocks.find(b => b.id === 'quick'), title = r.blocks.find(b => b.id === 'title');
  assert.equal(quick.ok, false); assert.equal(title.ok, true);
  assert.equal(r.partial.length, 1); assert.equal(r.passing.length, 1);
  const issues = readingIssues(r);
  assert.equal(issues.length, 2); assert.match(issues[0], /needs \d+\.\d s to read/);
  assert.equal(readingReport(() => [], 2).checked, false);
  assert.match(readingIssues(readingReport(() => [], 2))[0], /not a pass/);
});
