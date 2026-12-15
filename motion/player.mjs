/**
 * The interactive player: the film's own scene, played live in a browser with
 * chapters, detail branches, captions and the keys a presenter's clicker sends.
 * `npm run player` writes an offline folder whose page calls GFX.player(); the
 * rendered MP4 is unchanged. The film's frames still come only from render(t)
 * (and renderBranch(id, t) for a branch); the player only decides which t.
 *
 * The scene may define, next to DURATION and CAPTIONS:
 *   window.CHAPTERS = [{ at, title }]              chapter marks (else one per caption block)
 *   window.BRANCHES = [{ id, label, from: [a, b], d }]   details offered in a window of the film
 *   window.renderBranch = (id, t) => { … }         draws branch `id` at its local time t
 */
import { checkedChapters, checkedBranches, chapterAt, branchesAt, reduce, initialState, keyAction, handsKeyAction, hashFor, parseHash, simAt, KEYS, SIM_KEYS, HANDS_KEYS } from './nav.mjs';
import { simControls } from './sim-live.mjs';
import { simsReady } from './sim-mount.mjs';

const css = (el, style) => { Object.assign(el.style, style); return el; };
const make = (tag, style, text) => { const el = css(document.createElement(tag), style ?? {}); if (text != null) el.textContent = text; return el; };
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Chapters from the scene, or one per caption when it has none. */
function chaptersOf(root, duration) {
  if (Array.isArray(root.CHAPTERS) && root.CHAPTERS.length) return checkedChapters(root.CHAPTERS, duration);
  const caps = root.CAPTIONS ?? [];
  return checkedChapters(caps.length ? caps.map(([a, , text], i) => ({ at: i ? a : 0, title: String(text).split(/[.!?]/)[0].slice(0, 48) || `Part ${i + 1}` })) : [{ at: 0, title: 'Start' }], duration);
}

/**
 * Starts the player on this page. opts.audio: the film's sound (a file beside
 * the page; npm run player extracts it from the MP4). Returns { state, dispatch }.
 */
