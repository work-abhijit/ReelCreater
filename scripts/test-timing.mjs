#!/usr/bin/env node
// Invariants of the shared timing/engine/audio code, checked on every deck: sound cues, glow fades, builder markup,
// karaoke word timing, and the soundtrack mix (levels, limiter, voice fitting and ducking).
import assert from 'node:assert/strict';
import { sfxEvents, totalDuration, beatTiming, BEAT_ORDER, GRID, subWindows, karaoke, words, fitToVoice, sanitizeStoryDeck, VOICE, leadOf } from '../src/timing.mjs';
import { renderSoundtrack, activeRms, placeVoice } from '../src/audio.mjs';
import { BUILD, glowOpacities, easeOut } from '../src/engine.mjs';
import { loadDecks } from './build-studio.mjs';
import { normalizeForTTS, tokenSpanCounts } from '../src/pronunciation.mjs';
import { trimSilence } from '../scripts/make-voice.mjs';

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log(`✓ ${name}`); };

ok('easeOut is clamped and monotonic', () => {
  assert.equal(easeOut(-1), 0); assert.equal(easeOut(2), 1);
  for (let p = 0; p < 1; p += 0.05) assert.ok(easeOut(p + 0.05) >= easeOut(p));
});

ok('glowOpacities: fades in from dark, cross-fades in 0.8 s, never leaves [0,1]', () => {
  const ev = [[0, 'red'], [5, 'amber'], [10, 'green']];
  assert.equal(glowOpacities(ev, 0).red, 0);
  assert.equal(glowOpacities(ev, 0.8).red, 1);
  const mid = glowOpacities(ev, 5.4);
  assert.ok(Math.abs(mid.red - 0.5) < 1e-9 && Math.abs(mid.amber - 0.5) < 1e-9);
  for (let t = 0; t < 12; t += 0.1) for (const v of Object.values(glowOpacities(ev, t))) assert.ok(v >= 0 && v <= 1);
});

import { readFile } from 'node:fs/promises';
import { isBreakoutShortDeck, isEditorialDocDeck, isLongFormDeck, isPodcastClipDeck, isStoryDeck, storyBeatFractions } from '../src/timing.mjs';
import { buildCutawayFoleySamples, buildDocSfxSamples, buildEduSfxSamples } from '../src/edu-sfx.mjs';

const loaded = await loadDecks();
const v1Loaded = loaded.filter(({ deck }) => !isStoryDeck(deck) && !isLongFormDeck(deck) && !isEditorialDocDeck(deck) && !isPodcastClipDeck(deck) && !isBreakoutShortDeck(deck));
const v1List = v1Loaded.length ? v1Loaded : [{ file: 'src/sample-deck.json', deck: JSON.parse(await readFile(new URL('../src/sample-deck.json', import.meta.url), 'utf8')) }];

for (const { file, deck } of v1List) {
  ok(`${deck.id}: sound cues sorted, inside the reel, same-kind gaps ≥ 60 ms`, () => {
    const ev = sfxEvents(deck), total = totalDuration(deck), last = {};
    assert.ok(ev.length > 20, `only ${ev.length} cues`);
    ev.forEach(([t, k], i) => {
      assert.ok(t >= 0 && t <= total, `${k} at ${t}s outside 0..${total}`);
      if (i) assert.ok(t >= ev[i - 1][0], 'unsorted');
      if (last[k] != null) assert.ok(t - last[k] >= 0.06 - 1e-9, `${k} repeated within 60 ms at ${t}`);
      last[k] = t;
    });
    for (const k of ['fail', 'chime', 'pop']) assert.ok(ev.some(([, x]) => x === k), `no ${k} cue`);
  });
  ok(`${deck.id}: every beat builds, timed attributes stay inside the beat`, () => {
    for (const k of BEAT_ORDER) {
      const b = deck.beats[k], html = BUILD[k](b, beatTiming(k, b));
      for (const m of html.matchAll(/data-(?:at|flip|heal|dim|cs)="([^"]+)"/g)) {
        assert.ok(+m[1] >= (k === 'hook' ? -0.5 : 0) && +m[1] < b.duration, `${k}: ${m[0]} outside 0..${b.duration}`);
      }
      const w = subWindows(b.subs, b.duration);
      assert.equal(w.at(-1).to.toFixed(6), b.duration.toFixed(6));
    }
  });
  ok(`${deck.id}: estimated karaoke words light in order, inside their own subtitle line`, () => {
    for (const k of BEAT_ORDER) {
      const b = deck.beats[k];
      for (const [i, win] of karaoke(b.subs, b.duration).entries()) {
        assert.equal(win.words.length, words(b.subs[i]).length);
        win.words.forEach((x, j) => {
          assert.ok(x.at >= win.from && x.at < win.to, `${k}[${i}] "${x.w}" at ${x.at} outside ${win.from}..${win.to}`);
          if (j) assert.ok(x.at > win.words[j - 1].at);
        });
      }
    }
  });
  void file;
}

