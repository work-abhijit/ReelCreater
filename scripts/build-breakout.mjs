#!/usr/bin/env node
/**
 * Build a synced v6 BreakoutShort deck from a concept spec JSON:
 *   1. Fetches real HD photography/media (NASA Images API + Wikimedia Commons + Wikipedia REST).
 *   2. Synthesizes crisp English narration (Edge neural TTS + wordBoundary timestamps, +14% pace).
 *   3. Trims dead air down to 0.02-0.06s, aligns exact beat boundaries, mixes transition SFX (-14 LUFS).
 *   4. Writes decks/<id>.json + validates via validate-deck.mjs.
 *
 * Usage: node scripts/build-breakout.mjs <concept.json> [--out decks/<id>.json]
 */
import { spawnSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { readWav, wavBytes } from '../src/audio.mjs';
import { trimSilence } from './make-voice.mjs';
import { validateDeck } from './validate-deck.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SR = 48000;
const UA = 'ReelCreaterBot/3.0 (https://github.com/work-abhijit/ReelCreater)';

function ffmpegBin() {
  return 'ffmpeg';
}

function xml(s) {
  return String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function downloadFile(url, destAbs) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(25000) });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} downloading ${url}`);
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (!ct.includes('image/') && !ct.includes('video/') && !ct.includes('octet-stream')) {
    throw new Error(`Unexpected content-type ${ct} for ${url}`);
  }
  await pipeline(Readable.fromWeb(res.body), createWriteStream(destAbs));
  return destAbs;
}

async function resolveMediaCandidates(beat) {
  const candidates = [];
  if (beat.mediaSource && /^https?:\/\//i.test(beat.mediaSource)) candidates.push(beat.mediaSource);
  const q = beat.mediaQuery || beat.headline || beat.kicker || 'technology';

  // Tier 1: NASA Images API for space/astronomy/physics queries
  if (/space|nasa|iss|rocket|earth|moon|planet|orbit|astronaut/i.test(q)) {
    try {
      const data = await fetchJson(`https://images-api.nasa.gov/search?q=${encodeURIComponent(q)}&media_type=image&page_size=5`);
      for (const item of data?.collection?.items || []) {
        const href = item?.links?.find((l) => l.render === 'image' && /\.(jpg|jpeg|png)/i.test(l.href || ''))?.href;
        if (href) candidates.push(href);
      }
    } catch {}
  }

  // Tier 2: Wikimedia Commons search (prefer high-res photographs, skip diagrams/charts/maps/logos)
  for (const term of [q, q.split(/\s+/).slice(0, 2).join(' ')]) {
    try {
      const u = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(term)}&gsrnamespace=6&gsrlimit=12&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=1280&format=json`;
      const data = await fetchJson(u);
      const pages = Object.values(data?.query?.pages || {});
      pages.sort((a, b) => ((b.imageinfo?.[0]?.width || 0) - (a.imageinfo?.[0]?.width || 0)));
      for (const p of pages) {
        const title = p.title || '';
        if (/diagram|chart|graph|map|logo|icon|scheme|svg|drawing|poster/i.test(title)) continue;
        const ii = (p.imageinfo || [])[0];
        if (!ii || !/image\/(jpeg|png)/.test(ii.mime || '')) continue;
        if ((ii.width || 0) >= 450 && (ii.thumburl || ii.url)) candidates.push(ii.thumburl || ii.url);
      }
    } catch {}
  }

  // Tier 3: Wikipedia Search + PageImages API (very reliable for concrete topics)
  for (const term of [q, q.split(/\s+/).slice(0, 2).join(' ')]) {
    try {
      const swUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(term)}&gsrlimit=10&prop=pageimages&piprop=original|thumbnail&pithumbsize=1280&format=json`;
      const wp = await fetchJson(swUrl);
      for (const p of Object.values(wp?.query?.pages || {})) {
        const src = p?.thumbnail?.source || p?.original?.source || '';
        if (/\.(jpg|jpeg|png)$/i.test(src) && !/diagram|logo|flag|icon|map/i.test(src)) candidates.push(src);
      }
    } catch {}
  }

  return [...new Set(candidates)];
}

