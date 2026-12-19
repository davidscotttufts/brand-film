// The paper-and-pencil scenes (annotated-chart, paper-card) and their shared
// engine: the scene contract and token-only colour on their own (so this file
// does not depend on the rest of the registry), then behaviour: honest bars,
// value labels that print only the data, the annotation's timing, data the
// chart refuses, and text() matching what each card paints.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { checkScene, fixedColours, textOutside, drawParams, drawOnce, scanSource } from './lib/harness.mjs';
import { problems } from '../motion/schema.mjs';
import { TEST_TOKENS } from '../motion/tokens.mjs';
import chart, { chartModel, chartLayout, barGrowth } from '../motion/scenes/dataviz/annotated-chart.mjs';
import paperCard from '../motion/scenes/cards/paper-card.mjs';
import { CLASSIC_PENCIL } from '../motion/scenes/dataviz/engine.mjs';

const src = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const r3 = (v) => Math.round(v * 1000) / 1000;
const SCENES = [[chart, '../motion/scenes/dataviz/annotated-chart.mjs'], [paperCard, '../motion/scenes/cards/paper-card.mjs']];
const withExample = (scene, example) => ({ ...scene, example });
const brand = (scene, params, tokens = TEST_TOKENS[0]) => drawParams(scene, params, tokens);
const tapeAt = (scene, params, phase, size) => drawOnce(scene, { params: brand(scene, params), phase, size }).tape;

const lineParams = { ...chart.example, chart: { ...chart.example.chart, kind: 'line' }, lines: [], highlight: { row: 2, note: 'A line note' } };
const negParams = { ...chart.example, chart: { kind: 'bar', axisMin: -20, axisMax: 30, rows: [{ label: 'A', value: -12 }, { label: 'B', value: 25 }, { label: 'C', value: -3.5 }] }, lines: [], highlight: { row: 0, note: 'Lowest' } };

test('the engine passes the source scan', () => {
  assert.deepEqual(scanSource(src('../motion/scenes/dataviz/engine.mjs')), []);
});

