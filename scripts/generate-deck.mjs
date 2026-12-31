#!/usr/bin/env node
// LLM deck generator: topic (or auto-picked trending consumer incident / backlog explainer) -> decks/<id>.json
// Defaults to schemaVersion: 2 (StoryDeck: 24-36s crisp visual storytelling + Devanagari voiceSubs + custom thumbnail).
// Pass --legacy-v1 for legacy 7-beat outage decks.
import Anthropic from '@anthropic-ai/sdk';
import { GoogleGenAI } from '@google/genai';
import { existsSync, readFileSync, writeFileSync, appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateDeck } from './validate-deck.mjs';
import { loadDecks } from './build-studio.mjs';
import { buildBreakout } from './build-breakout.mjs';
import { RULES, STORY_RULES, isBreakoutShortDeck, isStoryDeck, sanitizeStoryDeck, totalDuration, words } from '../src/timing.mjs';
import { formatItems, gatherTopicContext, gatherTrendingOutages } from './free-search.mjs';
import { formatInsightsFeedback, loadAnalyticsInsights, readPublishedState } from './publish-state.mjs';
import { coveredItems, deckText, findDuplicate } from './dedup.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const argv = process.argv.slice(2);
const flag = (k) => argv.includes(k);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };

const USE_LEGACY_V1 = flag('--legacy-v1');
const FORMAT_ARG = (opt('--format', process.env.REEL_FORMAT || (USE_LEGACY_V1 ? 'v1' : 'v2')) || 'v2').toLowerCase();
const USE_V6_3D = FORMAT_ARG === 'v6' || flag('--v6');
const GEMINI_KEY = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
const GROQ_KEY = process.env.GROQ_API_KEY || '';
const ANTHROPIC_KEY = USE_V6_3D ? '' : (process.env.ANTHROPIC_API_KEY || '');
const REQUESTED_PROVIDER = (opt('--provider', process.env.REEL_PROVIDER || 'auto') || 'auto').toLowerCase();
const PROVIDER = REQUESTED_PROVIDER === 'auto'
  ? (GROQ_KEY ? 'groq' : GEMINI_KEY ? 'gemini' : ANTHROPIC_KEY ? 'anthropic' : 'groq')
  : REQUESTED_PROVIDER;
const MODEL = PROVIDER === 'gemini'
  ? (process.env.GEMINI_MODEL || 'gemini-2.5-flash')
  : PROVIDER === 'groq'
  ? (process.env.GROQ_MODEL || 'llama-3.3-70b-versatile')
  : (process.env.REEL_MODEL || 'claude-opus-5-5');
const EFFORT = opt('--effort', 'high');
const ATTEMPTS = +opt('--attempts', 5);
const BETAS = ['server-side-fallback-2026-07-01'];
let client;
let geminiClient;

const schemaV1 = JSON.parse(readFileSync(path.join(root, 'schema/reel-deck.schema.json'), 'utf8'));
const schemaV2 = JSON.parse(readFileSync(path.join(root, 'schema/story-deck.schema.json'), 'utf8'));
const schemaV6 = JSON.parse(readFileSync(path.join(root, 'schema/breakout-short-deck.schema.json'), 'utf8'));
const activeSchema = USE_V6_3D ? schemaV6 : USE_LEGACY_V1 ? schemaV1 : schemaV2;
const example = readFileSync(path.join(root, USE_V6_3D ? 'src/sample-breakout-deck.json' : USE_LEGACY_V1 ? 'src/sample-deck.json' : 'src/sample-story-deck.json'), 'utf8');

const STRIP = new Set(['$schema', '$id', 'minLength', 'maxLength', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum',
  'multipleOf', 'pattern', 'minItems', 'maxItems', 'title']);
const stripSchema = (s) => (Array.isArray(s) ? s.map(stripSchema)
  : s && typeof s === 'object' ? Object.fromEntries(Object.entries(s).filter(([k]) => !STRIP.has(k)).map(([k, v]) => [k, stripSchema(v)])) : s);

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

function capsDigest(sRoot = activeSchema) {
  const lines = [];
  const deref = (s) => (s.$ref ? deref(s.$ref.split('/').slice(1).reduce((o, k) => o[k], sRoot)) : s);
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
  })(sRoot, '');
  return lines.join('\n');
}

