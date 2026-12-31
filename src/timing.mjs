// Single source of truth for beat choreography.
// Imported by Remotion (src/Reel.tsx) and by scripts, AND inlined into reel-studio.html
// by scripts/build-studio.mjs (the `export` keywords are stripped there).
// All times are LOCAL seconds inside a beat of duration D.
//
// Choreography follows the narration: each beat's moments (rows crash, the counter lands, the headline pops, a metric
// counts up) are anchored to when its subtitle words are spoken, via cueKit(karaoke(...)). With a voiceover those are
// the narrator's real word times; without one (the studio preview) they are estimated, so both move the same way.
// Use beatTiming(type, beat) everywhere: it builds the cue kit and calls timing[type](D, cues, beat).

const mk = (D) => (f) => +(f * D).toFixed(3);
const r3 = (x) => +x.toFixed(3);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const norm = (s) => (String(s).toLowerCase().match(/[\p{L}\p{N}\p{M}]/gu) || []).join('');

export const BEAT_ORDER = ['hook', 'stack', 'grid', 'cascade', 'impact', 'fix', 'close'];
export const GRID = { cols: 6, rows: 3 };
export const RULES = { minTotal: 45, maxTotal: 55, maxCps: 17 };

/** Deterministic PRNG (mulberry32): same seed, same sequence, in the studio and in every render. */
export function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Order in which the grid's pods crash: a spreading outbreak from one "patient zero" pod, with jitter, so it reads as
 *  organic failure rather than a sweep. Returns rank[i] for each node i (row-major), 0 = first to crash. */
