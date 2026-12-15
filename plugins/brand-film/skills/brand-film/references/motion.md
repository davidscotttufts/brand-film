# Motion: scenes, transitions, camera, beat and the player

`lib/motion.js` adds to `window.GFX` (load it after `lib/gfx.js`; the template
does). Like everything in a scene, every part is a pure function of film time
and seed: build it once, call its `render(t)` in yours. Colours and faces come
only from the brand's tokens; a colour in a part's params is refused.

Motion explains. Choose a part because it shows the line being said, use one
signature transition per film, and cut plainly everywhere else.

```bash
npm run motion -- list                # every scene, transition and camera move
npm run motion -- info annotated-chart    # its params, with an example
npm run motion -- sheet               # preview/motion-sheet.png: all of them in THIS brand
npm run motion -- reel                # the same, playing, as a page to open
```

Run `sheet` once the tokens are approved, and choose from it.

## Scenes

```js
const stat = GFX.scene($('stat'), 'stat-counter',
  { counter: { to: 17, suffix: ' weeks' }, label: 'From idea to production' },
  { at: 14.8, until: 19 });          // ground: 'stage' | 'card' to override its default
function renderBase(t) { stat(t); … }
```

The canvas fills the element, so give the element a size for each shape.
`fill` scenes lay out for any box. `design` scenes are drawn at 16:9 and centred;
on a 9:16 stage, give them a full-width 16:9 box. Before `at` a scene holds its
first frame and after `until` its last, so put it in a layer you show and hide.

| For | Scenes |
|---|---|
| A number | `stat-counter`, `keynote-digits`, `physics-bars` |
| Data | `annotated-chart` (bars or lines, a pencil note on one point) |
| A process | `iso-process` |
| A title or statement | `keynote-stage`, `keynote-caret`, `swiss-grid`, `paper-card`, `iso-card`, `bubble-card` |
| A mark or product | `logo-tiles`, `shape-morph`, `draw-on`, `hero-object` |
| A milestone | `confetti`, `pixel-confetti`, `achievement`, `coin-collect`, `quest-complete` |
| A quiet background | `fireflies`, `aurora`, `cherry-blossoms`, `clouds` |

The example params are placeholders. Every word and figure you pass is a claim:
take it from the source, like any other on-screen text.

## Transitions

```js
const cuts = GFX.transition.chain([$('s1'), $('s2'), $('s3')], [
  { id: 'clip-wipe', at: 6.0, d: 0.8 },
  { id: 'iris', at: 13.4 },           // d defaults to the effect's own length
]);
```

The chain owns its layers' opacity, transform, clip and z-index: make each layer
a full-stage sibling with its own background, and animate only what is inside.
`GFX.transition(outEl, inEl, id, opts)` does one. Camera and reveal transitions
(`whip-pan`, `push-through`, `portal`, `clip-wipe`, `light-sweep`) suit most
brands; the pixel ones (`iris`, `star-iris`, `blinds`, `diamond`, `dissolve`,
`crt-off`, `glitch`, `slash`, `shatter`, `burn-away`) suit a playful one. Nothing
a viewer must read should be on screen during one.

## Camera

```js
const push = GFX.camera($('product'), 'push-in', { at: 3, until: 9, focus: { x: 0.5, y: 0.3, width: 0.3, height: 0.3 } });
const depth = GFX.camera([far, mid, near], 'parallax', { at: 3, until: 9, factors: [0.35, 0.7, 1.4] });
```

| Use it to | Moves |
|---|---|
| Point at one thing | `push-in`, `crash-zoom`, `dive`, `inset` |
| Show the whole | `pull-back`, `top-down`, `oblique-tilt`, `orbit` |
| Go from A to B | `track`, `follow-path`, `station-hop`, `page-pan` |
| Give depth | `parallax`, `rack-focus` |
| Hold | `locked`; `rotate-quarter` turns the frame |

`parallax` and `rack-focus` take a list of layers, one per factor or depth. Two
moves return something for you to draw, through `GFX.camera.move(name, p, opts)`:
`inset` its lens, and `pull-back` how far to dim what is out of focus. Move once per scene.

## Curves, counters, reading time

- `GFX.ease.get('spring')(p)`: `linear`, `smooth`, `ease-out`, `ease-in-out`,
  `ease-out-expo`, `running-start`, `overshoot`, `spring`, `bounce`, `elastic`,
  `rush-from`, `slow-into`. All start at 0 and land exactly on 1. More in
  `GFX.ease.curves`.
- `GFX.ease.lagged(p, i, n, ratio)` staggers a list; `.track(keys)` is keyframes;
  `.monotone(keys)` never overshoots a key; `.rng(seed)` is the only randomness allowed.
