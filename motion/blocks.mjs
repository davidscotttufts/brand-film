/**
 * Typed scene blocks: a scene made from data instead of drawn by hand. An
 * ordered list of up to six blocks (text, callout, stat, quote, checklist,
 * chart, table, flow, image) is checked, laid out for the stage's shape, and revealed one
 * block at a time. GFX.blocks (dom/blocks.mjs) builds the DOM in the brand's
 * tokens; this module is the pure part: the limits, the layout and the cues.
 *
 *   { id: 'b1', kind: 'text', text, size: 'title' | 'body' | 'caption', accent? }
 *   { id, kind: 'callout', text }
 *   { id, kind: 'stat', value, decimals?, prefix?, suffix?, label }
 *   { id, kind: 'quote', text, attribution? }
 *   { id, kind: 'checklist', items: [2–6 short lines] }
 *   { id, kind: 'chart', title?, bars: [{ label, value ≥ 0 }], unit? }
 *   { id, kind: 'table', title?, columns: [2–4 { label, align?: 'start' | 'end' }], rows: [1–6 rows of short text], source?, date?, allowBlank? }
 *   { id, kind: 'flow', title?, direction: 'right' | 'down', steps: [2–6 { label, note? }] }
 *   { id, kind: 'image', src (a file in the film folder), alt }
 *
 * A table appears row by row and a flow step by step; nothing is filled in: an
 * empty cell is refused unless the table says allowBlank, and a table or flow
 * that cannot be read at its size is refused, never squeezed (structureFit).
 *
 * Ids are stable: reordering two blocks moves their place and their turn in the
 * reveal, never their ids, so a sound cued on a block's id follows it.
 *
 * Layout: the scene's heading area is left alone (`top`). With exactly one image
 * on a 16:9 stage the image takes the right column and the rest stack on the
 * left; otherwise everything stacks across the safe width. Each block's height
 * is its kind's weight, scaled to fit, never under its minimum share of the
 * frame (a chart 15 %, a callout 8 %, text 5 %): a mix that cannot fit is refused.
 */
export const LIMITS = Object.freeze({ blocks: 6, text: 600, callout: 240, alt: 300, bars: 8, label: 40, title: 120, statLabel: 80, quote: 240, attribution: 80, items: 6, minItems: 2, item: 60, unit: 12,
  columns: 4, minColumns: 2, header: 24, rows: 6, cell: 40, source: 160, steps: 6, minSteps: 2, step: 32, note: 60 });
export const KINDS = Object.freeze(['text', 'callout', 'stat', 'quote', 'checklist', 'chart', 'table', 'flow', 'image']);
const WEIGHT = { text: 1, callout: 1.1, stat: 1.6, quote: 1.6, checklist: 2, chart: 2.6, table: 3, flow: 2.2, image: 3 };
const MIN_SHARE = { text: 0.05, callout: 0.08, stat: 0.12, quote: 0.1, checklist: 0.14, chart: 0.15, table: 0.16, flow: 0.12, image: 0.15 };
const TEXT_SIZES = ['title', 'body', 'caption'];
const ID = /^[a-z0-9][a-z0-9-]{0,31}$/;

const str = (v, max, min = 1) => typeof v === 'string' && v.trim().length >= min && v.length <= max;
const only = (b, keys) => Object.keys(b).filter((k) => !keys.includes(k));