async function call(params) {
  client ??= new Anthropic();
  const msg = await client.beta.messages.stream({ model: MODEL, betas: BETAS, fallbacks: 'default', ...params }).finalMessage();
  if (msg.stop_reason === 'refusal') throw new Error(`model refused${msg.stop_details ? ` (${msg.stop_details.category}): ${msg.stop_details.explanation}` : ''}`);
  if (msg.stop_reason === 'max_tokens') throw new Error('response hit max_tokens');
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

const TODAY = new Date().toISOString().slice(0, 10);

async function discoverTopTopics(avoid) {
  if (USE_V6_3D) {
    const prompt3d = `Today is ${TODAY}. Pick ONE viral everyday survival myth or hidden mechanical engineering mystery (like elevator emergency brakes, airplane cabin pressure, car hydroplaning, microwave door mesh, nuclear containment, submarine hull collapse, escalator comb plate) suitable for a 28-second 3D cutaway Short in conversational Hinglish.\nNever repeat:\n${avoid}\n\nReturn strictly:\n1. Top 3 high-curiosity everyday survival/hidden mechanics topics\n2. One line: \`SELECTED: #1 — <topic>\`.`;
    return llmText(prompt3d, { useSearch: false });
  }
  const live = PROVIDER !== 'anthropic' && !USE_GEMINI_GROUNDING ? formatItems(await gatherTrendingOutages()) : '';
  const prompt = `Today is ${TODAY}. We run a viral 9:16 Hinglish YouTube Shorts channel ("Learn with Abhi" — 24–36s visual explainers for Indian students, developers, and everyday smartphone/UPI users). Goal: maximize views, >90% watch-time, and comments in the next 7 days.

${live ? `LIVE news headlines gathered right now:\n${live}\n\nPick from these live headlines:` : 'Search current breaking consumer tech, banking/UPI, telecom, or AI incidents.'}

Rules:
- Pick a REAL, relatable incident affecting MILLIONS of everyday users (UPI, Indian banks, WhatsApp, Instagram, YouTube, ChatGPT/OpenAI, Jio/Airtel, IndiGo, Apple, Google, Cloudflare).
- REJECT obscure enterprise B2B software (no FreshBooks, Ivanti, AdvancedMD, CSG Forte, Moneris).
- Strongly prefer items tagged \`[FRESH <72h]\`.
- Never pick a topic covering the same brand/incident already listed below:
${avoid}
${feedbackBlock ? `\n${feedbackBlock}\n` : ''}
Return STRICTLY:
1. A ranked **TOP 3 SEARCHED TOPICS** list (#1, #2, #3) with query, incident & date, why Indian viewers care, and source URL(s).
2. One line: \`SELECTED: #1 — <exact incident name and date>\`.`;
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

async function research(topic, avoid, backlog, trendingRanking = '') {
  const queryTopic = topic || backlog?.title || trendingRanking.match(/SELECTED:\s*#1\s*[—-]\s*(.+)/)?.[1] || '';
  const liveCtx = PROVIDER !== 'anthropic' && !USE_GEMINI_GROUNDING && queryTopic ? await gatherTopicContext(queryTopic) : '';
  const ask = backlog
    ? `Our topic entry:\n${JSON.stringify(backlog, null, 1)}\nExplain the real-world mechanism simply with an everyday Indian analogy (chai stall, train ticket, kirana store, traffic police, etc.) and verified numbers.`
    : trendingRanking
    ? `Ranked Top 3 topics:\n${trendingRanking}\n\nResearch the SELECTED (#1) consumer incident thoroughly.`
    : topic
    ? `Research this topic/incident: "${topic}".`
    : `Pick ONE relatable consumer-tech / banking / AI system secret or major outage.`;
  const prompt = `${ask}
${liveCtx ? `\nLive references:\n${liveCtx}\n` : ''}
Write a concise fact brief (max 220 words):
- TOPIC
- EVERYDAY HOOK / ANALOGY (relatable to any Indian tech user)
- MECHANISM (2-3 simple steps)
- NUMBERS (2-4 concrete grounded figures)
- TAKEAWAY / LESSON
- SOURCES (URLs if news)`;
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

const SYSTEM_V6_3D = `You write viral 25-30s Hindi/Hinglish 3D Cutaway YouTube Shorts locked strictly to ONE niche: "3D Everyday Survival & Hidden Mechanics" (BreakoutShort v6).

STRICT SCRIPT & ABT FORMULA:
1. Total spoken script across all 5 beats MUST be 65-85 words in conversational Romanized Hinglish (` + '"line"' + `) + natural Devanagari phonetic equivalent (` + '"ttsLine"' + `) for crystal-clear Hindi TTS pronunciation!
2. BEAT 0 MUST START AT 0.0s MID-ACTION (NEVER write slow intros like "Kya aap jaante hain", "Aaj hum", or "Hello dosto").
3. Structure all 5 beats using ABT (AND -> BUT -> THEREFORE):
   - Beat 0 (AND): Immediate physical danger or mechanism failure ("Agar girti hui lift mein..."). sfxCue: "whoosh".
   - Beat 1 (BUT): Surprising hidden engineering backup / structure revealed by X-ray cutaway. sfxCue: "cable-hum".
   - Beat 2 (MECHANISM): Mechanical safety lock / internal physics reaction triggering. sfxCue: "brake-clamp".
   - Beat 3 (MYTH BUST): What most people do wrong in panic & why it fails. sfxCue: "thud".
   - Beat 4 (THEREFORE -> SEAMLESS LOOP): Exact survival posture/fix ending on an open grammatical connector clause that flows back into Beat 0's first word ("...kyunki"—ZERO "share karo", "subscribe", or "like" outros!). sfxCue: "thud".
4. Every beat MUST set "sceneType": "three-diorama", descriptive "sceneKind3d", and "powerWords" (2-3 impact words).
5. Output ONLY valid JSON with: id, title (<=56 chars + #3danimation #sciencehindi #shorts), description (concise 2-line Hinglish summary + STRICTLY "#3danimation #sciencehindi #shorts", NEVER "#viral" or "#fyp"), tags (["3danimation", "sciencehindi", "shorts", ...]), accent, lang: "hi", voice: "hi-IN-MadhurNeural", archetype: "3d-cutaway", scene3d, thumbnail, beats (5 items).`;

const SYSTEM_V2 = `You write high-retention 25-32 second Hindi/Hinglish 3D Visual Storytelling Shorts ("StoryDeck v2") modeled on 3M-6M view YouTube Shorts (3D View Hindi, Just Khushal, Zack D. Films).

CRITICAL STORYTELLING FORMULA (CHAIN OF CONSEQUENCES):
1. Output ONLY valid JSON matching schemaVersion: 2. Use 5-6 tight beats totaling 25-32 seconds (each beat 4.4-5.6s).
2. Beat 0 (0-4.8s INSTANT CRISIS HOOK): Start IN THE MIDDLE of physical danger or visual shock matched accurately to your scene artwork — NEVER a calm warmup like "Darwaza band hua" or textbook definition.
   Include "metricFrom", "metricTo", and "metricUnit" (or "metricPrefix") on Beat 0's visual when a countdown/temperature/timer fits (triggers animated corner HUD for mute scrollers).
3. Beats 1..N-2 (ESCALATING CAUSE -> MECHANISM -> REVEAL CHAIN): Every beat reveals the hidden 3D X-ray mechanism or fatal mistake ("Lekin asli sach...", "Agar galti se...", "Niche springs...") so retention stays high.
4. Final Beat ("verdict"): Deliver the surprising survival rule/solution + end cleanly on an open grammatical loop back to Beat 0 (zero share/subscribe outro).
5. Dual subtitles on every beat (STRICT 1:1 WORD PARITY & NO TRAILING COMMAS):
   - "subs": 2 ultra-short Romanized Hinglish lines (max 38 chars/line, readable <= ${STORY_RULES.maxCps} chars/s) rendered 3 words at a time in giant black-stroked captions. Do NOT end line 0 with a comma so TTS flows without dead air.
   - "voiceSubs": EXACT same number of lines AND EXACT SAME word/token count per line as "subs", written in natural conversational DEVANAGARI Hindi (e.g. "अचानक 5 मंज़िल से लिफ्ट गिरी!" matches "Achanak 5 manzil se lift giri!" = 6 words each) so karaoke highlights align 1:1!
6. "scenePrompt" on EVERY beat (60-220 chars): Describe a vivid 9:16 3D Pixar/Unreal stylized scene or glowing X-ray cutaway showing what happens in THIS beat (consistent character/object count with copy, vivid lighting, zero text inside image).
7. "thumbnail": 2-4 word viral shock headline (<= 26 chars, e.g. "LIFT GIR JAYE TOH?", "100% CHARGE = BLAST?"), 1 highlight word, punchy stat (e.g. "3 LOG • 3D TRUTH", "3 SEC CLONE"), 1 emoji, and coral/amber accent.
8. "headlineTop" & "headlineBottom": Beat 0 shows the red/yellow 3-second viral opening banner (<= 24 chars each).

Caps:
${capsDigest(schemaV2)}

Reference format:
${example}`;

const SYSTEM_V1 = `You write data decks for a 9:16 short-video series "REAL OUTAGES" (schemaVersion: 1).
Total duration ${RULES.minTotal}-${RULES.maxTotal} s; subs <= ${RULES.maxCps} chars/s.
${capsDigest(schemaV1)}
Example:
${example}`;

const SYSTEM = USE_V6_3D ? SYSTEM_V6_3D : USE_LEGACY_V1 ? SYSTEM_V1 : SYSTEM_V2;

const REVIEW_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['ok', 'issues'],
  properties: {
    ok: { type: 'boolean' },
    issues: { type: 'array', items: { type: 'string' } },
  },
};

async function reviewDeck(deck, brief) {
  const prompt = `You are a strict QA editor for a viral Hinglish YouTube Short.
Check this draft deck against the fact brief and flag ONLY real defects:
1. Ungrounded/fake numbers (e.g. 999999 or calendar dates as metrics).
2. Clear Hinglish typos or missing Devanagari in voiceSubs (every voiceSubs line in v2 MUST use Devanagari script so TTS reads smoothly).
3. Boring/repetitive visual.kind on consecutive beats.
4. Factual contradictions with the brief.

Return {"ok": true, "issues": []} if clean; otherwise {"ok": false, "issues": ["<path>: <fix>"]}.

Fact brief:
${brief}

Draft deck JSON:
${JSON.stringify(deck)}`;
  let raw;
  if (PROVIDER !== 'anthropic') raw = await llmText(prompt, { jsonSchema: REVIEW_SCHEMA });
  else {
    const msg = await call({
      max_tokens: 2000,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: REVIEW_SCHEMA } },
      messages: [{ role: 'user', content: prompt }],
    });
    raw = textOf(msg);
  }
  return JSON.parse(raw);
}

const V6_SPEC_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['id', 'title', 'description', 'tags', 'accent', 'thumbnail', 'beats'],
  properties: {
    id: { type: 'string' },
    title: { type: 'string' },
    description: { type: 'string' },
    tags: { type: 'array', items: { type: 'string' } },
    accent: { type: 'string', enum: ['amber', 'coral', 'blue', 'emerald', 'violet'] },
    lang: { type: 'string' },
    voice: { type: 'string' },
    archetype: { type: 'string' },
    scene3d: { type: 'string' },
    thumbnail: {
      type: 'object',
      additionalProperties: false,
      required: ['kicker', 'headline', 'highlight', 'stat', 'emoji', 'accent'],
      properties: {
        kicker: { type: 'string' },
        headline: { type: 'string' },
        highlight: { type: 'string' },
        stat: { type: 'string' },
        emoji: { type: 'string' },
        accent: { type: 'string', enum: ['amber', 'coral', 'blue', 'emerald', 'violet'] },
      },
    },
    beats: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'sceneType', 'sceneKind3d', 'sfxCue', 'line', 'ttsLine', 'powerWords'],
        properties: {
          id: { type: 'string' },
          sceneType: { type: 'string', enum: ['three-diorama'] },
          sceneKind3d: { type: 'string' },
          callout: { type: 'string' },
          sfxCue: { type: 'string', enum: ['whoosh', 'cable-hum', 'brake-clamp', 'thud', 'slam', 'scan'] },
          line: { type: 'string' },
          ttsLine: { type: 'string' },
          powerWords: { type: 'array', items: { type: 'string' } },
        },
      },
    },
  },
};

