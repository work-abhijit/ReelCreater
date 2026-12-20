#!/usr/bin/env node
// Writes a deck's soundtrack (FFmpeg-polished voiceover if voice/<id>.json exists + sidechain-ducked music bed + cues,
// mastered to YouTube's -14 LUFS / -1.5 dBTP standard via two-pass FFmpeg loudnorm) to public/audio/<id>.wav.
//   node scripts/make-audio.mjs                  all decks
//   node scripts/make-audio.mjs decks/x.json     one deck
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { renderSoundtrack, placeVoice, activeRms, readWav, wavBytes } from '../src/audio.mjs';
import { fitToVoice } from '../src/timing.mjs';
import { loadDecks } from './build-studio.mjs';
import { loadVoice, loadClips, ffmpegBin } from './make-voice.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const SR = 48000;
export const VOCAL_POLISH_FILTER = 'highpass=f=80,equalizer=f=180:t=q:w=1:g=2,equalizer=f=3500:t=q:w=1:g=2,acompressor=threshold=-18dB:ratio=3:attack=5:release=50';
export const LOUDNORM_FILTER = 'loudnorm=I=-14:TP=-1.5:LRA=11';
const dB = (x) => 20 * Math.log10(Math.max(1e-9, x));

/** Prefer system ffmpeg (has full audio filtergraph: highpass/equalizer/acompressor/loudnorm) over Remotion's stripped build. */
function fullFfmpegBin() {
  const sys = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  if (sys.status === 0) return 'ffmpeg';
  return ffmpegBin();
}

/** Apply FFmpeg broadcast vocal polish chain (HPF + warmth + presence + 3:1 compressor) to a mono PCM Float32Array. */
function polishVoice(voicePcm, sr) {
  const ff = fullFfmpegBin();
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'reel-vocal-'));
  try {
    const inp = path.join(tmp, 'in.wav');
    const out = path.join(tmp, 'out.wav');
    writeFileSync(inp, wavBytes(voicePcm, sr, 1));
    const r = spawnSync(ff, ['-y', '-loglevel', 'error', '-i', inp, '-af', VOCAL_POLISH_FILTER, '-ac', '1', '-ar', String(sr), '-c:a', 'pcm_s16le', out], { encoding: 'utf8' });
    if (r.status !== 0 || !existsSync(out)) {
      console.warn(`⚠ vocal polish skipped (${ff} lacks filter; install system ffmpeg for full EQ/compression): ${String(r.stderr || r.error || 'failed').split('\n')[0].slice(0, 120)}`);
      return voicePcm;
    }
    return readWav(readFileSync(out), sr);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** Normalize mixed stereo WAV to YouTube standard (-14 LUFS, -1.5 dBTP, LRA 11) via two-pass FFmpeg loudnorm. */
function masterSoundtrack(inWav, outWav, targetSec) {
  const ff = fullFfmpegBin();
  const pass1 = spawnSync(ff, ['-nostats', '-i', inWav, '-af', `${LOUDNORM_FILTER}:print_format=json`, '-f', 'null', '-'], { encoding: 'utf8' });
  const text = `${pass1.stderr || ''}\n${pass1.stdout || ''}`;
  const mJson = text.match(/\{[\s\S]*?"input_i"[\s\S]*?\}/);
  let af = LOUDNORM_FILTER;
  if (mJson) {
    try {
      const m = JSON.parse(mJson[0]);
      if (Number.isFinite(+m.input_i) && Number.isFinite(+m.input_tp)) {
        af = `${LOUDNORM_FILTER}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
      }
    } catch { /* fall back to single-pass loudnorm */ }
  }
  const pass2 = spawnSync(ff, [
    '-y', '-loglevel', 'error', '-i', inWav,
    '-af', af, '-ar', String(SR), '-ac', '2', '-t', targetSec.toFixed(3), '-c:a', 'pcm_s16le', outWav,
  ], { encoding: 'utf8' });
  if (pass2.status !== 0 || !existsSync(outWav)) {
    console.warn(`⚠ loudnorm mastering skipped (${String(pass2.stderr || pass2.error || 'ffmpeg failed').slice(0, 120)})`);
    return false;
  }
  return true;
}

/** Renders, vocal-polishes, mixes, and masters the soundtrack. Returns { file, deck, voice, seconds, rmsDb, peakDb, activeDb, mastered }. */
export function writeSoundtrack(deck, voice = loadVoice(deck.id)) {
  const fitted = voice ? fitToVoice(deck, voice) : deck;
  let placedVoice = voice ? placeVoice(fitted, loadClips(voice, SR), SR) : null;
  if (placedVoice) placedVoice = polishVoice(placedVoice, SR);

  const rawMix = renderSoundtrack(fitted, SR, placedVoice);
  const targetSec = rawMix.length / SR;
  const file = path.join(root, 'public', 'audio', `${deck.id}.wav`);
  mkdirSync(path.dirname(file), { recursive: true });

  const tmp = mkdtempSync(path.join(os.tmpdir(), 'reel-master-'));
  let finalSamples = rawMix;
  let mastered = false;
  try {
    const rawWav = path.join(tmp, 'raw.wav');
    writeFileSync(rawWav, wavBytes(rawMix, SR, 2)); // stereo: avoids Remotion equal-power -3 dB mono upmix drop
    mastered = masterSoundtrack(rawWav, file, targetSec);
    if (mastered) finalSamples = readWav(readFileSync(file), SR);
    else writeFileSync(file, readFileSync(rawWav));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  let ss = 0, pk = 0;
  for (const x of finalSamples) { ss += x * x; pk = Math.max(pk, Math.abs(x)); }
  return {
    file, deck: fitted, voice, seconds: targetSec,
    rmsDb: dB(Math.sqrt(ss / Math.max(1, finalSamples.length))),
    peakDb: dB(pk),
    activeDb: dB(activeRms(finalSamples, SR)),
    mastered,
  };
}

export const describe = (r) => `RMS ${r.rmsDb.toFixed(1)} dBFS, peak ${r.peakDb.toFixed(1)} dBFS${r.mastered ? ' (-14 LUFS loudnorm)' : ''}, ${r.voice ? (r.voice.fake ? 'FAKE placeholder voice' : `voice ${r.voice.voice} (${r.voice.engine})`) : 'no voice (music + cues)'}`;

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = process.argv.slice(2);
  const decks = files.length ? files.map((f) => JSON.parse(readFileSync(f, 'utf8'))) : (await loadDecks()).map((x) => x.deck);
  for (const d of decks) {
    const t0 = Date.now(), r = writeSoundtrack(d);
    console.log(`✓ ${path.relative(root, r.file)}  ${r.seconds.toFixed(2)} s  ${describe(r)}  (${Date.now() - t0} ms)`);
  }
}
