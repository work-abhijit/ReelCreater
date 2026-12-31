// Procedural 48 kHz stereo SFX generator for the Crisp Sky-White educational videos.
// Matches the tactile pop/whoosh/sparkle/chime feel of the reference video — 100% deterministic, zero external assets.
// Lives ONLY on feat/light-educational-theme — main / live production is completely untouched.

export const SR = 48000;

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function addSample(bufL, bufR, i, v, pan = 0) {
  if (i < 0 || i >= bufL.length) return;
  const gL = Math.cos(((pan + 1) * Math.PI) / 4);
  const gR = Math.sin(((pan + 1) * Math.PI) / 4);
  bufL[i] += v * gL;
  bufR[i] += v * gR;
}

/** Crisp bubbly UI pop on headline/icon entrance. */
function putPop(L, R, t0, amp = 0.28, fStart = 540, fEnd = 190, dur = 0.14, pan = 0) {
  const n = Math.floor(dur * SR);
  const s0 = Math.floor(t0 * SR);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const p = i / n;
    const freq = fStart * Math.pow(fEnd / fStart, p);
    ph += (2 * Math.PI * freq) / SR;
    const env = Math.sin(Math.min(1, p * 8) * Math.PI * 0.5) * Math.pow(1 - p, 2.4);
    addSample(L, R, s0 + i, Math.sin(ph) * env * amp, pan);
  }
}

/** Silky filtered air whoosh on beat transitions & moving trails. */
function putWhoosh(L, R, t0, amp = 0.14, dur = 0.34, seed = 42, panDir = 1) {
  const n = Math.floor(dur * SR);
  const s0 = Math.floor(t0 * SR);
  const rnd = seededRand(seed);
  let y1 = 0, y2 = 0;
  for (let i = 0; i < n; i++) {
    const p = i / n;
    const env = Math.sin(p * Math.PI) ** 1.7;
    const cutoff = 0.03 + 0.28 * Math.sin(p * Math.PI);
    const x = rnd() * 2 - 1;
    y1 += cutoff * (x - y1);
    y2 += cutoff * (y1 - y2);
    const hp = y1 - y2;
    const pan = (p * 2 - 1) * 0.55 * panDir;
    addSample(L, R, s0 + i, hp * env * amp * 2.8, pan);
  }
}

/** Soft sparkle chime burst for highlighted headline phrases. */
function putSparkle(L, R, t0, amp = 0.14, notes = [1318.5, 1760, 2093, 2637]) {
  notes.forEach((freq, idx) => {
    const delay = idx * 0.045;
    const dur = 0.36;
    const n = Math.floor(dur * SR);
    const s0 = Math.floor((t0 + delay) * SR);
    const pan = -0.35 + (idx / Math.max(1, notes.length - 1)) * 0.7;
    for (let i = 0; i < n; i++) {
      const p = i / n;
      const env = Math.min(1, p * 40) * Math.pow(1 - p, 3.0);
      const t = i / SR;
      const v = (Math.sin(2 * Math.PI * freq * t) + 0.25 * Math.sin(4 * Math.PI * freq * t)) * env * amp;
      addSample(L, R, s0 + i, v, pan);
    }
  });
}

/** Warm sub-bass thud on key reveals / impact moments. */
function putThud(L, R, t0, amp = 0.22, dur = 0.26) {
  const n = Math.floor(dur * SR);
  const s0 = Math.floor(t0 * SR);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const p = i / n;
    const freq = 115 * Math.pow(44 / 115, p);
    ph += (2 * Math.PI * freq) / SR;
    const env = Math.min(1, p * 25) * Math.pow(1 - p, 2.5);
    addSample(L, R, s0 + i, Math.sin(ph) * env * amp, 0);
  }
}

