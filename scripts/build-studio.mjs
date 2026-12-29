#!/usr/bin/env node
// Builds the self-contained reel-studio.html for v1 decks (inlining src/stage.css, timing.mjs, engine.mjs, audio.mjs).
// Gracefully handles repositories with only v2 StoryDecks or empty decks/ by falling back to src/sample-deck.json.
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { validateDeck } from './validate-deck.mjs';
import { isEditorialDocDeck, isLongFormDeck, isPodcastClipDeck, isStoryDeck } from '../src/timing.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const r = (p) => readFile(path.join(root, p), 'utf8');
const strip = (s) => s.replace(/^import\s.*$/gm, '').replace(/^export\s+/gm, '');
const safe = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c');

export async function loadDecks(dir = path.join(root, 'decks')) {
  const files = existsSync(dir) ? (await readdir(dir)).filter((f) => f.endsWith('.json')).sort() : [];
  if (!files.length) {
    const sample = path.join(root, 'src/sample-deck.json');
    if (existsSync(sample)) return [{ file: sample, deck: JSON.parse(await readFile(sample, 'utf8')) }];
    return [];
  }
  return Promise.all(files.map(async (f) => ({ file: path.join(dir, f), deck: JSON.parse(await readFile(path.join(dir, f), 'utf8')) })));
}

export async function buildStudio({ decks, out = path.join(root, 'reel-studio.html') }) {
  const v1Decks = decks.filter((d) => !isStoryDeck(d) && !isLongFormDeck(d) && !isEditorialDocDeck(d) && !isPodcastClipDeck(d));
  const studioDecks = v1Decks.length ? v1Decks : [JSON.parse(await r('src/sample-deck.json'))];
  const libFiles = ['src/timing.mjs', 'src/engine.mjs', 'src/audio.mjs', 'src/schema-lite.mjs'];
  const lib = (await Promise.all(libFiles.map(r))).map(strip).join('\n');
  const schema = JSON.parse(await r('schema/reel-deck.schema.json'));
  const css = await r('src/stage.css');
  const html = (await r('studio/template.html'))
    .replace('/*__STAGE_CSS__*/', () => css)
    .replace('/*__LIB__*/', () => lib)
    .replace('/*__LIB_SRC__*/""', () => safe(lib))
    .replace('/*__SCHEMA__*/null', () => safe(schema))
    .replace('/*__DECKS__*/[]', () => safe(studioDecks));
  await writeFile(out, html);
  return { out, bytes: html.length };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const first = process.env.DEFAULT_DECK || 'tls-cert-expiry';
  let bad = 0;
  const decks = [];
  for (const { file, deck } of await loadDecks()) {
    const errors = await validateDeck(deck);
    if (errors.length) { bad++; console.error(`✗ ${path.relative(root, file)}\n  ${errors.join('\n  ')}`); }
    decks.push(deck);
  }
  if (bad) process.exit(1);
  decks.sort((a, b) => (a.id === first ? -1 : b.id === first ? 1 : 0));
  const { bytes } = await buildStudio({ decks });
  console.log(`✓ reel-studio.html  (${decks.length} deck(s), ${(bytes / 1024).toFixed(0)} KB)`);
}
