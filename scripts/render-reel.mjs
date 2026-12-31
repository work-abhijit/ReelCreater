#!/usr/bin/env node
// Deck JSON -> 1080x1920 30 fps H.264/AAC MP4 (+ optional stills and custom 9:16 thumbnail).
//   node scripts/render-reel.mjs --deck decks/x.json [--out out/x.mp4] [--stills out/stills] [--thumb out/x-thumb.jpg] [--concurrency 4]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundle } from '@remotion/bundler';
import { renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import { validateDeck } from './validate-deck.mjs';
import { buildBreakout } from './build-breakout.mjs';
import { beatEntries, isBreakoutShortDeck, isEditorialDocDeck, isPodcastClipDeck, isStoryDeck, totalDuration } from '../src/timing.mjs';
import { writeSoundtrack, describe } from './make-audio.mjs';
import { makeVoice, loadVoice, defaultEngine } from './make-voice.mjs';
import { fetchBroll } from './fetch-broll.mjs';
import { loadMeta } from './publish-state.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const deckFile = arg('--deck');
if (!deckFile) { console.error('usage: render-reel.mjs --deck decks/x.json [--out out/x.mp4] [--stills dir] [--thumb out/x-thumb.jpg]'); process.exit(2); }

const deck = JSON.parse(readFileSync(deckFile, 'utf8'));
const errors = await validateDeck(deck);
if (errors.length) { console.error(`✗ ${deckFile}\n  ${errors.join('\n  ')}`); process.exit(1); }

const isBreakout = isBreakoutShortDeck(deck);
const isPrebuiltAudio = isPodcastClipDeck(deck) || isBreakout;

let voice = null;
if (!process.argv.includes('--no-voice') && !isPrebuiltAudio) {
  const engine = process.argv.includes('--fake-voice') ? 'fake' : arg('--voice-engine', defaultEngine());
  console.log(`• voiceover via ${engine === 'fake' ? 'FAKE placeholder' : engine}`);
  try { voice = await makeVoice(deck, { engine }); }
  catch (e) {
    voice = loadVoice(deck.id);
    console.log(`⚠ voiceover failed: ${e.message}${voice ? '; using the last voice made for this deck' : ''}`);
    if (process.argv.includes('--require-voice')) process.exit(1);
  }
}
if (!voice && !isPrebuiltAudio) console.log('• no voiceover: music + cues only');
if (voice?.fake) console.log('⚠ FAKE placeholder voice: do not publish this render');

let fitted = deck;
if (!isBreakout) {
  const snd = writeSoundtrack(deck, voice);
  console.log(`• soundtrack ${path.relative(root, snd.file)}  ${describe(snd)}`);
  fitted = snd.deck;
} else {
  const audioAbs = path.join(root, 'public', fitted.audioFile || '');
  if (!fitted.audioFile || !existsSync(audioAbs)) {
    console.log(`• regenerating missing BreakoutShort v6 audio: public/${fitted.audioFile || `audio/${fitted.id}-breakout.wav`}`);
    const built = await buildBreakout(fitted, path.resolve(deckFile));
    fitted = built.deck;
  }
  console.log(`• BreakoutShort v6 pre-mixed audio: public/${fitted.audioFile} (${totalDuration(fitted).toFixed(1)}s)`);
}
const total = totalDuration(fitted);
if (voice && !isStoryDeck(fitted) && !isEditorialDocDeck(fitted) && !isPodcastClipDeck(fitted) && !isBreakout && total > 58) console.log(`⚠ narration makes the reel ${total.toFixed(1)} s (target ≤ 58): shorten the subs`);
if (voice && isStoryDeck(fitted) && total > 52) console.log(`⚠ narration makes the StoryReel ${total.toFixed(1)} s (target ≤ 52): shorten subs`);

const out = path.resolve(arg('--out', `out/${deck.id}.mp4`));
mkdirSync(path.dirname(out), { recursive: true });
const outMeta = path.join(path.dirname(out), `${deck.id}.meta.json`);
writeFileSync(outMeta, JSON.stringify(loadMeta(fitted), null, 2));
const broll = isStoryDeck(fitted) ? await fetchBroll(fitted) : null;
const inputProps = {
  deck: fitted,
  ...(!isPrebuiltAudio ? { voice: voice ? Object.fromEntries(Object.entries(voice.beats).map(([k, v]) => [k, { lines: v.lines }])) : null } : {}),
  ...(broll ? { broll } : {}),
};

const compId = arg('--composition', isBreakout ? 'BreakoutShort' : isPodcastClipDeck(fitted) ? 'PodcastClipReel' : isEditorialDocDeck(fitted) ? 'EditorialDocReel' : isStoryDeck(fitted) ? 'ViralShort' : 'Reel');
const glOpts = compId === 'EditorialDocReel' || compId === 'BreakoutShort' ? { chromiumOptions: { gl: 'swangle' } } : {};
console.log(`• bundling (${compId})…`);
const serveUrl = await bundle({ entryPoint: path.join(root, 'src/index.ts'), publicDir: path.join(root, 'public') });
const composition = await selectComposition({ serveUrl, id: compId, inputProps, ...glOpts });
console.log(`• ${composition.width}x${composition.height} @ ${composition.fps} fps, ${composition.durationInFrames} frames (${(composition.durationInFrames / composition.fps).toFixed(1)} s)`);

if (!process.argv.includes('--stills-only')) {
  let lastPct = -10;
  const frames = arg('--frames');
  await renderMedia({
    composition, serveUrl, inputProps, outputLocation: out, ...glOpts,
    codec: 'h264', audioCodec: 'aac', audioBitrate: '192k', pixelFormat: 'yuv420p', crf: 18,
    colorSpace: 'bt709',
    imageFormat: 'jpeg', jpegQuality: 95,
    frameRange: frames ? frames.split('-').map(Number) : null,
    concurrency: arg('--concurrency') ? +arg('--concurrency') : null,
    onProgress: ({ progress }) => { const p = Math.floor(progress * 100); if (p >= lastPct + 10) { lastPct = p; console.log(`  ${p}%`); } },
  });
  console.log(`✓ ${path.relative(process.cwd(), out)}`);
}

const thumbOut = arg('--thumb');
if (thumbOut) {
  const firstScene = fitted.thumbnail?.sceneImage || fitted.beats?.[0]?.sceneImage || fitted.beats?.[0]?.media || (broll?.[0]?.kind === 'image' ? broll[0].src : '');
  const thumbProps = (isStoryDeck(fitted) || isEditorialDocDeck(fitted) || isPodcastClipDeck(fitted) || isBreakout) && fitted.thumbnail
    ? {
        kicker: fitted.thumbnail.kicker,
        headline: fitted.thumbnail.headline,
        highlight: fitted.thumbnail.highlight || '',
        stat: fitted.thumbnail.stat,
        emoji: fitted.thumbnail.emoji,
        accent: fitted.thumbnail.accent || 'blue',
        handle: fitted.channelHandle || '@TechDecoded30s',
        ...(firstScene && !firstScene.endsWith('.mp4') ? { sceneImage: firstScene } : {}),
      }
    : {
        kicker: fitted.beats?.hook?.badge?.label || 'SYSTEM SECRET',
        headline: fitted.beats?.hook?.title || fitted.id,
        highlight: '',
        stat: fitted.beats?.hook?.counter ? `${fitted.beats.hook.counter.to}` : 'EXPLAINED',
        emoji: '⚡',
        accent: 'coral',
        handle: '@TechDecoded30s',
      };
  const thumbComp = await selectComposition({ serveUrl, id: 'StoryThumbnail', inputProps: thumbProps });
  const thumbAbs = path.resolve(thumbOut);
  mkdirSync(path.dirname(thumbAbs), { recursive: true });
  await renderStill({
    composition: thumbComp,
    serveUrl,
    inputProps: thumbProps,
    output: thumbAbs,
    imageFormat: thumbAbs.endsWith('.png') ? 'png' : 'jpeg',
    jpegQuality: 92,
  });
  console.log(`✓ thumbnail → ${path.relative(process.cwd(), thumbAbs)}`);
}

const stillsDir = arg('--stills');
if (stillsDir) {
  mkdirSync(stillsDir, { recursive: true });
  let start = 0;
  const extra = (arg('--at') || '').split(',').filter(Boolean).map(Number);
  for (const t of extra) {
    const output = path.join(stillsDir, `${deck.id}-t${t.toFixed(2)}.png`);
    await renderStill({ composition, serveUrl, inputProps, output, frame: Math.round(t * composition.fps), imageFormat: 'png', ...glOpts });
    console.log(`  still → ${output}`);
  }
  for (const [n, [k, b]] of beatEntries(fitted).entries()) {
    const d = b.duration, at = start + d * (n === 0 ? 0.55 : 0.72);
    const output = path.join(stillsDir, `${deck.id}-${n + 1}-${k}.png`);
    await renderStill({ composition, serveUrl, inputProps, output, frame: Math.round(at * composition.fps), imageFormat: 'png', ...glOpts });
    console.log(`  still → ${output}`);
    start += d;
  }
}
process.exit(0);
