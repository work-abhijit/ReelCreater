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

process.exit(fail || goodV1.length || goodV2.length || motionErrs.length || !badMotionOk || goodV5.length || !badV5Ok || goodV6.length || !badV6Ok ? 1 : 0);
