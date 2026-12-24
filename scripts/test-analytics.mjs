#!/usr/bin/env node
// Offline unit tests for daily YouTube analytics, velocity deltas, cold-start guardrails, and prompt feedback.
import assert from 'node:assert/strict';
import {
  buildInsights,
  classifyCategory,
  classifyDurationBucket,
  classifyHookStyle,
  extractTitleSignals,
  istSlotLabel,
  parseIsoDurationSec,
} from './analytics-youtube.mjs';
import { formatInsightsFeedback } from './publish-state.mjs';

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log(`  ✓ ${name}`); };

test('parseIsoDurationSec parses hours/minutes/seconds', () => {
  assert.equal(parseIsoDurationSec('PT52S'), 52);
  assert.equal(parseIsoDurationSec('PT1M4S'), 64);
  assert.equal(parseIsoDurationSec('PT1H2M3S'), 3723);
  assert.equal(parseIsoDurationSec(''), 0);
});

test('classifyCategory buckets common outage archetypes', () => {
  assert.equal(classifyCategory('Bank of Baroda core online banking outage'), 'banking-payments');
  assert.equal(classifyCategory('IndiGo flights grounded by outage'), 'infra-realworld');
  assert.equal(classifyCategory('Pipedream AI workflow data loss'), 'ai-automation');
  assert.equal(classifyCategory('Meta global outage Instagram WhatsApp'), 'consumer-app');
  assert.equal(classifyCategory('Azure security scan outage'), 'security-auth');
  assert.equal(classifyCategory('Cloudflare BGP RPKI route leak'), 'cloud-systems');
});

test('classifyHookStyle detects counter vs question vs breaking news', () => {
  assert.equal(classifyHookStyle({ beats: { hook: { counter: { to: 229 }, title: 'Flights down' } } }), 'numeric-counter');
  assert.equal(classifyHookStyle({ beats: { hook: { title: 'Pipedream down? Why?' } } }), 'question');
  assert.equal(classifyHookStyle(null, 'Microsoft Azure outage 2026'), 'breaking-news');
});

test('classifyDurationBucket splits target pacing bands', () => {
  assert.equal(classifyDurationBucket(24), '<=25s');
  assert.equal(classifyDurationBucket(29), '26-32s');
  assert.equal(classifyDurationBucket(38), '33-42s');
  assert.equal(classifyDurationBucket(50), '43-52s');
  assert.equal(classifyDurationBucket(55), '>52s');
});

test('istSlotLabel converts UTC timestamps to IST windows', () => {
  assert.equal(istSlotLabel('2026-12-20T02:30:00Z'), 'morning-ist');   // 08:00 IST
  assert.equal(istSlotLabel('2026-12-20T08:30:00Z'), 'afternoon-ist'); // 14:00 IST
  assert.equal(istSlotLabel('2026-12-20T14:30:00Z'), 'evening-ist');   // 20:00 IST
});

test('buildInsights computes deltaViews, excludes unlisted from rankings, and applies cold-start guardrails', () => {
  const prevHistory = {
    channel: 'Learn with Abhi',
    snapshots: [
      {
        date: '2026-12-19',
        capturedAt: '2026-12-19T16:17:00Z',
        videos: { v1: { views: 100, likes: 5, comments: 1, privacy: 'public' } },
      },
      {
        // older than 90 days -> should be pruned
        date: '2026-08-01',
        capturedAt: '2026-08-01T16:17:00Z',
        videos: { old: { views: 50, likes: 1, comments: 0, privacy: 'public' } },
      },
    ],
  };

  const videos = [
    { id: 'v1', title: 'Bank of Baroda UPI outage #Shorts', privacy: 'public', publishedAt: '2026-12-19T02:30:00Z', durationSec: 50, views: 500, likes: 40, comments: 6 },
    { id: 'v2', title: 'HDFC payment app outage #Shorts', privacy: 'public', publishedAt: '2026-12-19T14:30:00Z', durationSec: 49, views: 300, likes: 20, comments: 2 },
    { id: 'v3', title: 'SBI banking downtime #Shorts', privacy: 'public', publishedAt: '2026-12-20T02:30:00Z', durationSec: 51, views: 250, likes: 15, comments: 1 },
    { id: 'v4', title: 'Redis cache stampede #Shorts', privacy: 'public', publishedAt: '2026-12-20T08:30:00Z', durationSec: 54, views: 40, likes: 1, comments: 0 },
    { id: 'u1', title: 'Unlisted test huge views #Shorts', privacy: 'unlisted', publishedAt: '2026-12-19T02:30:00Z', durationSec: 50, views: 99999, likes: 0, comments: 0 },
  ];

  const { history, insights, report } = buildInsights({
    videos,
    history: prevHistory,
    nowIso: '2026-12-20T16:17:00Z',
    channelTitle: 'Learn with Abhi',
    channelStats: { subscriberCount: '12', viewCount: '1000', videoCount: '5' },
  });

  // 90-day pruning kept 2026-12-19 and added 2026-12-20
  assert.deepEqual(history.snapshots.map((s) => s.date), ['2026-12-19', '2026-12-20']);
  // unlisted excluded from topVideos
  assert.equal(insights.topVideos[0].id, 'v1');
  assert.equal(insights.topVideos[0].deltaViews, 400);
  assert.equal(insights.sample.publicVideos, 4);
  // banking-payments has 3 public videos -> qualifies as bestCategories
  assert.equal(insights.bestCategories[0]?.key, 'banking-payments');
  // cloud-systems has only 1 public video -> cold-start guardrail keeps avoidCategories empty
  assert.equal(insights.avoidCategories.length, 0);
  // feedback block formats cleanly
  const fb = formatInsightsFeedback(insights);
  assert.match(fb, /Channel Performance Feedback/);
  assert.match(fb, /Bank of Baroda UPI outage/);
  assert.match(report, /\+400/);
  assert.ok(Array.isArray(insights.buckets.themes));
  assert.ok(Array.isArray(insights.buckets.versions));
});

test('extractTitleSignals detects question, Hinglish, number/code, and length buckets', () => {
  const s1 = extractTitleSignals('Apple iCloud 503 error: Kyun crash hua? #Shorts');
  assert.equal(s1.hasQuestion, true);
  assert.equal(s1.hasHinglish, true);
  assert.equal(s1.hasNumber, true);
  assert.equal(s1.titleLenBucket, 'short<=55');

  const s2 = extractTitleSignals('Microsoft Azure outage December 2026: Internal security scan breakdown #Shorts');
  assert.equal(s2.hasQuestion, false);
  assert.equal(s2.hasHinglish, false);
  assert.equal(s2.hasNumber, false);
  assert.equal(s2.titleLenBucket, 'mid-56-75');
});

console.log(`✓ analytics tests passed (${passed} checks)`);
