// Minimal JSON Schema (2020-12 subset) validator for the browser studio, so the studio validates
// against the exact same schema/reel-deck.schema.json that CI checks with Ajv.
// Supports: $ref (#/$defs/..), type, const, enum, pattern, min/maxLength (code points),
// minimum/maximum, min/maxItems, items, required, properties, additionalProperties:false.

export function validateSchema(schema, data) {
  const errors = [];
  const resolve = (s) => (s && s.$ref ? resolve(s.$ref.replace(/^#\//, '').split('/').reduce((o, k) => o[k], schema)) : s);
  const typeOk = (t, v) =>
    t === 'object' ? v !== null && typeof v === 'object' && !Array.isArray(v)
    : t === 'array' ? Array.isArray(v)
    : t === 'integer' ? Number.isInteger(v)
    : t === 'number' ? typeof v === 'number' && Number.isFinite(v)
    : typeof v === t;

  (function walk(s, v, path) {
    s = resolve(s);
    if (!s) return;
    const err = (m) => errors.push(`${path || 'deck'}: ${m}`);
    if ('const' in s && v !== s.const) return err(`must be ${JSON.stringify(s.const)}`);
    if (s.enum && !s.enum.includes(v)) return err(`must be one of ${s.enum.join(', ')}`);
    if (s.type && !typeOk(s.type, v)) return err(`must be ${s.type === 'integer' ? 'an integer' : 'a ' + s.type}`);
    if (typeof v === 'string') {
      const n = [...v].length;
      if (s.minLength != null && n < s.minLength) err(s.minLength === 1 ? 'must not be empty' : `min ${s.minLength} chars`);
      if (s.maxLength != null && n > s.maxLength) err(`${n}/${s.maxLength} chars — too long`);
      if (s.pattern && !new RegExp(s.pattern, 'u').test(v)) err(`must match ${s.pattern}`);
    }
    if (typeof v === 'number') {
      if (s.minimum != null && v < s.minimum) err(`must be ≥ ${s.minimum}`);
      if (s.maximum != null && v > s.maximum) err(`must be ≤ ${s.maximum}`);
    }
    if (Array.isArray(v)) {
      if (s.minItems != null && v.length < s.minItems) err(`needs at least ${s.minItems} items (has ${v.length})`);
      if (s.maxItems != null && v.length > s.maxItems) err(`allows at most ${s.maxItems} items (has ${v.length})`);
      if (s.items) v.forEach((x, i) => walk(s.items, x, `${path}[${i}]`));
    }
    if (typeOk('object', v)) {
      for (const k of s.required || []) if (!(k in v)) err(`missing "${k}"`);
      for (const [k, x] of Object.entries(v)) {
        const sub = s.properties && s.properties[k];
        if (sub) walk(sub, x, path ? `${path}.${k}` : k);
        else if (s.additionalProperties === false) err(`unknown key "${k}"`);
      }
    }
  })(schema, data, '');
  return errors;
}
