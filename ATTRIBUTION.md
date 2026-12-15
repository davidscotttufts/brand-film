# Attribution and third-party terms

brand-film's own code, skill text and example sources are MIT-licensed
(`LICENSE`). The motion library includes code ported or copied from the
projects in the first table, each under the licence shown; everything after it
is installed or generated on your machine, under its own terms.

## Included in the motion library

The notices travel with the code: in `motion/NOTICE.md`, in each file's header,
and at the top of the template's `lib/motion.js` and `lib/audio.mjs`.

| Project | Licence | What is used |
|---|---|---|
| [Manim](https://github.com/ManimCommunity/manim) | MIT, Copyright (c) 2018 3Blue1Brown LLC and (c) 2024 the Manim Community Developers | Easing curves, staggers and Bézier shape morphs, ported to JavaScript |
| [Lemo-Opuscar](https://github.com/lemomo-ai/lemo-opuscar) | MIT, Copyright (c) 2026 SecondFirst Pty Ltd, trading as LemoLab | The chart, isometric and keynote engines and the reading-time check, adapted (code only; its style prompts are under another licence and are not used) |
| [pixelfx](https://github.com/patch-gg/pixelfx) | MIT, Copyright (c) 2026 Patch and (c) 2026 Hugo Duprez; see `motion/vendor/pixelfx/LICENSE` and `NOTICE.md` (with its Sprite Fusion credit) | The pixel effects, vendored at a pinned commit (`PIN.json`), drawn in the brand's colours |
| [librosa](https://github.com/librosa/librosa) | ISC, below | Beat, tempo, onset and silence analysis, ported to JavaScript |

librosa: Copyright (c) 2013–2026, librosa development team.

> Permission to use, copy, modify, and/or distribute this software for any
> purpose with or without fee is hereby granted, provided that the above
> copyright notice and this permission notice appear in all copies.
>
> THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
> REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY
> AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
> INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM
> LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR
> OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR
> PERFORMANCE OF THIS SOFTWARE.

## Installed by a film folder (`npm install`)

| Package | Licence | Notes |
|---|---|---|
| [`ffmpeg-static`](https://github.com/eugeneware/ffmpeg-static) | GPL-3.0-or-later (the ffmpeg binary it downloads is GPL, with libx264) | Run as a separate program to encode the film. It is not linked into or distributed with brand-film. Films you encode are your own work and are not covered by the GPL. |
| [`playwright-core`](https://github.com/microsoft/playwright) | Apache-2.0 | Drives headless Chrome to draw each frame. |

## Used through their own sign-in

| Service | Terms |
|---|---|
| [ElevenLabs](https://elevenlabs.io) CLI (`@elevenlabs/cli`): text to speech, speech to text, forced alignment, music | Output made on a **paid** plan may be used commercially, also after the subscription ends, except for beta features. The **free** plan has no commercial licence and requires attribution. See the [ElevenLabs terms](https://elevenlabs.io/terms-of-use) and [commercial-use help article](https://help.elevenlabs.io/hc/en-us/articles/13313564601361). `takes.lock.json` and `music.lock.json` record the plan each piece was made on. |
| "Christopher", the default narrator | A professional voice in the ElevenLabs Voice Library, used under the Voice Library terms of the account that adds it. |

## Fonts

The default identity loads **Space Grotesk**, **Inter** and **JetBrains Mono**
from Google Fonts (all SIL Open Font License 1.1). A brand's own licensed
typefaces are supplied by the user and are never committed by the skill.

## The example film

`examples/how-it-works` was voiced and scored with ElevenLabs on a Creator
(paid) plan. Its sources are MIT; the rendered film is published as a release
asset under the same licence, subject to the ElevenLabs terms above for its
audio. The placeholder mark in `template/assets/` is original to this project.
