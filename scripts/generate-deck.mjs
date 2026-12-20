#!/usr/bin/env node
// LLM deck generator: topic (or auto-picked fresh outage) -> decks/<id>.json that passes schema, semantic rules and the pixel-fit audit.
//   node scripts/generate-deck.mjs                         default mode (REEL_MODE=trending): find top-3 searched viral outages & pick #1
//   node scripts/generate-deck.mjs --mode backlog          next "pending" topic from scripts/topics.json (marked done on success)
//   node scripts/generate-deck.mjs --topic-id 21           a specific backlog topic
//   node scripts/generate-deck.mjs --topic "GitHub Actions cache outage"
//   node scripts/generate-deck.mjs --mode fresh            ignore backlog: Claude picks a fresh, real outage via web search
//   options: --no-research  --no-audit  --no-meta  --effort high|xhigh|medium  --attempts 3  --dry-run (print, don't write)
//            --print-prompt (show system prompt + structured-output schema, no API call)
// Auth: ANTHROPIC_API_KEY (CI secret) or a local `ant auth login` session. Model: claude-opus-5-5.
//
// Phase 0 (trending mode): search current breaking outages & viral tech queries, rank the TOP 3 user search results, pick #1.
// Phase 1 (research, optional): web search -> a short fact brief with sources (citations can't be combined with structured output).
// Phase 2 (write): structured output constrained to the deck schema (length/number caps stripped - the API doesn't enforce
// them - and restated as a caps digest in the prompt), then Ajv + semantic rules + headless-Chrome fit audit.
// Any error is fed back verbatim for another attempt.
// Phase 3 (metadata, optional): generate viral YT Shorts + IG Reels titles/descriptions/tags/captions -> out/<id>.meta.json.
// Server-side refusal fallbacks are on (fallbacks: "default").
import Anthropic from '@anthropic-ai/sdk';
import { GoogleGenAI } from '@google/genai';
import { readFileSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateDeck } from './validate-deck.mjs';
import { loadDecks } from './build-studio.mjs';
import { RULES, BEAT_ORDER } from '../src/timing.mjs';
import { formatItems, gatherTopicContext, gatherTrendingOutages } from './free-search.mjs';
import { formatInsightsFeedback, loadAnalyticsInsights, readPublishedState } from './publish-state.mjs';
import { coveredItems, deckText, findDuplicate } from './dedup.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const argv = process.argv.slice(2);
const flag = (k) => argv.includes(k);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };

const GEMINI_KEY = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
const GROQ_KEY = process.env.GROQ_API_KEY || '';
const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY || '';
const REQUESTED_PROVIDER = (opt('--provider', process.env.REEL_PROVIDER || 'auto') || 'auto').toLowerCase();
const PROVIDER = REQUESTED_PROVIDER === 'auto'
  ? (GEMINI_KEY ? 'gemini' : GROQ_KEY ? 'groq' : ANTHROPIC_KEY ? 'anthropic' : 'gemini')
  : REQUESTED_PROVIDER;
const MODEL = PROVIDER === 'gemini'
  ? (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite')
  : PROVIDER === 'groq'
  ? (process.env.GROQ_MODEL || 'llama-3.3-70b-versatile')
  : (process.env.REEL_MODEL || 'claude-opus-5-5');
const EFFORT = opt('--effort', 'high');
const ATTEMPTS = +opt('--attempts', 5);
const BETAS = ['server-side-fallback-2026-07-01'];
let client; // created lazily on first call, so --print-prompt works without credentials
let geminiClient;

const schema = JSON.parse(readFileSync(path.join(root, 'schema/reel-deck.schema.json'), 'utf8'));
const example = readFileSync(path.join(root, 'decks/tls-cert-expiry.json'), 'utf8');

// ---------- schema -> (a) structured-output schema without unsupported keywords, (b) human caps digest ----------
const STRIP = new Set(['$schema', '$id', 'minLength', 'maxLength', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum',
  'multipleOf', 'pattern', 'minItems', 'maxItems', 'title']);
const stripSchema = (s) => (Array.isArray(s) ? s.map(stripSchema)
  : s && typeof s === 'object' ? Object.fromEntries(Object.entries(s).filter(([k]) => !STRIP.has(k)).map(([k, v]) => [k, stripSchema(v)])) : s);

// Inline $ref and convert const -> enum so Gemini response_format accepts the schema cleanly.
// Important: only strip JSON Schema keywords like "title" at schema level, never inside a `properties` map!
function geminiSchema(rootSchema) {
  const resolve = (node) => {
    if (Array.isArray(node)) return node.map(resolve);
    if (!node || typeof node !== 'object') return node;
    if (node.$ref) {
      const target = node.$ref.split('/').slice(1).reduce((o, k) => o[k], rootSchema);
      return resolve(target);
    }
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      if (STRIP.has(k) || k === '$defs') continue;
      if (k === 'const') out.enum = [v];
      else if (k === 'properties' && v && typeof v === 'object') {
        out.properties = Object.fromEntries(Object.entries(v).map(([pk, pv]) => [pk, resolve(pv)]));
      } else out[k] = resolve(v);
    }
    return out;
  };
  return resolve(rootSchema);
}

