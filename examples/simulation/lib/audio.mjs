/**
 * Audio analysis for motion on the music and the voice (npm run beats).
 *
 * Input: mono float samples (beats.mjs decodes with the film's ffmpeg-static:
 * `-ac 1 -ar 22050 -f f32le`). Output: plain numbers (beats, onsets, pauses
 * and a loudness value per video frame), written to beats.js before the
 * render, so the scene reads them by time and never touches audio itself.
 *
 * Port of parts of librosa 1.0.1 (https://github.com/librosa/librosa), ISC licence:
 *   Copyright (c) 2013--2026, librosa development team.
 *   Permission to use, copy, modify, and/or distribute this software for any
 *   purpose with or without fee is hereby granted, provided that the above
 *   copyright notice and this permission notice appear in all copies.
 *   (Full text in ATTRIBUTION.md of the brand-film repository.)
 * Ported: core/spectrum.py stft (centred, constant padding, periodic Hann),
 * filters.mel (Slaney), core/convert power_to_db / hz_to_mel / mel_to_hz,
 * onset.py onset_strength (mean aggregation, lag 1) and onset_detect,
 * util.peak_pick, feature/rhythm.py tempogram and tempo (log-normal prior),
 * beat.py beat_track (Ellis 2007 dynamic programme, last-beat selection,
 * backtrack and trim), feature/spectral.py rms, effects.py
 * _signal_to_frame_nonsilent and split.
 *
 * Results agree with librosa within tolerance, not bit for bit: librosa
 * computes in float32 with a different FFT summation order. The tests check
 * behaviour on synthetic signals (a click track's tempo and beats, the pauses
 * in a gated tone).
 */

// ── FFT (iterative radix-2, in place) ───────────────────────────────────────
function fftInPlace(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}
const isPow2 = n => n > 0 && (n & (n - 1)) === 0;
/** Periodic Hann window (scipy get_window('hann', n, fftbins=True)), as librosa uses. */
export const hannPeriodic = n => Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));

/** |STFT|² frames, centred with zero ("constant") padding. Returns bins × frames. */
export function powerSpectrogram(y, { nFft = 2048, hop = 512 } = {}) {
  if (!isPow2(nFft)) throw Error('nFft must be a power of two.');
  const pad = nFft >> 1, frames = 1 + Math.floor(y.length / hop), bins = nFft / 2 + 1, win = hannPeriodic(nFft);
  const S = Array.from({ length: bins }, () => new Float64Array(frames));
  const re = new Float64Array(nFft), im = new Float64Array(nFft);
  for (let f = 0; f < frames; f++) {
    const start = f * hop - pad;
    for (let i = 0; i < nFft; i++) { const k = start + i; re[i] = k >= 0 && k < y.length ? y[k] * win[i] : 0; im[i] = 0; }
    fftInPlace(re, im);
    for (let b = 0; b < bins; b++) S[b][f] = re[b] * re[b] + im[b] * im[b];
  }
  return S;
}

