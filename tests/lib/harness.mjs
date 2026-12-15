// Conformance checks for the motion library's canvas scenes and transitions,
// run in Node on a recording canvas (tape.mjs). Each check returns a list of
// plain-language failures; empty means the part conforms.
//
// Scene module shape (motion/scenes/**):
//   export default {
//     id: 'stat-counter', title, summary,
//     fit: 'fill' | 'design', ground: 'stage' | 'card',
//     params: <JSON schema: content and motion only, never colours or faces>,
//     example: <params the catalog and these tests use>,
//     style(T, params) → the colours and faces the draw needs, from palette T,
//     init(ctx, env) → { draw({ phase, params, width, height }), dispose() },
//     text(params, phase) → what is on screen (≤ 1000 characters),
//     events?(params) → [{ name, phase }],
//   }
// Transition module shape (motion/transitions/**, motion/pixel/transitions*):
//   export default { id, title, summary, params, example, style?(T, params), cut?,
//     composite(progress, params) → { outgoing, incoming, order }, overlay?: <scene> }
import { readFileSync } from 'node:fs';
import { createTapeContext } from './tape.mjs';
import { palette, TEST_TOKENS } from '../../motion/tokens.mjs';
import { problems } from '../../motion/schema.mjs';

const FORBIDDEN_SOURCE = [
  [/\bMath\.random\b/, 'Math.random (seed randomness from params with mulberry32)'],
  [/\bDate\b(?!\w)/, 'Date (no clocks: motion comes only from phase)'],
  [/\bperformance\s*\.\s*now\b/, 'performance.now'],
  [/\brequestAnimationFrame\b/, 'requestAnimationFrame'],
  [/\bset(?:Timeout|Interval)\b/, 'timers'],
  [/\bfetch\s*\(/, 'fetch'], [/\bXMLHttpRequest\b/, 'XMLHttpRequest'], [/\bWebSocket\b/, 'WebSocket'],
  [/\blocalStorage\b|\bsessionStorage\b|\bindexedDB\b/, 'storage'],
  [/\beval\s*\(|\bnew\s+Function\b|\bFunction\s*\(/, 'eval / Function'],
  [/\bimport\s*\(/, 'dynamic import'],
  [/\bdocument\b|\bwindow\b/, 'DOM access outside the given canvas'],
  [/\bgetImageData\b/, 'getImageData (reading pixels back from the canvas)'],
];

/** Static scan of a module's source. Comments are stripped first, so documentation may name forbidden things. */
export function scanSource(path) {
  const src = readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
  return FORBIDDEN_SOURCE.filter(([re]) => re.test(src)).map(([, what]) => `${path}: uses ${what}`);
}

const BLOCKED = ['fetch', 'XMLHttpRequest', 'WebSocket', 'localStorage', 'sessionStorage', 'indexedDB', 'eval', 'requestAnimationFrame', 'setTimeout', 'setInterval'];
/** Runs `fn` with clocks, randomness, network, storage and eval made to throw. */
export function sandboxed(fn) {
  const saved = new Map(), trap = (name) => () => { throw Error(`A scene may not use ${name}.`); };
  const patch = (obj, key, name) => { saved.set([obj, key], Object.getOwnPropertyDescriptor(obj, key)); Object.defineProperty(obj, key, { configurable: true, writable: true, value: trap(name) }); };
  patch(Math, 'random', 'Math.random');
  patch(Date, 'now', 'Date.now');
  if (globalThis.performance) patch(globalThis.performance, 'now', 'performance.now');
  for (const name of BLOCKED) patch(globalThis, name, name);
  const RealDate = globalThis.Date;
  globalThis.Date = new Proxy(RealDate, { construct() { throw Error('A scene may not use Date.'); }, apply() { throw Error('A scene may not use Date.'); } });
  try { return fn(); } finally {
    globalThis.Date = RealDate;
    for (const [[obj, key], desc] of saved) { if (desc) Object.defineProperty(obj, key, desc); else delete obj[key]; }
  }
}

/** The params a scene draws with: its style from the brand palette, then the public params over it. */
export const drawParams = (scene, params = scene.example, tokens = TEST_TOKENS[0], ground = scene.ground ?? 'stage') =>
  ({ ...(scene.style ? scene.style(palette(tokens, ground), params ?? {}) : {}), ...(params ?? {}) });

const frame = (params, phase, width = 1280, height = 720) => ({ phase, params, width, height });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Every colour the draws in `tape` paint with (fill, stroke, shadow and gradient stops). */
export function tapeColours(tape) {
  const out = new Set();
  for (const op of tape) {
    if (op[0] === '=' && ['fillStyle', 'strokeStyle', 'shadowColor'].includes(op[1]) && typeof op[2] === 'string' && !/^(createLinearGradient|createRadialGradient|createConicGradient)#/.test(op[2])) out.add(op[2]);
    if (op[0] === 'addColorStop') out.add(op[3]);
  }
  return out;
}
/** A colour every brand may use: white or black at any opacity (light and shadow), or nothing. */
export const neutral = (c) => {
  const s = String(c).replace(/\s+/g, '').toLowerCase();
  return /^(#fff|#ffffff|#000|#000000|transparent|white|black)$/.test(s)
    || /^rgba?\((255,255,255|0,0,0)(,[\d.]+)?\)$/.test(s)
    || /^rgba\(\d+,\d+,\d+,0\)$/.test(s);
};

/** Text boxes a tape paints, in canvas pixels (approximate widths, as tape.mjs measures). */
export function textBoxes(tape) {
  let m = [1, 0, 0, 1, 0, 0], font = 10, align = 'start';
  const stack = [], out = [];
  const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const pt = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  for (const op of tape) {
    const [name, ...a] = op;
    if (name === 'save') stack.push([m, font, align]);
    else if (name === 'restore') [m, font, align] = stack.pop() ?? [m, font, align];
    else if (name === 'translate') m = mul(m, [1, 0, 0, 1, a[0], a[1]]);
    else if (name === 'scale') m = mul(m, [a[0], 0, 0, a[1], 0, 0]);
    else if (name === 'rotate') m = mul(m, [Math.cos(a[0]), Math.sin(a[0]), -Math.sin(a[0]), Math.cos(a[0]), 0, 0]);
    else if (name === 'transform') m = mul(m, a);
    else if (name === 'setTransform') m = a.length === 6 ? a : [1, 0, 0, 1, 0, 0];
    else if (name === 'resetTransform') m = [1, 0, 0, 1, 0, 0];
    else if (name === '=' && a[0] === 'font') font = Number(/(\d+(?:\.\d+)?)px/.exec(a[1])?.[1] ?? 10);
    else if (name === '=' && a[0] === 'textAlign') align = a[1];
    else if (name === 'fillText' && String(a[0]).trim()) {
      const w = String(a[0]).length * font * 0.55, x0 = align === 'center' ? a[1] - w / 2 : align === 'right' || align === 'end' ? a[1] - w : a[1];
      const corners = [pt(x0, a[2] - font * 0.8), pt(x0 + w, a[2] - font * 0.8), pt(x0, a[2] + font * 0.2), pt(x0 + w, a[2] + font * 0.2)];
      out.push({ text: String(a[0]), x0: Math.min(...corners.map((c) => c[0])), x1: Math.max(...corners.map((c) => c[0])), y0: Math.min(...corners.map((c) => c[1])), y1: Math.max(...corners.map((c) => c[1])) });
    }
  }
  return out;
}

/** Draws `scene` at `phase` on a fresh tape; returns { tape, paints, leaks, balanced }. */
export function drawOnce(scene, { params = drawParams(scene), phase = 0.5, size = [1280, 720] } = {}) {
  const t = createTapeContext(...size), inst = scene.init(t.ctx, { pixelRatio: 1 });
  t.begin(); inst.draw(frame(params, phase, ...size));
  const r = { tape: t.tape(), paints: t.paints(), leaks: t.inheritedReads(), balanced: t.balanced() };
  inst.dispose();
  return r;
}

/** Checks one scene against the contract. `sourcePath` adds the static scan. */
export function checkScene(scene, { phases = [0, 0.13, 0.25, 0.5, 0.61, 0.75, 0.99, 1], steps = 24, size = [1280, 720], sourcePath } = {}) {
  const fail = [], [width, height] = size;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(scene?.id ?? '')) fail.push(`id "${scene?.id}" must be lower-case words joined by hyphens.`);
  if (scene?.context !== '2d') fail.push('context must be "2d".');
  if (!['fill', 'design'].includes(scene?.fit)) fail.push('fit must be "fill" or "design".');
  if (!['stage', 'card'].includes(scene?.ground)) fail.push('ground must be "stage" or "card".');
  if (!scene?.title || !scene?.summary) fail.push('a scene needs a title and a one-line summary.');
  if (typeof scene?.init !== 'function' || typeof scene?.text !== 'function' || typeof scene?.style !== 'function') { fail.push('init, text and style must be functions.'); return fail; }
  const exampleProblems = problems(scene.params, scene.example);
  if (exampleProblems.length) fail.push(`the example does not pass the params schema: ${exampleProblems.join('; ')}`);
  if (sourcePath) fail.push(...scanSource(sourcePath));
  const params = drawParams(scene);
  const make = () => { const t = createTapeContext(width, height); const inst = sandboxed(() => scene.init(t.ctx, { pixelRatio: 1 })); return { t, inst }; };
  const drawTape = (t, inst, p) => { t.begin(); sandboxed(() => inst.draw(frame(params, p, width, height))); return { tape: t.tape(), leaks: t.inheritedReads(), balanced: t.balanced() }; };
  let probe;
  try { probe = make(); } catch (e) { return [...fail, `init threw: ${e.message}`]; }
  if (!probe.inst || typeof probe.inst.draw !== 'function' || typeof probe.inst.dispose !== 'function') return [...fail, 'init must return { draw, dispose }.'];
  // Seek equality: a jump to p draws the same as stepping 0 → p.
  for (const p of phases) {
    let jumped, stepped;
    try {
      const a = make(); jumped = drawTape(a.t, a.inst, p);
      const b = make(); for (let i = 0; i < steps; i++) drawTape(b.t, b.inst, (p * i) / steps); stepped = drawTape(b.t, b.inst, p);
    } catch (e) { fail.push(`draw at phase ${p} threw: ${e.message}`); continue; }
    if (!same(jumped.tape, stepped.tape)) fail.push(`seek equality failed at phase ${p}: drawing after a jump differs from drawing after stepping.`);
    if (jumped.leaks.length) fail.push(`at phase ${p} the draw paints with state it never set (${jumped.leaks.join(', ')}).`);
    if (!jumped.balanced) fail.push(`at phase ${p} save() and restore() are unbalanced.`);
  }
  // Two instances on one canvas: drawing the other one in between changes nothing.
  try {
    const t = createTapeContext(width, height), a = scene.init(t.ctx, { pixelRatio: 1 }), b = scene.init(t.ctx, { pixelRatio: 1 });
    const solo = drawTape(t, a, 0.42).tape; drawTape(t, b, 0.9); const again = drawTape(t, a, 0.42).tape;
    if (!same(solo, again)) fail.push('interleaving failed: the same frame drew differently after another instance drew on the canvas.');
    a.dispose(); a.dispose(); b.dispose();
  } catch (e) { fail.push(`interleaving or dispose threw: ${e.message} (dispose must be safe to call twice).`); }
  try { const { t, inst } = make(); t.begin(); inst.draw(frame(params, 0.5, width, height)); if (t.paints() === 0) fail.push('nothing is painted at phase 0.5.'); } catch { /* reported above */ }
  for (const p of [0, 0.5, 1]) {
    let s1, s2; try { s1 = sandboxed(() => scene.text(params, p)); s2 = sandboxed(() => scene.text(params, p)); } catch (e) { fail.push(`text threw: ${e.message}`); break; }
    if (typeof s1 !== 'string' || s1.length > 1000) fail.push('text must return a string of at most 1000 characters.');
    if (s1 !== s2) fail.push('text must be pure.');
  }
  return fail;
}

/**
 * Token-only colour: the scene drawn for two different brands, on its ground.
 * Any colour painted for both brands did not come from the brand; it must be
 * white or black (light, shadow) or transparent. Returns the offending colours.
 */
export function fixedColours(scene, { params = scene.example, phases = [0.1, 0.35, 0.6, 0.9], size = [1280, 720], ground = scene.ground } = {}) {
  const run = (tokens) => {
    const all = new Set();
    for (const phase of phases) for (const c of tapeColours(drawOnce(scene, { params: drawParams(scene, params, tokens, ground), phase, size }).tape)) all.add(c);
    return all;
  };
  const a = run(TEST_TOKENS[0]), b = run(TEST_TOKENS[1]);
  return [...a].filter((c) => b.has(c) && !neutral(c));
}

/** Text drawn outside the canvas at any of the phases, for a width × height box. */
export function textOutside(scene, [width, height], { params = drawParams(scene), phases = [0.25, 0.5, 0.75, 1], slack = 0.02 } = {}) {
  const out = [];
  for (const phase of phases) {
    for (const b of textBoxes(drawOnce(scene, { params, phase, size: [width, height] }).tape)) {
      if (b.x0 < -slack * width || b.x1 > width * (1 + slack) || b.y0 < -slack * height || b.y1 > height * (1 + slack)) out.push(`"${b.text.slice(0, 30)}" at phase ${phase} (${b.x0.toFixed(0)}–${b.x1.toFixed(0)} × ${b.y0.toFixed(0)}–${b.y1.toFixed(0)} in ${width}×${height})`);
    }
  }
  return out;
}

const near = (a, b) => Math.abs(a - b) < 1e-9;
const shown = (c) => c && near(c.opacity, 1) && near(c.x ?? 0, 0) && near(c.y ?? 0, 0) && near(c.scale ?? 1, 1) && near(c.rotate ?? 0, 0) && !c.clip;
const hidden = (c) => c && near(c.opacity, 0);
function validComposite(c) {
  if (!c || !Number.isFinite(c.opacity) || c.opacity < 0 || c.opacity > 1) return false;
  for (const k of ['x', 'y', 'scale', 'rotate']) if (c[k] !== undefined && !Number.isFinite(c[k])) return false;
  if (c.clip && !(c.clip.kind === 'inset' || c.clip.kind === 'circle')) return false;
  return true;
}

/** Checks one transition: purity, the closed composite vocabulary, continuity at 0 and 1, and its overlay. */
export function checkTransition(transition, { sourcePath } = {}) {
  const fail = [];
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(transition?.id ?? '')) fail.push(`id "${transition?.id}" must be lower-case words joined by hyphens.`);
  if (!transition?.title || !transition?.summary) fail.push('a transition needs a title and a one-line summary.');
  if (typeof transition?.composite !== 'function') return [...fail, 'composite must be a function.'];
  const exampleProblems = problems(transition.params, transition.example);
  if (exampleProblems.length) fail.push(`the example does not pass the params schema: ${exampleProblems.join('; ')}`);
  if (sourcePath) fail.push(...scanSource(sourcePath));
  const params = drawParams(transition);
  for (let i = 0; i <= 40; i++) {
    const p = i / 40; let a, b;
    try { a = sandboxed(() => transition.composite(p, params)); b = sandboxed(() => transition.composite(p, params)); } catch (e) { fail.push(`composite(${p}) threw: ${e.message}`); break; }
    if (!same(a, b)) { fail.push(`composite(${p}) is not pure.`); break; }
    if (!validComposite(a.outgoing) || !validComposite(a.incoming) || !['incoming-over', 'outgoing-over'].includes(a.order)) { fail.push(`composite(${p}) is outside the closed vocabulary (opacity, x, y, scale, rotate, inset/circle clip, order).`); break; }
  }
  const c0 = transition.composite(0, params), c1 = transition.composite(1, params);
  if (!shown(c0.outgoing) || !hidden(c0.incoming)) fail.push('continuity: at progress 0 the outgoing scene must show unchanged and the incoming must be invisible.');
  if (!shown(c1.incoming) || !hidden(c1.outgoing)) fail.push('continuity: at progress 1 the incoming scene must show unchanged and the outgoing must be invisible.');
  if (transition.cut !== undefined && !(transition.cut > 0 && transition.cut < 1)) fail.push('cut must be inside (0, 1).');
  if (transition.overlay) {
    const ov = { ...transition.overlay, style: transition.style ?? transition.overlay.style ?? (() => ({})) };
    for (const p of [0, 1]) {
      const r = drawOnce(ov, { params, phase: p });
      if (r.tape.some((op) => ['fill', 'fillRect', 'fillText', 'stroke', 'strokeRect', 'drawImage', 'putImageData', 'strokeText'].includes(op[0]))) fail.push(`continuity: the overlay must draw nothing at progress ${p}.`);
    }
    // Seek equality for the overlay too: a jump draws what stepping there draws.
    for (const p of [0.3, 0.55, 0.8]) {
      const a = drawOnce(ov, { params, phase: p }).tape;
      const t = createTapeContext(1280, 720), inst = ov.init(t.ctx, { pixelRatio: 1 });
      for (let i = 0; i < 12; i++) { t.begin(); inst.draw(frame(params, (p * i) / 12, 1280, 720)); }
      t.begin(); inst.draw(frame(params, p, 1280, 720));
      if (!same(a, t.tape())) fail.push(`overlay: seek equality failed at progress ${p}.`);
    }
    const mid = drawOnce(ov, { params, phase: 0.5 });
    if (mid.leaks.length) fail.push(`overlay: paints with state it never set (${mid.leaks.join(', ')}).`);
    if (!mid.balanced) fail.push('overlay: save() and restore() are unbalanced.');
  }
  return fail;
}
