/**
 * Behaviour tests for the shape scenes (swiss-grid, shape-morph, draw-on,
 * hero-object, physics-bars, logo-tiles, confetti) and the geometry and
 * physics cores they stand on (core/svgpath, core/bezier, core/physics).
 * The scene contract itself (purity, seek equality, brand colours, text in
 * frame) is checked for every registered scene by motion-scenes.test.mjs;
 * here are the things only these scenes promise.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { checkScene, drawParams, drawOnce } from './lib/harness.mjs';
import { createTapeContext } from './lib/tape.mjs';
import { TEST_TOKENS, palette } from '../motion/tokens.mjs';
import swiss, { E } from '../motion/scenes/swiss/swiss-grid.mjs';
import shapeMorph from '../motion/scenes/morph/shape-morph.mjs';
import drawOn from '../motion/scenes/morph/draw-on.mjs';
import hero, { settings, timing } from '../motion/scenes/hero/hero-object.mjs';
import { buildMesh, camera, visibleSides, visibleCap, flattenShape, MAX_QUADS } from '../motion/scenes/hero/mesh.mjs';
import physicsBars, { barLayout } from '../motion/scenes/physics/physics-bars.mjs';
import logoTiles, { tilePoses } from '../motion/scenes/physics/logo-tiles.mjs';
import confettiScene from '../motion/scenes/physics/confetti.mjs';
import { parsePath, parseViewBox, arcToCubics, MAX_PATH_CHARS, MAX_SEGMENTS } from '../motion/core/svgpath.mjs';
import {
  bezier, partialBezierPoints, splitBezier, subdivideBezier, bezierRemap, interpolate, integerInterpolate,
  smoothCubicHandles, smoothSubpath, straightPath, pathAlongArc, clockwisePath, counterclockwisePath, spiralPath,
  alignShapes, morphShape, partialShape, insertNCurves, countCurves,
} from '../motion/core/bezier.mjs';
import { dropSettle, tumbleToTarget, confetti, criticalSpring, pinToRest } from '../motion/core/physics.mjs';

const src = (rel) => fileURLToPath(new URL(`../motion/scenes/${rel}`, import.meta.url));
const T0 = palette(TEST_TOKENS[0], 'stage');
/** The scene with a different example, so checkScene runs the whole contract on a variant. */
const variant = (scene, params) => ({ ...scene, example: params });
/** Tape of one draw at 1280×720 with the scene's brand style under `params`. */
const tapeOf = (scene, params, phase) => drawOnce(scene, { params: drawParams(scene, params), phase }).tape;
const fillTexts = (tape) => tape.filter((op) => op[0] === 'fillText');
const sets = (tape, prop, value) => tape.some((op) => op[0] === '=' && op[1] === prop && op[2] === value);
const curves = (tape) => tape.filter((op) => op[0] === 'bezierCurveTo').length;
const lastPoint = (tape) => tape.filter((op) => op[0] === 'bezierCurveTo').at(-1).slice(5);

// ── swiss-grid ──

test('swiss-grid passes the contract from source, and lean or long copy also conforms', () => {
  assert.deepEqual(checkScene(swiss, { sourcePath: src('swiss/swiss-grid.mjs') }), []);
  const lean = { headline: 'A longer headline that has to wrap across two grid lines', lines: ['One supporting line'], columns: false };
  assert.deepEqual(checkScene(variant(swiss, lean)), []);
});

test('the Swiss ease is the precise cubic-bezier(.7, 0, .2, 1)', () => {
  assert.equal(E(0), 0); assert.equal(E(1), 1);
  assert.ok(E(0.25) < 0.1 && E(0.75) > 0.9, 'slow start, fast middle, long settle');
});

test('swiss-grid: no copy at phase 0; at phase 1 every word sits on its baseline', () => {
  assert.equal(fillTexts(tapeOf(swiss, swiss.example, 0)).length, 0);
  assert.equal(swiss.text(swiss.example, 0), '');
  const head = fillTexts(tapeOf(swiss, swiss.example, 1)).filter((op) => ['Your', 'headline', 'here'].includes(op[1]));
  assert.equal(head.length, 3);
  assert.ok(head.every((op) => op[3] === 168), 'headline words have fully risen to the first grid line');
  assert.equal(swiss.text(swiss.example, 1), 'Your caption · Section 01 · Topic\n1\nYour headline here\nFirst supporting line\nSecond supporting line\nThird supporting line');
});

test('swiss-grid entrances are staggered: mid-scene the first headline word is in before the last', () => {
  const tl = [0.3, 0.35, 0.4, 0.45].map((p) => swiss.text(swiss.example, p));
  assert.ok(tl.some((s) => /\bYour\b/.test(s) && !/\bYour headline here\b/.test(s)));
});

test('swiss-grid: the rule is the brand accent, the page the brand ground', () => {
  const card = palette(TEST_TOKENS[0], 'card'), tape = tapeOf(swiss, swiss.example, 1);
  assert.ok(sets(tape, 'fillStyle', card.fill), 'accent rule');
  assert.ok(sets(tape, 'fillStyle', card.ground), 'page');
});

// ── shape-morph and draw-on ──

test('shape-morph and draw-on pass the contract, across path kinds and fills', () => {
  assert.deepEqual(checkScene(shapeMorph, { sourcePath: src('morph/shape-morph.mjs') }), []);
  for (const path of ['straight', 'clockwise', 'counterclockwise']) assert.deepEqual(checkScene(variant(shapeMorph, { ...shapeMorph.example, path, stroke: 'accent', strokeWidth: 1 })), [], path);
  assert.deepEqual(checkScene(drawOn, { sourcePath: src('morph/draw-on.mjs') }), []);
  assert.deepEqual(checkScene(variant(drawOn, { ...drawOn.example, fill: 'none', easing: 'smooth' })), []);
});

