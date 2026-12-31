// Shared publishing helpers: retryable fetch, idempotency manifest (published.json), and YT/IG metadata loader.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const DEFAULT_STATE_FILE = path.join(ROOT, 'published.json');
export const DEFAULT_INSIGHTS_FILE = path.join(ROOT, 'analytics', 'insights.json');

export function loadAnalyticsInsights(file = DEFAULT_INSIGHTS_FILE) {
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    console.warn(`⚠ could not parse ${file}: ${e.message}; skipping analytics feedback`);
    return null;
  }
}

export function formatInsightsFeedback(insights) {
  const lines = Array.isArray(insights?.promptSummary) ? insights.promptSummary.filter(Boolean) : [];
  if (!lines.length) return '';
  return `Channel Performance Feedback (updated ${(insights.updatedAt || '').slice(0, 10) || 'recently'}, public Shorts only):\n${lines.map((l) => `- ${l}`).join('\n')}`;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Fetch wrapper with exponential backoff on network errors, 429, and 5xx responses. */
export async function fetchWithRetry(url, init = {}, { retries = 3, delayMs = 2000, label = 'request', bodyFactory = null } = {}) {
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const opts = bodyFactory ? { ...init, body: bodyFactory() } : init;
      const res = await fetch(url, opts);
      if (res.ok || (res.status < 500 && res.status !== 429)) return res;
      const snippet = (await res.clone().text().catch(() => '')).slice(0, 300);
      lastErr = new Error(`${label}: HTTP ${res.status}${snippet ? ` — ${snippet}` : ''}`);
    } catch (e) {
      lastErr = new Error(`${label}: ${e.message || e}`);
    }
    if (attempt < retries) {
      const wait = delayMs * 2 ** (attempt - 1);
      console.warn(`  ↻ ${lastErr.message}; retrying in ${wait} ms (${attempt}/${retries - 1})`);
      await sleep(wait);
    }
  }
  throw lastErr;
}

export function readPublishedState(file = DEFAULT_STATE_FILE) {
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    console.warn(`⚠ could not parse ${file}: ${e.message}; treating as empty`);
    return {};
  }
}

export function getPublishedRecord(deckId, platform, file = DEFAULT_STATE_FILE) {
  return readPublishedState(file)?.[deckId]?.[platform] ?? null;
}

export function recordPublished(deckId, platform, info, { file = DEFAULT_STATE_FILE, patchFile = null } = {}) {
  const entry = { ...info, publishedAt: new Date().toISOString() };
  if (patchFile) {
    writeFileSync(patchFile, `${JSON.stringify({ deckId, platform, entry }, null, 2)}\n`);
    return entry;
  }
  const state = readPublishedState(file);
  state[deckId] ??= {};
  state[deckId][platform] = entry;
  writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`);
  return entry;
}

export function setOutput(key, value) {
  if (process.env.GITHUB_OUTPUT && value != null) {
    appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${String(value).replace(/\r?\n/g, ' ')}\n`);
  }
}

export function appendSummary(markdown) {
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
  }
}

const DEFAULT_HASHTAGS = ['#systemdesign', '#outage', '#sre', '#devops', '#backend', '#softwareengineering', '#techreels'];

