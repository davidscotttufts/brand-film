# Example: a distribution centre, simulated

Fifty-six seconds from the road to the trailer, in an invented brand. Four 3D
simulations, each started from a template (`sims.json`), a flow block, captions
and synthesized effects. No narrator, so it needs no ElevenLabs account. Every
layout and figure is invented.

| | |
|---|---|
| Length | 56 s, 1,680 frames at 30 fps, as 16:9, 9:16 and 1:1 |
| Simulations | `truck-dock`, `distribution-centre`, `picking-station`, `pallet-flow` |
| Time | most shots are sped up; the opening says so, and the docking says it again |
| Models | credited on the end card by `GFX.credits` |

```bash
npm install && npm run sfx
npm run sim -- setup          # the 3D engine, once per machine
npm run sheet -- --gpu
npm run render -- --gpu       # three shapes
npm run player -- --gpu       # out/simulation.player/index.html
```

In the player, press T during a simulation to take control of it and Esc to go
back to the same frame. Press Enter between 0:37 and 0:46 for a table of the settings.

The 3D models are by others, some under CC BY 4.0. Their makers are named on the
film's end card, in [ATTRIBUTION.md](../../ATTRIBUTION.md) and, after a render, in
`out/simulation.publish.json` with links.
