// The motion library's tools: the catalog, a contact sheet of every part in
// this brand, and the checks a film with motion should pass before review.
//
//   npm run motion -- list                     # every scene and transition, one line each
//   npm run motion -- info stat-counter        # its params and an example
//   npm run motion -- sheet [ids…]             # preview/motion-sheet.png: each part in this brand
//   npm run motion -- reel                     # preview/motion-reel.html: every part, playing, in a browser
//   npm run motion -- reading                  # is every on-screen text up long enough to read?
//   npm run motion -- perf [--budget 33]       # does render(t) keep up with live playback?
//   npm run motion -- cues                     # sound effects: inside the film, not piled up, not on words
//   npm run motion -- retention <file.csv>     # a published film's retention curve, by chapter
//   npm run motion -- save <name> <spec.json> ["note"]   # keep a part in the brand's scene library
//   npm run motion -- library | insert <name>  # list the library; print an entry as scene code
//
// Reading, perf and cues open the scene in Chrome, like npm run preview, in the
// film's own shape (--aspect 9:16 for another).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import vm from 'node:vm';
import { chromePath, openStage } from './lib/stage.mjs';
import { parseRetention, mapRetention } from './lib/retention.mjs';
import { EMPTY, saveEntry, insertEntry } from './lib/library.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const film = JSON.parse(readFileSync(join(here, 'film.json'), 'utf8'));
const [cmd = 'list', ...rest] = process.argv.slice(2);
const opt = (flag, d) => { const i = rest.indexOf(flag); return i > -1 ? rest[i + 1] : d; };
const args = rest.filter((a, i) => !a.startsWith('--') && !rest[i - 1]?.startsWith('--'));
const fail = (msg) => { console.error(`[motion] ${msg}`); process.exit(1); };

/** The catalog, from lib/motion.js run outside a browser. */
function catalog() {
  const ctx = { console, structuredClone };
  vm.runInNewContext(readFileSync(join(here, 'lib', 'gfx.js'), 'utf8'), ctx);
  vm.runInNewContext(readFileSync(join(here, 'lib', 'motion.js'), 'utf8'), ctx);
  const G = ctx.GFX;
  return { G, scenes: G.scene.ids.map(G.scene.info), transitions: G.transition.ids.map(G.transition.info) };
}

/** A page that mounts parts in a grid, in this brand: preview/motion-catalog.html. */
function catalogPage({ ids, play }) {
  const { scenes, transitions } = catalog();
  const pick = (x) => !ids.length || ids.includes(x.id);
  const parts = [...scenes.filter(pick), ...transitions.filter(pick)];
  if (!parts.length) fail(`no part called ${ids.join(', ')}: npm run motion -- list`);
  const cell = 'width:480px;height:270px;position:relative;overflow:hidden';
  const html = `<!doctype html><meta charset="utf-8"><title>Motion catalog</title>
<link rel="stylesheet" href="../brand-tokens.css">
<style>body{margin:0;padding:24px;background:var(--video-stage);color:var(--video-stage-text);font:400 14px/1.3 var(--video-font-label)}
.grid{display:grid;grid-template-columns:repeat(3,480px);gap:28px 24px}.cell{${cell};border-radius:6px}
.stage{background:var(--video-stage)}.card{background:var(--video-card)}.lab{margin:8px 0 0;color:var(--video-stage-muted)}.lab b{color:var(--video-stage-text);font-weight:500}
.layer{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font:600 44px var(--video-font-headline)}
.a{background:var(--video-stage);color:var(--video-stage-text)}.b{background:var(--video-card);color:var(--video-card-text)}</style>
<div class="grid">${parts.map((p, i) => `<div><div class="cell ${p.kind === 'scene' ? p.ground : 'stage'}" id="c${i}">${p.kind === 'transition' ? '<div class="layer a">A</div><div class="layer b">B</div>' : ''}</div><p class="lab"><b>${p.id}</b> · ${p.kind}${p.kind === 'scene' ? ` on the ${p.ground}` : ` ${p.seconds}s`}</p></div>`).join('')}</div>
<script src="../lib/gfx.js"></script><script src="../lib/motion.js"></script>
<script>
const PARTS = ${JSON.stringify(parts.map((p) => ({ id: p.id, kind: p.kind, example: p.example, seconds: p.seconds ?? 4 })))};
const renders = PARTS.map((p, i) => {
  const el = document.getElementById('c' + i);
  if (p.kind === 'scene') return GFX.scene(el, p.id, p.example, { at: 0, until: 1 });
  return GFX.transition(el.children[0], el.children[1], p.id, { at: 0, d: 1, params: p.example });
});
window.show = (k) => renders.forEach((r) => r(k));
${play ? 'let t0 = performance.now(); (function loop(){ const k = ((performance.now() - t0) / 4000) % 1.25; window.show(Math.min(1, k)); requestAnimationFrame(loop); })();' : 'window.show(0.75);'}
</script>`;
  mkdirSync(join(here, 'preview'), { recursive: true });
  const file = join(here, 'preview', play ? 'motion-reel.html' : 'motion-catalog.html');
  writeFileSync(file, html);
  return { file, parts };
}