const storySample = JSON.parse(await readFile(new URL('../src/sample-story-deck.json', import.meta.url), 'utf8'));
ok('StoryDeck v2: beat fractions, fitToVoice, and stereo edu-sfx synthesis stay synchronized', () => {
  const fracs = storyBeatFractions(storySample);
  assert.equal(fracs.length, storySample.beats.length);
  assert.equal(fracs[0], 0);
  const { L, R } = buildEduSfxSamples(totalDuration(storySample), fracs);
  assert.ok(L.length > 48000 * 15 && L.length === R.length);
  const fakeVoice = { beats: Object.fromEntries(storySample.beats.map((b, i) => [`b${i}`, { dur: 2.5, lines: b.subs.map((s) => words(s).map((_, j) => j * 0.2)) }])) };
  const fitted = fitToVoice(storySample, fakeVoice);
  assert.ok(totalDuration(fitted) < totalDuration(storySample), 'tight voice trims extra slack');
});

const dB = (x) => 20 * Math.log10(x);
const peakOf = (s) => s.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const rmsOf = (s) => Math.sqrt(s.reduce((a, v) => a + v * v, 0) / s.length);
const [{ deck: d0 }] = v1List;
const SR = 16000;

ok('soundtrack without voice: right length, loud enough for a phone, limiter keeps peaks under 0 dBFS', () => {
  const s = renderSoundtrack(d0, SR);
  assert.equal(s.length, Math.round(totalDuration(d0) * SR));
  assert.ok(peakOf(s) < 0.96, `peak ${dB(peakOf(s)).toFixed(1)} dBFS`);
  const r = dB(rmsOf(s));
  assert.ok(r > -20 && r < -13, `RMS ${r.toFixed(1)} dBFS outside -20..-13`);
  for (let i = 0; i + SR <= s.length; i += SR) assert.ok(dB(rmsOf(s.subarray(i, i + SR))) > -40, `silent second at ${i / SR}s`);
});

ok('soundtrack is deterministic (studio and MP4 hear the same samples)', () => {
  const a = renderSoundtrack(d0, SR), b = renderSoundtrack(d0, SR);
  assert.ok(a.every((v, i) => v === b[i]));
});

// A synthetic "voice": 1.4 s of 200 Hz buzz per beat, the hook's narration longer than its beat.
const voiceFor = (deck) => ({ beats: Object.fromEntries(BEAT_ORDER.map((k) => {
  const dur = k === 'hook' ? deck.beats.hook.duration + 1 : 1.4;
  const lines = deck.beats[k].subs.map((s, i, all) => words(s).map((_, j, ws) => ((i + j / ws.length) / all.length) * (dur - 0.2)));
  return [k, { dur, lines, samples: Float32Array.from({ length: Math.round(dur * SR) }, (_, n) => 0.3 * Math.sin((2 * Math.PI * 200 * n) / SR)) }];
})) });

