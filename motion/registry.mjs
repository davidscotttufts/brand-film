/**
 * Every canvas scene and transition in the motion library, by id. GFX.scene
 * and GFX.transition look parts up here; `npm run motion -- list` prints it;
 * tests/motion-*.test.mjs check every entry.
 */
import statCounter from './scenes/stat-counter.mjs';
import keynoteStage from './scenes/keynote/keynote-stage.mjs';
import keynoteDigits from './scenes/keynote/keynote-digits.mjs';
import keynoteCaret from './scenes/keynote/keynote-caret.mjs';
import swissGrid from './scenes/swiss/swiss-grid.mjs';
import shapeMorph from './scenes/morph/shape-morph.mjs';
import drawOn from './scenes/morph/draw-on.mjs';
import annotatedChart from './scenes/dataviz/annotated-chart.mjs';
import isoProcess from './scenes/iso/iso-process.mjs';
import physicsBars from './scenes/physics/physics-bars.mjs';
import logoTiles from './scenes/physics/logo-tiles.mjs';
import confetti from './scenes/physics/confetti.mjs';
import heroObject from './scenes/hero/hero-object.mjs';
import paperCard from './scenes/cards/paper-card.mjs';
import isoCard from './scenes/cards/iso-card.mjs';
import bubbleCard from './scenes/cards/bubble-card.mjs';
import pixelAccents from './pixel/accents.mjs';
import pixelLoops from './pixel/loops.mjs';
import cameraTransitions from './transitions/camera-transitions.mjs';
import revealTransitions from './transitions/reveal-transitions.mjs';
import pixelTransitions from './pixel/transitions.mjs';

/** [part, its source file relative to motion/], for the source scan in the tests. */
export const SOURCES = [
  [statCounter, 'scenes/stat-counter.mjs'],
  [keynoteStage, 'scenes/keynote/keynote-stage.mjs'], [keynoteDigits, 'scenes/keynote/keynote-digits.mjs'], [keynoteCaret, 'scenes/keynote/keynote-caret.mjs'],
  [swissGrid, 'scenes/swiss/swiss-grid.mjs'],
  [shapeMorph, 'scenes/morph/shape-morph.mjs'], [drawOn, 'scenes/morph/draw-on.mjs'],
  [annotatedChart, 'scenes/dataviz/annotated-chart.mjs'], [isoProcess, 'scenes/iso/iso-process.mjs'],
  [physicsBars, 'scenes/physics/physics-bars.mjs'], [logoTiles, 'scenes/physics/logo-tiles.mjs'], [confetti, 'scenes/physics/confetti.mjs'],
  [heroObject, 'scenes/hero/hero-object.mjs'],
  [paperCard, 'scenes/cards/paper-card.mjs'], [isoCard, 'scenes/cards/iso-card.mjs'], [bubbleCard, 'scenes/cards/bubble-card.mjs'],
  ...pixelAccents.map((x) => [x, 'pixel/accents.mjs']), ...pixelLoops.map((x) => [x, 'pixel/loops.mjs']),
  ...cameraTransitions.map((x) => [x, 'transitions/camera-transitions.mjs']), ...revealTransitions.map((x) => [x, 'transitions/reveal-transitions.mjs']),
  ...pixelTransitions.map((x) => [x, 'pixel/transitions.mjs']),
];

export const scenes = [statCounter, keynoteStage, keynoteDigits, keynoteCaret, swissGrid, shapeMorph, drawOn, annotatedChart, isoProcess,
  physicsBars, logoTiles, confetti, heroObject, paperCard, isoCard, bubbleCard, ...pixelAccents, ...pixelLoops];
export const transitions = [...cameraTransitions, ...revealTransitions, ...pixelTransitions];

const index = new Map();
for (const x of [...scenes, ...transitions]) {
  if (index.has(x.id)) throw new Error(`two motion parts share the id "${x.id}"`);
  index.set(x.id, x);
}
export const sceneIds = scenes.map((s) => s.id);
export const transitionIds = transitions.map((t) => t.id);
export const sceneById = (id) => (scenes.includes(index.get(id)) ? index.get(id) : undefined);
export const transitionById = (id) => (transitions.includes(index.get(id)) ? index.get(id) : undefined);
