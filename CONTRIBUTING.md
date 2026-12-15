# Contributing

Thanks for helping. A few things keep this project dependable.

- **Run the checks:** `npm test` at the repository root. It runs the unit tests
  (lexicon, listening check, lint, tokens), checks that the example's copied
  scripts match the template, and validates the plugin manifests. The full
  render test is `npm run test:render` (needs Chrome or `npx playwright install chromium`).
- **The template is the source of truth.** `examples/how-it-works` holds copies
  of the template's scripts; after changing one, run `npm run sync-example`.
- **The motion library is built.** Its modules are in `motion/`; a scene loads
  one plain script, because a browser refuses ES modules over `file://`. After a
  change run `npm run build:motion`, then `npm run sync-example`. A new scene
  goes in `motion/registry.mjs` and must pass `tests/motion-scenes.test.mjs`: the
  same frame however it is reached, no colour of its own, text inside the frame
  at every shape. If a change was meant to move frames, run `npm run goldens`.
- **No media in this repository.** Audio, video and rendered frames are
  generated. Commit sources and the lock files (`takes.lock.json`,
  `music.lock.json`), never `*.mp3`, `*.wav` or `*.mp4`; the root `.gitignore`
  keeps the example's audio out. (A film folder in a user's own project is
  different: its template `.gitignore` commits the final audio.)
- **No keys, no private names.** CI runs a secret scan.
- **Sign off your commits** (`git commit -s`, the Developer Certificate of Origin).
- **A change to behaviour gets a test** that fails without the change.
