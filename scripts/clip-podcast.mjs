#!/usr/bin/env node
/**
 * Automated Open-Source Podcast Clipper & 9:16 Smart Editor:
 *   1. Resolves latest video podcast MP4 from open RSS feed OR uses provided local MP4 / direct MP4 URL.
 *   2. Extracts tight jump-cut audio spans with acrossfade=d=0.04 to public/clips/<id>/raw-audio.wav.
 *   3. Runs scripts/podcast_track_edit.py (OpenCV YuNet face detection, 2-speaker split-screen, cropped evidence cards).
 *   4. Transcribes cut audio with faster-whisper for exact millisecond word timestamps.
 *   5. Writes decks/<id>.json (schemaVersion: 5) and renders out/<id>.mp4 + thumbnail via render-reel.mjs.
 *
 * Usage:
 *   node scripts/clip-podcast.mjs --config path/to/job.json [--no-render]
 *   node scripts/clip-podcast.mjs --rss https://feeds.twit.tv/twig_video_hd.xml --list
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateDeck } from './validate-deck.mjs';
import { writeSoundtrack, describe } from './make-audio.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };

async function listRssEpisodes(rssUrl) {
  const res = await fetch(rssUrl, { headers: { 'User-Agent': 'ReelCreater/1.0' } });
  if (!res.ok) throw new Error(`RSS fetch failed (${res.status})`);
  const xml = await res.text();
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 8);
  return items.map((m) => {
    const b = m[1];
    const title = ((b.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/) || [])[1] || '').trim();
    const pubDate = ((b.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || '').trim();
    const url = ((b.match(/<enclosure[^>]+url="([^"]+)"/) || [])[1] || '').trim();
    return { title, pubDate, url };
  }).filter((x) => x.url && !/Give the Gift/i.test(x.title));
}

if (process.argv.includes('--list')) {
  const rss = arg('--rss', 'https://feeds.twit.tv/twig_video_hd.xml');
  const eps = await listRssEpisodes(rss);
  eps.forEach((e, i) => console.log(`[${i + 1}] ${e.pubDate} | ${e.title}\n    ${e.url}`));
  process.exit(0);
}

const configPath = arg('--config');
if (!configPath) {
  console.error('usage: node scripts/clip-podcast.mjs --config <job.json> [--no-render]');
  process.exit(2);
}

const job = JSON.parse(readFileSync(path.resolve(configPath), 'utf8'));
const id = job.id;
const clipDir = path.join(ROOT, 'public', 'clips', id);
mkdirSync(clipDir, { recursive: true });

// Step 1: Ensure source slice exists locally if remote URL provided
let srcPath = job.src;
if (/^https?:\/\//i.test(srcPath)) {
  const sliceFile = path.join(clipDir, 'source-slice.mp4');
  const sliceMetaFile = path.join(clipDir, 'slice-meta.json');
  let minStart;
  if (!existsSync(sliceFile) || !existsSync(sliceMetaFile)) {
    minStart = Math.max(0, Math.min(...job.cuts.map((c) => c.start)) - 2);
    const maxEnd = Math.max(...job.cuts.map((c) => c.end)) + 2;
    console.log(`• downloading exact source range ${minStart.toFixed(1)}s..${maxEnd.toFixed(1)}s…`);
    execFileSync('ffmpeg', [
      '-y', '-loglevel', 'error',
      '-ss', String(minStart), '-i', srcPath,
      '-t', String(maxEnd - minStart),
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '15', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart',
      sliceFile,
    ], { stdio: 'inherit' });
    writeFileSync(sliceMetaFile, JSON.stringify({ minStart, maxEnd }, null, 2));
  } else {
    minStart = JSON.parse(readFileSync(sliceMetaFile, 'utf8')).minStart;
  }
  // Shift cut coordinates into local slice coordinates
  job.cuts = job.cuts.map((c) => ({ ...c, start: +(c.start - minStart).toFixed(3), end: +(c.end - minStart).toFixed(3) }));
  if (typeof job.backdropSec === 'number') job.backdropSec = +(job.backdropSec - minStart).toFixed(3);
  srcPath = sliceFile;
}

const crossfade = Number(job.crossfade ?? 0.04);

// Step 2: Extract tight acrossfaded audio WAV (48kHz mono for polishVoice -> stereo loudnorm)
const rawAudioWav = path.join(clipDir, 'raw-audio.wav');
const asrWav = path.join(clipDir, 'asr-16k.wav');
{
  const fc = [];
  job.cuts.forEach((c, i) => {
    fc.push(`[0:a]atrim=start=${c.start}:end=${c.end},asetpts=PTS-STARTPTS[a${i}];`);
  });
  let cur = '[a0]';
  for (let i = 1; i < job.cuts.length; i++) {
    const nxt = i < job.cuts.length - 1 ? `[m${i}]` : '[aout]';
    fc.push(`${cur}[a${i}]acrossfade=d=${crossfade}:c1=tri:c2=tri${nxt};`);
    cur = nxt;
  }
  const filterComplex = fc.join('').replace(/;$/, '');
  const mapOut = job.cuts.length > 1 ? '[aout]' : '[a0]';
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', srcPath, '-filter_complex', filterComplex, '-map', mapOut, '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', rawAudioWav], { stdio: 'inherit' });
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', rawAudioWav, '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', asrWav], { stdio: 'inherit' });
}

// Step 3: Run Python YuNet face tracker & multi-layout editor
const editedMp4 = path.join(clipDir, 'edited.mp4');
const thumbFaceJpg = path.join(clipDir, 'thumb-face.jpg');
const lastFrameJpg = path.join(clipDir, 'last-frame.jpg');
const trackJobPath = path.join(clipDir, 'track-job.json');
writeFileSync(trackJobPath, JSON.stringify({
  src: srcPath,
  out_video: editedMp4,
  out_thumb: thumbFaceJpg,
  out_last_frame: lastFrameJpg,
  cuts: job.cuts,
  crossfade,
  backdropSec: job.backdropSec,
}, null, 2));

console.log('• running OpenCV YuNet face-tracking & multi-layout edit…');
const trackOut = execFileSync('python3', [path.join(ROOT, 'scripts', 'podcast_track_edit.py'), trackJobPath], { encoding: 'utf8' });
const trackInfo = JSON.parse(trackOut.trim().split('\n').pop());
console.log(`✓ tracked video → ${path.relative(ROOT, editedMp4)} (${trackInfo.duration}s, ${trackInfo.frames} frames)`);

// Step 4: Transcribe exact cut timeline with faster-whisper
console.log('• transcribing cut timeline via faster-whisper (base.en)…');
const pyAsr = `
import json, wave, numpy as np
from faster_whisper import WhisperModel
with wave.open(${JSON.stringify(asrWav)}, "rb") as w:
    pcm = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
model = WhisperModel("base.en", device="cpu", compute_type="int8")
segs, _ = model.transcribe(pcm, word_timestamps=True, beam_size=5)
words = []
for s in segs:
    for wd in (s.words or []):
        t = wd.word.strip()
        if t:
            words.append({"w": t, "s": round(float(wd.start), 3), "e": round(float(wd.end), 3)})
print(json.dumps(words))
`;
const rawWordsJson = execFileSync('python3', ['-c', pyAsr], { encoding: 'utf8' });
let words = JSON.parse(rawWordsJson.trim().split('\n').pop());

// Optional deterministic display word overrides (fixes ASR slips like "you see" -> "easy", "dispower" -> "disempower")
const overrides = job.wordFixes || [];
if (overrides.length) {
  for (const fix of overrides) {
    const idx = words.findIndex((w) => w && Math.abs(w.s - fix.at) < 0.25 && (!fix.match || w.w.toLowerCase().includes(fix.match.toLowerCase())));
    if (idx >= 0) {
      if (fix.drop) words[idx] = null;
      else if (fix.replace) words[idx].w = fix.replace;
    }
  }
  words = words.filter(Boolean);
}

// Merge Whisper-split currency/decimal/hyphen tokens (e.g. "$" + "3,500", "3" + ".5", "P" + "-" + "256")
const mergedWords = [];
for (const tok of words) {
  const prev = mergedWords[mergedWords.length - 1];
  if (
    prev
    && tok.s - prev.e < 0.25
    && (/^\$$/.test(prev.w) || /^[,.:/%?-]$/.test(tok.w) || /[-$]$/.test(prev.w) || /^[.,]\d/.test(tok.w))
  ) {
    prev.w += tok.w;
    prev.e = Math.max(prev.e, tok.e);
  } else {
    mergedWords.push({ ...tok });
  }
}
words = mergedWords;

const hiRegex = new RegExp(job.highlightRegex || '\\b(kill|claude|commandments|large|small|fraction|humanity|three-fourths|one-half|half|okay|verbatim|disempower|chunks|million|billion|hacked|breached|ban|security|ai|nvidia|apple)\\b', 'i');
words = words.map((w) => (hiRegex.test(w.w) ? { ...w, hi: true } : w));

// Compute cumulative segments timing on the edited timeline
let cum = 0;
const segments = job.cuts.map((c, i) => {
  const trimL = i > 0 ? crossfade * 0.5 : 0;
  const trimR = i < job.cuts.length - 1 ? crossfade * 0.5 : 0;
  const dur = Math.max(0.2, (c.end - c.start) - trimL - trimR);
  const seg = {
    from: +cum.toFixed(2),
    to: +(cum + dur).toFixed(2),
    mode: c.modeTag || (c.layout === 'split-2' ? 'split-2' : c.layout === 'evidence' ? 'evidence' : 'solo'),
    speaker: c.speaker || job.defaultSpeaker || 'Host',
    ...(c.label ? { label: c.label } : {}),
  };
  cum += dur;
  return seg;
});

const clipDur = +trackInfo.duration.toFixed(2);
const outroDur = Number(job.outroDuration ?? 2.4);
const deck = {
  schemaVersion: 5,
  id,
  title: job.title,
  channelHandle: job.channelHandle || '@TechDecoded30s',
  showTitle: job.showTitle,
  episodeLabel: job.episodeLabel || '',
  sourceUrl: job.sourceUrl,
  license: job.license || '',
  accent: job.accent || 'amber',
  clipVideo: `clips/${id}/edited.mp4`,
  clipDuration: clipDur,
  duration: +(clipDur + outroDur).toFixed(2),
  lastFrameImage: `clips/${id}/last-frame.jpg`,
  hookTop: job.hookTop,
  hookHeadline: job.hookHeadline,
  hookHighlight: job.hookHighlight || '',
  hookDuration: Number(job.hookDuration ?? 3.8),
  ctaQuestion: job.ctaQuestion || 'WHAT DO YOU THINK?! 🤯',
  ctaPrompt: job.ctaPrompt || 'Drop your take in the comments 👇',
  thumbnail: {
    ...job.thumbnail,
    sceneImage: existsSync(thumbFaceJpg) ? `clips/${id}/thumb-face.jpg` : undefined,
  },
  segments,
  ...(job.callouts ? { callouts: job.callouts } : {}),
  words,
};

const deckPath = path.join(ROOT, 'decks', `${id}.json`);
const errs = await validateDeck(deck);
if (errs.length) {
  console.error('✗ Deck validation failed:\n ', errs.join('\n  '));
  process.exit(1);
}
writeFileSync(deckPath, JSON.stringify(deck, null, 2));
console.log(`✓ wrote validated deck → ${path.relative(ROOT, deckPath)} (${words.length} synced words, ${deck.duration}s)`);

const snd = writeSoundtrack(deck, null);
console.log(`✓ audio mastered → ${path.relative(ROOT, snd.file)} (${describe(snd)})`);

if (!process.argv.includes('--no-render')) {
  const outMp4 = arg('--out', path.join(ROOT, 'out', `${id}.mp4`));
  const outThumb = arg('--thumb', path.join(ROOT, 'out', `${id}-thumb.jpg`));
  const r = spawnSync('node', [path.join(ROOT, 'scripts', 'render-reel.mjs'), '--deck', deckPath, '--out', outMp4, '--thumb', outThumb], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status || 1);
}