test('shape-morph holds the exact source before and the exact target after the morph', () => {
  const p = shapeMorph.example;
  const start = tapeOf(shapeMorph, p, 0), held = tapeOf(shapeMorph, p, 0.05), end = tapeOf(shapeMorph, p, 1);
  assert.deepEqual(start, held);
  assert.equal(curves(start), curves(end));  // aligned: same curve count throughout
  assert.equal(start.find((op) => op[0] === '=' && op[1] === 'fillStyle')[2], T0.fill.toLowerCase(), 'starts in the accent fill role');
  assert.equal(end.find((op) => op[0] === '=' && op[1] === 'fillStyle')[2], T0.ink.toLowerCase(), 'ends in the ink role');
  // The square 3..21 in a 24-unit viewBox fitted to 70% of 720 px: scale 21, corner (3,3) → (451, 171).
  assert.deepEqual(end.filter((op) => op[0] === 'moveTo')[0].slice(1), [451, 171]);
  assert.notDeepEqual(tapeOf(shapeMorph, p, 0.5), end);
});

test('draw-on traces the outline first, then fills', () => {
  const p = { ...drawOn.example, paths: [drawOn.example.paths[0]] };
  const early = tapeOf(drawOn, p, 0.2), mid = tapeOf(drawOn, p, 0.45), late = tapeOf(drawOn, p, 1);
  assert.ok(!early.some((op) => op[0] === 'fill') && early.some((op) => op[0] === 'stroke'));
  assert.ok(curves(early) < curves(late));
  assert.ok(mid.some((op) => op[0] === 'stroke'));
  assert.ok(late.some((op) => op[0] === 'fill') && !late.some((op) => op[0] === 'stroke'), 'filled, outline thinned to 0');
  assert.equal(tapeOf(drawOn, p, 0).filter((op) => op[0] === 'stroke' || op[0] === 'fill').length, 0);
  assert.deepEqual(lastPoint(late), lastPoint(tapeOf(drawOn, p, 0.95)));
  assert.ok(sets(late, 'fillStyle', T0.ink), 'the fill role resolves to the brand ink');
});

test('draw-on lags its paths like Manim Write', () => {
  assert.equal(tapeOf(drawOn, drawOn.example, 0.05).filter((op) => op[0] === 'beginPath').length, 1, 'only the first path has started');
  assert.equal(tapeOf(drawOn, drawOn.example, 0.6).filter((op) => op[0] === 'beginPath').length, 2);
});

test('morph scenes refuse bad input with a clear error', () => {
  assert.throws(() => tapeOf(shapeMorph, { ...shapeMorph.example, from: 'M0 0 Q' }), /SVG path data refused/);
  assert.throws(() => tapeOf(shapeMorph, { ...shapeMorph.example, path: 'zigzag' }), /path refused/);
  assert.throws(() => tapeOf(drawOn, { ...drawOn.example, viewBox: '0 0 0 0' }), /viewBox refused/);
  assert.throws(() => tapeOf(drawOn, { ...drawOn.example, paths: Array(65).fill('M0 0 L1 1') }), /paths refused/);
  assert.throws(() => tapeOf(drawOn, { ...drawOn.example, paths: Array(2).fill('M0 0' + ' l1 0'.repeat(1500)) }), /2000 segments/);
  assert.equal(shapeMorph.text(shapeMorph.example, 0.5), 'A circle becomes a square');
});

// ── hero-object ──