function capsDigest() {
  const lines = [];
  const deref = (s) => (s.$ref ? deref(s.$ref.split('/').slice(1).reduce((o, k) => o[k], schema)) : s);
  (function walk(s, p) {
    s = deref(s);
    const c = [];
    if (s.minLength != null || s.maxLength != null) c.push(`${s.minLength ?? 0}-${s.maxLength} chars`);
    if (s.minimum != null || s.maximum != null) c.push(`${s.minimum ?? '-inf'}..${s.maximum ?? 'inf'}`);
    if (s.minItems != null || s.maxItems != null) c.push(`${s.minItems ?? 0}-${s.maxItems ?? 'n'} items`);
    if (s.enum) c.push(`one of ${s.enum.join('|')}`);
    if (s.pattern) c.push(`matches /${s.pattern}/`);
    if (c.length) lines.push(`${p}: ${c.join(', ')}`);
    if (s.properties) for (const [k, v] of Object.entries(s.properties)) walk(v, p ? `${p}.${k}` : k);
    if (s.items) walk(s.items, `${p}[]`);
  })(schema, '');
  return lines.join('\n');
}

// ---------- API helpers ----------
async function call(params) {
  client ??= new Anthropic();
  const msg = await client.beta.messages.stream({ model: MODEL, betas: BETAS, fallbacks: 'default', ...params }).finalMessage();
  if (msg.stop_reason === 'refusal') throw new Error(`model refused${msg.stop_details ? ` (${msg.stop_details.category}): ${msg.stop_details.explanation}` : ''}`);
  if (msg.stop_reason === 'max_tokens') throw new Error('response hit max_tokens');
  if ((msg.usage?.iterations ?? []).some((e) => e.type === 'fallback_message')) console.error(`  (served by fallback model ${msg.model})`);
  return msg;
}
const textOf = (msg) => msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const GEMINI_MIN_DELAY_MS = +(process.env.GEMINI_MIN_DELAY_MS || 5000);
const USE_GEMINI_GROUNDING = process.env.GEMINI_USE_GROUNDING === 'true';
let lastGeminiAt = 0;
const cleanJson = (s) => s.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();

async function groqText(prompt, { jsonMode = false, system = '' } = {}) {
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${GROQ_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
      ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
      messages: [
        ...(system ? [{ role: 'system', content: system }] : []),
        { role: 'user', content: prompt },
      ],
    }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`Groq HTTP ${res.status}: ${JSON.stringify(body)}`);
  const text = (body.choices?.[0]?.message?.content || '').trim();
  if (!text) throw new Error('Groq returned empty output');
  return jsonMode ? cleanJson(text) : text;
}

async function geminiText(prompt, { useSearch = false, jsonSchema = null, system = '' } = {}) {
  geminiClient ??= new GoogleGenAI({ apiKey: GEMINI_KEY, httpOptions: { apiVersion: 'v1beta' } });
  const input = system ? `${system}\n\n---\n\n${prompt}` : prompt;
  const req = {
    model: MODEL,
    input,
    // Only use paid google_search grounding if explicitly opted in; default uses free RSS/HN context passed in prompt.
    ...(useSearch && USE_GEMINI_GROUNDING ? { tools: [{ type: 'google_search' }] } : {}),
    ...(jsonSchema ? { response_format: { type: 'text', mime_type: 'application/json', schema: jsonSchema } } : {}),
  };
  for (let attempt = 1; attempt <= 3; attempt++) {
    const gap = GEMINI_MIN_DELAY_MS - (Date.now() - lastGeminiAt);
    if (lastGeminiAt > 0 && gap > 0) await sleep(gap);
    try {
      lastGeminiAt = Date.now();
      const resp = await geminiClient.interactions.create(req);
      const text = (resp.output_text || '').trim();
      if (!text) throw new Error('Gemini returned empty output');
      return jsonSchema ? cleanJson(text) : text;
    } catch (e) {
      const msg = String(e?.message || e);
      const isTransient = e?.status >= 500 || e?.status === 429 || /429|RESOURCE_EXHAUSTED/i.test(msg);
      if (!isTransient || attempt >= 3) {
        if (GROQ_KEY) {
          console.error(`  ↻ Gemini failed (${e?.status || msg.slice(0, 60)}); falling back to Groq…`);
          return groqText(prompt, { jsonMode: !!jsonSchema, system });
        }
        throw e;
      }
      const waitMs = 8000 * attempt;
      console.error(`  ↻ Gemini ${e?.status || 'transient'} error; waiting ${(waitMs / 1000).toFixed(0)}s before retry ${attempt}/2…`);
      await sleep(waitMs);
    }
  }
}