export function startPlayer(root, { audio: audioSrc } = {}) {
  const duration = root.DURATION, render = root.render;
  if (!(duration > 0) || typeof render !== 'function') throw new Error('the player needs the scene: window.DURATION and window.render');
  const chapters = chaptersOf(root, duration), branches = checkedBranches(root.BRANCHES, duration);
  if (branches.length && typeof root.renderBranch !== 'function') throw new Error('this scene offers BRANCHES but has no window.renderBranch(id, t)');
  const reducedQuery = root.matchMedia?.('(prefers-reduced-motion: reduce)');
  // Simulation scenes (GFX.sim): a viewer can take control of the one on screen.
  const live = root.SIMS?.length ? simControls(root, { onReturn: () => dispatch('return') }) : null;
  const ctx = { duration, chapters, branches, sims: live?.sims ?? [] };
  let state = initialState({ reduced: Boolean(reducedQuery?.matches) });
  root.GFX.reducedOverride = state.reduced;

  // The stage, scaled to the window and centred.
  const stage = document.getElementById('stage');
  css(document.documentElement, { background: 'var(--video-stage)', height: '100%' });
  css(document.body, { margin: '0', overflow: 'hidden', height: '100%', background: 'var(--video-stage)' });
  const fit = () => {
    const w = stage.offsetWidth, h = stage.offsetHeight, k = Math.min(root.innerWidth / w, (root.innerHeight - 56) / h);
    css(stage, { position: 'absolute', left: `${(root.innerWidth - w * k) / 2}px`, top: `${(root.innerHeight - 56 - h * k) / 2}px`, transform: `scale(${k})`, transformOrigin: '0 0' });
  };
  root.addEventListener('resize', fit); fit();

  // Chrome: a bar under the stage, a caption line, a help card and a black screen. Brand tokens only.
  const font = '400 15px/1.3 var(--video-font-label)';
  const bar = document.body.appendChild(make('div', { position: 'fixed', left: '0', right: '0', bottom: '0', height: '56px', display: 'flex', alignItems: 'center', gap: '12px', padding: '0 16px', boxSizing: 'border-box', background: 'var(--video-stage)', color: 'var(--video-stage-text)', font, borderTop: '1px solid var(--video-stage-rule)', zIndex: '1000' }));
  const button = (label, title, action) => { const b = bar.appendChild(make('button', { font, color: 'inherit', background: 'transparent', border: '1px solid var(--video-stage-rule)', borderRadius: '6px', padding: '6px 10px', cursor: 'pointer' }, label)); b.title = title; b.addEventListener('click', () => dispatch(action)); return b; };
  const play = button('Play', 'Space', 'play');
  button('‹', 'Previous chapter (←)', 'prev');
  button('›', 'Next chapter (→)', 'next');
  const scrub = bar.appendChild(make('input', { flex: '1', accentColor: 'var(--video-accent-on-stage)' }));
  Object.assign(scrub, { type: 'range', min: '0', max: String(duration), step: '0.01', value: '0' });
  scrub.setAttribute('aria-label', 'Position in the film');
  scrub.addEventListener('input', () => dispatch({ type: 'seek', t: Number(scrub.value) }));
  const time = bar.appendChild(make('span', { minWidth: '96px', textAlign: 'right', color: 'var(--video-stage-muted)' }));
  const where = bar.appendChild(make('span', { minWidth: '160px', maxWidth: '28vw', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }));
  // A phone's bar has room for the buttons and the position, not the rest.
  const narrow = () => { for (const e of [time, where]) e.style.display = root.innerWidth < 640 ? 'none' : ''; };
  root.addEventListener('resize', narrow); narrow();
  const detail = button('Detail', 'Enter', 'detail');
  const take = button('Take control', 'T: run this simulation yourself', 'take');
  css(take, { background: 'var(--video-accent)', color: '#fff', borderColor: 'transparent', fontWeight: '600' });
  button('?', 'Keys (?)', 'help');
  const caption = document.body.appendChild(make('div', { position: 'fixed', left: '50%', bottom: '80px', transform: 'translateX(-50%)', maxWidth: '80vw', padding: '8px 16px', background: 'var(--video-caption-box, var(--video-stage))', color: 'var(--video-caption-text, var(--video-stage-text))', font: '500 22px/1.35 var(--video-font-body)', borderRadius: '6px', zIndex: '999', textAlign: 'center' }));
  const black = document.body.appendChild(make('div', { position: 'fixed', inset: '0', background: '#000', zIndex: '1001', display: 'none' }));
  const help = document.body.appendChild(make('div', { position: 'fixed', inset: '10vh 20vw auto', padding: '24px 32px', background: 'var(--video-card)', color: 'var(--video-card-text)', font, borderRadius: '10px', zIndex: '1004', display: 'none', boxShadow: '0 20px 60px rgba(0,0,0,.4)' }));
  help.appendChild(make('div', { font: '600 22px/1.2 var(--video-font-headline)', marginBottom: '14px' }, 'Keys'));
  const keyRows = (list) => { for (const [keys, what] of list) { const row = help.appendChild(make('div', { display: 'flex', gap: '16px', margin: '4px 0' })); row.append(make('b', { minWidth: '180px' }, keys), make('span', {}, what)); } };
  keyRows(live ? [...KEYS, ...SIM_KEYS] : KEYS);
  if (live) { help.appendChild(make('div', { font: '600 18px/1.2 var(--video-font-headline)', margin: '14px 0 8px' }, 'While you have control')); keyRows(HANDS_KEYS); }
  css(help, { maxHeight: '80vh', overflow: 'auto' });
  help.appendChild(make('div', { marginTop: '14px', color: 'var(--video-card-muted)' }, `Chapters: ${chapters.map((c, i) => `${i + 1} ${c.title}`).join(' · ')}`));

  const audio = audioSrc ? document.body.appendChild(make('audio', {})) : null;
  if (audio) { audio.src = audioSrc; audio.preload = 'auto'; }

  let shown = null;
  const draw = () => {
    const key = state.branch ? `b:${state.branch.id}:${state.branch.t.toFixed(4)}` : `t:${state.t.toFixed(4)}`;
    if (key !== shown && !state.hands) { shown = key; if (state.branch) root.renderBranch(state.branch.id, state.branch.t); else render(state.t); }
    const sim = live && !state.branch ? simAt(live.sims, state.t) : null;
    take.style.display = sim && live.can(sim.id) ? '' : 'none';
    const offered = state.branch ? [] : branchesAt(branches, state.t);
    play.textContent = state.playing ? 'Pause' : 'Play';
    scrub.value = String(state.branch ? state.returnTo : state.t);
    time.textContent = state.branch ? `detail ${clock(state.branch.t)}` : `${clock(state.t)} / ${clock(duration)}`;
    where.textContent = state.branch ? `${branches.find((b) => b.id === state.branch.id).label} (Esc returns)` : chapterAt(chapters, state.t)?.title ?? '';
    detail.style.display = offered.length ? '' : 'none';
    if (offered.length) detail.textContent = offered[0].label;
    const cap = !state.branch && state.captions ? (root.CAPTIONS ?? []).find(([a, b]) => state.t >= a && state.t < b) : null;
    caption.textContent = cap ? cap[2] : '';
    caption.style.display = cap ? '' : 'none';
    black.style.display = state.blackout ? '' : 'none';
    help.style.display = state.help ? '' : 'none';
    const hash = hashFor(state, chapters);
    if (!state.playing && root.location.hash !== hash) root.history?.replaceState(null, '', hash);
  };
  const syncAudio = () => {
    if (!audio) return;
    audio.muted = state.muted;
    const want = state.playing && !state.branch && !state.blackout;
    if (Math.abs(audio.currentTime - state.t) > 0.25) audio.currentTime = state.t;
    if (want && audio.paused) audio.play().catch(() => {});
    if (!want && !audio.paused) audio.pause();
  };
  function dispatch(action) {
    if (action === 'fullscreen') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); return; }
    // A simulation this browser cannot draw stays the film's poster: there is nothing to take control of.
    const type = action?.type ?? action, want = live && (action?.id ?? simAt(live.sims, state.t)?.id);
    if (type === 'take' && !state.hands && !(want && live.can(want))) return;
    const had = state.hands;
    state = reduce(state, action, ctx);
    if (live && had !== state.hands) { if (had) live.release(); if (state.hands && !live.take(state.hands)) state = { ...state, hands: null }; if (!state.hands) { shown = null; take.focus({ preventScroll: true }); } }
    syncAudio(); draw();
  }

  root.addEventListener('keydown', (e) => {
    if (state.hands) {
      const a = handsKeyAction(e), tag = e.target?.tagName;
      // A slider or a list keeps Space and the arrows, a button keeps Space.
      if (!a || (e.key === ' ' && /^(INPUT|SELECT|BUTTON)$/.test(tag)) || (/^Arrow/.test(e.key) && /^(INPUT|SELECT)$/.test(tag))) return;
      e.preventDefault();
      if (a.startsWith('sim:')) live.key(a); else dispatch(a);
      return;
    }
    const action = keyAction(e);
    if (!action || e.target?.tagName === 'INPUT' && action !== 'play' && !/^chapter:/.test(action)) return;
    e.preventDefault();
    dispatch(action);
  });
  reducedQuery?.addEventListener?.('change', (e) => { state = { ...state, reduced: e.matches }; root.GFX.reducedOverride = e.matches; shown = null; draw(); });

  // The clock: the audio's own position while the film plays with sound, else the frame clock.
  let last = null;
  const frame = (now) => {
    const dt = last === null ? 0 : Math.min(0.25, (now - last) / 1000);
    last = now;
    if (state.playing && !state.blackout) {
      if (audio && !state.branch && !audio.paused && !state.muted) {
        state = { ...state, t: Math.min(duration, audio.currentTime) };
        if (audio.ended || state.t >= duration) state = { ...state, playing: false };
      } else state = reduce(state, { type: 'tick', dt }, ctx);
      syncAudio(); draw();
    }
    root.requestAnimationFrame(frame);
  };
  const start = parseHash(root.location.hash, chapters, branches);
  if (start?.t !== undefined) state = reduce(state, { type: 'seek', t: start.t }, ctx);
  if (start?.branch) state = { ...reduce(state, { type: 'detail', id: start.branch }, ctx), playing: false };
  draw();
  if (live) simsReady(root).then((bad) => { for (const b of bad) console.warn(`[sim] ${b.id}: ${b.why}; its pictures are shown instead`); shown = null; draw(); });
  root.requestAnimationFrame(frame);
  return { get state() { return state; }, dispatch, chapters, branches };
}
