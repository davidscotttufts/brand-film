// Audio analysis for npm run beats (template/lib/audio.mjs), on synthetic signals.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeAudio, estimateTempo, onsetStrength, trackBeats, nonsilentIntervals, pauses, frameEnvelope, snapToBeat, hzToMel, melToHz, melFilterbank, powerToDb, onsetTimes } from '../plugins/brand-film/skills/brand-film/template/lib/audio.mjs';
import { mulberry32 } from '../motion/core/easing.mjs';

const SR = 22050;
/** A click track: short decaying noise bursts every 60/bpm seconds, seeded. */
function clicks(bpm, seconds, offset = 0.25, seed = 7) {
  const y = new Float32Array(Math.round(seconds * SR)), rnd = mulberry32(seed), period = 60 / bpm, times = [];
  for (let t = offset; t < seconds - 0.05; t += period) {
    times.push(t);
    const s = Math.round(t * SR);
    for (let i = 0; i < 0.03 * SR && s + i < y.length; i++) y[s + i] += (rnd() * 2 - 1) * Math.exp(-i / (0.004 * SR));
  }
  return { y, times };
}
const tone = (seconds, hz = 220, amp = 0.3) => Float32Array.from({ length: Math.round(seconds * SR) }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / SR));
const concat = (...parts) => { const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };

test('mel scale round-trips and the Slaney filterbank is shaped like librosa', () => {
  for (const hz of [0, 100, 999, 1000, 4000, 11025]) assert.ok(Math.abs(melToHz(hzToMel(hz)) - hz) < 1e-6);
  assert.ok(Math.abs(hzToMel(1000) - 15) < 1e-9);
  const fb = melFilterbank(SR, 2048, 128);
  assert.equal(fb.length, 128); assert.equal(fb[0].length, 1025);
  assert.ok(fb.every(row => row.every(v => v >= 0)));
  assert.ok(fb.slice(2).every(row => row.some(v => v > 0)), 'every filter above the lowest pair covers at least one FFT bin');
});

test('power_to_db floors at max − 80 dB', () => {
  const db = powerToDb([1, 1e-12, 0.01]);
  assert.deepEqual(Array.from(db, v => Math.round(v)), [0, -80, -20]);
});

for (const bpm of [90, 120, 140]) {
  test(`tempo of a ${bpm} BPM click track is found within 2 %`, () => {
    const { y } = clicks(bpm, 12);
    const env = onsetStrength(y, SR);
    const found = estimateTempo(env, SR);
    assert.ok(Math.abs(found - bpm) / bpm < 0.02 || Math.abs(found / 2 - bpm) / bpm < 0.02 || Math.abs(found * 2 - bpm) / bpm < 0.02, `found ${found}`);
  });
}

test('beats land on the clicks (F-measure ≥ 0.9 at ±70 ms)', () => {
  const { y, times } = clicks(120, 12);
  const env = onsetStrength(y, SR), beats = trackBeats(env, SR, { bpm: 120 }).map(f => (f * 512) / SR);
  const used = new Set(); let hits = 0;
  for (const b of beats) { const i = times.findIndex((t, k) => !used.has(k) && Math.abs(t - b) <= 0.07); if (i >= 0) { used.add(i); hits++; } }
  const p = hits / beats.length, r = hits / times.length, f = (2 * p * r) / (p + r);
  assert.ok(f >= 0.9, `F=${f.toFixed(3)} beats=${beats.length} clicks=${times.length}`);
});

test('onsets are detected at each click', () => {
  const { y, times } = clicks(100, 6);
  const on = onsetTimes(onsetStrength(y, SR), SR);
  for (const t of times.slice(1)) assert.ok(on.some(o => Math.abs(o - t) < 0.07), `no onset near ${t}`);
});

test('silence of no signal gives no beats, no tempo error', () => {
  const y = new Float32Array(SR * 3);
  const env = onsetStrength(y, SR);
  assert.deepEqual(trackBeats(env, SR, { bpm: 120 }), []);
  assert.deepEqual(nonsilentIntervals(y, SR), []);
});

test('narration pauses are found between phrases', () => {
  const y = concat(tone(1), new Float32Array(Math.round(0.6 * SR)), tone(1.2), new Float32Array(Math.round(0.1 * SR)), tone(0.5));
  const loud = nonsilentIntervals(y, SR, { topDb: 0, refDb: -45 });
  // The 93 ms analysis window bridges the 0.1 s gap, as librosa's does.
  assert.equal(loud.length, 2);
  const gaps = pauses(loud, 0.25);
  assert.equal(gaps.length, 1);
  assert.ok(Math.abs(gaps[0].mid - 1.3) < 0.08, `pause mid ${gaps[0].mid}`);
});

test('frame envelope has one value per video frame and follows loudness', () => {
  const y = concat(new Float32Array(SR), tone(1, 440, 0.8));
  const env = frameEnvelope(y, SR, 30);
  assert.equal(env.length, 60);
  assert.ok(env[10] === 0 && env[50] > 0.8);
});

test('snapToBeat moves only within tolerance', () => {
  assert.equal(snapToBeat(1.04, [0.5, 1, 1.5]), 1);
  assert.equal(snapToBeat(1.3, [0.5, 1, 1.5]), 1.3);
});

test('analyzeAudio is deterministic and JSON-stable', () => {
  const { y } = clicks(120, 8);
  const a = JSON.stringify(analyzeAudio(y, SR)), b = JSON.stringify(analyzeAudio(y, SR));
  assert.equal(a, b);
  const parsed = JSON.parse(a);
  assert.equal(parsed.kind, 'music'); assert.equal(parsed.envelope.length, 240); assert.ok(parsed.beats.length >= 12);
  const speech = analyzeAudio(concat(tone(1), new Float32Array(SR / 2), tone(1)), SR, { kind: 'speech' });
  assert.equal(speech.pauses.length, 1); assert.equal(speech.tempo, undefined);
});
