// Soundtrack: one deterministic function renders a deck's full audio, a music bed plus the UI sound cues.
// The studio plays it as a Web Audio buffer; the video render writes it to public/audio/<id>.wav. Both get the same mix.
//
// The music follows the reel's glow colour (the same fades the visuals use):
//   green = calm  -> Cmaj7 pad, light pulse
//   red   = failure -> Am7 pad, heartbeat kick and hats get loud
//   amber = suspense / question -> Fmaj7 pad
// It fades in over the first beat and out over the last 1.5 s; the kick drops out before the end.
import { beatList, beatEntries, beatTiming, sfxEvents, rng, leadOf, totalDuration, isStoryDeck } from './timing.mjs';
import { glowOpacities } from './engine.mjs';

// [freq, startOffset, dur, wave, vol, endFreq?]: oscillator with exponential pitch glide, 6 ms attack, exponential decay
export const SFX_RECIPES = {
  tick: [[1900, 0, 0.035, 'square', 0.05]],
  blip: [[520, 0, 0.06, 'square', 0.04, 300]],
  fail: [[260, 0, 0.24, 'sawtooth', 0.11, 80], [180, 0.02, 0.22, 'square', 0.04, 60]],
  chime: [[880, 0, 0.35, 'sine', 0.16], [1320, 0.08, 0.45, 'sine', 0.11]],
  pop: [[220, 0, 0.16, 'triangle', 0.22, 660], [1760, 0.02, 0.05, 'square', 0.03]],
  whoosh: [[320, 0, 0.16, 'sine', 0.08, 95], [640, 0, 0.12, 'triangle', 0.025, 190]],
};
// The recipes' relative levels suit a laptop on their own; over music the small ones need lifting.
const SFX_GAIN = { tick: 2.4, blip: 2.6, fail: 1.5, chime: 1.25, pop: 1.1, whoosh: 0.9 };

const TAU = 2 * Math.PI;
function bandLimited(type, phase, f, sr) { // additive, harmonics below Nyquist, so square/saw don't alias
  if (type === 'sine') return Math.sin(phase);
  const maxH = Math.max(1, Math.floor(sr / 2 / f));
  let s = 0;
  if (type === 'square') { for (let h = 1; h <= maxH; h += 2) s += Math.sin(h * phase) / h; return (4 / Math.PI) * s; }
  if (type === 'sawtooth') { for (let h = 1; h <= maxH; h++) s += ((h % 2 ? 1 : -1) * Math.sin(h * phase)) / h; return (2 / Math.PI) * s; }
  for (let h = 1, k = 0; h <= maxH; h += 2, k++) s += ((k % 2 ? -1 : 1) * Math.sin(h * phase)) / (h * h); // triangle
  return (8 / Math.PI ** 2) * s;
}

export function renderTones(tones, sr) {
  const len = Math.ceil(sr * (Math.max(...tones.map(([, at, dur]) => at + dur)) + 0.04));
  const buf = new Float32Array(len);
  for (const [f1, at, dur, type, vol, f2] of tones) {
    let phase = 0;
    const i0 = Math.round(at * sr), n = Math.round((dur + 0.03) * sr);
    for (let i = 0; i < n && i0 + i < len; i++) {
      const t = i / sr, p = Math.min(1, t / dur);
      const f = f2 ? f1 * Math.pow(f2 / f1, p) : f1;
      phase += (TAU * f) / sr;
      const g = t < 0.006 ? 0.0001 * Math.pow(vol / 0.0001, t / 0.006)
        : t < dur ? vol * Math.pow(0.0001 / vol, (t - 0.006) / (dur - 0.006)) : 0;
      buf[i0 + i] += bandLimited(type, phase, f, sr) * g * 0.55;
    }
  }
  return buf;
}

// ---------- music bed ----------
const BPM = 96, BEAT = 60 / BPM, EIGHTH = BEAT / 2;
const CHORDS = {                                       // bass root + four pad voices (Hz)
  green: { root: 65.41, pad: [130.81, 164.81, 196.0, 246.94] }, // Cmaj7
  red: { root: 55.0, pad: [110.0, 130.81, 164.81, 196.0] },     // Am7
  amber: { root: 87.31, pad: [130.81, 174.61, 220.0, 261.63] }, // Fmaj7
};
const MOODS = Object.keys(CHORDS);

