// The motion kit's pure parts: beat sync, navigation and the player's reducer,
// typed blocks, sound cues, parameter checks, the DOM layer's styles, the
// scene library and the retention mapping.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as beat from '../motion/beat.mjs';
import * as nav from '../motion/nav.mjs';
import { blockProblems, checkedBlocks, layoutBlocks, blockCues, blockText } from '../motion/blocks.mjs';
import { cueOn, cueIssues } from '../motion/cues.mjs';
import { problems, checked } from '../motion/schema.mjs';
import { layerStyle, transitionFrame, mountCamera } from '../motion/dom.mjs';
import { CAMERA_MOVES } from '../motion/core/camera.mjs';
import { transitionById, sceneById } from '../motion/registry.mjs';
import { saveEntry, insertEntry, EMPTY, specProblems } from '../plugins/brand-film/skills/brand-film/template/lib/library.mjs';
import { parseRetention, mapRetention } from '../plugins/brand-film/skills/brand-film/template/lib/retention.mjs';

// ── beat ──
const A = { fps: 10, music: { beats: [0.5, 1, 1.5, 2], envelope: [0, 0.2, 0.8, 0.4], tempo: 120 }, speech: { pauses: [{ start: 1.2, end: 1.6, mid: 1.4 }] } };
test('beat: a pulse is 1 on the beat and gone by the next', () => {
  assert.equal(beat.pulse(0.2, A), 0, 'nothing before the first beat');
  assert.equal(beat.pulse(1, A), 1);
  const mid = beat.pulse(1.1, A);
  assert.ok(mid > 0 && mid < 1);
  assert.equal(beat.pulse(1.49, A, { decay: 5 }) < 0.01, true, 'a long decay still ends at the next beat');
});
test('beat: accents wait for the beat, and snap only when one is near', () => {
  assert.equal(beat.onBeat(1.2, A), 1.5);
  assert.equal(beat.onBeat(1.5, A), 1.5);
  assert.equal(beat.onBeat(2.2, A), 2.2, 'no beat ahead: stay');
  assert.equal(beat.snap(1.08, A), 1);
  assert.equal(beat.snap(1.25, A), 1.25);
  assert.equal(beat.next(1, A), 1.5); assert.equal(beat.prev(0.9, A), 0.5); assert.equal(beat.prev(0.1, A), null);
});
test('beat: level reads the envelope by frame, or pulses on a grid with no score', () => {
  assert.equal(beat.level(0.25, A), 0.8);
  assert.equal(beat.level(9, A), 0);
  const grid = { fps: 30, music: { beats: [0, 1], envelope: null } };
  assert.ok(beat.level(0, grid) > 0.9 && beat.level(0.9, grid) < 0.3);
  assert.equal(beat.pauseAt(1.3, A).mid, 1.4); assert.equal(beat.pauseAt(1.7, A), null);
});
test('beat: cuts move later onto a beat only inside their slack', () => {
  const r = beat.planCuts([{ at: 0.8, latest: 1.1 }, { at: 1.1, latest: 1.3 }, { at: 1.9, earliest: 1.9, latest: 1.95 }], A);
  assert.deepEqual(r.map((x) => [x.to, x.moved]), [[1, true], [1.1, false], [1.9, false]]);
  assert.match(r[1].reason, /no beat between/);
  assert.throws(() => beat.checkedAnalysis(null), /npm run beats/);
  assert.throws(() => beat.checkedAnalysis({ music: { beats: [1, 1] } }), /increase/);
});