async function llmText(prompt, opts = {}) {
  if (PROVIDER === 'gemini') return geminiText(prompt, opts);
  if (PROVIDER === 'groq') return groqText(prompt, { jsonMode: !!opts.jsonSchema, system: opts.system });
  throw new Error(`unsupported provider for llmText: ${PROVIDER}`);
}

// ---------- phase 0: top-3 search demand discovery ----------
const TODAY = new Date().toISOString().slice(0, 10);
async function discoverTopTopics(avoid) {
  const live = PROVIDER !== 'anthropic' && !USE_GEMINI_GROUNDING ? formatItems(await gatherTrendingOutages()) : '';
  const prompt = `Today is ${TODAY}. We are launching a viral YouTube Shorts + Instagram Reels series ("REAL OUTAGES" — 45–55 s Hinglish dark-telemetry system-design explainers targeting developers, SREs, CS students, and curious tech users in India and globally). Goal: maximize views, watch-time, and search discovery over the next 7 days.

${live ? `LIVE news headlines gathered right now:\n${live}\n\nPick from these live headlines:` : 'Use web search to check the hottest, most-searched tech/cloud/AI/social-app outages happening RIGHT NOW.'}

Rules:
- Pick a REAL outage/crash that ALREADY HAPPENED (not a future prediction or warning).
- Strongly prefer items tagged \`[FRESH <72h]\` first so twice-a-day runs always cover breaking news.
- Do NOT pick both a cloud outage AND a downstream customer of that same outage.
- Avoid anything covering the same underlying incident as these already-covered/published topics (even from a different angle):
${avoid}
${feedbackBlock ? `\n${feedbackBlock}\n` : ''}
Return STRICTLY:
1. A ranked **TOP 3 SEARCHED TOPICS** list (#1, #2, #3), each with:
   - Exact high-intent search query users are typing
   - Incident / topic name & date
   - Why it ranks Top 3 right now (recency, mainstream news coverage, search buzz, viral hook)
   - Source URL(s)
2. One line: \`SELECTED: #1 — <exact incident name and date>\` (choose the one with the strongest combination of active search volume, clear technical root cause + cascade, concrete numbers, and known fix).`;
  if (PROVIDER !== 'anthropic') return llmText(prompt, { useSearch: true });
  const messages = [{ role: 'user', content: prompt }];
  for (let turn = 0; turn < 6; turn++) {
    const msg = await call({ max_tokens: 16000, output_config: { effort: 'medium' },
      tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 6 }], messages });
    if (msg.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: msg.content }); continue; }
    return textOf(msg).trim();
  }
  throw new Error('trending topic discovery did not finish');
}

// ---------- phase 1: research ----------
async function research(topic, avoid, backlog, trendingRanking = '') {
  const queryTopic = topic || backlog?.title || trendingRanking.match(/SELECTED:\s*#1\s*[—-]\s*(.+)/)?.[1] || '';
  const liveCtx = PROVIDER !== 'anthropic' && !USE_GEMINI_GROUNDING && queryTopic ? await gatherTopicContext(queryTopic) : '';
  const ask = backlog
    ? `Our topic backlog entry (a concept, our own draft - the hook and metrics in it are illustrative, not facts):
${JSON.stringify(backlog, null, 1)}
Find the best real, publicly documented incident that illustrates this concept and research it (prefer one users actively search for right now). If no real incident fits well,
say "COMPOSITE" on the first line and build a realistic composite scenario from documented patterns instead.`
    : trendingRanking
    ? `We ranked the Top 3 currently searched topics below:\n${trendingRanking}\n\nResearch the SELECTED (#1) incident thoroughly.`
    : topic
    ? `Research this real outage: "${topic}".`
    : `Pick ONE real, publicly documented tech/infrastructure outage from roughly the last 24 months that would make a great 45-second explainer.
Requirements: a clear technical root cause (not "human error" alone), a visible cascade, concrete numbers, and a known fix or mitigation.
Avoid anything too close to these already-covered topics:\n${avoid}`;
  const prompt = `${ask}
${liveCtx ? `\nLive news & HN references for this topic:\n${liveCtx}\n` : ''}
Prefer the operator's own post-mortem or major news reports. Write a fact brief (max 250 words):
- TOPIC: one line
- SEARCH QUERY: the exact top user search phrase this Short should target
- WHAT FAILED, WHEN (UTC if known), BLAST RADIUS
- MECHANISM: the chain from trigger to outage, bottom layer first
- NUMBERS: 3-5 figures with what they measure (only figures you found; mark estimates)
- FIX: what they changed, phrased as primary vs backup / before vs after
- SOURCES: URLs
No speculation presented as fact.`;
  if (PROVIDER !== 'anthropic') return llmText(prompt, { useSearch: true });
  const messages = [{ role: 'user', content: prompt }];
  for (let turn = 0; turn < 6; turn++) {
    const msg = await call({ max_tokens: 16000, output_config: { effort: 'medium' },
      tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 6 }], messages });
    if (msg.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: msg.content }); continue; }
    return textOf(msg).trim();
  }
  throw new Error('research did not finish');
}

