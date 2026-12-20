#!/usr/bin/env node
// Renders all 5 Crisp Sky-White educational sample MP4s + preview PNGs with hi-IN-SwaraNeural (-12%) voiceover.
// Lives ONLY on feat/light-educational-theme — main / live production is completely untouched.
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { buildEduSfxWav } from '../src/edu-sfx.mjs';

const OUT = path.resolve('out/edu-samples');
const VOICE = 'hi-IN-SwaraNeural';
const RATE = '-12%';
mkdirSync(OUT, { recursive: true });

const ITEMS = [
  {
    id: '01-upi-idempotency',
    scene: 'upi',
    lines: [
      'Network weak था, तुमने Retry दबा दिया। पर दो बार पैसे क्यों नहीं कटे?',
      'सोचो एक चाय की दुकान है। तुम्हें मिला Token number 42.',
      'दोबारा वही token दिखाओ, तो दुकानदार दो बार पैसे नहीं लेगा।',
      'UPI यही करता है। इसे कहते हैं, Idempotency Key.',
      'Double charge, zero!',
    ],
  },
  {
    id: '02-live-rider-map',
    scene: 'map',
    lines: [
      'Zomato और Swiggy पर, rider हर second exact turn लेता दिखता है।',
      'Phone को ये कैसे पता चलता है?',
      'हर second server से पूछना गलत है, उससे app crash हो जाएगा।',
      'बेहतर तरीका है, एक open line खोल दो। जैसे rider हिला, update सीधा push.',
      'Tech में इसे कहते हैं, SSE या WebSocket.',
    ],
  },
  {
    id: '03-virtual-queue-ttl',
    scene: 'queue',
    lines: [
      'सिर्फ पाँच सौ tickets, और दो लाख लोग एक साथ click करते हैं।',
      'फिर भी एक seat, दो लोगों को क्यों नहीं मिलती?',
      'पहले सबको बाहर एक waiting line में खड़ा करो।',
      'तुम्हारी बारी आने पर, seat पर पाँच minute का timer लग जाता है।',
      'इसे कहते हैं, Virtual Queue और TTL Lock.',
    ],
  },
  {
    id: '04-cdn-kirana',
    scene: 'cdn',
    lines: [
      'YouTube का main server America में है।',
      'फिर भी India में 4K video, बिना buffer किए, एक second में कैसे चल जाता है?',
      'क्योंकि popular videos पहले से, तुम्हारे शहर के पास store रहते हैं।',
      'बिल्कुल तुम्हारी local kirana दुकान की तरह।',
      'इसे कहते हैं, CDN.',
    ],
  },
  {
    id: '05-ai-context-rot',
    scene: 'ai',
    lines: [
      'नई chat में AI बिल्कुल smart था।',
      'पर तीस minute बाद, गलत जवाब क्यों देने लगा?',
      'सोचो तुम्हारी table पर एक important page, पाँच सौ पुराने notes के नीचे दब गया।',
      'AI के साथ बिल्कुल यही होता है। इसे कहते हैं, Context Rot.',
      'Fix simple है। नई chat शुरू करो, और सिर्फ तीन line की summary डालो।',
    ],
  },
];

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const ssml = (line) =>
  `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="hi-IN">` +
  `<voice name="${VOICE}"><prosody rate="${RATE}" pitch="+0%">${esc(line)}</prosody></voice></speak>`;

