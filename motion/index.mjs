/**
 * The motion library's entry. In the film's page, lib/motion.js (built from
 * these modules) calls install(window) and adds to window.GFX:
 *
 *   GFX.scene(el, id, params, { at, until, ground })   a canvas scene, render(t)
 *   GFX.scene.ids / .info(id) / .example(id)            the catalog
 *   GFX.transition(outEl, inEl, id, { at, d, params })  a transition between two layers
 *   GFX.transition.chain(layers, steps)                 a chain of them
 *   GFX.camera(el, move, { at, until, …opts })          a camera move; GFX.camera.move(name, p, opts) is the pure transform
 *   GFX.ease(v)  (lib/gfx.js) and GFX.ease.get(name), .names, .curves.easeOutBounce…, .spring, .lagged, .sequence, .monotone, .track, .squish, .rng
 *   GFX.count.text(spec, k), .value, .format            counters that land exactly on their value
 *   GFX.reading.seconds(text), .report(items)           how long words must stay on screen
 *   GFX.beat.pulse(t), .level(t), .onBeat(t), .snap(t), .meter(el), .planCuts(cuts)   motion on the music (npm run beats)
 *   GFX.blocks(el, blocks, { at, stagger })             typed blocks laid out and revealed
 *   GFX.sim(el, id, { at, until, shots, pins, hud })    a 3D simulation scene (npm run sim; references/simulation.md)
 *   GFX.cue(part, event, effect, gainDb)                a sound effect on a part's visible event
 *   GFX.nav.*, GFX.player()                             chapters, branches and the interactive player
 *   GFX.reduced                                         true when this render asked for reduced motion
 *
 * In Node, import the modules (or this file) directly; see references/motion.md.
 */
import * as easing from './core/easing.mjs';
import * as counter from './core/counter.mjs';
import * as readability from './core/readability.mjs';
import * as camera from './core/camera.mjs';
import * as physics from './core/physics.mjs';
import * as beat from './beat.mjs';
import * as nav from './nav.mjs';
import * as blocks from './blocks.mjs';
import * as cues from './cues.mjs';
import * as registry from './registry.mjs';
import { palette, TEST_TOKENS } from './tokens.mjs';
import { problems } from './schema.mjs';
import { mountScene, mountTransition, mountChain, mountCamera, cameraMove, beatApi, mountBlocks, pageTokens, reducedMotion } from './dom.mjs';
import * as simulation from './sim.mjs';
import { mountSim, simsDrawn, simsReady } from './sim-mount.mjs';
import { startPlayer } from './player.mjs';

export { easing, counter, readability, camera, physics, beat, nav, blocks, cues, registry, simulation, palette, TEST_TOKENS, problems };

export const VERSION = '1.7.0';

/** What the catalog says about a scene or transition (no functions): { id, kind, title, summary, fit, ground, params, example, events }. */
export function info(id) {
  const s = registry.sceneById(id), tr = registry.transitionById(id), x = s ?? tr;
  if (!x) return null;
  return {
    id: x.id, kind: s ? 'scene' : 'transition', title: x.title, summary: x.summary,
    ...(s ? { fit: s.fit, ground: s.ground } : { seconds: tr.seconds ?? 0.8, cut: tr.cut ?? 0.5, overlay: Boolean(tr.overlay) }),
    params: x.params, example: x.example, events: s?.events ? s.events(s.example).map((e) => e.name) : [],
  };
}

/** Adds the motion parts to root.GFX (lib/gfx.js makes GFX; this extends it). */
export function install(root) {
  const G = root.GFX ?? (root.GFX = {});
  const scene = (el, id, params, opts) => mountScene(root, el, id, params, opts);
  scene.ids = registry.sceneIds;
  scene.info = info;
  scene.example = (id) => structuredClone(registry.sceneById(id)?.example);
  const transition = (outEl, inEl, id, opts) => mountTransition(root, outEl, inEl, id, opts);
  transition.chain = (layers, steps) => mountChain(root, layers, steps);
  transition.ids = registry.transitionIds;
  transition.info = info;
  transition.composite = (id, p, params = {}) => registry.transitionById(id)?.composite(p, params);
  const cam = (el, move, opts) => mountCamera(root, el, move, opts);
  cam.move = cameraMove;
  cam.moves = camera.CAMERA_MOVES;
  cam.matrix = camera.toCanvasMatrix;
  cam.settle = camera.dampedSettle;

  const ease = typeof G.ease === 'function' ? G.ease : (v) => easing.ease('ease-in-out', v);
  Object.assign(ease, {
    get: (name) => { if (!easing.EASINGS[name]) throw new Error(`no easing "${name}": choose one of ${easing.easingNames.join(', ')}`); return (v) => easing.ease(name, v); },
    by: easing.ease, names: easing.easingNames, curves: Object.fromEntries(Object.entries(easing).filter(([, f]) => typeof f === 'function')), spring: easing.spring, lagged: easing.lagged, sequence: easing.sequenceTimings,
    monotone: easing.monotone, track: easing.track, squish: easing.squish, rng: easing.mulberry32, settle: camera.dampedSettle,
  });

  Object.assign(G, {
    scene, transition, camera: cam, ease,
    count: { text: counter.counterText, value: counter.counterValue, format: counter.formatNumber, checked: counter.checkedCounter },
    reading: { seconds: readability.readingSeconds, report: readability.readingReport, issues: readability.readingIssues, defaults: readability.READING_DEFAULTS },
    physics: { ...physics },
    beat: beatApi(root),
    blocks: (el, list, opts) => mountBlocks(root, el, list, opts),
    sim: Object.assign((el, id, opts) => mountSim(root, el, id, opts), { ...simulation }),
    simsReady: () => simsReady(root),
    simsDrawn: () => simsDrawn(root),
    cue: cues.cueOn,
    cueIssues: cues.cueIssues,
    nav: { ...nav },
    player: (opts) => startPlayer(root, opts),
    tokens: () => pageTokens(),
    motion: { version: VERSION, info, part: (id) => registry.sceneById(id) ?? registry.transitionById(id), palette, TEST_TOKENS },
  });
  Object.defineProperty(G, 'reduced', { configurable: true, enumerable: true, get: () => reducedMotion(root) });
  return G;
}
