#!/usr/bin/env node
// Voiceover: neural TTS reads each beat's subtitles with Devanagari tech/Hinglish normalization.
// Per beat it writes the narration WAV (48 kHz mono, dead silence >0.15s trimmed) and per-word timestamps
// in voice/<id>.json, which drive the karaoke subtitles and stretch beats whose narration runs long.
//
// Engines:
//   sarvam  Sarvam AI TTS (Bulbul): used automatically when SARVAM_API_KEY is set (falls back to edge on error).
//   azure   Azure AI Speech: used automatically when AZURE_SPEECH_KEY + AZURE_SPEECH_REGION are set.
//   edge    (default free) Edge Read Aloud via msedge-tts (hi-IN-MadhurNeural @ +4%): no key, no account.
//   fake    offline placeholder "speech" for pipeline tests: never publish
//
//   node scripts/make-voice.mjs decks/x.json [--engine sarvam|azure|edge|fake] [--voice hi-IN-SwaraNeural] [--no-fallback]
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { beatEntries, isStoryDeck, leadOf, words } from '../src/timing.mjs';
import { readWav, wavBytes } from '../src/audio.mjs';
import { LEXICON_VERSION, normalizeForTTS, tokenSpanCounts } from '../src/pronunciation.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SR = 48000;
export const DEFAULT_VOICE = 'hi-IN-SwaraNeural';
export const EDGE_VOICES = ['hi-IN-SwaraNeural', 'hi-IN-MadhurNeural'];
export function pickEdgeVoice(deck) {
  const txt = `${deck?.id || ''} ${deck?.thumbnail?.kicker || ''} ${deck?.thumbnail?.headline || ''}`.toLowerCase();
  // Profile #4 (Madhur Punchy) for cyber/scam/banking/outage/urgent topics; Profile #5 (Swara Storyteller) for everyday explainers
  if (/\b(upi|bank|scam|fraud|outage|down|crash|hack|deepfake|sim|esim|otp|passkey|aadhaar|wifi|lock|alert|breaker|cibil|autopay|toll)\b/.test(txt)) {
    return 'hi-IN-MadhurNeural';
  }
  return 'hi-IN-SwaraNeural';
}
export const DEFAULT_SARVAM_MODEL = 'bulbul:v4-flash';
const defaultSarvamSpeaker = (model) => (model.startsWith('bulbul:v4') ? 'shubh_enhi_ads' : 'shubh');
const SYNTH_VERSION = 11; // bump when synth/silence-trim/lexicon/voice-rotation changes so cached clips regenerate
const RATES = [4, 7, 10]; // natural conversational Indian Hinglish pace without robotic rushing
const STORY_RATES = [7, 10, 14]; // punchy 2026 Shorts retention cadence with crisp pauses

// Per-beat delivery contour: [rate %, pitch %, volume %] added on top of the beat's base rate.
export const STYLE = {
  hook: (i, n) => (i === 0 ? [-2, 0, 4]
    : i === n - 1 ? [-4, -2, 10]
    : [2 + 4 * i, 1 + 2 * i, 6 + 3 * i]),
  stack: () => [0, 0, 0],
  grid: (i) => [2 * i, 2 * i, 4 * i],
  cascade: (i) => [3 * i, 2 * i, 5 * i],
  impact: (i) => (i === 0 ? [-2, -2, 10] : [-4, -2, 12]),
  fix: (i, n) => (i === n - 1 ? [-2, 3, 10] : [0, 1, 4]),
  close: (i, n) => (i === n - 1 ? [4, 4, 12] : i === 0 ? [0, 2, 4] : [2, 2, 6]),
  storyHook: () => [3, 0, 6],
  storyMid: () => [3, 0, 4],
  storyEnd: () => [2, 0, 6],
};
const styleOf = (k, subs, lastKey = '') => {
  if (k === 'b0') return subs.map((_, i) => STYLE.storyHook(i, subs.length));
  if (lastKey && k === lastKey) return subs.map((_, i) => STYLE.storyEnd(i, subs.length));
  if (/^b\d+$/.test(k)) return subs.map((_, i) => STYLE.storyMid(i, subs.length));
  return subs.map((_, i) => (STYLE[k] || STYLE.stack)(i, subs.length));
};
const sgn = (x) => `${x >= 0 ? '+' : ''}${x}%`;