async function writeV63dDeck(brief, { avoidIds }) {
  const initialPrompt = `Niche: 3D Everyday Survival & Hidden Mechanics (Hinglish ABT).\nTopic brief:\n${brief}\n\nChoose a unique kebab-case id not in: ${avoidIds.join(', ')}.\nStrict rules: 5 beats, total 65-85 words in Hinglish 'line' + matching Devanagari 'ttsLine', 0.0s mid-action start, seamless loop ending (zero share/subscribe outro), optional short upper-third 'callout' <= 20 chars on key beats, 3 niche hashtags #3danimation #sciencehindi #shorts only.`;
  let historyPrompt = initialPrompt;
  let lastErrors = [];
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    console.error(`• writing v6 3D ABT spec via free-tier ${PROVIDER} (${MODEL}, attempt ${attempt}/${ATTEMPTS})…`);
    const raw = await llmText(historyPrompt, { system: SYSTEM_V6_3D, jsonSchema: V6_SPEC_SCHEMA });
    let spec;
    const errors = [];
    try { spec = JSON.parse(raw); } catch (e) { errors.push(`invalid JSON: ${e.message}`); }
    if (spec) {
      if (!/^[a-z0-9-]{3,48}$/.test(spec.id || '')) errors.push('id: must be 3-48 lowercase kebab-case chars');
      if (avoidIds.includes(spec.id)) errors.push(`id: "${spec.id}" already exists`);
      if (!Array.isArray(spec.beats) || spec.beats.length !== 5) errors.push('beats: must contain exactly 5 continuous 3D beats');
      const fullText = (spec.beats || []).map((b) => String(b.line || '')).join(' ');
      const wc = words(fullText).length;
      if (wc < 65 || wc > 85) errors.push(`beats: total word count is ${wc}; must be 65-85 words`);
      const first = String(spec.beats?.[0]?.line || '').trim();
      if (/^(kya aap jaante|aaj hum|hello|dosto|welcome|is video mein|aaiye)/i.test(first)) {
        errors.push('beats[0].line: must start at 0.0s mid-action without intro fluff');
      }
      if (/\b(share karo|subscribe|like karo|follow karo|bell icon|apno ko bhejo)\b/i.test(fullText)) {
        errors.push('beats: remove share/subscribe/outro CTA lines so Short loops cleanly');
      }
      if (/#(?:viral|fyp)\b/i.test(`${spec.title || ''} ${spec.description || ''}`)) {
        errors.push('tags/description: remove #viral and #fyp; keep only #3danimation #sciencehindi #shorts');
      }
    }
    if (!errors.length) {
      spec.lang = 'hi';
      spec.voice = 'hi-IN-MadhurNeural';
      spec.archetype = '3d-cutaway';
      spec.tags = ['3danimation', 'sciencehindi', 'shorts'];
      spec.description = `${String(spec.description || '').replace(/#[^\s#]+/g, '').trim()}\n\n#3danimation #sciencehindi #shorts`.trim();
      spec.beats = spec.beats.map((b, i) => ({
        ...b,
        id: b.id || `b${i}`,
        sceneType: 'three-diorama',
        ...(b.callout ? { callout: String(b.callout).trim().slice(0, 20) } : {}),
      }));
      const built = await buildBreakout(spec, path.join(root, 'decks', `${spec.id}.json`));
      return built.deck;
    }
    lastErrors = errors;
    historyPrompt = `${initialPrompt}\n\nFix these exact issues and return full valid JSON:\n- ${errors.join('\n- ')}`;
  }
  throw new Error(`no valid v6 3D deck after ${ATTEMPTS} attempts:\n  ${lastErrors.join('\n  ')}`);
}

