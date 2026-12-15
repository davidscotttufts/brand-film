// The pixel effects: the vendored pixelfx copy, the transitions' covered
// window, the accents and loops, and the brand ramp every pixel is painted in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';
import { checkScene, checkTransition, scanSource, fixedColours, drawParams, drawOnce } from './lib/harness.mjs';
import { createTapeContext } from './lib/tape.mjs';
import { transitions, EFFECTS, TIMING } from '../motion/pixel/transitions.mjs';
import { accents } from '../motion/pixel/accents.mjs';
import { loops } from '../motion/pixel/loops.mjs';
import { Replay, effectOptions, toBrand, brandRamp } from '../motion/pixel/core.mjs';
import { palette, TEST_TOKENS } from '../motion/tokens.mjs';

const here = (rel) => fileURLToPath(new URL(rel, import.meta.url));
const VENDOR = here('../motion/vendor/pixelfx');
const moduleOf = (t) => EFFECTS.find(([name]) => t.id === name)[1];
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const sha256 = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');

test('vendored pixelfx matches PIN.json and uses no clocks, randomness or I/O', () => {
  const pin = JSON.parse(readFileSync(join(VENDOR, 'PIN.json'), 'utf8'));
  assert.equal(pin.commit, '5294518ce7c72e48b6100a744596e0acf57f2826');
  const files = walk(VENDOR).map((f) => relative(VENDOR, f)).filter((f) => f !== 'PIN.json').sort();
  assert.deepEqual(files.filter((f) => f !== pin.licenceFile), Object.keys(pin.files).sort(), 'PIN.json lists every vendored file but the licence');
  for (const f of Object.keys(pin.files)) assert.equal(sha256(join(VENDOR, f)), pin.files[f], `${f} is byte-identical to its pin`);
  assert.ok(files.includes('LICENSE') && files.includes('NOTICE.md'), 'the MIT licence and notice are kept');
  assert.ok(!files.some((f) => /\.woff2?$|PatchPixel/i.test(f)), 'the all-rights-reserved PatchPixel font is never vendored');
  for (const f of files.filter((f) => f.endsWith('.js'))) assert.deepEqual(scanSource(join(VENDOR, f)), [], f);
});

for (const t of transitions) {
  test(`${t.id}: conforms, and the scenes swap under a full cover`, () => {
    assert.deepEqual(checkTransition(t, { sourcePath: here('../motion/pixel/transitions-core.mjs') }), []);
    for (const [tokens, seed] of [[TEST_TOKENS[0], 1], [TEST_TOKENS[1], 7]]) {
      const params = { ...drawParams(t, t.example, tokens), seed };
      const replay = new Replay(moduleOf(t), effectOptions(params));
      const cutFrame = Math.round(t.cut * t.frames), px = new Uint32Array(replay.rgba(cutFrame).buffer);
      assert.ok(px.every((u) => u >>> 24 === 255), `${t.id}: frame ${cutFrame} (the cut) is fully covered, seed ${seed}`);
    }
    assert.ok(t.cut > 0 && t.cut < 1);
    assert.equal(t.composite(t.cut - 1e-6).outgoing.opacity, 1);
    assert.equal(t.composite(t.cut).incoming.opacity, 1);
    assert.deepEqual(TIMING[t.id], { cut: t.cut, seconds: moduleOf(t).meta.duration });
  });
}

test('the covered window is re-measured: every pinned frame is fully opaque', () => {
  for (const t of transitions) {
    const params = drawParams(t), replay = new Replay(moduleOf(t), effectOptions(params)), [first, last] = t.coveredFrames;
    const covered = (i) => new Uint32Array(replay.rgba(i).buffer).every((u) => u >>> 24 === 255);
    for (let i = first; i <= last; i++) assert.ok(covered(i), `${t.id}: frame ${i}`);
    assert.ok(!covered(first - 1) || !covered(last + 1), `${t.id}: the pinned window touches an uncovered frame`);
  }
});

