#!/usr/bin/env node
// Channel cleanup & custom thumbnail backfill for YouTube Shorts.
// Keeps the top N videos by views, upgrades their custom 1080x1920 thumbnails (and optionally tightens titles),
// and cleans up (deletes or makes private) the remaining clutter videos.
//
//   node scripts/manage-youtube.mjs [--keep 5] [--cleanup-mode delete|private|skip] [--retitle-kept] [--update-thumbs] [--dry-run]
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appendSummary, fetchWithRetry, loadMeta, sleep } from './publish-state.mjs';
import { getAccessToken, uploadThumbnail } from './publish-youtube.mjs';
import { renderThumbnail, renderThumbnailBundle } from './render-thumbnail.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const argv = process.argv.slice(2);
const flag = (k) => argv.includes(k);
const arg = (k, d = null) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };

const rawKeep = Number(arg('--keep', '5'));
const KEEP_COUNT = Math.max(0, Number.isFinite(rawKeep) ? rawKeep : 5);
const CLEANUP_MODE = (arg('--cleanup-mode', 'delete') || 'delete').toLowerCase();
const UPDATE_THUMBS = !flag('--no-thumbs');
const RETITLE_KEPT = flag('--retitle-kept');
const DRY_RUN = flag('--dry-run');
const PATCH_VIDEO = arg('--patch-video', null);
const PATCH_DECK = arg('--deck', null);

if (!['delete', 'private', 'skip'].includes(CLEANUP_MODE)) {
  console.error(`invalid --cleanup-mode "${CLEANUP_MODE}" (expected delete, private, or skip)`);
  process.exit(2);
}

const { YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN } = process.env;
if (!YT_CLIENT_ID || !YT_CLIENT_SECRET || !YT_REFRESH_TOKEN) {
  console.error('✗ YT_CLIENT_ID, YT_CLIENT_SECRET, and YT_REFRESH_TOKEN are required');
  process.exit(1);
}

