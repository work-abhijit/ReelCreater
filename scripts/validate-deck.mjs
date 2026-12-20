#!/usr/bin/env node
// Usage: node scripts/validate-deck.mjs decks/foo.json [more.json ...]
// Exit 0 = all valid. Exit 1 = errors printed (one per line, LLM-feedback friendly).
// Uses Ajv (2020-12) when installed, otherwise the bundled schema-lite validator.
import { readFile } from 'node:fs/promises';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { semanticErrors, totalDuration } from '../src/timing.mjs';
import { validateSchema } from '../src/schema-lite.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const schema = JSON.parse(await readFile(path.join(root, 'schema/reel-deck.schema.json'), 'utf8'));

let ajvValidate = null;
try {
  const { default: Ajv2020 } = await import('ajv/dist/2020.js');
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  ajvValidate = ajv.compile(schema);
} catch { /* Ajv not installed: fall back to schema-lite */ }

export async function validateDeck(deck) {
  let errors;
  if (ajvValidate) {
    errors = ajvValidate(deck) ? [] : ajvValidate.errors.map((e) => `${e.instancePath.slice(1).replaceAll('/', '.') || 'deck'}: ${e.message}${e.params?.additionalProperty ? ` "${e.params.additionalProperty}"` : ''}`);
  } else {
    errors = validateSchema(schema, deck);
  }
  if (errors.length === 0) errors = semanticErrors(deck); // semantics assume a structurally valid deck
  return errors;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  // Windows shells pass "decks/*.json" through unexpanded: expand a trailing *.json ourselves.
  const files = process.argv.slice(2).flatMap((f) => (/\*\.json$/.test(f) ? readdirSync(path.dirname(f)).filter((n) => n.endsWith('.json')).map((n) => path.join(path.dirname(f), n)) : [f]));
  if (!files.length) { console.error('usage: validate-deck.mjs <deck.json> ...'); process.exit(2); }
  let failed = 0;
  for (const f of files) {
    let deck;
    try { deck = JSON.parse(await readFile(f, 'utf8')); }
    catch (e) { console.error(`✗ ${f}\n  not valid JSON: ${e.message}`); failed++; continue; }
    const errors = await validateDeck(deck);
    if (errors.length) { failed++; console.error(`✗ ${f}\n  ${errors.join('\n  ')}`); }
    else console.log(`✓ ${f}  (${totalDuration(deck)}s, validator: ${ajvValidate ? 'ajv' : 'schema-lite'})`);
  }
  process.exit(failed ? 1 : 0);
}
