// Copies the template's shared scripts into examples/*, so every example runs
// exactly the template's code. Its own scene, narration, brand, music, film and
// sources are left alone. tests/repo.test.mjs fails when they drift.
import { cpSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SHARED = ['narrate.mjs', 'render.mjs', 'preview.mjs', 'tokens.mjs', 'lint.mjs', 'doctor.mjs', 'music.mjs', 'sfx.mjs',
  'sfx.json', 'default-tokens.json', 'package.json', '.gitignore', 'lib/lexicon.mjs', 'lib/verify.mjs', 'lib/elevenlabs.mjs', 'lib/audiocheck.mjs', 'lib/lang.mjs', 'translate.mjs',
  'score.mjs', 'lesson.mjs', 'lib/script.mjs', 'lib/housestyle.mjs',
  'lib/stage.mjs', 'lib/captions.mjs', 'lib/cuts.mjs',
  'lib/gfx.js', 'lib/motion.js', 'lib/audio.mjs', 'lib/library.mjs', 'lib/retention.mjs', 'beats.mjs', 'motion.mjs', 'player.mjs',
  'lib/transcribe.mjs', 'lib/page.mjs', 'lib/publish.mjs', 'status.mjs', 'source.mjs',
  'clips.mjs', 'shots.mjs', 'study.mjs', 'lib/media.mjs', 'lib/color.mjs', 'blender/turntable.py',
  'lib/recorded.mjs', 'find.mjs', 'lib/stock.mjs', 'lib/keys.mjs',
  'sim.mjs', 'lib/sim/engine.mjs', 'lib/sim/samples.mjs', 'lib/sim/site.mjs', 'lib/sim/starters.mjs', 'lib/sim/build.mjs', 'lib/sim/private.mjs',
  'lib/sim/runtime/index.js', 'lib/sim/runtime/look.js', 'lib/sim/runtime/dress.js', 'lib/sim/runtime/site.js'];
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const TEMPLATE = join(root, 'plugins/brand-film/skills/brand-film/template');
export const examples = () => readdirSync(join(root, 'examples'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => join(root, 'examples', d.name));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const ex of examples()) {
    for (const f of SHARED) { mkdirSync(dirname(join(ex, f)), { recursive: true }); cpSync(join(TEMPLATE, f), join(ex, f)); }
    console.log(`synced ${ex}`);
  }
}