/** Every problem with a block list, as plain-language strings (empty when it is fine). */
export function blockProblems(blocks) {
  const out = [];
  if (!Array.isArray(blocks) || !blocks.length) return ['a block scene needs at least one block'];
  if (blocks.length > LIMITS.blocks) out.push(`at most ${LIMITS.blocks} blocks in a scene; this one has ${blocks.length}`);
  const ids = new Set();
  blocks.forEach((b, i) => {
    const at = `block ${i + 1}${b?.id ? ` ("${b.id}")` : ''}`;
    if (!b || typeof b !== 'object') { out.push(`${at} is not an object`); return; }
    if (!ID.test(b.id ?? '')) out.push(`${at}: id must be lower-case letters, digits and hyphens (up to 32)`);
    else if (ids.has(b.id)) out.push(`${at}: the id is used twice`);
    ids.add(b.id);
    if (!KINDS.includes(b.kind)) { out.push(`${at}: kind must be one of ${KINDS.join(', ')}`); return; }
    const extra = (keys) => { for (const k of only(b, ['id', 'kind', 'at', ...keys])) out.push(`${at}: "${k}" is not a setting of a ${b.kind} block`); };
    if (b.at !== undefined && !(Number.isFinite(b.at) && b.at >= 0)) out.push(`${at}: at must be a time in seconds`);
    switch (b.kind) {
      case 'text': extra(['text', 'size', 'accent']);
        if (!str(b.text, LIMITS.text)) out.push(`${at}: text of 1–${LIMITS.text} characters`);
        if (b.size !== undefined && !TEXT_SIZES.includes(b.size)) out.push(`${at}: size is title, body or caption`);
        if (b.accent !== undefined && !(typeof b.accent === 'string' && b.text?.includes(b.accent))) out.push(`${at}: accent must be a phrase of the text`);
        break;
      case 'callout': extra(['text']); if (!str(b.text, LIMITS.callout)) out.push(`${at}: text of 1–${LIMITS.callout} characters`); break;
      case 'stat': extra(['value', 'decimals', 'prefix', 'suffix', 'label']);
        if (!(Number.isFinite(b.value) && Math.abs(b.value) < 1e15)) out.push(`${at}: value must be a finite number`);
        if (b.decimals !== undefined && !(Number.isInteger(b.decimals) && b.decimals >= 0 && b.decimals <= 4)) out.push(`${at}: decimals is 0–4`);
        if (b.prefix !== undefined && !str(b.prefix, 4)) out.push(`${at}: prefix up to 4 characters`);
        if (b.suffix !== undefined && !str(b.suffix, 12)) out.push(`${at}: suffix up to 12 characters`);
        if (!str(b.label, LIMITS.statLabel)) out.push(`${at}: label of 1–${LIMITS.statLabel} characters`);
        break;
      case 'quote': extra(['text', 'attribution']);
        if (!str(b.text, LIMITS.quote)) out.push(`${at}: text of 1–${LIMITS.quote} characters`);
        if (b.attribution !== undefined && !str(b.attribution, LIMITS.attribution)) out.push(`${at}: attribution up to ${LIMITS.attribution} characters`);
        break;
      case 'checklist': extra(['items']);
        if (!Array.isArray(b.items) || b.items.length < LIMITS.minItems || b.items.length > LIMITS.items) out.push(`${at}: ${LIMITS.minItems}–${LIMITS.items} items`);
        else b.items.forEach((x, j) => { if (!str(x, LIMITS.item)) out.push(`${at}: item ${j + 1} of 1–${LIMITS.item} characters`); });
        break;
      case 'chart': extra(['title', 'bars', 'unit']);
        if (b.title !== undefined && !str(b.title, LIMITS.title)) out.push(`${at}: title up to ${LIMITS.title} characters`);
        if (b.unit !== undefined && !str(b.unit, LIMITS.unit)) out.push(`${at}: unit up to ${LIMITS.unit} characters`);
        if (!Array.isArray(b.bars) || !b.bars.length || b.bars.length > LIMITS.bars) out.push(`${at}: 1–${LIMITS.bars} bars`);
        else b.bars.forEach((x, j) => {
          if (!str(x?.label, LIMITS.label)) out.push(`${at}: bar ${j + 1} needs a label of 1–${LIMITS.label} characters`);
          if (!(Number.isFinite(x?.value) && x.value >= 0)) out.push(`${at}: bar ${j + 1} needs a value of 0 or more`);
        });
        break;
      case 'table': {
        extra(['title', 'columns', 'rows', 'source', 'date', 'allowBlank']);
        if (b.title !== undefined && !str(b.title, LIMITS.title)) out.push(`${at}: title up to ${LIMITS.title} characters`);
        const cols = Array.isArray(b.columns) ? b.columns : [], seen = new Set();
        if (cols.length < LIMITS.minColumns || cols.length > LIMITS.columns) out.push(`${at}: ${LIMITS.minColumns}–${LIMITS.columns} columns`);
        cols.forEach((c, j) => {
          if (!str(c?.label, LIMITS.header)) { out.push(`${at}: column ${j + 1} needs a header of 1–${LIMITS.header} characters`); return; }
          if (seen.has(c.label.trim().toLowerCase())) out.push(`${at}: two columns are headed "${c.label}"`);
          seen.add(c.label.trim().toLowerCase());
          if (c.align !== undefined && !['start', 'end'].includes(c.align)) out.push(`${at}: column ${j + 1}: align is start or end`);
        });
        if (!Array.isArray(b.rows) || !b.rows.length || b.rows.length > LIMITS.rows) out.push(`${at}: 1–${LIMITS.rows} rows`);
        else b.rows.forEach((row, j) => {
          if (!Array.isArray(row) || row.length !== cols.length) { out.push(`${at}: row ${j + 1} needs one cell for each of the ${cols.length} columns`); return; }
          row.forEach((x, k) => {
            if (typeof x !== 'string' || x.length > LIMITS.cell) out.push(`${at}: row ${j + 1}, column ${k + 1} is text of up to ${LIMITS.cell} characters`);
            else if (!x.trim() && b.allowBlank !== true) out.push(`${at}: row ${j + 1}, column ${k + 1} is empty: fill it, or set allowBlank`);
          });
        });
        if (b.source !== undefined && !str(b.source, LIMITS.source)) out.push(`${at}: source up to ${LIMITS.source} characters`);
        if (b.date !== undefined && !(/^\d{4}-\d{2}-\d{2}$/.test(b.date) && !Number.isNaN(Date.parse(b.date)))) out.push(`${at}: date is YYYY-MM-DD`);
        if (b.date !== undefined && b.source === undefined) out.push(`${at}: a date needs a source`);
        break;
      }
      case 'flow': {
        extra(['title', 'direction', 'steps']);
        if (b.title !== undefined && !str(b.title, LIMITS.title)) out.push(`${at}: title up to ${LIMITS.title} characters`);
        if (!['right', 'down'].includes(b.direction)) out.push(`${at}: direction is right or down`);
        const seen = new Set();
        if (!Array.isArray(b.steps) || b.steps.length < LIMITS.minSteps || b.steps.length > LIMITS.steps) out.push(`${at}: ${LIMITS.minSteps}–${LIMITS.steps} steps`);
        else b.steps.forEach((x, j) => {
          if (!str(x?.label, LIMITS.step)) { out.push(`${at}: step ${j + 1} needs a label of 1–${LIMITS.step} characters`); return; }
          if (seen.has(x.label.trim().toLowerCase())) out.push(`${at}: two steps are called "${x.label}"`);
          seen.add(x.label.trim().toLowerCase());
          if (x.note !== undefined && !str(x.note, LIMITS.note)) out.push(`${at}: step ${j + 1}: note up to ${LIMITS.note} characters`);
        });
        break;
      }
      case 'image': extra(['src', 'alt']);
        if (!(typeof b.src === 'string' && /^[\w./-]+\.(png|jpe?g|webp|svg)$/i.test(b.src) && !b.src.includes('..') && !/^[a-z]+:/i.test(b.src))) out.push(`${at}: src must be an image file in the film folder (no URLs)`);
        if (!str(b.alt, LIMITS.alt)) out.push(`${at}: alt text of 1–${LIMITS.alt} characters says what the picture shows`);
        break;
    }
  });
  return out;
}

