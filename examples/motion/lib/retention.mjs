// Where viewers left, by chapter. A published film's retention curve (the
// percentage of viewers still watching at each position) is cut into
// intervals, and each interval is matched to the chapters it overlaps. This is
// interval association only: an overlap fraction says how much of an interval
// a chapter covers, not how many viewers it lost, and a drop does not say why
// anyone left. It points the next review at a moment; the frames decide.
//
//   npm run motion -- retention retention.csv
//
// The CSV has a header and two columns: position and retention. Position is
// seconds, or a percentage of the film when its header ends in "%" (as YouTube
// Studio exports it); retention is a percentage (replays can take it over 100).

/** Parsed points [{ t, value }] in film seconds, sorted. */
export function parseRetention(csv, duration) {
  const rows = String(csv).trim().split(/\r?\n/).map((l) => l.split(/[,;\t]/).map((c) => c.trim().replace(/^"|"$/g, '')));
  if (rows.length < 3) throw new Error('retention: a header and at least two rows of position, retention');
  const [head, ...data] = rows, percent = /%\s*\)?$/.test(head[0]) || /\(%\)|percent/i.test(head[0]);
  if (percent && !(duration > 0)) throw new Error('retention: positions in % need the film length');
  const pts = data.filter((r) => r.length >= 2 && r[0] !== '').map((r, i) => {
    const pos = Number(r[0].replace('%', '')), value = Number(r[1].replace('%', ''));
    if (!Number.isFinite(pos) || !Number.isFinite(value) || value < 0 || value > 1000) throw new Error(`retention: row ${i + 2} is not a position and a percentage`);
    return { t: percent ? (pos / 100) * duration : pos, value };
  }).sort((a, b) => a.t - b.t);
  for (let i = 1; i < pts.length; i++) if (pts[i].t === pts[i - 1].t) throw new Error(`retention: two rows at ${pts[i].t}s`);
  if (duration > 0 && pts.at(-1).t > duration + 0.5) throw new Error(`retention: a position (${pts.at(-1).t}s) is after the film ends (${duration}s); is this the same cut?`);
  return pts;
}

/**
 * Intervals between consecutive points, each with its change in percentage
 * points and the chapters it overlaps. chapters: [{ at, title, id }] (the last
 * runs to `duration`). Sorted by the steepest loss first in `drops`.
 */
export function mapRetention(points, chapters, duration) {
  const spans = chapters.map((c, i) => ({ ...c, start: c.at, end: chapters[i + 1]?.at ?? duration }));
  const intervals = points.slice(0, -1).map((p, i) => {
    const q = points[i + 1], len = q.t - p.t;
    const overlaps = spans.filter((s) => s.start < q.t && s.end > p.t).map((s) => ({ chapter: s.id, title: s.title, fraction: Math.round(((Math.min(s.end, q.t) - Math.max(s.start, p.t)) / len) * 1000) / 1000 }));
    return { start: p.t, end: q.t, from: p.value, to: q.value, change: Math.round((q.value - p.value) * 100) / 100, perSecond: Math.round(((q.value - p.value) / len) * 100) / 100, overlaps, crossesChapters: overlaps.length > 1 };
  });
  const byChapter = spans.map((s) => {
    const mine = intervals.filter((iv) => iv.overlaps.some((o) => o.chapter === s.id));
    const change = mine.reduce((sum, iv) => sum + iv.change * iv.overlaps.find((o) => o.chapter === s.id).fraction, 0);
    return { chapter: s.id, title: s.title, start: s.start, end: s.end, change: Math.round(change * 100) / 100 };
  });
  return {
    intervals, byChapter,
    drops: [...intervals].filter((iv) => iv.change < 0).sort((a, b) => a.perSecond - b.perSecond).slice(0, 5),
    note: 'Interval association only: overlap fractions describe how much of an interval each chapter covers, not a share of viewers, and a drop does not say why viewers left.',
  };
}
