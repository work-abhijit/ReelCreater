#!/usr/bin/env node
// Deck JSON -> 1080x1920 30 fps H.264/AAC MP4 (+ optional per-beat QA stills).
//   node scripts/render-reel.mjs --deck decks/x.json [--out out/x.mp4] [--stills out/stills] [--concurrency 4]
//     --stills-only        skip the video, only write the 7 per-beat stills
//     --at 3.1,4.6         also write stills at these absolute times (mid-transition checks)
//     --frames 0-89        encode only a frame range (quick codec test)
// Validates the deck first (schema + semantic rules), then makes the voiceover and writes the soundtrack
// (voice + ducked music bed + cues) to public/audio/. Flags: --fake-voice, --no-voice.
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundle } from '@remotion/bundler';
import { renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import { validateDeck } from './validate-deck.mjs';
import { BEAT_ORDER } from '../src/timing.mjs';
import { writeSoundtrack, describe } from './make-audio.mjs';
import { makeVoice, loadVoice, defaultEngine } from './make-voice.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const deckFile = arg('--deck');
if (!deckFile) { console.error('usage: render-reel.mjs --deck decks/x.json [--out out/x.mp4] [--stills dir]'); process.exit(2); }

const deck = JSON.parse(readFileSync(deckFile, 'utf8'));
const errors = await validateDeck(deck);
if (errors.length) { console.error(`✗ ${deckFile}\n  ${errors.join('\n  ')}`); process.exit(1); }
// Voiceover: Edge Read Aloud by default (no key), Azure when its secrets are set, --voice-engine to choose,
// --fake-voice for an offline placeholder (pipeline tests only), --no-voice for music + cues only.
// If narration fails (offline, rate-limited), the last good voice for this deck is used, else music + cues only.
let voice = null;
if (!process.argv.includes('--no-voice')) {
  const engine = process.argv.includes('--fake-voice') ? 'fake' : arg('--voice-engine', defaultEngine());
  console.log(`• voiceover via ${engine === 'fake' ? 'FAKE placeholder' : engine}`);
  try { voice = await makeVoice(deck, { engine }); }
  catch (e) {
    voice = loadVoice(deck.id);
    console.log(`⚠ voiceover failed: ${e.message}${voice ? '; using the last voice made for this deck' : ''}`);
    if (process.argv.includes('--require-voice')) process.exit(1);
  }
}
if (!voice) console.log('• no voiceover: music + cues only');
if (voice?.fake) console.log('⚠ FAKE placeholder voice: do not publish this render');
const snd = writeSoundtrack(deck, voice); // public/audio/<id>.wav, must exist before bundle() copies public/
console.log(`• soundtrack ${path.relative(root, snd.file)}  ${describe(snd)}`);
const fitted = snd.deck; // beats stretched where the narration runs long
const total = BEAT_ORDER.reduce((s, k) => s + fitted.beats[k].duration, 0);
if (voice && total > 58) console.log(`⚠ narration makes the reel ${total.toFixed(1)} s (target ≤ 58): shorten the subs`);

const out = path.resolve(arg('--out', `out/${deck.id}.mp4`));
mkdirSync(path.dirname(out), { recursive: true });
const inputProps = { deck: fitted, voice: voice ? Object.fromEntries(Object.entries(voice.beats).map(([k, v]) => [k, { lines: v.lines }])) : null };

console.log('• bundling…');
const serveUrl = await bundle({ entryPoint: path.join(root, 'src/index.ts'), publicDir: path.join(root, 'public') });
const composition = await selectComposition({ serveUrl, id: 'Reel', inputProps });
console.log(`• ${composition.width}x${composition.height} @ ${composition.fps} fps, ${composition.durationInFrames} frames (${(composition.durationInFrames / composition.fps).toFixed(1)} s)`);

if (!process.argv.includes('--stills-only')) {
  let lastPct = -10;
  const frames = arg('--frames'); // e.g. 0-89 for a quick encode test
  await renderMedia({
    composition, serveUrl, inputProps, outputLocation: out,
    codec: 'h264', audioCodec: 'aac', audioBitrate: '192k', pixelFormat: 'yuv420p', crf: 18,
    colorSpace: 'bt709', // limited-range BT.709 tags: what Instagram/YouTube/players expect
    imageFormat: 'jpeg', jpegQuality: 95,
    frameRange: frames ? frames.split('-').map(Number) : null,
    concurrency: arg('--concurrency') ? +arg('--concurrency') : null,
    onProgress: ({ progress }) => { const p = Math.floor(progress * 100); if (p >= lastPct + 10) { lastPct = p; console.log(`  ${p}%`); } },
  });
  console.log(`✓ ${path.relative(process.cwd(), out)}`);
}

const stillsDir = arg('--stills');
if (stillsDir) {
  mkdirSync(stillsDir, { recursive: true });
  let start = 0;
  const extra = (arg('--at') || '').split(',').filter(Boolean).map(Number); // extra absolute times, e.g. mid-transition
  for (const t of extra) {
    const output = path.join(stillsDir, `${deck.id}-t${t.toFixed(2)}.png`);
    await renderStill({ composition, serveUrl, inputProps, output, frame: Math.round(t * composition.fps), imageFormat: 'png' });
    console.log(`  still → ${output}`);
  }
  for (const [n, k] of BEAT_ORDER.entries()) {
    const d = fitted.beats[k].duration, at = start + d * (n === 0 ? 0.7 : 0.92); // same freeze points as the contact sheets
    const output = path.join(stillsDir, `${deck.id}-${n + 1}-${k}.png`);
    await renderStill({ composition, serveUrl, inputProps, output, frame: Math.round(at * composition.fps), imageFormat: 'png' });
    console.log(`  still → ${output}`);
    start += d;
  }
}