/** Load out/<id>.meta.json if present, or synthesize sensible defaults from the deck + optional brief. */
export function loadMeta(deck, { metaPath = null, briefPath = null } = {}) {
  const defaultOutMeta = path.join(ROOT, 'out', `${deck.id}.meta.json`);
  const sidecarMeta = path.join(ROOT, 'decks', 'meta', `${deck.id}.json`);
  const candidate = (metaPath && existsSync(metaPath))
    ? metaPath
    : existsSync(defaultOutMeta)
      ? defaultOutMeta
      : sidecarMeta;
  let meta = {};
  if (existsSync(candidate)) {
    try {
      meta = JSON.parse(readFileSync(candidate, 'utf8'));
    } catch (e) {
      console.warn(`⚠ ignoring unreadable meta file ${candidate}: ${e.message}`);
    }
  }
  const isBreakout = deck.schemaVersion === 6 && Array.isArray(deck.beats) && Array.isArray(deck.words);
  const isPodcastClip = deck.schemaVersion === 5 && typeof deck.clipVideo === 'string';
  const isLongForm = !isBreakout && !isPodcastClip && (deck.schemaVersion === 3 || Array.isArray(deck.sections));
  const isV2 = !isBreakout && !isPodcastClip && !isLongForm && deck.schemaVersion === 2 && Array.isArray(deck.beats);
  const b = deck.beats;
  const s0 = isLongForm ? (deck.sections?.[0] || deck.beats?.[0]) : null;
  const sLast = isLongForm ? (deck.sections?.at(-1) || deck.beats?.at(-1)) : null;
  const hookTitle = isBreakout
    ? (deck.title || deck.thumbnail?.headline || deck.id)
    : isPodcastClip
      ? (deck.title || deck.hookHeadline || deck.thumbnail?.headline || deck.id)
      : isLongForm
        ? (deck.title || deck.thumbnail?.headline || `${s0?.headlineTop || s0?.headline || ''} ${s0?.headlineBottom || ''}`.trim() || deck.id)
        : isV2
          ? (deck.thumbnail?.headline || `${b[0]?.headlineTop || ''} ${b[0]?.headlineBottom || ''}`.trim())
          : b.hook.title;
  const impactLine = isBreakout
    ? (b?.[0]?.line || hookTitle)
    : isPodcastClip
      ? (deck.hookHeadline || hookTitle)
      : isLongForm
        ? (deck.subtitle || s0?.subheadline || sLast?.headlineBottom || sLast?.headline || hookTitle)
        : isV2
          ? (b.at(-1)?.visual?.label || hookTitle)
          : b.impact.headline;
  const fixNote = isBreakout
    ? (deck.description || b.map((x) => x.line).join(' '))
    : isPodcastClip
      ? [
          deck.showTitle && `${deck.showTitle}${deck.episodeLabel ? ` (${deck.episodeLabel})` : ''}`,
          deck.sourceUrl && `Source: ${deck.sourceUrl}`,
          deck.license && `License: ${deck.license}`,
        ].filter(Boolean).join('\n')
      : isLongForm
        ? (sLast?.subs?.join(' ') || '')
        : isV2
          ? (b.at(-1)?.subs?.join(' ') || '')
          : b.fix.note;
  const closeQuestion = isBreakout
    ? (deck.thumbnail?.headline || 'What do you think?')
    : isPodcastClip
      ? (deck.ctaQuestion || 'What do you think?')
      : isLongForm
        ? (s0?.subs?.at(-1) || 'Aapka kya experience raha?')
        : isV2
          ? (b[0]?.subs?.at(-1) || 'Aapka kya experience raha?')
          : b.close.question;
  const closeCta = isBreakout ? 'Comment your take below!' : isPodcastClip ? (deck.ctaPrompt || 'Drop your take below') : isLongForm || isV2 ? 'SUBSCRIBE & SHARE' : b.close.cta;
  const hookDur = isBreakout ? 2.0 : isPodcastClip ? (deck.hookDuration || 3.8) : isLongForm ? (s0?.duration || 8) : isV2 ? (b[0]?.duration || 5) : (b.hook.duration || 6);

  const briefFile = briefPath || path.join(ROOT, 'out', `${deck.id}.brief.md`);
  const sourceUrls = existsSync(briefFile)
    ? [...new Set((readFileSync(briefFile, 'utf8').match(/https?:\/\/[^\s)>"']+/g) || []).slice(0, 5))]
    : [];

  const isBreakout3d = isBreakout && (deck.archetype === '3d-cutaway' || (deck.beats || []).some((x) => x.sceneType === 'three-diorama'));
  const rawYtTitle = ytSafe(meta.youtube?.title || hookTitle).trim();
  const ytTitle = (isBreakout || isPodcastClip) ? ensureShortsTag(rawYtTitle, 95) : isLongForm ? rawYtTitle.slice(0, 100) : rawYtTitle.slice(0, 72);
  const cleanLine = (s) => String(s || '').replace(/#(?:viral|fyp)\b/gi, '').trim();
  const ytDescParts = [
    cleanLine(meta.youtube?.description) || [impactLine, '', fixNote, isBreakout3d ? '' : closeQuestion, (!isBreakout3d && isPodcastClip) ? closeCta : ''].filter(Boolean).join('\n'),
    isBreakout3d
      ? '\n#3danimation #sciencehindi #shorts'
      : isBreakout
        ? '\n#shorts #tech #ai #explained #techdecoded30s'
        : isPodcastClip
          ? '\n#shorts #podcast #tech #ai #techdecoded30s'
          : isLongForm
            ? '\n#TechHindi #UPI #CyberSecurity #SystemDesign'
            : '\n#shorts #3danimation #hindifacts #techhindi',
  ].filter(Boolean);
  const ytDescription = truncateBytes(ytSafe(ytDescParts.join('\n')), 4900);
  const ytTags = dedupeTags([
    ...(Array.isArray(deck.tags) ? deck.tags.map(ytSafe) : []),
    ...(meta.youtube?.tags || []).map(ytSafe).slice(0, 4),
    ...(isBreakout3d ? ['3danimation', 'sciencehindi', 'shorts'] : isBreakout ? ['shorts', 'tech', 'ai', 'explained', 'science'] : isPodcastClip ? ['shorts', 'podcast', 'tech', 'ai', 'technews'] : isLongForm ? ['tech hindi', 'UPI'] : ['shorts', '3d animation', 'hindi facts']),
  ])
    .filter((t) => !/^(viral|fyp)$/i.test(t))
    .slice(0, 8);

  const igTags = dedupeHashtags(
    meta.instagram?.hashtags?.length
      ? meta.instagram.hashtags
      : isBreakout3d
        ? ['#3danimation', '#sciencehindi', '#shorts']
        : (isBreakout || isPodcastClip)
          ? ['#tech', '#ai', '#shorts', '#explained']
          : DEFAULT_HASHTAGS,
  )
    .filter((h) => !/^#(viral|fyp)$/i.test(h))
    .slice(0, 10);
  const igBody = meta.instagram?.caption || [
    `${hookTitle}`,
    '',
    `${impactLine}. ${fixNote}`,
    ...(isBreakout3d ? [] : ['', `❓ ${closeQuestion}`, `🔖 ${closeCta}`]),
  ].join('\n');
  const igCaption = `${igBody.trim()}\n\n${igTags.join(' ')}`.slice(0, 2200);
  const defaultOffsetMs = Math.round(Math.max(1, hookDur * 0.55) * 1000);
  const thumbOffsetMs = Number.isFinite(meta.instagram?.thumbOffsetMs) ? Math.max(0, Math.round(meta.instagram.thumbOffsetMs)) : defaultOffsetMs;

  return {
    youtube: {
      title: ytTitle,
      description: ytDescription,
      tags: ytTags,
      categoryId: String(meta.youtube?.categoryId || (isBreakout3d ? '27' : '28')),
      defaultLanguage: String(meta.youtube?.defaultLanguage || (isBreakout3d ? 'hi' : (isBreakout || isPodcastClip) ? 'en' : 'hi')),
      pinnedComment: ytSafe(meta.youtube?.pinnedComment || (isBreakout3d ? 'Agla kaunsa 3D cutaway dekhna chahte ho? 👇' : (isBreakout || isPodcastClip) ? `${closeQuestion} ${closeCta}`.trim() : `${closeQuestion} 👇`)),
    },
    instagram: {
      caption: igCaption,
      hashtags: igTags,
      thumbOffsetMs,
    },
  };
}

/** YouTube rejects a title, description or tag containing '<' or '>' (400 invalidDescription / invalidTitle).
 *  LLM metadata often has them: arrows (->), comparisons (<5%, >99%), stray HTML. Rewrite them readably. */
export function ytSafe(text) {
  return String(text ?? '')
    .replace(/<-+>/g, '↔').replace(/-+>/g, '→').replace(/<-+/g, '←').replace(/=>/g, '⇒')
    .replace(/<=/g, '≤').replace(/>=/g, '≥')
    .replace(/<\s*(?=[\d₹$])/g, 'under ').replace(/>\s*(?=[\d₹$])/g, 'over ')
    .replace(/<\/?(?:b|i|u|s|br|p|a|em|strong|span|div|small|mark|code|h[1-6]|ul|ol|li|hr|img|script|style)\b[^<>]*>/gi, '') // HTML tags like <b>, <br/>
    .replace(/</g, '‹').replace(/>/g, '›');
}

/** Cut to at most maxBytes of UTF-8 (YouTube's 5000 description limit counts bytes; Devanagari is 3 bytes a letter). */
export function truncateBytes(text, maxBytes) {
  if (Buffer.byteLength(text, 'utf8') <= maxBytes) return text;
  let out = '';
  for (const ch of text) { if (Buffer.byteLength(out + ch, 'utf8') > maxBytes - 3) break; out += ch; }
  return `${out.trimEnd()}…`;
}

function ensureShortsTag(title, maxLen) {
  const clean = title.replace(/\s+/g, ' ').trim();
  if (/#shorts\b/i.test(clean)) return clean.slice(0, maxLen);
  const suffix = ' #Shorts';
  return clean.length + suffix.length <= maxLen ? `${clean}${suffix}` : `${clean.slice(0, maxLen - suffix.length - 1).trimEnd()}…${suffix}`;
}

function dedupeTags(tags) {
  const seen = new Set();
  const out = [];
  let total = 0;
  for (const t of tags) {
    const clean = String(t).replace(/^#/, '').trim();
    const key = clean.toLowerCase();
    if (!clean || seen.has(key)) continue;
    const cost = clean.length + (out.length ? 1 : 0);
    if (total + cost > 480) break; // stay safely under YouTube's 500-char tag budget
    seen.add(key);
    out.push(clean);
    total += cost;
  }
  return out;
}

function dedupeHashtags(tags) {
  const seen = new Set();
  const out = [];
  for (const t of tags) {
    const clean = String(t).trim().replace(/^#*/, '').replace(/\s+/g, '');
    const key = clean.toLowerCase();
    if (!clean || seen.has(key)) continue;
    seen.add(key);
    out.push(`#${clean}`);
  }
  return out;
}