// ── Mel scale (Slaney, librosa htk=False) ───────────────────────────────────
const F_SP = 200 / 3, MIN_LOG_HZ = 1000, MIN_LOG_MEL = MIN_LOG_HZ / F_SP, LOGSTEP = Math.log(6.4) / 27;
export const hzToMel = f => (f >= MIN_LOG_HZ ? MIN_LOG_MEL + Math.log(f / MIN_LOG_HZ) / LOGSTEP : f / F_SP);
export const melToHz = m => (m >= MIN_LOG_MEL ? MIN_LOG_HZ * Math.exp(LOGSTEP * (m - MIN_LOG_MEL)) : F_SP * m);
/** Slaney-normalised triangular mel filters: nMels × (nFft/2+1). */
export function melFilterbank(sr, nFft, nMels = 128, fmin = 0, fmax = sr / 2) {
  const bins = nFft / 2 + 1, fftFreqs = Float64Array.from({ length: bins }, (_, i) => (i * sr) / nFft);
  const mMin = hzToMel(fmin), mMax = hzToMel(fmax);
  const melF = Float64Array.from({ length: nMels + 2 }, (_, i) => melToHz(mMin + ((mMax - mMin) * i) / (nMels + 1)));
  return Array.from({ length: nMels }, (_, m) => {
    const w = new Float64Array(bins), lo = melF[m], c = melF[m + 1], hi = melF[m + 2], enorm = 2 / (hi - lo);
    for (let k = 0; k < bins; k++) {
      const lower = (fftFreqs[k] - lo) / (c - lo), upper = (hi - fftFreqs[k]) / (hi - c);
      w[k] = Math.max(0, Math.min(lower, upper)) * enorm;
    }
    return w;
  });
}
/** 10·log10(max(amin, S)) − 10·log10(ref), floored at max − topDb (librosa power_to_db). */
export function powerToDb(values, { ref = 1, amin = 1e-10, topDb = 80 } = {}) {
  const out = Float64Array.from(values, v => 10 * Math.log10(Math.max(amin, v)) - 10 * Math.log10(Math.max(amin, ref)));
  if (topDb != null) { let max = -Infinity; for (const v of out) if (v > max) max = v; for (let i = 0; i < out.length; i++) out[i] = Math.max(out[i], max - topDb); }
  return out;
}

// ── Onsets ──────────────────────────────────────────────────────────────────
/**
 * Spectral-flux onset strength per hop (librosa onset_strength defaults:
 * 128 mel bands, power_to_db with a global 80 dB floor, lag 1, mean over bands,
 * front-padded by lag + nFft/(2·hop) frames so index i is time i·hop/sr).
 */
export function onsetStrength(y, sr, { nFft = 2048, hop = 512, nMels = 128 } = {}) {
  const S = powerSpectrogram(y, { nFft, hop }), fb = melFilterbank(sr, nFft, nMels), frames = S[0].length;
  const mel = new Float64Array(nMels * frames);
  for (let m = 0; m < nMels; m++) for (let f = 0; f < frames; f++) { let s = 0; const w = fb[m]; for (let b = 0; b < w.length; b++) if (w[b]) s += w[b] * S[b][f]; mel[m * frames + f] = s; }
  const db = powerToDb(mel);
  const flux = new Float64Array(frames), padFrames = 1 + Math.floor(nFft / (2 * hop));
  for (let f = 1; f < frames; f++) {
    let s = 0; for (let m = 0; m < nMels; m++) s += Math.max(0, db[m * frames + f] - db[m * frames + f - 1]);
    const at = f - 1 + padFrames; if (at < frames) flux[at] = s / nMels;
  }
  return flux;
}

/** Greedy peak picking (librosa util.peak_pick). Returns frame indices. */
export function peakPick(x, preMax, postMax, preAvg, postAvg, delta, wait) {
  const peaks = []; let last = -Infinity;
  for (let n = 0; n < x.length; n++) {
    let mx = -Infinity; for (let k = Math.max(0, n - preMax); k < Math.min(x.length, n + postMax); k++) if (x[k] > mx) mx = x[k];
    if (x[n] !== mx) continue;
    let sum = 0, cnt = 0; for (let k = Math.max(0, n - preAvg); k < Math.min(x.length, n + postAvg); k++) { sum += x[k]; cnt++; }
    if (x[n] < sum / cnt + delta) continue;
    if (n - last > wait) { peaks.push(n); last = n; }
  }
  return peaks;
}
/** Onset times in seconds (librosa onset_detect defaults: normalised envelope, delta 0.07, 30 ms wait). */
export function onsetTimes(env, sr, hop = 512) {
  let min = Infinity, max = -Infinity; for (const v of env) { if (v < min) min = v; if (v > max) max = v; }
  if (!(max - min > 0)) return [];
  const x = Float64Array.from(env, v => (v - min) / (max - min)), fr = sr / hop;
  const frames = peakPick(x, Math.floor(0.03 * fr), Math.floor(0 * fr) + 1, Math.floor(0.1 * fr), Math.floor(0.1 * fr) + 1, 0.07, Math.floor(0.03 * fr));
  return frames.map(f => (f * hop) / sr);
}

