/**
 * Canvas tape: a recording stand-in for OffscreenCanvasRenderingContext2D.
 *
 * Every method call and every state assignment is appended to a tape with
 * numbers rounded to 1/1000. Two draws are "the same frame" when their tapes
 * are equal, which lets Node prove seek equality, purity and isolation for the
 * canvas scenes without a browser. The render test draws them in Chrome; the
 * tape catches the more common bugs (clock reads, hidden state, accumulated
 * floating-point drift) in milliseconds.
 *
 * The tape also records READS of drawing state that the current draw did not
 * set first: a scene that relies on state left by an earlier draw on the same
 * canvas is a leak, reported as `inheritedReads`.
 */
const STATE = ['fillStyle', 'strokeStyle', 'lineWidth', 'lineCap', 'lineJoin', 'miterLimit', 'lineDashOffset', 'font', 'textAlign', 'textBaseline', 'direction', 'letterSpacing', 'globalAlpha', 'globalCompositeOperation', 'shadowBlur', 'shadowColor', 'shadowOffsetX', 'shadowOffsetY', 'imageSmoothingEnabled', 'imageSmoothingQuality', 'filter'];
const DEFAULTS = { fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', miterLimit: 10, lineDashOffset: 0, font: '10px sans-serif', textAlign: 'start', textBaseline: 'alphabetic', direction: 'inherit', letterSpacing: '0px', globalAlpha: 1, globalCompositeOperation: 'source-over', shadowBlur: 0, shadowColor: 'rgba(0, 0, 0, 0)', shadowOffsetX: 0, shadowOffsetY: 0, imageSmoothingEnabled: true, imageSmoothingQuality: 'low', filter: 'none' };
const PAINT = new Set(['fill', 'stroke', 'fillRect', 'strokeRect', 'fillText', 'strokeText', 'drawImage', 'putImageData', 'clearRect']);
// The drawing state each paint depends on. Painting without having set one of
// these in the current draw uses whatever the previous draw on the canvas left.
const COMMON = ['globalAlpha', 'globalCompositeOperation', 'filter', 'shadowBlur', 'shadowColor'];
const NEEDS = {
  fill: ['fillStyle', ...COMMON], fillRect: ['fillStyle', ...COMMON],
  stroke: ['strokeStyle', 'lineWidth', 'lineCap', 'lineJoin', ...COMMON], strokeRect: ['strokeStyle', 'lineWidth', 'lineJoin', ...COMMON],
  fillText: ['fillStyle', 'font', 'textAlign', 'textBaseline', ...COMMON], strokeText: ['strokeStyle', 'lineWidth', 'font', 'textAlign', 'textBaseline', ...COMMON],
  drawImage: ['imageSmoothingEnabled', ...COMMON],
};
const METHODS = ['beginPath', 'closePath', 'moveTo', 'lineTo', 'bezierCurveTo', 'quadraticCurveTo', 'arc', 'arcTo', 'ellipse', 'rect', 'roundRect', 'fill', 'stroke', 'clip', 'fillRect', 'strokeRect', 'clearRect', 'fillText', 'strokeText', 'save', 'restore', 'translate', 'rotate', 'scale', 'transform', 'setTransform', 'resetTransform', 'setLineDash', 'drawImage', 'putImageData', 'reset'];

const norm = v => {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 1000) / 1000 : String(v);
  if (v && typeof v === 'object') {
    if (v.__tapeId) return v.__tapeId;
    if (ArrayBuffer.isView(v)) return `${v.constructor.name}(${v.length})#${hashArray(v)}`;
    if (Array.isArray(v)) return v.map(norm);
    if ('data' in v && 'width' in v && 'height' in v) return `ImageData(${v.width}x${v.height})#${hashArray(v.data)}`;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, norm(x)]));
  }
  return v;
};
function hashArray(a) { let h = 2166136261; for (let i = 0; i < a.length; i++) { h ^= a[i] & 0xff; h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); }

