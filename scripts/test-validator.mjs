#!/usr/bin/env node
// Negative tests: every mutation of a valid deck must be rejected, with a path-specific message.
import { readFile } from 'node:fs/promises';
import { validateDeck } from './validate-deck.mjs';

const base = JSON.parse(await readFile(new URL('../decks/tls-cert-expiry.json', import.meta.url), 'utf8'));
const clone = () => structuredClone(base);
const cases = [
  ['title over 44 chars', (d) => { d.beats.hook.title = 'x'.repeat(45); }, /hook\.title/],
  ['missing beat', (d) => { delete d.beats.cascade; }, /cascade/],
  ['unknown tone', (d) => { d.beats.fix.badge.tone = 'blue'; }, /tone/],
  ['extra key (LLM chatter)', (d) => { d.beats.grid.explanation = 'because…'; }, /explanation|additional/],
  ['only 2 hook rows', (d) => { d.beats.hook.rows.pop(); }, /rows/],
  ['5 tiers overflow card', (d) => { d.beats.stack.tiers.push({ name: 'Extra', desc: 'x' }); }, /tiers/],
  ['subtitle over 56 chars', (d) => { d.beats.close.subs[0] = 'y'.repeat(57); }, /subs/],
  ['counter as string', (d) => { d.beats.hook.counter.to = '48200'; }, /counter/],
  ['beat duration 12s', (d) => { d.beats.impact.duration = 12; }, /duration/],
  ['total under 45s', (d) => { for (const k in d.beats) d.beats[k].duration = 5; }, /total duration/],
  ['subs too fast to read', (d) => { d.beats.stack.subs = Array(5).fill('z'.repeat(56)); }, /chars\/s/],
  ['bad id slug', (d) => { d.id = 'Has Spaces'; }, /id/],
];

let fail = 0;
for (const [name, mutate, expect] of cases) {
  const d = clone(); mutate(d);
  const errors = await validateDeck(d);
  const ok = errors.length > 0 && errors.some((e) => expect.test(e));
  if (!ok) fail++;
  console.log(`${ok ? '✓' : '✗'} rejects: ${name.padEnd(26)} ${errors[0] ?? '(no error!)'}`);
}
const good = await validateDeck(clone());
console.log(`${good.length ? '✗' : '✓'} accepts: unmodified deck`);
const withMotion = clone();
withMotion.beats.cascade.motion = { cameraTarget: 'bottom', emphasis: 'intense', transition: 'zoom' };
const motionErrs = await validateDeck(withMotion);
console.log(`${motionErrs.length ? '✗' : '✓'} accepts: optional beat motion metadata`);
const badMotion = clone();
badMotion.beats.cascade.motion = { cameraTarget: 'sideways' };
const badMotionErrs = await validateDeck(badMotion);
const badMotionOk = badMotionErrs.length > 0 && badMotionErrs.some((e) => /cameraTarget|motion/.test(e));
console.log(`${badMotionOk ? '✓' : '✗'} rejects: invalid motion cameraTarget  ${badMotionErrs[0] ?? '(no error!)'}`);
process.exit(fail || good.length || motionErrs.length || !badMotionOk ? 1 : 0);