// ── Tempo ───────────────────────────────────────────────────────────────────
/**
 * Global tempo in BPM: mean autocorrelation tempogram (8 s Hann window, linear-ramp
 * centre padding, each frame normalised by its peak) weighted by a log-normal
 * prior around `startBpm` (librosa feature.tempo with std_bpm 1, max 320 BPM).
 */
export function estimateTempo(env, sr, { hop = 512, startBpm = 120, stdBpm = 1, acSize = 8, maxTempo = 320 } = {}) {
  const win = Math.round((acSize * sr) / hop), half = win >> 1, n = env.length;
  if (!n) return 0;
  // np.pad(mode='linear_ramp', end_values=0): ramps from 0 to the edge value.
  const padded = new Float64Array(n + 2 * half);
  for (let i = 0; i < half; i++) { padded[i] = (env[0] * i) / half; padded[n + 2 * half - 1 - i] = (env[n - 1] * i) / half; }
  padded.set(env, half);
  const w = hannPeriodic(win), size = 1 << Math.ceil(Math.log2(2 * win - 1)), acc = new Float64Array(win);
  const re = new Float64Array(size), im = new Float64Array(size);
  for (let t = 0; t < n; t++) {
    re.fill(0); im.fill(0);
    for (let i = 0; i < win; i++) re[i] = padded[t + i] * w[i];
    fftInPlace(re, im);
    for (let i = 0; i < size; i++) { re[i] = re[i] * re[i] + im[i] * im[i]; im[i] = 0; }
    fftInPlace(re, im); // real, even spectrum: the forward transform equals size × the inverse
    let peak = 0; for (let l = 0; l < win; l++) peak = Math.max(peak, Math.abs(re[l]));
    if (peak > 0) for (let l = 0; l < win; l++) acc[l] += re[l] / peak;
  }
  let best = -Infinity, bestLag = 0;
  for (let l = 1; l < win; l++) {
    const bpm = (60 * sr) / (hop * l);
    if (bpm >= maxTempo) continue;
    const score = Math.log1p(1e6 * (acc[l] / n)) - 0.5 * ((Math.log2(bpm) - Math.log2(startBpm)) / stdBpm) ** 2;
    if (score > best) { best = score; bestLag = l; }
  }
  if (!bestLag) return 0;
  // Beyond librosa: refine the integer lag with a parabola through the
  // autocorrelation peak. At 43 frames/s, 120 BPM sits between lags 21 and 22
  // (123.0 and 117.5 BPM); a beat grid built on either drifts a full beat
  // within ~20 s of music.
  let lag = bestLag;
  if (bestLag > 1 && bestLag < win - 1) {
    const a = acc[bestLag - 1], b = acc[bestLag], c = acc[bestLag + 1], den = a - 2 * b + c;
    if (den < 0) { const off = (0.5 * (a - c)) / den; if (Math.abs(off) < 1) lag = bestLag + off; }
  }
  return (60 * sr) / (hop * lag);
}

