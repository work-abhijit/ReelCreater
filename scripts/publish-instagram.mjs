#!/usr/bin/env node
// Optional: publish the rendered MP4 as an Instagram Reel via the Instagram Graph API (Content Publishing).
//   node scripts/publish-instagram.mjs --video out/reel.mp4 --deck decks/x.json [--meta out/x.meta.json]
//     [--video-url https://public/url.mp4] [--cover-offset-ms 3300] [--state published.json] [--patch out/ig-patch.json]
//     [--force] [--dry-run] [--check-token]
// Env (GitHub secrets/vars): IG_USER_ID, IG_ACCESS_TOKEN (long-lived token with instagram_content_publish),
//   IG_GRAPH_HOST (default graph.facebook.com; graph.instagram.com for "Instagram API with Instagram Login" apps),
//   IG_GRAPH_VERSION (default v23.0). Meta changes these APIs often: check the current Content Publishing docs before relying on it.
// Upload modes: --video-url (Meta fetches a public URL, e.g. a release asset of a PUBLIC repo), otherwise a resumable
// streaming upload of the local file (works for private repos).
// Flow: create REELS container (with thumb_offset) -> (upload bytes) -> poll status_code until FINISHED -> media_publish.
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { Readable } from 'node:stream';
import {
  appendSummary, fetchWithRetry, getPublishedRecord, loadMeta, recordPublished, setOutput, sleep,
} from './publish-state.mjs';

const argv = process.argv.slice(2);
const flag = (k) => argv.includes(k);
const arg = (k, d = null) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };

const { IG_USER_ID, IG_ACCESS_TOKEN } = process.env;
const HOST = process.env.IG_GRAPH_HOST || 'graph.facebook.com';
const VER = process.env.IG_GRAPH_VERSION || 'v23.0';
const STATE_FILE = arg('--state');
const PATCH_FILE = arg('--patch');

async function api(method, p, params = {}, label = `ig ${method} ${p}`) {
  const url = new URL(`https://${HOST}/${VER}/${p}`);
  for (const [k, v] of Object.entries({ ...params, access_token: IG_ACCESS_TOKEN })) {
    if (v != null && v !== '') url.searchParams.set(k, String(v));
  }
  const res = await fetchWithRetry(url, { method }, { label });
  const body = await res.json();
  if (!res.ok || body.error) throw new Error(`${method} ${p}: ${JSON.stringify(body.error || body)}`);
  return body;
}

if (flag('--check-token')) {
  if (!IG_USER_ID || !IG_ACCESS_TOKEN) {
    console.log('IG_USER_ID / IG_ACCESS_TOKEN not set: skipping Instagram token check');
    process.exit(0);
  }
  const me = await api('GET', IG_USER_ID, { fields: 'id,username' }, 'ig token check');
  console.log(`✓ Instagram token valid for @${me.username || me.id} (${HOST}/${VER})`);
  appendSummary(`- **Instagram token:** valid (\`@${me.username || me.id}\`, \`${HOST}/${VER}\`)`);
  process.exit(0);
}

const video = arg('--video'), deckFile = arg('--deck'), videoUrl = arg('--video-url');
const dry = flag('--dry-run');

if (!deckFile || (!dry && !video && !videoUrl)) {
  console.error('usage: publish-instagram.mjs --deck decks/x.json (--video out/reel.mp4 | --video-url URL) [--meta out/x.meta.json] [--dry-run]');
  process.exit(2);
}
const deck = JSON.parse(readFileSync(deckFile, 'utf8'));
const meta = loadMeta(deck, { metaPath: arg('--meta') });
const caption = meta.instagram.caption;
const coverOffsetRaw = arg('--cover-offset-ms');
const thumbOffsetMs = coverOffsetRaw != null ? Math.max(0, Math.round(+coverOffsetRaw)) : meta.instagram.thumbOffsetMs;

if (dry) {
  console.log(`thumb_offset: ${thumbOffsetMs} ms\ncaption (${caption.length} chars):\n${caption}`);
  process.exit(0);
}
if (!IG_USER_ID || !IG_ACCESS_TOKEN) {
  console.log('IG_USER_ID / IG_ACCESS_TOKEN not set: skipping Instagram publish');
  process.exit(0);
}
const existing = !flag('--force') ? getPublishedRecord(deck.id, 'instagram', STATE_FILE || undefined) : null;
if (existing) {
  console.log(`• ${deck.id} already published to Instagram (${existing.url || existing.id}); pass --force to repost`);
  setOutput('id', existing.id || '');
  setOutput('url', existing.url || '');
  setOutput('skipped', 'true');
  process.exit(0);
}

const base = {
  media_type: 'REELS',
  caption,
  share_to_feed: 'true',
  thumb_offset: String(thumbOffsetMs),
};
const container = await api('POST', `${IG_USER_ID}/media`, videoUrl ? { ...base, video_url: videoUrl } : { ...base, upload_type: 'resumable' });
console.log(`• container ${container.id} (thumb_offset=${thumbOffsetMs} ms)`);

if (!videoUrl) {
  const size = statSync(video).size;
  const uploadUrl = container.uri || `https://rupload.facebook.com/ig-api-upload/${VER}/${container.id}`;
  const res = await fetchWithRetry(uploadUrl, {
    method: 'POST',
    headers: {
      Authorization: `OAuth ${IG_ACCESS_TOKEN}`,
      offset: '0',
      file_size: String(size),
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(size),
    },
    duplex: 'half',
  }, {
    retries: 3,
    delayMs: 3000,
    label: 'ig resumable upload',
    bodyFactory: () => Readable.toWeb(createReadStream(video)),
  });
  if (!res.ok) throw new Error(`upload failed: ${res.status} ${await res.text()}`);
  console.log(`• uploaded ${(size / 1048576).toFixed(1)} MB`);
}

for (let i = 0; ; i++) { // processing usually takes 30 s - a few minutes
  const { status_code: s, status } = await api('GET', container.id, { fields: 'status_code,status' });
  if (s === 'FINISHED') break;
  if (s === 'ERROR' || s === 'EXPIRED' || i > 60) throw new Error(`container ${s || 'timeout'}: ${status || ''}`);
  await sleep(10000);
}

const { id } = await api('POST', `${IG_USER_ID}/media_publish`, { creation_id: container.id });
const { permalink } = await api('GET', id, { fields: 'permalink' }).catch(() => ({}));
recordPublished(deck.id, 'instagram', { id, url: permalink || null }, {
  file: STATE_FILE || undefined,
  patchFile: PATCH_FILE || null,
});
setOutput('id', id);
setOutput('url', permalink || '');
console.log(`✓ published reel ${id}${permalink ? `  ${permalink}` : ''}`);
appendSummary(`### Instagram Reel\n- **ID:** \`${id}\`${permalink ? `\n- **URL:** ${permalink}` : ''}\n- **Cover Offset:** \`${thumbOffsetMs} ms\``);