function buildThumbnailSpec(title = '') {
  const t = String(title);
  if (/indian bank/i.test(t)) {
    return { kicker: 'BANK OUTAGE', headline: 'Indian Bank Down Why?', highlight: 'Down', stat: '1.2 Cr Hit', emoji: '🏦', accent: 'coral' };
  }
  if (/bank of baroda/i.test(t)) {
    return { kicker: 'BANK OUTAGE', headline: 'Bank of Baroda 24h Crash', highlight: '24h Crash', stat: '24 HR DOWN', emoji: '💳', accent: 'coral' };
  }
  if (/kotak/i.test(t)) {
    return { kicker: 'APP LOCKDOWN', headline: 'Kotak App Kyun Ruka?', highlight: 'Kyun Ruka?', stat: 'CLOUD LOCK', emoji: '🔒', accent: 'amber' };
  }
  if (/icloud|apple/i.test(t)) {
    return { kicker: 'APPLE 503', headline: 'iCloud Login Failed Why?', highlight: '503 Error', stat: 'AUTH DOWN', emoji: '🍏', accent: 'blue' };
  }
  if (/upi|payment|paytm|phonepe/i.test(t)) {
    return { kicker: 'UPI SECRET', headline: 'UPI System Truth', highlight: 'UPI', stat: 'EXPLAINED', emoji: '🛡️', accent: 'emerald' };
  }
  const clean = t.replace(/#shorts\b/gi, '').split(/[:|]/)[0].trim().slice(0, 38) || 'Tech Breakdown';
  const words = clean.split(/\s+/);
  return {
    kicker: 'TECH EXPLAINED',
    headline: clean,
    highlight: words[0] || '',
    stat: 'WATCH NOW',
    emoji: '⚡',
    accent: 'blue',
  };
}

function compactTitle(title = '') {
  const t = String(title);
  if (/indian bank/i.test(t) && /1\.2 crore/i.test(t)) return 'Indian Bank Net Banking Down: 1.2 Cr Users Hit #Shorts';
  if (/indian bank/i.test(t)) return 'Indian Bank Server Down 24h: Kya Hua Tha? #Shorts';
  if (/bank of baroda/i.test(t) && /24 hours/i.test(t)) return 'Bank of Baroda 24h Outage: Kyun Ruka System? #Shorts';
  if (/bank of baroda/i.test(t)) return 'Bank of Baroda App Down: Asli Wajah Kya Thi? #Shorts';
  if (/kotak/i.test(t)) return 'Kotak Bank App Down: Security Lockdown Kyun? #Shorts';
  if (/icloud/i.test(t)) return 'Apple iCloud 503 Crash: Login Kyun Fail Hua? #Shorts';
  const base = t.replace(/#shorts\b/gi, '').split(':')[0].trim().slice(0, 50).trim();
  return `${base} #Shorts`;
}

const accessToken = await getAccessToken();
const headers = { Authorization: `Bearer ${accessToken}` };

if (PATCH_VIDEO && PATCH_DECK) {
  const deckAbs = path.resolve(PATCH_DECK);
  if (!existsSync(deckAbs)) throw new Error(`Deck not found: ${deckAbs}`);
  const deck = JSON.parse(readFileSync(deckAbs, 'utf8'));
  const meta = loadMeta(deck);
  if (DRY_RUN) {
    console.log(JSON.stringify({ id: PATCH_VIDEO, snippet: meta.youtube }, null, 2));
    process.exit(0);
  }
  const uRes = await fetchWithRetry('https://www.googleapis.com/youtube/v3/videos?part=snippet', {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({
      id: PATCH_VIDEO,
      snippet: {
        title: meta.youtube.title,
        description: meta.youtube.description,
        tags: meta.youtube.tags,
        categoryId: meta.youtube.categoryId || '28',
        defaultLanguage: 'hi',
        defaultAudioLanguage: 'hi',
      },
    }),
  }, { label: 'youtube videos.update patch' });
  const uBody = await uRes.json().catch(() => ({}));
  if (!uRes.ok) throw new Error(`videos.update failed (${uRes.status}): ${JSON.stringify(uBody)}`);
  if (UPDATE_THUMBS && deck.thumbnail) {
    const thumbDir = path.join(root, 'out', 'backfill-thumbs');
    mkdirSync(thumbDir, { recursive: true });
    const outPath = path.join(thumbDir, `${PATCH_VIDEO}.jpg`);
    const serveUrl = await renderThumbnailBundle();
    const sceneImage = deck.thumbnail.sceneImage || deck.beats?.[0]?.sceneImage || '';
    await renderThumbnail({
      kicker: deck.thumbnail.kicker,
      headline: deck.thumbnail.headline,
      highlight: deck.thumbnail.highlight || '',
      stat: deck.thumbnail.stat,
      emoji: deck.thumbnail.emoji,
      accent: deck.thumbnail.accent || 'coral',
      handle: deck.channelHandle || '@SystemSecretIN',
      ...(sceneImage ? { sceneImage } : {}),
    }, outPath, serveUrl);
    await uploadThumbnail(PATCH_VIDEO, outPath, accessToken);
    console.log(`✓ updated thumbnail on ${PATCH_VIDEO}`);
  }
  console.log(`✓ patched YouTube video ${PATCH_VIDEO}: "${meta.youtube.title}"`);
  appendSummary(`### Patched Live YouTube Short (\`${PATCH_VIDEO}\`)\n- **Title:** ${meta.youtube.title}\n- **Description & Tags:** updated from \`${PATCH_DECK}\``);
  process.exit(0);
}

const ytGet = async (endpoint) => {
  const res = await fetchWithRetry(`https://www.googleapis.com/youtube/v3/${endpoint}`, { headers }, { label: `youtube ${endpoint.split('?')[0]}` });
  const body = await res.json();
  if (!res.ok) throw new Error(`YouTube GET ${endpoint} (${res.status}): ${JSON.stringify(body)}`);
  return body;
};

const chData = await ytGet('channels?part=snippet,statistics,contentDetails&mine=true');
const ch = chData.items?.[0];
if (!ch) throw new Error('No YouTube channel found for this OAuth account');
const uploadsId = ch.contentDetails?.relatedPlaylists?.uploads;
if (!uploadsId) throw new Error('Channel has no uploads playlist');

// Paginate through ALL uploaded videos
const allIds = [];
let pageToken = '';
do {
  const q = `playlistItems?part=contentDetails&playlistId=${encodeURIComponent(uploadsId)}&maxResults=50${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
  const pl = await ytGet(q);
  for (const item of pl.items || []) {
    if (item.contentDetails?.videoId) allIds.push(item.contentDetails.videoId);
  }
  pageToken = pl.nextPageToken || '';
} while (pageToken);

console.log(`• Channel: ${ch.snippet?.title} (${allIds.length} total uploads found)`);

// Fetch snippet + statistics + status in batches of 50
const videos = [];
for (let i = 0; i < allIds.length; i += 50) {
  const chunk = allIds.slice(i, i + 50);
  const vData = await ytGet(`videos?part=snippet,statistics,status&id=${chunk.join(',')}`);
  for (const v of vData.items || []) {
    videos.push({
      id: v.id,
      title: v.snippet?.title || '',
      description: v.snippet?.description || '',
      tags: v.snippet?.tags || [],
      categoryId: v.snippet?.categoryId || '28',
      privacy: v.status?.privacyStatus || 'public',
      publishedAt: v.snippet?.publishedAt || '',
      views: Number(v.statistics?.viewCount || 0),
      likes: Number(v.statistics?.likeCount || 0),
      comments: Number(v.statistics?.commentCount || 0),
    });
  }
}

const publicVideos = videos.filter((v) => v.privacy === 'public');
const ranked = [...publicVideos].sort((a, b) => b.views - a.views || b.likes - a.likes || b.publishedAt.localeCompare(a.publishedAt));
const keepList = ranked.slice(0, KEEP_COUNT);
const keepIds = new Set(keepList.map((v) => v.id));
const cleanupList = videos.filter((v) => !keepIds.has(v.id));

console.log(`\n• Keeping Top ${keepList.length} video(s):`);
for (const v of keepList) {
  console.log(`  KEEP   [${v.id}] views=${v.views} likes=${v.likes} | ${v.title}`);
}
console.log(`\n• Cleanup queue (${CLEANUP_MODE}): ${cleanupList.length} video(s)`);
for (const v of cleanupList.slice(0, 15)) {
  console.log(`  ${CLEANUP_MODE.toUpperCase().padEnd(6)} [${v.id}] views=${v.views} privacy=${v.privacy} | ${v.title.slice(0, 60)}`);
}
if (cleanupList.length > 15) console.log(`  ... and ${cleanupList.length - 15} more`);

if (DRY_RUN) {
  console.log('\n• --dry-run enabled: zero API writes performed.');
  process.exit(0);
}

// 1. Update thumbnails (and optionally compact titles) on kept videos
let thumbsOk = 0;
let retitled = 0;
if (UPDATE_THUMBS && keepList.length) {
  const thumbDir = path.join(root, 'out', 'backfill-thumbs');
  mkdirSync(thumbDir, { recursive: true });
  const serveUrl = await renderThumbnailBundle();
  for (const v of keepList) {
    try {
      const spec = buildThumbnailSpec(v.title);
      const outPath = path.join(thumbDir, `${v.id}.jpg`);
      await renderThumbnail({ ...spec, handle: '@TechDecoded30s' }, outPath, serveUrl);
      await uploadThumbnail(v.id, outPath, accessToken);
      thumbsOk++;
      console.log(`  ✓ thumbnail set for ${v.id} (${spec.kicker}: ${spec.headline})`);
      await sleep(500);
    } catch (e) {
      console.warn(`  ⚠ thumbnail failed for ${v.id}: ${e.message}`);
    }
  }
}

if (RETITLE_KEPT && keepList.length) {
  for (const v of keepList) {
    const nextTitle = compactTitle(v.title);
    if (nextTitle === v.title) continue;
    try {
      const res = await fetchWithRetry('https://www.googleapis.com/youtube/v3/videos?part=snippet', {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({
          id: v.id,
          snippet: {
            title: nextTitle,
            description: v.description,
            tags: v.tags,
            categoryId: v.categoryId,
            defaultLanguage: 'hi',
          },
        }),
      }, { label: 'youtube videos.update title' });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        retitled++;
        console.log(`  ✓ retitled ${v.id} → ${nextTitle}`);
      } else {
        console.warn(`  ⚠ retitle skipped for ${v.id} (${res.status}): ${JSON.stringify(body).slice(0, 180)}`);
      }
      await sleep(400);
    } catch (e) {
      console.warn(`  ⚠ retitle failed for ${v.id}: ${e.message}`);
    }
  }
}

// 2. Clean up non-top-N videos
let cleaned = 0;
let cleanFailed = 0;
if (CLEANUP_MODE !== 'skip' && cleanupList.length) {
  for (const v of cleanupList) {
    try {
      if (CLEANUP_MODE === 'delete') {
        const res = await fetchWithRetry(
          `https://www.googleapis.com/youtube/v3/videos?id=${encodeURIComponent(v.id)}`,
          { method: 'DELETE', headers },
          { retries: 2, delayMs: 2000, label: 'youtube videos.delete' },
        );
        if (res.ok || res.status === 204) {
          cleaned++;
        } else {
          const txt = await res.text().catch(() => '');
          cleanFailed++;
          console.warn(`  ⚠ delete failed for ${v.id} (${res.status}): ${txt.slice(0, 180)}`);
          if (res.status === 403 && /insufficientPermissions|forbidden/i.test(txt)) {
            throw new Error('OAuth token lacks youtube / youtube.force-ssl write permission for delete/private');
          }
        }
      } else if (CLEANUP_MODE === 'private') {
        if (v.privacy === 'private') continue;
        const res = await fetchWithRetry(
          'https://www.googleapis.com/youtube/v3/videos?part=status',
          {
            method: 'PUT',
            headers: { ...headers, 'Content-Type': 'application/json; charset=UTF-8' },
            body: JSON.stringify({ id: v.id, status: { privacyStatus: 'private', selfDeclaredMadeForKids: false } }),
          },
          { retries: 2, delayMs: 2000, label: 'youtube videos.update status' },
        );
        if (res.ok) cleaned++;
        else {
          cleanFailed++;
          console.warn(`  ⚠ privatize failed for ${v.id} (${res.status})`);
        }
      }
      await sleep(350);
    } catch (e) {
      console.error(`✗ Cleanup aborted: ${e.message}`);
      break;
    }
  }
}

console.log(`\n✓ Summary: kept=${keepList.length}, thumbsSet=${thumbsOk}, retitled=${retitled}, cleaned(${CLEANUP_MODE})=${cleaned}, failed=${cleanFailed}`);
appendSummary([
  '## 🧹 YouTube Channel Cleanup & Thumbnail Backfill',
  `- **Kept (Top ${KEEP_COUNT}):** ${keepList.length} video(s)`,
  `- **Custom Thumbnails Set:** ${thumbsOk}/${keepList.length}`,
  `- **Titles Tightened:** ${retitled}/${keepList.length}`,
  `- **Cleaned (${CLEANUP_MODE}):** ${cleaned} (${cleanFailed} failed)`,
].join('\n'));
