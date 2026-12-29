#!/usr/bin/env node
// Publish a rendered 9:16 MP4 as a YouTube Short via YouTube Data API v3 (resumable upload, OAuth 2.0 refresh token).
//   node scripts/publish-youtube.mjs --deck decks/x.json --video out/x.mp4 [--meta out/x.meta.json]
//     [--privacy private|unlisted|public] [--publish-at ISO] [--state published.json] [--patch out/yt-patch.json]
//     [--force] [--dry-run] [--check-token]
// Env (GitHub secrets/vars): YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN, YT_PRIVACY (default: unlisted),
//   YT_SYNTHETIC_MEDIA (optional "true" if you want containsSyntheticMedia set).
// Note: Keep your Google Cloud OAuth consent screen in "Production" (Testing tokens expire in 7 days),
//   and note that unverified OAuth apps may have API uploads locked to "private" until audited by Google.
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import {
  appendSummary, fetchWithRetry, getPublishedRecord, loadMeta, recordPublished, setOutput, sleep,
} from './publish-state.mjs';

const argv = process.argv.slice(2);
const flag = (k) => argv.includes(k);
const arg = (k, d = null) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };

const { YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN } = process.env;
const PRIVACY = arg('--privacy', process.env.YT_PRIVACY || 'public');
const PUBLISH_AT_RAW = arg('--publish-at', process.env.YT_PUBLISH_AT || null);
const PUBLISH_AT = PUBLISH_AT_RAW && Date.parse(PUBLISH_AT_RAW) > Date.now() + 10 * 60e3 ? new Date(PUBLISH_AT_RAW).toISOString() : null;
if (PUBLISH_AT_RAW && !PUBLISH_AT) console.warn(`⚠ --publish-at "${PUBLISH_AT_RAW}" is not a future time; publishing now`);
const STATE_FILE = arg('--state');
const PATCH_FILE = arg('--patch');
const THUMB_FILE = arg('--thumb');

export async function getAccessToken() {
  const params = new URLSearchParams({
    client_id: YT_CLIENT_ID,
    client_secret: YT_CLIENT_SECRET,
    refresh_token: YT_REFRESH_TOKEN,
    grant_type: 'refresh_token',
  });
  const res = await fetchWithRetry('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  }, { label: 'youtube oauth refresh' });
  const body = await res.json();
  if (!res.ok || !body.access_token) {
    throw new Error(`YouTube OAuth refresh failed (${res.status}): ${JSON.stringify(body)}`);
  }
  return body.access_token;
}

/** Poll processingDetails until YouTube finishes processing the Short (required before thumbnails.set). */
export async function waitForProcessing(videoId, accessToken, maxWaitMs = 90000) {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    const res = await fetchWithRetry(
      `https://www.googleapis.com/youtube/v3/videos?part=processingDetails&id=${encodeURIComponent(videoId)}`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
      { label: 'youtube processingDetails' },
    );
    const data = await res.json().catch(() => ({}));
    const status = data.items?.[0]?.processingDetails?.processingStatus;
    if (status === 'succeeded') return true;
    if (status === 'failed' || status === 'terminated') return false;
    await sleep(5000);
  }
  return false;
}

