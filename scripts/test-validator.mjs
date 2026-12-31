#!/usr/bin/env node
// Negative & positive tests for both v1 (7-beat) and v2 (StoryDeck) schemas.
import { readFile } from 'node:fs/promises';
import { validateDeck } from './validate-deck.mjs';

const baseV1 = JSON.parse(await readFile(new URL('../src/sample-deck.json', import.meta.url), 'utf8'));
const baseV2 = JSON.parse(await readFile(new URL('../src/sample-story-deck.json', import.meta.url), 'utf8'));
const cloneV1 = () => structuredClone(baseV1);
const cloneV2 = () => structuredClone(baseV2);

const casesV1 = [
  ['v1 title over 44 chars', (d) => { d.beats.hook.title = 'x'.repeat(45); }, /hook\.title/],
  ['v1 missing beat', (d) => { delete d.beats.cascade; }, /cascade/],
  ['v1 unknown tone', (d) => { d.beats.fix.badge.tone = 'blue'; }, /tone/],
  ['v1 extra key (LLM chatter)', (d) => { d.beats.grid.explanation = 'because…'; }, /explanation|additional/],
  ['v1 only 2 hook rows', (d) => { d.beats.hook.rows.pop(); }, /rows/],
  ['v1 5 tiers overflow card', (d) => { while (d.beats.stack.tiers.length < 5) d.beats.stack.tiers.push({ name: 'Extra', desc: 'x' }); }, /tiers/],
  ['v1 subtitle over 56 chars', (d) => { d.beats.close.subs[0] = 'y'.repeat(57); }, /subs/],
  ['v1 counter as string', (d) => { d.beats.hook.counter.to = '48200'; }, /counter/],
  ['v1 beat duration 12s', (d) => { d.beats.impact.duration = 12; }, /duration/],
  ['v1 total under 45s', (d) => { for (const k in d.beats) d.beats[k].duration = 5; }, /total duration/],
  ['v1 subs too fast to read', (d) => { d.beats.stack.subs = Array(5).fill('z'.repeat(56)); }, /chars\/s/],
  ['v1 bad id slug', (d) => { d.id = 'Has Spaces'; }, /id/],
];

const casesV2 = [
  ['v2 fewer than 5 beats', (d) => { d.beats.pop(); }, /beats/],
  ['v2 invalid visual kind', (d) => { d.beats[0].visual.kind = 'unknown'; }, /kind/],
  ['v2 voiceSubs length mismatch', (d) => { d.beats[0].voiceSubs.pop(); }, /voiceSubs/],
  ['v2 total under 20s', (d) => { for (const b of d.beats) b.duration = 3.5; }, /total duration/],
  ['v2 invalid accent', (d) => { d.thumbnail.accent = 'neon'; }, /accent/],
];

let fail = 0;
for (const [name, mutate, expect] of casesV1) {
  const d = cloneV1(); mutate(d);
  const errors = await validateDeck(d);
  const ok = errors.length > 0 && errors.some((e) => expect.test(e));
  if (!ok) fail++;
  console.log(`${ok ? '✓' : '✗'} rejects: ${name.padEnd(28)} ${errors[0] ?? '(no error!)'}`);
}
for (const [name, mutate, expect] of casesV2) {
  const d = cloneV2(); mutate(d);
  const errors = await validateDeck(d);
  const ok = errors.length > 0 && errors.some((e) => expect.test(e));
  if (!ok) fail++;
  console.log(`${ok ? '✓' : '✗'} rejects: ${name.padEnd(28)} ${errors[0] ?? '(no error!)'}`);
}

const goodV1 = await validateDeck(cloneV1());
console.log(`${goodV1.length ? '✗' : '✓'} accepts: unmodified v1 deck ${goodV1.join(', ')}`);
const goodV2 = await validateDeck(cloneV2());
console.log(`${goodV2.length ? '✗' : '✓'} accepts: unmodified v2 StoryDeck ${goodV2.join(', ')}`);

const withMotion = cloneV1();
withMotion.beats.cascade.motion = { cameraTarget: 'bottom', emphasis: 'intense', transition: 'zoom' };
const motionErrs = await validateDeck(withMotion);
console.log(`${motionErrs.length ? '✗' : '✓'} accepts: optional beat motion metadata`);

