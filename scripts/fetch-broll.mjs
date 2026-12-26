#!/usr/bin/env node
// Keyless + Stock 9:16 portrait B-roll fetcher (inspired by gyoridavid/short-video-maker).
// 1. Tries Pexels (PEXELS_API_KEY) -> Pixabay (PIXABAY_API_KEY) if configured.
// 2. Otherwise generates a zero-key 30fps procedural MP4 B-roll clip via ffmpeg (proc-b<i>.mp4).
import { execFileSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const PALETTES = {
  coral: ['#2A0714', '#991B1B', '#0F172A'],
  amber: ['#261404', '#B45309', '#090D16'],
  blue: ['#061A36', '#1D4ED8', '#090D16'],
  emerald: ['#042419', '#047857', '#090D16'],
  violet: ['#1E0B38', '#6D28D9', '#090D16'],
};

function queryForBeat(beat, deckId) {
  if (beat.brollQuery) return beat.brollQuery;
  const text = `${beat.badge || ''} ${beat.headlineTop || ''} ${beat.headlineBottom || ''} ${deckId || ''}`.toLowerCase();
  if (/upi|bank|pay|money|rupee|scam|otp|fraud/.test(text)) return 'smartphone payment finance';
  if (/ai|voice|robot|chatgpt|claude|llm/.test(text)) return 'artificial intelligence technology';
  if (/youtube|short|view|viral|video/.test(text)) return 'creator filming studio neon';
  if (/phone|battery|charge|mobile|whatsapp/.test(text)) return 'person using smartphone night';
  if (/server|cloud|outage|hack|cyber|security/.test(text)) return 'server room data center dark';
  return 'futuristic technology abstract dark';
}

function generateProceduralClip(absPath, durationSec, accent, index) {
  const [c0, c1, c2] = PALETTES[accent] || PALETTES.blue;
  const dur = Math.max(2, Math.ceil(durationSec + 0.5));
  const speed = (0.65 + (index % 3) * 0.25).toFixed(2);
  const filter = `gradients=s=540x960:r=30:d=${dur}:n=3:c0=${c0}:c1=${c1}:c2=${c2}:speed=${speed},hue=h='t*18',drawgrid=w=90:h=90:t=1:c=white@0.06`;
  execFileSync(
    'ffmpeg',
    ['-y', '-f', 'lavfi', '-i', filter, '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '24', '-pix_fmt', 'yuv420p', absPath],
    { stdio: 'ignore' },
  );
}

export async function fetchBroll(deck, { apiKey = process.env.PEXELS_API_KEY, pixabayKey = process.env.PIXABAY_API_KEY } = {}) {
  const beats = Array.isArray(deck.beats) ? deck.beats : [];
  if (!beats.length) return [];

  const outDir = path.join(ROOT, 'public', 'broll', deck.id);
  mkdirSync(outDir, { recursive: true });
  const results = [];

  for (let i = 0; i < beats.length; i++) {
    const stockRel = `broll/${deck.id}/b${i}.mp4`;
    const stockAbs = path.join(ROOT, 'public', stockRel);
    if (existsSync(stockAbs)) {
      results.push(stockRel);
      continue;
    }

    let link = null;
    try {
      const q = encodeURIComponent(queryForBeat(beats[i], deck.id));
      if (apiKey) {
        const res = await fetch(`https://api.pexels.com/videos/search?query=${q}&orientation=portrait&size=medium&per_page=3`, {
          headers: { Authorization: apiKey },
          signal: AbortSignal.timeout(8000),
        });
        if (res.ok) {
          const data = await res.json();
          const video = data.videos?.[i % Math.max(1, (data.videos?.length || 1))] || data.videos?.[0];
          const files = (video?.video_files || []).filter((f) => f.file_type === 'video/mp4');
          const pick = files.find((f) => f.height >= 720 && f.height <= 1920) || files[0];
          link = pick?.link || null;
        }
      }

      if (!link && pixabayKey) {
        const res = await fetch(`https://pixabay.com/api/videos/?key=${encodeURIComponent(pixabayKey)}&q=${q}&per_page=5`, {
          signal: AbortSignal.timeout(8000),
        });
        if (res.ok) {
          const data = await res.json();
          const hit = data.hits?.[i % Math.max(1, (data.hits?.length || 1))] || data.hits?.[0];
          link = hit?.videos?.medium?.url || hit?.videos?.small?.url || hit?.videos?.large?.url || null;
        }
      }

      if (link) {
        const vidRes = await fetch(link, { signal: AbortSignal.timeout(15000) });
        if (vidRes.ok && vidRes.body) {
          await pipeline(Readable.fromWeb(vidRes.body), createWriteStream(stockAbs));
          results.push(stockRel);
          continue;
        }
      }
    } catch {
      // fall through to keyless procedural B-roll
    }

    const procRel = `broll/${deck.id}/proc-b${i}.mp4`;
    const procAbs = path.join(ROOT, 'public', procRel);
    if (!existsSync(procAbs)) {
      try {
        generateProceduralClip(procAbs, beats[i].duration || 5, beats[i].accent || 'blue', i);
      } catch {
        results.push(null);
        continue;
      }
    }
    results.push(procRel);
  }
  return results;
}
