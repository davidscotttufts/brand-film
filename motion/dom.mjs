/**
 * The motion library in the scene's page: canvas scenes, transitions, camera
 * moves, beat-reactive parts and typed blocks mounted on elements of the stage.
 * Every mount builds its DOM once and returns render(t), a pure function of
 * film time, like the parts of lib/gfx.js.
 *
 * Colour. The brand's tokens are read once from the page (brand-tokens.css),
 * through the browser, so oklch() and var() references resolve exactly as CSS
 * resolves them; the canvas scenes draw only from that palette.
 *
 * Reduced motion. With ?reduced=1 on the scene's URL (the --reduced flag of
 * npm run render, preview and sheet), or in the player when the viewer's system asks for it, GFX.reduced
 * is true: a scene appears complete instead of building, a camera holds its end
 * framing, and a transition is a short crossfade at its cut.
 */
import { sceneById, transitionById, sceneIds, transitionIds } from './registry.mjs';
import { palette, ROLES, FONT_ROLES } from './tokens.mjs';
import { checked } from './schema.mjs';
import { CAMERA, CAMERA_MOVES, toCanvasMatrix } from './core/camera.mjs';
import { counterText, checkedCounter } from './core/counter.mjs';
import { ease } from './core/easing.mjs';
import * as beat from './beat.mjs';
import { layoutBlocks, blockCues, checkedBlocks, partCues, structureFit } from './blocks.mjs';

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const css = (el, style) => { Object.assign(el.style, style); return el; };
const make = (tag, style, text) => { const el = css(document.createElement(tag), style ?? {}); if (text != null) el.textContent = text; return el; };

/** True when this render asked for reduced motion (?reduced=1), or the player set it. */
export function reducedMotion(root) {
  if (typeof root.GFX?.reducedOverride === 'boolean') return root.GFX.reducedOverride;
  try { return new URLSearchParams(root.location?.search ?? '').get('reduced') === '1'; } catch { return false; }
}