const badMotion = cloneV1();
badMotion.beats.cascade.motion = { cameraTarget: 'sideways' };
const badMotionErrs = await validateDeck(badMotion);
const badMotionOk = badMotionErrs.length > 0 && badMotionErrs.some((e) => /cameraTarget|motion/.test(e));
console.log(`${badMotionOk ? '✓' : '✗'} rejects: invalid motion cameraTarget`);

const baseV5 = JSON.parse(await readFile(new URL('../src/sample-podcast-clip-deck.json', import.meta.url), 'utf8'));
const cloneV5 = () => structuredClone(baseV5);

const goodV5 = await validateDeck(cloneV5());
console.log(`${goodV5.length ? '✗' : '✓'} accepts: unmodified v5 PodcastClipDeck ${goodV5.join(', ')}`);

const badV5 = cloneV5();
badV5.words = [{ w: 'oops', s: 5, e: 2 }];
const badV5Errs = await validateDeck(badV5);
const badV5Ok = badV5Errs.length > 0 && badV5Errs.some((e) => /end|words/.test(e));
console.log(`${badV5Ok ? '✓' : '✗'} rejects: v5 word end before start`);

const baseV6 = JSON.parse(await readFile(new URL('../src/sample-breakout-deck.json', import.meta.url), 'utf8'));
const cloneV6 = () => structuredClone(baseV6);

const goodV6 = await validateDeck(cloneV6());
console.log(`${goodV6.length ? '✗' : '✓'} accepts: unmodified v6 BreakoutShortDeck ${goodV6.join(', ')}`);

const badV6 = cloneV6();
badV6.beats = badV6.beats.slice(0, 2);
const badV6Errs = await validateDeck(badV6);
const badV6Ok = badV6Errs.length > 0 && badV6Errs.some((e) => /beats|total duration/.test(e));
console.log(`${badV6Ok ? '✓' : '✗'} rejects: v6 fewer than 3 beats`);

const lift3dDeck = JSON.parse(await readFile(new URL('../decks/lift-fall-physics-3d.json', import.meta.url), 'utf8'));
const goodLift3d = await validateDeck(structuredClone(lift3dDeck));
console.log(`${goodLift3d.length ? '✗' : '✓'} accepts: decks/lift-fall-physics-3d.json ${goodLift3d.join(', ')}`);

const makeWordsFromBeats = (beats) => {
  const out = [];
  for (const b of beats) {
    const toks = String(b.line || '').trim().split(/\s+/).filter(Boolean);
    const dur = Math.max(0.5, b.to - b.from);
    const step = dur / Math.max(1, toks.length);
    toks.forEach((w, idx) => {
      out.push({ w, s: Number((b.from + idx * step).toFixed(3)), e: Number((b.from + (idx + 0.9) * step).toFixed(3)) });
    });
  }
  return out;
};

const short3d = structuredClone(lift3dDeck);
short3d.beats = short3d.beats.map((b, i) => ({
  ...b,
  from: Number((i * 5.0).toFixed(2)),
  to: Number(((i + 1) * 5.0).toFixed(2)),
  line: 'Lift gir rahi hai.',
}));
short3d.duration = 25.0;
short3d.words = makeWordsFromBeats(short3d.beats);
const short3dErrs = await validateDeck(short3d);
const short3dOk = short3dErrs.length > 0 && short3dErrs.some((e) => /65|word|spoken/i.test(e));
console.log(`${short3dOk ? '✓' : '✗'} rejects: v6 3D script under 65 words (${short3dErrs[0] || 'none'})`);

const slowIntro3d = structuredClone(lift3dDeck);
slowIntro3d.beats[0] = {
  ...slowIntro3d.beats[0],
  line: 'Kya aap jaante hain lift ke andar kya hota hai jab steel ki rassi toot jaati hai?',
};
slowIntro3d.words = makeWordsFromBeats(slowIntro3d.beats);
const slowIntro3dErrs = await validateDeck(slowIntro3d);
const slowIntro3dOk = slowIntro3dErrs.length > 0 && slowIntro3dErrs.some((e) => /intro|0\.0s|fluff|kya aap/i.test(e));
console.log(`${slowIntro3dOk ? '✓' : '✗'} rejects: v6 3D slow intro opening (${slowIntro3dErrs[0] || 'none'})`);