const TABLE = 4096;
function table(amps) { // one cycle of a harmonic series, for cheap wavetable oscillators
  const t = new Float32Array(TABLE + 1);
  for (let i = 0; i <= TABLE; i++) { let s = 0; amps.forEach((a, h) => (s += a * Math.sin((TAU * (h + 1) * i) / TABLE))); t[i] = s; }
  return t;
}
const PAD = table([1, 0.42, 0.18, 0.08]);
const BASS = table([1, 0.6, 0.35, 0.18, 0.08]);        // harmonics so phone speakers still hear the bass line
const look = (tb, ph) => { const x = ph * TABLE, i = x | 0; return tb[i] + (tb[i + 1] - tb[i]) * (x - i); };

/** Absolute glow events for the whole deck: [[t, 'red'|'green'|'amber'], ...], the visuals' colour timeline. */
export function glowTimeline(deck) {
  let acc = 0;
  return beatList(deck).flatMap((b) => { const s = acc; acc += b.duration; return beatTiming(b.type, b).glow.map(([at, c]) => [s + at, c]); });
}

function renderBed(deck, sr, total) {
  const n = Math.round(total * sr), out = new Float32Array(n);
  const glow = glowTimeline(deck), noise = rng(7);
  const ph = { pad: MOODS.map(() => [0, 0, 0, 0, 0, 0, 0, 0]), bass: MOODS.map(() => 0), kick: 0 };
  let w = { red: 0, green: 0, amber: 0 }, hp = 0, prevN = 0;
  const BLOCK = 128;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (i % BLOCK === 0) w = glowOpacities(glow, t);   // mood weights, crossfaded like the background glow
    const tb = t % BEAT, t8 = t % EIGHTH, beatNo = Math.floor(t / BEAT);
    const tail = Math.min(1, Math.max(0, (total - t) / 1.5));                 // master fade-out
    const kickOn = Math.min(1, Math.max(0, (total - 2.2 - t) / 1.2));         // kick leaves before the end
    const energy = 0.35 + 0.65 * w.red;                                        // failure = louder heartbeat
    const kickLvl = energy * kickOn;
    const pump = 1 - 0.5 * kickLvl * Math.exp(-tb / 0.09);                    // sidechain duck on each kick

    let pad = 0, bass = 0;
    MOODS.forEach((m, k) => {
      const wk = w[m]; if (wk < 1e-4) return;
      const c = CHORDS[m], p = ph.pad[k];
      for (let v = 0; v < 4; v++) {
        for (let d = 0; d < 2; d++) {                                          // two detuned copies: chorus
          const f = c.pad[v] * (d ? 1.0035 : 0.9965);
          p[v * 2 + d] = (p[v * 2 + d] + f / sr) % 1;
          const swell = 0.75 + 0.25 * Math.sin(TAU * (0.07 + v * 0.031) * t + v);
          pad += look(PAD, p[v * 2 + d]) * swell * wk;
        }
      }
      ph.bass[k] = (ph.bass[k] + c.root / sr) % 1;
      bass += look(BASS, ph.bass[k]) * wk;
    });
    const pluck = Math.exp(-t8 / (0.12 + 0.12 * (1 - w.red)));               // 8th-note bass pulse, tighter when red

    // kick: pitch-dropping sine + short click so it reads on small speakers; accent on beat 1 of each bar
    const kf = 46 + 80 * Math.exp(-tb / 0.03);
    ph.kick = tb < 1 / sr ? 0 : (ph.kick + kf / sr) % 1;
    const accent = beatNo % 4 === 0 ? 1 : 0.8;
    const kick = (Math.sin(TAU * ph.kick) * Math.exp(-tb / 0.2) + (tb < 0.004 ? Math.sin(TAU * 1500 * tb) * (1 - tb / 0.004) * 0.6 : 0)) * accent;
    // hats on the off-beats: high-passed noise
    const nz = noise() * 2 - 1; hp = nz - prevN; prevN = nz;
    const off = t8 >= 0 && Math.floor(t / EIGHTH) % 2 === 1;
    const hat = off ? hp * Math.exp(-t8 / 0.028) : 0;
    const hatLvl = 0.25 + 0.75 * Math.max(w.red, w.amber * 0.6);

    out[i] = tail * (pad * 0.022 * pump + bass * 0.11 * pluck * pump + kick * 0.42 * kickLvl + hat * 0.05 * hatLvl);
  }
  return out;
}