// ---------- phase 2: write + validate loop ----------
const SYSTEM = `You write data decks for a 9:16 short-video series "REAL OUTAGES" - dark telemetry-style explainers of real system failures.
Voice: punchy Indian Hinglish like a senior engineer explaining to juniors. Write Hindi words in CLEAN DEVANAGARI while keeping standard English tech terms intact (e.g. "अचानक, API और database बंद हो गए।" or "सिर्फ़ एक failover ने सिस्टम बचा लिया।") so Indian neural TTS reads them with warm, natural Hindi intonation.
Pacing: keep every subtitle sentence SHORT and punchy (6 to 10 words max), using commas and periods for natural breathing pauses. No filler, no emojis.
The deck drives a fixed 7-beat animation; every string is rendered in a fixed-size card, so length caps are hard limits.

Beats (in order): hook (services flip running->crashed, a counter, then a 1-word amber punchline such as "कैसे?" or "Why?"),
stack (3 architecture tiers 01/02/03), grid (a 6x3 node matrix with a UTC timestamp, nodes crash in waves),
cascade (layers listed top->bottom, they fail bottom-up), impact (headline + 2-3 animated metrics with sub-labels),
fix (PRIMARY fails, BACKUP takes over - or BEFORE/AFTER), close (an engaging question for comments + "SAVE KAR LO" style CTA).

Hard rules:
- Output ONLY the deck JSON matching the schema. Keep "schemaVersion": 1.
- Total duration ${RULES.minTotal}-${RULES.maxTotal} s; subtitles must be readable: at most ${RULES.maxCps} characters per second per beat
  (sum of characters of a beat's subs / its duration). Prefer 6-7 s beats with 3-4 short subtitle lines.
- Titles: max 2 lines at 38px bold on a 476px-wide card - aim for <= 36 characters. Badge labels are short ALL-CAPS.
- Single-line fields (labels, names, notes, details, captions) are truncated if too long - stay well under the caps.
- Numbers must come from the fact brief; round sensibly. Use metric decimals only when meaningful.
- NEVER invent placeholder numbers (like 999999, 123456) and NEVER use a calendar date as a metric (no "OUTAGE DATE: 14 dec", no "DAY IN DEC: 13th"). If exact counts aren't in the brief, use verified qualitative/real counts (hours down, platforms hit, HTTP status code, percentage) and note "Estimates" in impact.footnote.
- Proofread every Hinglish subtitle carefully: no typos (e.g. "Somwar" not "Somalwar", "Aakhirkaar" not "Aakhirlik") and no stutter words (e.g. "aise" not "a aise").
- Facts must be accurate to the brief. If a detail is unknown, describe it generically rather than inventing specifics.
- The animation follows the voiceover word by word, so write the subs as the cue sheet:
  hook: line 1 is an instant pattern-interrupt (2-4 words naming the famous brand or shock, e.g. "IndiGo flights रुक गईं।"), line 2 says things started failing (the services crash on it),
    line 3 carries the counter's number, the last line sets up the punchline ("वजह? सिर्फ़ एक file.").
  grid: line 2 describes the nodes failing (the outbreak runs while it is spoken).
  cascade: line 1 names the bottom failure, line 2 walks up the layers.
  impact: one line says the headline phrase (its first words verbatim); then one line per metric, in metric order,
    each naming that number; the last metric is the gut-punch (money/users).
  fix: line 1 names the failure, line 2 the takeover (the switch animates on it), the last line the prevention.
    Prefer automation + alerting (auto-rotation, failover, rate limits) over a passive backup.
  close: line 1 is the question, the last line is the CTA. Make the question about the viewer's own experience
    ("कभी prod में ... देखा है?") - it draws more comments than a quiz, and keep the ending snappy so viewers loop back to the hook.
- Optional per-beat "motion": {"cameraTarget": "none|top|center|bottom", "emphasis": "subtle|intense", "transition": "slide|zoom|cut"}
  Use varied "motion" presets on key beats (e.g. "zoom" + "bottom" on cascade, "zoom" + "center" on impact/fix) so each Short feels distinct and dynamic.
- impact.footnote: if the brief says COMPOSITE or any shown number is an estimate, use "Composite scenario · numbers illustrative"
  (or "Estimates · <source>"); for a documented incident cite the source briefly, e.g. "Source: <operator> post-mortem".

Length/shape caps (path: constraint):
${capsDigest()}

A complete, valid example deck (different topic - copy the structure and tone, not the content):
${example}`;