ok('fitToVoice: long narration stretches its beat, dead air past the slack is cut, word times are attached', () => {
  const before = d0.beats.hook.duration, v = voiceFor(d0), f = fitToVoice(d0, v);
  for (const k of BEAT_ORDER) {
    const need = leadOf(k) + v.beats[k].dur + VOICE.tail;
    assert.ok(f.beats[k].duration >= need - 1e-9, `${k} shorter than its narration`);
    assert.ok(f.beats[k].duration <= Math.max(d0.beats[k].duration, need) && f.beats[k].duration <= need + VOICE.slack + 0.1 + 1e-9, `${k}: ${f.beats[k].duration}s keeps dead air`);
    assert.deepEqual(f.beats[k].voice.lines, v.beats[k].lines);
  }
  assert.ok(f.beats.hook.duration > d0.beats.hook.duration, 'the long hook stretches');
  assert.equal(d0.beats.hook.duration, before, 'input deck must not be modified');
  assert.equal(d0.beats.hook.voice, undefined, 'input deck must not be modified');
});

ok('choreography lands on the narration: crash, counter, headline, metrics, heal and CTA follow the spoken words', () => {
  const v = voiceFor(d0), f = fitToVoice(d0, v), at = (k, i, j = 0) => v.beats[k].lines[i].at(j) + leadOf(k);
  const H = beatTiming('hook', f.beats.hook);
  if (at('hook', 1) >= 0.8) assert.equal(H.flip(0).toFixed(3), at('hook', 1).toFixed(3), 'rows crash as the second line starts');
  assert.ok(H.punch >= H.flip(f.beats.hook.rows.length - 1), 'punchline after every crash');
  const G = beatTiming('grid', f.beats.grid), n = GRID.cols * GRID.rows;
  assert.deepEqual([...G.times].sort((a, b) => a - b), G.times, 'crash times sorted');
  const flips = Array.from({ length: n }, (_, i) => G.flip(i));
  assert.equal(new Set(flips).size, n, 'one crash time per pod');
  const sweep = Array.from({ length: n }, (_, i) => (i % GRID.cols) * GRID.rows + Math.floor(i / GRID.cols));
  assert.ok(flips.some((t, i) => flips.some((u, j) => (sweep[i] < sweep[j]) !== (t < u))), 'not a left-to-right sweep');
  const gaps = G.times.slice(1).map((t, i) => t - G.times[i]);
  assert.ok(gaps[0] > gaps.at(-1), 'the outbreak accelerates');
  const C = beatTiming('close', f.beats.close);
  assert.ok(Math.abs(C.cta - at('close', f.beats.close.subs.length - 1)) < 1e-3 || C.cta > at('close', f.beats.close.subs.length - 1), 'CTA with the last line');
  for (const k of BEAT_ORDER) { // every moment stays inside its beat, in the studio (no voice) and in the render (voice)
    for (const b of [d0.beats[k], f.beats[k]]) {
      const html = BUILD[k](b, beatTiming(k, b));
      for (const m of html.matchAll(/data-(?:at|flip|heal|dim|cs|pop)="([^"]+)"/g)) assert.ok(+m[1] >= (k === 'hook' ? -0.5 : 0) && +m[1] < b.duration, `${k}: ${m[0]} outside 0..${b.duration}`);
    }
  }
});

ok('impact: the headline pops when it is said and each metric counts up on its own line', () => {
  const b = { ...d0.beats.impact, duration: 8, subs: ['Isse kehte hain single point of failure.', 'Saade chaar ghante down.', 'Barah million users.', 'Aur aath million dollar gaye.'], headline: 'SINGLE POINT OF FAILURE' };
  const lines = b.subs.map((s, i) => words(s).map((_, j) => 0.3 + 1.8 * i + 0.25 * j));
  const T = beatTiming('impact', b, { lines });
  assert.equal(T.headline.toFixed(3), (lines[0][3] + VOICE.lead - 0.05).toFixed(3), 'on "single"');
  for (let i = 0; i < 3; i++) assert.equal(T.metric(i).toFixed(3), (lines[i + 1][0] + VOICE.lead).toFixed(3));
});

ok('karaoke follows the voice word timestamps when they match the subtitles', () => {
  const v = voiceFor(d0), b = fitToVoice(d0, v).beats.grid;
  const w = karaoke(b.subs, b.duration, v.beats.grid);
  assert.equal(w[0].words[0].at.toFixed(6), (v.beats.grid.lines[0][0] + VOICE.lead).toFixed(6));
  const bad = { lines: [[0]] };
  assert.deepEqual(karaoke(b.subs, b.duration, bad), karaoke(b.subs, b.duration));
});

