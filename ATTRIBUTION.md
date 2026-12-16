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

## Fetched for 3D simulations (`npm run sim -- setup`)

Only for a film with simulation scenes. Nothing here is in this repository; a
film's `sim/build/` and its player folder contain it, with the notices in
`sim/build/NOTICE.txt` and at the end of `sim/build/sim.js`.

| Project | Licence | What is used |
|---|---|---|
| [openflow3d](https://github.com/davidscotttufts/openflow3d) | Apache-2.0, Copyright 2026 David Tufts and openflow3d contributors | The simulation and its 3D drawing |
| [three.js](https://threejs.org) | MIT, Copyright (c) 2010-2026 three.js authors | WebGL drawing and the finishing passes |
| [esbuild](https://esbuild.github.io) | MIT | Bundles the two into one script |

Sample models, from openflow3d's `examples/assets`. `npm run sim` prints the ones
a film uses, and render writes their credits into `out/<basename>.publish.json`:
**a published film must carry the CC BY credits**, on the end card (`GFX.credits`) or
in its description. Lint warns when it has neither.

| Model | Author | Licence |
|---|---|---|
| Truck tractor, ["Semi Truck Baked"](https://sketchfab.com/3d-models/semi-truck-baked-3e8c5275aeab487fa37d227ce0bd1a9a), with ["Truck Trailer"](https://sketchfab.com/3d-models/truck-trailer-cd9a5677626f4b648a4a3b1e0d9ca5b9) | 3DE_Study; cmitche1 | CC BY 4.0, combined, rescaled and compressed; a film recentres it and gives its wheels an axle |
| ["Forklift"](https://sketchfab.com/3d-models/forklift-d40cae50e04145dd997cdca415cd72ad) | Ethian74 | CC BY 4.0, scaled, simplified and compressed |
| ["Euro stacking container"](https://sketchfab.com/3d-models/55b7019a626041e58a7c4128b589004e) | Daniel Rosehill | CC BY 4.0, recoloured and compressed |
| Pallet, ["Pallet_Standard"](https://fuel.gazebosim.org/1.0/OpenRobotics/models/Pallet_Standard) | Open Robotics (Cole Biesemeyer) | CC BY 4.0, turned and resized |
| Cartons and stretch wrap | openflow3d; cardboard texture from [ambientCG](https://ambientcg.com) | CC0 1.0 |
| People | [MakeHuman](https://makehumancommunity.org) / MPFB; motions by openflow3d | CC0 1.0 |

`examples/simulation` is drawn with all of them. Its brand, "Example", and its
mark are invented for it.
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
