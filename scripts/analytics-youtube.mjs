#!/usr/bin/env node
// Daily YouTube channel & Shorts analytics engine using existing youtube.readonly OAuth scope.
// Costs only 3 YouTube Data API units per run (channels.list + playlistItems.list + videos.list).
// Saves rolling 90-day snapshots to analytics/history.json and selection feedback to analytics/insights.json.
//
//   node scripts/analytics-youtube.mjs [--max 50] [--dry-run] [--quiet] [--out-dir analytics]
// Env: YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { appendSummary, fetchWithRetry, readPublishedState, ROOT } from './publish-state.mjs';

const RETENTION_DAYS = 90;
const MIN_BUCKET_SIZE = 3; // cold-start guardrail: avoid penalizing small samples

/** Parse ISO-8601 duration (e.g. "PT52S", "PT1M4S") into seconds. */
export function parseIsoDurationSec(iso) {
  if (!iso || typeof iso !== 'string') return 0;
  const m = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!m) return 0;
  return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
}

/** Map a title/deck text to a coarse topic archetype for performance grouping. */
export function classifyCategory(text) {
  const s = String(text || '').toLowerCase();
  if (/\b(bank|upi|payment|paytm|baroda|hdfc|icici|sbi|visa|stripe|checkout|fintech|double[- ]spend|idempotenc|cibil|credit card|autopay)\b/.test(s)) return 'banking-payments';
  if (/\b(indigo|airline|flight|airport|telecom|jio|airtel|verizon|at&t|power grid|blackout|grid|rail|train|irctc|tatkal|fastag|gnss|metro|zepto|blinkit|zomato|swiggy|ondc|dark[- ]store)\b/.test(s)) return 'infra-realworld';
  if (/\b(ai\b|llm|agent|openai|chatgpt|claude|gemini|gpu|inference|context rot|rag|prompt injection|workflow|pipedream|deepfake|diffusion|npu|whisper)\b/.test(s)) return 'ai-automation';
  if (/\b(meta|instagram|whatsapp|facebook|youtube|apple|icloud|google|twitter|x\.com|spotify|netflix|discord|slack|truecaller|maps|smart tv)\b/.test(s)) return 'consumer-app';
  if (/\b(icloud|auth|oauth|login|password|tls|ssl|cert|security|breach|503|ddos|hack|scam|phish|passkey|esim|sim[- ]swap|aadhaar|digilocker|quishing|incognito|2fa|totp)\b/.test(s)) return 'security-auth';
  if (/\b(azure|aws|gcp|cloud|cloudflare|bgp|dns|rpki|cdn|kubernetes|k8s|docker|redis|kafka|database|postgres|cache|retry|webhook|oom)\b/.test(s)) return 'cloud-systems';
  return 'evergreen-system';
}

/** Classify hook style from the deck hook beat (falls back to title heuristics). */
export function classifyHookStyle(deck, title = '') {
  const isV2 = Array.isArray(deck?.beats);
  const hook = isV2 ? deck.beats[0] : deck?.beats?.hook;
  if (!isV2 && hook?.counter?.to && Number(hook.counter.to) > 0) return 'numeric-counter';
  const hookText = isV2 ? `${deck?.thumbnail?.headline || ''} ${hook?.headlineTop || ''} ${hook?.headlineBottom || ''}` : (hook?.title || '');
  const text = `${hookText} ${title}`.trim();
  if (/\?|कैसे|kyun|kaise|why|what broke/i.test(text)) return 'question';
  if (/\b(breaking|outage|down|crash|failed)\b/i.test(text)) return 'breaking-news';
  return 'statement';
}

