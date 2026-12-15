/**
 * Typed scene blocks: a scene made from data instead of drawn by hand. An
 * ordered list of up to six blocks (text, callout, stat, quote, checklist,
 * chart, image) is checked, laid out for the stage's shape, and revealed one
 * block at a time. GFX.blocks (dom/blocks.mjs) builds the DOM in the brand's
 * tokens; this module is the pure part: the limits, the layout and the cues.
 *
 *   { id: 'b1', kind: 'text', text, size: 'title' | 'body' | 'caption', accent? }
 *   { id, kind: 'callout', text }
 *   { id, kind: 'stat', value, decimals?, prefix?, suffix?, label }
 *   { id, kind: 'quote', text, attribution? }
 *   { id, kind: 'checklist', items: [2–6 short lines] }
 *   { id, kind: 'chart', title?, bars: [{ label, value ≥ 0 }], unit? }
 *   { id, kind: 'image', src (a file in the film folder), alt }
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
export const LIMITS = Object.freeze({ blocks: 6, text: 600, callout: 240, alt: 300, bars: 8, label: 40, title: 120, statLabel: 80, quote: 240, attribution: 80, items: 6, minItems: 2, item: 60, unit: 12 });
export const KINDS = Object.freeze(['text', 'callout', 'stat', 'quote', 'checklist', 'chart', 'image']);
const WEIGHT = { text: 1, callout: 1.1, stat: 1.6, quote: 1.6, checklist: 2, chart: 2.6, image: 3 };
const MIN_SHARE = { text: 0.05, callout: 0.08, stat: 0.12, quote: 0.1, checklist: 0.14, chart: 0.15, image: 0.15 };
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

/** What the blocks show once revealed, for the reading check and the captions' fallback. */
export function blockText(b) {
  switch (b.kind) {
    case 'text': case 'callout': return b.text;
    case 'stat': return `${b.prefix ?? ''}${b.value}${b.suffix ?? ''} ${b.label}`;
    case 'quote': return `${b.text}${b.attribution ? ` ${b.attribution}` : ''}`;
    case 'checklist': return b.items.join('. ');
    case 'chart': return [b.title, ...b.bars.map((x) => `${x.label} ${x.value}${b.unit ?? ''}`)].filter(Boolean).join('. ');
    case 'image': return '';
  }
  return '';
}
