#!/usr/bin/env node
// Multi-tier 9:16 scene & B-roll resolver for ViralShort:
// 1. Pre-generated / committed 3D Pixar/cutaway beat scene images (beat.sceneImage or public/story-assets/<id>/s<i>.jpg|.png)
// 2. Live Gemini 3D Scene Image Generation (gemini-2.5-flash-image / imagen-3.0-generate-002) when GEMINI_API_KEY is available
// 3. Stock Portrait Video (Pexels / Pixabay) when PEXELS_API_KEY or PIXABAY_API_KEY is configured
// 4. Keyless procedural ffmpeg MP4 fallback (proc-b<i>.mp4) so renders never fail or go blank.
import { GoogleGenAI } from '@google/genai';
import { execFileSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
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
  if (/lift|elevator|car|brake|engine|fan|helicopter/.test(text)) return 'mechanical 3d engine gear technology';
  return 'futuristic technology abstract dark';
}

function scenePromptForBeat(beat, deck, i) {
  if (beat.scenePrompt) return beat.scenePrompt;
  const subject = `${beat.headlineTop || ''} ${beat.headlineBottom || ''} — ${(beat.subs || []).join(' ')}`.trim();
  return `3D Pixar and Unreal Engine stylized dramatic vertical 9:16 illustration showing: ${subject}. Expressive Indian character or mechanical X-ray cutaway, dramatic rim lighting, vivid saturated colors, clean cinematic composition with zero embedded text, zero watermarks, zero captions.`;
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

async function tryGeminiSceneImage(ai, prompt, outAbs) {
  const models = ['gemini-2.5-flash-image', 'gemini-2.0-flash-preview-image-generation'];
  for (const model of models) {
    try {
      const resp = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseModalities: ['IMAGE'],
          imageConfig: { aspectRatio: '9:16' },
        },
      });
      for (const cand of resp?.candidates || []) {
        for (const part of cand?.content?.parts || []) {
          const b64 = part?.inlineData?.data;
          if (b64) {
            writeFileSync(outAbs, Buffer.from(b64, 'base64'));
            return true;
          }
        }
      }
    } catch {
      // try next model
    }
  }
  try {
    const resp = await ai.models.generateImages({
      model: 'imagen-3.0-generate-002',
      prompt,
      config: { numberOfImages: 1, aspectRatio: '9:16', outputMimeType: 'image/jpeg' },
    });
    const b64 = resp?.generatedImages?.[0]?.image?.imageBytes;
    if (b64) {
      writeFileSync(outAbs, Buffer.from(b64, 'base64'));
      return true;
    }
  } catch {
    // ignore if Imagen billing unavailable on key
  }
  return false;
}

export async function fetchBroll(deck, {
  apiKey = process.env.PEXELS_API_KEY,
  pixabayKey = process.env.PIXABAY_API_KEY,
  geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY,
} = {}) {
  const beats = Array.isArray(deck.beats) ? deck.beats : [];
  if (!beats.length) return [];

  const sceneDir = path.join(ROOT, 'public', 'story-assets', deck.id);
  const brollDir = path.join(ROOT, 'public', 'broll', deck.id);
  mkdirSync(brollDir, { recursive: true });

  const ai = geminiKey ? new GoogleGenAI({ apiKey: geminiKey }) : null;
  let geminiBlocked = false;
  let geminiFailStreak = 0;
  const results = [];

  for (let i = 0; i < beats.length; i++) {
    const b = beats[i];
    if (b.sceneImage && existsSync(path.join(ROOT, 'public', b.sceneImage))) {
      results.push({ kind: 'image', src: b.sceneImage });
      continue;
    }
    const existingJpg = `story-assets/${deck.id}/s${i}.jpg`;
    const existingPng = `story-assets/${deck.id}/s${i}.png`;
    if (existsSync(path.join(ROOT, 'public', existingJpg))) {
      results.push({ kind: 'image', src: existingJpg });
      continue;
    }
    if (existsSync(path.join(ROOT, 'public', existingPng))) {
      results.push({ kind: 'image', src: existingPng });
      continue;
    }

    if (ai && !geminiBlocked && process.env.DISABLE_GEMINI_SCENES !== 'true') {
      mkdirSync(sceneDir, { recursive: true });
      const prompt = scenePromptForBeat(b, deck, i);
      const outAbs = path.join(ROOT, 'public', existingJpg);
      let ok = await tryGeminiSceneImage(ai, prompt, outAbs);
      if (!ok) {
        await new Promise((r) => setTimeout(r, 1500));
        ok = await tryGeminiSceneImage(ai, prompt, outAbs);
      }
      if (ok) {
        geminiFailStreak = 0;
        results.push({ kind: 'image', src: existingJpg });
        continue;
      }
      geminiFailStreak++;
      if (geminiFailStreak >= 2) geminiBlocked = true; // avoid burning latency if key lacks image tier or quota exhausted
    }

    const stockRel = `broll/${deck.id}/b${i}.mp4`;
    const stockAbs = path.join(ROOT, 'public', stockRel);
    if (existsSync(stockAbs)) {
      results.push({ kind: 'video', src: stockRel });
      continue;
    }

    let link = null;
    try {
      const q = encodeURIComponent(queryForBeat(b, deck.id));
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
          results.push({ kind: 'video', src: stockRel });
          continue;
        }
      }
    } catch {
      // fall through to procedural video
    }

    const procRel = `broll/${deck.id}/proc-b${i}.mp4`;
    const procAbs = path.join(ROOT, 'public', procRel);
    if (!existsSync(procAbs)) {
      try {
        generateProceduralClip(procAbs, b.duration || 5, b.accent || 'blue', i);
      } catch {
        results.push(null);
        continue;
      }
    }
    results.push({ kind: 'video', src: procRel });
  }
  return results;
}