// ── navigation ──
const chapters = nav.checkedChapters([{ at: 0.5, title: 'The problem' }, { at: 10, title: 'The proof' }, { at: 20, title: 'The proof' }], 30);
test('nav: chapters start at 0 and get unique, readable ids', () => {
  assert.deepEqual(chapters.map((c) => [c.at, c.id]), [[0, 'the-problem'], [10, 'the-proof'], [20, 'the-proof-2']]);
  assert.throws(() => nav.checkedChapters([{ at: 40, title: 'x' }], 30), /after the film ends/);
  assert.equal(nav.chapterAt(chapters, 12).id, 'the-proof');
  assert.equal(nav.nextChapter(chapters, 12).at, 20); assert.equal(nav.nextChapter(chapters, 25), null);
  assert.equal(nav.prevChapter(chapters, 10.5).at, 0, 'just after a chapter starts, previous goes back one');
  assert.equal(nav.prevChapter(chapters, 14).at, 10, 'later in it, to its own start');
});
const branches = nav.checkedBranches([{ id: 'pricing', label: 'See the pricing', from: [12, 18], d: 5 }], 30);
test('nav: branches are checked', () => {
  assert.throws(() => nav.checkedBranches([{ id: 'x', label: 'x', from: [5, 2], d: 1 }]), /start before end/);
  assert.throws(() => nav.checkedBranches([{ id: 'X y', label: 'x', from: [1, 2], d: 1 }]), /lower-case/);
  assert.throws(() => nav.checkedBranches([{ id: 'a', label: 'x', from: [1, 2], d: 1, branches: [] }]), /one level only/);
  assert.throws(() => nav.checkedBranches(Array.from({ length: 13 }, (_, i) => ({ id: `b${i}`, label: 'x', from: [1, 2], d: 1 }))), /at most 12/);
  assert.equal(nav.branchesAt(branches, 13).length, 1); assert.equal(nav.branchesAt(branches, 18).length, 0);
});
test('nav: the reducer plays, opens a detail, and returns to the exact moment', () => {
  const ctx = { duration: 30, chapters, branches };
  let s = nav.initialState();
  s = nav.reduce(s, 'play', ctx); assert.equal(s.playing, true);
  s = nav.reduce(s, { type: 'tick', dt: 13.37 }, ctx); assert.ok(Math.abs(s.t - 13.37) < 1e-9);
  s = nav.reduce(s, 'detail', ctx); assert.equal(s.branch.id, 'pricing'); assert.ok(Math.abs(s.returnTo - 13.37) < 1e-9);
  s = nav.reduce(s, { type: 'tick', dt: 2 }, ctx); assert.equal(s.branch.t, 2); assert.ok(Math.abs(s.t - 13.37) < 1e-9, 'the film waits');
  const paused = nav.reduce(nav.reduce({ ...nav.initialState(), t: 13 }, 'detail', ctx), 'return', ctx); assert.equal(paused.playing, false, 'a paused film returns paused');
  const back = nav.reduce(s, 'return', ctx); assert.equal(back.branch, null); assert.ok(Math.abs(back.t - 13.37) < 1e-9);
  const ended = nav.reduce(s, { type: 'tick', dt: 5 }, ctx); assert.equal(ended.branch, null, 'a finished detail returns by itself');
  s = nav.reduce(back, 'chapter:3', ctx); assert.equal(s.t, 20);
  s = nav.reduce(s, 'next', ctx); assert.equal(s.t, 30);
  s = nav.reduce({ ...s, playing: true }, { type: 'tick', dt: 1 }, ctx); assert.equal(s.playing, false, 'it stops at the end');
  s = nav.reduce(s, 'play', ctx); assert.equal(s.t, 0, 'playing from the end starts again');
  const black = nav.reduce({ ...nav.initialState(), playing: true }, 'blackout', ctx);
  assert.equal(nav.reduce(black, { type: 'tick', dt: 1 }, ctx).t, 0, 'a black screen holds the film');
});
test('nav: keys and deep links', () => {
  assert.equal(nav.keyAction({ key: 'PageDown' }), 'next'); assert.equal(nav.keyAction({ key: '3' }), 'chapter:3');
  assert.equal(nav.keyAction({ key: 'b' }), 'blackout'); assert.equal(nav.keyAction({ key: 'ArrowRight', metaKey: true }), null);
  assert.deepEqual(nav.parseHash('#the-proof', chapters), { t: 10 });
  assert.deepEqual(nav.parseHash('#t=12.5', chapters), { t: 12.5 });
  assert.deepEqual(nav.parseHash('#pricing/detail', chapters, branches), { branch: 'pricing' });
  assert.equal(nav.parseHash('#nowhere', chapters), null);
  assert.equal(nav.hashFor(nav.initialState({ t: 10 }), chapters), '#the-proof');
  assert.equal(nav.hashFor(nav.initialState({ t: 12.5 }), chapters), '#t=12.5');
});

