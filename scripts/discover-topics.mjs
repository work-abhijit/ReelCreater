#!/usr/bin/env node
// Trending topic discovery: gathers live breaking outage headlines from FREE Google News RSS + Hacker News API,
// then uses Gemini (plain free-tier text/JSON, no paid grounding quota!) or Groq (fallback) to rank the Top N topics.
//   node scripts/discover-topics.mjs [--count 5] [--out out/trending-topics.json] [--dry-run]
// Env: GEMINI_API_KEY (or GOOGLE_API_KEY), optional GROQ_API_KEY fallback, GEMINI_MODEL (default: gemini-3.5-flash-lite).
import { GoogleGenAI } from '@google/genai';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDecks } from './build-studio.mjs';
import { formatItems, gatherTrendingOutages } from './free-search.mjs';
import { formatInsightsFeedback, loadAnalyticsInsights, readPublishedState } from './publish-state.mjs';
import { coveredItems, findDuplicate } from './dedup.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const argv = process.argv.slice(2);
const flag = (k) => argv.includes(k);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };

const GEMINI_KEY = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
const GROQ_KEY = process.env.GROQ_API_KEY || '';
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const GROQ_MODEL = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
const COUNT = Math.max(1, Math.min(10, +opt('--count', '5') || 5));
const ASK = COUNT + 3; // spare candidates: the code-level duplicate guard below may reject some
const OUT = path.resolve(opt('--out', path.join(root, 'out', 'trending-topics.json')));
const TODAY = new Date().toISOString().slice(0, 10);

const TOPIC_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['topics'],
  properties: {
    topics: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['rank', 'slug', 'topic', 'searchQuery', 'date', 'whyViral', 'sources'],
        properties: {
          rank: { type: 'integer' },
          slug: { type: 'string' },
          topic: { type: 'string' },
          searchQuery: { type: 'string' },
          date: { type: 'string' },
          whyViral: { type: 'string' },
          sources: { type: 'array', items: { type: 'string' } },
        },
      },
    },
  },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cleanJson = (s) => s.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();

async function callGemini(prompt) {
  const ai = new GoogleGenAI({ apiKey: GEMINI_KEY, httpOptions: { apiVersion: 'v1beta' } });
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const resp = await ai.interactions.create({
        model: MODEL,
        input: prompt,
        response_format: { type: 'text', mime_type: 'application/json', schema: TOPIC_SCHEMA },
      });
      return cleanJson(resp.output_text || '');
    } catch (e) {
      const transient = e?.status === 429 || e?.status >= 500 || /429|RESOURCE_EXHAUSTED/i.test(String(e?.message || e));
      if (!transient || attempt >= 3) throw e;
      console.error(`  ↻ Gemini ${e?.status || 'transient'}; waiting ${8 * attempt}s…`);
      await sleep(8000 * attempt);
    }
  }
}

async function callGroq(prompt) {
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${GROQ_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: GROQ_MODEL,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'Return ONLY valid JSON matching {"topics":[{"rank":1,"slug":"...","topic":"...","searchQuery":"...","date":"...","whyViral":"...","sources":["..."]}]}.' },
        { role: 'user', content: prompt },
      ],
    }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`Groq HTTP ${res.status}: ${JSON.stringify(body)}`);
  return cleanJson(body.choices?.[0]?.message?.content || '');
}

const existing = (await loadDecks()).map((x) => x.deck);
const pubState = readPublishedState();
const insights = loadAnalyticsInsights();
const feedbackBlock = formatInsightsFeedback(insights);
if (feedbackBlock) console.error('• loaded analytics feedback from analytics/insights.json');
const avoidList = existing.map((d) => {
  const yt = pubState?.[d.id]?.youtube;
  const extra = yt?.title ? ` | published "${yt.title}" (${(yt.publishedAt || '').slice(0, 10)})` : '';
  return `- ${d.id}: ${d.beats.hook.title} / ${d.beats.impact.headline}${extra}`;
}).join('\n');

console.error('• gathering live outage headlines from Google News RSS (IN+US, <72h boost) & Hacker News…');
const headlines = await gatherTrendingOutages();
console.error(`  fetched ${headlines.length} unique live headlines (${headlines.filter((h) => h.fresh72h).length} <72h fresh)`);
if (!headlines.length) {
  console.error('✗ could not fetch any live headlines from RSS/HN feeds');
  process.exit(1);
}