const REVIEW_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['ok', 'issues'],
  properties: {
    ok: { type: 'boolean' },
    issues: { type: 'array', items: { type: 'string' } },
  },
};

// Fast QC reviewer pass: compares the generated deck strictly against the fact brief for hallucinated numbers,
// calendar-date metrics, contradictions, and Hinglish typos/stutters before spending 4 minutes rendering in Remotion.
async function reviewDeck(deck, brief) {
  const prompt = `You are a strict QA editor for a viral Hinglish "REAL OUTAGES" YouTube Short.
Check the draft deck JSON strictly against the fact brief and flag ONLY real, concrete defects:
1. Hallucinated or ungrounded numbers in hook.counter or impact.metrics that contradict or are completely unsupported by the brief (ignore reasonable rounding or marking "Estimates" in footnote).
2. Calendar dates or dummy labels disguised as metrics (e.g. "DAY IN DEC: 13th", "OUTAGE DATE: 14 dec", "999999").
3. Clear Hinglish/Hindi/English typos or stutter words (e.g. "Somalwar" instead of "Somwar", "Aakhirlik" instead of "Aakhirkaar", "a aise" instead of "aise"). Do NOT flag intentional Hindi reduplication like "ek ek" or "kabhi kabhi".
4. Factual contradictions with the brief.

Return {"ok": true, "issues": []} if clean; otherwise {"ok": false, "issues": ["<exact path>: <what to fix>"]}.

Fact brief:
${brief}

Draft deck JSON:
${JSON.stringify(deck)}`;
  let raw;
  if (PROVIDER !== 'anthropic') {
    raw = await llmText(prompt, { jsonSchema: REVIEW_SCHEMA });
  } else {
    const msg = await call({
      max_tokens: 2000,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: REVIEW_SCHEMA } },
      messages: [{ role: 'user', content: prompt }],
    });
    raw = textOf(msg);
  }
  return JSON.parse(raw);
}

async function writeDeck(brief, { tag, avoidIds }) {
  const initialPrompt = `Fact brief:\n${brief}\n\n${feedbackBlock ? `${feedbackBlock}\n\n` : ''}Write the deck. Use hud {"series":"REAL OUTAGES","tag":"${tag}"}.
Choose a new kebab-case id (not one of: ${avoidIds.join(', ')}).`;
  const messages = [{ role: 'user', content: initialPrompt }];
  const fmt = { type: 'json_schema', schema: stripSchema(schema) };
  const gemSchema = geminiSchema(schema);
  let lastErrors = [];
  let geminiHistory = initialPrompt;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    console.error(`• writing deck via ${PROVIDER} (${MODEL}, attempt ${attempt}/${ATTEMPTS})…`);
    let raw, assistantContent = null;
    if (PROVIDER !== 'anthropic') {
      raw = await llmText(geminiHistory, { system: SYSTEM, jsonSchema: gemSchema });
    } else {
      const msg = await call({ max_tokens: 32000, output_config: { effort: EFFORT, format: fmt }, system: SYSTEM, messages });
      raw = textOf(msg);
      assistantContent = msg.content;
    }
    let deck, errors;
    try { deck = JSON.parse(raw); } catch (e) { errors = [`output is not valid JSON: ${e.message}`]; }
    if (deck) {
      deck.hud = { series: 'REAL OUTAGES', tag };                      // enforce, don't trust
      errors = await validateDeck(deck);
      if (avoidIds.includes(deck.id)) errors.push(`id: "${deck.id}" already exists, pick another`);
      // Content-quality QC: block placeholder counters and calendar dates disguised as impact metrics.
      const ctrTo = deck.beats?.hook?.counter?.to;
      if ([99999, 999999, 12345, 123456, 1234567].includes(ctrTo)) {
        errors.push(`beats.hook.counter.to: ${ctrTo} looks like a placeholder number; use a real figure from the brief`);
      }
      for (const [mi, m] of (deck.beats?.impact?.metrics || []).entries()) {
        if (/^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|st|nd|rd|th|cnt)$/i.test(String(m.unit || '').trim()) || /\b(date|day in)\b/i.test(String(m.label || ''))) {
          errors.push(`beats.impact.metrics[${mi}]: "${m.label}: ${m.to} ${m.unit}" looks like a calendar date or dummy unit; use a real impact metric (hrs, %, apps, flights, etc.)`);
        }
      }
      if (!errors.length && !flag('--no-audit')) {
        const { auditDeck, problems } = await import('./audit-browser.mjs');
        const { report } = await auditDeck(deck);
        errors = report.flatMap(problems).map((p) => `rendered layout: ${p} - shorten that text`);
      }
      if (!errors.length && !flag('--no-review')) {
        try {
          console.error('• running QC fact-check + Hinglish proofread…');
          const rev = await reviewDeck(deck, brief);
          if (!rev.ok && Array.isArray(rev.issues) && rev.issues.length) {
            if (attempt < ATTEMPTS) {
              errors = rev.issues.map((x) => `QC review: ${x}`);
            } else {
              console.error(`  ⚠ final QC warnings (proceeding): ${rev.issues.join(' | ')}`);
            }
          } else {
            console.error('  ✓ QC review passed');
          }
        } catch (e) {
          console.error(`  ⚠ QC review skipped (${e.message})`);
        }
      }
    }
    if (!errors.length) return deck;
    lastErrors = errors;
    console.error(`  ${errors.length} problem(s):\n    ${errors.join('\n    ')}`);
    const feedback = `The deck failed validation:\n- ${errors.join('\n- ')}\nIMPORTANT: ONLY fix the exact failing fields above (keep every already-valid field and subtitle length intact so chars/s stays <= 17). Return the complete corrected deck JSON.`;
    if (PROVIDER !== 'anthropic') {
      geminiHistory = `${initialPrompt}\n\nYour previous draft:\n${raw}\n\n${feedback}`;
    } else {
      messages.push({ role: 'assistant', content: assistantContent });
      messages.push({ role: 'user', content: feedback });
    }
  }
  throw new Error(`no valid deck after ${ATTEMPTS} attempts:\n  ${lastErrors.join('\n  ')}`);
}