/** Throws with every problem listed; returns the blocks. */
export function checkedBlocks(blocks) {
  const p = blockProblems(blocks);
  if (p.length) throw new Error(`blocks: ${p.join('; ')}`);
  return blocks;
}

/**
 * Rectangles for each block in a width × height stage, in px:
 * [{ id, kind, x, y, w, h }]. `margin` is the side margin, `top` the first
 * free y (below the heading), `bottom` the space kept free at the foot, `gap`
 * the space between blocks.
 */
export function layoutBlocks(blocks, { width = 1920, height = 1080, margin = 160, top = 300, bottom = 120, gap = 28 } = {}) {
  checkedBlocks(blocks);
  const images = blocks.filter((b) => b.kind === 'image'), wide = width / height > 1.3;
  const column = images.length === 1 && wide && blocks.length > 1;
  const area = { x: margin, y: top, w: width - 2 * margin, h: height - top - bottom };
  if (area.h <= 0 || area.w <= 0) throw new Error('blocks: no room under the heading on this stage');
  const out = [];
  const stack = (list, box) => {
    const total = list.reduce((s, b) => s + WEIGHT[b.kind], 0), free = box.h - gap * (list.length - 1);
    let y = box.y;
    for (const b of list) {
      const h = (free * WEIGHT[b.kind]) / total;
      if (h < MIN_SHARE[b.kind] * height - 1e-6) throw new Error(`blocks: "${b.id}" (${b.kind}) gets ${Math.round(h)} px, under its minimum of ${Math.round(MIN_SHARE[b.kind] * height)} px on this stage; use fewer blocks`);
      out.push({ id: b.id, kind: b.kind, x: box.x, y, w: box.w, h });
      y += h + gap;
    }
  };
  if (column) {
    const left = { ...area, w: area.w * 0.55 - gap / 2 }, right = { x: area.x + area.w * 0.55 + gap / 2, y: area.y, w: area.w * 0.45 - gap / 2, h: area.h };
    stack(blocks.filter((b) => b.kind !== 'image'), left);
    out.push({ id: images[0].id, kind: 'image', ...right });
  } else stack(blocks, area);
  return blocks.map((b) => out.find((r) => r.id === b.id));
}

