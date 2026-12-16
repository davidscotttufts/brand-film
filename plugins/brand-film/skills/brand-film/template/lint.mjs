// Checks narration.json without calling anything: no key, no credits.
//
//   npm run lint
//
// Fails on: a take window that is empty, overlaps the next take or runs past
// the film's end; a sentence over the brand's word limit; a sentence that OPENS
// with a spelled-out acronym ("A P I keys…" is read "A. P. I. keys"); a take
// with neither `text` nor `speak`; an anchor outside its take's window.
// a take with no `scene` (the picture that proves the line: every line has a
// shot); a take that uses a phrase from the house style's "Never say"
// (house-style.md, lib/housestyle.mjs); a take naming a clip that clips.json
// does not define.
// Fails too on a client's private asset in a film that is not marked private,
// and on a sims.json that cannot be read (references/simulation.md).
// Warns on: numbers written as digits that the lexicon does not cover (a voice
// may read "2025" as "two zero two five"); a gap under 0.4 s between takes;
// and the script rules in lib/script.mjs: a late or long hook, machine-written
// phrasing, a caveat past one clause, more than one idea in a take, no call
// to action at the end.
// Translations (narration.<code>.json, see translate.mjs): fails on a take not
// yet translated or translated from a line that has since changed (stale), and
// applies the same sentence and acronym rules with that language's lexicon. A
// voiced translation's fit in its window is checked by npm run narrate.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileLexicon } from './lib/lexicon.mjs';
import { filmLanguages, rulesFor, translatedTakes } from './lib/lang.mjs';
import { neverSaid, parseHouseStyle } from './lib/housestyle.mjs';
import { scriptWarnings } from './lib/script.mjs';
import { privateUse } from './lib/sim/private.mjs';
import { gather, hasSims, readSims } from './lib/sim/build.mjs';
import { resolveEngine } from './lib/sim/engine.mjs';
import { creditProblem } from './lib/sim/site.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(readFileSync(join(here, 'narration.json'), 'utf8'));
const resolved = join(here, 'brand-tokens.resolved.json');
const tokens = existsSync(resolved) ? JSON.parse(readFileSync(resolved, 'utf8')) : {};
const baseLang = cfg.language ?? 'en';
const lex = compileLexicon(rulesFor(tokens.brand?.pronunciations ?? [], baseLang, baseLang));
const maxWords = tokens.video?.voice?.maxWordsPerSentence ?? 18;
const sceneHtml = existsSync(join(here, 'scene.html')) ? readFileSync(join(here, 'scene.html'), 'utf8') : '';
const duration = Number(/const DURATION = ([\d.]+)/.exec(sceneHtml)?.[1] ?? NaN);
const hsPath = resolve(here, tokens.brand?.houseStyle ?? 'house-style.md');
const house = existsSync(hsPath) ? parseHouseStyle(readFileSync(hsPath, 'utf8')) : { never: [] };
const clipIds = existsSync(join(here, 'clips.json')) ? new Set((JSON.parse(readFileSync(join(here, 'clips.json'), 'utf8')).clips ?? []).map((c) => c.id)) : new Set();

let errors = 0, warnings = 0;
const err = (m) => { errors++; console.error(`[lint] FAIL ${m}`); };
const warn = (m) => { warnings++; console.log(`[lint] warn ${m}`); };