// Chrome only for the commands that need it, so list and info run before npm install.
const chromium = async () => (await import('playwright-core')).chromium;
async function browser() { return (await chromium()).launch({ executablePath: chromePath() }); }

/** Every text box on the stage at time t: the page's own text and the canvas scenes' text. Runs in the page. */
function collectTexts(times) {
  const stage = document.getElementById('stage'), s = stage.getBoundingClientRect();
  const shown = (el) => { let o = 1; for (let e = el; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.display === 'none') return 0; o *= Number(cs.opacity); } return o; };
  const els = [...stage.querySelectorAll('*')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
  return times.map((t) => {
    window.render(t);
    const out = [];
    els.forEach((e, i) => {
      if (shown(e) < 0.5) return;
      const r = e.getBoundingClientRect(), text = e.textContent.replace(/\s+/g, ' ').trim();
      if (text) out.push({ id: e.id || `el${i}`, text, x0: r.left - s.left, y0: r.top - s.top, x1: r.right - s.left, y1: r.bottom - s.top });
    });
    for (const [i, p] of (window.MOTION_PARTS ?? []).entries()) {
      if (shown(p.el) < 0.5) continue;
      const text = p.text(t), r = p.el.getBoundingClientRect();
      if (text) out.push({ id: `${p.id}#${i}`, canvas: true, text, x0: Math.max(0, r.left - s.left), y0: Math.max(0, r.top - s.top), x1: Math.min(s.width, r.right - s.left), y1: Math.min(s.height, r.bottom - s.top) }); // a camera may push its edges out of frame
    }
    return out;
  });
}

/**
 * A block is timed against the text it ends up showing, from its first frame:
 * a word-by-word reveal, a typing line or a counter is one block, not one per
 * step. Bare figures inside a canvas scene (axis ticks, bar values) are read at
 * a glance, so they are not timed. Changes the samples in place.
 */
function settle(samples) {
  const words = (s) => s.replace(/(^|\s)[^\p{L}\s]*\d[^\p{L}\s]*(?=\s|$)/gu, ' ').replace(/\s+/g, ' ').trim();
  const runs = new Map(); // id → the boxes of its current unbroken stretch on screen
  const close = (boxes) => { const last = boxes.at(-1), text = last.canvas ? words(last.text) : last.text; for (const b of boxes) b.text = text; };
  for (const [i, list] of samples.entries()) {
    const now = new Set(list.map((b) => b.id));
    for (const [id, boxes] of runs) if (!now.has(id)) { close(boxes); runs.delete(id); }
    for (const b of list) { if (!runs.has(b.id)) runs.set(b.id, []); runs.get(b.id).push(b); }
    if (i === samples.length - 1) for (const boxes of runs.values()) close(boxes);
  }
  for (const [i, list] of samples.entries()) samples[i] = list.filter((b) => b.text);
}

