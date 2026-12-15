// Analyses the film's sound for motion on the music and the voice, and writes
// beats.js, which the scene loads before lib/motion.js:
//   <script src="beats.js"></script>
// GFX.beat then reads it: pulse(t) on the beats, level(t) the music's loudness,
// onBeat(t) the next beat for an accent, pauseAt(t) the narrator's breaths, and
// planCuts() to move cuts onto the music where a scene has room.
//
//   npm run beats                   # the score (music/manifest.json) and the narration takes
//   npm run beats -- --music my.wav # analyse another track as the score
//   npm run beats -- --bpm 96       # a steady grid at 96 BPM when the film has no score
//   npm run beats -- --bpm 96 --offset 0.4   # …starting at 0.4 s
//
// Run it again whenever the score or a take changes. Analysis is local and deterministic: the same
// audio always gives the same numbers.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { analyzeAudio } from './lib/audio.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const SR = 22050, MAX_SECONDS = 900;
const opt = (flag) => { const i = process.argv.indexOf(flag); return i > -1 ? process.argv[i + 1] : null; };
const round = (v) => Math.round(v * 1000) / 1000;
const html = readFileSync(join(here, 'scene.html'), 'utf8');
const DURATION = Number(/const DURATION = ([\d.]+)/.exec(html)?.[1]);
const FPS = Number(/const FPS = (\d+)/.exec(html)?.[1] ?? 30);

const ffmpegPath = (await import('ffmpeg-static')).default;
/** Mono float samples of a local audio file, decoded by ffmpeg. */
function decode(file) {
  const r = spawnSync(ffmpegPath, ['-v', 'error', '-nostdin', '-i', file, '-t', String(MAX_SECONDS), '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: MAX_SECONDS * SR * 4 + 1024 });
  if (r.status !== 0) { console.error(`[beats] ffmpeg could not decode ${file}: ${String(r.stderr).trim().split('\n')[0]}`); process.exit(1); }
  const buf = r.stdout;
  return new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 4));
}

// The score: --music, else music/manifest.json, else a --bpm grid, else none.
let music = null;
const bpm = opt('--bpm') ? Number(opt('--bpm')) : null;
const musicFile = opt('--music') ?? (() => {
  const m = join(here, 'music', 'manifest.json');
  if (!existsSync(m)) return null;
  const f = JSON.parse(readFileSync(m, 'utf8')).file;
  return f && existsSync(join(here, f)) ? f : null;
})();
if (musicFile) {
  const a = analyzeAudio(decode(join(here, musicFile)), SR, { fps: FPS, kind: 'music', bpmOverride: bpm ?? undefined });
  music = { source: musicFile, tempo: a.tempo, beats: a.beats, onsets: a.onsets, envelope: a.envelope, durationSeconds: a.durationSeconds };
  console.log(`[beats] ${musicFile}: ${a.tempo} BPM, ${a.beats.length} beats, ${a.onsets.length} onsets`);
} else if (bpm) {
  if (!(bpm >= 40 && bpm <= 240)) { console.error('[beats] --bpm must be between 40 and 240'); process.exit(2); }
  const offset = Number(opt('--offset') ?? 0), step = 60 / bpm, beats = [];
  for (let t = offset; t < DURATION; t += step) beats.push(round(t));
  music = { source: `grid ${bpm} BPM`, tempo: bpm, beats, onsets: [], envelope: null, durationSeconds: DURATION };
  console.log(`[beats] no score: a ${bpm} BPM grid, ${beats.length} beats`);
} else console.log('[beats] no score (music/manifest.json) and no --bpm: no beats, only the narration');

// The narration: the pauses inside each take, and the gaps between takes.
let speech = null;
const nm = join(here, 'narration', 'manifest.json');
if (existsSync(nm)) {
  const takes = JSON.parse(readFileSync(nm, 'utf8')).takes.filter((k) => existsSync(join(here, k.file))).sort((a, b) => a.at - b.at);
  const pauses = [];
  for (const [i, k] of takes.entries()) {
    const a = analyzeAudio(decode(join(here, k.file)), SR, { fps: FPS, kind: 'speech' });
    for (const p of a.pauses) pauses.push({ start: round(k.at + p.start), end: round(k.at + p.end), mid: round(k.at + p.mid), take: k.id });
    const end = k.at + (k.duration ?? a.durationSeconds), next = takes[i + 1]?.at ?? DURATION;
    if (next - end >= 0.25) pauses.push({ start: round(end), end: round(next), mid: round((end + next) / 2), between: [k.id, takes[i + 1]?.id ?? 'end'] });
  }
  speech = { takes: takes.map((k) => ({ id: k.id, at: k.at, until: round(k.at + (k.duration ?? 0)) })), pauses: pauses.sort((a, b) => a.start - b.start) };
  console.log(`[beats] narration: ${takes.length} takes, ${pauses.length} pauses`);
}

const out = { version: 1, fps: FPS, durationSeconds: DURATION, music, speech };
writeFileSync(join(here, 'beats.js'), `// Written by npm run beats: the film's beats, loudness and pauses, for GFX.beat. Do not edit.\nwindow.BEATS = ${JSON.stringify(out)};\n`);
console.log(`[beats] wrote beats.js (${(statSync(join(here, 'beats.js')).size / 1024).toFixed(0)} KB)`);