for (const [scene, path] of SCENES) {
  test(`${scene.id}: contract`, () => assert.deepEqual(checkScene(scene, { sourcePath: src(path) }), []));
  test(`${scene.id}: every hue comes from the brand`, () => {
    for (const ground of ['stage', 'card']) assert.deepEqual(fixedColours(scene, { ground }), [], `on the ${ground}`);
  });
  test(`${scene.id}: text stays inside its 16:9 design box`, () => {
    for (const box of [[1280, 720], [720, 405], [960, 540]]) assert.deepEqual(textOutside(scene, box), [], box.join('×'));
  });
  test(`${scene.id}: refuses colour and font params`, () => {
    for (const key of ['ink', 'paper', 'pencil', 'colors', 'fonts'].filter((k) => !(k in scene.params.properties))) assert.ok(problems(scene.params, { ...scene.example, [key]: '#ff0000' }).some((p) => /brand's tokens/.test(p)), key);
  });
}

// ---------- annotated chart ----------

/** The fillRect ops that are bar bodies (matched by their column and width). */
function bars(params, phase) {
  const m = chartModel(brand(chart, params)), L = chartLayout(m), tape = tapeAt(chart, params, phase);
  return m.rows.map((_, i) => tape.filter((op) => op[0] === 'fillRect' && op[1] === r3(L.bx(i)) && op[3] === r3(L.bw)));
}

test('annotated-chart: pencilStyle classic draws the school pencil, and only its colours are fixed', () => {
  const classic = { ...chart.example, pencilStyle: 'classic' };
  assert.deepEqual(checkScene(withExample(chart, classic)), []);
  const allowed = new Set(Object.values(CLASSIC_PENCIL).map((c) => c.toLowerCase()));
  const fixed = fixedColours(withExample(chart, classic), { phases: [0.45, 0.5, 0.55, 0.6] });
  assert.ok(fixed.length > 0, 'the classic pencil shows at these phases');
  assert.deepEqual(fixed.filter((c) => !allowed.has(String(c).toLowerCase())), []);
  // And the brand pencil, at the same phases, has no fixed colour at all.
  assert.deepEqual(fixedColours(chart, { phases: [0.45, 0.5, 0.55, 0.6] }), []);
});

test('annotated-chart: line charts, negative bars and the sequential and mono ramps conform too', () => {
  for (const params of [lineParams, negParams, { ...chart.example, ramp: 'sequential' }, { ...chart.example, ramp: 'mono', camera: false, pencil: false, texture: false }]) {
    assert.deepEqual(checkScene(withExample(chart, params)), [], JSON.stringify(params));
    assert.deepEqual(fixedColours(withExample(chart, params)), []);
  }
});

test('annotated-chart: each bar reaches exactly its data value at phase 1 and never exceeds it', () => {
  for (const params of [chart.example, negParams]) {
    const m = chartModel(brand(chart, params)), L = chartLayout(m);
    const full = m.rows.map((row) => ({ top: r3(Math.min(L.base, L.yOf(row.value))), h: r3(Math.abs(L.yOf(row.value) - L.base)), up: row.value >= 0 }));
    bars(params, 1).forEach((ops, i) => {
      assert.equal(ops.length, 1, `bar ${i} is drawn once at the end`);
      assert.equal(ops[0][2], full[i].top); assert.equal(ops[0][4], full[i].h);
    });
    for (let k = 0; k <= 50; k++) {
      const p = k / 50;
      bars(params, p).forEach((ops, i) => ops.forEach((op) => {
        assert.ok(op[4] <= full[i].h + 1e-9, `bar ${i} is taller than its value at phase ${p}`);
        if (full[i].up) assert.ok(op[2] >= full[i].top - 1e-9 && r3(op[2] + op[4]) === r3(L.base)); else assert.equal(op[2], r3(L.base));
      }));
      m.rows.forEach((_, i) => { const g = barGrowth(m, i, p); assert.ok(g >= 0 && g <= 1); });
    }
  }
});

test('annotated-chart: value labels only ever print the data values', () => {
  const p = brand(chart, chart.example), words = chart.text(p, 0.45).split(' '), values = chart.example.chart.rows.map((r) => String(r.value));
  const ticks = chartModel(p).ticks.map(String);
  // Numbers inside a name the author wrote ("Series 2") are words of that name, not figures.
  const c = chart.example.chart, names = [...(chart.example.lines ?? []).map((l) => l.name), ...c.rows.map((r) => r.label)].flatMap((n) => String(n).split(' '));
  for (const w of words.filter((x) => /^\d/.test(x))) assert.ok(values.includes(w) || ticks.includes(w) || names.includes(w), `unexpected figure ${w}`);
});

test('annotated-chart: the annotation is on screen at the end, and only after the marks', () => {
  const note = chart.example.highlight.note;
  assert.ok(chart.text(brand(chart, chart.example), 1).includes(note));
  assert.ok(!chart.text(brand(chart, chart.example), 0.5).includes(note));
  const written = tapeAt(chart, chart.example, 1).filter((op) => op[0] === 'fillText').map((op) => op[1]).join('');
  assert.ok(written.replace(/\s/g, '').includes(note.replace(/\s/g, '')), 'the note is handwritten on the canvas (it may wrap)');
  assert.ok(chart.text(brand(chart, lineParams), 1).includes('A line note'));
});

test('annotated-chart: accepts a full chart dataset and prints its source and date', () => {
  const params = { chart: { version: 1, kind: 'bar', mode: 'animated', source: 'Source name', date: '2026-01-01', units: 'Units', denominator: '', axisMin: 0, axisMax: 100, rows: [{ label: 'A', value: 40, revealAt: 0 }, { label: 'B', value: 70, revealAt: 1 }] }, highlight: { rowLabel: 'B', note: 'Placeholder' } };
  assert.deepEqual(problems(chart.params, params), []);
  assert.deepEqual(checkScene(withExample(chart, params)), []);
  assert.match(chart.text(brand(chart, params), 1), /Source name · 2026-01-01/);
});

test('annotated-chart: rejects data it could not draw honestly', () => {
  assert.throws(() => chartModel({ chart: { axisMin: 0, axisMax: 10, rows: [{ label: 'A', value: 5 }, { label: 'B', value: 12 }] } }), /within the chosen axis/);
  assert.throws(() => chartModel({ chart: { kind: 'bar', axisMin: 5, axisMax: 10, rows: [{ label: 'A', value: 6 }, { label: 'B', value: 7 }] } }), /include zero/);
  assert.throws(() => chartModel({ chart: { rows: [{ label: 'A', value: 1 }] } }), /2–12 rows/);
  assert.throws(() => chartModel({ ...chart.example, highlight: { rowLabel: 'Z' } }), /not in the data/);
  assert.throws(() => chartModel({ ...chart.example, lines: [{ name: 'x', values: [1, 2] }] }), /one finite value per row/);
});

test('annotated-chart: the two test brands paint different colours', () => {
  const fills = (tokens) => new Set(drawOnce(chart, { params: brand(chart, chart.example, tokens), phase: 1 }).tape.filter((op) => op[0] === '=' && op[1] === 'fillStyle').map((op) => op[2]));
  const [a, b] = TEST_TOKENS.map(fills);
  assert.ok([...a].some((c) => !b.has(c)), 'the brand changes the fills');
});

// ---------- paper card ----------

const COPY = ['kicker', 'headline', 'attribution', 'cta'];
const tokens = (s) => s.split(/\s+/).filter(Boolean).map((x) => x.toLowerCase());
const painted = (params, phase) => tapeAt(paperCard, params, phase).filter((op) => op[0] === 'fillText').map((op) => op[1]);

test('paper-card: variants conform (quote on/off, minimal copy, a long headline)', () => {
  const long = 'A considerably longer headline that has to wrap across several lines of type';
  for (const params of [{ ...paperCard.example, quote: !paperCard.example.quote }, { headline: 'Only a headline' }, { ...paperCard.example, headline: long }, { ...paperCard.example, texture: false }]) {
    assert.deepEqual(checkScene(withExample(paperCard, params)), [], JSON.stringify(params));
    assert.deepEqual(fixedColours(withExample(paperCard, params)), [], JSON.stringify(params));
  }
});

test('paper-card: the final frame shows all copy and text() matches it', () => {
  const p = brand(paperCard, paperCard.example), final = paperCard.text(p, 1), shown = new Set(tokens(painted(paperCard.example, 1).join(' ')));
  for (const key of COPY) for (const word of tokens(paperCard.example[key])) assert.ok(tokens(final).includes(word), `${key}: "${word}" missing from text()`);
  for (const word of tokens(final)) assert.ok(shown.has(word), `text() reports "${word}" but the frame does not paint it`);
  assert.equal(paperCard.text(p, 0), '', 'nothing is on screen at phase 0');
  for (const phase of [0.2, 0.35, 0.5]) {
    const now = new Set(tokens(painted(paperCard.example, phase).join(' ')));
    for (const word of tokens(paperCard.text(p, phase))) assert.ok(now.has(word), `phase ${phase}: "${word}"`);
  }
});

test('paper-card: the schema is strict and bounded', () => {
  assert.equal(paperCard.params.additionalProperties, false);
  assert.deepEqual(paperCard.params.required, ['headline']);
  assert.equal(paperCard.params.properties.headline.maxLength, 90);
  assert.throws(() => paperCard.text(brand(paperCard, { headline: '' }), 1), /headline/);
});