const commands = {
  list() {
    const { scenes, transitions } = catalog();
    console.log(`${scenes.length} scenes (GFX.scene):`);
    for (const s of scenes) console.log(`  ${s.id.padEnd(18)} ${s.title} — ${s.summary} [${s.fit}, ${s.ground}]`);
    console.log(`${transitions.length} transitions (GFX.transition):`);
    for (const t of transitions) console.log(`  ${t.id.padEnd(18)} ${t.title} — ${t.summary} [${t.seconds}s${t.overlay ? ', overlay' : ''}]`);
    console.log('camera moves (GFX.camera): ' + catalog().G.camera.moves.join(', '));
  },
  info() {
    const { G } = catalog(), i = G.scene.info(args[0]);
    if (!i) fail(`no part "${args[0]}": npm run motion -- list`);
    console.log(JSON.stringify(i, null, 2));
  },
  async sheet() {
    const { file, parts } = catalogPage({ ids: args, play: false });
    const b = await browser();
    const page = await b.newPage({ viewport: { width: 1560, height: 800 }, deviceScaleFactor: 1 });
    await page.goto(pathToFileURL(file).href);
    await page.evaluate(() => document.fonts.ready);
    const out = join(here, 'preview', 'motion-sheet.png');
    await page.screenshot({ path: out, fullPage: true });
    await b.close();
    console.log(`[motion] ${parts.length} parts at three quarters of the way through → ${out}`);
  },
  reel() {
    const { file, parts } = catalogPage({ ids: args, play: true });
    console.log(`[motion] ${parts.length} parts, playing in a loop: open ${file}`);
  },
  async reading() {
    const { page, browser: b } = await openStage({ chromium: await chromium(), scene: join(here, film.scene ?? 'scene.html'), aspect: opt('--aspect', film.aspects?.[0] ?? '16:9') });
    const { report: readingReport, issues: readingIssues } = catalog().G.reading;
    const duration = await page.evaluate(() => window.DURATION), step = 1 / 25;
    const times = Array.from({ length: Math.floor(duration / step) + 1 }, (_, i) => Math.min(duration, i * step));
    const samples = await page.evaluate(collectTexts, times);
    const width = await page.evaluate(() => document.getElementById('stage').clientWidth), height = await page.evaluate(() => document.getElementById('stage').clientHeight);
    await b.close();
    settle(samples);
    const report = readingReport((t) => samples[Math.min(samples.length - 1, Math.round(t / step))], duration, { step, width, height });
    const issues = readingIssues(report);
    console.log(`[motion] reading: ${report.blocks.length} text blocks checked, ${issues.length} problem(s)`);
    for (const i of issues) console.log(`  - ${i}`);
    if (issues.length) process.exit(1);
  },
  async perf() {
    const budget = Number(opt('--budget', 33)), frames = Number(opt('--frames', 240));
    const { page, browser: b } = await openStage({ chromium: await chromium(), scene: join(here, film.scene ?? 'scene.html'), aspect: opt('--aspect', film.aspects?.[0] ?? '16:9') });
    const r = await page.evaluate((n) => {
      const d = window.DURATION, ms = [];
      for (let i = 0; i < n; i++) {
        const t = (d * i) / (n - 1), a = performance.now();
        window.render(t); void document.body.offsetHeight; // the scene's work and the layout it causes
        ms.push(performance.now() - a);
      }
      ms.sort((x, y) => x - y);
      const at = (q) => ms[Math.min(ms.length - 1, Math.floor(q * ms.length))];
      return { frames: n, p50: at(0.5), p95: at(0.95), max: ms.at(-1) };
    }, frames);
    await b.close();
    mkdirSync(join(here, 'preview'), { recursive: true });
    writeFileSync(join(here, 'preview', 'perf.json'), JSON.stringify({ ...r, budget }, null, 2));
    console.log(`[motion] render(t) over ${r.frames} frames: median ${r.p50.toFixed(1)} ms, p95 ${r.p95.toFixed(1)} ms, worst ${r.max.toFixed(1)} ms (budget p95 ${budget} ms)`);
    if (r.p95 > budget) fail(`render(t) is too slow to play live: p95 ${r.p95.toFixed(1)} ms over the ${budget} ms budget. Draw less per frame (memoise what does not change; a canvas scene redraws only when its phase changes).`);
  },
  async cues() {
    const { page, browser: b } = await openStage({ chromium: await chromium(), scene: join(here, film.scene ?? 'scene.html'), aspect: opt('--aspect', film.aspects?.[0] ?? '16:9') });
    const { sfx, duration } = await page.evaluate(() => ({ sfx: window.SFX ?? [], duration: window.DURATION }));
    await b.close();
    const lib = existsSync(join(here, 'sfx', 'manifest.json')) ? JSON.parse(readFileSync(join(here, 'sfx', 'manifest.json'), 'utf8')).effects : {};
    const durations = Object.fromEntries(Object.entries(lib).map(([id, e]) => [id, wavSeconds(join(here, e.file))]).filter(([, s]) => s));
    const nm = join(here, 'narration', 'manifest.json');
    const takes = existsSync(nm) ? JSON.parse(readFileSync(nm, 'utf8')).takes.map((k) => ({ id: k.id, at: k.words?.[0]?.start ?? k.at, until: k.words?.at(-1)?.end ?? k.until })) : [];
    const { cueIssues } = catalog().G;
    const { errors, warnings } = cueIssues(sfx, { duration, durations, takes });
    console.log(`[motion] ${sfx.length} sound cues: ${errors.length} error(s), ${warnings.length} warning(s)`);
    for (const e of errors) console.log(`  FAIL ${e}`);
    for (const w of warnings) console.log(`  warn ${w}`);
    if (errors.length) process.exit(1);
  },
  async retention() {
    if (!args[0] || !existsSync(args[0])) fail('give the retention CSV: npm run motion -- retention retention.csv');
    const { page, browser: b } = await openStage({ chromium: await chromium(), scene: join(here, film.scene ?? 'scene.html'), aspect: opt('--aspect', film.aspects?.[0] ?? '16:9') });
    const { duration, chapters } = await page.evaluate(() => ({ duration: window.DURATION, chapters: window.CHAPTERS ?? null }));
    await b.close();
    const { checkedChapters } = catalog().G.nav;
    const ch = checkedChapters(chapters ?? [{ at: 0, title: 'Film' }], duration);
    const m = mapRetention(parseRetention(readFileSync(args[0], 'utf8'), duration), ch, duration);
    console.log('[motion] retention by chapter (change in percentage points):');
    for (const c of m.byChapter) console.log(`  ${c.title.padEnd(28)} ${c.start.toFixed(1).padStart(6)}–${c.end.toFixed(1)}s  ${c.change >= 0 ? '+' : ''}${c.change}`);
    console.log('steepest drops:');
    for (const d of m.drops) console.log(`  ${d.start.toFixed(1)}–${d.end.toFixed(1)}s  ${d.change} pts (${d.perSecond}/s) in ${d.overlaps.map((o) => `${o.title} ${Math.round(o.fraction * 100)}%`).join(', ')}`);
    console.log(m.note);
    mkdirSync(join(here, 'preview'), { recursive: true });
    writeFileSync(join(here, 'preview', 'retention.json'), JSON.stringify(m, null, 2));
  },
  save() {
    const [name, specFile, note = ''] = args;
    if (!name || !specFile || !existsSync(specFile)) fail('npm run motion -- save <name> <spec.json> ["note"]');
    const file = libraryFile(), lib = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : EMPTY;
    writeFileSync(file, JSON.stringify(saveEntry(lib, { name, spec: JSON.parse(readFileSync(specFile, 'utf8')), note, from: film.basename ?? '' }, new Date().toISOString().slice(0, 10)), null, 2) + '\n');
    console.log(`[motion] saved "${name}" in ${file}`);
  },
  library() {
    const file = libraryFile(), lib = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : EMPTY;
    if (!lib.entries.length) return console.log(`[motion] the scene library (${file}) is empty: npm run motion -- save <name> <spec.json>`);
    for (const e of lib.entries) console.log(`  ${e.name.padEnd(24)} ${e.spec.kind.padEnd(10)} ${e.spec.id ?? e.spec.move ?? `${e.spec.blocks.length} blocks`}  ${e.note}`);
  },
  insert() {
    const file = libraryFile(), lib = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : EMPTY;
    const suffix = opt('--suffix', Math.abs([...`${args[0]}${Date.now()}`].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261)).toString(36).slice(0, 4));
    console.log(insertEntry(lib, args[0], suffix).code.replace(/\bAT\b/g, 'AT /* film seconds */'));
  },
};

/** scene-library.json beside the house style (brand-tokens.json brand.houseStyle), so a brand's films share it. */
function libraryFile() {
  const own = JSON.parse(readFileSync(join(here, 'brand-tokens.json'), 'utf8'));
  return join(dirname(resolve(here, own.brand?.houseStyle ?? 'house-style.md')), 'scene-library.json');
}
/** A WAV file's length in seconds, from its header (sfx are WAV). */
function wavSeconds(file) {
  if (!existsSync(file)) return null;
  const b = readFileSync(file), rate = b.readUInt32LE(28);
  let i = 12;
  while (i + 8 <= b.length) { const id = b.toString('ascii', i, i + 4), size = b.readUInt32LE(i + 4); if (id === 'data') return size / rate; i += 8 + size; }
  return null;
}

if (!commands[cmd]) fail(`unknown command "${cmd}": list, info, sheet, reel, reading, perf, cues, retention, save, library, insert`);
await commands[cmd]();
