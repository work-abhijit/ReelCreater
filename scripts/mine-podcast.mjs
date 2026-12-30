#!/usr/bin/env node
/**
 * Automated Open-Source Podcast Episode & Viral Moment Miner (zero paid API required).
 *
 * 1. Polls open-license HD video podcast RSS feeds from scripts/podcast-feeds.json.
 * 2. Scrapes episode transcript turns (<p>Speaker [HH:MM:SS]:<br>Text</p>).
 * 3. Scores 20s-36s self-contained viral moments (numbers, debates, AI/security shock, insights).
 * 4. Deduplicates strictly against decks/*.json + published.json (brands, terms, sourceUrl, n-grams).
 * 5. Packages hook/thumbnail metadata (deterministic builder + optional Gemini/Groq rewrite fallback).
 * 6. Aligns exact MP4 cut boundaries via narrow 16kHz ffmpeg audio probe + faster-whisper tiny.en.
 *
 * Usage:
 *   node scripts/mine-podcast.mjs [--feed im|twit|ww|mbw|sn] [--out out/mined-job.json]
 *                                 [--episodes 3] [--dry-run] [--no-llm]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDecks } from './build-studio.mjs';
import { coveredItems, findDuplicate, termsOf } from './dedup.mjs';
import { loadAnalyticsInsights, readPublishedState, setOutput } from './publish-state.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const arg = (k, d = null) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const flag = (k) => process.argv.includes(k);

const HEADERS = { 'User-Agent': 'ReelCreater/2.0 (+https://github.com/work-abhijit/ReelCreater)' };

function decodeHtml(str) {
  return String(str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/&lsquo;|&rsquo;/gi, "'")
    .replace(/&mdash;|&#8212;/gi, '—')
    .replace(/&ndash;|&#8211;/gi, '–')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseRssEpisodes(xml, feedMeta, limit = 3) {
  const licMatch = xml.match(/<creativeCommons:license[^>]*>([^<]+)<\/creativeCommons:license>/i);
  const licenseUrl = licMatch ? licMatch[1].trim() : '';
  const licenseTag = /by-nc-nd/i.test(licenseUrl)
    ? `${feedMeta.name} · TWiT.tv (CC BY-NC-ND 4.0)`
    : `${feedMeta.name} · TWiT.tv (CC BY-NC-SA 4.0)`;

  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)];
  const out = [];
  for (const m of items) {
    if (out.length >= limit) break;
    const b = m[1];
    const title = decodeHtml((b.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '');
    if (!title || /Give the Gift|Best of TWiT|Bonus/i.test(title)) continue;
    const epUrl = decodeHtml((b.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || '');
    const pubRaw = decodeHtml((b.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1] || '');
    const pubDate = pubRaw ? pubRaw.replace(/\s+\d{2}:\d{2}:\d{2}.*$/, '').trim() : '';
    const epNum = ((b.match(/<(?:itunes|podcast):episode>(\d+)<\/(?:itunes|podcast):episode>/i) || title.match(/\b(\d{3,4})\b/) || [])[1]) || '';
    const mp4Url = ((b.match(/<enclosure[^>]+url="([^"]+\.mp4[^"]*)"/i) || [])[1] || '').trim();
    if (!mp4Url || !epUrl) continue;
    out.push({
      feedSlug: feedMeta.slug,
      show: feedMeta.name,
      accent: feedMeta.accent || 'blue',
      epNum,
      title,
      pubDate,
      epUrl,
      mp4Url,
      license: licenseTag,
    });
  }
  return out;
}

export function extractTranscriptUrl(episodeHtml, epUrl) {
  const m = episodeHtml.match(/href="([^"]*\/posts\/transcripts\/[^"]+)"/i);
  if (!m) return null;
  const href = m[1].trim();
  return href.startsWith('http') ? href : new URL(href, epUrl).toString();
}

export function parseTranscriptTurns(html) {
  const turns = [];
  const re = /<p>\s*([^<\[\n]{2,60}?)\s*\[(\d{1,2}):(\d{2}):(\d{2})\]\s*:\s*<br\s*\/?>\s*([\s\S]*?)<\/p>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const speaker = decodeHtml(m[1]).replace(/:$/, '').trim();
    const s = Number(m[2]) * 3600 + Number(m[3]) * 60 + Number(m[4]);
    const text = decodeHtml(m[5]);
    if (!text || text.length < 4) continue;
    turns.push({ s, speaker, text });
  }
  return turns;
}

const AD_OR_HOUSEKEEPING_RE = /\b(club twit|cachefly|podcasts you love|support the show|sponsor|ad-free version|twit\.tv\/club|memberful|promo code|use code|brought to you by|patreon)\b/i;
const HOOK_KEYWORDS_RE = /\b(ai|claude|anthropic|openai|chatgpt|gemini|grok|nvidia|apple|iphone|vision pro|microsoft|windows|google|chrome|meta|musk|elon|altman|jensen|china|huawei|nsa|hack(?:ed|ers|ing)?|breach(?:ed)?|crack(?:ed)?|exploit|vulnerability|rsa|encryption|quantum|billion|million|trillion|ban(?:ned)?|leak(?:ed)?|fired|lawsuit|privacy|surveillance)\b/gi;

function isCleanSentenceStart(text) {
  return !/^(?:and|but|so|or|because|well|yeah|um|uh|right|which|that's why)\b/i.test(text.trim());
}

function isCleanEnding(text) {
  const t = text.trim();
  if (!/[.?!]["”']?$/.test(t)) return false;
  if (/\b(?:and|or|but|because|like|with|the|a|an|that|which|to)\.?$/i.test(t)) return false;
  return true;
}

export function buildCandidateWindows(turns, ep, { existingDecks = [], covered = [], insights = null } = {}) {
  const maxTurnS = turns.length ? turns[turns.length - 1].s : 0;
  const rawClean = turns.filter((t) => (
    t.s >= 90
    && (maxTurnS < 300 || t.s <= maxTurnS - 90)
    && t.speaker !== 'TWiT.tv'
    && !AD_OR_HOUSEKEEPING_RE.test(t.text)
  ));

  // Sub-divide long monologue turns (>65 words) into sentence groups with proportional timestamps
  const cleanTurns = [];
  for (let idx = 0; idx < rawClean.length; idx++) {
    const t = rawClean[idx];
    const words = t.text.split(/\s+/);
    if (words.length <= 65) {
      cleanTurns.push(t);
      continue;
    }
    const nextS = idx + 1 < rawClean.length ? Math.min(rawClean[idx + 1].s, t.s + words.length / 2.2) : (t.s + words.length / 2.5);
    const totalSpan = Math.max(8, nextS - t.s);
    const sents = t.text.split(/(?<=[.?!])\s+/).filter(Boolean);
    let accWords = 0;
    let buf = [];
    let bufStart = t.s;
    for (const s of sents) {
      if (!buf.length) bufStart = t.s + (accWords / Math.max(1, words.length)) * totalSpan;
      buf.push(s);
      accWords += s.split(/\s+/).length;
      if (buf.join(' ').split(/\s+/).length >= 18) {
        cleanTurns.push({ s: Math.round(bufStart), speaker: t.speaker, text: buf.join(' ') });
        buf = [];
      }
    }
    if (buf.length) cleanTurns.push({ s: Math.round(bufStart), speaker: t.speaker, text: buf.join(' ') });
  }

  const sameEpDeckUrls = new Set(existingDecks.map((d) => d.sourceUrl).filter(Boolean));
  const usedSnippets = existingDecks
    .filter((d) => d.schemaVersion === 5 && Array.isArray(d.words))
    .map((d) => termsOf(d.words.map((w) => w.w).join(' ')));

  const topShows = new Set(
    (insights?.showRankings || []).slice(0, 2).map((x) => String(x.show || '').toLowerCase()),
  );

  const candidates = [];
  for (let i = 0; i < cleanTurns.length; i++) {
    const startTurn = cleanTurns[i];
    if (!isCleanSentenceStart(startTurn.text) || startTurn.text.split(/\s+/).length < 5) continue;

    let combinedText = startTurn.text;
    let endS = startTurn.s + Math.max(4, startTurn.text.split(/\s+/).length / 2.6);
    const speakers = new Set([startTurn.speaker]);
    let j = i;

    const consider = () => {
      const estDurNow = Math.max(endS - startTurn.s, combinedText.split(/\s+/).length / 2.65);
      if (estDurNow < 21.0 || estDurNow > 35.5 || !isCleanEnding(combinedText)) return;
      const words = combinedText.trim().split(/\s+/);
      if (words.length < 44 || words.length > 106) return;

      const candSummary = `${ep.title} ${combinedText}`;
      if (findDuplicate(candSummary, covered)) return;
      const candTerms = termsOf(combinedText);
      const overlapsExistingWords = usedSnippets.some((set) => {
        let hits = 0;
        for (const t of candTerms) if (set.has(t) && ++hits >= 4) return true;
        return false;
      });
      if (overlapsExistingWords) return;

      let score = 0;
      const kwHits = new Set((combinedText.match(HOOK_KEYWORDS_RE) || []).map((k) => k.toLowerCase()));
      score += Math.min(36, kwHits.size * 7);
      const numHits = combinedText.match(/(\$[\d,.]+|\b\d+(?:\.\d+)?\s*(?:million|billion|trillion|percent|%)\b|\b\d{2,4}\b)/gi) || [];
      score += Math.min(24, numHits.length * 8);
      if (/\?/.test(combinedText)) score += 10;
      if (speakers.size >= 2) score += 11;
      if (estDurNow >= 23 && estDurNow <= 33) score += 8;
      if (sameEpDeckUrls.has(ep.epUrl)) score -= 28;
      if (topShows.has(ep.show.toLowerCase())) score += 6;
      if (AD_OR_HOUSEKEEPING_RE.test(combinedText)) score -= 50;

      candidates.push({
        score,
        ep,
        startTurnIdx: i,
        endTurnIdx: j,
        approxStart: Math.max(0, startTurn.s - 2),
        approxEnd: Math.round(endS + 6),
        estDur: +estDurNow.toFixed(1),
        speakers: [...speakers],
        text: combinedText.trim(),
        keywords: [...kwHits],
        numbers: [...new Set(numHits)],
        startAnchor: startTurn.text.split(/\s+/).slice(0, 6).join(' '),
        endAnchor: cleanTurns[j].text.split(/\s+/).slice(-6).join(' '),
      });
    };

    consider();
    while (j + 1 < cleanTurns.length) {
      const nxt = cleanTurns[j + 1];
      const nextWords = nxt.text.split(/\s+/).length;
      const estNextDur = Math.max(3, nextWords / 2.6);
      const span = Math.max(nxt.s - startTurn.s + estNextDur, (combinedText.split(/\s+/).length + nextWords) / 2.6);
      if (nxt.s - endS > 6) break;
      if (span > 35.5) break;
      j++;
      combinedText += ` ${nxt.text}`;
      speakers.add(nxt.speaker);
      endS = Math.max(endS, nxt.s + estNextDur);
      consider();
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const distinct = [];
  for (const c of candidates) {
    if (distinct.some((x) => x.ep.epUrl === c.ep.epUrl && Math.abs(x.approxStart - c.approxStart) < 75)) continue;
    distinct.push(c);
  }
  return distinct;
}

function slugify(str) {
  return String(str || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function fitWords(str, maxLen) {
  const s = String(str || '').replace(/\s+/g, ' ').trim();
  if (s.length <= maxLen) return s;
  const cut = s.slice(0, maxLen - 1);
  const sp = cut.lastIndexOf(' ');
  let trimmed = (sp > 10 ? cut.slice(0, sp) : cut).replace(/[,:;—-]+$/, '').trim();
  trimmed = trimmed.replace(/\s+\b(?:of|as|by|to|in|on|at|for|with|from|the|a|an|that|this|these|those|and|or|but)\b$/i, '').trim();
  return `${trimmed}…`;
}

export function buildDeterministicPackaging(cand) {
  const ep = cand.ep;
  const topicWords = [...termsOf(cand.text)].slice(0, 3);
  const rawSlug = `${ep.feedSlug}${ep.epNum || ''}-${topicWords.join('-') || 'clip'}`;
  const id = slugify(rawSlug).slice(0, 38).replace(/-+$/, '') || `${ep.feedSlug}-short`;

  const sentences = cand.text
    .split(/(?<=[.?!])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 16);
  const substantive = sentences.filter((s) => s.length >= 32);
  const bestHookSent = (
    substantive.find((s) => s.length <= 68 && /\$|\?|million|billion|hack|ban|ai|nvidia|apple|claude|openai|crack/i.test(s))
    || substantive.find((s) => /\$|\?|million|billion|hack|ban|ai|nvidia|apple|claude|openai|crack/i.test(s))
    || substantive[0]
    || sentences[0]
    || cand.text
  );
  const numStat = cand.numbers[0]
    ? cand.numbers[0].toUpperCase().replace(/\s*PERCENT/i, '%').slice(0, 14)
    : (cand.keywords[0] ? cand.keywords[0].toUpperCase().slice(0, 14) : 'VIRAL CLIP');

  const cleanHookSent = bestHookSent.replace(/^(?:Well|So|Look|Yeah|Um|Uh|Right|Actually|Wait|And|But),?\s+/i, '').trim();
  const hookHeadline = fitWords(cleanHookSent.replace(/["']/g, ''), 58).toUpperCase();
  const hlTok = cand.numbers[0] || cand.keywords[0] || hookHeadline.split(/\s+/)[0] || 'HOT';
  const hookHighlight = String(hlTok).toUpperCase().slice(0, 28);

  const thumbHeadline = fitWords(cleanHookSent, 44);
  const titleCore = fitWords(cleanHookSent.replace(/\s+/g, ' '), 74);
  const title = `${titleCore} #shorts #tech`.slice(0, 108);

  const emoji = /hack|breach|crack|nse|nsa|rsa/i.test(cand.text)
    ? '🚨'
    : /apple|nvidia|billion|million|\$/i.test(cand.text)
      ? '🤯'
      : '🔥';

  return {
    id,
    speaker: fitWords(cand.speakers.slice(0, 2).join(' × ') || 'Leo Laporte', 46),
    title,
    accent: ep.accent || 'blue',
    hookTop: `${ep.show.toUpperCase().slice(0, 22)} · HOT TAKE`.slice(0, 38),
    hookHeadline,
    hookHighlight,
    ctaQuestion: 'AGREE OR DISAGREE WITH THIS TAKE?!',
    ctaPrompt: 'Drop your thoughts in the comments',
    thumbnail: {
      kicker: `${(cand.keywords[0] || ep.feedSlug).toUpperCase().slice(0, 14)} ${emoji}`.slice(0, 26),
      headline: thumbHeadline.length >= 4 ? thumbHeadline : `${ep.show} Highlight`,
      highlight: fitWords(cand.keywords[0] || thumbHeadline.split(' ')[0] || 'Tech', 24) || 'Tech',
      stat: numStat.slice(0, 22) || 'VIRAL',
      emoji,
      accent: ep.accent || 'blue',
    },
  };
}

async function optionalLlmPolish(cand, basePkg) {
  if (flag('--no-llm')) return basePkg;
  const geminiKey = process.env.GEMINI_API_KEY || '';
  if (!geminiKey) return basePkg;
  try {
    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey: geminiKey });
    const prompt = `Rewrite viral YouTube Shorts metadata for this tech podcast clip (${cand.ep.show}).
Return strict JSON with keys: title (<=86 chars ending #shorts), hookTop (<=24 chars uppercase), hookHeadline (<=54 chars uppercase), hookHighlight (substring of hookHeadline), thumbKicker (<=18 chars), thumbHeadline (<=36 chars), thumbStat (<=13 chars uppercase), ctaQuestion (<=44 chars uppercase).
Clip transcript: ${cand.text.slice(0, 650)}`;
    const resp = await Promise.race([
      ai.models.generateContent({
        model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
        contents: prompt,
        config: { responseMimeType: 'application/json' },
      }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('LLM timeout')), 12000)),
    ]);
    const parsed = JSON.parse(resp.text || '{}');
    if (parsed.hookHeadline && parsed.title && parsed.thumbHeadline) {
      return {
        ...basePkg,
        title: fitWords(parsed.title, 88),
        hookTop: String(parsed.hookTop || basePkg.hookTop).slice(0, 26).toUpperCase(),
        hookHeadline: fitWords(String(parsed.hookHeadline).toUpperCase(), 58),
        hookHighlight: String(parsed.hookHighlight || basePkg.hookHighlight).toUpperCase().slice(0, 28),
        ctaQuestion: fitWords(String(parsed.ctaQuestion || basePkg.ctaQuestion).toUpperCase(), 46),
        thumbnail: {
          ...basePkg.thumbnail,
          kicker: fitWords(parsed.thumbKicker || basePkg.thumbnail.kicker, 24),
          headline: fitWords(parsed.thumbHeadline || basePkg.thumbnail.headline, 44),
          stat: fitWords(String(parsed.thumbStat || basePkg.thumbnail.stat).toUpperCase(), 18),
        },
      };
    }
  } catch (e) {
    console.warn(`⚠ optional LLM polish skipped (${e.message || e}); using deterministic packaging`);
  }
  return basePkg;
}

function normTokens(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);
}

function findAnchor(words, phrase, afterIdx = 0) {
  const target = normTokens(phrase);
  if (!target.length) return null;
  const flat = [];
  for (let wi = afterIdx; wi < words.length; wi++) {
    for (const tok of normTokens(words[wi].w)) flat.push([tok, wi]);
  }
  let best = [-1, -1, -1];
  const win = target.length;
  for (let i = 0; i <= flat.length - win; i++) {
    for (let span = win; span <= Math.min(flat.length - i, win + 4); span++) {
      const seg = flat.slice(i, i + span).map((x) => x[0]);
      const matched = target.filter((t) => seg.includes(t)).length;
      if (!matched) continue;
      const boundary = (seg[0] === target[0] ? 0.35 : 0) + (seg[seg.length - 1] === target[target.length - 1] ? 0.35 : 0);
      const score = matched / target.length + boundary - 0.03 * (span - win);
      if (score > best[0]) best = [score, flat[i][1], flat[i + span - 1][1]];
    }
  }
  return best[0] >= 0.6 ? best : null;
}

export function alignAudioCuts(cand, cid) {
  const tmpDir = path.join(ROOT, 'out', '.probe');
  mkdirSync(tmpDir, { recursive: true });
  const wav = path.join(tmpDir, `${cid}.wav`);
  const probeStart = Math.max(0, cand.approxStart - 45);
  const probeEnd = cand.approxEnd + Math.min(540, Math.round(180 + cand.approxStart * 0.08));
  const probeDur = Math.max(40, probeEnd - probeStart);

  try {
    execFileSync('ffmpeg', [
      '-y', '-loglevel', 'error',
      '-ss', String(probeStart),
      '-i', cand.ep.mp4Url,
      '-t', String(probeDur),
      '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le',
      wav,
    ], { stdio: 'inherit' });

    const py = `
import json, wave, numpy as np
from faster_whisper import WhisperModel
with wave.open(${JSON.stringify(wav)}, "rb") as w:
    pcm = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
m = WhisperModel("tiny.en", device="cpu", compute_type="int8")
segs, _ = m.transcribe(pcm, word_timestamps=True, beam_size=1, vad_filter=True)
words = []
for s in segs:
    for wd in (s.words or []):
        t = wd.word.strip()
        if t:
            words.append({"w": t, "s": ${probeStart} + float(wd.start), "e": ${probeStart} + float(wd.end)})
print(json.dumps(words))
`;
    const out = execFileSync('python3', ['-c', py], { encoding: 'utf8' });
    const words = JSON.parse(out.trim().split('\n').pop());
    const sa = findAnchor(words, cand.startAnchor, 0);
    if (!sa) return null;
    const ea = findAnchor(words, cand.endAnchor, sa[2]);
    if (!ea) return null;

    const cStart = +Math.max(0, words[sa[1]].s - 0.14).toFixed(2);
    let cEnd = +(words[ea[2]].e + 0.28).toFixed(2);
    if (cEnd - cStart < 17.0) cEnd = +(cStart + 18.0).toFixed(2);
    if (cEnd - cStart > 36.0) cEnd = +(cStart + 34.5).toFixed(2);
    return [{ start: cStart, end: cEnd, layout: 'auto', speaker: fitWords(cand.speakers.slice(0, 2).join(' × ') || 'Host', 46), label: (cand.keywords[0]?.toUpperCase() || 'HIGHLIGHT').slice(0, 40) }];
  } finally {
    if (existsSync(wav)) try { unlinkSync(wav); } catch {}
  }
}

export async function runMiner() {
  const feedsCfg = JSON.parse(readFileSync(path.join(ROOT, 'scripts', 'podcast-feeds.json'), 'utf8')).feeds || [];
  const feedFilter = arg('--feed');
  const selectedFeeds = feedFilter ? feedsCfg.filter((f) => f.slug === feedFilter) : feedsCfg;
  if (!selectedFeeds.length) throw new Error(`Unknown feed slug: ${feedFilter}`);

  const epLimit = Math.max(1, Number(arg('--episodes', '3')));
  const existingDecks = (await loadDecks()).map((x) => x.deck);
  const existingIds = new Set(existingDecks.map((d) => d.id));
  const pubState = readPublishedState();
  const covered = coveredItems(existingDecks, pubState);
  const insights = loadAnalyticsInsights();

  console.log(`• polling ${selectedFeeds.length} podcast RSS feed(s) (latest ${epLimit} episodes each)…`);
  const allCandidates = [];

  for (const feed of selectedFeeds) {
    try {
      const xmlRes = await fetch(feed.rss, { headers: HEADERS });
      if (!xmlRes.ok) { console.warn(`⚠ RSS failed for ${feed.slug}: HTTP ${xmlRes.status}`); continue; }
      const episodes = parseRssEpisodes(await xmlRes.text(), feed, epLimit);
      for (const ep of episodes) {
        const epHtmlRes = await fetch(ep.epUrl, { headers: HEADERS });
        if (!epHtmlRes.ok) continue;
        const tUrl = extractTranscriptUrl(await epHtmlRes.text(), ep.epUrl);
        if (!tUrl) continue;
        const tRes = await fetch(tUrl, { headers: HEADERS });
        if (!tRes.ok) continue;
        const turns = parseTranscriptTurns(await tRes.text());
        if (turns.length < 15) continue;
        const cands = buildCandidateWindows(turns, ep, { existingDecks, covered, insights });
        allCandidates.push(...cands);
      }
    } catch (e) {
      console.warn(`⚠ feed ${feed.slug} skipped: ${e.message}`);
    }
  }

  allCandidates.sort((a, b) => b.score - a.score);
  console.log(`• ranked ${allCandidates.length} non-duplicate candidate moment(s)`);
  if (!allCandidates.length) throw new Error('No new non-duplicate podcast candidates found across feeds.');

  if (flag('--dry-run')) {
    for (const c of allCandidates.slice(0, 5)) {
      const pkg = buildDeterministicPackaging(c);
      console.log(`  [${c.score}] ${pkg.id} (${c.estDur}s, ${c.ep.show} Ep.${c.ep.epNum}): ${pkg.title}`);
    }
    return { dryRun: true, count: allCandidates.length };
  }

  for (const cand of allCandidates.slice(0, 8)) {
    let pkg = await optionalLlmPolish(cand, buildDeterministicPackaging(cand));
    while (existingIds.has(pkg.id)) pkg.id = `${pkg.id.slice(0, 34)}-${Math.floor(10 + Math.random() * 89)}`;
    console.log(`• trying audio alignment for ${pkg.id} (score=${cand.score}, ${cand.ep.show} Ep.${cand.ep.epNum})…`);
    const cuts = alignAudioCuts(cand, pkg.id);
    if (!cuts) {
      console.warn(`  ⚠ anchor alignment missed on ${pkg.id}; trying next candidate`);
      continue;
    }
    const job = {
      id: pkg.id,
      src: cand.ep.mp4Url,
      backdropSec: +(cuts[0].start + 0.5).toFixed(2),
      crossfade: 0.04,
      outroDuration: 2.4,
      title: pkg.title,
      channelHandle: '@TechDecoded30s',
      showTitle: cand.ep.epNum ? `${cand.ep.show} · Ep. ${cand.ep.epNum}` : cand.ep.show,
      episodeLabel: cand.ep.pubDate,
      sourceUrl: cand.ep.epUrl,
      license: cand.ep.license,
      accent: pkg.accent,
      hookTop: pkg.hookTop,
      hookHeadline: pkg.hookHeadline,
      hookHighlight: pkg.hookHighlight,
      hookDuration: 3.6,
      ctaQuestion: pkg.ctaQuestion,
      ctaPrompt: pkg.ctaPrompt,
      thumbnail: pkg.thumbnail,
      cuts,
    };

    const outPath = path.resolve(arg('--out', path.join(ROOT, 'out', 'mined-job.json')));
    mkdirSync(path.dirname(outPath), { recursive: true });
    writeFileSync(outPath, `${JSON.stringify(job, null, 2)}\n`);
    setOutput('id', job.id);
    setOutput('job', path.relative(ROOT, outPath));
    setOutput('title', job.title);
    console.log(`✓ mined ready job → ${path.relative(ROOT, outPath)} (${job.id}, ${(cuts[0].end - cuts[0].start).toFixed(1)}s clip)`);
    return { job, outPath };
  }

  throw new Error('Top candidates failed audio boundary alignment.');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runMiner().catch((e) => {
    console.error(`✗ ${e.message}`);
    process.exit(1);
  });
}