/** Bright positive resolution ding for final checkmark beat. */
function putDing(L, R, t0, amp = 0.2) {
  const freqs = [523.25, 659.25, 783.99, 1046.5];
  freqs.forEach((freq, idx) => {
    const dur = 0.75;
    const n = Math.floor(dur * SR);
    const s0 = Math.floor((t0 + idx * 0.055) * SR);
    for (let i = 0; i < n; i++) {
      const p = i / n;
      const t = i / SR;
      const env = Math.min(1, p * 35) * Math.pow(1 - p, 2.6);
      addSample(L, R, s0 + i, Math.sin(2 * Math.PI * freq * t) * env * amp * 0.7, (idx - 1.5) * 0.2);
    }
  });
}

/** Subtle glowing energy trail hum (like the green scooter path shimmer in the reference). */
function putTrail(L, R, t0, dur = 2.4, amp = 0.045) {
  const n = Math.floor(dur * SR);
  const s0 = Math.floor(t0 * SR);
  for (let i = 0; i < n; i++) {
    const p = i / n;
    const t = i / SR;
    const env = Math.sin(p * Math.PI);
    const mod = 0.65 + 0.35 * Math.sin(2 * Math.PI * 5.5 * t);
    const v = (Math.sin(2 * Math.PI * 392 * t) * 0.55 + Math.sin(2 * Math.PI * 587.33 * t) * 0.45) * env * mod * amp;
    addSample(L, R, s0 + i, v, Math.sin(p * Math.PI * 2) * 0.35);
  }
}

/** Soft modern daylight ambient pad so pauses feel alive without competing with Swara's voice. */
function putSoftPad(L, R, totalSec) {
  const n = L.length;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const fadeIn = Math.min(1, t / 0.6);
    const fadeOut = Math.min(1, (totalSec - t) / 0.9);
    const env = fadeIn * fadeOut * 0.018;
    // Gentle shift from curious Cmaj7 -> uplifting G6 halfway through
    const f1 = t < totalSec * 0.6 ? 261.63 : 196.0;
    const f2 = t < totalSec * 0.6 ? 329.63 : 246.94;
    const f3 = t < totalSec * 0.6 ? 392.0 : 293.66;
    const v = (Math.sin(2 * Math.PI * f1 * t) + Math.sin(2 * Math.PI * f2 * t) * 0.7 + Math.sin(2 * Math.PI * f3 * t) * 0.5) * env;
    L[i] += v;
    R[i] += v * 0.96;
  }
}

/** Build raw stereo Float32Array SFX + gentle daylight ambient pad synced to beat transitions. */
export function buildEduSfxSamples(totalSec, beatFractions = [0, 0.22, 0.44, 0.66, 0.84]) {
  const samples = Math.ceil(totalSec * SR);
  const L = new Float32Array(samples);
  const R = new Float32Array(samples);

  putSoftPad(L, R, totalSec);

  beatFractions.forEach((frac, idx) => {
    const t = frac * totalSec;
    if (idx === 0) {
      putThud(L, R, 0.02, 0.28, 0.28);
      putPop(L, R, 0.05, 0.30, 680, 210, 0.13, 0);
      putWhoosh(L, R, 0.12, 0.18, 0.28, 11, 1);
      putSparkle(L, R, 0.22, 0.10);
    } else if (idx === beatFractions.length - 1) {
      putWhoosh(L, R, Math.max(0, t - 0.10), 0.17, 0.26, 100 + idx, 1);
      putDing(L, R, t + 0.04, 0.20);
      putSparkle(L, R, t + 0.14, 0.09, [1567.98, 2093, 2637]);
    } else {
      putWhoosh(L, R, Math.max(0, t - 0.10), 0.17, 0.24, 20 + idx * 17, idx % 2 === 0 ? 1 : -1);
      putPop(L, R, t + 0.03, 0.25, 540 + idx * 35, 195, 0.12, idx % 2 === 0 ? -0.15 : 0.15);
      putSparkle(L, R, t + 0.12, 0.08);
      if (idx === beatFractions.length - 2) {
        putThud(L, R, t + 0.05, 0.20);
        putTrail(L, R, t + 0.20, Math.min(2.0, totalSec * 0.12), 0.045);
      }
    }
  });

  return { L, R };
}