export const voiceFile = (id) => path.join(root, 'voice', `${id}.json`);
/** The voice made earlier for this deck, or null. A --fake placeholder is only returned when allowFake is set. */
export function loadVoice(id, { allowFake = false } = {}) {
  const f = voiceFile(id);
  const v = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
  return v && (!v.fake || allowFake) ? v : null;
}

const xml = (s) => s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
const endPunct = (s) => (/[.!?।…]["'”’)]*$/u.test(s.trim()) ? s.trim() : `${s.trim()}.`);
const ssml = (lines, voice, rate, breaks = true) =>
  `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${voice.slice(0, 5)}"><voice name="${voice}">` +
  lines.map(({ text, style: [r, p, v] = [0, 0, 0] }) => `<prosody rate="${sgn(rate + r)}" pitch="${sgn(p)}" volume="${sgn(v)}">${xml(breaks ? text : endPunct(text))}</prosody>`)
    .join(breaks ? ' <break time="150ms"/> ' : ' ') + '</voice></speak>';
const sentences = (line) => line.trim().split(/(?<=[.!?।…])\s+/u).filter(Boolean);

// ---------- dead silence trimmer (>0.15s at start and end) ----------
/** Trim leading/trailing silence longer than `maxSilenceSec` down to `keepPadSec`, shifting `bounds` accordingly. */
export function trimSilence(pcm, sr, bounds = [], { maxSilenceSec = 0.15, keepPadSec = 0.04, threshDb = -42 } = {}) {
  const n = pcm.length;
  if (!n) return { pcm, bounds };
  const thr = Math.pow(10, threshDb / 20);
  const win = Math.max(1, Math.round(sr * 0.01)); // 10 ms frame
  let first = -1, last = -1;
  for (let i = 0; i < n; i += win) {
    let ss = 0;
    const end = Math.min(n, i + win);
    for (let j = i; j < end; j++) ss += pcm[j] * pcm[j];
    const rms = Math.sqrt(ss / (end - i));
    if (rms > thr) {
      if (first < 0) first = i;
      last = end;
    }
  }
  if (first < 0) return { pcm, bounds }; // all silent: leave untouched
  const maxS = Math.round(maxSilenceSec * sr);
  const padS = Math.round(keepPadSec * sr);
  const startCut = first > maxS ? first - padS : 0;
  const endCut = n - last > maxS ? Math.min(n, last + padS) : n;
  const out = pcm.slice(startCut, endCut);
  // 5 ms fade-in / fade-out to prevent edge clicks after trimming
  const fade = Math.min(Math.round(sr * 0.005), out.length >> 1);
  for (let i = 0; i < fade; i++) {
    out[i] *= i / fade;
    out[out.length - 1 - i] *= i / fade;
  }
  const shift = startCut / sr;
  const outDur = out.length / sr;
  const shifted = bounds.map((b) => {
    const t = Math.max(0, Math.min(outDur, b.t - shift));
    const d = Math.max(0.01, Math.min(outDur - t, b.d));
    return { ...b, t, d };
  });
  return { pcm: out, bounds: shifted };
}

// ---------- word alignment: narrator's word boundaries -> display subtitle words ----------
const norm = (s) => (String(s).toLowerCase().match(/[\p{L}\p{N}\p{M}]/gu) || []).join('');
/** bounds: [{ t, d, text }] in speech order. Returns { lines: [[t per word]], end } with gaps interpolated. */
export function alignWords(subs, bounds) {
  const toks = subs.flatMap((s, li) => words(s).map((w) => ({ li, n: norm(w), t: null })));
  let p = 0;
  for (const tk of toks) {
    if (!tk.n) continue;
    for (let q = p; q < Math.min(bounds.length, p + 8); q++) {
      const b = norm(bounds[q].text);
      if (b && (tk.n.startsWith(b) || b.startsWith(tk.n))) { tk.t = bounds[q].t; p = q + 1; break; }
    }
  }
  const known = toks.map((x, i) => [i, x.t]).filter(([, t]) => t != null);
  const end = bounds.length ? Math.max(...bounds.map((b) => b.t + b.d)) : 0;
  toks.forEach((x, i) => {
    if (x.t != null) return;
    const prev = [...known].reverse().find(([j]) => j < i), next = known.find(([j]) => j > i);
    x.t = prev && next ? prev[1] + ((next[1] - prev[1]) * (i - prev[0])) / (next[0] - prev[0])
      : prev ? Math.min(end, prev[1] + 0.25 * (i - prev[0])) : next ? Math.max(0, next[1] - 0.25 * (next[0] - i)) : (end * i) / toks.length;
  });
  for (let i = 1; i < toks.length; i++) toks[i].t = Math.max(toks[i].t, toks[i - 1].t);
  return { lines: subs.map((_, li) => toks.filter((x) => x.li === li).map((x) => +x.t.toFixed(3))), end };
}

/** Align spoken word boundaries (including cross-script Devanagari voiceSubs) onto display tokens. */
function mapSpokenToDisplayLines(origSubs, spokenSubs, bounds, hasVoiceSubs = false) {
  const hasLineIds = bounds.length > 0 && bounds.every((b) => typeof b.li === 'number');
  if (hasVoiceSubs && hasLineIds) {
    const end = Math.max(...bounds.map((b) => b.t + b.d));
    const lines = origSubs.map((origLine, li) => {
      const ws = words(origLine);
      const lb = bounds.filter((b) => b.li === li);
      if (!ws.length) return [];
      if (!lb.length) return ws.map(() => 0);
      if (lb.length === ws.length) return lb.map((b) => +b.t.toFixed(3));
      const t0 = lb[0].t;
      const t1 = Math.max(t0 + 0.08, lb.at(-1).t + lb.at(-1).d * 0.65);
      const weights = ws.map((w) => Math.max(1, [...w].length + 1));
      const sum = weights.reduce((a, b) => a + b, 0);
      let acc = 0;
      return ws.map((_, wi) => {
        const t = t0 + (acc / sum) * (t1 - t0);
        acc += weights[wi];
        return +t.toFixed(3);
      });
    });
    return { lines, end };
  }
  const aligned = alignWords(spokenSubs, bounds);
  const lines = origSubs.map((origLine, li) => {
    const spans = tokenSpanCounts(origLine);
    const spokenTs = aligned.lines[li] || [];
    let cursor = 0;
    const out = [];
    for (const span of spans) {
      out.push(spokenTs[Math.min(cursor, Math.max(0, spokenTs.length - 1))] ?? (out.at(-1) ?? 0));
      cursor += span;
    }
    return out;
  });
  return { lines, end: aligned.end };
}

/** Estimate evenly distributed word boundaries across active audio duration (used for REST TTS without word events). */
function estimateBounds(spokenLine, dur, li = 0) {
  const ws = words(spokenLine);
  if (!ws.length) return [];
  const weights = ws.map((w) => Math.max(1, [...w].length + 1));
  const totalW = weights.reduce((a, b) => a + b, 0);
  let t = 0;
  return ws.map((text, i) => {
    const d = (weights[i] / totalW) * Math.max(0.1, dur);
    const item = { t, d, text, li };
    t += d;
    return item;
  });
}

// ---------- Sarvam AI TTS (Bulbul) ----------
async function sarvamSynth(text, { model, speaker, pace }) {
  const apiKey = process.env.SARVAM_API_KEY;
  const res = await fetch('https://api.sarvam.ai/text-to-speech', {
    method: 'POST',
    headers: { 'api-subscription-key': apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      language_code: 'hi-IN',
      model,
      speaker,
      speech_sample_rate: SR,
      pace: Math.max(0.5, Math.min(2.0, +pace.toFixed(2))),
      enable_preprocessing: true,
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`Sarvam TTS HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  const b64 = data?.audios?.[0];
  if (!b64) throw new Error('Sarvam TTS returned empty audios[]');
  const bytes = Uint8Array.from(Buffer.from(b64, 'base64'));
  const rawPcm = readWav(bytes, SR);
  const trimmed = trimSilence(rawPcm, SR);
  return { pcm: trimmed.pcm, bounds: estimateBounds(text, trimmed.pcm.length / SR) };
}

async function sarvamBeat(spokenSubs, rate, styles, model, speaker) {
  const LINE_GAP = 0.14, SENT_GAP = 0.24, parts = [], bounds = [];
  let t = 0;
  for (const [li, line] of spokenSubs.entries()) {
    const ss = sentences(line);
    const [rPct] = styles[li] || [0, 0, 0];
    const pace = Math.max(0.75, Math.min(1.4, 1 + (rate + rPct) / 100));
    for (const [si, text] of ss.entries()) {
      const r = await sarvamSynth(endPunct(text), { model, speaker, pace });
      for (const x of r.bounds) bounds.push({ ...x, t: t + x.t, li });
      const gap = si < ss.length - 1 ? SENT_GAP : LINE_GAP;
      parts.push([r.pcm, gap]);
      t += r.pcm.length / SR + gap;
    }
  }
  const pcm = new Float32Array(Math.round(t * SR));
  let o = 0;
  for (const [p, gap] of parts) { pcm.set(p, o); o += p.length + Math.round(gap * SR); }
  return trimSilence(pcm, SR, bounds);
}

// ---------- Azure Speech ----------
let sdk;
async function azureSynth(text) {
  sdk ??= (await import('microsoft-cognitiveservices-speech-sdk')).default;
  const cfg = sdk.SpeechConfig.fromSubscription(process.env.AZURE_SPEECH_KEY, process.env.AZURE_SPEECH_REGION);
  cfg.speechSynthesisOutputFormat = sdk.SpeechSynthesisOutputFormat.Riff48Khz16BitMonoPcm;
  cfg.setProperty(sdk.PropertyId.SpeechServiceResponse_RequestWordBoundary, 'true');
  const syn = new sdk.SpeechSynthesizer(cfg, null);
  const bounds = [];
  syn.wordBoundary = (_, e) => { if (e.boundaryType === sdk.SpeechSynthesisBoundaryType.Word) bounds.push({ t: e.audioOffset / 1e7, d: e.duration / 1e7, text: e.text }); };
  try {
    const res = await new Promise((ok, bad) => syn.speakSsmlAsync(text, ok, bad));
    if (res.reason !== sdk.ResultReason.SynthesizingAudioCompleted) throw new Error(res.errorDetails || `synthesis did not complete (reason ${res.reason})`);
    const bytes = new Uint8Array(res.audioData);
    const isRiff = String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF';
    const raw = isRiff ? readWav(bytes, SR) : Float32Array.from(new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >> 1), (x) => x / 32768);
    return trimSilence(raw, SR, bounds);
  } finally { syn.close(); }
}

// ---------- Edge Read Aloud (msedge-tts): free default ----------
export function ffmpegBin() {
  const dir = path.join(root, 'node_modules', '@remotion');
  for (const d of existsSync(dir) ? readdirSync(dir).filter((x) => x.startsWith('compositor-')) : []) {
    for (const exe of ['ffmpeg.exe', 'ffmpeg']) if (existsSync(path.join(dir, d, exe))) return path.join(dir, d, exe);
  }
  return 'ffmpeg';
}
let edgeMod;
async function edgeSynth(text, voice) {
  edgeMod ??= await import('msedge-tts');
  const { MsEdgeTTS, OUTPUT_FORMAT } = edgeMod;
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'reel-tts-'));
  try {
    for (let attempt = 1; ; attempt++) {
      const tts = new MsEdgeTTS();
      try {
        await tts.setMetadata(voice, OUTPUT_FORMAT.WEBM_24KHZ_16BIT_MONO_OPUS, { wordBoundaryEnabled: true });
        const { audioFilePath, metadataFilePath } = await tts.rawToFile(tmp, text);
        const meta = metadataFilePath && existsSync(metadataFilePath) ? JSON.parse(readFileSync(metadataFilePath, 'utf8')).Metadata || [] : [];
        const bounds = meta.filter((m) => m.Type === 'WordBoundary').map((m) => ({ t: m.Data.Offset / 1e7, d: m.Data.Duration / 1e7, text: m.Data.text?.Text ?? '' }));
        if (!bounds.length) throw new Error('no word timings came back');
        const wav = path.join(tmp, 'clip.wav');
        const r = spawnSync(ffmpegBin(), ['-y', '-loglevel', 'error', '-i', audioFilePath, '-ac', '1', '-ar', String(SR), '-c:a', 'pcm_s16le', wav]);
        if (r.status !== 0) throw new Error(`ffmpeg could not decode the voice: ${String(r.stderr || r.error).slice(-200)}`);
        return { pcm: readWav(readFileSync(wav), SR), bounds };
      } catch (e) {
        if (attempt >= 3) throw new Error(`Edge TTS failed after 3 tries: ${e.message || e}`);
        await new Promise((ok) => setTimeout(ok, 1000 * 2 ** attempt));
      } finally { try { tts.close(); } catch {} }
    }
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

/** One beat via Edge: each sentence spoken separately, trimmed, joined with tight natural breathing pauses. */
async function edgeBeat(subs, voice, rate, styles, tight = false) {
  const LINE_GAP = tight ? 0.05 : 0.14;
  const SENT_GAP = tight ? 0.14 : 0.24;
  const maxSil = tight ? 0.10 : 0.15;
  const parts = [], bounds = [];
  let t = 0;
  for (const [li, line] of subs.entries()) {
    const ss = sentences(line);
    for (const [si, text] of ss.entries()) {
      const r = await edgeSynth(ssml([{ text, style: styles[li] }], voice, rate, false), voice);
      const last = r.bounds.at(-1);
      const a = Math.max(0, r.bounds[0].t - 0.03), b = Math.min(r.pcm.length / SR, last.t + last.d + 0.06);
      const slice = r.pcm.slice(Math.round(a * SR), Math.round(b * SR));
      const shifted = r.bounds.map((x) => ({ ...x, t: x.t - a }));
      const cleaned = trimSilence(slice, SR, shifted, { maxSilenceSec: maxSil, keepPadSec: 0.03 });
      for (const x of cleaned.bounds) bounds.push({ ...x, t: t + x.t, li });
      const gap = si < ss.length - 1 ? SENT_GAP : LINE_GAP;
      parts.push([cleaned.pcm, gap]);
      t += cleaned.pcm.length / SR + gap;
    }
  }
  const pcm = new Float32Array(Math.round(t * SR));
  let o = 0;
  for (const [p, gap] of parts) { pcm.set(p, o); o += p.length + Math.round(gap * SR); }
  return trimSilence(pcm, SR, bounds, { maxSilenceSec: maxSil, keepPadSec: 0.03 });
}

// ---------- offline placeholder: speech-shaped buzz ----------
function fakeSynth(subs, rate) {
  const k = 1 / (1 + rate / 100), bounds = [];
  let t = 0.08;
  subs.forEach((s, li) => {
    for (const w of words(s)) { const d = (0.09 + 0.06 * [...w].length) * k; bounds.push({ t, d, text: w, li }); t += d + 0.05 * k; }
    t += 0.22 * k;
    if (li === subs.length - 1) t += 0.1;
  });
  const pcm = new Float32Array(Math.ceil(t * SR));
  for (const [wi, b] of bounds.entries()) {
    const i0 = Math.round(b.t * SR), n = Math.round(b.d * SR), f0 = 118 + 14 * Math.sin(wi * 1.7);
    const form = [[650 + 250 * Math.sin(wi), 1], [1150 + 300 * Math.cos(wi * 1.3), 0.5], [2500, 0.18]];
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const x = i / n, env = Math.sin(Math.PI * x) ** 0.6 * (0.75 + 0.25 * Math.sin(2 * Math.PI * 4.5 * x * b.d));
      ph += (2 * Math.PI * f0 * (1 + 0.02 * Math.sin(2 * Math.PI * 5 * i / SR))) / SR;
      let s = 0;
      for (let h = 1; h * f0 < 4000; h++) { let a = 0; for (const [fc, g] of form) a += g / (1 + ((h * f0 - fc) / 90) ** 2); s += (a * Math.sin(h * ph)) / Math.sqrt(h); }
      pcm[i0 + i] += 0.12 * env * s;
    }
  }
  return trimSilence(pcm, SR, bounds);
}

const hasSarvam = () => !!process.env.SARVAM_API_KEY;
const hasAzure = () => !!(process.env.AZURE_SPEECH_KEY && process.env.AZURE_SPEECH_REGION);
export const defaultEngine = () => (hasSarvam() ? 'sarvam' : hasAzure() ? 'azure' : 'edge');

const DEFAULT_KOKORO_SCRATCH = '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/85023c7b-ccc3-4b8f-855b-f947d3fc73a6/scratch';
function resolveKokoroPaths() {
  const py = process.env.KOKORO_PYTHON || (existsSync(`${DEFAULT_KOKORO_SCRATCH}/venv_tts/bin/python`) ? `${DEFAULT_KOKORO_SCRATCH}/venv_tts/bin/python` : 'python3');
  const model = process.env.KOKORO_MODEL || `${DEFAULT_KOKORO_SCRATCH}/kokoro/kokoro-v1.0.int8.onnx`;
  const voices = process.env.KOKORO_VOICES || `${DEFAULT_KOKORO_SCRATCH}/kokoro/voices-v1.0.bin`;
  return { py, model, voices };
}

function startKokoroWorker() {
  const { py, model, voices } = resolveKokoroPaths();
  if (!existsSync(model) || !existsSync(voices)) {
    throw new Error(`Kokoro ONNX model not found at ${model}`);
  }
  const pyLoop = `
import sys, json, soundfile as sf
from kokoro_onnx import Kokoro
k = Kokoro(sys.argv[1], sys.argv[2])
print("READY", flush=True)
for line in sys.stdin:
    line = line.strip()
    if not line: continue
    req = json.loads(line)
    if req.get("quit"): break
    samples, sr = k.create(req["text"], voice=req["voice"], speed=float(req["speed"]), lang="hi")
    sf.write(req["out"], samples, sr)
    print(json.dumps({"ok": True}), flush=True)
`;
  const proc = spawnSync ? null : null;
  let child = null;
  const ready = (async () => {
    const { spawn } = await import('node:child_process');
    child = spawn(py, ['-u', '-c', pyLoop, model, voices], { stdio: ['pipe', 'pipe', 'pipe'] });
    await new Promise((resolve, reject) => {
      let buf = '';
      const onData = (d) => {
        buf += d.toString();
        if (buf.includes('READY')) {
          child.stdout.off('data', onData);
          resolve();
        }
      };
      child.stdout.on('data', onData);
      child.stderr.on('data', (d) => { if (!child.killed && String(d).includes('Error')) buf += d; });
      child.once('error', reject);
      child.once('exit', (c) => reject(new Error(`Kokoro worker exited ${c}: ${buf}`)));
    });
  })();
  const synthOne = async (text, kokoroVoice, speed, outWav) => {
    await ready;
    await new Promise((resolve, reject) => {
      let buf = '';
      const onData = (d) => {
        buf += d.toString();
        if (buf.includes('\n')) {
          child.stdout.off('data', onData);
          resolve();
        }
      };
      child.stdout.on('data', onData);
      child.once('error', reject);
      child.stdin.write(JSON.stringify({ text, voice: kokoroVoice, speed, out: outWav }) + '\n');
    });
  };
  const close = () => {
    try { child?.stdin?.write('{"quit":true}\n'); child?.stdin?.end(); } catch {}
    try { child?.kill(); } catch {}
  };
  return { synthOne, close };
}

async function kokoroBeat(worker, spokenSubs, kokoroVoice = 'hf_beta', rate = 8) {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'reel-kokoro-'));
  try {
    const LINE_GAP = 0.12;
    const SENT_GAP = 0.22;
    const parts = [];
    const bounds = [];
    let t = 0;
    const speed = Math.max(0.85, Math.min(1.25, 1.0 + rate / 100));
    for (const [li, line] of spokenSubs.entries()) {
      const ss = sentences(line);
      for (const [si, text] of ss.entries()) {
        const raw24 = path.join(tmp, `l${li}_s${si}_24.wav`);
        const raw48 = path.join(tmp, `l${li}_s${si}_48.wav`);
        await worker.synthOne(endPunct(text), kokoroVoice, speed, raw24);
        spawnSync(ffmpegBin(), ['-y', '-loglevel', 'error', '-i', raw24, '-ac', '1', '-ar', String(SR), '-c:a', 'pcm_s16le', raw48]);
        const clipped = trimSilence(readWav(readFileSync(raw48), SR), SR);
        const dur = clipped.pcm.length / SR;
        for (const x of estimateBounds(text, dur, li)) bounds.push({ ...x, t: t + x.t });
        const gap = si < ss.length - 1 ? SENT_GAP : LINE_GAP;
        parts.push([clipped.pcm, gap]);
        t += dur + gap;
      }
    }
    const pcm = new Float32Array(Math.round(t * SR));
    let o = 0;
    for (const [p, gap] of parts) {
      pcm.set(p, o);
      o += p.length + Math.round(gap * SR);
    }
    return trimSilence(pcm, SR, bounds);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** Synthesize (or reuse) every beat of a deck. Writes public/voice/<id>/<beat>.wav + voice/<id>.json. */
export async function makeVoice(deck, {
  engine = defaultEngine(),
  fake = engine === 'fake',
  voice = process.env.TTS_VOICE || process.env.AZURE_TTS_VOICE || (engine === 'kokoro' ? 'hf_beta' : engine === 'edge' ? pickEdgeVoice(deck) : DEFAULT_VOICE),
  sarvamModel = process.env.SARVAM_MODEL || DEFAULT_SARVAM_MODEL,
  sarvamSpeaker = process.env.SARVAM_SPEAKER || defaultSarvamSpeaker(process.env.SARVAM_MODEL || DEFAULT_SARVAM_MODEL),
  allowFallback = true,
  log = console.log,
} = {}) {
  if (fake) engine = 'fake';
  if (!['sarvam', 'edge', 'azure', 'kokoro', 'fake'].includes(engine)) throw new Error(`unknown voice engine "${engine}" (sarvam, azure, kokoro, edge or fake)`);
  if (engine === 'sarvam' && !hasSarvam()) {
    if (!allowFallback) throw new Error('engine sarvam needs SARVAM_API_KEY');
    log('  ⚠ SARVAM_API_KEY not set; falling back to free Edge TTS');
    engine = 'edge';
  }
  if (engine === 'azure' && !hasAzure()) throw new Error('engine azure needs AZURE_SPEECH_KEY and AZURE_SPEECH_REGION');

  const voiceLabel = fake ? 'placeholder' : engine === 'sarvam' ? `${sarvamModel}:${sarvamSpeaker}` : voice;
  const prev = loadVoice(deck.id, { allowFake: true });
  const out = { voice: voiceLabel, engine, fake, beats: {} };
  const dir = path.join(root, 'public', 'voice', deck.id);
  mkdirSync(dir, { recursive: true });

  const entries = beatEntries(deck);
  const lastKey = entries.at(-1)?.[0] || '';
  const storyMode = isStoryDeck(deck);
  const tailPad = storyMode ? 0.25 : 0.45;
  const ratePool = storyMode ? STORY_RATES : RATES;
  const kokoroWorker = !fake && engine === 'kokoro' ? startKokoroWorker() : null;

  try {
  for (const [k, b] of entries) {
    const styles = styleOf(k, b.subs, lastKey);
    const hasVoiceSubs = Array.isArray(b.voiceSubs) && b.voiceSubs.length === b.subs.length;
    const spokenSource = hasVoiceSubs ? b.voiceSubs : b.subs;
    const spokenSubs = spokenSource.map(normalizeForTTS);
    const key = createHash('sha1').update(JSON.stringify([SYNTH_VERSION, LEXICON_VERSION, engine, voiceLabel, spokenSubs, b.subs, b.duration, styles])).digest('hex').slice(0, 12);
    const file = path.join(dir, `${k}.wav`), rel = path.relative(root, file).replaceAll('\\', '/');
    if (prev?.beats?.[k]?.key === key && existsSync(file)) { out.beats[k] = prev.beats[k]; log(`  ${k.padEnd(8)} reused`); continue; }
    const budget = b.duration - leadOf(k) - tailPad;
    let best = null;
    for (const rate of ratePool) {
      let synth;
      if (fake) synth = fakeSynth(spokenSubs, rate);
      else if (engine === 'kokoro') {
        synth = await kokoroBeat(kokoroWorker, spokenSubs, voice, rate);
      } else if (engine === 'sarvam') {
        try {
          synth = await sarvamBeat(spokenSubs, rate, styles, sarvamModel, sarvamSpeaker);
        } catch (e) {
          if (!allowFallback) throw e;
          log(`  ⚠ Sarvam TTS failed (${e.message}); falling back to free Edge TTS for remaining beats`);
          engine = 'edge';
          out.engine = 'edge';
          out.voice = voice;
          synth = await edgeBeat(spokenSubs, voice, rate, styles, storyMode);
        }
      } else if (engine === 'edge') {
        try {
          synth = await edgeBeat(spokenSubs, voice, rate, styles, storyMode);
        } catch (edgeErr) {
          const altVoice = EDGE_VOICES.find((v) => v !== voice);
          if (!allowFallback || !altVoice) throw edgeErr;
          log(`  ⚠ ${voice} failed on ${k} (${edgeErr.message.slice(0, 70)}); switching to ${altVoice}`);
          voice = altVoice;
          out.voice = altVoice;
          synth = await edgeBeat(spokenSubs, altVoice, rate, styles, storyMode);
        }
      } else {
        synth = await azureSynth(ssml(spokenSubs.map((text, i) => ({ text, style: styles[i] })), voice, rate));
      }
      const { pcm, bounds } = synth;
      if (!bounds.length) throw new Error(`${k}: no word timings came back from the voice`);
      const { lines, end } = mapSpokenToDisplayLines(b.subs, spokenSubs, bounds, hasVoiceSubs);
      const dur = Math.min(pcm.length / SR, end + 0.08);
      best = { pcm: pcm.subarray(0, Math.round(dur * SR)), dur: +dur.toFixed(3), rate, lines };
      if (dur <= budget) break;
    }
    writeFileSync(file, wavBytes(best.pcm, SR));
    out.beats[k] = { file: rel, dur: best.dur, rate: best.rate, key, lines: best.lines };
    const over = best.dur > budget ? `  (beat stretches ${b.duration}s → ${Math.ceil((leadOf(k) + best.dur + tailPad) * 10) / 10}s)` : '';
    log(`  ${k.padEnd(8)} ${best.dur.toFixed(2)} s at +${best.rate}%${over}`);
  }
  } finally {
    kokoroWorker?.close();
  }
  mkdirSync(path.dirname(voiceFile(deck.id)), { recursive: true });
  writeFileSync(voiceFile(deck.id), JSON.stringify(out, null, 1) + '\n');
  return out;
}

/** Load a voice's beat clips as Float32Arrays at `sr`, trimmed to their recorded duration. */
export function loadClips(voice, sr) {
  return Object.fromEntries(Object.entries(voice.beats).map(([k, v]) => [k, readWav(readFileSync(path.join(root, v.file)), sr).subarray(0, Math.round(v.dur * sr))]));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
  if (!file) { console.error('usage: node scripts/make-voice.mjs decks/<id>.json [--engine sarvam|azure|kokoro|edge|fake] [--voice name] [--no-fallback]'); process.exit(2); }
  const opt = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
  const deck = JSON.parse(readFileSync(file, 'utf8'));
  const engine = process.argv.includes('--fake') ? 'fake' : opt('--engine') || defaultEngine();
  const voice = opt('--voice') || process.env.TTS_VOICE || process.env.AZURE_TTS_VOICE || (engine === 'kokoro' ? 'hf_beta' : DEFAULT_VOICE);
  console.log(`• voice for ${deck.id}: ${engine === 'fake' ? 'FAKE placeholder (pipeline tests only)' : `${engine === 'sarvam' ? 'Sarvam Bulbul' : voice} via ${engine}`}`);
  try { await makeVoice(deck, { engine, voice, allowFallback: !process.argv.includes('--no-fallback') }); console.log(`✓ ${path.relative(process.cwd(), voiceFile(deck.id))}`); }
  catch (e) { console.error(`✗ ${e.message}`); process.exit(1); }
}