// ── Beats (Ellis 2007, librosa beat_track) ──────────────────────────────────
/** Beat frame indices from an onset envelope at a given tempo. */
export function trackBeats(env, sr, { hop = 512, bpm, tightness = 100, trim = true } = {}) {
  const N = env.length;
  if (!N || !(bpm > 0)) return [];
  let mean = 0; for (const v of env) mean += v; mean /= N;
  let varSum = 0; for (const v of env) varSum += (v - mean) ** 2;
  const std = N > 1 ? Math.sqrt(varSum / (N - 1)) : 0;
  if (!(std > 0)) return [];
  const onsets = Float64Array.from(env, v => v / (std + Number.EPSILON));
  const fpb = Math.round((sr / hop) * 60 / bpm);
  // Local score: onsets convolved ('same') with a Gaussian of width fpb/32.
  const K = 2 * fpb + 1, win = Float64Array.from({ length: K }, (_, k) => Math.exp(-0.5 * (((k - fpb) * 32) / fpb) ** 2));
  const local = new Float64Array(N);
  for (let i = 0; i < N; i++) { let s = 0; for (let k = 0; k < K; k++) { const j = i + fpb - k; if (j >= 0 && j < N) s += win[k] * onsets[j]; } local[i] = s; }
  // Dynamic programme.
  let lmax = -Infinity; for (const v of local) if (v > lmax) lmax = v;
  const thresh = 0.01 * lmax, back = new Int32Array(N), cum = new Float64Array(N), logFpb = Math.log(fpb);
  let first = true;
  for (let i = 0; i < N; i++) {
    let bestScore = -Infinity, loc = -1;
    for (let l = i - Math.round(fpb / 2); l > Math.trunc(i - 2 * fpb - 1); l--) {
      if (l < 0) break;
      const score = cum[l] - tightness * (Math.log(i - l) - logFpb) ** 2;
      if (score > bestScore) { bestScore = score; loc = l; }
    }
    cum[i] = loc >= 0 ? local[i] + bestScore : local[i];
    if (first && local[i] < thresh) back[i] = -1; else { back[i] = loc; first = false; }
  }
  // Last beat: the last local maximum of the cumulative score above half the median peak.
  const isMax = i => cum[i] > (i > 0 ? cum[i - 1] : cum[i]) && cum[i] >= (i < N - 1 ? cum[i + 1] : cum[i]);
  const peaks = []; for (let i = 0; i < N; i++) if (isMax(i)) peaks.push(cum[i]);
  peaks.sort((a, b) => a - b);
  const median = peaks.length ? (peaks.length % 2 ? peaks[(peaks.length - 1) / 2] : (peaks[peaks.length / 2 - 1] + peaks[peaks.length / 2]) / 2) : 0;
  let tail = N - 1; for (let n = N - 1; n >= 0; n--) if (isMax(n) && cum[n] >= 0.5 * median) { tail = n; break; }
  const beats = new Uint8Array(N);
  for (let n = tail; n >= 0; n = back[n]) beats[n] = 1;
  // Trim weak leading and trailing beats.
  if (trim) {
    const idx = []; for (let i = 0; i < N; i++) if (beats[i]) idx.push(i);
    const h = [0, 0.5, 1, 0.5, 0], vals = idx.map(i => local[i]);
    let sq = 0; for (let i = 0; i < vals.length; i++) { let s = 0; for (let k = 0; k < 5; k++) { const j = i + 2 - k; if (j >= 0 && j < vals.length) s += h[k] * vals[j]; } sq += s * s; }
    const threshold = vals.length ? 0.5 * Math.sqrt(sq / vals.length) : 0;
    for (let n = 0; n < N && local[n] <= threshold; n++) beats[n] = 0;
    for (let n = N - 1; n >= 0 && local[n] <= threshold; n--) beats[n] = 0;
  }
  const out = []; for (let i = 0; i < N; i++) if (beats[i]) out.push(i);
  return out;
}

// ── Energy and silence ─────────────────────────────────────────────────────
/** RMS per hop, centred with zero padding (librosa feature.rms). */
export function rms(y, { frameLength = 2048, hop = 512 } = {}) {
  const pad = frameLength >> 1, frames = 1 + Math.floor(y.length / hop), out = new Float64Array(frames);
  for (let f = 0; f < frames; f++) {
    let s = 0; const start = f * hop - pad;
    for (let i = 0; i < frameLength; i++) { const k = start + i; if (k >= 0 && k < y.length) s += y[k] * y[k]; }
    out[f] = Math.sqrt(s / frameLength);
  }
  return out;
}

/**
 * Non-silent [startSeconds, endSeconds] intervals (librosa effects.split).
 * `refDb: 'max'` is librosa's default (relative to the loudest frame). For
 * narration prefer an absolute reference, e.g. refDb: -60 dBFS with topDb 0,
 * so a uniformly quiet take is not reported as entirely "loud".
 */
