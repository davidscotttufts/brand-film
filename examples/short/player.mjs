// The interactive player: the film as a page you can present from, browse by
// chapter and open details in, offline, from a folder.
//
//   npm run player                 # out/<basename>.player/index.html, after npm run render
//   npm run player -- --no-audio   # without the film's sound
//
// The folder holds the scene itself (not a video): scene.html as player.html's
// stage, lib/, assets/, the brand's tokens, clips and beats, and the film's
// sound taken from the rendered MP4. Open index.html in a browser; it needs no
// server and no network (the brand's web fonts excepted, when it uses them).
//
// Keys: Space plays; → and ← (or a clicker's PageDown and PageUp) go by chapter;
// 1–9 jump to a chapter; Enter opens the detail offered at that moment and Esc
// returns to the exact moment you left; B blacks the screen; C captions; M
// mute; F full screen; ? lists them. #<chapter-id> or #t=12.5 links to a moment.
//
// Chapters and details come from the scene (references/motion.md):
//   window.CHAPTERS = [{ at: 0, title: 'The problem' }, …]
//   window.BRANCHES = [{ id: 'pricing', label: 'See the pricing', from: [14, 21], d: 8 }]
//   window.renderBranch = (id, t) => { … }   // draws a detail; the rendered MP4 never shows it
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const film = JSON.parse(readFileSync(join(here, 'film.json'), 'utf8'));
const base = film.basename ?? 'film';
const out = join(here, 'out', `${base}.player`);
const shape = (film.aspects?.[0] ?? '16:9').replace(':', 'x');
const query = `?t=0${shape === '16x9' ? '' : `&aspect=${shape}`}`; // the film's own shape, drawn at t=0 with its own loop off
const noAudio = process.argv.includes('--no-audio');

const scene = readFileSync(join(here, film.scene ?? 'scene.html'), 'utf8');
if (!scene.includes('lib/motion.js')) { console.error('[player] the scene does not load lib/motion.js: add <script src="lib/motion.js"></script> after lib/gfx.js'); process.exit(1); }

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const f of ['lib', 'assets', 'clips', 'brand-tokens.css', 'beats.js']) if (existsSync(join(here, f))) cpSync(join(here, f), join(out, f), { recursive: true, filter: (p) => !/\.(mjs|py)$/.test(p) || p.endsWith('.js') });

// The scene, started at t=0 (its own loop off), then handed to the player.
let audio = null;
const mp4 = join(here, 'out', `${base}.mp4`);
if (!noAudio && existsSync(mp4)) {
  const ffmpegPath = (await import('ffmpeg-static')).default;
  const r = spawnSync(ffmpegPath, ['-v', 'error', '-y', '-i', mp4, '-vn', '-c:a', 'copy', join(out, 'film.m4a')]);
  if (r.status === 0) audio = 'film.m4a'; else console.warn('[player] the MP4 has no sound to take; the player is silent');
} else if (!noAudio) console.warn(`[player] no out/${base}.mp4 yet (npm run render): the player is silent`);

const boot = `<script>\n// The player: npm run player. The scene drew t=0 (its ?t=0 start); GFX.player takes the clock from here.\nGFX.player(${JSON.stringify({ audio })});\n</script>\n</body>`;
writeFileSync(join(out, 'player.html'), scene.replace(/<\/body>/i, boot));
writeFileSync(join(out, 'index.html'), `<!doctype html><meta charset="utf-8"><title>${base}</title>\n<script>location.replace('player.html${query}' + location.hash);</script>\n<p><a href="player.html${query}">Open the film</a></p>\n`);
console.log(`[player] ${out}/index.html${audio ? ' (with the film’s sound)' : ''}`);