// ── blocks ──
const good = [{ id: 'a', kind: 'stat', value: 17, suffix: ' weeks', label: 'to the first release' }, { id: 'b', kind: 'checklist', items: ['one', 'two'] }, { id: 'c', kind: 'image', src: 'assets/shot.png', alt: 'the product' }];
test('blocks: problems are named, and limits hold', () => {
  assert.deepEqual(blockProblems(good), []);
  assert.match(blockProblems([{ id: 'A', kind: 'text', text: 'x' }])[0], /id must be lower-case/);
  assert.match(blockProblems([{ id: 'a', kind: 'image', src: 'https://x.y/z.png', alt: 'x' }])[0], /no URLs/);
  assert.match(blockProblems([{ id: 'a', kind: 'text', text: 'x', color: 'red' }])[0], /not a setting/);
  assert.equal(blockProblems(Array.from({ length: 7 }, (_, i) => ({ id: `t${i}`, kind: 'text', text: 'x' }))).length, 1);
  assert.throws(() => checkedBlocks([]), /at least one block/);
});
test('blocks: one image takes the right column on a wide stage and stacks on a tall one', () => {
  const wide = layoutBlocks(good, { width: 1600, height: 620, margin: 0, top: 0, bottom: 0 });
  const img = wide.find((r) => r.kind === 'image');
  assert.ok(img.x > 800 && img.h === 620);
  const tall = layoutBlocks(good, { width: 936, height: 1000, margin: 0, top: 0, bottom: 0 });
  assert.ok(tall.every((r) => r.x === 0 && r.w === 936));
  for (const boxes of [wide, tall]) for (const r of boxes) assert.ok(r.y >= 0 && r.y + r.h <= 1000.001);
  assert.throws(() => layoutBlocks(Array.from({ length: 6 }, (_, i) => ({ id: `c${i}`, kind: 'chart', bars: [{ label: 'a', value: 1 }] })), { width: 1600, height: 400, margin: 0, top: 0, bottom: 0 }), /under its minimum/);
});
test('blocks: cues follow their ids, and text is readable by the reading check', () => {
  assert.deepEqual(blockCues(good, { at: 10, stagger: 0.5 }), [{ id: 'a', t: 10 }, { id: 'b', t: 10.5 }, { id: 'c', t: 11 }]);
  assert.equal(blockText(good[0]), '17 weeks to the first release');
});

// ── sound cues ──
test('cues: an effect lands on a part’s visible event, and problems are reported', () => {
  const part = { events: [{ name: 'land', t: 12.3456 }] };
  assert.deepEqual(cueOn(part, 'land', 'chime', -20), [12.346, 'chime', -20]);
  assert.throws(() => cueOn(part, 'lnd', 'chime'), /it has land/);
  const r = cueIssues([[1, 'a'], [1.05, 'b'], [1.1, 'c'], [40, 'd'], [5, 'tick', -30], [5, 'pop', -10]], { duration: 30, durations: { a: 1, b: 1, c: 1 }, takes: [{ id: 't1', at: 4.8, until: 6 }] });
  assert.equal(r.errors.length, 2); assert.match(r.errors[0], /outside the film/); assert.match(r.errors[1], /3 effects sound at once/);
  assert.equal(r.warnings.length, 1); assert.match(r.warnings[0], /"pop" at 5s sounds during take t1/);
});