const prompt = `Today is ${TODAY}. We run a viral 9:16 Hinglish YouTube Shorts & Instagram Reels series called "REAL OUTAGES" (45–55 s dark-telemetry system-design explainers targeting developers, SREs, CS students, and curious tech users in India and globally). Goal: maximize views and search discovery over the next 7 days.

From the LIVE news headlines below, pick EXACTLY ${ASK} DISTINCT, REAL, high-search-demand tech/cloud/AI/banking/airline/social-app outage incidents (rank #1 = highest viral potential).
- Strongly prefer items tagged \`[FRESH <72h]\` first so twice-a-day runs always cover breaking news before falling back to older headlines.
- Pick ONLY real outages/incidents that ALREADY HAPPENED (never future predictions or warnings).
- Merge duplicate headlines about the same incident into ONE topic.
- Do NOT pick both a cloud/provider outage AND a downstream customer affected by that same outage (e.g. do NOT pick both "Azure outage" and "IndiGo flights grounded by Azure outage" in the same batch — pick the single best angle and fill the other slot with a completely different incident).
- STRICT ANTI-DUPLICATE RULE: Do NOT pick ANY topic covering the same company/incident as already-covered/published decks below (even under a different slug or angle!). If fewer than ${ASK} truly NEW real outages exist in the headlines, pick only the genuinely new ones and fill remaining slots with OTHER distinct real outages from 2025–2026:
${avoidList}
- Prefer real incidents with big consumer/developer impact, clear technical root cause + cascade, and India + global appeal.
${feedbackBlock ? `${feedbackBlock}\n` : ''}- Keep every slug lowercase kebab-case (3-32 chars, only a-z, 0-9, and -).
- Include 1-3 real source URLs from the list below for each topic.

Live headlines:
${formatItems(headlines)}`;

let raw = '';
let usedProvider = '';
if (GEMINI_KEY) {
  try {
    console.error(`• ranking top ${COUNT} topics via Gemini (${MODEL})…`);
    raw = await callGemini(prompt);
    usedProvider = `gemini (${MODEL})`;
  } catch (e) {
    console.error(`  ⚠ Gemini failed: ${e.message}`);
    if (!GROQ_KEY) throw e;
  }
}
if (!raw && GROQ_KEY) {
  console.error(`• ranking top ${COUNT} topics via Groq (${GROQ_MODEL})…`);
  raw = await callGroq(prompt);
  usedProvider = `groq (${GROQ_MODEL})`;
}
if (!raw) {
  console.error('✗ neither GEMINI_API_KEY nor GROQ_API_KEY succeeded');
  process.exit(1);
}

const parsed = JSON.parse(raw || '{}');
// Deterministic duplicate guard (scripts/dedup.mjs): drop candidates that repeat a covered reel or an earlier pick in
// this batch. The prompt asks for this too, but the model does not always obey it.
const covered = coveredItems(existing, pubState);
const nowIso = new Date().toISOString();
const topics = [];
for (const t of parsed.topics || []) {
  if (topics.length >= COUNT) break;
  const text = [t.topic, t.searchQuery, t.slug].filter(Boolean).join(' · ');
  const dup = findDuplicate(text, covered);
  if (dup) { console.error(`  ✗ skipped duplicate "${t.topic}" ← ${dup.id}: ${dup.reason}`); continue; }
  const rank = topics.length + 1;
  const slug = String(t.slug || `topic-${rank}`).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || `topic-${rank}`;
  topics.push({ ...t, rank, slug });
  covered.push({ id: slug, text, publishedAt: nowIso }); // later picks in this batch must differ from this one too
}

if (!topics.length) {
  console.error('✗ every candidate topic duplicates a reel already covered');
  process.exit(1);
}
if (topics.length < COUNT) console.error(`⚠ only ${topics.length} of ${COUNT} topics are new; the batch will be smaller`);

const payload = {
  generatedAt: new Date().toISOString(),
  provider: usedProvider,
  analyticsFeedbackUpdatedAt: insights?.updatedAt || null,
  count: topics.length,
  topics,
};
if (flag('--dry-run')) {
  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  process.exit(0);
}

mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, `${JSON.stringify(payload, null, 2)}\n`);

const mdRows = topics.map((t) => `| #${t.rank} | **${t.topic}** | \`${t.searchQuery}\` | ${t.date} | ${t.whyViral} |`);
const summary = [
  `## Top ${topics.length} Trending Outage Topics (Live News RSS + HN → \`${usedProvider}\`)`,
  '',
  '| Rank | Topic | Top Search Query | Date | Why Viral |',
  '| --- | --- | --- | --- | --- |',
  ...mdRows,
].join('\n');

console.error(`\n${summary}\n`);
console.error(`✓ wrote ${path.relative(root, OUT)}`);

if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n\n`);
if (process.env.GITHUB_OUTPUT) {
  const matrixItems = topics.map((t) => ({ rank: t.rank, slug: t.slug, topic: t.topic, searchQuery: t.searchQuery }));
  appendFileSync(process.env.GITHUB_OUTPUT, `file=${path.relative(root, OUT).replaceAll('\\', '/')}\n`);
  appendFileSync(process.env.GITHUB_OUTPUT, `items=${JSON.stringify(matrixItems)}\n`);
}
