#!/usr/bin/env node
// Optional Pexels 9:16 portrait B-roll fetcher (inspired by gyoridavid/short-video-maker).
// When PEXELS_API_KEY is set, downloads 1 portrait HD MP4 per beat into public/broll/<deck.id>/b<i>.mp4.
// When PEXELS_API_KEY is absent or fails, returns null entries so ViralShort falls back to kinetic motion graphics.
import { createWriteStream, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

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

export async function fetchBroll(deck, { apiKey = process.env.PEXELS_API_KEY, pixabayKey = process.env.PIXABAY_API_KEY } = {}) {
  const beats = Array.isArray(deck.beats) ? deck.beats : [];
  if ((!apiKey && !pixabayKey) || !beats.length) return beats.map(() => null);

  const outDir = path.join(ROOT, 'public', 'broll', deck.id);
  mkdirSync(outDir, { recursive: true });
  const results = [];

  for (let i = 0; i < beats.length; i++) {
    const rel = `broll/${deck.id}/b${i}.mp4`;
    const abs = path.join(ROOT, 'public', rel);
    if (existsSync(abs)) {
      results.push(rel);
      continue;
    }
    try {
      const q = encodeURIComponent(queryForBeat(beats[i], deck.id));
      let link = null;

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

      if (!link) { results.push(null); continue; }

      const vidRes = await fetch(link, { signal: AbortSignal.timeout(15000) });
      if (!vidRes.ok || !vidRes.body) { results.push(null); continue; }
      await pipeline(Readable.fromWeb(vidRes.body), createWriteStream(abs));
      results.push(rel);
    } catch {
      results.push(null);
    }
  }
  return results;
}