// Mix levels (dBFS). Reels are heard on phone speakers at about -16 dBFS RMS overall; the reference measures -16.5.
export const LEVELS = {
  voice: -14,         // RMS while speaking
  bedAlone: -17,      // RMS of the bed when there is no voice (studio preview, no TTS key)
  bedUnderVoice: -22, // RMS of the bed in pauses when there is a voice (~-22 dB clear ambient floor)
  duck: -10,          // extra sidechain ducking while the narrator speaks (-32 dBFS under voice)
  cuePeak: -6,        // subtle UI transition cues so speech stays clear on phone speakers
};
export const db = (x) => Math.pow(10, x / 20);
export const rms = (a) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * a[i]; return Math.sqrt(s / Math.max(1, a.length)); };

/** RMS over only the "speaking" 20 ms blocks (within 30 dB of the loudest block). */
export function activeRms(a, sr) {
  const B = Math.round(sr * 0.02), bl = [];
  for (let i = 0; i + B <= a.length; i += B) bl.push(rms(a.subarray(i, i + B)));
  const top = Math.max(1e-9, ...bl), on = bl.filter((x) => x > top * db(-30));
  return Math.sqrt(on.reduce((s, x) => s + x * x, 0) / Math.max(1, on.length));
}

/** 0..1 "voice is speaking" envelope: 10 ms gate, 30 ms attack, 350 ms release. */
export function speechEnvelope(v, sr) {
  const B = Math.round(sr * 0.01), env = new Float32Array(v.length);
  const thr = activeRms(v, sr) * db(-24), up = 1 - Math.exp(-0.01 / 0.03), down = 1 - Math.exp(-0.01 / 0.35);
  let e = 0;
  for (let i = 0; i < v.length; i += B) {
    const g = rms(v.subarray(i, Math.min(v.length, i + B))) > thr ? 1 : 0;
    e += (g - e) * (g > e ? up : down);
    env.fill(e, i, Math.min(v.length, i + B));
  }
  return env;
}

/** Cue track alone (every sfxEvents cue), unscaled. */
function renderCues(deck, sr, n) {
  const out = new Float32Array(n);
  if (isStoryDeck(deck)) return out;
  const fx = Object.fromEntries(Object.entries(SFX_RECIPES).map(([k, r]) => [k, renderTones(r, sr)]));
  for (const [at, kind] of sfxEvents(deck)) {
    const s = fx[kind], i0 = Math.round(at * sr), g = SFX_GAIN[kind];
    for (let j = 0; j < s.length && i0 + j < n; j++) out[i0 + j] += s[j] * g;
  }
  return out;
}