const CUBE = ['M0 0H1V1H0Z', '0 0 1 1', 1];
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} vs ${b}`);

test('hero-object passes the contract for every material, a full turn and no headline', () => {
  assert.deepEqual(checkScene(hero, { sourcePath: src('hero/hero-object.mjs') }), []);
  for (const material of ['matte', 'gloss', 'metal']) assert.deepEqual(checkScene(variant(hero, { ...hero.example, material })), [], material);
  const { headline, ...rest } = hero.example;
  assert.deepEqual(checkScene(variant(hero, { ...rest, turn: 360, tilt: -10, strips: false })), []);
});

test('a cube projects its corners where perspective says', () => {
  const mesh = buildMesh(...CUBE), cam = camera({ yaw: 0, pitch: 0, distance: 4, focal: 100, cx: 640, cy: 360 });
  assert.equal(mesh.quads, 4); assert.equal(mesh.half, 0.5); close(mesh.minY, -0.5, 'minY'); close(mesh.maxY, 0.5, 'maxY');
  const kf = 100 / 3.5, kb = 100 / 4.5;
  const [fx, fy, fz] = cam.point(0.5, 0.5, 0.5), [bx, by, bz] = cam.point(-0.5, -0.5, -0.5);
  close(fx, 640 + 0.5 * kf, 'front x'); close(fy, 360 - 0.5 * kf, 'front y'); close(fz, 0.5, 'front z');
  close(bx, 640 - 0.5 * kb, 'back x'); close(by, 360 + 0.5 * kb, 'back y'); close(bz, -0.5, 'back z');
  // Yaw 90° turns the +x face toward the camera: model (0.5, 0, 0) lands at view z = 0.5.
  close(camera({ yaw: -Math.PI / 2, distance: 4, focal: 100 }).point(0.5, 0, 0)[2], 0.5, 'yaw');
  // Pitch tips the top toward a camera above: the top-front edge drops on screen and comes nearer.
  const p = camera({ pitch: Math.PI / 6, distance: 4, focal: 100 }).point(0, 0.5, 0.5);
  close(p[2], 0.5 * Math.sin(Math.PI / 6) + 0.5 * Math.cos(Math.PI / 6), 'pitch z');
  close(p[1], -(0.5 * Math.cos(Math.PI / 6) - 0.5 * Math.sin(Math.PI / 6)) * (100 / (4 - p[2])), 'pitch y');
  // A floor reflection mirrors y about the floor plane.
  close(cam.point(0.5, 0.5, 0.5, -1)[1], 360 - (2 * -1 - 0.5) * kf, 'mirror');
});

test('back-face culling: head-on only the front cap shows; turned, one side; from behind, the back cap', () => {
  const mesh = buildMesh(...CUBE), head = camera({ distance: 4, focal: 100 });
  assert.equal(visibleSides(mesh, head).length, 0);
  assert.equal(visibleCap(mesh, head).side, 'front');
  const sides = visibleSides(mesh, camera({ yaw: Math.PI / 6, distance: 4, focal: 100 })), r = mesh.rings[0];
  assert.equal(sides.length, 1);
  assert.equal(r.nx[sides[0].i], -1, 'the -x face turns toward the camera under positive yaw');
  const above = camera({ yaw: Math.PI / 6, pitch: Math.PI / 8, distance: 4, focal: 100 });
  assert.deepEqual(visibleSides(mesh, above).map((q) => [Math.round(r.nx[q.i]) + 0, Math.round(r.ny[q.i]) + 0]).sort(), [[-1, 0], [0, 1]], 'from above the top face shows too');
  assert.equal(visibleCap(mesh, camera({ yaw: Math.PI, distance: 4, focal: 100 })).side, 'back');
});

test('depth order: visible sides come far to near, and every face of a ring with a hole points out of the material', () => {
  const mesh = buildMesh('M0 0H10V10H0Z M3 3V7H7V3Z', '0 0 10 10', 0.4);
  assert.equal(mesh.rings.length, 2);
  for (const [k, sign] of [[0, 1], [1, -1]]) {
    const r = mesh.rings[k];
    for (let i = 0; i < r.x.length; i++) {
      const j = (i + 1) % r.x.length, mx = (r.x[i] + r.x[j]) / 2, my = (r.y[i] + r.y[j]) / 2;
      assert.ok(sign * (mx * r.nx[i] + my * r.ny[i]) > 0, `ring ${k} edge ${i}`);
    }
  }
  const list = visibleSides(mesh, camera({ yaw: 0.5, pitch: 0.3, distance: 3.4, focal: 500 }));
  assert.ok(list.length >= 3);
  for (let i = 1; i < list.length; i++) assert.ok(list[i - 1].z <= list[i].z, 'sorted far to near');
  assert.ok(list.some((q) => q.ring === 1), 'an inner wall of the hole is visible at an angle');
});

test('flattening is bounded: a path of many arcs stays within the quad budget', () => {
  const many = Array.from({ length: 400 }, (_, i) => `M${(i % 20) * 12} ${Math.floor(i / 20) * 12}a5 5 0 1 0 10 0a5 5 0 1 0 -10 0Z`).join('');
  assert.ok(flattenShape(parsePath(many)).reduce((n, r) => n + r.length, 0) <= MAX_QUADS);
  assert.ok(buildMesh(many, '0 0 240 240', 0.1).quads <= MAX_QUADS);
  assert.equal(flattenShape(parsePath('M0 0H4V4H0Z'))[0].length, 4, 'straight edges cost one point each');
});

test('hero-object: the final frame shows the headline, the opening frame does not; colours come from the brand', () => {
  const ends = tapeOf(hero, hero.example, 1), starts = tapeOf(hero, hero.example, 0);
  assert.ok(fillTexts(ends).some((op) => op[1] === 'Made to be held.'));
  assert.equal(fillTexts(starts).length, 0);
  assert.ok(ends.filter((op) => op[0] === 'fill').length > 20, 'the solid is drawn from many faces');
  assert.ok(sets(ends, 'fillStyle', `rgb(${[1, 3, 5].map((i) => parseInt(T0.ground.slice(i, i + 2), 16)).join(',')})`), 'the studio is the brand ground');
});

test('hero-object text() is the headline once faded in; settings refuse bad params', () => {
  assert.equal(hero.text(hero.example, 0), '');
  assert.equal(hero.text(hero.example, 0.5), '');
  assert.equal(hero.text(hero.example, 1), 'Made to be held.');
  assert.equal(hero.text({ ...hero.example, headline: undefined }, 1), '');
  const t = timing(hero.example);
  assert.ok(t.headlineAt + t.fade < 1 - 0.8 / 5 + 1e-9, 'the headline holds at least 0.8 s');
  const styled = drawParams(hero);
  assert.throws(() => settings({ ...styled, material: 'chrome' }), /material/);
  assert.throws(() => settings({ ...styled, colour: 'red' }), /colour/);
  assert.throws(() => settings(hero.example), /brand palette/, 'colours must come from style()');
  assert.throws(() => settings({ ...styled, headline: 'x'.repeat(61) }), /60/);
  assert.deepEqual(hero.events(hero.example).map((e) => e.name), ['settle', 'headline']);
});

// ── physics scenes ──

/** Worst wall time of one draw at 1280×720 over a sweep of frames (tape context, Node). */
function worstFrameMs(scene, frames = 60) {
  const t = createTapeContext(1280, 720), inst = scene.init(t.ctx, { pixelRatio: 1 }), params = drawParams(scene);
  let worst = 0;
  for (let i = 0; i <= frames; i++) {
    t.begin(); const start = process.hrtime.bigint();
    inst.draw({ phase: i / frames, params, width: 1280, height: 720 });
    worst = Math.max(worst, Number(process.hrtime.bigint() - start) / 1e6);
  }
  inst.dispose();
  return worst;
}

for (const [scene, path] of [[physicsBars, 'physics/physics-bars.mjs'], [logoTiles, 'physics/logo-tiles.mjs'], [confettiScene, 'physics/confetti.mjs']]) {
  test(`${scene.id} passes the contract from source and draws a 1280×720 frame in under 30 ms`, (t) => {
    assert.deepEqual(checkScene(scene, { sourcePath: src(path) }), []);
    const ms = worstFrameMs(scene);
    t.diagnostic(`${scene.id} worst frame ${ms.toFixed(2)} ms`);
    assert.ok(ms < 30, `${ms} ms`);
  });
}

test('physics bars: twelve bars conform; values show only at rest', () => {
  const params = { ...physicsBars.example, bars: Array.from({ length: 12 }, (_, i) => ({ label: `M${i + 1}`, value: 10 + i * 3 })) };
  assert.deepEqual(checkScene(variant(physicsBars, params)), []);
  assert.equal(physicsBars.text(physicsBars.example, 0), 'Pipeline by quarter: Q1, Q2, Q3, Q4');
  assert.equal(physicsBars.text(physicsBars.example, 1), 'Pipeline by quarter: Q1 $1.8M, Q2 $2.6M, Q3 $3.1M, Q4 $4.2M');
  const events = physicsBars.events(physicsBars.example);
  assert.equal(events.length, 4);
  assert.ok(events.every((e, i) => e.phase > 0 && e.phase <= 0.75 + 1e-9 && (i === 0 || e.phase > events[i - 1].phase)), 'bars land in order by 75 %');
});

test('logo tiles land exactly on the block mark, for every pattern and for a shaped mark', () => {
  for (const kind of ['solid', 'gradient', 'checker', 'stripes']) assert.deepEqual(checkScene(variant(logoTiles, { ...logoTiles.example, pattern: { kind } })), [], kind);
  const { layout, poses } = tilePoses(logoTiles.example, 1, 1280, 720);
  assert.equal(poses.length, 16);
  poses.forEach((p, i) => { const to = layout.tiles[i].to; assert.equal(p.x, to.x); assert.equal(p.y, to.y); assert.equal(p.angle, 0); });
  assert.ok(layout.nameAt < 4 * 0.75, 'the name has time to read');
  assert.equal(logoTiles.text(logoTiles.example, 0.1), '');
  assert.equal(logoTiles.text(logoTiles.example, 1), 'Your brand');
  const mid = tilePoses(logoTiles.example, 0.15, 1280, 720);
  assert.ok(mid.poses.some((p, i) => Math.hypot(p.x - mid.layout.tiles[i].to.x, p.y - mid.layout.tiles[i].to.y) > 50), 'mid-flight the tiles are scattered');
  const shaped = { ...logoTiles.example, cells: ['111', '101', '111'] };
  assert.deepEqual(checkScene(variant(logoTiles, shaped)), []);
  const s = tilePoses(shaped, 1, 1280, 720);
  assert.equal(s.poses.length, 8, 'the gap in the middle has no tile');
  assert.ok(!s.layout.tiles.some((t) => t.row === 1 && t.col === 1));
});

test('confetti: flakes in the brand palette, nothing before the burst or after the effect ends', () => {
  const { label, ...params } = confettiScene.example;
  const styled = drawParams(confettiScene, params), mid = tapeOf(confettiScene, params, 0.4);
  assert.ok(styled.palette.includes(T0.fill) && styled.palette.every((c) => /^#[0-9a-f]{6}$/i.test(c)));
  assert.ok(sets(mid, 'fillStyle', styled.palette[0]));
  assert.equal(tapeOf(confettiScene, params, 1).filter((op) => op[0] === 'fillRect').length, 0, 'culled after life');
  assert.equal(tapeOf(confettiScene, params, 0).filter((op) => op[0] === 'fillRect').length, 0, 'nothing before the burst');
});

// ── core/svgpath.mjs ──
{

const near = (a, b, eps = 1e-9) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < eps, `${a} ≉ ${b}`);
const ends = shape => shape.map(sp => sp.map(seg => seg[3]));

test('absolute lines, H, V and Z close the subpath', () => {
  const s = parsePath('M0 0 L10 0 H10 V10 H0 Z');
  assert.equal(s.length, 1);
  assert.deepEqual(ends(s)[0], [[10, 0], [10, 0], [10, 10], [0, 10], [0, 0]]);
  near(s[0][0][1], [10 / 3, 0]); near(s[0][0][2], [20 / 3, 0]);
});

test('relative commands, implicit linetos and compact numbers', () => {
  const s = parsePath('m1,1 2,0 0,2l-2-2.5.5-.5e1h3v-1z');
  assert.deepEqual(ends(s)[0].slice(0, 2), [[3, 1], [3, 3]]);
  near(ends(s)[0][2], [1, 0.5]); near(ends(s)[0][3], [1.5, -4.5]);
  near(ends(s)[0][4], [4.5, -4.5]); near(ends(s)[0][5], [4.5, -5.5]); near(ends(s)[0][6], [1, 1]);
  assert.deepEqual(parsePath('M0 0 1e1 0')[0][0][3], [10, 0]);
});

test('cubic, smooth cubic, quadratic and smooth quadratic', () => {
  const c = parsePath('M0 0 C1 2 3 2 4 0 S7 -2 8 0')[0];
  assert.deepEqual(c[0], [[0, 0], [1, 2], [3, 2], [4, 0]]);
  assert.deepEqual(c[1], [[4, 0], [5, -2], [7, -2], [8, 0]]);
  const rel = parsePath('M0 0 c1 2 3 2 4 0 s3 -2 4 0')[0];
  assert.deepEqual(rel, c);
  const q = parsePath('M0 0 Q2 4 4 0 T8 0')[0];
  near(bezier(q[0])(0.5), [2, 2]);  // the quadratic's midpoint (0.25·0 + 0.5·4 + 0.25·0)
  near(q[1][1], [4 + (2 / 3) * 2, -(2 / 3) * 4]);  // T reflects the control point to (6, -4)
  assert.deepEqual(parsePath('M0 0 S2 2 4 0')[0][0][1], [0, 0]);  // S without a previous C: first handle on the pen
});

test('arcs become cubics on the ellipse', () => {
  const s = parsePath('M10 0 A10 10 0 0 1 -10 0')[0];
  assert.equal(s.length, 2);
  for (const seg of s) for (const t of [0, 0.3, 0.5, 0.8, 1]) assert.ok(Math.abs(Math.hypot(...bezier(seg)(t)) - 10) < 0.03);
  assert.ok(bezier(s[0])(1)[1] > 9.99, 'sweep 1 goes through +y (clockwise on screen)');
  const other = parsePath('M10 0 A10 10 0 0 0 -10 0')[0];
  assert.ok(bezier(other[0])(1)[1] < -9.99);
  const rel = parsePath('M10 0 a10 10 0 0 1 -20 0')[0]; assert.deepEqual(rel, s);
  const full = parsePath('M0 0 a5 5 0 1 0 10 0 a5 5 0 1 0 -10 0')[0];
  assert.equal(full.length, 4); assert.deepEqual(full.at(-1)[3], [0, 0]);
  const flags = parsePath('M0 0a5 5 0 1010 0')[0]; assert.deepEqual(flags, parsePath('M0 0 a5 5 0 1 0 10 0')[0]);
  const tooSmall = arcToCubics([0, 0], 1, 1, 0, 0, 1, [10, 0]);  // radii scale up to fit
  near(tooSmall.at(-1)[3], [10, 0]); near(bezier(tooSmall[0])(1), [5, -5], 1e-6);
  assert.equal(parsePath('M0 0 A0 5 0 0 1 4 0')[0].length, 1);  // zero radius: a straight line
  const rotated = parsePath('M0 0 A20 10 45 0 1 10 10')[0]; near(rotated.at(-1)[3], [10, 10]);
});

test('several subpaths, and drawing after Z restarts at the subpath start', () => {
  const s = parsePath('M0 0 h4 v4 z M10 10 h1 z l2 0');
  assert.equal(s.length, 3);
  assert.deepEqual(s[2][0][0], [10, 10]); assert.deepEqual(s[2][0][3], [12, 10]);
  assert.equal(parsePath('M0 0 L5 5 M9 9 M1 1 L2 2').length, 2);  // a lone moveto draws nothing
});

test('refusals name the problem', () => {
  const bad = {
    '': /empty/, '   ': /empty/, 'L1 1': /start with M/, 'M0 0 L1': /groups of 2/, 'M0 0 X1 1': /unexpected "X"/,
    'M0,,1 2': /two commas/, 'M0 0,L1 1': /comma before/, 'M,0 0': /comma after/, 'M0 0 L1 1,': /end with a comma/,
    'M0 0 A1 1 0 2 1 1 1': /arc flags/, 'M0 0 Z1': /no numbers/, 'M0 0 L': /no numbers/, 'M 1e999 0 L1 1': /out of range/,
    'M0 0': /draws nothing/, 'M0 0 L1 1 #': /unexpected "#"/, '1 2': /start with a command/,
  };
  for (const [d, re] of Object.entries(bad)) assert.throws(() => parsePath(d), re, JSON.stringify(d));
  assert.throws(() => parsePath(42), /must be a string/);
  assert.throws(() => parsePath('M0 0' + ' '.repeat(MAX_PATH_CHARS)), /20000/);
  assert.throws(() => parsePath('M0 0' + ' l1 0'.repeat(MAX_SEGMENTS + 1)), /more than 2000 segments/);
  assert.equal(parsePath('M0 0' + ' l1 0'.repeat(MAX_SEGMENTS))[0].length, MAX_SEGMENTS);
});

test('viewBox parsing', () => {
  assert.deepEqual(parseViewBox('0 0 24 24'), [0, 0, 24, 24]);
  assert.deepEqual(parseViewBox('-1,-2, 3 4'), [-1, -2, 3, 4]);
  assert.deepEqual(parseViewBox([0, 0, 10, 5]), [0, 0, 10, 5]);
  for (const v of ['0 0 0 24', '0 0 24', 'a b c d', null, [0, 0, -1, 1]]) assert.throws(() => parseViewBox(v), /viewBox refused/);
});
}

// ── core/bezier.mjs ──
{

const near = (a, b, eps = 1e-9) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < eps, `${a} ≉ ${b}`);
const C = [[0, 0], [1, 3], [4, -2], [5, 1]];
const Q = [[0, 0], [2, 4], [4, 0]];
const square = [[[[0, 0], [1, 0], [2, 0], [3, 0]], [[3, 0], [3, 1], [3, 2], [3, 3]], [[3, 3], [2, 3], [1, 3], [0, 3]], [[0, 3], [0, 2], [0, 1], [0, 0]]]];

test('bezier evaluates the Bernstein form at any degree', () => {
  const f = bezier(C);
  near(f(0), C[0]); near(f(1), C[3]);
  const t = 0.3, mt = 0.7, ref = [0, 1].map(k => mt ** 3 * C[0][k] + 3 * mt * mt * t * C[1][k] + 3 * mt * t * t * C[2][k] + t ** 3 * C[3][k]);
  near(f(t), ref);
  near(bezier(Q)(0.5), [2, 2]);
});

test('partial bezier points: exact endpoints and the same curve', () => {
  const p = partialBezierPoints(C, 0.2, 0.7);
  near(p[0], bezier(C)(0.2)); near(p[3], bezier(C)(0.7));
  for (const s of [0, 0.25, 0.5, 0.9, 1]) near(bezier(p)(s), bezier(C)(0.2 + 0.5 * s));
  assert.deepEqual(partialBezierPoints(C, 0, 1)[0], C[0]);
  assert.deepEqual(partialBezierPoints(C, 0, 1)[3], C[3]);
  assert.deepEqual(partialBezierPoints(C, 0, 0.4)[0], C[0]);
  assert.deepEqual(partialBezierPoints(C, 0.4, 1)[3], C[3]);
  const q = partialBezierPoints(Q, 0.1, 0.6); assert.equal(q.length, 3); near(bezier(q)(0.5), bezier(Q)(0.35));
});

test('split and subdivide reproduce the curve', () => {
  const [l, r] = splitBezier(C, 0.4);
  for (const s of [0, 0.3, 1]) { near(bezier(l)(s), bezier(C)(0.4 * s)); near(bezier(r)(s), bezier(C)(0.4 + 0.6 * s)); }
  const parts = subdivideBezier(C, 5);
  assert.equal(parts.length, 5);
  parts.forEach((p, i) => { for (const s of [0, 0.5, 1]) near(bezier(p)(s), bezier(C)((i + s) / 5)); });
  for (let i = 1; i < 5; i++) assert.deepEqual(parts[i][0], parts[i - 1][3]);
  assert.deepEqual(subdivideBezier(C, 1), [C]);
});

test('bezier remap spreads the cuts like Manim', () => {
  const curves = Array.from({ length: 10 }, (_, i) => [[i, 0], [i + 1 / 3, 0], [i + 2 / 3, 0], [i + 1, 0]]);
  const out = bezierRemap(curves, 15);
  assert.equal(out.length, 15);
  near(out[0][0], [0, 0]); near(out[1][0], [0.5, 0]); near(out[2][0], [1, 0]); near(out[14][3], [10, 0]);
  assert.throws(() => bezierRemap(curves, 5));
});

test('interpolate and integer interpolate', () => {
  assert.equal(interpolate(2, 6, 0.25), 3);
  assert.deepEqual(interpolate([0, 10], [10, 20], 0.5), [5, 15]);
  const [i, r] = integerInterpolate(0, 10, 0.46); assert.equal(i, 4); assert.ok(Math.abs(r - 0.6) < 1e-9);
  assert.deepEqual(integerInterpolate(0, 2, 1), [1, 1]);
  assert.deepEqual(integerInterpolate(0, 2, 0), [0, 0]);
  assert.deepEqual(integerInterpolate(0, 2, 0.5), [1, 0]);
});

test('smooth handles give a C1 spline through the anchors, open and closed', () => {
  const open = [[0, 0], [1, 2], [3, 1], [4, 3], [6, 0]], sp = smoothSubpath(open);
  assert.equal(sp.length, 4);
  for (let i = 1; i < sp.length; i++) near(sub(sp[i][1], sp[i][0]), sub(sp[i - 1][3], sp[i - 1][2]));
  const closed = [[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]], cs = smoothSubpath(closed);
  for (let i = 0; i < cs.length; i++) { const prev = cs[(i + cs.length - 1) % cs.length]; near(sub(cs[i][1], cs[i][0]), sub(prev[3], prev[2])); }
  const [h1, h2] = smoothCubicHandles([[0, 0], [3, 3]]); near(h1[0], [1, 1]); near(h2[0], [2, 2]);
});
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];

test('path functions: straight, arcs, spiral', () => {
  const s = [0, 0], e = [2, 0];
  assert.deepEqual(straightPath()(s, e, 0.5), [1, 0]);
  const half = pathAlongArc(Math.PI)(s, e, 0.5); near(half, [1, -1]);  // half turn about the midpoint
  near(pathAlongArc(Math.PI)(s, e, 1), e);
  const quarter = pathAlongArc(Math.PI / 2);
  near(quarter(s, e, 1), e);
  for (const a of [0.25, 0.5, 0.75]) assert.ok(Math.abs(Math.hypot(...sub(quarter(s, e, a), [1, 1])) - Math.SQRT2) < 1e-9, 'stays on the circle');
  near(clockwisePath()(s, e, 0.5), [1, 1]); near(counterclockwisePath()(s, e, 0.5), [1, -1]);
  assert.equal(pathAlongArc(0.001), straightPath());
  near(spiralPath(Math.PI)(s, e, 1), e); near(spiralPath(Math.PI)(s, e, 0), s);
});

test('align gives equal subpath and curve counts and keeps both shapes', () => {
  const tri = [[[[0, 0], [1, 0], [2, 0], [3, 0]], [[3, 0], [2, 1], [2, 2], [1.5, 3]], [[1.5, 3], [1, 2], [0.5, 1], [0, 0]]], [[[5, 5], [5, 5], [6, 6], [6, 6]]]];
  const [a, b] = alignShapes(square, tri);
  assert.equal(a.length, 2); assert.equal(b.length, 2);
  a.forEach((sp, i) => assert.equal(sp.length, b[i].length));
  assert.equal(countCurves(a), countCurves(b));
  near(a[1][0][0], [0, 0]);  // the missing subpath is a null curve on the last point
  for (let i = 1; i < b[0].length; i++) assert.deepEqual(b[0][i][0], b[0][i - 1][3]);
  assert.equal(insertNCurves(square[0], 3).length, 7);
});

test('morph at 0 equals the source and at 1 equals the target exactly', () => {
  const circle = [smoothSubpath([[1, 0], [0, 1], [-1, 0], [0, -1], [1, 0]])];
  const [a, b] = alignShapes(circle, square);
  for (const fn of [straightPath(), pathAlongArc(Math.PI / 2), spiralPath(2)]) {
    assert.deepEqual(morphShape(a, b, 0, fn), a);
    assert.deepEqual(morphShape(a, b, 1, fn), b);
  }
  const mid = morphShape(a, b, 0.5);
  near(mid[0][0][0], interpolate(a[0][0][0], b[0][0][0], 0.5));
  assert.throws(() => morphShape(circle, [square[0].slice(0, 3)], 0.5), /aligned/);
});

test('partial shape walks every curve in order (pointwise_become_partial)', () => {
  assert.deepEqual(partialShape(square, 0, 1), square);
  assert.deepEqual(partialShape(square, 0, 0), []);
  const half = partialShape(square, 0, 0.5);
  // Like Manim, a residue of 0 keeps a zero-length piece of the next curve.
  assert.equal(countCurves(half), 3); near(half[0].at(-1)[3], [3, 3]); near(half[0][1][3], [3, 3]);
  const mid = partialShape(square, 0.125, 0.375);
  near(mid[0][0][0], [1.5, 0]); near(mid[0].at(-1)[3], [3, 1.5]);
  const two = [...square, [[[9, 9], [9, 9], [10, 10], [10, 10]]]];
  assert.equal(partialShape(two, 0, 0.5).length, 1);
  assert.equal(partialShape(two, 0, 0.9).length, 2);
});
}

// ── core/physics.mjs ──
{

/** Fine-step integration of the bouncing body: gravity, exact floor crossing, v ← −e·v, rest after n rebounds. */
function simulateDrop({ height, gravity, restitution }, rebounds, until, dt = 1e-5) {
  let y = height, v = 0, t = 0, hits = 0; const samples = [];
  while (t < until) {
    const ny = y + v * dt - (gravity * dt * dt) / 2, nv = v - gravity * dt;
    if (ny < 0 && hits <= rebounds) {
      // Locate the crossing inside the step and reflect there.
      const tc = (v + Math.sqrt(v * v + 2 * gravity * y)) / gravity, vc = v - gravity * tc; hits++;
      if (hits > rebounds) { y = 0; v = 0; } else { const r = dt - tc, u = -restitution * vc; y = u * r - (gravity * r * r) / 2; v = u - gravity * r; }
    } else if (hits > rebounds) { y = 0; v = 0; } else { y = ny; v = nv; }
    t += dt; samples.push([t, y]);
  }
  return samples;
}

test('dropSettle: impacts follow the geometric series and the body rests exactly', () => {
  const d = dropSettle({ height: 2, gravity: 9.81, restitution: 0.5, maxBounces: 4 });
  const T0 = Math.sqrt(4 / 9.81);
  assert.equal(d.bounces, 4);
  assert.ok(Math.abs(d.impacts[0] - T0) < 1e-12);
  for (let k = 1; k < d.impacts.length; k++) assert.ok(Math.abs(d.impacts[k] - d.impacts[k - 1] - 2 * 0.5 ** k * T0) < 1e-12);
  assert.ok(d.restTime < T0 * (1 + 0.5) / (1 - 0.5), 'truncated before the infinite-series limit');
  assert.deepEqual(d.at(d.restTime), { y: 0, v: 0, bounce: 5, atRest: true });
  assert.equal(d.at(99).y, 0);
  assert.equal(d.at(-1).y, 2);
  for (let i = 0; i <= 1000; i++) { const s = d.at((i / 1000) * d.restTime * 1.1); assert.ok(s.y >= 0 && s.y <= 2, 'never below the floor or above the release'); }
});

test('dropSettle: energy decreases at every bounce', () => {
  const g = 9.81, d = dropSettle({ height: 3, gravity: g, restitution: 0.6, maxBounces: 6 });
  let last = g * 3;
  for (let k = 0; k < d.impacts.length - 1; k++) {
    const s = d.at(d.impacts[k] + 1e-9), energy = 0.5 * s.v * s.v + g * s.y;
    assert.ok(energy < last, `bounce ${k + 1}`); last = energy;
    assert.ok(Math.abs(d.apexes[k] - 3 * 0.36 ** (k + 1)) < 1e-12);
  }
});

test('dropSettle: restHeight cuts off tiny rebounds', () => {
  const d = dropSettle({ height: 100, gravity: 1000, restitution: 0.5, maxBounces: 20, restHeight: 1.5 });
  assert.equal(d.bounces, 3);  // apexes 25, 6.25, 1.5625, then 0.39 < 1.5
});

test('dropSettle: closed form equals a fine-step numerical integration', () => {
  const spec = { height: 1.5, gravity: 9.81, restitution: 0.45 }, d = dropSettle({ ...spec, maxBounces: 3 });
  const sim = simulateDrop(spec, 3, d.restTime + 0.2);
  let worst = 0;
  for (let i = 0; i < sim.length; i += 97) worst = Math.max(worst, Math.abs(sim[i][1] - d.at(sim[i][0]).y));
  assert.ok(worst < 1e-3, `max error ${worst}`);
});

test('criticalSpring equals RK4 integration of d″ = −2ωd′ − ω²d', () => {
  const w = 9; let d = 40, v = -300; const dt = 1e-4;
  const acc = (x, u) => -2 * w * u - w * w * x;
  for (let i = 1; i <= 7000; i++) {
    const k1x = v, k1v = acc(d, v), k2x = v + (dt / 2) * k1v, k2v = acc(d + (dt / 2) * k1x, v + (dt / 2) * k1v);
    const k3x = v + (dt / 2) * k2v, k3v = acc(d + (dt / 2) * k2x, v + (dt / 2) * k2v), k4x = v + dt * k3v, k4v = acc(d + dt * k3x, v + dt * k3v);
    d += (dt / 6) * (k1x + 2 * k2x + 2 * k3x + k4x); v += (dt / 6) * (k1v + 2 * k2v + 2 * k3v + k4v);
    if (i % 500 === 0) { const c = criticalSpring(40, -300, w, i * dt); assert.ok(Math.abs(c.d - d) < 1e-6 && Math.abs(c.w - v) < 1e-4, `t=${i * dt}`); }
  }
});

test('tumbleToTarget: ballistic flight, continuous hand-off, exact landing', () => {
  const to = { x: 640, y: 300, angle: 0 };
  const m = tumbleToTarget({ from: { x: 100, y: -200, angle: 2 }, velocity: { x: 700, y: 50, angle: 7 }, to, gravity: 1100, flight: 0.6, settle: 0.65, omega: 9 });
  const mid = m.at(0.3);
  assert.ok(Math.abs(mid.x - (100 + 700 * 0.3)) < 1e-9 && Math.abs(mid.y - (-200 + 50 * 0.3 + 550 * 0.09)) < 1e-9 && Math.abs(mid.angle - (2 + 2.1)) < 1e-9);
  const a = m.at(0.6 - 1e-7), b = m.at(0.6 + 1e-7);
  assert.ok(Math.abs(a.x - b.x) < 1e-3 && Math.abs(a.y - b.y) < 1e-3, 'no jump between flight and spring');
  assert.ok(Math.abs(a.angle - b.angle) < 1e-3, 'the spin hands over continuously (target angle taken modulo a turn)');
  assert.deepEqual(m.at(m.landTime), { ...to, stage: 'landed' });
  assert.deepEqual(m.at(m.landTime + 3), { ...to, stage: 'landed' });
  const before = m.at(m.landTime - 1e-6);
  assert.ok(Math.abs(before.x - 640) < 1e-6 && Math.abs(before.y - 300) < 1e-6, 'arrives at rest: no snap at the landing time');
});

test('tumbleToTarget: the landing correction is tiny next to the pure spring', () => {
  const m = tumbleToTarget({ from: { x: 0, y: 0 }, velocity: { x: 0, y: 0 }, to: { x: 100, y: 0 }, flight: 0, settle: 1, omega: 8 });
  // The Hermite correction is bounded by |d(S)| + S·|d′(S)|·4/27, both of order e^{−ωS}.
  const end = criticalSpring(-100, 0, 8, 1), bound = Math.abs(end.d) + Math.abs(end.w) * 4 / 27 + 1e-12;
  assert.ok(bound < 1, 'under a pixel for a 100 px throw');
  for (let i = 1; i < 10; i++) {
    const s = i / 10, spring = 100 + criticalSpring(-100, 0, 8, s).d;
    assert.ok(Math.abs(m.at(s).x - spring) <= bound, `s=${s}`);
  }
  assert.equal(pinToRest(5, 1, 1, 1), 0);
  assert.equal(pinToRest(5, 1, 1, 0), 5);
});

test('confetti: seeded, closed-form linear drag matches integration, culled after life', () => {
  const spec = { seed: 3, count: 40, origin: { x: 640, y: 600 }, gravity: 900, terminal: 150, life: 3, palette: ['#ff0000', '#00ff00'] };
  const a = confetti(spec), b = confetti(spec);
  assert.deepEqual(a.at(1.234), b.at(1.234));
  assert.notDeepEqual(confetti({ ...spec, seed: 4 }).at(1), a.at(1));
  const p = a.particles[0]; let x = p.x0, y = p.y0, vx = p.vx0, vy = p.vy0; const dt = 1e-4;
  for (let i = 1; i <= 20000; i++) {
    // Midpoint integration of v′ = (0, g) − k·v.
    const mvx = vx - (dt / 2) * p.k * vx, mvy = vy + (dt / 2) * (900 - p.k * vy);
    x += dt * mvx; y += dt * mvy; vx -= dt * p.k * mvx; vy += dt * (900 - p.k * mvy);
    if (i % 2000 === 0) { const c = a.ballistic(p, i * dt); assert.ok(Math.abs(c.x - x) < 1e-3 && Math.abs(c.y - y) < 1e-3, `t=${i * dt}`); }
  }
  assert.ok(Math.abs(a.ballistic(p, 30).vy - 900 / p.k) < 1e-6, 'reaches terminal velocity g/k');
  assert.equal(a.at(-0.1).length, 0);
  assert.equal(a.at(a.endTime).length, 0);
  assert.ok(a.at(0.5).length === 40 && a.at(0.5).every(f => f.widthScale > 0 && f.widthScale <= 1 && f.alpha === 1));
});

test('physics bars never draw taller than their value and rest exactly on the floor', () => {
  const params = { ...physicsBars.example, bars: Array.from({ length: 12 }, (_, i) => ({ label: `B${i}`, value: (i * 7) % 11 + 1 })) };
  const W = 1280, H = 720, floor = H * 0.8, chartH = H * 0.56, max = 11;
  for (let i = 0; i <= 400; i++) {
    for (const b of barLayout(params, i / 400, W, H)) {
      const exact = (b.value / max) * chartH;
      assert.ok(Math.abs(b.bottom - b.top - exact) < 1e-9, 'front face height is the value');
      assert.ok(b.bottom <= floor + 1e-9, 'never sinks through the floor');
      if (b.atRest) { assert.equal(b.bottom, floor); assert.ok(b.top >= floor - exact - 1e-9); }
      if (b.labelAlpha > 0) assert.ok(b.atRest, 'a value label only shows on a bar at rest');
    }
  }
  const end = barLayout(params, 0.8, W, H);
  assert.ok(end.every(b => b.atRest && b.bottom === floor), 'every bar rests by 80 % of the scene');
  assert.equal(barLayout({ ...params, bars: [...params.bars, { label: 'x', value: 1 }] }, 1, W, H).length, 12, 'at most 12 bars');
});
}