// ---------- phase 3: viral platform metadata (YouTube Shorts + Instagram Reels) ----------
const META_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['youtube', 'instagram'],
  properties: {
    youtube: {
      type: 'object',
      additionalProperties: false,
      required: ['title', 'description', 'tags', 'pinnedComment'],
      properties: {
        title: { type: 'string' },
        description: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
        pinnedComment: { type: 'string' },
      },
    },
    instagram: {
      type: 'object',
      additionalProperties: false,
      required: ['caption', 'hashtags'],
      properties: {
        caption: { type: 'string' },
        hashtags: { type: 'array', items: { type: 'string' } },
      },
    },
  },
};

async function generateMeta(deck, brief) {
  const prompt = `Write viral, search-optimized publishing metadata for this 9:16 Hinglish outage explainer Short/Reel.
Requirements:
- youtube.title: <= 90 chars, front-load the exact high-intent search keyword users type, spark curiosity (no clickbait lies), include "#Shorts".
- youtube.description: 2-line punchy summary in Hinglish/English using top search keywords naturally, key lesson, source URLs from the brief, comment prompt, and 3-5 relevant hashtags.
- youtube.tags: 8-12 concise search tags (no leading "#"), mix of incident/brand terms + system design terms.
- youtube.pinnedComment: 1 short comment-bait question based on the close beat to boost engagement.
- instagram.caption: scroll-stopping first line, 2 short lines on what broke + the fix, question CTA, save CTA. Keep <= 600 chars.
- instagram.hashtags: 5-8 targeted hashtags (with "#"), mixing broad (#systemdesign #devops) and incident-specific tags.
${feedbackBlock ? `\n${feedbackBlock}\n` : ''}
Fact brief:
${brief}

Deck summary:
${JSON.stringify({ id: deck.id, hook: deck.beats.hook.title, impact: deck.beats.impact.headline, fix: deck.beats.fix.note, question: deck.beats.close.question, cta: deck.beats.close.cta })}`;
  let raw;
  if (PROVIDER !== 'anthropic') {
    raw = await llmText(prompt, { jsonSchema: META_SCHEMA });
  } else {
    const msg = await call({
      max_tokens: 4000,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: META_SCHEMA } },
      messages: [{ role: 'user', content: prompt }],
    });
    raw = textOf(msg);
  }
  const meta = JSON.parse(raw);
  // Land the IG cover right when the hook counter peaks, before the dim/blur transition.
  meta.instagram.thumbOffsetMs = Math.round(Math.max(1, deck.beats.hook.duration * 0.55) * 1000);
  return meta;
}

