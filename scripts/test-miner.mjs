#!/usr/bin/env node
// Unit tests for scripts/mine-podcast.mjs (RSS parser, transcript parser, monologue splitter, scorer, packaging).
import assert from 'node:assert/strict';
import {
  buildCandidateWindows,
  buildDeterministicPackaging,
  extractTranscriptUrl,
  parseRssEpisodes,
  parseTranscriptTurns,
} from './mine-podcast.mjs';

let n = 0;
const ok = (name, fn) => { fn(); n++; console.log(`  ✓ ${name}`); };

ok('parseRssEpisodes parses items and skips bonus promos', () => {
  const xml = `<?xml version="1.0"?>
  <rss xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:creativeCommons="http://backend.userland.com/creativeCommonsRssModule">
    <channel>
      <creativeCommons:license>https://creativecommons.org/licenses/by-nc-sa/4.0/</creativeCommons:license>
      <item>
        <title>Give the Gift of Club TWiT</title>
        <link>https://twit.tv/promo</link>
        <enclosure url="https://cdn.example/promo.mp4" type="video/mp4" />
      </item>
      <item>
        <title>IM 905: AI Security Shock</title>
        <itunes:episode>905</itunes:episode>
        <pubDate>Wed, 30 Dec 2026 18:00:00 PST</pubDate>
        <link>https://twit.tv/shows/intelligent-machines/episodes/905</link>
        <enclosure url="https://cdn.example/im905.mp4" type="video/mp4" />
      </item>
    </channel>
  </rss>`;
  const eps = parseRssEpisodes(xml, { slug: 'im', name: 'Intelligent Machines', accent: 'violet' }, 3);
  assert.equal(eps.length, 1);
  assert.equal(eps[0].epNum, '905');
  assert.equal(eps[0].mp4Url, 'https://cdn.example/im905.mp4');
  assert.match(eps[0].license, /CC BY-NC-SA 4\.0/);
});

ok('extractTranscriptUrl and parseTranscriptTurns parse TWiT HTML turns', () => {
  const html = '<a href="/posts/transcripts/intelligent-machines-905-transcript">Transcript</a>';
  assert.equal(
    extractTranscriptUrl(html, 'https://twit.tv/shows/intelligent-machines/episodes/905'),
    'https://twit.tv/posts/transcripts/intelligent-machines-905-transcript',
  );
  const trHtml = `
    <p>Leo Laporte [00:02:10]:<br>Anthropic researchers found a $4 billion vulnerability affecting millions of users.</p>
    <p>Paris Martineau [00:02:21]:<br>Wait, does that mean AI hackers can break RSA encryption overnight?</p>
    <p>Leo Laporte [00:02:32]:<br>Yes, and Nvidia immediately warned enterprise teams to patch systems before Monday.</p>
  `;
  const turns = parseTranscriptTurns(trHtml);
  assert.equal(turns.length, 3);
  assert.equal(turns[0].s, 130);
  assert.equal(turns[1].speaker, 'Paris Martineau');
});

ok('buildCandidateWindows scores viral debates and enforces dedup', () => {
  const ep = {
    feedSlug: 'im',
    show: 'Intelligent Machines',
    accent: 'violet',
    epNum: '905',
    title: 'IM 905: AI Security Shock',
    pubDate: 'Wed, 30 Dec 2026',
    epUrl: 'https://twit.tv/shows/intelligent-machines/episodes/905',
    mp4Url: 'https://cdn.example/im905.mp4',
    license: 'Intelligent Machines · TWiT.tv (CC BY-NC-SA 4.0)',
  };
  const turns = [
    { s: 10, speaker: 'TWiT.tv', text: 'Podcasts you love.' },
    { s: 140, speaker: 'Leo Laporte', text: 'Anthropic researchers revealed a $4 billion security flaw affecting enterprise cloud systems across banks worldwide.' },
    { s: 147, speaker: 'Paris Martineau', text: 'Wait, could autonomous AI hackers actually exploit encryption keys in seconds without human input?' },
    { s: 154, speaker: 'Leo Laporte', text: 'OpenAI and Microsoft confirmed the emergency warning after independent security teams tested automated attack payloads earlier this morning across servers.' },
    { s: 162, speaker: 'Paris Martineau', text: 'How fast are patches rolling out before hackers monetize those credentials?' },
    { s: 460, speaker: 'Leo Laporte', text: 'Join Club TWiT for ad-free podcasts today.' },
  ];
  const cands = buildCandidateWindows(turns, ep, { existingDecks: [], covered: [] });
  assert.ok(cands.length >= 1, 'should find strong non-ad candidate');
  const pkg = buildDeterministicPackaging(cands[0]);
  assert.match(pkg.id, /^[a-z0-9-]{3,60}$/);
  assert.ok(pkg.title.includes('#shorts'));
  assert.ok(pkg.hookHeadline.length <= 72 && pkg.thumbnail.headline.length >= 4);

  // Adding matching covered entry must suppress duplicate candidate
  const candsAfterDup = buildCandidateWindows(turns, ep, {
    existingDecks: [{ schemaVersion: 5, id: pkg.id, sourceUrl: ep.epUrl, words: cands[0].text.split(/\s+/).map((w) => ({ w })) }],
    covered: [],
  });
  assert.equal(candsAfterDup.length, 0);
});

console.log(`\n${n} miner checks passed`);
