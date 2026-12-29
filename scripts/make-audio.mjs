#!/usr/bin/env node
// Writes a deck's soundtrack (FFmpeg-polished voiceover if voice/<id>.json exists + sidechain-ducked bed/SFX,
// mastered to YouTube's -14 LUFS / -1.5 dBTP standard via two-pass FFmpeg loudnorm) to public/audio/<id>.wav.
//   node scripts/make-audio.mjs                  all decks
//   node scripts/make-audio.mjs decks/x.json     one deck
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { renderSoundtrack, placeVoice, activeRms, readWav, wavBytes, speechEnvelope, db, LEVELS } from '../src/audio.mjs';
import { buildDocSfxSamples, buildEduSfxSamples } from '../src/edu-sfx.mjs';
import { fitToVoice, isEditorialDocDeck, isLongFormDeck, isPodcastClipDeck, isStoryDeck, storyBeatFractions, totalDuration } from '../src/timing.mjs';
import { loadDecks } from './build-studio.mjs';
import { loadVoice, loadClips, ffmpegBin } from './make-voice.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const SR = 48000;
export const VOCAL_POLISH_FILTER = 'highpass=f=80,equalizer=f=175:t=q:w=1.1:g=3.2,equalizer=f=3000:t=q:w=1.2:g=2.8,equalizer=f=6800:t=q:w=1.4:g=-2,acompressor=threshold=-19dB:ratio=3:attack=5:release=50';
export const LOUDNORM_FILTER = 'loudnorm=I=-14:TP=-1.5:LRA=11';
const dB = (x) => 20 * Math.log10(Math.max(1e-9, x));

/** Prefer system ffmpeg (has full audio filtergraph: highpass/equalizer/acompressor/loudnorm) over Remotion's stripped build. */
function fullFfmpegBin() {
  const sys = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  if (sys.status === 0) return 'ffmpeg';
  return ffmpegBin();
}

function stereoWavBytes(L, R, sr) {
  const n = L.length, bytes = n * 4, buf = new ArrayBuffer(44 + bytes), v = new DataView(buf);
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, sr, true);
  v.setUint32(28, sr * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, bytes, true);
  for (let i = 0; i < n; i++) {
    v.setInt16(44 + i * 4, Math.round(Math.max(-1, Math.min(1, L[i])) * 32767), true);
    v.setInt16(44 + i * 4 + 2, Math.round(Math.max(-1, Math.min(1, R[i] ?? L[i])) * 32767), true);
  }
  return new Uint8Array(buf);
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

/** Mix stereo StoryDeck audio: polished voiceover + dynamic procedural SFX & soft pad from edu-sfx.mjs. */
function renderStoryStereo(deck, sr, placedVoice) {
  const total = totalDuration(deck);
  const n = Math.round(total * sr);
  const { L: sfxL, R: sfxR } = isEditorialDocDeck(deck)
    ? buildDocSfxSamples(total, deck.beats)
    : buildEduSfxSamples(total, storyBeatFractions(deck));
  const outL = new Float32Array(n);
  const outR = new Float32Array(n);
  if (placedVoice) {
    const env = speechEnvelope(placedVoice, sr);
    const vG = db(LEVELS.voice) / activeRms(placedVoice, sr);
    const duck = 0.55; // gentle ducking (-7 dB) on SFX/pad while speaking so voice stays ultra-clear
    for (let i = 0; i < n; i++) {
      const d = 1 - duck * env[i];
      const v = (placedVoice[i] || 0) * vG;
      outL[i] = 0.95 * Math.tanh(((sfxL[i] || 0) * 0.42 * d + v) / 0.95);
      outR[i] = 0.95 * Math.tanh(((sfxR[i] || 0) * 0.42 * d + v) / 0.95);
    }
  } else {
    for (let i = 0; i < n; i++) {
      outL[i] = 0.95 * Math.tanh(((sfxL[i] || 0) * 0.65) / 0.95);
      outR[i] = 0.95 * Math.tanh(((sfxR[i] || 0) * 0.65) / 0.95);
    }
  }
  return { L: outL, R: outR, total };
}

