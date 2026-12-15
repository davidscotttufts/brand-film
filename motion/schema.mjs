/**
 * Parameter checks for scenes and transitions: the subset of JSON Schema the
 * motion library's schemas use (type, enum, const, pattern, minimum, maximum,
 * minLength, maxLength, minItems, maxItems, items, properties, required,
 * additionalProperties: false, oneOf), with plain-language messages that name
 * the scene and the path: "stat-counter: counter.to must be a number".
 * Colours and faces are never params (they come from the brand's tokens), so a
 * colour key is reported with that reason rather than as an unknown key.
 */
const COLOUR_KEYS = /^(ink|accent|paper|ground|background|card|color|colour|colors|palette|muted|pencil|plinth|streakColor|edgeColor|font|fonts|displayFont|monoFont|bg|fg|surface|tint)$/;

const kind = (v) => (Array.isArray(v) ? 'array' : v === null ? 'null' : Number.isInteger(v) ? 'integer' : typeof v);
const fits = (type, v) => type === kind(v) || (type === 'number' && typeof v === 'number' && Number.isFinite(v));

/** Every problem with `value` against `schema`, as strings. Empty when it passes. */
export function problems(schema, value, path = '') {
  const at = path || 'params', out = [];
  if (!schema || typeof schema !== 'object') return out;
  if (schema.oneOf) {
    const passing = schema.oneOf.filter((s) => !problems(s, value, path).length);
    if (passing.length !== 1) out.push(`${at} must match exactly one of its ${schema.oneOf.length} forms`);
    return out;
  }
  if ('const' in schema && value !== schema.const) return [`${at} must be ${JSON.stringify(schema.const)}`];
  if (schema.enum && !schema.enum.includes(value)) return [`${at} must be one of ${schema.enum.map((e) => JSON.stringify(e)).join(', ')}`];
  if (schema.type && !fits(schema.type, value)) return [`${at} must be ${schema.type === 'integer' ? 'a whole number' : `a${/^[aeiou]/.test(schema.type) ? 'n' : ''} ${schema.type}`}`];
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) out.push(`${at} must be at least ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) out.push(`${at} must be at most ${schema.maximum}`);
  }
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) out.push(`${at} must have at least ${schema.minLength} characters`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength) out.push(`${at} must have at most ${schema.maxLength} characters`);
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value)) out.push(`${at} ${schema.pattern === '\\S' ? 'must not be empty' : `does not match ${schema.pattern}`}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) out.push(`${at} needs at least ${schema.minItems} item(s)`);
    if (schema.maxItems !== undefined && value.length > schema.maxItems) out.push(`${at} takes at most ${schema.maxItems} item(s)`);
    if (schema.items) value.forEach((v, i) => out.push(...problems(schema.items, v, `${path}[${i}]`)));
  }
  if (kind(value) === 'object') {
    const props = schema.properties ?? {};
    for (const k of schema.required ?? []) if (value[k] === undefined) out.push(`${path ? `${path}.` : ''}${k} is required`);
    for (const [k, v] of Object.entries(value)) {
      const p = path ? `${path}.${k}` : k;
      if (props[k]) out.push(...problems(props[k], v, p));
      else if (schema.additionalProperties === false) out.push(COLOUR_KEYS.test(k) ? `${p}: colours and faces come from the brand's tokens, not from params (choose a ground instead)` : `${p} is not a setting of this part`);
    }
  }
  return out;
}

/** Throws one error listing every problem, prefixed with the part's name. Returns the value. */
export function checked(name, schema, value) {
  const list = problems(schema, value ?? {});
  if (list.length) throw new Error(`${name}: ${list.join('; ')}`);
  return value ?? {};
}