const outro3d = structuredClone(lift3dDeck);
const lastIdx = outro3d.beats.length - 1;
outro3d.beats[lastIdx] = {
  ...outro3d.beats[lastIdx],
  line: 'Is tarah aap bach sakte hain toh video ko doston mein share karo aur channel ko subscribe karo!',
};
outro3d.words = makeWordsFromBeats(outro3d.beats);
const outro3dErrs = await validateDeck(outro3d);
const outro3dOk = outro3dErrs.length > 0 && outro3dErrs.some((e) => /outro|share|subscribe|loop/i.test(e));
console.log(`${outro3dOk ? '✓' : '✗'} rejects: v6 3D share/subscribe outro (${outro3dErrs[0] || 'none'})`);

const launchDecks = [
  ['lift-fall-physics-3d', 'elevator-fall'],
  ['phone-battery-blast-3d', 'battery-blast'],
  ['airplane-door-midflight-3d', 'airplane-door'],
  ['car-brake-fail-survival-3d', 'car-brake-fail'],
  ['train-track-coin-3d', 'train-coin'],
  ['ceiling-fan-airflow-3d', 'ceiling-fan'],
  ['chewing-gum-stomach-3d', 'chewing-gum'],
  ['pressure-cooker-valve-3d', 'pressure-cooker'],
  ['lightning-car-faraday-3d', 'lightning-car'],
  ['ai-voice-scam-trap-3d', 'ai-voice-scam'],
];
const sceneIndexSrc = await readFile(new URL('../src/scenes3d/index.tsx', import.meta.url), 'utf8');
let launchErrs = 0;
for (const [slug, sceneKey] of launchDecks) {
  const deckObj = JSON.parse(await readFile(new URL(`../decks/${slug}.json`, import.meta.url), 'utf8'));
  const errs = await validateDeck(structuredClone(deckObj));
  const regOk = sceneIndexSrc.includes(`'${sceneKey}'`) && sceneIndexSrc.includes(`'${slug}'`) && deckObj.scene3d === sceneKey;
  if (errs.length || !regOk) launchErrs++;
  console.log(`${errs.length || !regOk ? '✗' : '✓'} 3D deck+scene [${slug}] -> ${sceneKey} (${errs.join(', ') || 'ok'})`);
}
const calloutOkDeck = structuredClone(lift3dDeck);
calloutOkDeck.beats[0] = { ...calloutOkDeck.beats[0], callout: '11,000 KG FORCE' };
const calloutOkErrs = await validateDeck(calloutOkDeck);
const calloutOk = calloutOkErrs.length === 0;
console.log(`${calloutOk ? '✓' : '✗'} accepts: beat.callout <= 20 chars ${calloutOkErrs.join(', ')}`);

const calloutLongDeck = structuredClone(lift3dDeck);
calloutLongDeck.beats[0] = { ...calloutLongDeck.beats[0], callout: 'THIS CALLOUT EXCEEDS TWENTY CHARS' };
const calloutLongErrs = await validateDeck(calloutLongDeck);
const calloutLongOk = calloutLongErrs.length > 0 && calloutLongErrs.some((e) => /callout|20/i.test(e));
console.log(`${calloutLongOk ? '✓' : '✗'} rejects: beat.callout over 20 chars (${calloutLongErrs[0] || 'none'})`);

const topicsDoc = JSON.parse(await readFile(new URL('../scripts/topics.json', import.meta.url), 'utf8'));
const top10Slugs = (topicsDoc.topics || []).slice(0, 10).map((t) => `${t.slug}:${t.prebuiltDeck}`);
const topicsOk = launchDecks.every(([slug], i) => top10Slugs[i] === `${slug}:decks/${slug}.json`);
console.log(`${topicsOk ? '✓' : '✗'} topics.json pins top 10 3D prebuiltDeck queue cleanly`);

process.exit(fail || goodV1.length || goodV2.length || motionErrs.length || !badMotionOk || goodV5.length || !badV5Ok || goodV6.length || !badV6Ok || goodLift3d.length || !short3dOk || !slowIntro3dOk || !outro3dOk || launchErrs || !calloutOk || !calloutLongOk || !topicsOk ? 1 : 0);