for (const s of [...accents, ...loops]) {
  test(`${s.id}: conforms and draws only brand colours`, () => {
    const path = accents.includes(s) ? '../motion/pixel/accents.mjs' : '../motion/pixel/loops.mjs';
    assert.deepEqual(checkScene(s, { sourcePath: here(path) }), []);
    for (const ground of ['stage', 'card']) assert.deepEqual(fixedColours(s, { ground }), [], ground);
  });
}

test('every painted pixel lies on the brand ramp, alpha kept', () => {
  const T = palette(TEST_TOKENS[0], 'stage'), stops = brandRamp(T);
  const src = new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 128, 200, 40, 40, 0, 255, 0, 0, 200]);
  const out = toBrand(src, new Uint8ClampedArray(src.length), stops);
  const hex = (i) => '#' + [...out.slice(i, i + 3)].map((v) => v.toString(16).padStart(2, '0')).join('');
  assert.equal(hex(0), stops[0].toLowerCase(), 'black → the ground');
  assert.equal(hex(4), stops.at(-1).toLowerCase(), 'white → the ink');
  assert.equal(out[7], 128, 'alpha kept');
  assert.deepEqual([...out.slice(8, 12)], [0, 0, 0, 0], 'transparent stays transparent');
  assert.equal(out[15], 200);
});

test('loops are seamless: phase 0 and phase 1 draw the same frame', () => {
  for (const r of loops) assert.deepEqual(drawOnce(r, { phase: 0 }).tape, drawOnce(r, { phase: 1 }).tape, r.id);
});

test('accents finish empty and report their on-screen words', () => {
  for (const r of accents) assert.equal(drawOnce(r, { phase: 1 }).paints, 0, `${r.id} at phase 1`);
  const ach = accents.find((r) => r.id === 'achievement');
  assert.equal(ach.text({ title: 'GOAL', text: 'MET' }, 0.5), 'GOAL MET');
  assert.equal(ach.text({}, 0.5), 'ACHIEVEMENT UNLOCKED');
});

// Playback budget at 1280×720: the median draw stays under 30 ms of this process's
// CPU time. Browsers have OffscreenCanvas, where blit is one putImageData and one
// drawImage, so a no-op stand-in is supplied and the effect's own work (plus the
// brand mapping) is what is timed. Best of three passes, against a shared CPU.
test('per-frame time budget at 1280×720', (tc) => {
  const rows = [], had = { OffscreenCanvas: globalThis.OffscreenCanvas, ImageData: globalThis.ImageData };
  globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return { putImageData() {} }; } };
  globalThis.ImageData = class { constructor(data, w, h) { this.data = data; this.width = w; this.height = h; } };
  try {
    for (const [r, owner] of [...transitions.map((t) => [t.overlay, t]), ...accents.map((a) => [a, a]), ...loops.map((l) => [l, l])]) {
      const params = drawParams({ ...r, style: owner.style }, owner.example);
      let times;
      for (let pass = 0; pass < 3; pass++) {
        const t = createTapeContext(1280, 720), inst = r.init(t.ctx, {}), N = 60, run = [];
        for (let i = 1; i < N; i++) {
          t.begin(); const s = process.cpuUsage();
          inst.draw({ phase: i / N, params, width: 1280, height: 720 });
          const c = process.cpuUsage(s); run.push((c.user + c.system) / 1000);
        }
        run.sort((a, b) => a - b);
        if (!times || run[run.length >> 1] < times[times.length >> 1]) times = run;
      }
      const median = times[times.length >> 1];
      rows.push(`${r.id.padEnd(22)} median ${median.toFixed(1)} ms  max ${times.at(-1).toFixed(1)} ms`);
      assert.ok(median < 30, `${r.id}: median draw ${median.toFixed(1)} ms`);
    }
    tc.diagnostic(rows.join('\n'));
  } finally {
    Object.assign(globalThis, had);
    for (const k of Object.keys(had)) if (had[k] === undefined) delete globalThis[k];
  }
});
