// Goldens for the canvas scenes and the transitions: a SHA-256 of what each
// one draws at five moments, so a change to a shared curve or engine that moves
// a frame nobody meant to move fails here. After an intended change, look at
// `npm run motion -- sheet` in a film, then run `npm run goldens`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { scenes, transitions } from '../motion/registry.mjs';
import { drawOnce, drawParams } from './lib/harness.mjs';

const file = new URL('./motion-goldens.json', import.meta.url);
const PHASES = [0, 0.25, 0.5, 0.75, 1];
const sha = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);
// Numbers are kept to a hundredth of a pixel, so a last-bit difference between machines is not a change.
const rounded = (v) => (typeof v === 'number' ? Math.round(v * 100) / 100 + 0 : Array.isArray(v) ? v.map(rounded) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, rounded(x)])) : v);
const of = (part) => {
  const params = drawParams(part);
  if (part.init) return PHASES.map((phase) => sha(rounded(drawOnce(part, { params, phase }).tape)));
  return PHASES.map((p) => sha(rounded([part.composite(p, params), part.overlay ? drawOnce(part.overlay, { params, phase: p }).tape : null])));
};
const now = Object.fromEntries([...scenes, ...transitions].map((p) => [p.id, of(p)]));

if (process.argv.includes('--write')) {
  writeFileSync(file, JSON.stringify(now, null, 1) + '\n');
  console.log(`wrote ${Object.keys(now).length} goldens`);
} else {
  const want = JSON.parse(readFileSync(file, 'utf8'));
  test('every part has a golden', () => assert.deepEqual(Object.keys(now).sort(), Object.keys(want).sort()));
  for (const id of Object.keys(now)) test(`golden: ${id}`, () => assert.deepEqual(now[id], want[id], `${id} draws differently (phases ${PHASES.join(', ')}); if that was meant, run npm run goldens`));
}