/** Upload custom JPEG/PNG thumbnail via YouTube Data API v3 thumbnails.set (50 quota units). */
export async function uploadThumbnail(videoId, thumbPath, accessToken) {
  const bytes = readFileSync(thumbPath);
  const mime = thumbPath.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
  const res = await fetchWithRetry(
    `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': mime,
        'Content-Length': String(bytes.length),
      },
      body: bytes,
    },
    { retries: 3, delayMs: 4000, label: 'youtube thumbnails.set' },
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`thumbnails.set (${res.status}): ${JSON.stringify(body).slice(0, 220)}`);
  }
  return body;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
await (async () => {
if (flag('--check-token')) {
  if (!YT_CLIENT_ID || !YT_CLIENT_SECRET || !YT_REFRESH_TOKEN) {
    console.log('YT_CLIENT_ID / YT_CLIENT_SECRET / YT_REFRESH_TOKEN not set: skipping YouTube token check');
    process.exit(0);
  }
  const token = await getAccessToken();
  const res = await fetchWithRetry('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', {
    headers: { Authorization: `Bearer ${token}` },
  }, { label: 'youtube channels.list' });
  const body = await res.json();
  if (!res.ok) throw new Error(`YouTube token check failed (${res.status}): ${JSON.stringify(body)}`);
  const ch = body.items?.[0]?.snippet?.title || '(unknown channel)';
  console.log(`✓ YouTube OAuth token valid for channel: ${ch}`);
  appendSummary(`- **YouTube OAuth:** valid (\`${ch}\`)`);
  process.exit(0);
}

const deckFile = arg('--deck');
const video = arg('--video');
if (!deckFile || (!video && !flag('--dry-run'))) {
  console.error('usage: publish-youtube.mjs --deck decks/x.json --video out/x.mp4 [--thumb out/x-thumb.jpg] [--meta out/x.meta.json] [--privacy unlisted] [--dry-run]');
  process.exit(2);
}
if (!['private', 'unlisted', 'public'].includes(PRIVACY)) {
  console.error(`invalid --privacy "${PRIVACY}" (expected private, unlisted, or public)`);
  process.exit(2);
}

const deck = JSON.parse(readFileSync(deckFile, 'utf8'));
const meta = loadMeta(deck, { metaPath: arg('--meta') });
const status = {
  privacyStatus: PUBLISH_AT ? 'private' : PRIVACY,
  selfDeclaredMadeForKids: false,
  ...(PUBLISH_AT ? { publishAt: PUBLISH_AT } : {}),
  ...(process.env.YT_SYNTHETIC_MEDIA === 'true' ? { containsSyntheticMedia: true } : {}),
};
const payload = {
  snippet: {
    title: meta.youtube.title,
    description: meta.youtube.description,
    tags: meta.youtube.tags,
    categoryId: meta.youtube.categoryId,
    defaultLanguage: meta.youtube.defaultLanguage || 'hi',
    defaultAudioLanguage: meta.youtube.defaultLanguage || 'hi',
  },
  status,
};

if (flag('--dry-run')) {
  console.log(JSON.stringify(payload, null, 2));
  process.exit(0);
}
if (!YT_CLIENT_ID || !YT_CLIENT_SECRET || !YT_REFRESH_TOKEN) {
  console.log('YT_CLIENT_ID / YT_CLIENT_SECRET / YT_REFRESH_TOKEN not set: skipping YouTube publish');
  process.exit(0);
}
const existing = !flag('--force') ? getPublishedRecord(deck.id, 'youtube', STATE_FILE || undefined) : null;
if (existing) {
  console.log(`• ${deck.id} already published to YouTube (${existing.url || existing.id}); pass --force to repost`);
  setOutput('url', existing.url || '');
  setOutput('id', existing.id || '');
  setOutput('skipped', 'true');
  process.exit(0);
}

const size = statSync(video).size;
const accessToken = await getAccessToken();

// Step 1: initiate resumable upload session
const initRes = await fetchWithRetry('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json; charset=UTF-8',
    'X-Upload-Content-Length': String(size),
    'X-Upload-Content-Type': 'video/mp4',
  },
  body: JSON.stringify(payload),
}, { label: 'youtube resumable init' });

if (!initRes.ok) {
  throw new Error(`YouTube upload init failed (${initRes.status}): ${await initRes.text()}`);
}
const uploadUrl = initRes.headers.get('location');
if (!uploadUrl) throw new Error('YouTube upload init did not return a Location header');
console.log(`• uploading ${(size / 1048576).toFixed(1)} MB to YouTube (${status.privacyStatus})…`);

