/**
 * The live part of a simulation scene in the player. The film is guided by
 * default; "Take control" hands the viewer the same simulation, at the same
 * second and from the same place, full window: run it, move through its time,
 * change its settings, turn the camera, click a machine. Giving control back
 * puts the film where it was, to the frame.
 */
import { reducedMotion } from './dom.mjs';

const css = (el, style) => { Object.assign(el.style, style); return el; };
const make = (tag, style, text) => { const el = css(document.createElement(tag), style ?? {}); if (text != null) el.textContent = text; return el; };
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const SPEEDS = [0.5, 1, 2, 4, 8, 16];

/** The controls for the page's simulations. Returns { take(id), release(), key(action), sims }. */
export function simControls(root, { onReturn }) {
  const parts = (root.SIMS ?? []);
  const sims = parts.map((p) => ({ id: p.id, from: p.window, label: p.label }));
  const font = '400 15px/1.35 var(--video-font-label)';
  const host = document.body.appendChild(make('div', { position: 'fixed', inset: '0', zIndex: '1003', background: 'var(--video-stage)', display: 'none' }));
  host.tabIndex = -1; host.style.outline = 'none'; host.setAttribute('role', 'region'); host.setAttribute('aria-label', 'The simulation, in your control');
  const room = host.appendChild(make('div', { position: 'absolute', inset: '0' }));
  let cur = null, changed = false, timer = null, home = null, ui = null;

  const control = (tag, style, text) => make(tag, { font, color: 'inherit', background: 'transparent', border: '1px solid var(--video-card-muted)', borderRadius: '6px', padding: '8px 12px', cursor: 'pointer', minHeight: '40px', ...style }, text);
  function panel(part) {
    const stage = part.stage, small = root.innerWidth < 720;
    const p = host.appendChild(make('div', { position: 'absolute', zIndex: '2', background: 'var(--video-card)', color: 'var(--video-card-text)', font, borderRadius: '12px', padding: '16px 18px', boxSizing: 'border-box', overflow: 'auto', boxShadow: '0 12px 40px rgba(0,0,0,.28)', ...(small ? { left: '8px', right: '8px', bottom: '8px', maxHeight: '46vh' } : { right: '16px', top: '16px', width: '320px', maxHeight: 'calc(100vh - 32px)' }) }));
    const back = p.appendChild(control('button', { width: '100%', background: 'var(--video-accent)', color: '#fff', border: '0', fontWeight: '600' }, 'Back to the film'));
    back.addEventListener('click', onReturn);
    p.appendChild(make('div', { font: '600 20px/1.2 var(--video-font-headline)', margin: '14px 0 8px' }, part.label));
    const row = p.appendChild(make('div', { display: 'flex', gap: '8px', alignItems: 'center' }));
    const play = row.appendChild(control('button', { flex: '1' }, 'Run')); play.addEventListener('click', () => key('sim:play'));
    const speed = row.appendChild(control('select', { background: 'var(--video-card)' })); speed.setAttribute('aria-label', 'Speed');
    for (const v of SPEEDS) { const x = speed.appendChild(make('option', {}, `${v}×`)); x.value = v; }
    speed.value = '1'; speed.addEventListener('change', () => { stage.speed = Number(speed.value); if (stage.playing) stage.play(stage.speed); });
    const seek = p.appendChild(make('input', { width: '100%', accentColor: 'var(--video-accent)', margin: '10px 0 2px' })); Object.assign(seek, { type: 'range', min: 0, max: stage.duration, step: 0.1 }); seek.setAttribute('aria-label', 'Simulation time');
    seek.addEventListener('input', () => stage.seek(Number(seek.value)));
    const time = p.appendChild(make('div', { color: 'var(--video-card-muted)', fontVariantNumeric: 'tabular-nums' }));
    const kp = p.appendChild(make('dl', { margin: '12px 0', display: 'grid', gridTemplateColumns: '1fr auto', gap: '4px 12px' }));
    const rows = stage.kpis().map((k) => { kp.append(make('dt', { color: 'var(--video-card-muted)' }, k.name)); return kp.appendChild(make('dd', { margin: '0', fontWeight: '600', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }, '–')); });
    if (part.controls.length) p.appendChild(make('div', { font: '600 16px/1.2 var(--video-font-headline)', margin: '12px 0 4px' }, 'What if'));
    const inputs = part.controls.map((c) => {
      const l = p.appendChild(make('label', { display: 'block', margin: '8px 0' })), head = l.appendChild(make('span', { display: 'flex', justifyContent: 'space-between' }, c.label)), out = head.appendChild(make('b', {}));
      const i = l.appendChild(make('input', { width: '100%', accentColor: 'var(--video-accent)' })); Object.assign(i, { type: 'range', min: c.min, max: c.max, step: c.step, value: part.params[c.key] ?? c.value });
      const say = () => { out.textContent = `${i.value}${c.unit ? ` ${c.unit}` : ''}`; }; say();
      i.addEventListener('input', say);
      i.addEventListener('change', () => { changed = true; stage.set({ [c.key]: Number(i.value) }); seek.max = stage.duration; tick(); });
      return { i, c, say };
    });
    if (inputs.length) p.appendChild(control('button', { width: '100%' }, 'Film settings again')).addEventListener('click', () => { for (const { i, c, say } of inputs) { i.value = part.params[c.key] ?? c.value; say(); } changed = false; stage.set(Object.fromEntries(inputs.map(({ i, c }) => [c.key, Number(i.value)]))); tick(); });
    const q = p.appendChild(make('label', { display: 'flex', gap: '8px', alignItems: 'center', margin: '12px 0 4px' })), box = q.appendChild(make('input', {})); Object.assign(box, { type: 'checkbox', checked: stage.quality === 'phone' }); q.append('Light drawing (for a phone or an older computer)');
    const full = stage.quality === 'phone' ? 'standard' : stage.quality; box.addEventListener('change', () => { stage.setQuality(box.checked ? 'phone' : full); tick(); });
    const seen = p.appendChild(make('div', { margin: '10px 0 0', padding: '10px 12px', borderLeft: '4px solid var(--video-accent)', color: 'var(--video-card-text)' }, 'Click a machine, a truck or a load to see what it is doing. Drag to turn, wheel or pinch to zoom.')); seen.setAttribute('aria-live', 'polite');
    return { p, back, play, speed, seek, time, rows, seen };
  }
  const value = (k) => (k.unit === 'percent' ? `${Math.round(k.value * 100)}%` : String(Math.round(k.value)).replace(/\B(?=(\d{3})+$)/g, ','));
  function tick() {
    const s = cur?.stage; if (!s || !ui) return;
    if (document.activeElement !== ui.seek) ui.seek.value = s.time;
    ui.time.textContent = `${clock(s.time)} of ${clock(s.duration)} simulated`;
    ui.play.textContent = s.playing ? 'Stop' : 'Run';
    s.kpis().forEach((k, i) => { if (ui.rows[i]) ui.rows[i].textContent = value(k); });
    if (ui.picked) ui.seen.textContent = s.describe(ui.picked);
  }

  function take(id) {
    const part = parts.find((p) => p.id === id);
    if (!part?.stage || cur) return false;
    cur = part; changed = false; home = { view: part.view, parent: part.view.parentNode, next: part.view.nextSibling };
    part.hands = true;
    host.style.display = ''; room.appendChild(part.view);
    part.stage.speed ??= 1; part.stage.takeOver(true);
    ui = panel(part); ui.speed.value = String(part.stage.speed);
    part.stage.onPick((a) => { if (ui) { ui.picked = a; ui.seen.textContent = a ? part.stage.describe(a) : 'Nothing selected.'; } });
    if (!reducedMotion(root)) part.stage.play(part.stage.speed);
    timer = root.setInterval(tick, 200); tick();
    host.focus({ preventScroll: true }); // the region, not a button: Space runs and stops the simulation
    return true;
  }
  function release() {
    if (!cur) return;
    root.clearInterval(timer); ui.p.remove(); ui = null;
    const part = cur; cur = null;
    part.stage?.takeOver(false);
    home.parent.insertBefore(home.view, home.next); host.style.display = 'none';
    if (part.stage && changed) part.stage.set(Object.fromEntries(part.controls.map((c) => [c.key, part.params[c.key] ?? c.value])));
    part.hands = false; // draws the film's own moment again
  }
  function key(action) {
    const s = cur?.stage; if (!s) return;
    switch (action) {
      case 'sim:play': if (s.playing) s.pause(); else { if (s.time >= s.duration - 0.05) s.seek(0); s.play(s.speed); } break;
      case 'sim:forward': s.seek(s.time + 5); break;
      case 'sim:back': s.seek(s.time - 5); break;
      case 'sim:left': s.turn(-0.12, 0); break;
      case 'sim:right': s.turn(0.12, 0); break;
      case 'sim:up': s.turn(0, -0.08); break;
      case 'sim:down': s.turn(0, 0.08); break;
      case 'sim:in': s.zoom(0.86); break;
      case 'sim:out': s.zoom(1 / 0.86); break;
      case 'sim:reset': s.home(); break;
    }
    tick();
  }
  for (const p of parts) p.onLost = () => { if (cur === p) onReturn(); };
  return { sims, take, release, key, get active() { return cur?.id ?? null; }, can: (id) => Boolean(parts.find((p) => p.id === id)?.stage) };
}