export function nonsilentIntervals(y, sr, { topDb = 60, refDb = 'max', frameLength = 2048, hop = 512 } = {}) {
  const r = rms(y, { frameLength, hop }), power = Float64Array.from(r, v => v * v);
  let ref = 1;
  if (refDb === 'max') { ref = 0; for (const p of power) if (p > ref) ref = p; if (!ref) return []; }
  else ref = 10 ** (refDb / 10);
  const db = powerToDb(power, { ref, topDb: null });
  const loud = Array.from(db, v => v > -topDb);
  const out = []; let start = -1;
  for (let f = 0; f <= loud.length; f++) {
    if (f < loud.length && loud[f]) { if (start < 0) start = f; }
    else if (start >= 0) { out.push([Math.min(y.length, start * hop) / sr, Math.min(y.length, f * hop) / sr]); start = -1; }
  }
  return out;
}
/** Gaps between non-silent intervals at least `minSeconds` long: natural places to cut or hold. */
export function pauses(intervals, minSeconds = 0.25) {
  const out = [];
  for (let i = 1; i < intervals.length; i++) { const start = intervals[i - 1][1], end = intervals[i][0]; if (end - start >= minSeconds) out.push({ start, end, mid: (start + end) / 2 }); }
  return out;
}

/**
 * One loudness value (0–1) per video frame, for audio-reactive visuals.
 * Each frame averages the window centred on its own time, so frame k reads
 * the sound heard at k/fps. Values map −60…0 dBFS onto 0…1.
 */
export function frameEnvelope(y, sr, fps = 30, floorDb = -60) {
  const frames = Math.ceil((y.length / sr) * fps), half = Math.max(1, Math.round(sr / fps)), out = new Float64Array(frames);
  for (let f = 0; f < frames; f++) {
    const c = Math.round((f * sr) / fps); let s = 0, n = 0;
    for (let k = Math.max(0, c - half); k < Math.min(y.length, c + half); k++) { s += y[k] * y[k]; n++; }
    const db = n ? 10 * Math.log10(Math.max(1e-10, s / n)) : floorDb;
    out[f] = Math.max(0, Math.min(1, (db - floorDb) / -floorDb));
  }
  return out;
}

/**
 * Snap `seconds` to the nearest beat within `tolerance` seconds; otherwise
 * return it unchanged. Narration timing always wins: callers move a cut only
 * where the scene has slack (a hold or pad), never by stretching speech.
 */
export function snapToBeat(seconds, beats, tolerance = 0.15) {
  let best = seconds, dist = Infinity;
  for (const b of beats) { const d = Math.abs(b - seconds); if (d < dist) { dist = d; best = b; } }
  return dist <= tolerance ? best : seconds;
}

const round = (v, places = 3) => Math.round(v * 10 ** places) / 10 ** places;
/**
 * Full analysis for one track. `kind` picks what is computed: a music bed gets
 * tempo and beats; narration gets pauses. Every number is rounded so the JSON
 * is stable.
 */
export function analyzeAudio(y, sr, { fps = 30, kind = 'music', hop = 512, startBpm = 120, bpmOverride } = {}) {
  if (!(sr > 0) || !y || !y.length) throw Error('Audio analysis needs decoded samples and a sample rate.');
  const out = { version: 1, kind, sampleRate: sr, fps, durationSeconds: round(y.length / sr), envelope: Array.from(frameEnvelope(y, sr, fps), v => round(v, 3)) };
  if (kind === 'music') {
    const env = onsetStrength(y, sr, { hop });
    const bpm = bpmOverride > 0 ? bpmOverride : estimateTempo(env, sr, { hop, startBpm });
    out.tempo = round(bpm, 2);
    out.beats = trackBeats(env, sr, { hop, bpm }).map(f => round((f * hop) / sr));
    out.onsets = onsetTimes(env, sr, hop).map(t => round(t));
  } else {
    const loud = nonsilentIntervals(y, sr, { topDb: 0, refDb: -45 });
    out.speech = loud.map(([a, b]) => [round(a), round(b)]);
    out.pauses = pauses(loud).map(p => ({ start: round(p.start), end: round(p.end), mid: round(p.mid) }));
  }
  return out;
}
