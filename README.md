# brand-film

**Narrated, on-brand explainer films, made in code by Claude Code.**

brand-film is a [Claude Code](https://claude.com/claude-code) skill. Give it a
deck, a document or a story and a brand; it builds the brand's film design
system, writes a word-timed script, draws every scene as HTML, voices it with
[ElevenLabs](https://elevenlabs.io), **listens back to every take** to check the
names were said right, adds sound and music, and renders a 1080p MP4 with a
poster and captions.

[![The example film's opening card](https://davidscotttufts.github.io/brand-film/how-it-works-poster.jpg)](https://davidscotttufts.github.io/brand-film/)

▶ **[Watch the example](https://davidscotttufts.github.io/brand-film/)**: 48
seconds, made with brand-film, explaining brand-film. Its sources are in
[`examples/how-it-works`](examples/how-it-works); a 30-second vertical short
with burned-in captions is in [`examples/short`](examples/short), a motion
sampler in three shapes in [`examples/motion`](examples/motion), and a simulated
distribution centre in [`examples/simulation`](examples/simulation).

## Why another video skill

Most agent video tools stop at "the TTS call returned audio". A brand film fails
on smaller things: the narrator says the product name wrong, a caption spells it
differently from the slide, a render silently drops frames, the colours are
almost the brand's. brand-film checks each of those:

- **A pronunciation lexicon per brand.** Write the script the way it reads
  ("ffmpeg", "17 weeks", "example.com"); the lexicon sends the voice how it
  sounds ("eff eff em peg", "seventeen weeks", "example dot com"); the captions
  keep the written forms. Text aliases work on every ElevenLabs model and are
  testable without an API call.
- **A listening check on every take.** Each take is transcribed with ElevenLabs
  speech-to-text and compared with the script: word error rate under a
  threshold, and every lexicon term heard. A take that fails is voiced again; one
  that never passes stops the run. (The example's last line was first read as
  "Brandfilm"; the check caught it and re-voiced it.)
- **The voice drives the picture.** Cue times come from word timestamps (or
  ElevenLabs forced alignment), takes must fit their scene, and anchor words are
  reported on or off cue.
- **A record of how it was made.** `takes.lock.json` keeps the model, voice,
  settings, the exact text sent, each check's transcript and score, and the
  ElevenLabs plan each take was generated on, which decides whether you may use
  it commercially. The final audio is committed beside it, since a re-voice
  is never the same read (a public project can opt out in `.gitignore`).
- **The brand is copied, never approximated.** One `brand-tokens.json` holds the
  exact colours (with WCAG contrast checked), typefaces, official logo files,
  narrator and lexicon. Scenes use only `var(--video-*)` tokens.
- **Verified, not assumed.** The render counts the frames in the finished file,
  measures loudness and true peak, checks that every spoken word made it into
  the final mix, and checks that every load-bearing fact still appears in its
  source.

## Short form, footage and a person's own voice

The same film, the same checks, more places to put it:

- **Other shapes.** One scene renders as 16:9, 9:16 and 1:1 (`film.json`
  `aspects`); the scene lays itself out for each.
- **Captions in the picture.** Word by word, in the brand's caption colours,
  for players that play muted (`burnCaptions`).
- **Cut-downs.** Shorter films from ranges of a finished one, refused when a
  cut lands inside a word (`cuts`).
- **The opening, checked.** Lint and `npm run score` flag a late or long hook,
  machine-written phrasing ("not just X, it's Y"), long caveats and a missing
  call to action, before any credits are spent.
- **A graphics kit.** Counters, bar and line charts, title cards with specs,
  lower thirds, typing: every part a pure function of time, in the brand's tokens.
- **A web page as the source** (`npm run source -- <url>`), with its media listed.
- **Stock and Creative Commons, licence read from the source.**
  `npm run find -- "server racks"` searches Wikimedia Commons and Openverse
  (no key) and Unsplash, Pexels and Pixabay (a free key each); NonCommercial
  and NoDerivatives results never appear; ShareAlike, people and logos are
  flagged; `--add` puts a result in clips.json with its credit line. Pictures
  get a slow push-in (`GFX.still`); credits go on the end card and into
  `publish.json`.
- **Footage with a licence.** Clips (a file, a URL, or a Blender render) become
  frame-exact sequences; every one needs a licence in `media.lock.json`, and
  the credits go into `publish.json` with titles and chapters.
- **A person's own voice.** They read the script, retakes and all;
  `npm run narrate -- --recorded vo.m4a` finds each take, drops the stumbles,
  shortens the pauses and cuts on the waveform so no word is clipped, then
  checks each take against the script like a voiced one.
- **A house style that learns.** Review notes go into `house-style.md`
  (`npm run lesson`); the next film starts from them, and lint enforces the
  words the brand never says.

See [`references/short-form.md`](plugins/brand-film/skills/brand-film/references/short-form.md)
and [`references/footage.md`](plugins/brand-film/skills/brand-film/references/footage.md).

## Motion

A motion library in the brand's own tokens, with the same rule as every scene:
each frame is a pure function of time, so it renders the same twice.

- **24 canvas scenes.** Counters that land, an annotated chart, an isometric
  process, keynote and Swiss titles, marks that assemble, morph or draw
  themselves, a lit 3D product shape, physics, pixel effects. None carries a
  colour of its own; the tests draw each one for two brands.
- **15 transitions and 16 camera moves**, from a whip pan to a pixel iris, a
  push-in to an orbit.
- **On the beat.** `npm run beats` finds the score's beats and the narrator's
  pauses, locally; cuts and accents move onto them where the voice leaves room.
- **Scenes from data.** Typed blocks (stat, quote, checklist, chart, table, flow, …) lay
  themselves out for 16:9, 9:16 and 1:1.
- **Checked.** `npm run motion -- reading` fails on text that leaves before it
  can be read; `cues` on sounds that pile up; `perf` on a scene too slow to play live.
- **A player.** `npm run player` turns the film into an offline page with
  chapters, clicker keys and details you can open and return from.
- **Reduced motion** for viewers who need it (`--reduced`).

```bash
npm run motion -- sheet     # every scene and transition, in this film's brand
npm run player              # present it, by chapter
```

See [`references/motion.md`](plugins/brand-film/skills/brand-film/references/motion.md).

## 3D simulations

A truck backing onto its door, a warehouse with the roof off, people picking,
pallets going into a trailer: simulated on a furnished site, in the brand's colours with its logo on
the building, and drawn by the film's own page.

- **Ask in plain words.** Four starters (truck and dock, distribution centre,
  picking station, pallet flow), each with a few settings.
- **Directed.** Camera shots start on narrated words; simulated time speeds up,
  slows or stops; callouts stay on their object; figures come from the simulation.
- **Exact in the MP4, live in the player.** A viewer can take control, change the
  settings, click a machine, and return to the same frame.
- **A client's own models stay private.** They live in a git-ignored folder with a
  manifest, and a film that isn't marked private can't use them.

```bash
npm run sim -- setup                       # the 3D engine, openflow3d, once
npm run sim -- new truck-dock --id yard    # add one, and print its scene code
npm run render -- --gpu
```

See [`references/simulation.md`](plugins/brand-film/skills/brand-film/references/simulation.md).

## Other languages

Each language is one of two modes:

- **Captions only:** translated captions, timed onto the film's own speech. No
  credits and no new render.
- **Captions and voice-over:** a native narrator voices the translation, every
  take is checked by speech-to-text in that language, the scene's on-screen
  text is translated, and the language renders as its own film.

```bash
npm run translate -- es:voice fr       # Spanish voice-over, French captions
npm run narrate -- --lang es
npm run render -- --all                # the film, its captions in every language, and the Spanish film
```

Translations keep a hash of the line they came from, so when the script
changes, lint and render fail until the stale translations are redone. See
[`references/translation.md`](plugins/brand-film/skills/brand-film/references/translation.md).

## Install

In Claude Code, add this repository as a plugin marketplace and install the
plugin:

```
/plugin marketplace add davidscotttufts/brand-film
/plugin install brand-film@brand-film
```

Or with the [skills CLI](https://github.com/vercel-labs/skills):
`npx skills add davidscotttufts/brand-film`. Or copy
`plugins/brand-film/skills/brand-film` into `~/.claude/skills/`.

You also need:

- **Node 18+** and **Google Chrome** (or set `CHROME_PATH`, or
  `npx playwright install chromium`).
- For narration and music, the **ElevenLabs CLI**, signed in:
  `npm i -g @elevenlabs/cli && elevenlabs auth login`. Without it you still get a
  silent film with effects and captions.
- Optional, for reading a brand's decks and PDFs: `pdftotext`, `pdftoppm`
  (poppler) and `soffice` (LibreOffice). For footage: `yt-dlp` (downloads by
  URL) and Blender (3D clips). As a fallback transcriber: whisper.cpp with
  `WHISPER_MODEL` set.

## Use

Ask Claude Code for a film:

> Make a 60-second film about our Q3 launch from `launch-deck.pptx`, in Acme's brand.

The skill works in steps and stops for your approval at each one: the brand
stills, the outline, the voiced takes, and the contact sheet before the long
render. In the film folder it creates:

```bash
npm run doctor      # 1. what's missing: Node, packages, Chrome, ElevenLabs sign-in and credits, the network
npm run tokens      # 2. check the brand: contrast, logo and font files, lexicon
npm run lint        # 3. check the script with no API: windows, sentence length, acronyms, digits, the opening
npm run score       #    the script's checklist, out of 10
npm run narrate     # 4. voice changed takes, listen to each, time the words
npm run sfx         # 5. synthesize sound effects (ffmpeg, no API)
npm run music       # 6. compose the optional score
npm run sheet       # 7. a contact sheet of frames to approve
npm run render      # 8. render every shape and cut-down, mix, caption, verify, write publish.json
npm run status      #    where the film stands, for whoever picks it up next
```

## How it works

```
deck / doc ─▶ brand-tokens.json ─▶ brand-tokens.css ─┐
                                                      ▼
narration.json ─▶ lexicon ─▶ ElevenLabs TTS ─▶ speech-to-text check ─▶ word times
                                                      │
scene.html: window.render(t), every frame a pure function of time ◀──┘
        │
headless Chrome, frame by frame ─▶ ffmpeg (voice -16 LUFS, effects, ducked score) ─▶ MP4 + poster + .vtt
                                                                                      └▶ report.json
```

A film is a folder you own, not a project file in an editor: `scene.html`,
`narration.json`, `brand-tokens.json`, `music.json`, `film.json`, the scripts,
the lock files and the final audio. Rebuild it any time; only changed takes cost
credits.

## Costs

ElevenLabs bills narration by character. A 60-second explainer is roughly 900
characters per full voicing; re-runs only re-voice changed takes. Each take's
listening check is a few seconds of speech-to-text. A score is billed per
composition. `npm run narrate` prints the characters it is about to send and
what the account has left, and `FILM_MAX_CHARS` caps a run.

**Licence of the audio:** output made on a paid ElevenLabs plan may be used
commercially; the free plan has no commercial licence and requires attribution.
`npm run doctor` shows your plan.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `not signed in` / 401 | `elevenlabs auth login`, or set `ELEVENLABS_API_KEY` |
| `model "eleven_v4" is not a text-to-speech model` | your account lists others; set `video.voice.narrator.model` |
| A take keeps failing the listening check | read the printed transcript; add or fix a lexicon rule, or rephrase. Don't raise `maxWer` to get past it |
| `OVERRUN` | tighten the line or widen the scene's window |
| `fonts not loaded` | offline, or a licensed face with no file: add it to `brand.fontFiles` |
| `openflow3d is not here` or a 3D scene is slow to render | `npm run sim -- setup`; add `--gpu` |
| Frame count mismatch | Chrome was interrupted (sleep, memory); re-run `npm run render` |
| Chrome not found | set `CHROME_PATH`, or `npx playwright install chromium` |

## Compared with

| | brand-film | [claude-code-video-toolkit](https://github.com/digitalsamba/claude-code-video-toolkit) | [HyperFrames](https://github.com/heygen-com/hyperframes) | [Remotion skills](https://github.com/remotion-dev/skills) |
|---|---|---|---|---|
| Picture | HTML scene, `render(t)` | Remotion (React) | HTML + GSAP | Remotion (React) |
| Narration | ElevenLabs | ElevenLabs or Qwen3-TTS | HeyGen / local | none |
| Pronunciation lexicon | yes | no | no | no |
| Listening check per take | yes | no | no | no |
| Brand tokens with contrast check | yes | per-brand config | no | no |
| Render licence | MIT + ffmpeg/Chrome | Remotion licence (paid for 4+ employees) | Apache-2.0 | Remotion licence |

"no" means we didn't find it in the project's README or docs (October 2026); corrections welcome.
Each of these is good at something brand-film isn't: HyperFrames and Remotion
have richer motion ecosystems and studios, and the video toolkit covers more
of a production. brand-film is narrower: brand fidelity and narration you can
trust.

## Made with brand-film

Films made with brand-film, or the pipeline it grew out of:

- [openwop.dev](https://openwop.dev): the OpenWOP explainer films
- [myndhyve.ai](https://myndhyve.ai): the MyndHyve product film
- [kicktodo.com](https://kicktodo.com): the KickTodo films

## Repository

| Path | What |
|---|---|
| `plugins/brand-film/skills/brand-film/` | the skill: `SKILL.md`, references, scripts, and the film template |
| `examples/how-it-works/` | the example film's sources |
| `examples/short/` | a 9:16 short's sources: burned-in captions, a web page as the source |
| `examples/motion/` | the motion sampler's sources: scenes, transitions, beat sync, chapters |
| `examples/simulation/` | the 3D simulation film's sources |
| `motion/` | the motion library's modules; `npm run build:motion` writes the template's `lib/motion.js` |
| `tests/` | `npm test`: lexicon, listening check, lint, tokens, motion, repository integrity |
| `scripts/test-render.sh` | `npm run test:render`: a full silent render of the template and the examples |

Contributions are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md). Security:
[SECURITY.md](SECURITY.md). Third-party terms: [ATTRIBUTION.md](ATTRIBUTION.md).

## Licence

MIT. See [LICENSE](LICENSE).