/** Build a complete stereo 48 kHz 16-bit PCM WAV buffer synced to the beat transitions. */
export function buildEduSfxWav(totalSec, beatFractions = [0, 0.22, 0.44, 0.66, 0.84]) {
  const { L, R } = buildEduSfxSamples(totalSec, beatFractions);
  const samples = L.length;

  let peak = 0;
  for (let i = 0; i < samples; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const scale = peak > 0.78 ? 0.78 / peak : 1;

  const buf = Buffer.alloc(44 + samples * 4);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + samples * 4, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(samples * 4, 40);

  let off = 44;
  for (let i = 0; i < samples; i++) {
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(L[i] * scale * 32767))), off);
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(R[i] * scale * 32767))), off + 2);
    off += 4;
  }
  return buf;
}

/** Tactile mechanical UI tap / keyboard click for CTA typing & button press. */
function putClick(L, R, t0, amp = 0.2, freq = 1450) {
  const dur = 0.032;
  const n = Math.floor(dur * SR);
  const s0 = Math.floor(t0 * SR);
  for (let i = 0; i < n; i++) {
    const p = i / n;
    const t = i / SR;
    const env = Math.min(1, p * 45) * Math.pow(1 - p, 4.2);
    const v = (Math.sin(2 * Math.PI * freq * t) + 0.55 * Math.sin(2 * Math.PI * freq * 2.1 * t)) * env * amp;
    addSample(L, R, s0 + i, v, 0);
  }
}

/** Clean two-tone digital radar/telemetry ping for warning & anemometer cards. */
function putAlertPing(L, R, t0, amp = 0.16) {
  [987.77, 1318.5].forEach((freq, idx) => {
    const dur = 0.18;
    const n = Math.floor(dur * SR);
    const s0 = Math.floor((t0 + idx * 0.11) * SR);
    for (let i = 0; i < n; i++) {
      const p = i / n;
      const t = i / SR;
      const env = Math.min(1, p * 40) * Math.pow(1 - p, 2.8);
      addSample(L, R, s0 + i, Math.sin(2 * Math.PI * freq * t) * env * amp, idx === 0 ? -0.15 : 0.15);
    }
  });
}

/** Smooth X-ray cyan CAD holographic scan shimmer sweep. */
function putScanSweep(L, R, t0, dur = 1.1, amp = 0.09) {
  const n = Math.floor(dur * SR);
  const s0 = Math.floor(t0 * SR);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const p = i / n;
    const freq = 260 + 520 * Math.sin(p * Math.PI);
    ph += (2 * Math.PI * freq) / SR;
    const env = Math.sin(p * Math.PI) ** 1.4;
    addSample(L, R, s0 + i, Math.sin(ph) * env * amp, (p * 2 - 1) * 0.4);
  }
}

/** Subtle rhythmic documentary tension sub-pulse + airy pad beneath narration without masking speech clarity. */
function putDocPulseBed(L, R, totalSec) {
  const n = L.length;
  const bpm = 112;
  const beatHz = bpm / 60;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const fadeIn = Math.min(1, t / 0.35);
    const fadeOut = Math.min(1, Math.max(0, (totalSec - t) / 0.55));
    const phase = (t * beatHz) % 1;
    const pulseEnv = Math.exp(-phase * 7.5);
    const subPulse = Math.sin(2 * Math.PI * 65.4 * t) * pulseEnv * 0.032;
    const warmHarm = (Math.sin(2 * Math.PI * 196.0 * t) * 0.65 + Math.sin(2 * Math.PI * 293.66 * t) * 0.45 + Math.sin(2 * Math.PI * 349.23 * t) * 0.25) * 0.012;
    const v = (subPulse + warmHarm) * fadeIn * fadeOut;
    L[i] += v;
    R[i] += v * 0.96;
  }
}