async function writeDeck(brief, { tag, avoidIds }) {
  if (USE_V6_3D) return writeV63dDeck(brief, { avoidIds });
  const initialPrompt = `Fact brief:\n${brief}\n\n${feedbackBlock ? `${feedbackBlock}\n\n` : ''}Write the deck. Use hud {"series":"TECH SECRETS","tag":"${tag}"}.
Choose a new kebab-case id (not one of: ${avoidIds.join(', ')}).`;
  const messages = [{ role: 'user', content: initialPrompt }];
  const fmt = { type: 'json_schema', schema: stripSchema(activeSchema) };
  const gemSchema = geminiSchema(activeSchema);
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
      deck.hud = { series: USE_LEGACY_V1 ? 'REAL OUTAGES' : 'TECH SECRETS', tag };
      if (!USE_LEGACY_V1) {
        deck.schemaVersion = 2;
        deck.channelHandle = '@TechDecoded30s';
        deck = sanitizeStoryDeck(deck);
      }
      errors = await validateDeck(deck);
      if (avoidIds.includes(deck.id)) errors.push(`id: "${deck.id}" already exists, pick another`);

      if (isStoryDeck(deck)) {
        for (let bi = 0; bi < deck.beats.length; bi++) {
          const b = deck.beats[bi];
          if (bi > 0 && b.visual?.kind === deck.beats[bi - 1].visual?.kind) {
            errors.push(`beats[${bi}].visual.kind: "${b.visual.kind}" repeats previous beat; use a different visual kind`);
          }
          for (let li = 0; li < (b.voiceSubs || []).length; li++) {
            if (!/[\u0900-\u097F]/.test(b.voiceSubs[li])) {
              errors.push(`beats[${bi}].voiceSubs[${li}]: must be written in Devanagari script for natural Hindi TTS`);
            }
          }
        }
      } else {
        const ctrTo = deck.beats?.hook?.counter?.to;
        if ([99999, 999999, 12345, 123456, 1234567].includes(ctrTo)) {
          errors.push(`beats.hook.counter.to: ${ctrTo} looks like a placeholder number`);
        }
      }

      if (!errors.length && !flag('--no-audit')) {
        const { auditDeck, problems } = await import('./audit-browser.mjs');
        const { report } = await auditDeck(deck);
        errors = report.flatMap(problems).map((p) => `rendered layout: ${p}`);
      }
      if (!errors.length && !flag('--no-review')) {
        try {
          console.error('• running QC fact-check + Hinglish proofread…');
          const rev = await reviewDeck(deck, brief);
          if (!rev.ok && Array.isArray(rev.issues) && rev.issues.length) {
            if (attempt < ATTEMPTS) errors = rev.issues.map((x) => `QC review: ${x}`);
            else console.error(`  ⚠ final QC warnings (proceeding): ${rev.issues.join(' | ')}`);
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
    const feedback = `The deck failed validation:\n- ${errors.join('\n- ')}\nFix ONLY the failing fields above and return the complete valid JSON.`;
    if (PROVIDER !== 'anthropic') {
      geminiHistory = `${initialPrompt}\n\nYour previous draft:\n${raw}\n\n${feedback}`;
    } else {
      messages.push({ role: 'assistant', content: assistantContent });
      messages.push({ role: 'user', content: feedback });
    }
  }
  throw new Error(`no valid deck after ${ATTEMPTS} attempts:\n  ${lastErrors.join('\n  ')}`);
}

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
  const isV6 = isBreakoutShortDeck(deck);
  const hookTitle = isV6 ? deck.title : isStoryDeck(deck) ? deck.thumbnail.headline : deck.beats.hook.title;
  const summary = isV6
    ? { id: deck.id, hook: deck.title, takeaway: deck.beats.map((b) => b.line).join(' ') }
    : isStoryDeck(deck)
    ? { id: deck.id, hook: deck.thumbnail.headline, stat: deck.thumbnail.stat, takeaway: deck.beats.at(-1)?.subs?.join(' ') }
    : { id: deck.id, hook: deck.beats.hook.title, impact: deck.beats.impact.headline, fix: deck.beats.fix.note };

  const prompt = `Write high-CTR YouTube Shorts metadata for this 25-32s Hindi 3D cutaway Short ("3D Everyday Survival & Hidden Mechanics").
STRICT RULES:
- youtube.title: STRICTLY <= 52 characters! Short curiosity/shock Hinglish story hook with 1 emoji max and ZERO colons, ZERO pipes, and ZERO "#Shorts" clutter.
- youtube.description: 2 short suspenseful Hinglish story lines + ONLY 3 niche hashtags (#3danimation #sciencehindi #shorts). NEVER use #viral or #fyp. NO URLs!
- youtube.tags: ["3danimation", "sciencehindi", "shorts", ...1-2 topic keywords].
- youtube.pinnedComment: 1 relatable Hinglish curiosity question.
- instagram.caption: punchy 2-line Hinglish hook (<= 400 chars).
- instagram.hashtags: ["#3danimation", "#sciencehindi", "#shorts"].
${feedbackBlock ? `\n${feedbackBlock}\n` : ''}
Fact brief:
${brief}

Deck summary:
${JSON.stringify(summary)}`;
  let raw;
  if (PROVIDER !== 'anthropic') raw = await llmText(prompt, { jsonSchema: META_SCHEMA });
  else {
    const msg = await call({
      max_tokens: 4000,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: META_SCHEMA } },
      messages: [{ role: 'user', content: prompt }],
    });
    raw = textOf(msg);
  }
  const meta = JSON.parse(raw);
  if (meta?.youtube?.title && meta.youtube.title.length > 58) {
    meta.youtube.title = meta.youtube.title.replace(/#shorts\b/gi, '').trim().slice(0, 56).trim();
  }
  const hookDur = isV6 ? (deck.beats[0]?.to || 4) : isStoryDeck(deck) ? (deck.beats[0]?.duration || 5) : (deck.beats.hook.duration || 6);
  meta.instagram.thumbOffsetMs = Math.round(Math.max(1, hookDur * 0.55) * 1000);
  void hookTitle;
  return meta;
}