async function ensureBeatMedia(beat, idx, mediaDir, deckId) {
  if (beat.media && existsSync(path.join(ROOT, 'public', beat.media))) {
    return beat.media;
  }
  const destRel = `breakout/${deckId}/b${idx}.jpg`;
  const destAbs = path.join(ROOT, 'public', destRel);
  if (existsSync(destAbs)) return destRel;
  mkdirSync(path.dirname(destAbs), { recursive: true });

  const urls = await resolveMediaCandidates(beat);
  for (const url of urls.slice(0, 6)) {
    try {
      const tmpImg = path.join(mediaDir, `raw_${idx}`);
      await downloadFile(url, tmpImg);
      const r = spawnSync(
        ffmpegBin(),
        ['-y', '-v', 'error', '-i', tmpImg, '-frames:v', '1', '-vf', 'scale=1080:-2', '-q:v', '2', destAbs],
        { stdio: 'pipe' },
      );
      if (r.status === 0 && existsSync(destAbs)) {
        return destRel;
      }
    } catch (e) {
      console.warn(`  ⚠ media attempt failed for b${idx} (${beat.mediaQuery}): ${e.message}`);
    }
  }

  // Atmospheric gradient fallback JPEG if all APIs missed
  spawnSync(
    ffmpegBin(),
    ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'gradients=s=1080x1920:r=1:d=1:n=3:c0=#0F172A:c1=#1E3A8A:c2=#090D16', '-frames:v', '1', '-q:v', '2', destAbs],
    { stdio: 'ignore' },
  );
  return destRel;
}

let edgeMod;
async function synthLine(text, voice, ratePct = 14) {
  edgeMod ??= await import('msedge-tts');
  const { MsEdgeTTS, OUTPUT_FORMAT } = edgeMod;
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'brk-tts-'));
  const cleanText = String(text || '').trim().replace(/[—–]+/g, ', ');
  const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${voice.slice(0, 5)}"><voice name="${voice}"><prosody rate="+${ratePct}%">${xml(cleanText)}</prosody></voice></speak>`;
  try {
    for (let attempt = 1; attempt <= 3; attempt++) {
      const tts = new MsEdgeTTS();
      try {
        await tts.setMetadata(voice, OUTPUT_FORMAT.WEBM_24KHZ_16BIT_MONO_OPUS, { wordBoundaryEnabled: true });
        const { audioFilePath, metadataFilePath } = await tts.rawToFile(tmp, ssml);
        const meta = metadataFilePath && existsSync(metadataFilePath) ? JSON.parse(readFileSync(metadataFilePath, 'utf8')).Metadata || [] : [];
        const bounds = meta.filter((m) => m.Type === 'WordBoundary').map((m) => ({ t: m.Data.Offset / 1e7, d: m.Data.Duration / 1e7, text: m.Data.text?.Text ?? '' }));
        if (!bounds.length) throw new Error('empty word boundaries');
        const wav = path.join(tmp, 'raw.wav');
        const r = spawnSync(ffmpegBin(), ['-y', '-loglevel', 'error', '-i', audioFilePath, '-ac', '1', '-ar', String(SR), '-c:a', 'pcm_s16le', wav]);
        if (r.status !== 0) throw new Error('ffmpeg wav decode failed');
        const rawPcm = readWav(readFileSync(wav), SR);
        const last = bounds.at(-1);
        const a = Math.max(0, bounds[0].t - 0.02);
        const b = Math.min(rawPcm.length / SR, last.t + last.d + 0.05);
        const slice = rawPcm.slice(Math.round(a * SR), Math.round(b * SR));
        const shifted = bounds.map((x) => ({ ...x, t: Math.max(0, x.t - a) }));
        return trimSilence(slice, SR, shifted, { maxSilenceSec: 0.05, keepPadSec: 0.02, threshDb: -40 });
      } catch (e) {
        if (attempt === 3) throw e;
        await new Promise((ok) => setTimeout(ok, 800 * attempt));
      } finally {
        try { tts.close(); } catch {}
      }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

function addCutSfx(stereo, atSec, kind = 'whoosh') {
  const startIdx = Math.round(atSec * SR);
  if (kind === 'slam') {
    const len = Math.round(0.22 * SR);
    for (let i = 0; i < len && startIdx + i < stereo.length; i++) {
      const t = i / SR;
      const env = Math.exp(-t * 18);
      const f = 140 * Math.exp(-t * 7) + 42;
      stereo[startIdx + i] += Math.sin(2 * Math.PI * f * t) * env * 0.22;
    }
  } else {
    const len = Math.round(0.14 * SR);
    let seed = (startIdx + 17) | 0;
    for (let i = 0; i < len && startIdx + i < stereo.length; i++) {
      const p = i / len;
      const env = Math.sin(Math.PI * p) ** 1.4;
      seed = (seed * 1664525 + 1013904223) | 0;
      const n = ((seed >>> 16) / 32768 - 1);
      const tone = Math.sin(2 * Math.PI * (220 + 520 * p) * (i / SR));
      stereo[startIdx + i] += (n * 0.05 + tone * 0.04) * env;
    }
  }
}

function alignWordsToDisplay(lineText, rawBounds, offsetSec, powerWords = []) {
  const displayTokens = String(lineText || '').trim().split(/\s+/).filter(Boolean);
  const hiSet = new Set(powerWords.map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, '')));
  if (!displayTokens.length || !rawBounds.length) return [];

  // Map synthesized WordBoundary entries cleanly onto display tokens
  const out = [];
  for (let i = 0; i < displayTokens.length; i++) {
    const bIdx = Math.min(rawBounds.length - 1, Math.round((i / Math.max(1, displayTokens.length)) * rawBounds.length));
    const b = rawBounds[bIdx];
    const nextB = rawBounds[Math.min(rawBounds.length - 1, bIdx + 1)];
    const s = +(offsetSec + b.t).toFixed(3);
    const eRaw = i < displayTokens.length - 1 && nextB && nextB.t > b.t ? nextB.t : b.t + b.d;
    const e = +Math.max(s + 0.08, offsetSec + Math.max(b.t + b.d, eRaw)).toFixed(3);
    const clean = displayTokens[i].toLowerCase().replace(/[^a-z0-9]/g, '');
    const isNum = /\d/.test(displayTokens[i]);
    const isHi = hiSet.has(clean) || isNum;
    out.push({ w: displayTokens[i], s, e, ...(isHi ? { hi: true } : {}) });
  }
  return out;
}

