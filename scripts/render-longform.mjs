#!/usr/bin/env node
// Render a 1920x1080 (16:9) Long-Form Visual Documentary MP4 + 1280x720 thumbnail + optional chapter stills.
//   node scripts/render-longform.mjs --deck src/sample-longform-deck.json --out out/longform.mp4 --thumb out/longform-thumb.jpg [--stills out/lf-stills] [--concurrency 2]
import { bundle } from '@remotion/bundler';
import { renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeSoundtrack, describe } from './make-audio.mjs';
import { makeVoice } from './make-voice.mjs';
import { beatEntries, totalDuration } from '../src/timing.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const argv = process.argv.slice(2);
const arg = (k, d = null) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const flag = (k) => argv.includes(k);

const deckPath = arg('--deck');
if (!deckPath) {
  console.error('usage: render-longform.mjs --deck <path.json> [--out out/longform.mp4] [--thumb out/longform-thumb.jpg] [--stills out/lf-stills] [--concurrency 2]');
  process.exit(2);
}

const deck = JSON.parse(readFileSync(path.resolve(root, deckPath), 'utf8'));
const outFile = path.resolve(root, arg('--out', `out/${deck.id}.mp4`));
const thumbFile = arg('--thumb') ? path.resolve(root, arg('--thumb')) : null;
const stillsDir = arg('--stills') ? path.resolve(root, arg('--stills')) : null;
const concurrency = Math.max(1, Number(arg('--concurrency', '2')) || 2);

const voice = await makeVoice(deck, { allowFallback: true });
const audioRes = writeSoundtrack(deck, voice);
console.log(`• soundtrack ${path.relative(root, audioRes.file)}  ${describe(audioRes)}`);

const fitted = audioRes.deck;
const inputProps = { deck: fitted, voice: null };
console.log('• bundling 16:9 LongFormReel…');
const serveUrl = await bundle({ entryPoint: path.join(root, 'src', 'index.ts') });

const comp = await selectComposition({ serveUrl, id: 'LongFormReel', inputProps });
mkdirSync(path.dirname(outFile), { recursive: true });

console.log(`• 1920x1080 @ ${comp.fps} fps, ${comp.durationInFrames} frames (${totalDuration(fitted).toFixed(1)} s)`);
await renderMedia({
  composition: comp,
  serveUrl,
  codec: 'h264',
  crf: 18,
  outputLocation: outFile,
  inputProps,
  concurrency,
  onProgress: ({ progress }) => {
    const pct = Math.round(progress * 100);
    if (pct % 20 === 0) process.stdout.write(`  ${pct}%\n`);
  },
});
console.log(`✓ ${path.relative(root, outFile)}`);

if (thumbFile && fitted.thumbnail) {
  mkdirSync(path.dirname(thumbFile), { recursive: true });
  const thumbProps = {
    ...fitted.thumbnail,
    handle: fitted.channelHandle || '@TechDecoded30s',
  };
  const tComp = await selectComposition({ serveUrl, id: 'LongFormThumbnail', inputProps: thumbProps });
  await renderStill({ composition: tComp, serveUrl, output: thumbFile, imageFormat: 'jpeg', jpegQuality: 92, inputProps: thumbProps });
  console.log(`✓ 16:9 thumbnail → ${path.relative(root, thumbFile)}`);
}

if (stillsDir && !flag('--no-stills')) {
  mkdirSync(stillsDir, { recursive: true });
  let acc = 0;
  let idx = 0;
  for (const [, b] of beatEntries(fitted)) {
    idx++;
    const frame = Math.min(comp.durationInFrames - 1, Math.round((acc + b.duration * 0.55) * comp.fps));
    const stillOut = path.join(stillsDir, `${fitted.id}-${idx}-ch${b.chapterNo}.png`);
    await renderStill({ composition: comp, serveUrl, frame, output: stillOut, inputProps });
    console.log(`  still → ${path.relative(root, stillOut)}`);
    acc += b.duration;
  }
}
