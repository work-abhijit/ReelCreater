#!/usr/bin/env node
// Standalone 1080x1920 custom YouTube Shorts thumbnail renderer using Remotion StoryThumbnail.
//   node scripts/render-thumbnail.mjs --deck decks/x.json --out out/x-thumb.jpg
//   node scripts/render-thumbnail.mjs --kicker "BANK OUTAGE" --headline "Indian Bank Down 24 Hours?" --highlight "Down" --stat "1.2 Cr Hit" --emoji "🏦" --accent coral --out out/thumb.jpg
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';
import { isStoryDeck } from '../src/timing.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };

export async function renderThumbnailBundle(serveUrl = null) {
  return serveUrl || bundle({ entryPoint: path.join(root, 'src/index.ts'), publicDir: path.join(root, 'public') });
}

export async function renderThumbnail(props, outPath, serveUrl = null) {
  const url = await renderThumbnailBundle(serveUrl);
  const comp = await selectComposition({ serveUrl: url, id: 'StoryThumbnail', inputProps: props });
  const abs = path.resolve(outPath);
  mkdirSync(path.dirname(abs), { recursive: true });
  await renderStill({
    composition: comp,
    serveUrl: url,
    inputProps: props,
    output: abs,
    imageFormat: abs.toLowerCase().endsWith('.png') ? 'png' : 'jpeg',
    jpegQuality: 92,
  });
  return abs;
}

if (import.meta.url === `file://${path.resolve(process.argv[1])}` || import.meta.url === new URL(process.argv[1], 'file://').href) {
  const deckFile = arg('--deck');
  const out = arg('--out', 'out/thumb.jpg');
  let props;
  if (deckFile) {
    const deck = JSON.parse(readFileSync(deckFile, 'utf8'));
    if (isStoryDeck(deck) && deck.thumbnail) {
      props = {
        kicker: deck.thumbnail.kicker,
        headline: deck.thumbnail.headline,
        highlight: deck.thumbnail.highlight || '',
        stat: deck.thumbnail.stat,
        emoji: deck.thumbnail.emoji,
        accent: deck.thumbnail.accent || 'blue',
        handle: deck.channelHandle || '@TechDecoded30s',
      };
    } else {
      props = {
        kicker: deck.beats?.hook?.badge?.label || 'SYSTEM SECRET',
        headline: deck.beats?.hook?.title || deck.id,
        highlight: '',
        stat: deck.beats?.hook?.counter ? `${deck.beats.hook.counter.to}` : 'EXPLAINED',
        emoji: '⚡',
        accent: 'coral',
        handle: '@TechDecoded30s',
      };
    }
  } else {
    props = {
      kicker: arg('--kicker', 'TECH SECRET'),
      headline: arg('--headline', 'Why Systems Crash?'),
      highlight: arg('--highlight', ''),
      stat: arg('--stat', 'EXPLAINED'),
      emoji: arg('--emoji', '⚡'),
      accent: arg('--accent', 'blue'),
      handle: arg('--handle', '@TechDecoded30s'),
    };
  }
  const abs = await renderThumbnail(props, out);
  console.log(`✓ rendered thumbnail → ${path.relative(process.cwd(), abs)}`);
}
