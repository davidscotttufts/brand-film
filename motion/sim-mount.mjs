/**
 * GFX.sim: a 3D simulation as a part of the film, with the brand's own overlays
 * on it. The film's page draws it (no video, no iframe), one exact moment at a
 * time, from the engine that `npm run sim` builds into sim/build/.
 *
 *   const yard = GFX.sim($('yard'), 'arrival', {
 *     at: 4, until: 24,
 *     shots: [
 *       { id: 'wide', at: 4, sim: [10, 24], title: 'The yard', camera: { kind: 'orbit', … } },
 *       { id: 'dock', at: { word: 'reverses', or: 12 }, sim: [44, 70], camera: { … } },
 *     ],
 *     pins: [{ on: 'truck:door-live', text: 'Door 5', from: 12, until: 18 }],
 *     hud: [{ kpi: 'Pallets loaded' }],
 *   });
 *   // in window.render:  yard(t);
 *
 * render(t) is a pure function of film time: the same t gives the same pixels
 * from either direction. Models load first: the renderer and the player wait
 * for GFX.simsReady().
 *
 * Where a browser cannot draw WebGL, each shot shows its poster (npm run player
 * takes them), with the same titles, figures and callout texts.
 */
import { cameraShots, checkedControls, checkedPins, frameFor, kpiText, pinLayout, planShots, shotAt, simEnd, simTime, timeKeys } from './sim.mjs';
import { pageTokens, reducedMotion } from './dom.mjs';
import { ease } from './core/easing.mjs';

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const css = (el, style) => { Object.assign(el.style, style); return el; };
const make = (tag, style, text) => { const el = css(document.createElement(tag), style ?? {}); if (text != null) el.textContent = text; return el; };
const OPTIONS = ['at', 'until', 'shots', 'time', 'pins', 'hud', 'titles', 'place', 'params', 'keep', 'label', 'controls'];
const QUALITIES = ['draft', 'standard', 'final', 'phone'];
const FADE = 0.35;
/** How much of something shown from a to b is in at t: eased in and out at its ends. */
const shown = (t, a, b, reduced) => (reduced ? (t >= a && t < b ? 1 : 0) : ease('ease-out', clamp01((t - a) / FADE)) * ease('ease-out', clamp01((b - t) / FADE)));

/** The quality this page was asked for (?quality=final), or null. */
const askedQuality = (root) => { const q = new URLSearchParams(root.location?.search ?? '').get('quality'); return QUALITIES.includes(q) ? q : null; };

