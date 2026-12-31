#!/usr/bin/env node
// YouTube metadata must never contain '<' or '>' (the API answers 400 invalidDescription), and the description must
// fit YouTube's 5000-byte limit. Checked on the kinds of text the LLM writes.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadMeta, truncateBytes, ytSafe } from './publish-state.mjs';

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log(`  ✓ ${name}`); };

ok('arrows, comparisons and HTML become safe, readable text', () => {
  assert.equal(ytSafe('DNS fail -> cache miss --> DB down'), 'DNS fail → cache miss → DB down');
  assert.equal(ytSafe('<5% traffic, >99% errors'), 'under 5% traffic, over 99% errors');
  assert.equal(ytSafe('a <= b, c >= d, x => y, p <-> q, back <- here'), 'a ≤ b, c ≥ d, x ⇒ y, p ↔ q, back ← here');
  assert.equal(ytSafe('<b>Fix</b> kya hai?<br/>'), 'Fix kya hai?');
  assert.equal(ytSafe('List<String> & Map<K,V>'), 'List‹String› & Map‹K,V›');
  assert.equal(ytSafe('Kya hua? 😳 UPI down'), 'Kya hua? 😳 UPI down', 'clean text is untouched');
});

ok('descriptions are cut by UTF-8 bytes, not characters', () => {
  const hindi = 'सिस्टम डाउन '.repeat(400); // ~4,800 chars but ~13,000 bytes
  const cut = truncateBytes(hindi, 4900);
  assert.ok(Buffer.byteLength(cut, 'utf8') <= 4900);
  assert.ok(cut.endsWith('…'));
  assert.equal(truncateBytes('short', 4900), 'short');
});

ok('loadMeta output has no angle brackets anywhere YouTube reads', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'reel-meta-'));
  const metaPath = path.join(dir, 'x.meta.json');
  writeFileSync(metaPath, JSON.stringify({ youtube: {
    title: 'Azure down -> IndiGo flights grounded <2h',
    description: `Config push -> storage fail -> <b>229 flights</b> cancelled. >12% capacity.\n${'डाउन '.repeat(2000)}`,
    tags: ['cache->db', '<script>', 'outage'],
  } }));
  const deck = { id: 'zz-test', beats: { hook: { title: 'h', duration: 6 }, impact: { headline: 'i' }, fix: { note: 'f' }, close: { question: 'q', cta: 'c' } } };
  const { youtube } = loadMeta(deck, { metaPath, briefPath: path.join(dir, 'none.md') });
  for (const s of [youtube.title, youtube.description, ...youtube.tags]) assert.ok(!/[<>]/.test(s), `unsafe: ${s.slice(0, 60)}`);
  assert.ok(Buffer.byteLength(youtube.description, 'utf8') <= 5000);
  assert.ok(youtube.title.length <= 100);
  assert.match(youtube.title, /IndiGo flights grounded under 2h/);
});

ok('loadMeta handles v5 PodcastClipDeck with en language and attribution', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'reel-pod-meta-'));
  const v5Deck = {
    schemaVersion: 5,
    id: 'pod-test-clip',
    title: 'Did AI Crack Crypto?!',
    showTitle: 'TWiT · Ep. 1113',
    episodeLabel: 'Dec 2026',
    sourceUrl: 'https://twit.tv/shows/twit/1113',
    license: 'TWiT.tv (CC BY-NC-SA 4.0)',
    clipVideo: 'clips/pod-test-clip/edited.mp4',
    duration: 28,
    hookTop: 'BREAKING',
    hookHeadline: 'DID AI CRACK CRYPTO?!',
    ctaQuestion: 'Real risk -> fake hype?',
    ctaPrompt: 'Comment below',
  };
  const { youtube } = loadMeta(v5Deck, { metaPath: path.join(dir, 'missing.json'), briefPath: path.join(dir, 'missing.md') });
  assert.equal(youtube.defaultLanguage, 'en');
  assert.match(youtube.title, /#Shorts$/);
  assert.match(youtube.description, /TWiT\.tv \(CC BY-NC-SA 4\.0\)/);
  assert.ok(!/[<>]/.test(youtube.pinnedComment));
});

ok('loadMeta enforces 3D niche hashtags (#3danimation #sciencehindi #shorts) and strips #viral/#fyp', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'meta3d-'));
  const liftMetaDeck = JSON.parse(readFileSync(new URL('../decks/lift-fall-physics-3d.json', import.meta.url), 'utf8'));
  liftMetaDeck.description = 'Girti lift ka 3D sach #viral #fyp';
  const { youtube } = loadMeta(liftMetaDeck, { metaPath: path.join(dir, 'missing.json'), briefPath: path.join(dir, 'missing.md') });
  assert.match(youtube.description, /#3danimation/);
  assert.match(youtube.description, /#sciencehindi/);
  assert.match(youtube.description, /#shorts/);
  assert.ok(!/#viral|#fyp/i.test(youtube.description), `Forbidden hashtag remained: ${youtube.description}`);
  assert.equal(youtube.defaultLanguage, 'hi');
  assert.equal(youtube.categoryId, '27');
});

console.log(`\n${n} publish-metadata checks passed`);