/** Build stereo 48 kHz documentary SFX & ambient bed tailored to EditorialDocBeat metadata. */
export function buildDocSfxSamples(totalSec, beats = []) {
  const samples = Math.ceil(totalSec * SR);
  const L = new Float32Array(samples);
  const R = new Float32Array(samples);

  putDocPulseBed(L, R, totalSec);

  let t = 0;
  beats.forEach((b, idx) => {
    const dur = Math.max(1, Number(b?.duration || 5));
    const cue = b?.sfx || (b?.mode === 'cta-cube' ? 'click' : 'whoosh');
    if (idx > 0) {
      putWhoosh(L, R, Math.max(0, t - 0.14), 0.19, 0.24, 30 + idx * 13, idx % 2 ? 1 : -1);
    }
    if (cue === 'thud') {
      putThud(L, R, t + 0.04, 0.26, 0.28);
      putSparkle(L, R, t + dur * 0.36, 0.07);
    } else if (cue === 'scan') {
      putPop(L, R, t + 0.05, 0.2, 620, 260, 0.12);
      putScanSweep(L, R, t + dur * 0.18, Math.min(1.4, dur * 0.35), 0.09);
    } else if (cue === 'alert') {
      putPop(L, R, t + 0.04, 0.2, 540, 220, 0.11);
      putAlertPing(L, R, t + dur * 0.42, 0.16);
    } else if (cue === 'click') {
      // Tactile typing clicks matching "bridge" + high send tap + resolution ding
      for (let k = 0; k < 6; k++) {
        putClick(L, R, t + dur * (0.24 + k * 0.055), 0.22, 1320 + k * 65);
      }
      putClick(L, R, t + dur * 0.65, 0.28, 1950);
      putDing(L, R, t + dur * 0.68, 0.16);
    } else {
      putPop(L, R, t + 0.04, 0.22, 580, 210, 0.12);
      putTrail(L, R, t + 0.18, Math.min(2.2, dur * 0.45), 0.04);
    }
    t += dur;
  });

  return { L, R };
}

/** Metallic steel-cable tension resonance hum for elevator & mechanical cutaways. */
function putCableHum(L, R, t0, dur = 2.0, amp = 0.08) {
  const n = Math.floor(dur * SR);
  const s0 = Math.floor(t0 * SR);
  for (let i = 0; i < n; i++) {
    const p = i / n;
    const t = i / SR;
    const env = Math.min(1, p * 8) * Math.sin(Math.min(1, p) * Math.PI);
    const vib = 1 + 0.015 * Math.sin(2 * Math.PI * 6 * t);
    const v =
      (Math.sin(2 * Math.PI * 96 * vib * t) * 0.55 +
        Math.sin(2 * Math.PI * 192 * vib * t) * 0.3 +
        Math.sin(2 * Math.PI * 288 * vib * t) * 0.15) *
      env *
      amp;
    addSample(L, R, s0 + i, v, -0.15);
  }
}

/** Heavy metallic iron brake-jaw slam + high-Q steel screech on rail clamp. */
function putBrakeClamp(L, R, t0, amp = 0.24) {
  putThud(L, R, t0, amp * 1.15, 0.24);
  const dur = 0.42;
  const n = Math.floor(dur * SR);
  const s0 = Math.floor(t0 * SR);
  const rnd = seededRand(907);
  for (let i = 0; i < n; i++) {
    const p = i / n;
    const t = i / SR;
    const env = Math.min(1, p * 35) * Math.pow(1 - p, 2.2);
    const clang = Math.sin(2 * Math.PI * 1680 * t) * 0.45 + Math.sin(2 * Math.PI * 2460 * t) * 0.35;
    const spark = (rnd() * 2 - 1) * Math.sin(2 * Math.PI * 3200 * t) * 0.22;
    addSample(L, R, s0 + i, (clang + spark) * env * amp, 0.2);
  }
}