ok('voice sits at -14 dBFS while speaking and the bed ducks under it', () => {
  const v = voiceFor(d0), f = fitToVoice(d0, v);
  const withV = renderSoundtrack(f, SR, placeVoice(f, Object.fromEntries(BEAT_ORDER.map((k) => [k, v.beats[k].samples])), SR));
  const noV = renderSoundtrack(f, SR);
  assert.ok(peakOf(withV) < 0.96);
  // inside the stack beat's narration the mix is voice-dominated; just after it the bed is back
  let t0 = 0; for (const k of BEAT_ORDER) { if (k === 'stack') break; t0 += f.beats[k].duration; }
  const a = Math.round((t0 + VOICE.lead + 0.4) * SR), seg = (s) => s.subarray(a, a + Math.round(0.6 * SR));
  const act = dB(activeRms(seg(withV), SR));
  assert.ok(act > -18 && act < -12, `voiced segment ${act.toFixed(1)} dBFS`);
  const diff = seg(withV).map((x, i) => x - seg(noV)[i]); // ≈ voice − ducking of the bed
  assert.ok(rmsOf(diff) > 0.05);
});

ok('end-of-reel A/V timeline drift stays under 40 ms with word-level voice timestamps', () => {
  const v = voiceFor(d0), f = fitToVoice(d0, v);
  const s = renderSoundtrack(f, SR, placeVoice(f, Object.fromEntries(BEAT_ORDER.map((k) => [k, v.beats[k].samples])), SR));
  const videoSec = totalDuration(f);
  const audioSec = s.length / SR;
  const driftMs = Math.abs(videoSec - audioSec) * 1000;
  assert.ok(driftMs < 40, `end-of-reel A/V drift ${driftMs.toFixed(2)} ms >= 40 ms`);
  // Every beat transition after hook carries a subtle whoosh cue aligned to beat start.
  const whooshes = sfxEvents(f).filter(([, k]) => k === 'whoosh');
  assert.equal(whooshes.length, BEAT_ORDER.length - 1, `expected ${BEAT_ORDER.length - 1} whoosh cues`);
});

ok('tech pronunciation lexicon maps tech & Hinglish terms to Devanagari accurately', () => {
  assert.match(normalizeForTTS('TLS down'), /टी एल एस/);
  assert.match(normalizeForTTS('BGP DNS outage'), /बी जी पी डी एन एस आउटेज/);
  assert.match(normalizeForTTS('API aur APIs'), /एपीआई.*एपीआईज़/);
  assert.match(normalizeForTTS('nodes faults checks'), /नोड्स फ़ॉल्ट्स चेक्स/);
  assert.match(normalizeForTTS('middleware failover database downtime latency cache'), /मिडलवेयर फेलओवर डेटाबेस डाउनटाइम लेटेंसी कैश/);
  assert.match(normalizeForTTS('sab band ho gaya'), /सब बंद हो गया/);
  assert.equal(normalizeForTTS('the server'), 'the सर्वर'); // never mangle English "the"
  assert.deepEqual(tokenSpanCounts('API aur BGP'), [1, 1, 3]);
});

ok('trimSilence removes dead silence >0.15s and shifts word bounds accurately', () => {
  const sr = 16000;
  const pcm = new Float32Array(sr * 2); // 0.5s silence + 1.0s tone + 0.5s silence
  for (let i = sr * 0.5; i < sr * 1.5; i++) pcm[i] = 0.25 * Math.sin((2 * Math.PI * 300 * i) / sr);
  const res = trimSilence(pcm, sr, [{ t: 0.5, d: 0.4, text: 'hello' }], { maxSilenceSec: 0.15, keepPadSec: 0.04 });
  assert.ok(res.pcm.length / sr < 1.15 && res.pcm.length / sr > 1.0, `trimmed len ${res.pcm.length / sr}s`);
  assert.ok(res.bounds[0].t <= 0.06, `shifted start ${res.bounds[0].t}s`);
});

