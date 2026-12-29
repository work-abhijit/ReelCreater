#!/usr/bin/env node
// Duplicate-topic guard (scripts/dedup.mjs), checked on the real repeats that reached the channel in Dec 2026.
import assert from 'node:assert/strict';
import { brandsOf, coveredItems, findDuplicate, termsOf } from './dedup.mjs';

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log(`  ✓ ${name}`); };
const now = new Date('2026-12-20T12:00:00Z');
const deck = (id, hook, impact) => ({ id, beats: { hook: { title: hook }, impact: { headline: impact } } });
const decks = [
  deck('bank-of-baroda-outage', 'Core banking down. Account access blocked.', 'TOTAL SERVICE BLACKOUT'),
  deck('apple-icloud-auth-outage', 'iCloud down. Password reset fail.', '503 ERRORS WORLDWIDE'),
  deck('azure-security-scan-outage', 'Ek internal scan. Pura cloud down.', 'AZURE PORTAL OFFLINE'),
  deck('cloudflare-rpki-bgp-outage', 'Global BGP routing fail. Edge networks down.', 'RPKI VALIDATION BROKE'), // never published
  deck('redis-cache-stampede', 'Cache expire hua. Database jal gaya.', 'DB CPU 100%'),
];
const pub = {
  'bank-of-baroda-outage': { youtube: { title: 'Bank of Baroda core online banking outage: Why did the systems crash for 24 hours? #Shorts', publishedAt: '2026-12-19T18:04:23Z' } },
  'apple-icloud-auth-outage': { youtube: { title: 'Apple iCloud password reset outage 503 error: Kyun crash hua? #Shorts', publishedAt: '2026-12-19T18:09:11Z' } },
  'azure-security-scan-outage': { youtube: { publishedAt: '2026-12-19T17:49:22Z' } },
  'old-aws-outage': { youtube: { title: 'AWS us-east-1 DynamoDB outage explained #Shorts', publishedAt: '2026-10-20T10:00:00Z' } },
};
const covered = coveredItems(decks, pub);
const dup = (text) => findDuplicate(text, covered, { now });

ok('brand aliases fold together', () => {
  assert.deepEqual([...brandsOf('BoB digital banking down')], ['bank-of-baroda']);
  assert.deepEqual([...brandsOf('iCloud 503')], ['apple']);
  assert.ok(brandsOf('WhatsApp and Instagram down').has('meta'));
  assert.equal(brandsOf('Bobby Tables SQL injection').size, 0, 'word boundaries, not substrings');
});

ok('the real repeats are caught', () => {
  assert.equal(dup('Bank of Baroda core online banking services down outage 2026 · bob-digital-banking-outage')?.id, 'bank-of-baroda-outage');
  assert.equal(dup('Apple iCloud 503 error password reset down · icloud-auth-503-outage')?.id, 'apple-icloud-auth-outage');
  assert.equal(dup('Microsoft Azure outage December 2026: Internal security scan breakdown')?.id, 'azure-security-scan-outage');
});

ok('new incidents pass', () => {
  assert.equal(dup('UPI payments down across India, NPCI switch failure'), null);
  assert.equal(dup('Swiggy order tracking outage, Kafka consumer lag'), null);
});

ok('a brand returns after the window; an unpublished deck does not block its brand', () => {
  assert.equal(dup('AWS outage hits Alexa and Ring'), null, 'AWS reel was two months ago');
  assert.equal(dup('Cloudflare dashboard outage December 2026'), null, 'cloudflare deck never published');
});

ok('the same incident is caught by its words even without a brand or a date', () => {
  assert.equal(dup('RPKI validation broke BGP routing at the edge')?.id, 'cloudflare-rpki-bgp-outage');
  assert.ok(termsOf('Outage down crash 2026 global').size === 0, 'generic words are ignored');
});

ok('v5 PodcastClipDeck titles, hooks, and transcripts participate in deduplication', () => {
  const v5Decks = [
    ...decks,
    {
      schemaVersion: 5,
      id: 'ww1014-china-22k-ev',
      clipVideo: 'clips/ww1014-china-22k-ev/edited.mp4',
      title: 'How Tech Bans Taught China To Build Better $22K EVs! #shorts',
      hookHeadline: '3X BETTER $22,000 EVs THAN US CARS?!',
      showTitle: 'Windows Weekly · Ep. 1014',
      thumbnail: { headline: 'Tech Bans Backfired Hard!' },
      words: [{ w: 'Huawei' }, { w: 'battery' }, { w: 'electric' }, { w: 'Mexico' }],
    },
  ];
  const v5Covered = coveredItems(v5Decks, pub);
  assert.equal(
    findDuplicate('Huawei electric Mexico cars tariff backfired 22000', v5Covered, { now })?.id,
    'ww1014-china-22k-ev',
  );
});

console.log(`\n${n} dedup checks passed`);