/** Full soundtrack, mono Float32 at `sr`, soft-limited to 0.95. Deterministic: same input, same samples. */
export function renderSoundtrack(deck, sr = 48000, voice = null) {
  const total = totalDuration(deck);
  const n = Math.round(total * sr);
  if (isStoryDeck(deck)) {
    const mix = new Float32Array(n);
    if (voice) {
      const vG = db(LEVELS.voice) / activeRms(voice, sr);
      for (let i = 0; i < n; i++) mix[i] = 0.95 * Math.tanh(((voice[i] || 0) * vG) / 0.95);
    }
    return mix;
  }
  const bed = renderBed(deck, sr, total), cues = renderCues(deck, sr, n);
  const bedG = db(voice ? LEVELS.bedUnderVoice : LEVELS.bedAlone) / rms(bed);
  let cuePk = 0; for (let i = 0; i < n; i++) cuePk = Math.max(cuePk, Math.abs(cues[i]));
  const cueG = cuePk ? db(LEVELS.cuePeak) / cuePk : 0;
  const mix = new Float32Array(n);
  if (voice) {
    const env = speechEnvelope(voice, sr), vG = db(LEVELS.voice) / activeRms(voice, sr), duck = 1 - db(LEVELS.duck);
    for (let i = 0; i < n; i++) mix[i] = bed[i] * bedG * (1 - duck * env[i]) + cues[i] * cueG + (voice[i] || 0) * vG;
  } else {
    for (let i = 0; i < n; i++) mix[i] = bed[i] * bedG + cues[i] * cueG;
  }
  for (let i = 0; i < n; i++) mix[i] = 0.95 * Math.tanh(mix[i] / 0.95); // soft limiter, ceiling -0.4 dBFS
  return mix;
}

/** Put each beat's narration on the timeline: beat start + leadOf(beat). clips: { [beatKey]: Float32Array at sr }. */
export function placeVoice(deck, clips, sr) {
  const n = Math.round(totalDuration(deck) * sr), out = new Float32Array(n);
  let start = 0;
  for (const [k, b] of beatEntries(deck)) {
    const c = clips[k];
    if (c) { const i0 = Math.round((start + leadOf(k)) * sr); for (let j = 0; j < c.length && i0 + j < n; j++) out[i0 + j] += c[j]; }
    start += b.duration;
  }
  return out;
}

/** Parse a PCM WAV (16-bit int or 32-bit float, any channel count, mixed to mono) and resample linearly to `sr`. */
export function readWav(bytes, sr) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('not a WAV file');
  let o = 12, fmt = null, data = null;
  while (o + 8 <= v.byteLength) {
    const id = tag(o), len = v.getUint32(o + 4, true);
    if (id === 'fmt ') fmt = { format: v.getUint16(o + 8, true), ch: v.getUint16(o + 10, true), rate: v.getUint32(o + 12, true), bits: v.getUint16(o + 22, true) };
    if (id === 'data') { data = { at: o + 8, len: Math.min(len, v.byteLength - o - 8) }; break; }
    o += 8 + len + (len & 1);
  }
  if (!fmt || !data) throw new Error('WAV has no fmt/data chunk');
  const bps = fmt.bits / 8, frames = Math.floor(data.len / (bps * fmt.ch)), src = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let s = 0;
    for (let c = 0; c < fmt.ch; c++) {
      const p = data.at + (i * fmt.ch + c) * bps;
      s += fmt.format === 3 && fmt.bits === 32 ? v.getFloat32(p, true) : fmt.bits === 16 ? v.getInt16(p, true) / 32768 : 0;
    }
    src[i] = s / fmt.ch;
  }
  if (fmt.rate === sr) return src;
  const out = new Float32Array(Math.round((frames * sr) / fmt.rate)), k = fmt.rate / sr;
  for (let i = 0; i < out.length; i++) { const x = i * k, j = Math.floor(x), f = x - j; out[i] = (src[j] ?? 0) * (1 - f) + (src[j + 1] ?? src[j] ?? 0) * f; }
  return out;
}

/** 16-bit mono PCM WAV bytes (Uint8Array) for a Float32 signal. */
/** 16-bit PCM WAV. channels=2 writes the same signal to both sides: use it for anything Remotion plays, because
 *  Remotion upmixes a mono file with an equal-power pan law, which would drop the level 3 dB. */
export function wavBytes(samples, sr, channels = 1) {
  const n = samples.length, bytes = n * 2 * channels, buf = new ArrayBuffer(44 + bytes), v = new DataView(buf);
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, channels, true); v.setUint32(24, sr, true);
  v.setUint32(28, sr * 2 * channels, true); v.setUint16(32, 2 * channels, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, bytes, true);
  for (let i = 0; i < n; i++) {
    const q = Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767);
    for (let c = 0; c < channels; c++) v.setInt16(44 + (i * channels + c) * 2, q, true);
  }
  return new Uint8Array(buf);
}