if (flag('--print-prompt')) {
  console.log(SYSTEM);
  console.log('\n--- output_config.format.schema ---\n' + JSON.stringify(stripSchema(activeSchema)));
  process.exit(0);
}
if (PROVIDER === 'gemini' && !GEMINI_KEY && !GROQ_KEY) { console.error('✗ GEMINI_API_KEY, GROQ_API_KEY, or ANTHROPIC_API_KEY is not set.'); process.exit(1); }
if (PROVIDER === 'groq' && !GROQ_KEY) { console.error('✗ GROQ_API_KEY is not set.'); process.exit(1); }
if (PROVIDER === 'anthropic' && !ANTHROPIC_KEY) { console.error('✗ ANTHROPIC_API_KEY is not set.'); process.exit(1); }

console.error(`• provider: ${PROVIDER} (${MODEL}) · format: ${USE_V6_3D ? 'BreakoutShort v6 (3D Cutaway)' : USE_LEGACY_V1 ? 'v1' : 'StoryDeck v2'}`);
const existing = (await loadDecks()).map((x) => x.deck);
const pubState = readPublishedState();
const insights = loadAnalyticsInsights();
const feedbackBlock = formatInsightsFeedback(insights);
if (feedbackBlock) console.error('• loaded analytics feedback from analytics/insights.json');
const avoidIds = existing.map((d) => d.id);
const avoid = existing.map((d) => {
  const yt = pubState?.[d.id]?.youtube;
  const extra = yt?.title ? ` | published "${yt.title}" (${(yt.publishedAt || '').slice(0, 10)})` : '';
  const hook = isBreakoutShortDeck(d) ? d.title : isStoryDeck(d) ? (d.thumbnail?.headline || d.beats[0]?.headlineTop) : d.beats?.hook?.title;
  const impact = isBreakoutShortDeck(d) ? d.beats.at(-1)?.line : isStoryDeck(d) ? d.beats.at(-1)?.visual?.label : d.beats?.impact?.headline;
  return `- ${d.id}: ${hook} / ${impact}${extra}`;
}).join('\n');
const covered = coveredItems(existing, pubState);
const allowDup = flag('--allow-duplicate');
const nextNo = Math.max(1, ...existing.map((d) => +(d.hud?.tag?.match(/(\d+)\s*$/)?.[1] ?? 0))) + 1;
const tag = opt('--tag', `TECH SECRETS • ${String(nextNo).padStart(2, '0')}`);
const topic = opt('--topic', process.env.REEL_TOPIC || '');
const topicId = opt('--topic-id', process.env.REEL_TOPIC_ID || '');
const requestedMode = flag('--fresh') ? 'fresh' : (opt('--mode', process.env.REEL_MODE || 'trending') || 'trending').toLowerCase();
const mode = topic || topicId ? 'explicit' : ['trending', 'backlog', 'fresh'].includes(requestedMode) ? requestedMode : 'trending';