const SPREAD = (() => {
  const { cols, rows } = GRID, rand = rng(0x7e57), z = { c: 1, r: 1 };
  const score = Array.from({ length: cols * rows }, (_, i) => Math.hypot((i % cols) - z.c, Math.floor(i / cols) - z.r) + 1.7 * rand());
  const byScore = score.map((s, i) => [s, i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i);
  const rank = []; byScore.forEach((i, k) => (rank[i] = k));
  return rank;
})();

/** When each subtitle line / word is spoken, from a beat's karaoke windows (beat-local seconds).
 *  Negative indexes count from the end: line(-1) is the last line, word(i, -1) the last word of line i. */
export function cueKit(wins, D) {
  const n = wins.length, li = (i) => clamp(i < 0 ? n + i : i, 0, n - 1);
  const word = (i, k = 0) => { const w = wins[li(i)].words; return w.length ? w[clamp(k < 0 ? w.length + k : k, 0, w.length - 1)].at : wins[li(i)].from; };
  const flat = wins.flatMap((w, i) => w.words.map((x, k) => ({ i, k, at: x.at, n: norm(x.w) })));
  return {
    n, D, word,
    line: (i) => word(i, 0),
    count: (i) => wins[li(i)].words.length,
    /** about when line i finishes being spoken */
    end: (i) => { const j = li(i); return Math.min(word(j, -1) + 0.4, j + 1 < n ? word(j + 1, 0) : D); },
    /** words spoken after line i, in order: [{ i, k, at }] */
    after: (i) => flat.filter((x) => x.i > i),
    /** first word matching re (tested on its letters and digits, lower-cased) at or after line `from`: { i, k, at } or null */
    find: (re, from = 0) => flat.find((x) => x.i >= from && re.test(x.n)) || null,
    /** where `text` is spoken (its first words, punctuation and case ignored): { i, k, at } or null */
    phrase(text) {
      const t = String(text).trim().split(/\s+/).map(norm).filter(Boolean);
      for (const len of [t.length, 2]) {
        const want = t.slice(0, Math.min(len, t.length));
        for (let j = 0; want.length && j + want.length <= flat.length; j++) if (want.every((w, q) => flat[j + q].n === w)) return flat[j];
      }
      return null;
    },
  };
}

export const timing = {
  hook(D, C, b) {
    const T = mk(D), rows = b?.rows?.length ?? 3;
    const f0 = r3(clamp(C.line(1), 0.8, T(0.45)));                 // the crash starts as the narrator says it
    const punch = r3(clamp(C.line(-1), f0 + 0.3 * rows + 0.6, T(0.86))); // punchline lands with the last line
    const hit = C.find(/\d/, 1);                                      // the counter lands on the first spoken number
    const land = r3(clamp(hit ? hit.at + 0.35 : C.line(2) + 0.35, f0 + 0.8, punch - 0.15));
    return {
      row: (i) => r3(Math.min(-0.4 + 0.14 * i, f0 - 0.3)),        // rows already arriving on frame 0: no blank opening
      flip: (i) => r3(f0 + 0.3 * i),                                 // row flips to bad
      ctrAt: r3(f0 - 0.25), ctrStart: f0, ctrDur: r3(land - f0), ctrEase: 'in', // accelerating count, lands on the number
      dim: r3(punch - 0.1), punch,
      glow: [[0, 'green'], [f0, 'red'], [punch, 'amber']],
    };
  },
  stack(D, C, b) {
    const T = mk(D), n = b?.tiers?.length ?? 4;
    const a = T(0.05), z = clamp(C.line(1), a + 0.9 * (n - 1), T(0.62)); // tiers build top-down, done by the second line
    const tier = (i) => r3(a + ((z - a) * i) / (n - 1));
    return { tier, conn: (i) => r3(tier(i) - 0.22), glow: [[0, 'green'], [T(0.70), 'amber']] };
  },
  grid(D, C) {
    const T = mk(D), n = GRID.cols * GRID.rows;
    const start = r3(clamp(C.line(1), T(0.2), T(0.5)));             // the outbreak starts with the second line
    const end = clamp(C.end(1), start + 1.6, T(0.86));
    const jit = rng(0x91d);
    const times = Array.from({ length: n }, (_, k) => {               // accelerating spread: gaps shrink as it takes hold
      const p = (k + (k && k < n - 1 ? 0.35 * (jit() - 0.5) : 0)) / (n - 1);
      return r3(start + (end - start) * Math.pow(p, 0.7));
    }).sort((x, y) => x - y);
    return {
      head: T(0.02), node: (i) => T(0.06 + 0.004 * i), n, start, times,
      flip: (i) => times[SPREAD[i]],
      pillFlip: times[n - 1],
      caption: r3(Math.min(times[n - 1] + 0.35, T(0.92))),
      glow: [[0, 'green'], [start, 'red']],
    };
  },
  cascade(D, C, b) {
    const T = mk(D), n = b?.layers?.length ?? 4, k1 = C.count(1);
    // i = 0 is the BOTTOM (root-cause) layer: it falls on the first line's last word, the rest across the second line's words
    const flips = [r3(clamp(C.word(0, -1), T(0.1), T(0.4)))];
    for (let i = 1; i < n; i++) flips.push(r3(clamp(C.word(1, Math.round((i / (n - 1)) * (k1 - 1))), flips[i - 1] + 0.3, T(0.9))));
    const layers = flips.map((f, i) => r3(Math.max(0.12 + 0.12 * i, f - 0.45)));
    return { layer: (i) => layers[i], flip: (i) => flips[i], glow: [[0, 'green'], [flips[0], 'red']] };
  },
  impact(D, C, b) {
    const T = mk(D), m = b?.metrics?.length ?? 3;
    const hit = b ? C.phrase(b.headline) : null;                      // the headline pops as it is said
    const headline = r3(hit ? clamp(hit.at - 0.05, 0.05, T(0.6)) : T(0.03));
    const hl = hit ? hit.i : 0;
    // Each metric counts up as its own line starts: lines after the headline's first, then the latest ones before it
    // (numbers first, verdict last). With too few lines, they spread across the words not on the headline's line.
    const lines = Array.from({ length: C.n }, (_, i) => i).filter((i) => i !== hl);
    const pick = [...lines.filter((i) => i > hl), ...lines.filter((i) => i < hl).reverse()].slice(0, m).sort((x, y) => x - y);
    const pool = C.after(-1).filter((x) => x.i !== hl);
    const at = Array.from({ length: m }, (_, i) => (pick.length === m ? C.line(pick[i]) : pool.length ? pool[Math.floor((i * pool.length) / m)].at : T(0.22 + 0.21 * i)));
    const metric = [];
    at.forEach((x, i) => metric.push(r3(clamp(x, i ? metric[i - 1] + 0.35 : 0.3, T(0.8)))));
    const count = 0.7;
    return { headline, metric: (i) => metric[i], count, foot: r3(Math.min(T(0.94), Math.max(T(0.84), metric[m - 1] + count + 0.4))), glow: [[0, 'red']] };
  },
  fix(D, C) {
    const T = mk(D);
    const fail = r3(clamp(C.word(0, -1), T(0.26), T(0.55)));        // the old path fails on the first line's last word
    const heal = r3(clamp(C.line(1) + 0.15, fail + 0.5, T(0.75)));   // traffic moves as the second line begins
    return {
      primary: T(0.05), backup: T(0.12), route: T(0.19), fail, heal,
      note: r3(clamp(C.line(-1), heal + 0.5, T(0.86))),
      glow: [[0, 'green'], [fail, 'red'], [heal, 'green']],
    };
  },
  close(D, C) {
    const T = mk(D), hint = r3(clamp(C.line(1), T(0.2), T(0.6)));
    return { question: T(0.04), hint, cta: r3(clamp(C.line(-1), hint + 0.4, T(0.8))), glow: [[0, 'amber']] };
  },
};

/** The choreography of one beat, anchored to its narration. vb: the beat's voice word times ({ lines }); defaults to
 *  b.voice, which fitToVoice attaches. Returns timing[type]'s object plus `wins`, the karaoke subtitle windows. */
export function beatTiming(type, b, vb = b.voice) {
  const wins = karaoke(b.subs, b.duration, vb, leadOf(type));
  return { ...timing[type](b.duration, cueKit(wins, b.duration), b), wins };
}

// Sound cues per beat: add(localTime, kind). kinds: tick | blip | fail | chime | pop.
// The studio fires these live (Web Audio); Remotion places pre-rendered WAVs at the same times.
const SFX_CUES = {
  hook(b, T, add) {
    b.rows.forEach((_, i) => { if (T.row(i) > 0) add(T.row(i), 'tick'); add(T.flip(i), 'fail'); }); // rows on screen at frame 0 arrive silently
    add(T.ctrAt, 'tick'); add(T.punch, 'pop');
  },
  stack(b, T, add) { b.tiers.forEach((_, i) => add(T.tier(i), 'tick')); },
  grid(b, T, add) {
    add(T.head, 'tick'); add(T.node(0), 'tick');
    for (let i = 0; i < T.n; i++) add(T.flip(i), 'blip');
    add(T.pillFlip, 'fail'); add(T.caption, 'tick');
  },
  cascade(b, T, add) { b.layers.forEach((_, i) => { add(T.layer(i), 'tick'); add(T.flip(i), 'fail'); }); },
  impact(b, T, add) { add(T.headline, 'pop'); b.metrics.forEach((_, i) => add(T.metric(i), 'tick')); },
  fix(b, T, add) {
    add(T.primary, 'tick'); add(T.backup, 'tick'); add(T.route, 'tick');
    add(T.fail, 'fail'); add(T.heal, 'chime'); add(T.note, 'tick');
  },
  close(b, T, add) { add(T.question, 'pop'); add(T.hint, 'tick'); add(T.cta, 'chime'); },
};

/** Absolute-time sound cues for a whole deck: [[seconds, kind], ...], sorted, same kind throttled to 60 ms. */
export function sfxEvents(deck) {
  const ev = [];
  let off = 0;
  for (const k of BEAT_ORDER) {
    const b = deck.beats[k];
    if (off > 0) ev.push([+(off + 0.02).toFixed(3), 'whoosh']); // subtle cut transition before speech starts
    SFX_CUES[k](b, beatTiming(k, b), (t, kind) => ev.push([+(off + t).toFixed(3), kind]));
    off += b.duration;
  }
  ev.sort((a, b) => a[0] - b[0]);
  const last = {};
  return ev.filter(([t, k]) => (t - (last[k] ?? -1) < 0.06 ? false : ((last[k] = t), true)));
}

// Count characters as the viewer reads them: code points, so Devanagari is not over-counted by UTF-16 pairs.
export const charLen = (s) => [...String(s)].length;

// Subtitle windows: each line's screen time is proportional to its length (+8 char floor), so short lines aren't held too long.
export function subWindows(subs, D) {
  const w = subs.map((s) => charLen(s) + 8);
  const sum = w.reduce((a, b) => a + b, 0);
  let acc = 0;
  return w.map((x) => { const from = (acc / sum) * D; acc += x; return { from, to: (acc / sum) * D }; });
}
export const STORY_RULES = { minTotal: 20, maxTotal: 54, maxCps: 19 };
export const LONGFORM_RULES = { minTotal: 18, maxTotal: 900, maxCps: 20 };
export const DOC_RULES = { minTotal: 30, maxTotal: 240, maxCps: 24 };
export const PODCAST_CLIP_RULES = { minTotal: 12, maxTotal: 120 };
export const BREAKOUT_RULES = { minTotal: 12, maxTotal: 35 };
export const isStoryDeck = (deck) => deck?.schemaVersion === 2 && Array.isArray(deck?.beats);
export const isLongFormDeck = (deck) => deck?.schemaVersion === 3 && Array.isArray(deck?.beats);
export const isEditorialDocDeck = (deck) => deck?.schemaVersion === 4 && Array.isArray(deck?.beats);
export const isPodcastClipDeck = (deck) => deck?.schemaVersion === 5 && Array.isArray(deck?.words);
export const isBreakoutShortDeck = (deck) => deck?.schemaVersion === 6 && Array.isArray(deck?.beats) && Array.isArray(deck?.words);
export const beatEntries = (deck) => {
  if (isPodcastClipDeck(deck) || isBreakoutShortDeck(deck)) return [];
  return isStoryDeck(deck) || isLongFormDeck(deck) || isEditorialDocDeck(deck) ? deck.beats.map((b, i) => [`b${i}`, b]) : BEAT_ORDER.map((k) => [k, deck.beats[k]]);
};

// ---------- voiceover + karaoke subtitles ----------
// The voiceover reads each beat's subs. A voice file (voice/<id>.json, from scripts/make-voice.mjs) has, per beat,
// { dur, file, lines: [[t, ...] per sub line, one t per word] } with t in seconds from the beat's speech start.
export const VOICE = { lead: 0.25, hookLead: 0.05, tail: 0.45, slack: 0.6 }; // silence before / after each beat's narration; most extra air kept
/** Silence before a beat's narration. The hook speaks at once: the first second decides whether a Shorts viewer swipes away. */
export const leadOf = (type) => (type === 'hook' ? VOICE.hookLead : type === 'b0' ? 0.04 : /^b\d+$/.test(String(type)) ? 0.14 : VOICE.lead);
export const words = (s) => String(s).trim().split(/\s+/).filter(Boolean);

/** A copy of the deck paced by its narration. Supports both v1 (object beats) and v2/v3/v4 (array beats). */
export function fitToVoice(deck, voice) {
  const d = JSON.parse(JSON.stringify(deck));
  const tail = isStoryDeck(d) ? 0.25 : isEditorialDocDeck(d) ? 0.22 : VOICE.tail;
  const slack = isStoryDeck(d) ? 0.35 : isEditorialDocDeck(d) ? 0.28 : VOICE.slack;
  for (const [k, b] of beatEntries(d)) {
    const v = voice?.beats?.[k];
    if (!v) continue;
    const lead = leadOf(k);
    const need = Math.ceil((lead + v.dur + tail) * 10 - 1e-6) / 10;
    b.duration = +Math.max(need, Math.min(b.duration, need + slack)).toFixed(1);
    b.voice = { lines: v.lines };
  }
  if (isStoryDeck(d) && d.beats.length) {
    const minTotal = 20.5;
    let total = totalDuration(d);
    if (total < minTotal) {
      const extra = (minTotal - total) / d.beats.length;
      for (const b of d.beats) b.duration = +(b.duration + extra).toFixed(1);
      total = totalDuration(d);
      if (total < minTotal) {
        const last = d.beats[d.beats.length - 1];
        last.duration = +(last.duration + (minTotal - total)).toFixed(1);
      }
    }
  }
  return d;
}

/** Karaoke timeline for one beat: [{ from, to, words: [{ w, at }] }], beat-local seconds. A word is lit from `at`. */
export function karaoke(subs, D, vb, lead = VOICE.lead) {
  if (vb && vb.lines.length === subs.length && vb.lines.every((l, i) => l.length === words(subs[i]).length)) {
    const ts = vb.lines.map((l) => l.map((t) => t + lead));
    const from = (i) => (i === 0 ? 0 : Math.max(0, ts[i][0] - 0.12));
    return subs.map((s, i) => ({ from: from(i), to: i < subs.length - 1 ? from(i + 1) : D, words: words(s).map((w, k) => ({ w, at: ts[i][k] })) }));
  }
  return subWindows(subs, D).map((win, i) => {
    const ws = words(subs[i]), wt = ws.map((w) => charLen(w) + 1), sum = wt.reduce((a, b) => a + b, 0);
    const span = (win.to - win.from) * 0.75;
    let acc = 0;
    return { ...win, words: ws.map((w, k) => { const at = win.from + 0.06 + (acc / sum) * span; acc += wt[k]; return { w, at }; }) };
  });
}

export const subIndexAt = (wins, t) => { for (let i = 0; i < wins.length; i++) if (t < wins[i].to) return i; return wins.length - 1; };

export const glowAt = (glow, t) => glow.reduce((c, [at, tone]) => (t >= at ? tone : c), glow[0][1]);

export const beatList = (deck) => BEAT_ORDER.map((type) => ({ type, ...deck.beats[type] }));
export const totalDuration = (deck) => (isPodcastClipDeck(deck) || isBreakoutShortDeck(deck) ? Number(deck.duration || 0) : beatEntries(deck).reduce((s, [, b]) => s + b.duration, 0));

/** Compute fractional beat start times [0, f1, f2, ...] for StoryDeck SFX sync. */
export function storyBeatFractions(deck) {
  const total = Math.max(0.1, totalDuration(deck));
  let acc = 0;
  return beatEntries(deck).map(([, b]) => { const f = +(acc / total).toFixed(4); acc += b.duration; return f; });
}

// Rules JSON Schema can't express. Returns an array of "path: message" strings.
export function semanticErrors(deck) {
  const e = [];
  if (isBreakoutShortDeck(deck)) {
    const total = totalDuration(deck);
    const is3d = deck.beats.some((b) => b.sceneType === 'three-diorama') || deck.archetype === '3d-cutaway';
    const minT = is3d ? 24 : BREAKOUT_RULES.minTotal;
    const maxT = is3d ? 32 : BREAKOUT_RULES.maxTotal;
    if (total < minT || total > maxT) {
      e.push(`duration: total duration ${total.toFixed(1)}s must be ${minT}-${maxT}s`);
    }
    if (is3d) {
      const allLines = deck.beats.map((b) => String(b.line || '')).join(' ');
      const wc = words(allLines).length;
      if (wc < 65 || wc > 85) {
        e.push(`beats: 3D ABT script has ${wc} words; must be 65-85 words`);
      }
      const firstLine = String(deck.beats[0]?.line || '').trim();
      if (/^(kya aap jaante|aaj hum|hello|dosto|welcome|is video mein|aaiye)/i.test(firstLine)) {
        e.push('beats[0].line: must start at 0.0s mid-action (no slow intro phrases like "Kya aap jaante")');
      }
      const lastLine = String(deck.beats.at(-1)?.line || '').trim();
      if (/\b(share karo|subscribe|like karo|follow karo|bell icon|apno ko bhejo)\b/i.test(lastLine)) {
        e.push('beats[last].line: remove share/subscribe/outro CTA so script loops seamlessly');
      }
    }
    let prev = -1;
    (deck.words || []).forEach((w, idx) => {
      if (w.e < w.s) e.push(`words[${idx}]: end (${w.e}) < start (${w.s})`);
      if (w.s < prev - 0.05) e.push(`words[${idx}]: timestamps not sorted (${w.s} < ${prev})`);
      if (w.e > total + 0.5) e.push(`words[${idx}]: word end (${w.e}) exceeds total duration (${total})`);
      prev = w.s;
    });
    return e;
  }
  if (isPodcastClipDeck(deck)) {
    const total = totalDuration(deck);
    if (total < PODCAST_CLIP_RULES.minTotal || total > PODCAST_CLIP_RULES.maxTotal) {
      e.push(`duration: total duration ${total.toFixed(1)}s must be ${PODCAST_CLIP_RULES.minTotal}-${PODCAST_CLIP_RULES.maxTotal}s`);
    }
    let prev = -1;
    (deck.words || []).forEach((w, idx) => {
      if (w.e < w.s) e.push(`words[${idx}]: end (${w.e}) < start (${w.s})`);
      if (w.s < prev - 0.05) e.push(`words[${idx}]: timestamps not sorted (${w.s} < ${prev})`);
      if (w.e > total + 0.5) e.push(`words[${idx}]: word end (${w.e}) exceeds total duration (${total})`);
      prev = w.s;
    });
    return e;
  }
  if (isStoryDeck(deck) || isLongFormDeck(deck) || isEditorialDocDeck(deck)) {
    const rules = isEditorialDocDeck(deck) ? DOC_RULES : isLongFormDeck(deck) ? LONGFORM_RULES : STORY_RULES;
    const total = totalDuration(deck);
    if (total < rules.minTotal || total > rules.maxTotal) {
      e.push(`beats: total duration ${total.toFixed(1)}s must be ${rules.minTotal}-${rules.maxTotal}s`);
    }
    deck.beats.forEach((b, idx) => {
      if (b.voiceSubs && b.voiceSubs.length !== b.subs.length) {
        e.push(`beats[${idx}].voiceSubs: must have the same number of lines as subs (${b.subs.length})`);
      }
      const chars = b.subs.reduce((a, s) => a + charLen(s), 0);
      const cps = chars / Math.max(0.5, b.duration);
      if (cps > rules.maxCps) {
        e.push(`beats[${idx}].subs: ${cps.toFixed(1)} chars/s is too fast to read (max ${rules.maxCps}); shorten lines or raise duration`);
      }
    });
    return e;
  }
  const total = totalDuration(deck);
  if (total < RULES.minTotal || total > RULES.maxTotal) e.push(`beats: total duration ${total}s must be ${RULES.minTotal}-${RULES.maxTotal}s`);
  for (const k of BEAT_ORDER) {
    const b = deck.beats[k];
    const chars = b.subs.reduce((a, s) => a + charLen(s), 0);
    const cps = chars / b.duration;
    if (cps > RULES.maxCps) e.push(`beats.${k}.subs: ${cps.toFixed(1)} chars/s is too fast to read (max ${RULES.maxCps}); shorten lines or raise duration`);
  }
  return e;
}

const STORY_THEMES = ['midnight-pro', 'sky-grid', 'cream-grid', 'mint-grid'];

/**
 * Deterministic post-LLM StoryDeck v2 sanitizer:
 * 1. Ensures thumbnail.highlight is an actual substring of thumbnail.headline (picks strongest number/word if missing).
 * 2. Strips redundant metricPrefix "x" when metricUnit already contains "%".
 * 3. Fills missing beat.subHi from beat.hi or the most salient keyword in beat.subs so karaoke highlights pop.
 * 4. Ensures deck.theme rotates cleanly across the 4 visual themes.
 */
export function sanitizeStoryDeck(deck, { recentThemes = [] } = {}) {
  if (!isStoryDeck(deck)) return deck;
  const d = JSON.parse(JSON.stringify(deck));
  if (!d.theme || !STORY_THEMES.includes(d.theme)) {
    const fallbackPool = STORY_THEMES.filter((t) => t !== recentThemes[0]);
    let h = 0;
    for (const ch of String(d.id || 'story')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    d.theme = fallbackPool[h % fallbackPool.length] || 'midnight-pro';
  }
  if (d.thumbnail && typeof d.thumbnail.headline === 'string') {
    const hl = d.thumbnail.headline;
    const hi = String(d.thumbnail.highlight || '').trim();
    if (!hi || !hl.toLowerCase().includes(hi.toLowerCase())) {
      const tokens = hl.replace(/[?!.,]+$/g, '').split(/\s+/).filter(Boolean);
      const numTok = tokens.find((w) => /\d/.test(w));
      const bestTok = numTok || [...tokens].sort((a, b) => b.length - a.length)[0] || '';
      d.thumbnail.highlight = bestTok.slice(0, 24);
    }
  }
  for (const b of d.beats || []) {
    if (b.visual?.kind === 'meter' && String(b.visual.metricUnit || '').includes('%') && String(b.visual.metricPrefix || '').toLowerCase() === 'x') {
      b.visual.metricPrefix = '';
    }
    if (!b.subHi || !String(b.subHi).trim()) {
      const subText = (b.subs || []).join(' ');
      const subWords = subText.split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter(Boolean);
      const hiWords = String(b.hi || '').split(/\s+/).filter(Boolean);
      const matchHi = hiWords.find((hw) => subWords.some((sw) => sw.toLowerCase() === hw.toLowerCase()));
      const numSub = subWords.find((sw) => /\d/.test(sw));
      const longSub = [...subWords].sort((a, b2) => b2.length - a.length)[0];
      const pick = matchHi || numSub || (longSub && longSub.length >= 4 ? longSub : subWords[0]) || '';
      if (pick) b.subHi = pick.slice(0, 24);
    }
  }
  return d;
}