const ids = new Set();
cfg.takes.forEach((take, i) => {
  const id = take.id ?? `#${i}`;
  if (ids.has(id)) err(`${id}: duplicate take id`);
  ids.add(id);
  const written = take.text ?? take.speak;
  if (typeof written !== 'string' || !written.trim()) { err(`${id}: no text`); return; }
  const spoken = take.text != null ? lex.toSpoken(take.text) : take.speak;
  if (!(take.until > take.at)) err(`${id}: window ${take.at}-${take.until}s is empty`);
  if (typeof take.scene !== 'string' || !take.scene.trim()) err(`${id}: no "scene" (the picture that proves this line)`);
  for (const { phrase } of neverSaid(written, house.never)) err(`${id}: uses "${phrase}", which the house style says never to say`);
  for (const c of take.clips ?? []) if (!clipIds.has(c)) err(`${id}: clip "${c}" is not in clips.json`);
  const next = cfg.takes[i + 1];
  if (next && next.at < take.until) err(`${id}: window ends at ${take.until}s, after ${next.id} starts (${next.at}s)`);
  if (next && next.at - take.until < 0.4 && next.at >= take.until) warn(`${id}: only ${(next.at - take.until).toFixed(2)}s before ${next.id}`);
  if (Number.isFinite(duration) && take.until > duration) err(`${id}: window ends at ${take.until}s, after the film ends (${duration}s)`);
  // Length is counted on the WRITTEN sentence (a spelled "A P I" is one word to
  // a listener); the acronym check reads the SPOKEN one, which is what is voiced.
  for (const sentence of written.split(/(?<=[.!?])\s+/)) {
    const n = sentence.split(/\s+/).filter(Boolean).length;
    if (n > maxWords) err(`${id}: a sentence has ${n} words (limit ${maxWords}): "${sentence}"`);
  }
  for (const sentence of spoken.split(/(?<=[.!?])\s+/)) {
    if (/^([A-Z]\s){1,}[A-Z]\b/.test(sentence.trim())) err(`${id}: a sentence opens with a spelled acronym: "${sentence.slice(0, 40)}…" (rephrase so it doesn't lead)`);
  }
  for (const m of spoken.match(/\d+(?:[,.]\d+)*/g) ?? []) warn(`${id}: "${m}" is sent as digits; write it out, or add a pronunciation rule`);
  for (const a of take.anchors ?? []) {
    if (a.from > a.to) err(`${id}: anchor "${a.word}" window is reversed`);
    if (a.to < take.at || a.from > take.until) err(`${id}: anchor "${a.word}" (${a.from}-${a.to}s) is outside the take's window`);
    if (!written.toLowerCase().includes(a.word.toLowerCase()) && !spoken.toLowerCase().includes(a.word.toLowerCase())) err(`${id}: anchor "${a.word}" is not in the take`);
  }
});
for (const w of scriptWarnings(cfg.takes)) warn(`${w.id}: ${w.message}`);
// A client's own assets (references/simulation.md): only in a film marked private, and only through the manifest.
const filmJson = existsSync(join(here, 'film.json')) ? JSON.parse(readFileSync(join(here, 'film.json'), 'utf8')) : {};
for (const p of privateUse(here, filmJson).problems) err(p);
if (hasSims(here)) try {
  readSims(here);
  const engine = resolveEngine(here), html = filmJson.scene ?? 'scene.html';
  const credit = engine.dir && existsSync(join(here, html)) ? creditProblem((await gather(here, engine)).credits, readFileSync(join(here, html), 'utf8'), filmJson) : null;
  if (credit) warn(credit);
} catch (e) { err(e.message); }
// Translations.
const spokenRules = (lexicon, id, text) => {
  const spoken = lexicon.toSpoken(text);
  for (const sentence of text.split(/(?<=[.!?。！？])\s+/)) {
    const n = sentence.split(/\s+/).filter(Boolean).length;
    if (n > maxWords + 4) warn(`${id}: a sentence has ${n} words: "${sentence}"`);
  }
  for (const sentence of spoken.split(/(?<=[.!?])\s+/)) {
    if (/^([A-Z]\s){1,}[A-Z]\b/.test(sentence.trim())) err(`${id}: a sentence opens with a spelled acronym: "${sentence.slice(0, 40)}…"`);
  }
  for (const m of spoken.match(/\d+(?:[,.]\d+)*/g) ?? []) warn(`${id}: "${m}" is sent as digits; write it out, or add a pronunciation rule with "lang"`);
};
for (const { code, mode } of filmLanguages(cfg)) {
  let tr;
  try { tr = translatedTakes(here, cfg, code); } catch (e) { err(`${code}: ${e.message}`); continue; }
  for (const p of tr.problems) err(`${code} ${p}`);
  if ((tr.translation.mode ?? 'captions') !== mode) err(`${code}: narration.json says ${mode}, narration.${code}.json says ${tr.translation.mode}; re-run npm run translate`);
  if (mode === 'voice' && !tr.translation.voice?.id) warn(`${code}: no narrator chosen in narration.${code}.json "voice"`);
  const l = compileLexicon(rulesFor(tokens.brand?.pronunciations ?? [], code, baseLang));
  for (const t of tr.takes) if (t.text) (mode === 'voice' ? spokenRules : () => {})(l, `${code} ${t.id}`, t.text);
  for (const t of tr.takes) for (const { phrase } of neverSaid(t.text ?? '', house.never)) err(`${code} ${t.id}: uses "${phrase}", which the house style says never to say`);
  console.log(`[lint] ${code} (${mode}): ${tr.takes.length - tr.problems.length} of ${tr.takes.length} takes translated`);
}

console.log(`[lint] ${cfg.takes.length} takes, ${errors} failure(s), ${warnings} warning(s)`);
if (errors) process.exit(1);