// Step 2: stream MP4 bytes to the resumable upload URL
const uploadRes = await fetchWithRetry(uploadUrl, {
  method: 'PUT',
  headers: {
    'Content-Type': 'video/mp4',
    'Content-Length': String(size),
  },
  duplex: 'half',
}, {
  retries: 3,
  delayMs: 3000,
  label: 'youtube video upload',
  bodyFactory: () => Readable.toWeb(createReadStream(video)),
});
const body = await uploadRes.json();
if (!uploadRes.ok || !body.id) {
  throw new Error(`YouTube video upload failed (${uploadRes.status}): ${JSON.stringify(body)}`);
}
const url = `https://youtube.com/shorts/${body.id}`;
const actualPrivacy = body.status?.privacyStatus || status.privacyStatus;

// Step 3: wait briefly for video processing and upload custom Shorts thumbnail if provided
let thumbApplied = false;
if (THUMB_FILE && existsSync(THUMB_FILE)) {
  try {
    console.log('• waiting for YouTube video processing to attach custom thumbnail…');
    const ready = await waitForProcessing(body.id, accessToken, 90000);
    if (!ready) console.warn('⚠ video still processing after 90s; attempting thumbnails.set anyway');
    await uploadThumbnail(body.id, THUMB_FILE, accessToken);
    thumbApplied = true;
    console.log(`✓ custom Shorts thumbnail set (${THUMB_FILE})`);
  } catch (e) {
    console.warn(`⚠ custom thumbnail skipped (${e.message})`);
  }
}

// Step 4: optional engagement question comment
let commentId = null;
if (PUBLISH_AT && process.env.YT_AUTO_COMMENT !== 'false' && meta.youtube.pinnedComment) {
  console.log('• auto-comment skipped: the video stays private until its scheduled time');
} else if (process.env.YT_AUTO_COMMENT !== 'false' && meta.youtube.pinnedComment) {
  try {
    const cRes = await fetchWithRetry('https://www.googleapis.com/youtube/v3/commentThreads?part=snippet', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
      },
      body: JSON.stringify({
        snippet: {
          videoId: body.id,
          topLevelComment: { snippet: { textOriginal: meta.youtube.pinnedComment } },
        },
      }),
    }, { retries: 2, delayMs: 2000, label: 'youtube commentThreads.insert' });
    const cBody = await cRes.json().catch(() => ({}));
    if (cRes.ok && cBody.id) {
      commentId = cBody.id;
      console.log(`• posted engagement comment ${commentId}`);
    } else if (cRes.status === 403) {
      console.warn('⚠ auto-comment skipped (403): add https://www.googleapis.com/auth/youtube.force-ssl scope when rotating YT_REFRESH_TOKEN to enable');
    } else {
      console.warn(`⚠ auto-comment failed (${cRes.status}): ${JSON.stringify(cBody)}`);
    }
  } catch (e) {
    console.warn(`⚠ auto-comment skipped: ${e.message}`);
  }
}

recordPublished(deck.id, 'youtube', {
  id: body.id,
  url,
  privacy: actualPrivacy,
  title: meta.youtube.title,
  thumbApplied,
  ...(PUBLISH_AT ? { publishAt: PUBLISH_AT } : {}),
  ...(commentId ? { commentId } : {}),
}, {
  file: STATE_FILE || undefined,
  patchFile: PATCH_FILE || null,
});
setOutput('id', body.id);
setOutput('url', url);
setOutput('privacy', actualPrivacy);
console.log(`✓ uploaded YouTube Short ${body.id} (${actualPrivacy})  ${url}`);
appendSummary(`### YouTube Short\n- **URL:** ${url}\n- **Title:** ${meta.youtube.title}\n- **Privacy:** \`${actualPrivacy}\`${PUBLISH_AT ? ` (goes public ${PUBLISH_AT})` : ''}${thumbApplied ? '\n- **Thumbnail:** custom 9:16 applied' : ''}${commentId ? `\n- **Comment ID:** \`${commentId}\`` : ''}`);
})();
}