// ---------- main ----------
if (flag('--print-prompt')) {
  console.log(SYSTEM);
  console.log('\n--- output_config.format.schema ---\n' + JSON.stringify(stripSchema(schema)));
  process.exit(0);
}
if (PROVIDER === 'gemini' && !GEMINI_KEY && !GROQ_KEY) {
  console.error('✗ GEMINI_API_KEY, GROQ_API_KEY, or ANTHROPIC_API_KEY is not set.');
  process.exit(1);
}
if (PROVIDER === 'groq' && !GROQ_KEY) {
  console.error('✗ GROQ_API_KEY is not set.');
  process.exit(1);
}
if (PROVIDER === 'anthropic' && !ANTHROPIC_KEY) {
  console.error('✗ ANTHROPIC_API_KEY is not set.');
  process.exit(1);
}
console.error(`• provider: ${PROVIDER} (${MODEL})`);
const existing = (await loadDecks()).map((x) => x.deck);
const pubState = readPublishedState();
const insights = loadAnalyticsInsights();
const feedbackBlock = formatInsightsFeedback(insights);
if (feedbackBlock) console.error('• loaded analytics feedback from analytics/insights.json');
const avoidIds = existing.map((d) => d.id);
const avoid = existing.map((d) => {
  const yt = pubState?.[d.id]?.youtube;
  const extra = yt?.title ? ` | published "${yt.title}" (${(yt.publishedAt || '').slice(0, 10)})` : '';
  return `- ${d.id}: ${d.beats.hook.title} / ${d.beats.impact.headline}${extra}`;
}).join('\n');
const covered = coveredItems(existing, pubState);
const allowDup = flag('--allow-duplicate');
const nextNo = Math.max(1, ...existing.map((d) => +(d.hud.tag.match(/(\d+)\s*$/)?.[1] ?? 0))) + 1;
const tag = opt('--tag', `SYSTEM DESIGN • ${String(nextNo).padStart(2, '0')}`);
const topic = opt('--topic', process.env.REEL_TOPIC || '');
const topicId = opt('--topic-id', process.env.REEL_TOPIC_ID || '');
const requestedMode = flag('--fresh') ? 'fresh' : (opt('--mode', process.env.REEL_MODE || 'trending') || 'trending').toLowerCase();
const mode = topic || topicId ? 'explicit' : ['trending', 'backlog', 'fresh'].includes(requestedMode) ? requestedMode : 'trending';

// Pick the next pending backlog topic that does not duplicate any covered deck/published reel.
// Duplicate pending entries are skipped (and marked skipped-duplicate when saved) so the pipeline never stalls.
function pickFreshBacklog(doc, coveredItemsList, idsToAvoid, { allowDuplicate = false } = {}) {
  if (!doc?.topics) return null;
  for (const t of doc.topics) {
    if (t.status !== 'pending') continue;
    if (!allowDuplicate) {
      const candidateText = `${t.slug.replaceAll('-', ' ')} ${t.title} ${t.summary || ''}`;
      const dup = idsToAvoid.includes(t.slug)
        ? { id: t.slug, reason: 'same deck id' }
        : findDuplicate(candidateText, coveredItemsList);
      if (dup) {
        console.error(`  • skipping duplicate backlog #${t.id} "${t.title}" (matches ${dup.id}: ${dup.reason})`);
        Object.assign(t, { status: 'skipped-duplicate', duplicate_of: dup.id });
        continue;
      }
    }
    return t;
  }
  return null;
}

// Topic backlog (scripts/topics.json): used when mode=backlog or --topic-id N is given.
const backlogFile = path.join(root, 'scripts/topics.json');
const useBacklog = mode === 'backlog' || !!topicId;
let backlogDoc = useBacklog ? JSON.parse(readFileSync(backlogFile, 'utf8')) : null;
let backlog = topicId
  ? (backlogDoc?.topics.find((t) => String(t.id) === topicId) ?? null)
  : (useBacklog ? pickFreshBacklog(backlogDoc, covered, avoidIds, { allowDuplicate: allowDup }) : null);
if (topicId && !backlog) { console.error(`✗ no topic with id ${topicId} in scripts/topics.json`); process.exit(2); }
if (mode === 'backlog' && !backlog) {
  console.error('• no fresh pending backlog topics left; falling back to trending outage discovery');
}

