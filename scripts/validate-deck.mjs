#!/usr/bin/env node
// Usage: node scripts/validate-deck.mjs decks/foo.json [more.json ...]
// Exit 0 = all valid. Exit 1 = errors printed (one per line, LLM-feedback friendly).
// Supports both v1 (7-beat outage deck) and v2 (dynamic visual StoryDeck).
import { readFile } from 'node:fs/promises';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { isBreakoutShortDeck, isEditorialDocDeck, isLongFormDeck, isPodcastClipDeck, isStoryDeck, semanticErrors, totalDuration } from '../src/timing.mjs';
import { validateSchema } from '../src/schema-lite.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const schemaV1 = JSON.parse(await readFile(path.join(root, 'schema/reel-deck.schema.json'), 'utf8'));
const schemaV2 = JSON.parse(await readFile(path.join(root, 'schema/story-deck.schema.json'), 'utf8'));
const schemaV3 = JSON.parse(await readFile(path.join(root, 'schema/longform-deck.schema.json'), 'utf8'));
const schemaV4 = JSON.parse(await readFile(path.join(root, 'schema/editorial-doc-deck.schema.json'), 'utf8'));
const schemaV5 = JSON.parse(await readFile(path.join(root, 'schema/podcast-clip-deck.schema.json'), 'utf8'));
const schemaV6 = JSON.parse(await readFile(path.join(root, 'schema/breakout-short-deck.schema.json'), 'utf8'));

let ajvV1 = null;
let ajvV2 = null;
let ajvV3 = null;
let ajvV4 = null;
let ajvV5 = null;
let ajvV6 = null;
try {
  const { default: Ajv2020 } = await import('ajv/dist/2020.js');
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  ajvV1 = ajv.compile(schemaV1);
  ajvV2 = ajv.compile(schemaV2);
  ajvV3 = ajv.compile(schemaV3);
  ajvV4 = ajv.compile(schemaV4);
  ajvV5 = ajv.compile(schemaV5);
  ajvV6 = ajv.compile(schemaV6);
} catch { /* Ajv not installed: fall back to schema-lite */ }

export async function validateDeck(deck) {
  const isV6 = isBreakoutShortDeck(deck) || deck?.schemaVersion === 6;
  const isV5 = !isV6 && (isPodcastClipDeck(deck) || deck?.schemaVersion === 5);
  const isV4 = !isV6 && !isV5 && (isEditorialDocDeck(deck) || deck?.schemaVersion === 4);
  const isV3 = !isV6 && !isV5 && !isV4 && (isLongFormDeck(deck) || deck?.schemaVersion === 3);
  const isV2 = !isV6 && !isV5 && !isV4 && !isV3 && (isStoryDeck(deck) || deck?.schemaVersion === 2);
  const schema = isV6 ? schemaV6 : isV5 ? schemaV5 : isV4 ? schemaV4 : isV3 ? schemaV3 : isV2 ? schemaV2 : schemaV1;
  const ajvValidate = isV6 ? ajvV6 : isV5 ? ajvV5 : isV4 ? ajvV4 : isV3 ? ajvV3 : isV2 ? ajvV2 : ajvV1;
  let errors;
  if (ajvValidate) {
    errors = ajvValidate(deck) ? [] : ajvValidate.errors.map((e) => `${e.instancePath.slice(1).replaceAll('/', '.') || 'deck'}: ${e.message}${e.params?.additionalProperty ? ` "${e.params.additionalProperty}"` : ''}`);
  } else {
    errors = validateSchema(schema, deck);
  }
  if (errors.length === 0) errors = semanticErrors(deck);
  return errors;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const { existsSync } = await import('node:fs');
  let files = process.argv.slice(2).flatMap((f) => {
    if (!/\*\.json$/.test(f)) return [f];
    const dir = path.dirname(f);
    return existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith('.json')).map((n) => path.join(dir, n)) : [];
  });
  if (!files.length && process.argv.slice(2).some((f) => /\*\.json$/.test(f))) {
    files = ['src/sample-deck.json', 'src/sample-story-deck.json', 'src/sample-longform-deck.json'].map((p) => path.join(root, p));
  }
  if (!files.length) { console.error('usage: validate-deck.mjs <deck.json> ...'); process.exit(2); }
  let failed = 0;
  for (const f of files) {
    let deck;
    try { deck = JSON.parse(await readFile(f, 'utf8')); }
    catch (e) { console.error(`✗ ${f}\n  not valid JSON: ${e.message}`); failed++; continue; }
    const errors = await validateDeck(deck);
    if (errors.length) { failed++; console.error(`✗ ${f}\n  ${errors.join('\n  ')}`); }
    else console.log(`✓ ${f}  (${totalDuration(deck).toFixed(1)}s, v${deck.schemaVersion || 1}, validator: ${ajvV1 ? 'ajv' : 'schema-lite'})`);
  }
  process.exit(failed ? 1 : 0);
}
