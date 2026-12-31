#!/usr/bin/env node
// Shared-bundle batch renderer for PodcastClipDeck (v5) and other decks.
// Bundles Remotion once and renders all target decks cleanly with thumbnails, .meta.json, and video QA verification.
//   node scripts/render-batch.mjs --decks decks/a.json decks/b.json [--skip-existing] [--concurrency 4]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundle } from '@remotion/bundler';
import { renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import { validateDeck } from './validate-deck.mjs';
import { isBreakoutShortDeck, isEditorialDocDeck, isPodcastClipDeck, isStoryDeck } from '../src/timing.mjs';
import { writeSoundtrack, describe } from './make-audio.mjs';
import { loadMeta } from './publish-state.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const argv = process.argv.slice(2);
const skipExisting = argv.includes('--skip-existing');
const concIdx = argv.indexOf('--concurrency');
const concurrency = concIdx >= 0 ? Math.max(1, Number(argv[concIdx + 1]) || 4) : 4;

const decksIdx = argv.indexOf('--decks');
if (decksIdx < 0) {
  console.error('usage: render-batch.mjs --decks <deck1.json> [deck2.json ...] [--skip-existing] [--concurrency 4]');
  process.exit(2);
}
const deckFiles = [];
for (let i = decksIdx + 1; i < argv.length; i++) {
  if (argv[i].startsWith('--')) break;
  deckFiles.push(argv[i]);
}
if (!deckFiles.length) {
  console.error('no deck files specified');
  process.exit(2);
}

mkdirSync(path.join(ROOT, 'out'), { recursive: true });
console.log(`• bundling Remotion project once for ${deckFiles.length} deck(s)…`);
const tBundle = Date.now();
const serveUrl = await bundle({ entryPoint: path.join(ROOT, 'src/index.ts'), publicDir: path.join(ROOT, 'public') });
console.log(`✓ bundle ready in ${((Date.now() - tBundle) / 1000).toFixed(1)}s`);

const results = [];
for (let idx = 0; idx < deckFiles.length; idx++) {
  const deckPath = path.resolve(deckFiles[idx]);
  const deck = JSON.parse(readFileSync(deckPath, 'utf8'));
  const errs = await validateDeck(deck);
  if (errs.length) {
    throw new Error(`Deck validation failed for ${deckPath}:\n  ${errs.join('\n  ')}`);
  }

  const outMp4 = path.join(ROOT, 'out', `${deck.id}.mp4`);
  const outThumb = path.join(ROOT, 'out', `${deck.id}-thumb.jpg`);
  const outMeta = path.join(ROOT, 'out', `${deck.id}.meta.json`);

  // Ensure upload metadata JSON is always freshly written
  const meta = loadMeta(deck);
  writeFileSync(outMeta, JSON.stringify(meta, null, 2));

  if (skipExisting && existsSync(outMp4) && existsSync(outThumb)) {
    console.log(`[${idx + 1}/${deckFiles.length}] ⏭ skipping existing ${deck.id}`);
    execFileSync('node', [path.join(ROOT, 'scripts', 'verify-video.mjs'), '--video', outMp4, '--require-audio', '--min-dur', '16', '--max-dur', '48'], { stdio: 'inherit' });
    results.push({ id: deck.id, mp4: outMp4, thumb: outThumb, skipped: true });
    continue;
  }

  const isBreakout = isBreakoutShortDeck(deck);
  const audioWav = path.join(ROOT, 'public', 'audio', `${deck.id}.wav`);
  if (!isBreakout && !existsSync(audioWav)) {
    const snd = writeSoundtrack(deck, null);
    console.log(`• [${idx + 1}/${deckFiles.length}] soundtrack ${deck.id}: ${describe(snd)}`);
  }

  const compId = isBreakout ? 'BreakoutShort' : isPodcastClipDeck(deck) ? 'PodcastClipReel' : isEditorialDocDeck(deck) ? 'EditorialDocReel' : isStoryDeck(deck) ? 'ViralShort' : 'Reel';
  const glOpts = compId === 'EditorialDocReel' || compId === 'BreakoutShort' ? { chromiumOptions: { gl: 'swangle' } } : {};
  const inputProps = { deck };
  const composition = await selectComposition({ serveUrl, id: compId, inputProps, ...glOpts });

  const t0 = Date.now();
  console.log(`• [${idx + 1}/${deckFiles.length}] rendering ${deck.id} (${composition.durationInFrames} frames, ${(composition.durationInFrames / composition.fps).toFixed(1)}s, conc=${concurrency})…`);
  let lastPct = -25;
  await renderMedia({
    composition,
    serveUrl,
    inputProps,
    outputLocation: outMp4,
    ...glOpts,
    codec: 'h264',
    audioCodec: 'aac',
    audioBitrate: '192k',
    pixelFormat: 'yuv420p',
    crf: 18,
    x264Preset: 'veryfast',
    colorSpace: 'bt709',
    imageFormat: 'jpeg',
    jpegQuality: 88,
    offthreadVideoCacheSizeInBytes: 512 * 1024 * 1024,
    concurrency,
    onProgress: ({ progress }) => {
      const p = Math.floor(progress * 100);
      if (p >= lastPct + 25) {
        lastPct = p;
        console.log(`  [${deck.id}] ${p}%`);
      }
    },
  });

  if (deck.thumbnail) {
    const firstScene = deck.thumbnail.sceneImage || '';
    const thumbProps = {
      kicker: deck.thumbnail.kicker,
      headline: deck.thumbnail.headline,
      highlight: deck.thumbnail.highlight || '',
      stat: deck.thumbnail.stat,
      emoji: deck.thumbnail.emoji,
      accent: deck.thumbnail.accent || 'amber',
      handle: deck.channelHandle || '@TechDecoded30s',
      ...(firstScene && !firstScene.endsWith('.mp4') ? { sceneImage: firstScene } : {}),
    };
    const thumbComp = await selectComposition({ serveUrl, id: 'StoryThumbnail', inputProps: thumbProps });
    await renderStill({
      composition: thumbComp,
      serveUrl,
      inputProps: thumbProps,
      output: outThumb,
      imageFormat: 'jpeg',
      jpegQuality: 92,
    });
  }

  const minDur = isBreakout ? '12' : '16';
  execFileSync('node', [path.join(ROOT, 'scripts', 'verify-video.mjs'), '--video', outMp4, '--require-audio', '--min-dur', minDur, '--max-dur', '48'], { stdio: 'inherit' });
  console.log(`✓ [${idx + 1}/${deckFiles.length}] ${deck.id} done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  results.push({ id: deck.id, mp4: outMp4, thumb: outThumb, skipped: false });
}

console.log(`✓ batch complete: ${results.length}/${deckFiles.length} verified`);
process.exit(0);