function isPrebuiltV6Topic(t) {
  if (!t?.prebuiltDeck) return false;
  const p = path.join(root, t.prebuiltDeck);
  if (!existsSync(p)) return false;
  try {
    return isBreakoutShortDeck(JSON.parse(readFileSync(p, 'utf8')));
  } catch {
    return false;
  }
}

function pickFreshBacklog(doc, coveredItemsList, idsToAvoid, { allowDuplicate = false, prebuiltV6Only = false } = {}) {
  if (!doc?.topics) return null;
  // Pass 1 when in v6 3D mode: prioritize pending flagship 3D prebuiltDeck topics before generic backlog
  if (USE_V6_3D) {
    for (const t of doc.topics) {
      if (t.status !== 'pending' || !t.prebuiltDeck) continue;
      if (pubState?.[t.slug]?.youtube?.id) {
        Object.assign(t, { status: 'done' });
        continue;
      }
      if (isPrebuiltV6Topic(t)) return t;
    }
    if (prebuiltV6Only) return null;
  }
  for (const t of doc.topics) {
    if (t.status !== 'pending') continue;
    if (t.prebuiltDeck && pubState?.[t.slug]?.youtube?.id) {
      Object.assign(t, { status: 'done' });
      continue;
    }
    if (USE_V6_3D && t.prebuiltDeck && !isPrebuiltV6Topic(t)) continue;
    if (!allowDuplicate && !t.prebuiltDeck) {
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

const backlogFile = path.join(root, 'scripts/topics.json');
const useBacklog = mode === 'backlog' || !!topicId;
let backlogDoc = (useBacklog || USE_V6_3D) && !flag('--fresh') ? JSON.parse(readFileSync(backlogFile, 'utf8')) : null;
let backlog = topicId
  ? (backlogDoc?.topics.find((t) => String(t.id) === topicId) ?? null)
  : (useBacklog
      ? pickFreshBacklog(backlogDoc, covered, avoidIds, { allowDuplicate: allowDup })
      : (USE_V6_3D && !topic && !flag('--fresh')
          ? pickFreshBacklog(backlogDoc, covered, avoidIds, { allowDuplicate: allowDup, prebuiltV6Only: true })
          : null));
if (topicId && !backlog) { console.error(`✗ no topic with id ${topicId} in scripts/topics.json`); process.exit(2); }
if (mode === 'backlog' && !backlog) console.error('• no fresh pending backlog topics left; falling back to trending discovery');

try {
  let trendingRanking = '';
  let brief = topic || (backlog && JSON.stringify(backlog, null, 1));
  let deck;
  if (backlog?.prebuiltDeck) {
    const prePath = path.join(root, backlog.prebuiltDeck);
    console.error(`• using pre-built 3D Deck ${backlog.prebuiltDeck} for backlog #${backlog.id}`);
    deck = JSON.parse(readFileSync(prePath, 'utf8'));
    if (isBreakoutShortDeck(deck) && (!deck.audioFile || !existsSync(path.join(root, 'public', deck.audioFile)))) {
      const built = await buildBreakout(deck, prePath);
      deck = built.deck;
    }
    const errs = await validateDeck(deck);
    if (errs.length) throw new Error(`prebuilt deck ${prePath} invalid: ${errs.join('; ')}`);
  } else {
    if (!flag('--no-research')) {
      if (mode === 'trending' || (mode === 'backlog' && !backlog)) {
        console.error('• discovering top 3 searched consumer topics right now…');
        trendingRanking = await discoverTopTopics(avoid);
        console.error(trendingRanking.split('\n').map((l) => `  │ ${l}`).join('\n'));
        const selected = () => trendingRanking.match(/SELECTED:\s*#?\d*\s*[—-]?\s*(.+)/)?.[1]?.trim() || '';
        let dup = selected() && findDuplicate(selected(), covered);
        if (dup && !allowDup) {
          console.error(`  ✗ "${selected()}" duplicates ${dup.id} (${dup.reason}); asking for a different incident…`);
          trendingRanking = await discoverTopTopics(`${avoid}\n- REJECTED: ${selected()}`);
          dup = selected() && findDuplicate(selected(), covered);
        }
        if (dup && !allowDup) {
          backlogDoc = backlogDoc || JSON.parse(readFileSync(backlogFile, 'utf8'));
          backlog = pickFreshBacklog(backlogDoc, covered, avoidIds, { allowDuplicate: false });
          if (!backlog) throw new Error(`trending pick "${selected()}" duplicates ${dup.id} and no fresh backlog remains`);
          console.error(`  ✗ still a duplicate (${dup.id}); falling back to backlog #${backlog.id} "${backlog.title}"`);
          trendingRanking = '';
        }
      }
      console.error(`• researching ${backlog ? `backlog #${backlog.id} "${backlog.title}"` : topic ? `"${topic}"` : trendingRanking ? 'selected #1 trending topic' : 'fresh topic'}…`);
      const factBrief = await research(topic, avoid, backlog, trendingRanking);
      brief = trendingRanking ? `## Top 3 Topics (${TODAY})\n\n${trendingRanking}\n\n## Fact Brief\n\n${factBrief}` : factBrief;
    } else if (!brief) throw new Error('--no-research needs --topic or a backlog topic');

    deck = await writeDeck(brief, { tag, avoidIds });
    if ((mode === 'trending' || mode === 'fresh') && !backlog && !allowDup) {
      const dup = avoidIds.includes(deck.id) ? { id: deck.id, reason: 'same deck id' } : findDuplicate(deckText(deck), covered);
      if (dup) {
        backlogDoc = backlogDoc || JSON.parse(readFileSync(backlogFile, 'utf8'));
        const fallback = pickFreshBacklog(backlogDoc, covered, avoidIds, { allowDuplicate: false });
        if (!fallback) throw new Error(`generated deck ${deck.id} duplicates ${dup.id} and no backlog fallback exists`);
        console.error(`  ⚠ generated deck ${deck.id} duplicates ${dup.id}; switching to backlog #${fallback.id}`);
        backlog = fallback;
        brief = flag('--no-research') ? JSON.stringify(backlog, null, 1) : await research('', avoid, backlog, '');
        deck = await writeDeck(brief, { tag, avoidIds });
      }
    }
  }
  let meta = null;
  const sidecarMetaPath = path.join(root, 'decks', 'meta', `${deck.id}.json`);
  if (!flag('--no-meta')) {
    if (backlog?.prebuiltDeck && existsSync(sidecarMetaPath)) {
      console.error(`• using curated sidecar metadata decks/meta/${deck.id}.json`);
      meta = JSON.parse(readFileSync(sidecarMetaPath, 'utf8'));
    } else {
      console.error('• generating YouTube Shorts + Instagram Reels metadata…');
      try { meta = await generateMeta(deck, brief); }
      catch (e) {
        console.error(`  ⚠ metadata generation failed (${e.message})`);
        if (existsSync(sidecarMetaPath)) meta = JSON.parse(readFileSync(sidecarMetaPath, 'utf8'));
      }
    }
  }
  const file = path.join(root, 'decks', `${deck.id}.json`);
  const json = `${JSON.stringify(deck, null, 2)}\n`;
  if (flag('--dry-run')) process.stdout.write(json);
  else {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, json);
    mkdirSync(path.join(root, 'out'), { recursive: true });
    writeFileSync(path.join(root, 'out', `${deck.id}.brief.md`), `${brief}\n`);
    if (meta) writeFileSync(path.join(root, 'out', `${deck.id}.meta.json`), `${JSON.stringify(meta, null, 2)}\n`);
    if (backlog) {
      Object.assign(backlog, { status: 'done', deck: `decks/${deck.id}.json`, generated: TODAY });
      writeFileSync(backlogFile, JSON.stringify(backlogDoc, null, 2));
      console.error(`  backlog #${backlog.id} marked done`);
    }
    const durSec = totalDuration(deck).toFixed(1);
    console.error(`✓ ${path.relative(root, file)}  (${tag}, ${durSec} s, v${deck.schemaVersion || 1})`);
    if (process.env.GITHUB_STEP_SUMMARY) {
      const hookStr = isBreakoutShortDeck(deck) ? deck.title : isStoryDeck(deck) ? deck.thumbnail.headline : deck.beats.hook.title;
      const summary = [
        `## Generated Deck: \`${deck.id}\` (${tag})`,
        `- **Mode:** \`${mode}\` · **Format:** v${deck.schemaVersion || 1} (${durSec}s)`,
        `- **Hook:** ${hookStr}`,
        meta?.youtube?.title ? `- **YouTube Title:** ${meta.youtube.title}` : '',
        trendingRanking ? `\n### Top 3 Topics\n${trendingRanking}` : '',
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
