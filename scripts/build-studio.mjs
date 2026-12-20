#!/usr/bin/env node
// Builds the self-contained reel-studio.html: inlines src/stage.css, src/timing.mjs, src/schema-lite.mjs,
// the schema and every deck in decks/ into studio/template.html. Fails if any deck is invalid.
//   node scripts/build-studio.mjs                 (DEFAULT_DECK=<id> picks the first deck shown)
// Also exported: buildStudio({ decks, out }) so other scripts can build a one-deck studio for auditing.
import { readFile, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { validateDeck } from './validate-deck.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const r = (p) => readFile(path.join(root, p), 'utf8');
// Inline ES modules as one classic script: drop their import lines (all lib files share one scope) and `export`.
const strip = (s) => s.replace(/^import\s.*$/gm, '').replace(/^export\s+/gm, '');
const safe = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c'); // never close the <script> early

export async function loadDecks(dir = path.join(root, 'decks')) {
  const files = (await readdir(dir)).filter((f) => f.endsWith('.json')).sort();
  return Promise.all(files.map(async (f) => ({ file: path.join(dir, f), deck: JSON.parse(await readFile(path.join(dir, f), 'utf8')) })));
}

export async function buildStudio({ decks, out = path.join(root, 'reel-studio.html') }) {
  const libFiles = ['src/timing.mjs', 'src/engine.mjs', 'src/audio.mjs', 'src/schema-lite.mjs'];
  const lib = (await Promise.all(libFiles.map(r))).map(strip).join('\n');
  const schema = JSON.parse(await r('schema/reel-deck.schema.json'));
  const css = await r('src/stage.css');
  const html = (await r('studio/template.html'))
    .replace('/*__STAGE_CSS__*/', () => css)
    .replace('/*__LIB__*/', () => lib)
    .replace('/*__LIB_SRC__*/""', () => safe(lib)) // same code again as a string: the soundtrack worker's source
    .replace('/*__SCHEMA__*/null', () => safe(schema))
    .replace('/*__DECKS__*/[]', () => safe(decks));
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
  console.log(`✓ reel-studio.html  (${decks.length} decks, ${(bytes / 1024).toFixed(0)} KB)`);
}
