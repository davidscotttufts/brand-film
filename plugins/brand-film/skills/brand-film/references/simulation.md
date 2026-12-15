# Simulation: 3D scenes that run

`GFX.sim` puts a working 3D simulation in a scene: a truck backing onto its
door, a distribution centre with the roof off, people picking, pallets going
into a trailer. The film's own page draws it, so the MP4 has every frame
exactly, and in the player a viewer can take control of it. It is drawn by
[openflow3d](https://github.com/davidscotttufts/openflow3d) (Apache-2.0), in
the brand's colours, with the brand's logo on the building and the trailers.

Use one when the thing being explained is a place where things move. For a
number or a list, a chart or a block says it faster.

## Start

```bash
npm run sim -- setup                 # the 3D engine, once per machine (about a minute)
npm run sim -- starters              # the ready-made simulations, and what to say to ask for one
npm run sim -- new truck-dock --id arrival --set docking=62  # into sims.json; prints the scene code
npm run sim -- show arrival          # its figures, names to pin to, settings and shots
npm run sheet -- --gpu               # look at it
```

| A person asks for | Starter | Settings |
|---|---|---|
| a truck arriving, our yard, dock doors | `truck-dock` | `doors`, `docking`, `forklifts` |
| our warehouse, how the building works | `distribution-centre` | `rate`, `pick`, `stations`, `trucks` |
| our pickers, goods to person, shuttles | `picking-station` | see `starters` |
| palletizing, wrapping, loading a trailer | `pallet-flow` | `rate`, `wrap`, `layers`, `forklifts` |

A starter is a generic, plausible layout, not the client's site: say so in the
film, and take every figure you show or say from the client's own sources.
Simulated figures are the simulation's, and are labelled as such.

## A scene

```html
<div id="yard" style="position:absolute; inset:0"></div>
<script src="lib/gfx.js"></script><script src="lib/motion.js"></script>
<script src="sim/build/data.js"></script><script src="sim/build/sim.js"></script>
<script>
const X = 1.5; // the live door, in metres: npm run sim -- show arrival prints it, and its number
const yard = GFX.sim(document.getElementById('yard'), 'arrival', {
  at: 4, until: 16,
  shots: [
    { id: 'road', at: 4, sim: [17, 43], title: 'In from the road',
      camera: { kind: 'follow', target: 'truck:door-live', back: -17, up: 2.6, side: 7, ahead: 4, fov: 34 } },
    { id: 'dock', at: { word: 'reverses', or: 9 }, sim: [43, 70], title: 'Back onto the door', note: 'At five times real time',
      camera: { kind: 'crane', target: [X, 1.6, 27], distance: 25, azimuth: 34, fromHeight: 1.8, toHeight: 9, fov: 36 } },
  ],
  pins: [{ on: [X, 5.5, 22.4], text: 'Door 4', note: 'ready to load', from: 11.5, until: 15, lift: 1.2 }],
  hud: [{ kpi: 'Pallets loaded' }],
});
function render(t) { yard(t); /* … */ }
</script>
```

Leave `shots` out and the starter's own tour is fitted to `at`–`until`. The
other options: `time`, `titles: false`, `place: 'bottom'` (the figures), `params`,
`controls`, `keep` (how much of the 16:9 width a narrower stage must show), `label`.

**Two clocks.** Camera, titles and callouts run on film time; trucks, people and
loads on simulation time. In a shot, `sim: [from, to]` runs those simulated
seconds over the shot; or `speed` goes on from the last shot (2 is twice real
time, 0 stops the world while the camera moves). `time: [[film, sim], …]` is one
curve across all the shots. If it isn't real time, say so on screen.

**On the voice.** Any `at`, `from` or `until` can be a narrated word:
`{ word, take, nth, edge: 'end', offset, or }`. `or` is the time to use before
the film has a voice. A word the narration doesn't say is an error.

**Cameras.** `orbit` (`around, radius, height, from, to` in degrees), `follow`
(`target, back, up, side, azimuth, ahead, smooth`; a negative `back` looks at the front), `dolly` (`from, to, target`),
`crane` (`target, distance, azimuth, fromHeight, toHeight`), `keys` (`keys: [{ at, position, target }]`), `hold`; all take `fov`
and `transition: { blend, ease, arc }`. Metres; y is up; the yard is at the far
z. Walls between the camera and an inside target fade by themselves. Every shape
is reframed for you; `tall: { … }` and `square: { … }` in a shot override camera
settings for that shape.

**Callouts** stay on their object: `on` is a name from `npm run sim -- show`
(`node:`, `truck:`, `vehicle:`) or a point in metres. `kpi` makes the note a live
figure. `lift` is how high above the object the line goes.

**Beside other parts.** The scene is a layer like any other: lower thirds,
blocks, transitions and `GFX.cue` go on top of it. Keep text off moving objects.

## Render

```bash
npm run render -- --gpu              # drawn by the graphics card
npm run render                       # drawn by the processor: the same film, far slower
npm run sheet -- --quality draft     # no shadows or finishing, to check timing only
```

Frame *t* looks the same whichever frame was drawn before it. Two machines, or
the two ways of drawing, can differ in a few edge pixels, so make one film on
one machine. Render refuses to start while the engine is missing;
`npm run doctor` says how to get it.

## The player

`npm run player -- --gpu` after the render. The film plays as directed; during a
simulation there is a **Take control** button (T). It opens the same simulation,
at the same second and from the same view: run or stop it, move through its time,
change its settings, turn and zoom the camera, click a machine or a load. Esc goes
back to the exact frame. Space, comma, full stop, arrows, + and −, and R work too.

With reduced motion the simulation waits for Run and cameras hold their framing.
Small touch screens draw without shadows ("Light drawing"). A browser without
WebGL shows each shot's picture with the same words, and no Take control.

## Your own simulation

`sims.json` takes any openflow3d scenario instead of a starter; `npm run sim`
checks it and names what is wrong.

```json
{ "sims": { "line": { "scenario": "sim/line.json", "cinema": "sim/line.cinema.json", "dress": "sim/line.dress.json",
    "tour": "sim/line.tour.json", "models": { "people": "sample:people", "prop:arm": "models/arm.glb" } } } }
```

- `scenario`: the layout and flow ([format](https://github.com/davidscotttufts/openflow3d/blob/main/docs/data.md)).
  `cinema`: the building, the trucks and the hour. `tour`: shots. `dress`: what is
  only scenery: `racks`, `doors`, `sign`, `people`, `vehicles`, `props`.
- `models` replaces a part by its name: `tractor`, `forklift`, `vehicle:forklift`,
  `load:case`, `load:pallet`, `load:tote`; `null` leaves one out. `prop:<name>` is
  equipment of your own, placed by `dress.props`:
  `{ "model": "prop:arm", "at": [3.4, 13], "yaw": 90, "clip": "Pick", "speed": 1 }`.
  A clip in the GLB runs on simulation time.
- GLB, in metres, y up. Meshopt compression is fine; Draco and KTX2 are not
  supported. A model needs its credit in `asset.copyright`, or in the private manifest.

## A client's own assets

A client's models, layouts and animations are theirs. Keep the film in a
private folder, and the files in `assets/private/`, which git ignores:

```
film.json                      "visibility": "private"
assets/private/manifest.json   { "assets": { "arm": { "file": "models/arm.glb", "kind": "model",
                                 "credit": "Supplied by the client", "licence": "client", "expires": "2027-01-31" } } }
assets/private/models/arm.glb
```

Refer to one by name, never by path: `"prop:arm": "private:arm"`, or
`"scenario": "private:hall"`. `kind` is `model`, `layout`, `animation` or `image`;
`expires` is optional.

`lint`, `sim`, `render`, `preview` and `player` refuse a film that uses a private asset and isn't
marked private, a path straight into the folder, a name not in the manifest, and
an asset past its date. Credits go into `out/<basename>.publish.json`.

**The finished files carry the assets.** An MP4 shows them, and a player folder
contains the models themselves (`sim/build/data.js`). Share a player only with
people who may have the models; send the MP4 to everyone else. Marking a film
public is the client's decision: ask.

## Before you show it

Read the sheet in every shape: is the thing the title names on screen, and busy?
(Step through `show`'s seconds until it is.) Does a callout cover a figure? Is a
wall between the camera and the work? Is the text clear of the moving parts?
