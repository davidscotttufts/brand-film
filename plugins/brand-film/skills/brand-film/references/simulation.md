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
    { id: 'road', at: 4, sim: [12.6, 17.5], title: 'In from the road',
      camera: { kind: 'keys', fov: 40, keys: [{ at: 0, position: [-29, 5.2, 79], target: 'truck:door-live' }, { at: 5, position: [-26, 5.8, 79], target: 'truck:door-live' }] } },
    { id: 'dock', at: { word: 'reverses', or: 9 }, sim: [45, 67], title: 'Back onto the door', note: 'Docking, sped up',
      camera: { kind: 'keys', fov: 42, keys: [{ at: 0, position: [X + 15.5, 0.5, 49], target: 'truck:door-live' }, { at: 7, position: [X + 8.6, 2.4, 44], target: [X, 1.6, 29] }] } },
  ],
  pins: [{ on: [X, 4.2, 22.4], text: 'Door 4', note: 'ready to load', from: 13, until: 15.6, lift: 1.8 }],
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
and `transition: { blend, ease, arc }`. Metres; y is up, and 0 is the hall floor (the yard
is 1.2 m lower); the yard is at the far z. In a key, `position` and `target` are a point or a
name: `truck:<dock>`, `vehicle:<fleet>/<i>`, `node:<id>`, or `loader:<dock>`, the forklift
loading that trailer. A camera below the roof gets the hall's lamps, one outside the sky;
a wall between an outside camera and an inside target clears. Every shape is reframed
for you; `tall: { … }` and `square: { … }` in a shot override camera settings for that shape.

**Callouts** stay on their object: `on` is a name from `npm run sim -- show`
(`node:`, `truck:`, `vehicle:`) or a point in metres. `kpi` puts a live figure in the
note, after its words. `lift` is how high above the object the line goes.

**Credits.** Some of the models are CC BY: their makers must be named. Put
`GFX.credits(document.getElementById('credits'))` in an element of the end card; it
fills in the names and the licence. If the film only ever runs with its description, say
`"publish": { "credits": "description" }` in `film.json` and paste the description from
`out/<basename>.publish.json`. Lint warns when a film does neither.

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

## The site's look

In `sims.json`, beside `starter` and `params`:

```json
"arrival": { "starter": "truck-dock", "look": "natural",
  "theme": { "colors": { "wall": "#dfe3e5", "band": "#1d3a4f", "vest": "#ff7a00" }, "logo": { "src": "assets/sign.png", "width": 9 } },
  "models": { "forklift": { "src": "models/truck.glb", "reach": 1.1 }, "person": null } }
```

- `look`: `golden` (the starters' own), `natural`, `interior` or `crisp`, or numbers for
  `exposure`, `contrast`, `saturation`, `warmth`, `bloom`, `occlusion`, `vignette`, `blur`, `focus`
  and `interior` (0 sky, 1 lamps), each a value or `[[simulated second, value], …]`. What you
  leave out follows the camera.
- `theme`: without it, colours and logo are the brand's. Colours: `wall`, `band`, `roof`, `door`,
  `floor`, `line`, `walkway`, `steel`, `rack`, `beam`, `yard`, `safety`, `accent`, `vest`, `cab`, `trailer`, `stripe`.
  `surfaces`: a picture tiled over the `floor`, `wall`, `yard`, `apron` or `grass` (`map`, `tile` in metres).
- `models`: `tractor`, `trailer`, `forklift`, `agv`, `person`, `pallet`, `case`, or a slot such as
  `load:tote` or `node:<id>`. `null` gives the plain built-in shape. A tractor of your own says how
  it lies: `node`, `rotateY` to face +x, `hitch`, `steer` and `wheels` (names of its parts).

## Your own simulation

`sims.json` takes any openflow3d scenario instead of a starter; `npm run sim`
checks it and names what is wrong.

```json
{ "sims": { "line": { "scenario": "sim/line.json", "cinema": "sim/line.cinema.json", "dress": "sim/line.dress.json",
    "tour": "sim/line.tour.json", "models": { "people": "sample:people", "prop:arm": "models/arm.glb" } } } }
```

- `scenario`: the layout and flow ([format](https://github.com/davidscotttufts/openflow3d/blob/main/docs/data.md)).
  `cinema`: the site ([format](https://github.com/davidscotttufts/openflow3d/blob/main/docs/cinema.md)):
  `"building": { …, "style": "warehouse" }`, `yard`, `interior` (racks, zones, stock), `people`, `loaders`,
  `trucks`, `wrappers`, `sky`, `look`, `theme`. Copy a starter's from `npm run sim -- show <id> --json`.
  `tour`: shots. `dress`: what the page places itself: `props`, `vehicles`.
- `models` as above. `prop:<name>` is equipment of your own, placed by `dress.props`:
  `{ "model": "prop:arm", "at": [3.4, 13], "yaw": 90, "clip": "Pick", "speed": 1 }`.
  A clip in the GLB runs on simulation time.
- A `cinema` from 1.6, with none of the new parts, is drawn as it was, with its `dress` of
  `racks`, `doors`, `sign` and `people`.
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