/** Renders, vocal-polishes, mixes, and masters the soundtrack. Returns { file, deck, voice, seconds, rmsDb, peakDb, activeDb, mastered }. */
export function writeSoundtrack(deck, voice = loadVoice(deck.id)) {
  const file = path.join(root, 'public', 'audio', `${deck.id}.wav`);
  mkdirSync(path.dirname(file), { recursive: true });

  if (isPodcastClipDeck(deck)) {
    const targetSec = totalDuration(deck);
    const rawClipWav = path.join(root, 'public', 'clips', deck.id, 'raw-audio.wav');
    if (existsSync(rawClipWav)) {
      const rawMono = polishVoice(readWav(readFileSync(rawClipWav), SR), SR);
      const n = Math.round(targetSec * SR);
      const segFracs = [0, ...(deck.segments || []).filter((s) => s.from > 0.2).map((s) => +(s.from / targetSec).toFixed(4))];
      const { L: sfxL, R: sfxR } = buildEduSfxSamples(targetSec, segFracs);
      const clipN = Math.round((deck.clipDuration || targetSec) * SR);
      const outL = new Float32Array(n);
      const outR = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const sp = i < clipN && i < rawMono.length ? rawMono[i] : 0;
        const sfxGain = i >= clipN ? 0.55 : 0.16;
        outL[i] = 0.95 * Math.tanh((sp + (sfxL[i] || 0) * sfxGain) / 0.95);
        outR[i] = 0.95 * Math.tanh((sp + (sfxR[i] || 0) * sfxGain) / 0.95);
      }
      const tmp = mkdtempSync(path.join(os.tmpdir(), 'reel-podmaster-'));
      let finalSamples = outL;
      let mastered = false;
      try {
        const tmpWav = path.join(tmp, 'raw.wav');
        writeFileSync(tmpWav, stereoWavBytes(outL, outR, SR));
        mastered = masterSoundtrack(tmpWav, file, targetSec);
        if (mastered) finalSamples = readWav(readFileSync(file), SR);
        else writeFileSync(file, readFileSync(tmpWav));
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
      let ss = 0, pk = 0;
      for (const x of finalSamples) { ss += x * x; pk = Math.max(pk, Math.abs(x)); }
      return { file, deck, voice: null, seconds: targetSec, rmsDb: dB(Math.sqrt(ss / Math.max(1, finalSamples.length))), peakDb: dB(pk), activeDb: dB(activeRms(finalSamples, SR)), mastered };
    }
    const existing = existsSync(file) ? readWav(readFileSync(file), SR) : new Float32Array(Math.round(targetSec * SR));
    let ss = 0, pk = 0;
    for (const x of existing) { ss += x * x; pk = Math.max(pk, Math.abs(x)); }
    return { file, deck, voice: null, seconds: targetSec, rmsDb: dB(Math.sqrt(ss / Math.max(1, existing.length))), peakDb: dB(pk), activeDb: dB(activeRms(existing, SR)), mastered: existsSync(file) };
  }

  const fitted = voice ? fitToVoice(deck, voice) : deck;
  let placedVoice = voice ? placeVoice(fitted, loadClips(voice, SR), SR) : null;
  if (placedVoice) placedVoice = polishVoice(placedVoice, SR);

  const tmp = mkdtempSync(path.join(os.tmpdir(), 'reel-master-'));
  let targetSec;
  let finalSamples;
  let mastered = false;
  try {
    const rawWav = path.join(tmp, 'raw.wav');
    if (isStoryDeck(fitted) || isLongFormDeck(fitted) || isEditorialDocDeck(fitted)) {
      const st = renderStoryStereo(fitted, SR, placedVoice);
      targetSec = st.total;
      finalSamples = st.L;
      writeFileSync(rawWav, stereoWavBytes(st.L, st.R, SR));
    } else {
      const rawMix = renderSoundtrack(fitted, SR, placedVoice);
      targetSec = rawMix.length / SR;
      finalSamples = rawMix;
      writeFileSync(rawWav, wavBytes(rawMix, SR, 2)); // stereo: avoids Remotion equal-power -3 dB mono upmix drop
    }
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