/** Extract title structure signals linked to Shorts reach and click-through. */
export function extractTitleSignals(title = '') {
  const s = String(title || '');
  const hasQuestion = /\?|kyun|kaise|kya\b|why\b|what\b|how\b/i.test(s);
  const hasHinglish = /\b(kyun|kaise|hua|gayi|gayin|gaya|pura|kya|band|mein|raha|rahi|sirf|ek)\b|[\u0900-\u097F]/i.test(s);
  const hasNumber = /\b\d+(?:\s*(?:h|hr|hrs|hour|hours|m|min|mins|s|sec|k|m|%|x|error|503|500|502|504|404|429))?\b/i.test(s.replace(/\b20\d\d\b/g, ''));
  const cleanLen = s.replace(/#shorts\b/gi, '').trim().length;
  const titleLenBucket = cleanLen <= 55 ? 'short<=55' : cleanLen <= 75 ? 'mid-56-75' : 'long>75';
  return { hasQuestion, hasHinglish, hasNumber, titleLenBucket };
}

/** Classify duration into tuning buckets for StoryDeck v2 (20-42s) and legacy v1 Shorts. */
export function classifyDurationBucket(sec) {
  if (!sec || sec <= 0) return 'unknown';
  if (sec <= 25) return '<=25s';
  if (sec <= 32) return '26-32s';
  if (sec <= 42) return '33-42s';
  if (sec <= 52) return '43-52s';
  return '>52s';
}

/** Map an ISO UTC timestamp to an IST posting window label. */
export function istSlotLabel(iso) {
  if (!iso) return 'unknown';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'unknown';
  const istHour = new Date(ms + 5.5 * 3600 * 1000).getUTCHours();
  if (istHour >= 5 && istHour <= 10) return 'morning-ist';
  if (istHour >= 11 && istHour <= 16) return 'afternoon-ist';
  if (istHour >= 17 && istHour <= 23) return 'evening-ist';
  return 'late-night-ist';
}

/** Load local decks indexed by deck id and map YouTube video ID -> deck metadata. */
export function loadDeckLookup(decksDir = path.join(ROOT, 'decks'), pubState = readPublishedState()) {
  const byDeckId = new Map();
  if (existsSync(decksDir)) {
    for (const f of readdirSync(decksDir).filter((x) => x.endsWith('.json'))) {
      try {
        const d = JSON.parse(readFileSync(path.join(decksDir, f), 'utf8'));
        if (d?.id) byDeckId.set(d.id, d);
      } catch {
        // ignore unreadable deck files
      }
    }
  }
  const byYtId = new Map();
  for (const [deckId, entry] of Object.entries(pubState || {})) {
    const ytId = entry?.youtube?.id;
    if (ytId) {
      byYtId.set(ytId, {
        deckId,
        deck: byDeckId.get(deckId) || null,
        publishedMeta: entry.youtube,
      });
    }
  }
  return byYtId;
}

const avg = (arr, fn) => (arr.length ? arr.reduce((s, x) => s + fn(x), 0) / arr.length : 0);
const round2 = (n) => Math.round(n * 100) / 100;

function summarizeBuckets(items, keyFn) {
  const map = new Map();
  for (const it of items) {
    const k = keyFn(it);
    if (!k || k === 'unknown') continue;
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(it);
  }
  return [...map.entries()]
    .map(([key, list]) => ({
      key,
      count: list.length,
      avgScore: round2(avg(list, (x) => x.score)),
      avgViews: Math.round(avg(list, (x) => x.views)),
      avgViewsPerHour: round2(avg(list, (x) => x.viewsPerHour)),
      avgEngagementPct: round2(avg(list, (x) => x.engagementRate * 100)),
    }))
    .sort((a, b) => b.avgScore - a.avgScore);
}

/**
 * Pure analytics builder: updates daily history, scores public Shorts, computes category/hook/slot/duration
 * insights with cold-start guardrails, and produces both promptSummary and a Markdown digest.
 */
export function buildInsights({
  videos = [],
  history = null,
  deckByYtId = new Map(),
  nowIso = new Date().toISOString(),
  channelTitle = 'Channel',
  channelStats = {},
}) {
  const prevSnapshots = Array.isArray(history?.snapshots) ? history.snapshots : [];
  const today = nowIso.slice(0, 10);
  const cutoffMs = Date.parse(nowIso) - RETENTION_DAYS * 86400 * 1000;

  // Compare against the most recent snapshot from an earlier day (sorted by date, not input order).
  const sortedPrev = [...prevSnapshots].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  const prevSnap = [...sortedPrev].reverse().find((s) => s.date < today) || sortedPrev[sortedPrev.length - 1] || null;
  const prevById = prevSnap?.videos || {};
  const nowMs = Date.parse(nowIso);

  const enriched = videos.map((v) => {
    const linked = deckByYtId.get(v.id);
    const deck = linked?.deck || null;
    const publishedMs = Date.parse(v.publishedAt || nowIso);
    const ageHours = Math.max(1, (nowMs - (Number.isFinite(publishedMs) ? publishedMs : nowMs)) / 3600000);
    const prev = prevById[v.id];
    const deltaViews = prev ? Math.max(0, v.views - Number(prev.views || 0)) : null;
    const viewsPerHour = v.views / Math.min(ageHours, 168); // cap denominator at 7d so older evergreens stay comparable
    const likeRate = v.views > 0 ? v.likes / v.views : 0;
    const commentRate = v.views > 0 ? v.comments / v.views : 0;
    const engagementRate = v.views > 0 ? (v.likes + v.comments * 3) / v.views : 0;
    const beatsArr = deck ? (Array.isArray(deck.beats) ? deck.beats : Object.values(deck.beats || {})) : [];
    const durationSec = v.durationSec || beatsArr.reduce((s, b) => s + Number(b?.duration || 0), 0);
    const hookTitle = Array.isArray(deck?.beats) ? (deck.thumbnail?.headline || deck.beats[0]?.headlineTop || '') : (deck?.beats?.hook?.title || '');
    const category = classifyCategory(`${v.title} ${hookTitle} ${deck?.id || ''}`);
    const hookStyle = classifyHookStyle(deck, v.title);
    const durationBucket = classifyDurationBucket(durationSec);
    const slotIst = istSlotLabel(v.publishedAt);
    const signals = extractTitleSignals(v.title);
    const theme = deck?.theme || (Array.isArray(deck?.beats) ? 'sky-grid' : 'unknown');
    const schemaVersion = deck ? (Array.isArray(deck?.beats) ? 'v2-story' : 'v1-legacy') : 'unknown';
    return {
      id: v.id,
      deckId: linked?.deckId || null,
      title: v.title,
      privacy: v.privacy || 'unknown',
      publishedAt: v.publishedAt || '',
      date: (v.publishedAt || '').slice(0, 10),
      ageHours: round2(ageHours),
      views: v.views,
      likes: v.likes,
      comments: v.comments,
      deltaViews,
      viewsPerHour: round2(viewsPerHour),
      likeRate: round2(likeRate),
      commentRate: round2(commentRate),
      engagementRate: round2(engagementRate),
      durationSec: Math.round(durationSec),
      durationBucket,
      category,
      hookStyle,
      slotIst,
      theme,
      schemaVersion,
      signals,
    };
  });

  // Score only public videos for winner/loser selection so unlisted/private noise doesn't bias prompts.
  const publicVideos = enriched.filter((v) => v.privacy === 'public');
  const maxViews = Math.max(1, ...publicVideos.map((v) => v.views));
  const maxVph = Math.max(1, ...publicVideos.map((v) => v.viewsPerHour));
  const maxEng = Math.max(0.01, ...publicVideos.map((v) => v.engagementRate));

  for (const v of enriched) {
    v.score = v.privacy === 'public'
      ? round2(
          (v.views / maxViews) * 40 +
          (v.viewsPerHour / maxVph) * 40 +
          (v.engagementRate / maxEng) * 20
        )
      : 0;
  }

  const rankedPublic = [...publicVideos].sort((a, b) => b.score - a.score || b.views - a.views);
  const topVideos = rankedPublic.slice(0, 5);
  const bottomVideos = rankedPublic.length >= 4 ? [...rankedPublic].slice(-3).reverse() : [];

  const categoryBuckets = summarizeBuckets(rankedPublic, (v) => v.category);
  const hookBuckets = summarizeBuckets(rankedPublic, (v) => v.hookStyle);
  const slotBuckets = summarizeBuckets(rankedPublic, (v) => v.slotIst);
  const durationBuckets = summarizeBuckets(rankedPublic, (v) => v.durationBucket);
  const themeBuckets = summarizeBuckets(rankedPublic, (v) => v.theme);
  const versionBuckets = summarizeBuckets(rankedPublic, (v) => v.schemaVersion);

  const signalCompare = (label, pred) => {
    const yes = rankedPublic.filter(pred);
    const no = rankedPublic.filter((v) => !pred(v));
    if (yes.length < 2 || no.length < 2) return null;
    const yesAvg = round2(avg(yes, (v) => v.views));
    const noAvg = round2(avg(no, (v) => v.views));
    const lift = noAvg > 0 ? round2(yesAvg / noAvg) : yesAvg > 0 ? yesAvg : 1;
    return { signal: label, withCount: yes.length, withAvgViews: yesAvg, withoutCount: no.length, withoutAvgViews: noAvg, lift };
  };
  const reachSignals = [
    signalCompare('question-title', (v) => v.signals?.hasQuestion),
    signalCompare('hinglish-title', (v) => v.signals?.hasHinglish),
    signalCompare('number-or-error-code', (v) => v.signals?.hasNumber),
  ].filter(Boolean).sort((a, b) => b.lift - a.lift);
  const titleLenBuckets = summarizeBuckets(rankedPublic, (v) => v.signals?.titleLenBucket);

  const qualifiedCats = categoryBuckets.filter((b) => b.count >= MIN_BUCKET_SIZE);
  const bestCategories = qualifiedCats.slice(0, 2);
  const avoidCategories = qualifiedCats.length >= 2 ? qualifiedCats.slice(-1).filter((b) => b.avgScore < qualifiedCats[0].avgScore * 0.6) : [];
  const bestHooks = hookBuckets.filter((b) => b.count >= MIN_BUCKET_SIZE).slice(0, 1);
  const bestSlots = slotBuckets.filter((b) => b.count >= MIN_BUCKET_SIZE).slice(0, 1);
  const bestDurations = durationBuckets.filter((b) => b.count >= MIN_BUCKET_SIZE).slice(0, 1);
  const bestThemes = themeBuckets.filter((b) => b.count >= MIN_BUCKET_SIZE).slice(0, 2);

  const promptSummary = [];
  if (topVideos.length) {
    const topStr = topVideos.slice(0, 3).map((v) => `"${v.title}" (${v.views} views, ${v.category}, ${v.hookStyle})`).join('; ');
    promptSummary.push(`Top-performing Shorts: ${topStr}. Favor similar high-intent search phrasing, recognizable brand impact, and punchy angles.`);
  }
  if (bottomVideos.length) {
    const botStr = bottomVideos.map((v) => `"${v.title}" (${v.views} views, ${v.category})`).join('; ');
    promptSummary.push(`Lowest-performing public Shorts: ${botStr}. Avoid repeating weak framing or niche topics without clear consumer/developer impact.`);
  }
  if (bestCategories.length) {
    promptSummary.push(`Winning categories (>=${MIN_BUCKET_SIZE} public videos): ${bestCategories.map((b) => `${b.key} (avg ${b.avgViews} views, score ${b.avgScore})`).join(', ')}.`);
  }
  if (avoidCategories.length) {
    promptSummary.push(`Underperforming category (>=${MIN_BUCKET_SIZE} public videos): ${avoidCategories.map((b) => `${b.key} (avg ${b.avgViews} views)`).join(', ')} — only pick if breaking/major.`);
  }
  if (bestHooks.length) {
    promptSummary.push(`Best hook style: ${bestHooks[0].key} (avg ${bestHooks[0].avgViews} views).`);
  }
  if (bestThemes.length) {
    promptSummary.push(`Top visual theme(s): ${bestThemes.map((b) => `${b.key} (avg ${b.avgViews} views)`).join(', ')}.`);
  }
  if (bestDurations.length) {
    promptSummary.push(`Target duration bucket: ${bestDurations[0].key} (avg ${bestDurations[0].avgViews} views).`);
  }
  if (bestSlots.length) {
    promptSummary.push(`Best IST posting window: ${bestSlots[0].key} (avg ${bestSlots[0].avgViews} views).`);
  }
  const strongDrivers = reachSignals.filter((r) => r.lift >= 1.3);
  if (strongDrivers.length) {
    promptSummary.push(`Proven reach drivers: ${strongDrivers.map((r) => `${r.signal} (${r.withAvgViews} vs ${r.withoutAvgViews} avg views, ${r.lift}x lift)`).join('; ')}.`);
  }
  const weakDrivers = reachSignals.filter((r) => r.lift <= 0.7);
  if (weakDrivers.length) {
    promptSummary.push(`Signals hurting reach: ${weakDrivers.map((r) => `${r.signal} (${r.withAvgViews} vs ${r.withoutAvgViews} avg views)`).join('; ')}.`);
  }
  if (titleLenBuckets.length && titleLenBuckets[0].count >= MIN_BUCKET_SIZE) {
    promptSummary.push(`Best title length: ${titleLenBuckets[0].key} chars (avg ${titleLenBuckets[0].avgViews} views).`);
  }
  promptSummary.push('Reach rule: never repeat a recently covered brand/incident — fresh topics consistently outperform duplicate follow-ups.');
  if (rankedPublic.length < 5) {
    promptSummary.push(`Sample size is still small (${rankedPublic.length} public Shorts) — keep exploring diverse tech, AI, and fintech topics while doubling down on strong early hooks.`);
  }

  // Update rolling 90-day daily snapshot log (one snapshot per UTC day).
  const snapVideos = {};
  for (const v of enriched) {
    snapVideos[v.id] = { views: v.views, likes: v.likes, comments: v.comments, privacy: v.privacy };
  }
  const todaySnap = {
    date: today,
    capturedAt: nowIso,
    totalVideos: enriched.length,
    totalViews: enriched.reduce((s, v) => s + v.views, 0),
    videos: snapVideos,
  };
  const nextSnapshots = prevSnapshots
    .filter((s) => s.date !== today && Date.parse(s.capturedAt || `${s.date}T00:00:00Z`) >= cutoffMs)
    .concat(todaySnap)
    .sort((a, b) => a.date.localeCompare(b.date));

  const nextHistory = {
    channel: channelTitle,
    updatedAt: nowIso,
    snapshots: nextSnapshots,
  };

  const insights = {
    updatedAt: nowIso,
    channel: channelTitle,
    sample: {
      totalVideos: enriched.length,
      publicVideos: rankedPublic.length,
      minBucketSize: MIN_BUCKET_SIZE,
      comparedToDate: prevSnap?.date || null,
    },
    topVideos: topVideos.map((v) => ({
      id: v.id,
      deckId: v.deckId,
      title: v.title,
      views: v.views,
      deltaViews: v.deltaViews,
      likes: v.likes,
      comments: v.comments,
      viewsPerHour: v.viewsPerHour,
      score: v.score,
      category: v.category,
      hookStyle: v.hookStyle,
      durationSec: v.durationSec,
      slotIst: v.slotIst,
    })),
    bottomVideos: bottomVideos.map((v) => ({
      id: v.id,
      deckId: v.deckId,
      title: v.title,
      views: v.views,
      score: v.score,
      category: v.category,
      hookStyle: v.hookStyle,
      durationSec: v.durationSec,
      slotIst: v.slotIst,
    })),
    buckets: {
      categories: categoryBuckets,
      hooks: hookBuckets,
      slots: slotBuckets,
      durations: durationBuckets,
      themes: themeBuckets,
      versions: versionBuckets,
      titleLengths: titleLenBuckets,
    },
    reachSignals,
    bestCategories,
    avoidCategories,
    bestHooks,
    bestThemes,
    bestSlots,
    bestDurations,
    promptSummary,
  };

  const totalViews = enriched.reduce((s, v) => s + v.views, 0);
  const totalDelta = enriched.some((v) => v.deltaViews != null)
    ? enriched.reduce((s, v) => s + (v.deltaViews || 0), 0)
    : null;
  const rows = [...enriched]
    .sort((a, b) => b.views - a.views)
    .map((v) => {
      const deltaStr = v.deltaViews == null ? '—' : v.deltaViews > 0 ? `+${v.deltaViews}` : '0';
      return `| [${v.title.replace(/\|/g, ' ')}](https://youtube.com/shorts/${v.id}) | \`${v.privacy}\` | \`${v.category}\` | ${v.date} | **${v.views.toLocaleString('en-US')}** | ${deltaStr} | ${v.likes} | ${v.comments} | ${v.score || '—'} |`;
    });

  const report = [
    `## 📊 Daily YouTube Analytics: ${channelTitle}`,
    '',
    `- **Subscribers:** ${Number(channelStats.subscriberCount || 0).toLocaleString('en-US')}  ·  **Channel Views:** ${Number(channelStats.viewCount || 0).toLocaleString('en-US')}  ·  **Total Videos:** ${channelStats.videoCount || enriched.length}`,
    `- **Tracked Uploads:** ${enriched.length} (${rankedPublic.length} public)  ·  **Views:** ${totalViews.toLocaleString('en-US')}${totalDelta != null ? ` (**+${totalDelta.toLocaleString('en-US')}** since ${prevSnap?.date})` : ''}`,
    '',
    '### Actionable Feedback Fed Into Next Runs',
    ...(promptSummary.length ? promptSummary.map((l) => `- ${l}`) : ['- Not enough public videos yet for automated bias rules.']),
    '',
    '| Video | Privacy | Category | Date | Views | Δ | Likes | Comments | Score |',
    '| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: |',
    ...(rows.length ? rows : ['| (no uploads yet) | - | - | - | 0 | — | 0 | 0 | — |']),
  ].join('\n');

  return { history: nextHistory, insights, report };
}

async function runCli() {
  const argv = process.argv.slice(2);
  const flag = (k) => argv.includes(k);
  const arg = (k, d = null) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
  const MAX = Math.max(1, Math.min(50, +arg('--max', '50') || 50));
  const DRY_RUN = flag('--dry-run');
  const QUIET = flag('--quiet') || /^(1|true)$/i.test(process.env.ANALYTICS_QUIET || '');
  const OUT_DIR = path.resolve(arg('--out-dir', path.join(ROOT, 'analytics')));
  const HISTORY_FILE = path.join(OUT_DIR, 'history.json');
  const INSIGHTS_FILE = path.join(OUT_DIR, 'insights.json');

  const { YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN } = process.env;
  if (!YT_CLIENT_ID || !YT_CLIENT_SECRET || !YT_REFRESH_TOKEN) {
    console.log('YT_CLIENT_ID / YT_CLIENT_SECRET / YT_REFRESH_TOKEN not set: skipping YouTube analytics');
    process.exit(0);
  }

  const tokRes = await fetchWithRetry('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: YT_CLIENT_ID,
      client_secret: YT_CLIENT_SECRET,
      refresh_token: YT_REFRESH_TOKEN,
      grant_type: 'refresh_token',
    }).toString(),
  }, { label: 'youtube oauth refresh' });
  const tokBody = await tokRes.json();
  if (!tokRes.ok || !tokBody.access_token) {
    throw new Error(`YouTube OAuth refresh failed (${tokRes.status}): ${JSON.stringify(tokBody)}`);
  }
  const headers = { Authorization: `Bearer ${tokBody.access_token}` };

  const ytGet = async (endpoint) => {
    const res = await fetchWithRetry(`https://www.googleapis.com/youtube/v3/${endpoint}`, { headers }, { label: `youtube ${endpoint.split('?')[0]}` });
    const body = await res.json();
    if (!res.ok) throw new Error(`YouTube API (${res.status}): ${JSON.stringify(body)}`);
    return body;
  };

  const chData = await ytGet('channels?part=snippet,statistics,contentDetails&mine=true');
  const ch = chData.items?.[0];
  if (!ch) {
    console.log('No YouTube channel found for this OAuth account.');
    process.exit(0);
  }

  const uploadsId = ch.contentDetails?.relatedPlaylists?.uploads;
  const stats = ch.statistics || {};
  let videos = [];
  if (uploadsId) {
    const pl = await ytGet(`playlistItems?part=contentDetails&playlistId=${encodeURIComponent(uploadsId)}&maxResults=${MAX}`);
    const ids = (pl.items || []).map((x) => x.contentDetails?.videoId).filter(Boolean);
    if (ids.length) {
      const vData = await ytGet(`videos?part=snippet,statistics,status,contentDetails&id=${ids.join(',')}`);
      videos = (vData.items || []).map((v) => ({
        id: v.id,
        title: v.snippet?.title || '',
        privacy: v.status?.privacyStatus || '?',
        publishedAt: v.snippet?.publishedAt || '',
        durationSec: parseIsoDurationSec(v.contentDetails?.duration),
        views: Number(v.statistics?.viewCount || 0),
        likes: Number(v.statistics?.likeCount || 0),
        comments: Number(v.statistics?.commentCount || 0),
      }));
    }
  }

  const prevHistory = existsSync(HISTORY_FILE) ? JSON.parse(readFileSync(HISTORY_FILE, 'utf8')) : null;
  const deckByYtId = loadDeckLookup();
  const { history, insights, report } = buildInsights({
    videos,
    history: prevHistory,
    deckByYtId,
    channelTitle: ch.snippet?.title || 'Channel',
    channelStats: stats,
  });

  if (!DRY_RUN) {
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(HISTORY_FILE, `${JSON.stringify(history, null, 2)}\n`);
    writeFileSync(INSIGHTS_FILE, `${JSON.stringify(insights, null, 2)}\n`);
    console.log(`✓ saved ${path.relative(ROOT, HISTORY_FILE)} (${history.snapshots.length} snapshots) and ${path.relative(ROOT, INSIGHTS_FILE)}`);
  } else {
    console.log('• dry-run: skipped writing analytics files');
  }

  if (QUIET) {
    console.log('• quiet mode: suppressed analytics report output');
  } else {
    console.log(report);
    appendSummary(report);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  runCli().catch((err) => {
    console.error(`✗ ${err.message || err}`);
    process.exit(1);
  });
}