function sh(cmd, args) {
  const r = spawnSync(cmd, args, { stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} exited with ${r.status}`);
}

async function synthLine(text, outFile) {
  for (let attempt = 1; attempt <= 5; attempt++) {
    const tts = new MsEdgeTTS();
    const tmp = `${outFile}_tmp`;
    try {
      mkdirSync(tmp, { recursive: true });
      await tts.setMetadata(VOICE, OUTPUT_FORMAT.WEBM_24KHZ_16BIT_MONO_OPUS);
      const { audioFilePath } = await tts.rawToFile(tmp, ssml(text));
      sh('ffmpeg', ['-y', '-loglevel', 'error', '-i', audioFilePath, '-ar', '48000', '-ac', '1', '-b:a', '128k', outFile]);
      rmSync(tmp, { recursive: true, force: true });
      tts.close();
      return;
    } catch (e) {
      try { tts.close(); } catch {}
      rmSync(tmp, { recursive: true, force: true });
      if (attempt === 5) throw e;
      await new Promise((r) => setTimeout(r, 1200 * attempt));
    }
  }
}

for (const it of ITEMS) {
  console.log(`\n=== ${it.id} ===`);
  const work = path.join(OUT, `_work_${it.id}`);
  mkdirSync(work, { recursive: true });

  const gap = path.join(work, 'gap.mp3');
  sh('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', '0.26', '-b:a', '128k', gap]);

  const parts = [];
  for (let i = 0; i < it.lines.length; i++) {
    const p = path.join(work, `line-${i}.mp3`);
    await synthLine(it.lines[i], p);
    parts.push(p);
    if (i < it.lines.length - 1) parts.push(gap);
  }
  const listFile = path.join(work, 'list.txt');
  writeFileSync(listFile, parts.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'));
  const aud = path.join(work, 'voice.mp3');
  sh('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', listFile, '-ar', '48000', '-ac', '1', '-b:a', '128k', aud]);

  const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', aud], { encoding: 'utf8' });
  const dur = Math.round((Number(probe.stdout.trim()) + 0.5) * 10) / 10;

  const propsFile = path.join(work, 'props.json');
  writeFileSync(propsFile, JSON.stringify({ scene: it.scene, durationSec: dur }));

  const still = path.join(OUT, `${it.id}-preview.png`);
  const raw = path.join(work, 'raw.mp4');
  const sfx = path.join(work, 'sfx.wav');
  const mp4 = path.join(OUT, `${it.id}.mp4`);

  // Generate stereo procedural SFX (pops, whooshes, sparkles, thuds, glowing trail shimmer, ding) synced to the 5 beats
  const beatFracs = it.scene === 'map' ? [0, 0.22, 0.40, 0.62, 0.82]
    : it.scene === 'queue' ? [0, 0.24, 0.44, 0.64, 0.82]
    : it.scene === 'cdn' ? [0, 0.22, 0.48, 0.68, 0.84]
    : it.scene === 'ai' ? [0, 0.18, 0.38, 0.62, 0.80]
    : [0, 0.22, 0.44, 0.66, 0.84];
  writeFileSync(sfx, buildEduSfxWav(dur, beatFracs));

  sh('npx', ['remotion', 'still', 'src/index.ts', 'EduSkySample', still, `--props=${propsFile}`, `--frame=${Math.round(dur * 20)}`, '--log=error']);
  sh('npx', ['remotion', 'render', 'src/index.ts', 'EduSkySample', raw, `--props=${propsFile}`, '--concurrency=2', '--log=error']);
  // Mix Swara voice (100%) + tactile SFX/pad bed (62%, well-tucked beneath speech)
  sh('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-i', raw, '-i', aud, '-i', sfx,
    '-filter_complex', '[1:a]aresample=48000,pan=stereo|c0=c0|c1=c0,volume=1.05[vo];[2:a]volume=0.62[fx];[vo][fx]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.92[aout]',
    '-map', '0:v:0', '-map', '[aout]',
    '-c:v', 'copy', '-c:a', 'aac', '-ar', '48000', '-b:a', '192k', '-shortest', mp4,
  ]);

  rmSync(work, { recursive: true, force: true });
  if (!existsSync(mp4)) throw new Error(`Missing output: ${mp4}`);
  console.log(`✓ ${it.id}.mp4 (${dur}s)`);
}
console.log('\n✓ All 5 Crisp Sky-White sample videos rendered cleanly!');