// ── params ──
test('params: colours are refused with a reason, and the message names the path', () => {
  const s = sceneById('stat-counter').params;
  assert.deepEqual(problems(s, { counter: { to: 3 }, label: 'x' }), []);
  assert.match(problems(s, { counter: { to: 3 }, label: 'x', accent: '#f00' })[0], /brand's tokens/);
  assert.match(problems(s, { counter: { to: 'three' }, label: 'x' })[0], /counter\.to must be a number/);
  assert.throws(() => checked('stat-counter', s, { label: 'x' }), /^Error: stat-counter: counter is required/);
});

// ── the DOM layer's pure parts ──
test('layers: composites become CSS, and a full circle clip covers the frame', () => {
  assert.deepEqual(layerStyle({ opacity: 1, x: 0.1, y: 0, scale: 1 }, 1920, 1080).transform, 'translate(192.00px, 0.00px)');
  const c = layerStyle({ opacity: 1, clip: { kind: 'circle', cx: 0.5, cy: 0.5, r: Math.hypot(0.5, 0.5) } }, 1920, 1080).clipPath;
  const px = Number(/circle\(([\d.]+)px/.exec(c)[1]);
  assert.ok(px >= Math.hypot(960, 540) - 0.01, `${px}`);
  assert.equal(layerStyle({ opacity: 1, clip: { kind: 'inset', left: 0.25 } }, 1920, 1080).clipPath, 'inset(0.000% 0.000% 0.000% 25.000%)');
  assert.equal(layerStyle({ opacity: 0 }, 1920, 1080).visibility, 'hidden');
});
test('transitions: reduced motion is a crossfade at the cut, with no overlay', () => {
  const t = transitionById('iris'), w = { at: 10, d: 2 };
  const at = (time) => transitionFrame(t, {}, w, time, true);
  assert.equal(at(10).outgoing.opacity, 1); assert.equal(at(12).incoming.opacity, 1);
  const cut = 10 + t.cut * 2;
  assert.ok(Math.abs(at(cut).incoming.opacity - 0.5) < 1e-9);
  assert.equal(at(cut).overlay, false);
  assert.equal(transitionFrame(t, {}, w, 11, false).overlay, true);
});

test('camera: every move gives its elements a finite matrix, and reduced motion holds the end framing', () => {
  const el = () => ({ style: {}, clientWidth: 1080, clientHeight: 1920 });
  for (const move of CAMERA_MOVES) {
    const els = [el(), el(), el()], still = el();
    const target = ['parallax', 'rack-focus'].includes(move) ? els : els[0];
    const run = mountCamera({ location: { search: '' } }, target, move, { at: 1, until: 3 });
    for (const t of [0, 1, 1.7, 3, 9]) { run(t); assert.match(els[0].style.transform, /^matrix\((-?[\d.]+(, )?){6}\)$/, `${move} at ${t}`); }
    const end = els[0].style.transform;
    mountCamera({ location: { search: '?reduced=1' } }, Array.isArray(target) ? [still, el(), el()] : still, move, { at: 1, until: 3 })(0);
    assert.equal(still.style.transform, end, move);
  }
  const [far, near] = [el(), el()];
  mountCamera({ location: { search: '' } }, [far, near], 'rack-focus', { at: 0, until: 1 })(1);
  assert.ok(/blur/.test(far.style.filter) && !/blur/.test(near.style.filter), 'focus ends on the near layer');
});

// ── the scene library ──
test('library: entries are checked copies, and an insert gets fresh ids', () => {
  const lib = saveEntry(EMPTY, { name: 'release-facts', spec: { kind: 'blocks', blocks: [{ id: 'k', kind: 'stat', value: 1, label: 'x' }] }, note: 'Worked well', from: 'launch' }, '2026-01-02');
  const { code, spec } = insertEntry(lib, 'release-facts', 'x1');
  assert.equal(spec.blocks[0].id, 'k-x1'); assert.match(code, /first used in launch/); assert.match(code, /const releaseFacts = GFX\.blocks/);
  assert.equal(saveEntry(lib, { name: 'release-facts', spec: { kind: 'scene', id: 'confetti' } }, '2026-01-03').entries.length, 1, 'saving again replaces');
  assert.deepEqual(specProblems({ kind: 'scene', id: 'x', url: 1 }), ['"url" is not part of a scene spec']);
  assert.throws(() => saveEntry(EMPTY, { name: 'x', spec: { kind: 'scene', id: 'a', params: { src: 'https://a.b' } } }), /no links/);
  assert.throws(() => insertEntry(lib, 'nope', 'a'), /library lists them/);
});

// ── retention ──
test('retention: intervals map to chapters by overlap, never by viewers', () => {
  const pts = parseRetention('Video position (%),Audience retention (%)\n0,100\n50,60\n100,40', 40);
  assert.deepEqual(pts.map((p) => p.t), [0, 20, 40]);
  const m = mapRetention(pts, [{ at: 0, title: 'A', id: 'a' }, { at: 10, title: 'B', id: 'b' }], 40);
  assert.deepEqual(m.intervals[0].overlaps.map((o) => [o.chapter, o.fraction]), [['a', 0.5], ['b', 0.5]]);
  assert.equal(m.intervals[0].crossesChapters, true);
  assert.equal(m.drops[0].start, 0); assert.match(m.note, /does not say why/);
  assert.throws(() => parseRetention('s,%\n0,100\n90,10', 40), /after the film ends/);
});