let tokenCache = null;
/** The brand's tokens as the page resolves them: { colors: { stage: '#rrggbb', … }, fonts: { headline, … } }. */
export function pageTokens() {
  if (tokenCache) return tokenCache;
  const style = getComputedStyle(document.documentElement), probe = document.createElement('canvas');
  probe.width = probe.height = 1;
  const ctx = probe.getContext('2d', { willReadFrequently: true });
  const hex = (value) => {
    if (!value) return undefined;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = '#000'; ctx.fillStyle = value; // an unparsable value leaves black, which we detect below
    if (ctx.fillStyle === '#000000' && !/^(#000|#000000|black|rgb\(0,\s*0,\s*0\))$/i.test(value.trim())) {
      // Some colour forms (a var() chain) only resolve on an element; let CSS compute them.
      const el = document.body.appendChild(make('i', { color: value, display: 'none' }));
      const computed = getComputedStyle(el).color; el.remove();
      ctx.fillStyle = computed;
    }
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  };
  const colors = {}, fonts = {};
  for (const [role, prop] of Object.entries(ROLES)) { const v = style.getPropertyValue(prop).trim(); if (v) colors[role] = hex(v); }
  for (const [role, prop] of Object.entries(FONT_ROLES)) fonts[role] = style.getPropertyValue(prop).trim();
  tokenCache = { colors, fonts };
  return tokenCache;
}

/** A canvas that fills `el`, at the page's pixel ratio. */
function canvasFor(el) {
  const w = Math.max(1, Math.round(el.clientWidth || el.getBoundingClientRect().width)), h = Math.max(1, Math.round(el.clientHeight || el.getBoundingClientRect().height));
  const dpr = Math.max(1, Math.min(3, globalThis.devicePixelRatio || 1));
  const canvas = make('canvas', { position: 'absolute', left: '0', top: '0', width: `${w}px`, height: `${h}px`, display: 'block', pointerEvents: 'none' });
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
  el.appendChild(canvas);
  return canvas;
}

const unknown = (kind, id, ids) => new Error(`no ${kind} "${id}": choose one of ${ids.join(', ')} (npm run motion -- list)`);

/**
 * A canvas scene in `el`, playing from `at` to `until` (film seconds).
 *   const stat = GFX.scene($('stat'), 'stat-counter', { counter: { to: 17 }, label: 'weeks' }, { at: 12, until: 16 });
 * opts.ground: 'stage' or 'card' (the scene's default otherwise). Before `at` the
 * scene shows its first frame; after `until`, its last. render.events lists the
 * scene's visible moments in film seconds, for GFX.cue.
 */
export function mountScene(root, el, id, params = {}, { at = 0, until, ground } = {}) {
  const scene = sceneById(id);
  if (!scene) throw unknown('scene', id, sceneIds);
  if (!(until > at)) throw new Error(`scene "${id}": until (${until}) must be after at (${at})`);
  const props = scene.params?.properties ?? {};
  const own = { ...params };
  if (props.durationSeconds && own.durationSeconds === undefined) own.durationSeconds = Math.round((until - at) * 1000) / 1000;
  checked(id, scene.params, own);
  const canvas = canvasFor(el), ctx = canvas.getContext('2d');
  const full = { ...scene.style(palette(pageTokens(), ground ?? scene.ground), own), ...own };
  const inst = scene.init(ctx, { pixelRatio: canvas.width / Math.max(1, canvas.clientWidth || canvas.width) });
  let last = null;
  const phaseAt = (t) => (reducedMotion(root) ? (t >= at ? 1 : 0) : clamp01((t - at) / (until - at)));
  const render = (t) => {
    const phase = phaseAt(t);
    if (phase === last) return;
    last = phase;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    inst.draw({ phase, params: full, width: canvas.width, height: canvas.height });
  };
  render.id = scene.id;
  render.canvas = canvas;
  render.events = (scene.events?.(own) ?? []).map((e) => ({ name: e.name, t: Math.round((at + e.phase * (until - at)) * 1000) / 1000 }));
  render.text = (t) => scene.text(full, phaseAt(t));
  render.window = [at, until];
  render.el = el;
  (root.MOTION_PARTS ??= []).push(render); // npm run motion -- reading finds the canvas scenes' text here
  render(at);
  return render;
}

/** CSS for one layer of a transition composite on a w × h frame. */
export function layerStyle(c, w, h) {
  const tf = [];
  if (c.x || c.y) tf.push(`translate(${((c.x ?? 0) * w).toFixed(2)}px, ${((c.y ?? 0) * h).toFixed(2)}px)`);
  if ((c.scale ?? 1) !== 1) tf.push(`scale(${c.scale.toFixed(5)})`);
  if (c.rotate) tf.push(`rotate(${c.rotate.toFixed(5)}rad)`);
  let clip = '';
  if (c.clip?.kind === 'inset') {
    const pc = (v) => `${(clamp01(v ?? 0) * 100).toFixed(3)}%`;
    clip = `inset(${pc(c.clip.top)} ${pc(c.clip.right)} ${pc(c.clip.bottom)} ${pc(c.clip.left)})`;
  } else if (c.clip?.kind === 'circle') {
    // r is a fraction of the frame where 1 reaches the farthest corner on a unit square; scale it so that is true on this frame too.
    const { cx, cy, r } = c.clip, unit = Math.hypot(Math.max(cx, 1 - cx), Math.max(cy, 1 - cy)), px = Math.hypot(Math.max(cx, 1 - cx) * w, Math.max(cy, 1 - cy) * h);
    clip = `circle(${((r / (unit || 1)) * px).toFixed(2)}px at ${(cx * 100).toFixed(3)}% ${(cy * 100).toFixed(3)}%)`;
  }
  return { opacity: clamp01(c.opacity).toFixed(4), transform: tf.join(' '), transformOrigin: '50% 50%', clipPath: clip, visibility: c.opacity > 0.0005 ? 'visible' : 'hidden' };
}

const SHOW = Object.freeze({ opacity: 1, x: 0, y: 0, scale: 1, rotate: 0 }), HIDE = Object.freeze({ opacity: 0, x: 0, y: 0, scale: 1, rotate: 0 });

/** The two layers' composites at film time t for a transition window, reduced motion included. */
export function transitionFrame(transition, params, { at, d }, t, reduced) {
  const p = clamp01((t - at) / d);
  if (!reduced) return { ...transition.composite(p, params), p, overlay: p > 0 && p < 1 };
  // Reduced motion: a crossfade of at most 0.2 s centred on the cut.
  const cut = at + (transition.cut ?? 0.5) * d, half = Math.min(0.1, d / 2), k = clamp01((t - (cut - half)) / (2 * half));
  return { outgoing: { ...SHOW, opacity: 1 - k }, incoming: { ...HIDE, opacity: k }, order: 'incoming-over', p, overlay: false };
}

/**
 * A transition from `outEl` to `inEl` (two full-frame layers, siblings in the
 * stage). From the start of the film the transition owns both layers' opacity,
 * transform, clip-path and z-index: before `at` the outgoing layer shows, after
 * `at + d` the incoming one. Draw each scene's content inside its layer.
 *   const cut = GFX.transition($('sB'), $('sC'), 'whip-pan', { at: 14.2, d: 0.6, params: { direction: 'left' } });
 * For a chain of scenes use GFX.transition.chain, which writes each layer once a frame.
 */
export function mountTransition(root, outEl, inEl, id, opts = {}) {
  return mountChain(root, [outEl, inEl], [{ id, ...opts }]);
}

/**
 * A chain of transitions over layers [L0, L1, …]: steps[i] goes from L[i] to L[i+1].
 *   GFX.transition.chain([$('s1'), $('s2'), $('s3')], [{ id: 'iris', at: 6 }, { id: 'clip-wipe', at: 12, d: 0.8 }]);
 * Exactly one layer shows outside the windows. Returns render(t), with
 * render.events: each step's start, cut and end ('<n>:start', '<n>:cut', '<n>:end').
 */
export function mountChain(root, layers, steps) {
  if (layers.length !== steps.length + 1) throw new Error(`a chain of ${steps.length} transition(s) needs ${steps.length + 1} layers, not ${layers.length}`);
  const parts = steps.map((s, i) => {
    const tr = transitionById(s.id);
    if (!tr) throw unknown('transition', s.id, transitionIds);
    const params = checked(s.id, tr.params, s.params ?? {});
    const d = s.d ?? tr.seconds ?? 0.8;
    if (!(d > 0)) throw new Error(`transition "${s.id}": d must be over 0 seconds`);
    if (!(Number.isFinite(s.at))) throw new Error(`transition "${s.id}": at (film seconds) is required`);
    if (i && s.at < steps[i - 1].at + (steps[i - 1].d ?? transitionById(steps[i - 1].id).seconds ?? 0.8)) throw new Error(`transition ${i + 1} ("${s.id}") starts before transition ${i} ends`);
    const style = tr.style ?? tr.overlay?.style;
    const full = { ...(style ? style(palette(pageTokens(), s.ground ?? 'stage'), params) : {}), ...params };
    let overlay = null;
    if (tr.overlay) {
      const host = layers[i].parentElement;
      const canvas = canvasFor(host);
      css(canvas, { zIndex: '30', visibility: 'hidden' });
      overlay = { canvas, ctx: canvas.getContext('2d'), inst: tr.overlay.init(canvas.getContext('2d'), { pixelRatio: 1 }), last: null };
    }
    return { tr, params: full, at: s.at, d, overlay, index: i };
  });
  // No will-change here: it lets Chrome keep a layer drawn at an earlier scale, and the text then settles soft.
  const size = () => [layers[0].clientWidth || 1920, layers[0].clientHeight || 1080];
  const render = (t) => {
    const reduced = reducedMotion(root), [w, h] = size();
    // The step that owns this frame: the last one that has started (or the first).
    let k = 0;
    while (k + 1 < parts.length && t >= parts[k + 1].at) k++;
    const part = parts[k], f = transitionFrame(part.tr, part.params, part, t, reduced);
    layers.forEach((el, i) => {
      const c = i === k ? f.outgoing : i === k + 1 ? f.incoming : HIDE;
      css(el, { ...layerStyle(c, w, h), zIndex: i === k + 1 ? (f.order === 'incoming-over' ? '2' : '1') : i === k ? (f.order === 'incoming-over' ? '1' : '2') : '0' });
    });
    for (const q of parts) {
      if (!q.overlay) continue;
      const show = q === part && f.overlay;
      q.overlay.canvas.style.visibility = show ? 'visible' : 'hidden';
      if (!show || q.overlay.last === f.p) continue;
      q.overlay.last = f.p;
      const { ctx, canvas } = q.overlay;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
      q.overlay.inst.draw({ phase: f.p, params: q.params, width: canvas.width, height: canvas.height });
    }
  };
  render.events = parts.flatMap((q) => [
    { name: `${q.index + 1}:start`, t: q.at }, { name: `${q.index + 1}:cut`, t: Math.round((q.at + (q.tr.cut ?? 0.5) * q.d) * 1000) / 1000 }, { name: `${q.index + 1}:end`, t: q.at + q.d },
  ]);
  render(0);
  return render;
}

/** A camera move's transform at progress p: GFX.camera.move('push-in', 0.5, { focus }). Reduced motion callers use p = 1. */
export function cameraMove(name, p, opts = {}) {
  const move = CAMERA[name];
  if (!move) throw new Error(`no camera move "${name}": choose one of ${CAMERA_MOVES.join(', ')}`);
  return move(clamp01(p), opts);
}

/**
 * A camera move on an element (or, for parallax and rack-focus, on a list of
 * layers, one per factor or depth), from `at` to `until`. Holds the start framing before and the end framing after.
 *   GFX.camera($('product'), 'push-in', { at: 3, until: 9, focus: { x: 0.55, y: 0.3, width: 0.3, height: 0.3 } });
 */
export function mountCamera(root, target, name, { at = 0, until, ...opts } = {}) {
  if (!(until > at)) throw new Error(`camera "${name}": until must be after at`);
  cameraMove(name, 0, opts);
  const els = Array.isArray(target) ? target : [target];
  for (const el of els) css(el, { transformOrigin: '0 0' }); // and no will-change, so a zoom stays sharp
  let last = null;
  const render = (t) => {
    const p = reducedMotion(root) ? 1 : clamp01((t - at) / (until - at));
    if (p === last) return;
    last = p;
    const tf = cameraMove(name, p, opts);
    // parallax gives a transform per layer; rack-focus one transform, and a blur per layer.
    els.forEach((el, i) => {
      const own = Array.isArray(tf) ? tf[Math.min(i, tf.length - 1)] : tf, h = el.clientHeight || 1080;
      el.style.transform = `matrix(${toCanvasMatrix(own, el.clientWidth || 1920, h).map((v) => v.toFixed(5)).join(', ')})`;
      const blur = tf.layers?.[Math.min(i, tf.layers.length - 1)]?.blur;
      if (blur !== undefined) el.style.filter = blur > 0 ? `blur(${(blur * h).toFixed(2)}px)` : '';
    });
  };
  render(at);
  return render;
}

/** The beat analysis this page loaded (beats.js from npm run beats). */
const analysis = (root) => beat.checkedAnalysis(root.BEATS);

/**
 * A level meter that moves with the music: `bars` bars, the newest on the right,
 * each the loudness a frame earlier. Accent-coloured, on the brand's tokens.
 */
export function mountMeter(root, el, { bars = 24, gap = 6, color = 'var(--video-accent-on-stage)' } = {}) {
  const a = analysis(root), fps = a.fps ?? 30;
  css(el, { display: 'flex', alignItems: 'flex-end', gap: `${gap}px` });
  const items = Array.from({ length: bars }, () => el.appendChild(make('i', { flex: '1', height: '100%', background: color, transformOrigin: '50% 100%', borderRadius: '3px' })));
  return (t) => items.forEach((it, i) => {
    const v = reducedMotion(root) ? 0.35 : beat.level(t - (bars - 1 - i) / fps, a);
    it.style.transform = `scaleY(${Math.max(0.04, v).toFixed(4)})`;
  });
}

/** GFX.beat: the helpers in beat.mjs, reading window.BEATS. */
export function beatApi(root) {
  const A = () => analysis(root);
  return {
    pulse: (t, o) => (reducedMotion(root) ? 0 : beat.pulse(t, A(), o)),
    level: (t) => (reducedMotion(root) ? 0 : beat.level(t, A())),
    next: (t) => beat.next(t, A()), prev: (t) => beat.prev(t, A()),
    onBeat: (t0, o) => beat.onBeat(t0, A(), o), snap: (t, o) => beat.snap(t, A(), o),
    pauseAt: (t) => beat.pauseAt(t, A()), planCuts: (cuts, o) => beat.planCuts(cuts, A(), o),
    meter: (el, o) => mountMeter(root, el, o),
    get tempo() { return A().music?.tempo ?? null; },
    get loaded() { return Boolean(root.BEATS); },
  };
}

const BLOCK_STYLE = {
  text: { title: 'var(--video-size-scene-title)', body: 'var(--video-size-body-max)', caption: 'var(--video-size-mono-label-max)' },
};

/** A table: the header and rule first, then row by row. Returns draw(k), where k(t0) is how far in something due at t0 is. */
function tableBlock(box, b, due, { font, muted, accent, ground }) {
  css(box, { justifyContent: 'flex-start' });
  if (b.title) box.appendChild(make('div', { font: `600 ${Math.round(font * 1.25)}px/1.3 var(--video-font-headline)`, marginBottom: `${Math.round(font * 0.3)}px` }, b.title));
  const row = (cells, style) => {
    const el = box.appendChild(make('div', { display: 'grid', gridTemplateColumns: `repeat(${b.columns.length}, 1fr)`, padding: `${Math.round(font * 0.22)}px 0`, ...style }));
    cells.forEach((x, j) => el.appendChild(make('span', { padding: '0 16px', whiteSpace: 'nowrap', textAlign: b.columns[j].align === 'end' ? 'right' : 'left', fontVariantNumeric: 'tabular-nums', fontWeight: j === 0 ? '600' : 'inherit' }, x)));
    return el;
  };
  row(b.columns.map((c) => c.label), { font: `500 ${font}px/1.3 var(--video-font-label)`, color: muted, borderBottom: `3px solid ${accent}` });
  const rows = b.rows.map((cells) => row(cells, { font: `400 ${font}px/1.3 var(--video-font-body)`, borderBottom: `1px solid var(--video-${ground}-rule, ${muted})` }));
  if (b.source) box.appendChild(make('div', { font: `400 ${Math.max(20, Math.round(font * 0.8))}px/1.3 var(--video-font-label)`, color: muted, marginTop: `${Math.round(font * 0.4)}px`, padding: '0 16px' }, `Source: ${b.source}${b.date ? ` · ${b.date}` : ''}`));
  return (k) => rows.forEach((el, i) => { const v = k(due[i].t); css(el, { opacity: v.toFixed(3), transform: v < 1 ? `translateX(${((v - 1) * 18).toFixed(1)}px)` : '' }); });
}

/** A process: boxes joined by arrows, each arrow drawn just before the box it leads to. */
function flowBlock(box, b, due, { font, muted, accent, ground }) {
  const right = b.direction === 'right', n = b.steps.length, notes = b.steps.some((s) => s.note);
  if (b.title) box.appendChild(make('div', { font: `600 ${Math.round(font * 1.25)}px/1.3 var(--video-font-headline)`, marginBottom: `${Math.round(font * 0.5)}px` }, b.title));
  const line = box.appendChild(make('div', { display: 'flex', flexDirection: right ? 'row' : 'column', alignItems: right ? 'flex-start' : 'stretch' }));
  const card = (s) => make('div', { display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', minHeight: right ? `${Math.round(font * 2.6 + 36)}px` : `${Math.round(font * 1.5 + 24)}px`, boxSizing: 'border-box', padding: '8px 18px', border: `2px solid ${accent}`, borderRadius: '10px', background: `var(--video-${ground})`, font: `600 ${font}px/1.3 var(--video-font-body)` }, s.label);
  const note = (s, style) => make('div', { font: `400 ${Math.max(20, Math.round(font * 0.88))}px/1.3 var(--video-font-body)`, color: muted, ...style }, s.note ?? '');
  const steps = b.steps.map((s, i) => {
    let arrow = null, stroke = null;
    if (i) {
      arrow = line.appendChild(make('div', right ? { width: '64px', flex: 'none', height: `${Math.round(font * 2.6 + 36)}px`, display: 'flex', alignItems: 'center' } : { height: '26px', width: notes ? '48%' : '100%' }));
      arrow.innerHTML = right ? '<svg width="64" height="24" viewBox="0 0 64 24" fill="none"><path d="M6 12H56M46 4l10 8-10 8" pathLength="1"/></svg>' : '<svg width="100%" height="26" viewBox="0 0 24 26" fill="none"><path d="M12 1V23M5 15l7 8 7-8" pathLength="1"/></svg>';
      stroke = css(arrow.querySelector('path'), { stroke: accent, strokeWidth: '3', strokeDasharray: '1', strokeLinecap: 'round', strokeLinejoin: 'round' });
    }
    const part = line.appendChild(make('div', right ? { flex: '1 1 0', minWidth: '0' } : { display: 'grid', gridTemplateColumns: notes ? '48% 48%' : '1fr', gap: '4%', alignItems: 'center' }));
    part.appendChild(card(s));
    if (notes) part.appendChild(note(s, right ? { marginTop: '16px', textAlign: 'center' } : {}));
    return { part, stroke, arrow };
  });
  return (k) => steps.forEach(({ part, stroke, arrow }, i) => {
    const v = k(due[i].t);
    css(part, { opacity: v.toFixed(3), transform: v < 1 ? (right ? `translateX(${((v - 1) * 20).toFixed(1)}px)` : `translateY(${((v - 1) * 12).toFixed(1)}px)`) : '' });
    if (stroke) { const a = k(due[i].t - 0.25); stroke.style.strokeDashoffset = (1 - a).toFixed(3); arrow.style.opacity = a > 0.001 ? '1' : '0'; }
  });
}

/**
 * Typed blocks laid out for the stage and revealed in turn (motion/blocks.mjs):
 *   const blocks = GFX.blocks($('facts'), [{ id: 'k', kind: 'stat', value: 17, suffix: ' weeks', label: 'to the first release' }, …], { at: 14.8 });
 * `el` is the area under the scene's heading. Returns render(t), with
 * render.events: one per block ({ name: id, t }), and one per table row and flow
 * step ('<id>:row-2', '<id>:step-2'), for GFX.cue. `each` is the time between them.
 */
export function mountBlocks(root, el, blocks, { at = 0, stagger = 0.6, reveal = 0.5, gap = 28, ground = 'stage', each = 0.45 } = {}) {
  checkedBlocks(blocks);
  const width = el.clientWidth || 1600, height = el.clientHeight || 600;
  const boxes = layoutBlocks(blocks, { width, height, margin: 0, top: 0, bottom: 0, gap });
  const cues = blockCues(blocks, { at, stagger });
  const ink = `var(--video-${ground}-text)`, muted = `var(--video-${ground}-muted)`, accent = `var(--video-accent-on-${ground})`;
  if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
  const parts = blocks.map((b, i) => {
    const r = boxes[i], box = el.appendChild(make('div', { position: 'absolute', left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px`, color: ink, overflow: 'hidden', display: 'flex', flexDirection: 'column', justifyContent: 'center' }));
    box.dataset.block = b.id;
    const step = [], timed = [];
    if (b.kind === 'text') {
      const p = box.appendChild(make('div', { font: `${b.size === 'title' ? 600 : 400} ${BLOCK_STYLE.text[b.size ?? 'body']}/1.2 var(--video-font-${b.size === 'title' ? 'headline' : b.size === 'caption' ? 'label' : 'body'})` }));
      if (b.accent) { const [x, y] = b.text.split(b.accent); p.append(x, make('em', { color: accent, fontStyle: 'normal' }, b.accent), y); } else p.textContent = b.text;
    } else if (b.kind === 'callout') {
      css(box, { borderLeft: `6px solid ${accent}`, paddingLeft: '28px', boxSizing: 'border-box' });
      box.appendChild(make('div', { font: '500 var(--video-size-body-max)/1.3 var(--video-font-body)' }, b.text));
    } else if (b.kind === 'stat') {
      const num = box.appendChild(make('div', { font: `700 ${Math.round(Math.min(r.h * 0.6, 160))}px/1 var(--video-font-headline)`, color: accent }));
      box.appendChild(make('div', { font: '400 var(--video-size-body-max)/1.3 var(--video-font-body)', color: muted, marginTop: '12px' }, b.label));
      const spec = checkedCounter({ to: b.value, decimals: b.decimals ?? 0, prefix: b.prefix ?? '', suffix: b.suffix ?? '', easing: 'ease-out-expo' });
      step.push((k) => { num.textContent = counterText(spec, k).text; });
    } else if (b.kind === 'quote') {
      box.appendChild(make('div', { font: 'italic 400 var(--video-size-body-max)/1.35 var(--video-font-headline)' }, `“${b.text}”`));
      if (b.attribution) box.appendChild(make('div', { font: '400 var(--video-size-mono-label-max)/1.3 var(--video-font-label)', color: muted, marginTop: '16px' }, b.attribution));
    } else if (b.kind === 'checklist') {
      const items = b.items.map((x) => {
        const row = box.appendChild(make('div', { display: 'flex', alignItems: 'center', gap: '20px', font: '400 var(--video-size-body-max)/1.3 var(--video-font-body)', margin: '6px 0' }));
        const tick = row.appendChild(make('span', { color: accent, fontWeight: '700', width: '1.2em' }, '✓'));
        row.append(x);
        return [row, tick];
      });
      step.push((k) => items.forEach(([row, tick], j) => { const v = clamp01(k * items.length - j); row.style.opacity = (0.25 + 0.75 * v).toFixed(3); tick.style.opacity = v.toFixed(3); }));
    } else if (b.kind === 'chart') {
      if (b.title) box.appendChild(make('div', { font: '600 var(--video-size-body-max)/1.3 var(--video-font-headline)', marginBottom: '12px' }, b.title));
      const max = Math.max(...b.bars.map((x) => x.value), 1e-9);
      const rows = b.bars.map((x) => {
        const row = box.appendChild(make('div', { display: 'grid', gridTemplateColumns: '28% 1fr auto', alignItems: 'center', gap: '16px', margin: '4px 0', font: '400 var(--video-size-mono-label-max)/1.2 var(--video-font-label)' }));
        row.append(make('span', { color: muted }, x.label));
        const track = row.appendChild(make('span', { height: '0.9em', background: `var(--video-${ground}-rule, ${muted})`, position: 'relative' }));
        const bar = track.appendChild(make('span', { position: 'absolute', inset: '0', background: accent, transformOrigin: '0 50%' }));
        const val = row.appendChild(make('span', {}));
        return { bar, val, v: x.value / max, x };
      });
      step.push((k) => rows.forEach(({ bar, val, v, x }) => { bar.style.transform = `scaleX(${(v * k).toFixed(4)})`; val.textContent = `${(x.value * k).toFixed(Number.isInteger(x.value) ? 0 : 1)}${b.unit ?? ''}`; }));
    } else if (b.kind === 'table' || b.kind === 'flow') {
      const px = (name, d) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || d, least = px('--video-size-mono-label-max', 26), most = px('--video-size-body-max', 36);
      // As large as the box allows, between the label size and the body size.
      let font = Math.max(least, most); while (font > least && structureFit(b, { w: r.w, h: r.h, font }).length) font = Math.max(least, font - 1);
      const bad = structureFit(b, { w: r.w, h: r.h, font });
      if (bad.length) throw new Error(`blocks: ${bad.join('; ')}`);
      timed.push((b.kind === 'table' ? tableBlock : flowBlock)(box, b, partCues(b, cues[i].t, each), { font, ink, muted, accent, ground }));
    } else if (b.kind === 'image') {
      const img = box.appendChild(make('img', { width: '100%', height: '100%', objectFit: 'contain' }));
      img.src = b.src; img.alt = b.alt;
    }
    return { box, step, timed, cue: cues[i] };
  });
  const render = (t) => {
    for (const { box, step, timed, cue } of parts) {
      const k = reducedMotion(root) ? (t >= cue.t ? 1 : 0) : clamp01((t - cue.t) / reveal), e = ease('ease-out', k);
      box.style.opacity = e.toFixed(3);
      box.style.transform = e < 1 ? `translateY(${((1 - e) * 24).toFixed(1)}px)` : '';
      box.style.visibility = e > 0.001 ? 'visible' : 'hidden';
      const grow = reducedMotion(root) ? (t >= cue.t ? 1 : 0) : ease('ease-out', clamp01((t - cue.t - reveal * 0.4) / 1.2));
      for (const s of step) s(grow);
      for (const s of timed) s((t0) => (reducedMotion(root) ? (t >= cue.t ? 1 : 0) : ease('ease-out', clamp01((t - t0) / reveal))));
    }
  };
  render.events = cues.flatMap((c, i) => [{ name: c.id, t: c.t }, ...partCues(blocks[i], c.t, each).map((p) => ({ name: p.id, t: p.t }))]);
  render(at);
  return render;
}