/** A minimal ImageData for Node (pixelfx and similar draw into Uint8ClampedArray buffers). */
export class TapeImageData {
  constructor(a, b, c) {
    if (a instanceof Uint8ClampedArray) { this.data = a; this.width = b; this.height = c ?? a.length / 4 / b; }
    else { this.width = a; this.height = b; this.data = new Uint8ClampedArray(a * b * 4); }
  }
}

export function createTapeContext(width = 1920, height = 1080) {
  const tape = [], inheritedReads = new Set(), stack = [];
  let state = { ...DEFAULTS }, setThisDraw = new Set(), gradients = 0, depth = 0, unbalanced = 0;
  const canvas = { width, height };
  const ctx = { canvas };
  for (const name of METHODS) {
    ctx[name] = (...args) => {
      if (name === 'save') { stack.push({ state: { ...state }, set: new Set(setThisDraw) }); depth++; }
      if (name === 'restore') { const s = stack.pop(); if (s) { state = s.state; setThisDraw = s.set; depth--; } else unbalanced++; }
      if (name === 'reset') { state = { ...DEFAULTS }; stack.length = 0; depth = 0; for (const k of STATE) setThisDraw.add(k); }
      for (const key of NEEDS[name] ?? []) if (!setThisDraw.has(key)) inheritedReads.add(key);
      tape.push([name, ...args.map(norm)]);
    };
  }
  ctx.measureText = text => {
    // Deterministic metrics: 0.55 em per character at the current font size.
    // Renderers must not branch on exact glyph widths; layout uses these
    // approximations here and real metrics in the browser, so a renderer that
    // depends on them must keep its layout tolerant (wrap by budget, not pixels).
    const px = Number(/(\d+(?:\.\d+)?)px/.exec(state.font)?.[1] ?? 10);
    const w = String(text).length * px * 0.55;
    tape.push(['measureText', String(text)]);
    return { width: w, actualBoundingBoxAscent: px * 0.8, actualBoundingBoxDescent: px * 0.2, fontBoundingBoxAscent: px * 0.8, fontBoundingBoxDescent: px * 0.2 };
  };
  const gradient = kind => (...args) => { const id = `${kind}#${++gradients}`; tape.push([kind, id, ...args.map(norm)]); return { __tapeId: id, addColorStop: (o, c) => tape.push(['addColorStop', id, norm(o), c]) }; };
  ctx.createLinearGradient = gradient('createLinearGradient');
  ctx.createRadialGradient = gradient('createRadialGradient');
  ctx.createConicGradient = gradient('createConicGradient');
  ctx.createImageData = (w, h) => new TapeImageData(typeof w === 'object' ? w.width : w, typeof w === 'object' ? w.height : h);
  ctx.getImageData = () => { throw Error('getImageData is not allowed in a scene: reading pixels back makes a draw depend on what an earlier draw left on the canvas.'); };
  ctx.getLineDash = () => [];
  ctx.isPointInPath = () => { throw Error('isPointInPath is interactive behaviour; a scene is a pure function of time.'); };
  for (const key of STATE) {
    Object.defineProperty(ctx, key, {
      enumerable: true,
      get() { if (!setThisDraw.has(key)) inheritedReads.add(key); return state[key]; },  // reading state you did not set is a leak too
      set(v) { state[key] = v; setThisDraw.add(key); tape.push(['=', key, norm(v)]); },
    });
  }
  return {
    ctx,
    /** Starts a new draw: the tape and the per-draw bookkeeping restart. The drawing state does NOT reset, as on a real canvas. */
    begin() { tape.length = 0; inheritedReads.clear(); setThisDraw = new Set(); unbalanced = 0; gradients = 0; },
    tape: () => tape.slice(),
    paints: () => tape.filter(op => PAINT.has(op[0])).length,
    inheritedReads: () => [...inheritedReads].sort(),
    balanced: () => depth === 0 && unbalanced === 0,
  };
}