ok('sanitizeStoryDeck fixes missing thumbnail highlight, x% meter prefix, missing subHi, and theme', () => {
  const raw = {
    schemaVersion: 2,
    id: 'test-sanitizer',
    thumbnail: { kicker: 'TEST', headline: 'Samaan Pehle Ready Kyun?', highlight: '10 MIN', stat: '90s', emoji: '⚡', accent: 'emerald' },
    beats: [
      { duration: 4.5, accent: 'blue', badge: 'HOOK', headlineTop: 'A', headlineBottom: 'B', hi: 'speed', subs: ['Speed 94% fast hai'], voiceSubs: ['स्पीड 94% फास्ट है'], visual: { kind: 'meter', emoji: '🔋', label: 'SAVE', metricPrefix: 'x', metricUnit: '% LESS', metricTo: 94 } },
    ],
  };
  const fixed = sanitizeStoryDeck(raw, { recentThemes: ['sky-grid'] });
  assert.ok(['midnight-pro', 'cream-grid', 'mint-grid'].includes(fixed.theme), `unexpected theme ${fixed.theme}`);
  assert.ok(fixed.thumbnail.headline.toLowerCase().includes(fixed.thumbnail.highlight.toLowerCase()), `highlight "${fixed.thumbnail.highlight}" not in headline`);
  assert.equal(fixed.beats[0].visual.metricPrefix, '');
  assert.ok(fixed.beats[0].subHi && fixed.beats[0].subHi.length > 0, 'subHi auto-filled');
});

const docSample = JSON.parse(await readFile(new URL('../src/sample-editorial-doc-deck.json', import.meta.url), 'utf8'));
ok('EditorialDocDeck v4: timing helpers and documentary Foley SFX track align cleanly', () => {
  assert.ok(isEditorialDocDeck(docSample));
  const dur = totalDuration(docSample);
  assert.ok(dur >= 30 && dur <= 180, `unexpected doc duration ${dur}s`);
  const { L, R } = buildDocSfxSamples(dur, docSample.beats);
  assert.equal(L.length, R.length);
  assert.equal(L.length, Math.ceil(dur * 48000));
});

const podSample = JSON.parse(await readFile(new URL('../src/sample-podcast-clip-deck.json', import.meta.url), 'utf8'));
ok('PodcastClipDeck v5: isPodcastClipDeck and totalDuration validate cleanly', () => {
  assert.ok(isPodcastClipDeck(podSample));
  assert.equal(totalDuration(podSample), podSample.duration);
});

const breakoutSample = JSON.parse(await readFile(new URL('../src/sample-breakout-deck.json', import.meta.url), 'utf8'));
ok('BreakoutShortDeck v6: isBreakoutShortDeck, beat boundaries, and totalDuration validate cleanly', () => {
  assert.ok(isBreakoutShortDeck(breakoutSample));
  const dur = totalDuration(breakoutSample);
  assert.ok(dur >= 12 && dur <= 35, `unexpected breakout duration ${dur}s`);
  assert.equal(breakoutSample.beats[0].from, 0);
  for (let i = 0; i < breakoutSample.beats.length; i++) {
    const b = breakoutSample.beats[i];
    assert.ok(b.to > b.from, `beat ${i} has to <= from`);
    if (i > 0) assert.ok(b.from >= breakoutSample.beats[i - 1].from);
  }
});
const liftDeckFoley = JSON.parse(await readFile(new URL('../decks/lift-fall-physics-3d.json', import.meta.url), 'utf8'));
const foleyA = buildCutawayFoleySamples(liftDeckFoley.duration, liftDeckFoley.beats);
const foleyB = buildCutawayFoleySamples(liftDeckFoley.duration, liftDeckFoley.beats);
let foleyPeak = 0;
for (let i = 0; i < foleyA.L.length; i++) {
  const a = Math.abs(foleyA.L[i]);
  if (a > foleyPeak) foleyPeak = a;
}
if (foleyA.L.length !== Math.round(liftDeckFoley.duration * 48000) || foleyA.R.length !== foleyA.L.length) {
  throw new Error('Cutaway foley length mismatch');
}
if (foleyPeak <= 0.01) {
  throw new Error('Cutaway foley amplitude unexpectedly silent');
}
if (foleyA.L[12000] !== foleyB.L[12000] || foleyA.R[48000] !== foleyB.R[48000]) {
  throw new Error('Cutaway foley is not deterministic');
}
n++;

console.log(`\n${n} checks passed`);


