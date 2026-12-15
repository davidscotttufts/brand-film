/**
 * Navigation: chapters, detail branches and the player's controls, as pure
 * functions. The rendered film stays linear; these drive the interactive
 * player (npm run player) and deep links.
 *
 * Chapters: [{ at, title, id? }] in film seconds. The first is moved to 0:00
 * (a player needs one there); ids are slugs of the titles, made unique.
 *
 * Branches: optional detail scenes a presenter or a viewer can open from a
 * window of the film and return from at exactly the same moment:
 *   [{ id, label, from: [a, b], d, chapter? }]
 * `from` is the window in film seconds where the branch is offered, `d` its
 * length. Returning restores the moment and whether the film was playing. A branch never plays in the rendered MP4 (render(t) only covers the
 * linear film); scene.html draws it with renderBranch(id, localT). One level
 * only: a branch has no branches of its own. At most 12.
 *
 * The player is a reducer over a small state, so every key and button is
 * testable in Node:
 *   { t, playing, branch: null | { id, t }, returnTo: null | t, resume, blackout, help, captions, muted, reduced, hands }
 *
 * `hands` is the id of the simulation the viewer has taken control of, or null.
 * While it is set the film stands still at its moment; giving control back
 * ("return") restores that moment and whether the film was playing.
 */
export const MAX_BRANCHES = 12;
const finite = (v, d = 0) => (Number.isFinite(v) ? v : d);

/** A url-safe id from a title: "Why it matters" → "why-it-matters". */
export const slug = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'chapter';

/** Sorted, checked chapters with unique ids; the first starts at 0. */
export function checkedChapters(list, duration) {
  if (!Array.isArray(list)) throw new Error('chapters must be a list of { at, title }');
  const seen = new Set();
  const out = list.map((c, i) => {
    if (!c || typeof c.title !== 'string' || !c.title.trim()) throw new Error(`chapter ${i + 1} needs a title`);
    if (!(finite(c.at, NaN) >= 0)) throw new Error(`chapter "${c.title}" needs a time in seconds`);
    if (duration !== undefined && c.at >= duration) throw new Error(`chapter "${c.title}" starts at ${c.at}s, after the film ends (${duration}s)`);
    let id = slug(c.id ?? c.title), n = 2;
    while (seen.has(id)) id = `${slug(c.id ?? c.title)}-${n++}`;
    seen.add(id);
    return { at: c.at, title: c.title.trim(), id };
  }).sort((a, b) => a.at - b.at);
  for (let i = 1; i < out.length; i++) if (out[i].at === out[i - 1].at) throw new Error(`chapters "${out[i - 1].title}" and "${out[i].title}" start at the same time`);
  if (out.length) out[0] = { ...out[0], at: 0 };
  return out;
}

/** Checked branches: unique ids, windows inside the film, a positive length, one level, at most 12. */
export function checkedBranches(list, duration) {
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list)) throw new Error('branches must be a list');
  if (list.length > MAX_BRANCHES) throw new Error(`at most ${MAX_BRANCHES} branches; this film has ${list.length}`);
  const ids = new Set();
  return list.map((b, i) => {
    const id = slug(b?.id ?? '');
    if (!b?.id || id !== b.id) throw new Error(`branch ${i + 1}: id "${b?.id}" must be lower-case words joined by hyphens`);
    if (ids.has(id)) throw new Error(`two branches are called "${id}"`);
    ids.add(id);
    if (typeof b.label !== 'string' || !b.label.trim() || b.label.length > 60) throw new Error(`branch "${id}": a label of 1–60 characters says what it opens`);
    const [a, z] = Array.isArray(b.from) ? b.from : [];
    if (!(finite(a, NaN) >= 0 && z > a)) throw new Error(`branch "${id}": from must be [start, end] seconds, start before end`);
    if (duration !== undefined && z > duration) throw new Error(`branch "${id}" is offered until ${z}s, after the film ends (${duration}s)`);
    if (!(b.d > 0 && b.d <= 300)) throw new Error(`branch "${id}": d (its length) must be over 0 and at most 300 seconds`);
    if (b.branches) throw new Error(`branch "${id}": a branch has no branches of its own (one level only)`);
    return { id, label: b.label.trim(), from: [a, z], d: b.d, ...(b.chapter ? { chapter: b.chapter } : {}) };
  });
}