/** Each block's reveal time: its own `at`, else `at` + its turn × `stagger`. [{ id, t }] in block order. */
export const blockCues = (blocks, { at = 0, stagger = 0.6 } = {}) => blocks.map((b, i) => ({ id: b.id, t: b.at ?? at + i * stagger }));

/**
 * Why a table or flow cannot be read in a w × h box with text of `font` px, as
 * plain strings. Widths are counted at 0.56 em a character, on the safe side.
 */
export function structureFit(b, { w, h, font = 26 } = {}) {
  const out = [], chars = (px) => Math.max(0, Math.floor(px / (font * 0.56))), line = font * 1.3;
  const need = (px, less) => { if (px > h + 0.5) out.push(`"${b.id}" (${b.kind}) needs ${Math.round(px)} px of height and has ${Math.round(h)}: ${less}, or give it its own scene`); };
  if (b.kind === 'table') {
    const max = chars(w / b.columns.length - 32);
    b.columns.forEach((c, j) => { if (c.label.length > max) out.push(`"${b.id}": column ${j + 1}'s header has ${c.label.length} characters; ${b.columns.length} columns fit ${max} each here`); });
    b.rows.forEach((row, i) => row.forEach((x, j) => { if (x.length > max) out.push(`"${b.id}": row ${i + 1}, column ${j + 1} has ${x.length} characters; ${b.columns.length} columns fit ${max} each here`); }));
    need((b.title ? font * 1.9 : 0) + (1 + b.rows.length) * line * 1.35 + (b.source ? line * 1.2 : 0), 'use fewer rows');
  } else if (b.kind === 'flow') {
    const n = b.steps.length, right = b.direction === 'right', box = right ? (w - (n - 1) * 64) / n : w * 0.48, max = chars(box - 36), noteMax = chars(right ? box : w * 0.48), lines = right ? 3 : 2;
    // A label may break between words, on to a second line.
    const breaks = (text, width) => { let l = 1, c = 0; for (const x of text.split(/\s+/)) { if (x.length > width) return Infinity; if (c && c + 1 + x.length > width) { l++; c = x.length; } else c += (c ? 1 : 0) + x.length; } return l; };
    b.steps.forEach((x, i) => {
      if (breaks(x.label, max) > 2) out.push(`"${b.id}": step ${i + 1}'s label does not fit two lines of ${max} characters${right ? '; use direction "down", shorter labels or fewer steps' : ''}`);
      if (x.note && breaks(x.note, noteMax) > lines) out.push(`"${b.id}": step ${i + 1}'s note needs more than ${lines} lines of ${noteMax} characters`);
    });
    const notes = b.steps.some((x) => x.note);
    need((b.title ? font * 1.9 : 0) + (right ? line * 2 + 36 + (notes ? line * 3 + 16 : 0) : n * (line * 1.2 + 24) + (n - 1) * 26), 'use fewer steps');
  }
  return out;
}

/** When each row of a table or step of a flow appears: [{ id: '<block>:row-2', t }]; the first comes with its block. */
export const partCues = (b, t, each = 0.45) => (b.kind === 'table' ? b.rows.map((_, i) => ({ id: `${b.id}:row-${i + 1}`, t: t + 0.25 + i * each })) : b.kind === 'flow' ? b.steps.map((_, i) => ({ id: `${b.id}:step-${i + 1}`, t: t + i * each })) : []);

/** What the blocks show once revealed, for the reading check and the captions' fallback. */
export function blockText(b) {
  switch (b.kind) {
    case 'text': case 'callout': return b.text;
    case 'stat': return `${b.prefix ?? ''}${b.value}${b.suffix ?? ''} ${b.label}`;
    case 'quote': return `${b.text}${b.attribution ? ` ${b.attribution}` : ''}`;
    case 'checklist': return b.items.join('. ');
    case 'chart': return [b.title, ...b.bars.map((x) => `${x.label} ${x.value}${b.unit ?? ''}`)].filter(Boolean).join('. ');
    case 'table': return [b.title, ...b.rows.map((row) => row.map((x, j) => `${b.columns[j].label}: ${x}`).join(', ')), b.source ? `Source: ${b.source}${b.date ? `, ${b.date}` : ''}` : null].filter(Boolean).join('. ');
    case 'flow': return [b.title, b.steps.map((x, i) => `${i + 1} ${x.label}${x.note ? ` (${x.note})` : ''}`).join(' → ')].filter(Boolean).join('. ');
    case 'image': return '';
  }
  return '';
}
