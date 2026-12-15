/**
 * Motion on the music and the voice: pure helpers over an audio analysis.
 *
 * `npm run beats` analyses the film's score and narration in Node (lib/audio.mjs)
 * and writes beats.js, which sets window.BEATS:
 *   { fps, music: { tempo, beats: [s], onsets: [s], envelope: [0–1 per frame], durationSeconds } | null,
 *     speech: { pauses: [{ start, end, mid }] } | null }
 * The scene never decodes audio: it reads these numbers by time, so every frame
 * is still a pure function of t. Each helper takes the analysis explicitly
 * (GFX.beat passes window.BEATS for you).
 *
 *   pulse(t)        1 on a beat, falling to 0 before the next: a logo that breathes with the music
 *   onBeat(t0)      the first beat at or after t0 (within `within`): an accent that waits for the beat
 *   snap(t)         the nearest beat within `tolerance`, else t
 *   level(t)        the music's loudness at t, 0–1, one value per frame: a meter or a glow
 *                   (with a --bpm grid and no score, a pulse on each beat instead)
 *   pauseAt(t)      the narration pause t falls in, if any: hold a picture on a breath
 *   planCuts(cuts)  cut times moved later onto a beat where the scene has slack, never earlier
 */
const finite = (v, d = 0) => (Number.isFinite(v) ? v : d);
const clamp01 = (v) => Math.min(1, Math.max(0, v));

/** Index of the last element of sorted `list` that is ≤ t, or -1. */
function lastAtOrBefore(list, t) {
  let lo = 0, hi = list.length - 1, best = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (list[mid] <= t + 1e-9) { best = mid; lo = mid + 1; } else hi = mid - 1; }
  return best;
}
const beatsOf = (a) => (Array.isArray(a) ? a : a?.music?.beats ?? []);

/** The last beat at or before t, or null. */
export function prev(t, analysis) { const b = beatsOf(analysis), i = lastAtOrBefore(b, t); return i < 0 ? null : b[i]; }
/** The first beat after t, or null. */
export function next(t, analysis) { const b = beatsOf(analysis), i = lastAtOrBefore(b, t); return b[i + 1] ?? null; }

/**
 * 1 on a beat, falling to 0 over `decay` seconds (and always by the next beat):
 * (1 − k)² with k the fraction of the decay gone. 0 before the first beat.
 */
export function pulse(t, analysis, { decay = 0.3 } = {}) {
  const b = beatsOf(analysis), i = lastAtOrBefore(b, t);
  if (i < 0) return 0;
  const span = Math.min(Math.max(0.02, finite(decay, 0.3)), b[i + 1] !== undefined ? b[i + 1] - b[i] : Infinity);
  const k = (t - b[i]) / span;
  return k >= 1 ? 0 : (1 - k) ** 2;
}

/** The first beat at or after t0, if one comes within `within` seconds; otherwise t0. */
export function onBeat(t0, analysis, { within = 0.6 } = {}) {
  const b = beatsOf(analysis), i = lastAtOrBefore(b, t0 - 1e-6), cand = b[i + 1];
  return cand !== undefined && cand - t0 <= within + 1e-9 ? cand : t0;
}

/** The nearest beat to t if it is within `tolerance` seconds, else t. */
export function snap(t, analysis, { tolerance = 0.15 } = {}) {
  const b = beatsOf(analysis); let best = t, d = tolerance + 1e-9;
  for (const x of b) { const e = Math.abs(x - t); if (e < d) { d = e; best = x; } if (x > t + tolerance) break; }
  return best;
}

/** The music's loudness at t, 0–1 (the frame's envelope value), 0 outside the analysis. */
export function level(t, analysis) {
  const m = analysis?.music, fps = finite(analysis?.fps, 30);
  // A beat grid with no recorded score (npm run beats -- --bpm) has no loudness: use the pulse, so a meter still moves on the beat.
  if (!m?.envelope?.length) return m?.beats?.length ? 0.15 + 0.85 * pulse(t, analysis, { decay: 0.45 }) : 0;
  const i = Math.floor(t * fps + 1e-6);
  return i < 0 || i >= m.envelope.length ? 0 : clamp01(m.envelope[i]);
}

/** The narration pause that contains t, or null. */
export function pauseAt(t, analysis) {
  for (const p of analysis?.speech?.pauses ?? []) if (t >= p.start && t < p.end) return p;
  return null;
}

/**
 * Moves cuts onto the music where a scene has room.
 * cuts: [{ at, earliest?, latest? }] in film seconds. `earliest` is the floor
 * (the line has ended and the picture has been readable long enough); `latest`
 * is the ceiling (the next line starts). A cut moves LATER to the first beat in
 * [max(at, earliest), latest]; when none is there it stays. Speech is never
 * stretched or clipped, because the window comes from the narration. Returns
 * [{ from, to, moved, reason }], one per cut, in order.
 */
export function planCuts(cuts, analysis, { tolerance = 0 } = {}) {
  const b = beatsOf(analysis);
  return cuts.map((c) => {
    const from = finite(c.at), lo = Math.max(from, finite(c.earliest, from)) - tolerance, hi = finite(c.latest, from);
    if (!b.length) return { from, to: from, moved: false, reason: 'no beats in the analysis' };
    if (hi < lo) return { from, to: from, moved: false, reason: 'no slack: the next line starts before the cut may move' };
    const beat = b.find((x) => x >= lo - 1e-9 && x <= hi + 1e-9);
    if (beat === undefined) return { from, to: from, moved: false, reason: `no beat between ${lo.toFixed(2)} s and ${hi.toFixed(2)} s` };
    return { from, to: beat, moved: Math.abs(beat - from) > 1e-6, reason: beat === from ? 'already on a beat' : `moved ${(beat - from).toFixed(2)} s onto the beat at ${beat.toFixed(2)} s` };
  });
}

/** Checks an analysis object (window.BEATS); returns it. */
export function checkedAnalysis(a) {
  if (!a || typeof a !== 'object') throw new Error('no beat analysis: run npm run beats and load beats.js before lib/motion.js');
  const b = a.music?.beats ?? [];
  for (let i = 1; i < b.length; i++) if (!(b[i] > b[i - 1])) throw new Error('beats must increase');
  if (a.music?.envelope && !(finite(a.fps) > 0)) throw new Error('an envelope needs the analysis fps');
  return a;
}
