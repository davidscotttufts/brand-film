/**
 * Pixel transitions, one per pixelfx screen transition: iris, star-iris,
 * blinds, diamond, dissolve, crt-off, glitch, slash, shatter, burn-away.
 * The overlay covers the screen, the scenes swap under it at `cut`, and it
 * uncovers (transitions-core.mjs). Drawn in the brand's colours (core.mjs).
 */
import { COVERED, make } from './transitions-core.mjs';
import * as blinds from '../vendor/pixelfx/src/fx/transitions/blinds.js';
import * as burnAway from '../vendor/pixelfx/src/fx/transitions/burn-away.js';
import * as crtOff from '../vendor/pixelfx/src/fx/transitions/crt-off.js';
import * as diamondWipe from '../vendor/pixelfx/src/fx/transitions/diamond-wipe.js';
import * as glitchWipe from '../vendor/pixelfx/src/fx/transitions/glitch-wipe.js';
import * as iris from '../vendor/pixelfx/src/fx/transitions/iris.js';
import * as pixelDissolve from '../vendor/pixelfx/src/fx/transitions/pixel-dissolve.js';
import * as shatterWipe from '../vendor/pixelfx/src/fx/transitions/shatter-wipe.js';
import * as slashWipe from '../vendor/pixelfx/src/fx/transitions/slash-wipe.js';
import * as starIris from '../vendor/pixelfx/src/fx/transitions/star-iris.js';

// Titles and summaries in brand-film's words.
const ABOUT = {
  iris: ['Iris', 'A lit iris closes to a spotlight, snaps shut, then pops open on the next scene.'],
  'star-iris': ['Star iris', 'A star-shaped iris closes on a point and opens again on the next scene.'],
  blinds: ['Blinds', 'Slats close across the frame and open again on the next scene.'],
  diamond: ['Diamond wipe', 'A lattice of diamonds grows to cover the frame, then shrinks away.'],
  dissolve: ['Pixel dissolve', 'Blocks of pixels fill the frame and clear again on the next scene.'],
  'crt-off': ['CRT off', 'The picture collapses to a line and a dot like an old screen, then comes back on.'],
  glitch: ['Glitch wipe', 'Torn, shifted bands sweep across and settle on the next scene.'],
  slash: ['Slash', 'A diagonal slash cuts across the frame and wipes to the next scene.'],
  shatter: ['Shatter', 'The frame cracks into shards that fall away to reveal the next scene.'],
  'burn-away': ['Burn away', 'An edge of embers burns across the frame and leaves the next scene behind.'],
};
const MODULES = { iris: iris, 'star-iris': starIris, blinds: blinds, diamond: diamondWipe, dissolve: pixelDissolve, 'crt-off': crtOff, glitch: glitchWipe, slash: slashWipe, shatter: shatterWipe, 'burn-away': burnAway };
// [name, module, first fully covered frame, last fully covered frame] at 30 fps (COVERED, transitions-core.mjs).
export const EFFECTS = Object.entries(COVERED).map(([name, [, first, last]]) => [name, MODULES[name], first, last]);

export const transitions = EFFECTS.map(([name, mod, first, last]) => make(name, mod, first, last, { title: ABOUT[name][0], summary: ABOUT[name][1] }));
/** What GFX.transition needs about each pixel transition: where the scenes swap and the effect's own length. */
export const TIMING = Object.freeze(Object.fromEntries(transitions.map(t => [t.id, Object.freeze({ cut: t.cut, seconds: t.seconds })])));
export const byId = Object.fromEntries(transitions.map(t => [t.id, t]));
export default transitions;
