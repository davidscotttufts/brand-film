// The interactive player: the film as a page you can present from, browse by
// chapter and open details in, offline, from a folder.
//
//   npm run player                 # out/<basename>.player/index.html, after npm run render
//   npm run player -- --no-audio   # without the film's sound
//   npm run player -- --gpu        # 3D simulations' posters drawn by the graphics card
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
// A simulation scene (GFX.sim) is live here: "Take control" (T) hands it to the
// viewer, full window, and Esc gives the film back at the moment they left. A
// browser that cannot draw WebGL sees each shot's poster, taken by this script.
//
// Chapters and details come from the scene (references/motion.md):
//   window.CHAPTERS = [{ at: 0, title: 'The problem' }, …]
//   window.BRANCHES = [{ id: 'pricing', label: 'See the pricing', from: [14, 21], d: 8 }]
//   window.renderBranch = (id, t) => { … }   // draws a detail; the rendered MP4 never shows it
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import { ensureSims, hasSims } from './lib/sim/build.mjs';
import { privateUse } from './lib/sim/private.mjs';
import { openStage } from './lib/stage.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const film = JSON.parse(readFileSync(join(here, 'film.json'), 'utf8'));
const base = film.basename ?? 'film';
const out = join(here, 'out', `${base}.player`);
const shape = (film.aspects?.[0] ?? '16:9').replace(':', 'x');
const query = `?t=0${shape === '16x9' ? '' : `&aspect=${shape}`}`; // the film's own shape, drawn at t=0 with its own loop off
const noAudio = process.argv.includes('--no-audio');

const scene = readFileSync(join(here, film.scene ?? 'scene.html'), 'utf8');
if (!scene.includes('lib/motion.js')) { console.error('[player] the scene does not load lib/motion.js: add <script src="lib/motion.js"></script> after lib/gfx.js'); process.exit(1); }

const privacy = privateUse(here, film);
if (privacy.problems.length) { for (const p of privacy.problems) console.error(`[player] FAIL ${p}`); process.exit(1); }
const sims = hasSims(here);
if (sims) try { await ensureSims(here, { log: (m) => console.log(`[sim] ${m}`) }); } catch (e) { console.error(`[player] FAIL ${e.message}`); process.exit(1); }

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
// Never the client's own files (assets/private/), and not the builder's sources.
const left = (p) => ['assets/private', 'lib/sim'].includes(relative(here, p).replaceAll('\\', '/'));
for (const f of ['lib', 'assets', 'clips', 'brand-tokens.css', 'beats.js', ...(sims ? ['sim/build'] : [])]) if (existsSync(join(here, f))) cpSync(join(here, f), join(out, f), { recursive: true, filter: (p) => !left(p) && (!/\.(mjs|py)$/.test(p)) });

// One poster for each shot of each simulation: what a browser without WebGL shows.
let head = '';
if (sims) {
  const { chromium } = await import('playwright-core');
  const { browser, page } = await openStage({ chromium, scene: join(here, film.scene ?? 'scene.html'), aspect: film.aspects?.[0] ?? '16:9' });
  mkdirSync(join(out, 'sim/posters'), { recursive: true });
  const shots = await page.evaluate(() => (window.SIMS ?? []).flatMap((p) => p.plan.map((s) => ({ key: `${p.index}:${s.index}`, t: (s.start + s.end) / 2, sim: p.index })))), posters = {};
  for (const s of shots) {
    const r = await page.evaluate(({ t, sim }) => {
      window.render(t);
      const p = window.SIMS[sim], c = p.stage.renderer.domElement, to = document.createElement('canvas');
      const k = Math.min(1, 1600 / c.width); to.width = Math.round(c.width * k); to.height = Math.round(c.height * k);
      to.getContext('2d').drawImage(c, 0, 0, to.width, to.height);
      return { src: to.toDataURL('image/jpeg', 0.82), kpis: p.stage.kpis() };
    }, s);
    const name = `sim/posters/${s.key.replace(':', '-')}.jpg`;
    writeFileSync(join(out, name), Buffer.from(r.src.split(',')[1], 'base64'));
    posters[s.key] = { src: name, kpis: r.kpis };
  }
  await browser.close();
  head = `<script>window.SIM_LIVE = true; window.SIM_POSTERS = ${JSON.stringify(posters).replace(/</g, '\\u003c')};</script>\n`;
  console.log(`[player] ${shots.length} simulation poster(s)`);
}
if (film.visibility === 'private') console.warn('[player] this film is private: the folder carries the client\'s models. Send it only to people who may have them');

// The scene, started at t=0 (its own loop off), then handed to the player.
let audio = null;
const mp4 = join(here, 'out', `${base}.mp4`);
if (!noAudio && existsSync(mp4)) {
  const ffmpegPath = (await import('ffmpeg-static')).default;
  const r = spawnSync(ffmpegPath, ['-v', 'error', '-y', '-i', mp4, '-vn', '-c:a', 'copy', join(out, 'film.m4a')]);
  if (r.status === 0) audio = 'film.m4a'; else console.warn('[player] the MP4 has no sound to take; the player is silent');
} else if (!noAudio) console.warn(`[player] no out/${base}.mp4 yet (npm run render): the player is silent`);

const boot = `<script>\n// The player: npm run player. The scene drew t=0 (its ?t=0 start); GFX.player takes the clock from here.\nGFX.player(${JSON.stringify({ audio })});\n</script>\n</body>`;
writeFileSync(join(out, 'player.html'), scene.replace(/<\/body>/i, () => boot).replace(/<head[^>]*>/i, (m) => `${m}\n${head}`));
writeFileSync(join(out, 'index.html'), `<!doctype html><meta charset="utf-8"><title>${base}</title>\n<script>location.replace('player.html${query}' + location.hash);</script>\n<p><a href="player.html${query}">Open the film</a></p>\n`);
console.log(`[player] ${out}/index.html${audio ? ' (with the film’s sound)' : ''}`);
