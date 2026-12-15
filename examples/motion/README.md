# Example: the motion sampler

Forty seconds of the motion library (`lib/motion.js`) in the neutral default
identity: five scenes, four transitions that cut on the beat, a camera move,
typed blocks, chapters and a detail. It has no narrator and needs no ElevenLabs
account: captions come from the scene, sound effects are synthesized with
ffmpeg, and the beat is a 100 BPM grid.

| | |
|---|---|
| Length | 40 s, 1,200 frames at 30 fps, as 16:9, 9:16 and 1:1 |
| Sound | effects only (`sfx.json`), each cued on something visible with `GFX.cue` |
| Beat | `npm run beats -- --bpm 100 --offset 0.3` writes `beats.js` |

| Scene | Parts | Into the next |
|---|---|---|
| A canvas scene | `logo-tiles` | `whip-pan` |
| Counters that land | `stat-counter` under a `push-in`, a dot on `GFX.beat.pulse` | `iris` |
| A chart with a point | `annotated-chart` on paper | `clip-wipe` |
| Typed blocks | `GFX.blocks` (stat, checklist, callout), `GFX.beat.meter` | `portal` |
| Made in code | `confetti` | |

```bash
npm install && npm run sfx
npm run motion -- sheet      # the whole library in this brand
npm run motion -- reading    # every text is up long enough to read
npm run render               # three shapes, a few minutes
npm run player               # out/motion.player/index.html: press ? for the keys
```

In the player, press Enter during "Counters that land" to open a detail (a
parallax camera), and Esc to return to the same moment.