/** Heavy mechanical collision thud + spring recoil punch. */
function putImpactThud(L, R, t0, amp = 0.30, dur = 0.34) {
  putThud(L, R, t0, amp, dur);
  const n = Math.floor(0.2 * SR);
  const s0 = Math.floor(t0 * SR);
  const rnd = seededRand(311);
  for (let i = 0; i < n; i++) {
    const p = i / n;
    const env = Math.pow(1 - p, 3.2);
    addSample(L, R, s0 + i, (rnd() * 2 - 1) * 0.14 * amp * env, 0);
  }
}

/**
 * Tactile 48 kHz stereo Foley SFX for BreakoutShort 3D cutaway decks:
 * triggers beat-aligned mechanical cues (cable hum, brake-jaw clamp, impact thud, camera whooshes)
 * plus subtle sub-cuts every 1.5-2.0s so every scene cut feels physical on phone speakers.
 */
export function buildCutawayFoleySamples(totalSec, beats = []) {
  const samples = Math.ceil(totalSec * SR);
  const L = new Float32Array(samples);
  const R = new Float32Array(samples);

  // Subtle dark obsidian room tone pulse
  for (let i = 0; i < samples; i++) {
    const t = i / SR;
    const fadeIn = Math.min(1, t / 0.25);
    const fadeOut = Math.min(1, Math.max(0, (totalSec - t) / 0.25));
    const sub = Math.sin(2 * Math.PI * 58 * t) * 0.012 + Math.sin(2 * Math.PI * 116 * t) * 0.006;
    const v = sub * fadeIn * fadeOut;
    L[i] += v;
    R[i] += v;
  }

  let nextCutMark = 1.65;
  beats.forEach((b, idx) => {
    const t0 = Number(b?.from ?? 0);
    const t1 = Number(b?.to ?? Math.min(totalSec, t0 + 5));
    const cue = b?.sfxCue || (idx === 1 ? 'cable-hum' : idx === 2 ? 'brake-clamp' : idx >= 3 ? 'thud' : 'whoosh');

    if (idx === 0) {
      putWhoosh(L, R, 0.02, 0.22, 0.30, 17, 1);
      putCableHum(L, R, 0.15, Math.min(2.2, t1 - t0), 0.055);
    } else {
      putWhoosh(L, R, Math.max(0, t0 - 0.08), 0.20, 0.26, 41 + idx * 19, idx % 2 ? 1 : -1);
    }

    if (cue === 'cable-hum') {
      putCableHum(L, R, t0 + 0.12, Math.max(1.2, (t1 - t0) * 0.78), 0.09);
      putPop(L, R, t0 + 1.65, 0.18, 620, 260, 0.11, 0.1);
    } else if (cue === 'brake-clamp') {
      putCableHum(L, R, t0 + 0.1, 1.4, 0.07);
      putBrakeClamp(L, R, Math.min(t1 - 0.45, t0 + (t1 - t0) * 0.42), 0.26);
    } else if (cue === 'thud' || cue === 'slam') {
      putImpactThud(L, R, Math.min(t1 - 0.4, t0 + (t1 - t0) * 0.50), 0.30);
    } else if (cue === 'scan') {
      putScanSweep(L, R, t0 + 0.15, Math.min(1.3, t1 - t0), 0.09);
    }

    while (nextCutMark < t1 - 0.35) {
      if (nextCutMark - t0 > 0.75) {
        putWhoosh(L, R, nextCutMark, 0.14, 0.20, Math.round(nextCutMark * 31) + 9, idx % 2 ? -1 : 1);
        putClick(L, R, nextCutMark + 0.05, 0.12, 1280);
      }
      nextCutMark += 1.75;
    }
  });

  // Seamless tail whoosh wrapping back into 0.0s loop
  putWhoosh(L, R, Math.max(0, totalSec - 0.32), 0.16, 0.28, 881, -1);

  return { L, R };
}

