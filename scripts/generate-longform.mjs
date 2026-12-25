#!/usr/bin/env node
// Long-Form 16:9 Documentary Deck Generator (ByteMonk-style dark-mode explainer, schemaVersion: 3).
// Collects grounded web facts via free-search.mjs and generates a multi-chapter JSON deck without rendering.
//   node scripts/generate-longform.mjs --topic "..." [--topic-id 1] [--out decks/my-longform.json] [--research-only]
import { GoogleGenAI } from '@google/genai';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gatherTopicContext } from './free-search.mjs';
import { validateDeck } from './validate-deck.mjs';
import { totalDuration } from '../src/timing.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const argv = process.argv.slice(2);
const flag = (k) => argv.includes(k);
const arg = (k, d = null) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };

const topicArg = arg('--topic', process.env.LONGFORM_TOPIC || '');
const topicIdArg = arg('--topic-id', process.env.LONGFORM_TOPIC_ID || '');
const outArg = arg('--out');
const researchOnly = flag('--research-only');

const queuePath = path.join(root, 'scripts', 'longform-topics.json');
const queueDoc = JSON.parse(readFileSync(queuePath, 'utf8'));
const queueEntry = topicIdArg
  ? queueDoc.topics.find((t) => String(t.id) === String(topicIdArg))
  : !topicArg
  ? queueDoc.topics.find((t) => t.status === 'pending')
  : null;

const activeTopic = topicArg || queueEntry?.title;
if (!activeTopic) {
  console.error('usage: generate-longform.mjs --topic "Your Topic" [--topic-id 1] [--out decks/x.json] [--research-only]');
  process.exit(2);
}

console.log(`• researching Long-Form topic: ${activeTopic}`);
const searchRes = await gatherTopicContext(activeTopic, { maxItems: 8 });
const sources = (searchRes?.items || []).map((it, i) => `${i + 1}. ${it.title} (${it.source || 'web'}) — ${it.snippet || ''}`).join('\n');

if (researchOnly) {
  console.log(sources || '(no external search hits)');
  process.exit(0);
}

const GEMINI_KEY = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
if (!GEMINI_KEY) {
  console.error('✗ GEMINI_API_KEY is required to generate Long-Form JSON decks');
  process.exit(1);
}

const schema = JSON.parse(readFileSync(path.join(root, 'schema/longform-deck.schema.json'), 'utf8'));
const example = readFileSync(path.join(root, 'src/sample-longform-deck.json'), 'utf8');
const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const ai = new GoogleGenAI({ apiKey: GEMINI_KEY });

const prompt = `You are a ByteMonk-style 16:9 YouTube Documentary writer for "@TechDecoded30s" (Hinglish tech/AI/fintech).
Topic: ${activeTopic}
${queueEntry ? `Suggested chapters:\n${JSON.stringify(queueEntry.chapters, null, 2)}` : ''}

Grounded research notes:
${sources || 'Use verified technical architecture & consumer facts.'}

Write a complete schemaVersion: 3 JSON deck (10-16 beats spanning 5-7 chapters, ~60-360 seconds, each beat 6-14s).
Rules:
1. "theme": "obsidian-doc", "channelHandle": "@TechDecoded30s".
2. Rotate "sceneKind" across: chapter, diagram, comparison, chart, timeline, checklist.
3. "subs": 2-4 crisp Romanized Hinglish lines per beat.
4. "voiceSubs": EXACT same line count as "subs" in clean DEVANAGARI Hindi (joined acronyms: यूपीआई, ओटीपी, एपीआई, क्यूआर — no spaces between letters).
5. "thumbnail": 1280x720 high-CTR hook (2-4 words, <=38 chars, highlight inside headline, dramatic stat).

Schema:
${JSON.stringify(schema)}

Reference example:
${example}`;

const res = await ai.models.generateContent({
  model,
  contents: prompt,
  config: { responseMimeType: 'application/json' },
});
const raw = (res.text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
const deck = JSON.parse(raw);
deck.schemaVersion = 3;
deck.theme = 'obsidian-doc';
deck.channelHandle = '@TechDecoded30s';

const errors = await validateDeck(deck);
if (errors.length) {
  console.error('✗ validation errors:\n' + errors.join('\n'));
  process.exit(1);
}

const outPath = path.resolve(root, outArg || `decks/${deck.id}.json`);
mkdirSync(path.dirname(outPath), { recursive: true });
writeFileSync(outPath, `${JSON.stringify(deck, null, 2)}\n`);
console.log(`✓ generated ${path.relative(root, outPath)} (${deck.beats.length} beats, ${totalDuration(deck).toFixed(1)}s, ByteMonk #4 style)`);