export async function buildBreakout(specPath, outPathArg = null) {
  const spec = JSON.parse(readFileSync(path.resolve(specPath), 'utf8'));
  const deckId = spec.id;
  const preferredVoice = spec.voice === 'en-US-AndrewMultilingualNeural' ? 'en-US-AndrewNeural' : (spec.voice || 'en-US-AndrewNeural');
  const voicePool = [...new Set([preferredVoice, 'en-US-AndrewNeural', 'en-US-BrianMultilingualNeural', 'en-US-GuyNeural'])];
  let activeVoice = preferredVoice;
  const ratePct = Number(spec.ratePct ?? 14);
  const mediaTmp = mkdtempSync(path.join(os.tmpdir(), 'brk-media-'));

  console.log(`• Building BreakoutShort [${deckId}] (${spec.beats.length} beats, voice=${activeVoice})...`);

  const parts = [];
  const allWords = [];
  const builtBeats = [];
  let cursor = 0.03; // instant frame-1 voice start (zero scroll-away gap)
  const CUT_GAP = 0.07;

  async function synthWithFallback(line) {
    let lastErr;
    for (const v of [activeVoice, ...voicePool.filter((x) => x !== activeVoice)]) {
      try {
        const r = await synthLine(line, v, ratePct);
        activeVoice = v;
        return r;
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr;
  }

  try {
    for (let i = 0; i < spec.beats.length; i++) {
      const b = spec.beats[i];
      const [mediaRel, ttsRes] = await Promise.all([
        ensureBeatMedia(b, i, mediaTmp, deckId),
        synthWithFallback(b.line),
      ]);
      const dur = ttsRes.pcm.length / SR;
      const from = i === 0 ? 0 : +cursor.toFixed(3);
      const to = +(cursor + dur + (i === spec.beats.length - 1 ? 0.14 : CUT_GAP)).toFixed(3);
      const wordsAligned = alignWordsToDisplay(b.line, ttsRes.bounds, cursor, b.powerWords || []);
      allWords.push(...wordsAligned);
      parts.push({ at: cursor, pcm: ttsRes.pcm, sceneType: b.sceneType });
      builtBeats.push({
        id: b.id || `b${i}`,
        from,
        to,
        line: b.line,
        ...(b.powerWords ? { powerWords: b.powerWords } : {}),
        sceneType: b.sceneType,
        media: mediaRel,
        ...(b.kicker ? { kicker: b.kicker } : {}),
        ...(b.headline ? { headline: b.headline } : {}),
        ...(b.highlight ? { highlight: b.highlight } : {}),
        ...(b.sourceLabel ? { sourceLabel: b.sourceLabel } : {}),
        ...(b.statValue ? { statValue: b.statValue } : {}),
        ...(b.statLabel ? { statLabel: b.statLabel } : {}),
        ...(b.steps ? { steps: b.steps } : {}),
        ...(b.bars ? { bars: b.bars } : {}),
        ...(b.split ? { split: b.split } : {}),
      });
      cursor = to;
    }
  } finally {
    rmSync(mediaTmp, { recursive: true, force: true });
  }

  const totalSec = +cursor.toFixed(3);
  const mono = new Float32Array(Math.ceil(totalSec * SR));
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const startSample = Math.round(p.at * SR);
    for (let k = 0; k < p.pcm.length && startSample + k < mono.length; k++) {
      mono[startSample + k] += p.pcm[k];
    }
    if (i === 0 || p.sceneType === 'stat-slam') addCutSfx(mono, p.at, 'slam');
    else addCutSfx(mono, builtBeats[i].from, 'whoosh');
  }

  // Write raw WAV then normalize to crisp -14 LUFS / -1.5 dBTP via ffmpeg
  const audioRel = `audio/${deckId}-breakout.wav`;
  const audioAbs = path.join(ROOT, 'public', audioRel);
  const rawWav = path.join(ROOT, 'out', '.tmp_brk.wav');
  mkdirSync(path.dirname(audioAbs), { recursive: true });
  mkdirSync(path.dirname(rawWav), { recursive: true });
  writeFileSync(rawWav, wavBytes(mono, SR));
  const norm = spawnSync(
    ffmpegBin(),
    ['-y', '-v', 'error', '-i', rawWav, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=9', '-ac', '2', '-ar', String(SR), audioAbs],
    { stdio: 'pipe' },
  );
  rmSync(rawWav, { force: true });
  if (norm.status !== 0) throw new Error(`ffmpeg audio loudnorm failed: ${String(norm.stderr)}`);

  const deck = {
    schemaVersion: 6,
    id: deckId,
    title: spec.title,
    ...(spec.description ? { description: spec.description } : {}),
    ...(spec.tags ? { tags: spec.tags } : {}),
    channelHandle: spec.channelHandle || '@TechDecoded30s',
    accent: spec.accent || 'amber',
    voice: activeVoice,
    duration: totalSec,
    audioFile: audioRel,
    ...(spec.inspirationChannel ? { inspirationChannel: spec.inspirationChannel } : {}),
    ...(spec.inspirationUrl ? { inspirationUrl: spec.inspirationUrl } : {}),
    ...(spec.archetype ? { archetype: spec.archetype } : {}),
    thumbnail: spec.thumbnail,
    beats: builtBeats,
    words: allWords,
  };

  const errs = await validateDeck(deck);
  if (errs.length) throw new Error(`Deck validation failed:\n  ${errs.join('\n  ')}`);

  const outDeck = path.resolve(outPathArg || path.join(ROOT, 'decks', `${deckId}.json`));
  mkdirSync(path.dirname(outDeck), { recursive: true });
  writeFileSync(outDeck, `${JSON.stringify(deck, null, 2)}\n`);
  console.log(`✓ Built v6 BreakoutShort deck → ${path.relative(ROOT, outDeck)} (${totalSec.toFixed(1)}s, ${builtBeats.length} beats, ${allWords.length} words)`);
  return { deck, outDeck };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const specFile = process.argv[2];
  if (!specFile) {
    console.error('usage: build-breakout.mjs <concept-spec.json> [--out decks/id.json]');
    process.exit(2);
  }
  const oi = process.argv.indexOf('--out');
  buildBreakout(specFile, oi >= 0 ? process.argv[oi + 1] : null).catch((e) => {
    console.error(`✗ ${e.message}`);
    process.exit(1);
  });
}
