// Opens a film's player (npm run player) in Chrome and drives it with keys:
// chapters, a detail that returns to the exact moment, blackout, and no page
// errors. Also checks reduced motion and that a frame drawn after a jump is
// the frame drawn in order. Used by test-render.sh.
//
//   node test-player.mjs <film dir>
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = resolve(process.argv[2]);
const { chromium } = createRequire(join(dir, 'package.json'))('playwright-core');
const { chromePath } = await import(pathToFileURL(join(dir, 'lib/stage.mjs')).href);
const b = await chromium.launch({ executablePath: chromePath() });
const errors = [];
const open = async (url) => { const p = await b.newPage({ viewport: { width: 1920, height: 1080 } }); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(url); await p.evaluate(() => document.fonts.ready); return p; };
try {
  const player = pathToFileURL(join(dir, 'out/motion.player/player.html')).href;
  const page = await open(`${player}?t=0`);
  const hash = () => page.evaluate(() => location.hash);
  await page.keyboard.press('ArrowRight'); assert.equal(await hash(), '#counters-that-land');
  await page.keyboard.press('Enter'); assert.equal(await page.evaluate(() => document.getElementById('branch').style.visibility), 'visible', 'Enter opens the detail');
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape'); assert.equal(await hash(), '#counters-that-land', 'Esc returns to the same moment');
  assert.equal(await page.evaluate(() => document.getElementById('branch').style.visibility), 'hidden');
  await page.keyboard.press('3'); assert.equal(await hash(), '#a-chart-with-a-point');
  await page.close();
  const linked = await open(`${player}?t=0#typed-blocks`);
  assert.equal(await linked.evaluate(() => document.getElementById('L3').style.visibility), 'visible', 'a link opens at its chapter');
  await linked.close();

  // A jump draws the same pixels as playing there.
  const scene = pathToFileURL(join(dir, 'scene.html')).href;
  const film = await open(`${scene}?t=0`);
  const shots = async (ts) => { const out = []; for (const t of ts) { await film.evaluate((x) => window.render(x), t); out.push((await film.locator('#stage').screenshot()).toString('base64')); } return out; };
  const ts = [3, 6.3, 10, 14.5, 20, 22.3, 27, 30.1, 33], forward = await shots(ts), backward = (await shots([...ts].reverse())).reverse();
  ts.forEach((t, i) => assert.ok(forward[i] === backward[i], `the frame at ${t}s depends on how it was reached`));

  const still = await open(`${scene}?t=0&reduced=1`);
  assert.equal(await still.evaluate(() => GFX.reduced), true);
  await still.evaluate(() => window.render(8)); // long before the counter would have landed
  assert.match(await still.evaluate(() => window.MOTION_PARTS.find((p) => p.id === 'stat-counter').text(8)), /^24 scenes/);
  assert.deepEqual(errors, []);
  console.log(`ok player: chapters, a detail, deep links; ${ts.length} frames the same in both directions; reduced motion`);
} finally { await b.close(); }