export function mountSim(root, el, id, o = {}) {
  const bad = Object.keys(o).filter((k) => !OPTIONS.includes(k));
  if (bad.length) throw new Error(`sim "${id}": unknown setting ${bad.join(', ')} (use ${OPTIONS.join(', ')})`);
  if (!el) throw new Error(`sim "${id}": no element to draw in`);
  const R = root.SIM_RUNTIME, data = root.SIM_DATA, words = root.SIM_WORDS ?? [];
  if (!data || !R) throw new Error(`sim "${id}": sim/build is not loaded: run npm run sim, and load sim/build/data.js and sim/build/sim.js after lib/motion.js`);
  if (!data.sims[id]) throw new Error(`no simulation "${id}" in sims.json (it has ${Object.keys(data.sims).join(', ')})`);
  const { at = 0, until } = o, plan = planShots(o.shots ?? R.tourOf(id), { at, until, words }), keys = timeKeys(o.time, words);
  const pins = checkedPins(o.pins, { at, until, words }), controls = checkedControls(o.controls ?? R.controlsOf(id));
  const params = Object.fromEntries(controls.filter((c) => o.params?.[c.key] !== undefined).map((c) => [c.key, o.params[c.key]]));
  for (const k of Object.keys(o.params ?? {})) if (!controls.some((c) => c.key === k)) throw new Error(`sim "${id}": no setting "${k}" (it has ${controls.map((c) => c.key).join(', ') || 'none'})`);
  const hud = (o.hud ?? []).map((h) => (typeof h === 'string' ? { kpi: h } : h));
  const index = (root.SIMS ??= []).length, w = () => el.clientWidth || 1920, h = () => el.clientHeight || 1080;
  const clock = (t) => simTime(plan, t, keys), aspect = () => w() / h(), tall = aspect() < 0.95, square = !tall && aspect() < 1.2;
  // On a phone's tall stage the top and the bottom are under the player's own buttons.
  const headroom = tall ? '13%' : null, footroom = tall ? '21%' : null;

  // ---- the layers: 3D, then callouts, then words
  if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
  const box = el.appendChild(make('div', { position: 'absolute', inset: '0', overflow: 'hidden', background: 'var(--video-stage)' }));
  const view = box.appendChild(make('div', { position: 'absolute', inset: '0' })), poster = box.appendChild(make('img', { position: 'absolute', inset: '0', width: '100%', height: '100%', objectFit: 'cover', display: 'none' }));
  poster.alt = o.label ?? plan.map((s) => s.title).filter(Boolean).join('. ') ?? id;
  const over = box.appendChild(make('div', { position: 'absolute', inset: '0', pointerEvents: 'none' }));
  const margin = `calc(var(--video-margin) * ${tall ? 0.45 : 0.5})`;
  const plate = { background: 'var(--video-stage)', color: 'var(--video-stage-text)', borderRadius: '10px' };

  const svg = over.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'svg'));
  css(svg, { position: 'absolute', inset: '0', width: '100%', height: '100%', overflow: 'visible' });
  const cards = pins.map((p) => {
    const line = svg.appendChild(document.createElementNS(svg.namespaceURI, 'polyline')), dot = svg.appendChild(document.createElementNS(svg.namespaceURI, 'circle'));
    for (const [k, v] of Object.entries({ fill: 'none', 'stroke-width': 3, 'stroke-linejoin': 'round' })) line.setAttribute(k, v);
    line.style.stroke = 'var(--video-stage-text)'; dot.setAttribute('r', 8); css(dot, { fill: 'var(--video-accent)', stroke: 'var(--video-stage-text)', strokeWidth: '3' });
    const card = over.appendChild(make('div', { ...plate, position: 'absolute', left: '0', top: '0', padding: '14px 20px', borderLeft: '6px solid var(--video-accent-on-stage)', borderRadius: '0 10px 10px 0', maxWidth: tall ? '70%' : '32%', boxSizing: 'border-box' }));
    card.appendChild(make('div', { font: '600 calc(var(--video-size-body-max) * .86)/1.2 var(--video-font-body)' }, p.text));
    const note = card.appendChild(make('div', { font: '400 max(var(--video-size-mono-label-min), var(--video-size-readable-floor))/1.3 var(--video-font-label)', color: 'var(--video-stage-muted)', marginTop: '4px', fontVariantNumeric: 'tabular-nums' }, p.note ?? ''));
    if (!p.note && !p.kpi) note.style.display = 'none';
    return { p, line, dot, card, note, size: null };
  });

  const named = o.titles === false ? [] : plan.filter((s) => s.title);
  const titles = named.map((s) => {
    const t = over.appendChild(make('div', { ...plate, position: 'absolute', left: margin, bottom: footroom ?? margin, padding: '20px 30px', maxWidth: tall ? '84%' : square ? '72%' : '46%', boxSizing: 'border-box', borderBottom: '6px solid var(--video-accent-on-stage)', borderRadius: '10px 10px 0 0' }));
    t.appendChild(make('div', { font: '600 calc(var(--video-size-scene-title) * .68)/1.12 var(--video-font-headline)' }, s.title));
    if (s.note) t.appendChild(make('div', { font: '400 var(--video-size-mono-label-max)/1.35 var(--video-font-body)', color: 'var(--video-stage-muted)', marginTop: '8px' }, s.note));
    return { s, t };
  });
  const strip = hud.length ? over.appendChild(make('div', { position: 'absolute', right: margin, display: 'flex', flexDirection: 'row-reverse', gap: '14px', ...(o.place === 'bottom' && !tall ? { bottom: margin } : { top: headroom ?? margin }) })) : null;
  const figures = hud.map((g) => {
    const c = strip.appendChild(make('div', { ...plate, padding: '14px 22px', textAlign: 'right' })), n = c.appendChild(make('div', { font: '700 calc(var(--video-size-scene-title) * .74)/1.05 var(--video-font-headline)', color: 'var(--video-accent-on-stage)', fontVariantNumeric: 'tabular-nums' }, '–'));
    c.appendChild(make('div', { font: '400 calc(var(--video-size-mono-label-max) * .88)/1.3 var(--video-font-label)', color: 'var(--video-stage-muted)' }, g.label ?? g.kpi));
    return { g, c, n };
  });

  // ---- drawing
  let stage = null, last = null, drawn = null, hands = false, failed = null;
  const twin = root.SIMS.filter((p) => p.sim === id).length;
  const part = { id: twin ? `${id}-${twin + 1}` : id, sim: id, index, plan, window: [at, until], controls, params, box, view, label: o.label ?? data.sims[id].title ?? id };
  const posterOf = (s) => root.SIM_POSTERS?.[`${index}:${s.index}`] ?? null;
  const figuresAt = (s) => (stage ? stage.kpis() : (posterOf(s)?.kpis ?? []));
  const value = (list, g) => { const k = list.find((x) => x.name === (g.kpi ?? g.name)); if (!k && stage) throw new Error(`sim "${id}": no figure "${g.kpi ?? g.name}" (it has ${list.map((x) => x.name).join(', ')})`); return k ? kpiText(k.value, k.unit, g) : '–'; };
  const pose = (t) => { const p = stage.poseAt(t), f = frameFor(p, aspect(), { keep: o.keep }); return stage.within?.(p, f) ?? f; };

  function draw(t) {
    const s = shotAt(plan, t), reduced = reducedMotion(root), sim = clock(t);
    if (stage) {
      if (stage.o.reduced !== reduced) stage.o.reduced = reduced;
      const key = `${sim.toFixed(5)}|${t.toFixed(5)}|${w()}x${h()}|${reduced}`;
      if (key !== drawn) { drawn = key; stage.draw(sim, pose(t)); }
    } else { const p = posterOf(s); poster.style.display = p ? '' : 'none'; if (p && poster.getAttribute('src') !== p.src) poster.src = p.src; }
    const figs = figures.length || pins.some((p) => p.kpi) ? figuresAt(s) : [], open = shown(t, at + 0.2, until + 1e3, reduced);
    for (const { g, c, n } of figures) { const k = shown(t, g.from ?? at + 0.2, (g.until ?? until) + (g.until === undefined ? 1e3 : 0), reduced); n.textContent = value(figs, g); css(c, { opacity: Math.min(open, k).toFixed(3) }); }
    for (const { s: shot, t: e } of titles) { const next = plan[shot.index + 1], k = shown(t, shot.start + (shot.index ? 0.35 : 0.2), (next ? shot.end : until + 1e3) - 0.05, reduced); css(e, { opacity: k.toFixed(3), visibility: k > 0.001 ? 'visible' : 'hidden', transform: k < 1 && t < shot.end - 1 ? `translateY(${Math.round((1 - k) * 18)}px)` : '' }); }
    let stack = 0;
    for (const c of cards) {
      const k = shown(t, c.p.from, c.p.until, reduced), on = k > 0.001;
      if (c.p.kpi && on) c.note.textContent = [c.p.note, value(figs, { kpi: c.p.kpi })].filter(Boolean).join(' ');
      const a = on && stage ? stage.project(c.p.on, sim, c.p.lift) : null, foot = on && stage && c.p.lift ? stage.project(c.p.on, sim, 0) : a;
      const ok = on && (stage ? a?.front && a.inside : true);
      c.card.style.visibility = ok ? 'visible' : 'hidden'; c.line.style.visibility = c.dot.style.visibility = ok && stage ? 'visible' : 'hidden';
      if (!ok) continue;
      c.card.style.opacity = c.line.style.opacity = c.dot.style.opacity = k.toFixed(3);
      if (!c.size) { const r = c.card.getBoundingClientRect(), k = c.card.offsetWidth / (r.width || 1); css(c.card, { width: `${Math.ceil(r.width * k) + 1}px` }); c.size = { width: c.card.offsetWidth, height: c.card.offsetHeight }; }
      // With no 3D to point at, the callouts stack under the figures.
      const at2 = stage ? pinLayout(a, c.size, { width: w(), height: h() }, { side: c.p.side, avoid: strip && o.place !== 'bottom' ? [{ x: strip.offsetLeft, y: strip.offsetTop, w: strip.offsetWidth, h: strip.offsetHeight }] : [] }) : { x: w() * 0.06, y: h() * 0.06 + stack };
      stack += c.size.height + 16;
      // Whole pixels: text stays crisp, and Chrome cannot keep a card's edge from an earlier fraction.
      c.card.style.transform = `translate(${Math.round(at2.x)}px, ${Math.round(at2.y)}px)`;
      if (stage) {
        // Up from the object to the card's height, and across: never past the card and back.
        const mid = at2.y + c.size.height / 2, d = foot.y - a.y, f = d > 1 && mid > a.y ? Math.max(0, Math.min(1, (foot.y - mid) / d)) : 1, bend = { x: foot.x + (a.x - foot.x) * f, y: foot.y - d * f };
        c.line.setAttribute('points', `${foot.x.toFixed(1)},${foot.y.toFixed(1)} ${bend.x.toFixed(1)},${bend.y.toFixed(1)} ${at2.elbow.x.toFixed(1)},${mid.toFixed(1)}`); c.dot.setAttribute('cx', foot.x.toFixed(1)); c.dot.setAttribute('cy', foot.y.toFixed(1));
      }
    }
  }
  const render = (t) => { const k = Math.min(until, Math.max(at, t)); last = k; if (!hands) draw(k); };

  // ---- the engine, when this browser can
  const start = async () => {
    if (root.SIM_OFF || !R.supported()) { failed = 'this browser cannot draw WebGL'; return; }
    const tk = pageTokens();
    await Promise.all([document.fonts.load(`700 64px ${tk.fonts.headline}`), document.fonts.load(`600 32px ${tk.fonts.body}`)]);
    stage = await R.create(view, id, {
      colors: tk.colors, fonts: tk.fonts, logo: data.logo, params, quality: askedQuality(root) ?? (root.SIM_LIVE ? R.pickQuality() : 'standard'), reduced: reducedMotion(root),
      shots: cameraShots(plan, aspect()), clock, until: simEnd(plan, keys), pins: pins.map((p) => p.on),
      onLost: () => { failed = 'the browser took the 3D canvas away'; stage = null; view.style.display = 'none'; part.onLost?.(); if (last !== null) draw(last); },
    });
    const known = stage.kpis().map((k) => k.name);
    for (const g of [...hud.map((x) => x.kpi), ...pins.map((p) => p.kpi).filter(Boolean)]) if (!known.includes(g)) throw new Error(`sim "${id}": no figure "${g}" (it has ${known.join(', ') || 'none'})`);
  };
  part.ready = start().catch((e) => { failed = e.message; part.error = e; stage = null; }).then(() => { drawn = null; for (const c of cards) c.size = null; draw(last ?? at); return part; });

  Object.assign(render, {
    el, window: [at, until], part, ready: part.ready, simTime: clock,
    /** The simulation's figure now (after render(t) drew t), as text. */
    kpi: (name, fmt = {}) => value(figuresAt(shotAt(plan, last ?? at)), { ...fmt, kpi: name }),
    events: plan.map((s, i) => ({ name: s.id ?? `shot-${i + 1}`, t: s.start })).concat(pins.map((p, i) => ({ name: p.id ?? `pin-${i + 1}`, t: p.from }))),
    /** For npm run motion -- reading: the words on screen at t. */
    text: (t) => [...named.filter((s) => t >= s.start && t < s.end).flatMap((s) => [s.title, s.note]), ...pins.filter((p) => t >= p.from && t < p.until).flatMap((p) => [p.text, p.note]), ...hud.map((g) => g.label ?? g.kpi)].filter(Boolean).map((text) => ({ text })),
  });
  Object.defineProperties(part, {
    stage: { get: () => stage }, failed: { get: () => failed }, film: { get: () => last },
    hands: { get: () => hands, set: (v) => { hands = v; over.style.display = v ? 'none' : ''; drawn = null; if (!v && last !== null) draw(last); } },
  });
  root.SIMS.push(part);
  render(at);
  return render;
}

/** Every simulation of the page, loaded and drawn once. Returns the problems, as text. */
export async function simsReady(root) {
  const parts = await Promise.all((root.SIMS ?? []).map((p) => p.ready));
  return parts.filter((p) => p.failed).map((p) => ({ id: p.sim, why: p.failed, error: Boolean(p.error) }));
}
/** Waits until the 3D frames just drawn are really on their canvases. */
export function simsDrawn(root) {
  for (const p of root.SIMS ?? []) { const gl = p.stage?.renderer.getContext(); if (gl) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); }
}