/** The chapter playing at t (the last one that has started), or null. */
export function chapterAt(chapters, t) {
  let cur = null;
  for (const c of chapters) if (c.at <= t + 1e-9) cur = c;
  return cur;
}
/** Where "next" goes from t: the next chapter's start, or null at the last. */
export const nextChapter = (chapters, t) => chapters.find((c) => c.at > t + 1e-6) ?? null;
/** Where "previous" goes from t: this chapter's start if more than `grace` seconds in, else the one before. */
export function prevChapter(chapters, t, grace = 1.5) {
  const i = chapters.findLastIndex((c) => c.at <= t + 1e-9);
  if (i < 0) return chapters[0] ?? null;
  return t - chapters[i].at > grace || i === 0 ? chapters[i] : chapters[i - 1];
}
/** The branches offered at t. */
export const branchesAt = (branches, t) => branches.filter((b) => t >= b.from[0] && t < b.from[1]);

/** The simulation on screen at t, or null. */
export const simAt = (sims, t) => sims.find((x) => t >= x.from[0] - 1e-9 && t < x.from[1]) ?? null;

/** The deep link for a position: #<chapter-id>, #t=12.5, or #<branch-id>/detail. */
export function hashFor(state, chapters) {
  if (state.branch) return `#${state.branch.id}/detail`;
  const c = chapterAt(chapters, state.t);
  return c && Math.abs(c.at - state.t) < 0.05 ? `#${c.id}` : `#t=${Math.round(state.t * 10) / 10}`;
}
/** A deep link back to a position: { t } or { branch } or null. */
export function parseHash(hash, chapters, branches = []) {
  const h = decodeURIComponent(String(hash ?? '').replace(/^#/, ''));
  if (!h) return null;
  const t = /^t=(\d+(?:\.\d+)?)$/.exec(h);
  if (t) return { t: Number(t[1]) };
  const d = /^([a-z0-9-]+)\/detail$/.exec(h);
  if (d && branches.some((b) => b.id === d[1])) return { branch: d[1] };
  const c = chapters.find((x) => x.id === h);
  return c ? { t: c.at } : null;
}

/**
 * A key to a player action, or null for keys the player leaves to the browser
 * (anything with Ctrl, Cmd or Alt held). Clickers send PageUp, PageDown and "b".
 */
export function keyAction({ key, ctrlKey, metaKey, altKey } = {}) {
  if (ctrlKey || metaKey || altKey) return null;
  switch (key) {
    case ' ': case 'k': case 'K': return 'play';
    case 'ArrowRight': case 'PageDown': case 'n': case 'N': return 'next';
    case 'ArrowLeft': case 'PageUp': case 'p': case 'P': return 'prev';
    case 'Home': return 'first';
    case 'End': return 'last';
    case 'Enter': case 'd': case 'D': return 'detail';
    case 'Escape': case 'Backspace': return 'return';
    case '.': case 'b': case 'B': return 'blackout';
    case '?': case 'h': case 'H': return 'help';
    case 'c': case 'C': return 'captions';
    case 'm': case 'M': return 'mute';
    case 'f': case 'F': return 'fullscreen';
    case 't': case 'T': return 'take';
    default: return /^[1-9]$/.test(key ?? '') ? `chapter:${Number(key)}` : null;
  }
}

/**
 * The same for the keys while the viewer has control of a simulation: they move
 * the simulation and its camera, and Esc gives control back.
 */
export function handsKeyAction({ key, ctrlKey, metaKey, altKey } = {}) {
  if (ctrlKey || metaKey || altKey) return null;
  switch (key) {
    case ' ': case 'k': case 'K': return 'sim:play';
    case '.': return 'sim:forward';
    case ',': return 'sim:back';
    case 'ArrowLeft': return 'sim:left';
    case 'ArrowRight': return 'sim:right';
    case 'ArrowUp': return 'sim:up';
    case 'ArrowDown': return 'sim:down';
    case '+': case '=': return 'sim:in';
    case '-': case '_': return 'sim:out';
    case 'r': case 'R': case '0': return 'sim:reset';
    case 'Escape': case 'Backspace': case 't': case 'T': return 'return';
    case 'f': case 'F': return 'fullscreen';
    case '?': case 'h': case 'H': return 'help';
    default: return null;
  }
}

export const initialState = (o = {}) => ({ hands: null, t: 0, playing: false, branch: null, returnTo: null, resume: false, blackout: false, help: false, captions: true, muted: false, reduced: false, ...o });

/**
 * The player's next state. ctx: { duration, chapters, branches, sims }, where sims
 * is [{ id, from: [a, b] }], the windows in which a simulation can be taken over. `tick` moves
 * time by dt while playing (a branch runs on its own clock and returns at its end).
 */
export function reduce(state, action, ctx) {
  const s = { ...state }, { duration, chapters = [], branches = [], sims = [] } = ctx;
  const seek = (t) => { s.t = Math.min(Math.max(0, t), duration); };
  const back = () => { if (s.branch) { s.t = s.returnTo; s.playing = s.resume; s.branch = null; s.returnTo = null; s.resume = false; } };
  const type = typeof action === 'string' ? action : action.type;
  const release = () => { if (s.hands) { s.hands = null; s.playing = s.resume; s.resume = false; } };
  if (s.hands) {
    // The film stands still: only giving control back, the help card and a jump elsewhere count.
    if (type === 'return' && s.help) { s.help = false; return s; }
    if (['return', 'take'].includes(type)) { release(); return s; }
    if (type === 'help') { s.help = !s.help; return s; }
    if (!['seek', 'first', 'last'].includes(type)) return s;
    release(); s.playing = false;
  }
  switch (type) {
    case 'play': if (!s.branch && s.t >= duration - 1e-6) s.t = 0; s.playing = !s.playing; break;
    case 'pause': s.playing = false; break;
    case 'next': { if (s.branch) { back(); break; } const c = nextChapter(chapters, s.t); seek(c ? c.at : duration); break; }
    case 'prev': { if (s.branch) { back(); break; } const c = prevChapter(chapters, s.t); seek(c ? c.at : 0); break; }
    case 'first': back(); seek(0); break;
    case 'last': back(); seek(duration); s.playing = false; break;
    case 'seek': back(); seek(action.t); break;
    case 'detail': {
      if (s.branch) break;
      const b = action.id ? branches.find((x) => x.id === action.id) : branchesAt(branches, s.t)[0];
      if (b) { s.returnTo = s.t; s.resume = s.playing; s.branch = { id: b.id, t: 0 }; s.playing = true; }
      break;
    }
    case 'take': {
      if (s.branch || s.blackout) break;
      const sim = action.id ? sims.find((x) => x.id === action.id) : simAt(sims, s.t);
      if (sim) { s.hands = sim.id; s.resume = s.playing; s.playing = false; }
      break;
    }
    case 'return': back(); s.help = false; break;
    case 'blackout': s.blackout = !s.blackout; break;
    case 'help': s.help = !s.help; break;
    case 'captions': s.captions = !s.captions; break;
    case 'mute': s.muted = !s.muted; break;
    case 'tick': {
      if (!s.playing || s.blackout) break;
      if (s.branch) {
        const b = branches.find((x) => x.id === s.branch.id), t = s.branch.t + action.dt;
        if (!b || t >= b.d) back(); else s.branch = { ...s.branch, t };
      } else { seek(s.t + action.dt); if (s.t >= duration) s.playing = false; }
      break;
    }
    default: {
      const m = /^chapter:(\d+)$/.exec(type);
      if (m && chapters[Number(m[1]) - 1]) { back(); seek(chapters[Number(m[1]) - 1].at); }
    }
  }
  return s;
}

/** The player's help card: [keys, what they do]. */
export const KEYS = Object.freeze([
  ['Space, K', 'play or pause'], ['→, PageDown, N', 'next chapter'], ['←, PageUp, P', 'previous chapter (or the start of this one)'],
  ['1–9', 'go to that chapter'], ['Home, End', 'the start, the end'], ['Enter, D', 'open the detail offered here'],
  ['Esc', 'return to the film where you left it'], ['B, .', 'black screen'], ['C', 'captions on or off'], ['M', 'sound on or off'],
  ['F', 'full screen'], ['?, H', 'this help'],
]);
/** Added to the help card of a film with simulation scenes: [keys, what they do]. */
export const SIM_KEYS = Object.freeze([['T', 'take control of the simulation on screen']]);
export const HANDS_KEYS = Object.freeze([
  ['Space', 'run or stop the simulation'], [', and .', 'five seconds back or on'], ['Arrows', 'turn the camera'], ['+ and −', 'nearer or further'],
  ['R', 'the film\'s own view'], ['Drag, wheel', 'turn, zoom; right-drag moves'], ['Click', 'inspect a machine or a load'], ['Esc, T', 'back to the film, at the moment you left'],
]);