- `GFX.count.text({ to: 4.2, decimals: 1, prefix: '$', suffix: 'M' }, p).text`
  never shows a figure outside its range, even on a spring.
- `GFX.reading.seconds(text)`: how long text must stay up. `npm run motion --
  reading` checks the whole film and exits 1 on text that leaves too soon.

## The beat

`npm run beats` analyses the score and the takes and writes `beats.js`; load it
before `lib/motion.js`. With no score, `--bpm 96` writes a steady grid.

- `GFX.beat.onBeat(t)`: the next beat within 0.6 s, for an accent or a cut.
- `GFX.beat.pulse(t)`: 1 on a beat, then falling. `GFX.beat.level(t)`: loudness, 0 to 1.
  `GFX.beat.meter(el)` draws it.
- `GFX.beat.pauseAt(t)`: the narrator's pause at t, if any.
- `GFX.beat.planCuts([{ at, earliest, latest }])` moves cuts later onto a beat,
  inside the slack you give, and says why when it can't.

**The voice wins.** Cue times come from the words; the beat only fills slack.
Run it again when the score or a take changes.

## Typed blocks

A supporting scene from data: up to six of `text`, `callout`, `stat`, `quote`,
`checklist`, `chart`, `image`, `table` and `flow`, laid out for the shape and revealed in turn.

```js
const facts = GFX.blocks($('facts'), [
  { id: 'weeks', kind: 'stat', value: 17, suffix: ' weeks', label: 'to the first release' },
  { id: 'why', kind: 'checklist', items: ['One team', 'One backlog'] },
], { at: 14.8, stagger: 0.8 });       // or a block's own `at`, from its word
```

```js
{ id: 'plans', kind: 'table', columns: [{ label: 'Plan' }, { label: 'Seats', align: 'end' }], rows: [['Basic', '5'], ['Team', '25']], source: 'Price list', date: '2026-01-02' }
{ id: 'steps', kind: 'flow', direction: 'right', steps: [{ label: 'Brief' }, { label: 'Draft', note: 'In a day' }, { label: 'Film' }] }
```

Rows and steps appear in turn (`each` seconds apart) and have their own events
for `GFX.cue`. An empty cell needs `allowBlank`; a table or flow too small to read
in its box is refused, with what to change (`direction: 'down'` on a tall stage).

## Simulations

`GFX.sim` is a 3D simulation as a part: a truck docking, a distribution centre,
a pick station. See `simulation.md`.

## Sound on what moves

`GFX.cue(stat, 'land', 'chime', -20)` is an `SFX` entry on a part's visible
event, so it follows the part when it is re-timed. `part.events` lists them (a
chain has `1:start`, `1:cut`, `1:end`; blocks use their ids). `npm run motion --
cues` fails on effects outside the film or piled up, and warns on one over a word.

## Chapters, details and the player

`npm run player` (after `npm run render`) writes `out/<basename>.player/`: the
scene itself, live and offline, for presenting or exploring.

```js
window.CHAPTERS = [{ at: 0, title: 'The problem' }, { at: 14.2, title: 'The proof' }];
window.BRANCHES = [{ id: 'pricing', label: 'See the pricing', from: [14.2, 21], d: 8 }];
window.renderBranch = (id, t) => { … };   // draw the detail; render(t) must hide it again
```

→ and ← (a clicker's PageDown and PageUp) go by chapter, 1–9 jump, Enter opens
the detail offered at that moment, Esc returns to the exact moment, B blacks the
screen, ? lists the keys. `#the-proof` and `#t=12.5` are links. A detail never
appears in the MP4, so never put a fact the film depends on in one.

## Reduced motion

`--reduced` on `render`, `preview` or `sheet`, or the viewer's own setting in the
player, sets `GFX.reduced`: scenes appear complete, cameras hold their end
framing, cuts are short crossfades and the beat is still. Your own motion should
check it too. A `--reduced` render writes the same file names, so move it first.

## Reuse and review

- `npm run motion -- save <name> <spec.json> "why it worked"` keeps a part in
  `scene-library.json` beside the house style; `library` lists, `insert <name>`
  prints it as scene code. A spec is `{ "kind": "scene", "id": …, "params": … }`,
  or kind `blocks`, `transition` or `camera`. Check its facts again in the new film.
- `npm run motion -- perf` times `render(t)`; over 33 ms the player can't keep up.
- `npm run motion -- retention <file.csv>` lines a published film's retention up
  with its chapters. It shows where viewers left, not why: look at the frames.