try {
  let trendingRanking = '';
  let brief = topic || (backlog && JSON.stringify(backlog, null, 1));
  if (!flag('--no-research')) {
    if (mode === 'trending' || (mode === 'backlog' && !backlog)) {
      console.error('• discovering top 3 searched outage topics right now…');
      trendingRanking = await discoverTopTopics(avoid);
      console.error(trendingRanking.split('\n').map((l) => `  │ ${l}`).join('\n'));
      // Code-level duplicate guard on the selected topic: retry once, then fall back to a fresh evergreen backlog topic.
      const selected = () => trendingRanking.match(/SELECTED:\s*#?\d*\s*[—-]?\s*(.+)/)?.[1]?.trim() || '';
      let dup = selected() && findDuplicate(selected(), covered);
      if (dup && !allowDup) {
        console.error(`  ✗ "${selected()}" duplicates ${dup.id} (${dup.reason}); asking for a different incident…`);
        trendingRanking = await discoverTopTopics(`${avoid}\n- REJECTED just now as a duplicate: ${selected()} (pick a different company AND incident)`);
        console.error(trendingRanking.split('\n').map((l) => `  │ ${l}`).join('\n'));
        dup = selected() && findDuplicate(selected(), covered);
      }
      if (dup && !allowDup) {
        backlogDoc = backlogDoc || JSON.parse(readFileSync(backlogFile, 'utf8'));
        backlog = pickFreshBacklog(backlogDoc, covered, avoidIds, { allowDuplicate: false });
        if (!backlog) throw new Error(`trending pick "${selected()}" duplicates ${dup.id} (${dup.reason}) and the backlog has no fresh pending topic`);
        console.error(`  ✗ still a duplicate (${dup.id}); falling back to backlog #${backlog.id} "${backlog.title}"`);
        trendingRanking = '';
      }
    }
    console.error(`• researching ${backlog ? `backlog #${backlog.id} "${backlog.title}"` : topic ? `"${topic}"` : trendingRanking ? 'selected #1 trending topic' : 'a fresh outage'}…`);
    const factBrief = await research(topic, avoid, backlog, trendingRanking);
    console.error(factBrief.split('\n').map((l) => `  │ ${l}`).join('\n'));
    brief = trendingRanking ? `## Top 3 Searched Topics (${TODAY})\n\n${trendingRanking}\n\n## Fact Brief\n\n${factBrief}` : factBrief;
  } else if (!brief) throw new Error('--no-research needs --topic or a backlog topic');

  let deck = await writeDeck(brief, { tag, avoidIds });
  // Final guard on the finished deck (news modes only; instead of failing the pipeline, pivot to a fresh backlog topic).
  if ((mode === 'trending' || mode === 'fresh') && !backlog && !allowDup) {
    const dup = avoidIds.includes(deck.id) ? { id: deck.id, reason: 'same deck id' } : findDuplicate(deckText(deck), covered);
    if (dup) {
      backlogDoc = backlogDoc || JSON.parse(readFileSync(backlogFile, 'utf8'));
      const fallback = pickFreshBacklog(backlogDoc, covered, avoidIds, { allowDuplicate: false });
      if (!fallback) throw new Error(`generated deck ${deck.id} duplicates ${dup.id} (${dup.reason}) and no fresh backlog topic is available`);
      console.error(`  ⚠ generated deck ${deck.id} duplicates ${dup.id} (${dup.reason}); switching to backlog #${fallback.id} "${fallback.title}" instead of failing`);
      backlog = fallback;
      const fbBrief = flag('--no-research') ? JSON.stringify(backlog, null, 1) : await research('', avoid, backlog, '');
      brief = fbBrief;
      deck = await writeDeck(brief, { tag, avoidIds });
    }
  }
  let meta = null;
  if (!flag('--no-meta')) {
    console.error('• generating YouTube Shorts + Instagram Reels metadata…');
    try { meta = await generateMeta(deck, brief); }
    catch (e) { console.error(`  ⚠ metadata generation failed (${e.message}); publishers will fall back to deck defaults`); }
  }
  const file = path.join(root, 'decks', `${deck.id}.json`);
  const json = `${JSON.stringify(deck, null, 2)}\n`;
  if (flag('--dry-run')) process.stdout.write(json);
  else {
    writeFileSync(file, json);
    mkdirSync(path.join(root, 'out'), { recursive: true });
    const briefFile = path.join(root, 'out', `${deck.id}.brief.md`);
    writeFileSync(briefFile, `${brief}\n`); // top-3 search demand + research notes + sources, for the release body
    const metaFile = path.join(root, 'out', `${deck.id}.meta.json`);
    if (meta) writeFileSync(metaFile, `${JSON.stringify(meta, null, 2)}\n`);
    if (backlog) {
      Object.assign(backlog, { status: 'done', deck: `decks/${deck.id}.json`, generated: TODAY });
      writeFileSync(backlogFile, JSON.stringify(backlogDoc, null, 2)); // same style as the hand-written file (2-space, no final newline)
      console.error(`  backlog #${backlog.id} marked done`);
    }
    console.error(`✓ ${path.relative(root, file)}  (${tag}, ${BEAT_ORDER.reduce((s, k) => s + deck.beats[k].duration, 0)} s)`);
    if (process.env.GITHUB_STEP_SUMMARY) {
      const summary = [
        `## Generated Deck: \`${deck.id}\` (${tag})`,
        `- **Mode:** \`${mode}\``,
        `- **Hook:** ${deck.beats.hook.title}`,
        meta?.youtube?.title ? `- **YouTube Title:** ${meta.youtube.title}` : '',
        trendingRanking ? `\n### Top 3 Searched Topics\n${trendingRanking}` : '',
      ].filter(Boolean).join('\n');
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n\n`);
    }
    if (process.env.GITHUB_OUTPUT) {
      appendFileSync(process.env.GITHUB_OUTPUT, `deck=decks/${deck.id}.json\nid=${deck.id}\ntag=${tag}\nbrief=out/${deck.id}.brief.md\nmeta=${meta ? `out/${deck.id}.meta.json` : ''}\n`);
    }
  }
} catch (e) {
  console.error(`✗ ${e instanceof Anthropic.APIError ? `API ${e.status}: ${e.message}` : e.message}`);
  process.exit(1);
}
