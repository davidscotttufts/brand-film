/**
 * Reading-time check for film scenes.
 *
 * Rule: from the moment a block of on-screen text is first fully inside the
 * frame, it must stay fully inside the frame, continuously, for at least
 *   max(min, CJK characters ÷ cjkCps + other non-space characters ÷ latinCps + pad)
 * seconds. Text that never fully enters the frame is reported as never readable.
 * Text the viewer is not meant to read in full (fine print swept past by a camera)
 * may be marked `pass: true`: it is listed, never timed. Anything a claim depends
 * on must not be marked.
 *
 * Port of core/render/readcheck.mjs from Lemo-Opuscar by Lemomo (LemoLab)
 * (https://github.com/lemomo-ai/lemo-opuscar), MIT licence, Copyright (c) 2026
 * SecondFirst Pty Ltd, trading as LemoLab. See motion/NOTICE.md. Changes: the
 * sampling loop is a pure function over a `textsAt(t)` callback (no browser), it
 * steps by an integer frame index instead of accumulating floating-point time,
 * and it returns a structured report instead of printing.
 *
 * Text-box contract, per sample: [{ id, text, x0, y0, x1, y1, pass? }] in
 * viewport pixels. `text` is the block's complete text from its first frame: a
 * typewriter reveal reports the full string and lets the picture decide which
 * characters show. A caption bar is not reported; captions are timed by their
 * own WebVTT checks.
 */
export const READING_DEFAULTS = Object.freeze({ step: 1 / 25, latinCps: 15, cjkCps: 4.5, pad: 1.5, min: 1.5, width: 1920, height: 1080 });

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
export function readingSeconds(text, options = {}) {
  const { latinCps, cjkCps, pad, min } = { ...READING_DEFAULTS, ...options };
  let cjk = 0, other = 0;
  for (const ch of String(text)) { if (/\s/.test(ch)) continue; if (CJK.test(ch)) cjk++; else other++; }
  return Math.max(min, cjk / cjkCps + other / latinCps + pad);
}

/**
 * @param {(t: number) => Array<{id: string|number, text: string, x0: number, y0: number, x1: number, y1: number, pass?: boolean}>} textsAt
 * @param {number} duration seconds
 * @returns {{ ok: boolean, checked: boolean, blocks: Array, partial: Array, passing: Array }}
 */
export function readingReport(textsAt, duration, options = {}) {
  const o = { ...READING_DEFAULTS, ...options };
  if (!(duration > 0) || !(o.step > 0) || !(o.latinCps > 0) || !(o.cjkCps > 0)) throw Error('The reading check needs a positive duration, step and reading speeds.');
  const seen = new Map(), partial = new Map(), passing = new Map();
  const frames = Math.floor(duration / o.step + 1e-9);
  for (let i = 0; i <= frames; i++) {
    const t = Math.min(i * o.step, duration), visible = new Set();
    for (const b of textsAt(t) || []) {
      const id = String(b.id), key = id + '\u0000' + b.text; // new text under the same id is a new block
      if (b.pass) { if (!passing.has(key)) passing.set(key, { id, text: b.text, start: t }); continue; }
      if (!(b.x0 >= 0 && b.y0 >= 0 && b.x1 <= o.width && b.y1 <= o.height)) { if (!partial.has(key)) partial.set(key, { id, text: b.text, start: t }); continue; }
      visible.add(key);
      let s = seen.get(key);
      if (!s) seen.set(key, s = { id, text: b.text, start: t, held: 0, done: false });
      if (!s.done) s.held = Math.min(t + o.step, duration) - s.start;
    }
    for (const [k, s] of seen) if (!visible.has(k)) s.done = true; // only the first continuous stretch counts
  }
  for (const k of seen.keys()) partial.delete(k);
  const blocks = [...seen.values()].map(({ done, ...s }) => {
    const needed = readingSeconds(s.text, o);
    return { ...s, needed, ok: s.held >= needed - 1e-6, shortBy: Math.max(0, needed - s.held) };
  });
  const checked = blocks.length + partial.size + passing.size > 0;
  return { checked, ok: checked && partial.size === 0 && blocks.every(b => b.ok), blocks, partial: [...partial.values()], passing: [...passing.values()] };
}

/** One plain-language line per problem, for the review. */
export function readingIssues(report) {
  if (!report.checked) return ['The reading-time check could not run: the scene reported no on-screen text. This is not a pass.'];
  const quote = t => `“${t.length > 40 ? t.slice(0, 39) + '…' : t}”`;
  return [
    ...report.blocks.filter(b => !b.ok).map(b => `${quote(b.text)} is on screen for ${b.held.toFixed(1)} s but needs ${b.needed.toFixed(1)} s to read. Hold the scene ${b.shortBy.toFixed(1)} s longer or shorten the text.`),
    ...report.partial.map(p => `${quote(p.text)} never fits fully inside the frame, so it can't be read. Move or shorten it.`),
  ];
}
