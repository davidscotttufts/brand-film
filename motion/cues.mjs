/**
 * Sound cues on visible events. A sound effect belongs to something the viewer
 * sees change: a counter landing, a bar settling, a block revealed, a
 * transition's cut. Every motion part lists its events in film seconds
 * (part.events: [{ name, t }]), so a cue names the event instead of a time
 * copied by hand, and follows it when the scene is re-timed:
 *
 *   const stat = GFX.scene($('stat'), 'stat-counter', { … }, { at: 12, until: 16 });
 *   const SFX = [GFX.cue(stat, 'land', 'chime', -20), …];
 *
 * cueIssues checks a cue list the way the mix will hear it: inside the film,
 * no more than two effects sounding at once, and effects inside a narration
 * take flagged as possible masking (a warning: a quiet tick under a word is
 * fine, a sweep over a name is not).
 */
const finite = (v) => Number.isFinite(v);

/** [t, effect, gainDb?] for window.SFX, at the named event of a motion part (plus offset seconds). */
export function cueOn(part, name, effect, gainDb, offset = 0) {
  const events = part?.events ?? [];
  const e = events.find((x) => x.name === name);
  if (!e) throw new Error(`no event "${name}" on this part; it has ${events.length ? events.map((x) => x.name).join(', ') : 'none'}`);
  if (typeof effect !== 'string' || !effect) throw new Error('a cue needs an effect id from sfx.json');
  const cue = [Math.round((e.t + offset) * 1000) / 1000, effect];
  if (gainDb !== undefined) cue.push(gainDb);
  return cue;
}

/**
 * Problems with a cue list. sfx: [[t, effect, gainDb?]]; durations: { effect: seconds }
 * (default 0.3 s); takes: [{ id, at, until }] narration windows.
 * Returns { errors: [], warnings: [] }.
 */
export function cueIssues(sfx, { duration, durations = {}, takes = [], maxOverlap = 2 } = {}) {
  const errors = [], warnings = [];
  const list = sfx.map(([t, id, g]) => ({ t, id, g, end: t + (durations[id] ?? 0.3) })).sort((a, b) => a.t - b.t);
  for (const c of list) {
    if (!finite(c.t) || c.t < 0 || (duration !== undefined && c.t >= duration)) errors.push(`"${c.id}" at ${c.t}s is outside the film`);
    if (c.g !== undefined && !(finite(c.g) && c.g <= 0 && c.g >= -60)) errors.push(`"${c.id}" at ${c.t}s: gain ${c.g} dB must be between -60 and 0`);
  }
  for (const c of list) {
    const sounding = list.filter((o) => o.t <= c.t + 1e-9 && o.end > c.t + 1e-9);
    if (sounding.length > maxOverlap) { errors.push(`${sounding.length} effects sound at once at ${c.t}s (${sounding.map((o) => o.id).join(', ')}); keep it to ${maxOverlap}`); break; }
  }
  for (const c of list) {
    const take = takes.find((k) => c.t < k.until && c.end > k.at);
    if (take && (c.g === undefined || c.g > -24)) warnings.push(`"${c.id}" at ${c.t}s sounds during take ${take.id}: it may mask a word (lower it to -24 dB or under, or move it to a gap)`);
  }
  return { errors, warnings };
}
