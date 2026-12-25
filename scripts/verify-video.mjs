#!/usr/bin/env node
// Post-render QA gate: verify MP4 specs (codec, resolution, pixel format, fps, duration, audio stream, loudness)
// before uploading a GitHub Release or publishing to YouTube Shorts / Instagram Reels.
//   node scripts/verify-video.mjs --video out/x.mp4 [--require-audio] [--min-dur 35] [--max-dur 60]
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appendSummary } from './publish-state.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const argv = process.argv.slice(2);
const flag = (k) => argv.includes(k);
const arg = (k, d = null) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };

function findBin(name) {
  const sys = spawnSync(name, ['-version'], { stdio: 'ignore' });
  if (sys.status === 0) return name;
  const dir = path.join(root, 'node_modules', '@remotion');
  for (const d of existsSync(dir) ? readdirSync(dir).filter((x) => x.startsWith('compositor-')) : []) {
    for (const exe of [`${name}.exe`, name]) {
      const p = path.join(dir, d, exe);
      if (existsSync(p)) return p;
    }
  }
  return name;
}

const video = arg('--video');
if (!video) { console.error('usage: verify-video.mjs --video out/x.mp4 [--require-audio]'); process.exit(2); }
if (!existsSync(video)) { console.error(`✗ video not found: ${video}`); process.exit(1); }

const minDur = +arg('--min-dur', '20');
const maxDur = +arg('--max-dur', '60');
const expectedW = +arg('--width', '1080');
const expectedH = +arg('--height', '1920');
const requireAudio = flag('--require-audio');
const sizeBytes = statSync(video).size;
const errors = [];
const warnings = [];

if (sizeBytes < 100 * 1024) errors.push(`file too small (${sizeBytes} bytes)`);
if (sizeBytes > 100 * 1024 * 1024) warnings.push(`file unusually large (${(sizeBytes / 1048576).toFixed(1)} MB)`);

const ffprobe = findBin('ffprobe');
const probe = spawnSync(ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', video], { encoding: 'utf8' });
if (probe.status !== 0) {
  console.error(`✗ ffprobe failed (${ffprobe}): ${probe.stderr || probe.error}`);
  process.exit(1);
}
const info = JSON.parse(probe.stdout);
const vStream = (info.streams || []).find((s) => s.codec_type === 'video');
const aStream = (info.streams || []).find((s) => s.codec_type === 'audio');
const dur = Number(info.format?.duration || vStream?.duration || 0);

if (!vStream) errors.push('missing video stream');
else {
  if (vStream.codec_name !== 'h264') errors.push(`video codec ${vStream.codec_name} != h264`);
  if (vStream.width !== expectedW || vStream.height !== expectedH) errors.push(`resolution ${vStream.width}x${vStream.height} != ${expectedW}x${expectedH}`);
  if (vStream.pix_fmt !== 'yuv420p') errors.push(`pixel format ${vStream.pix_fmt} != yuv420p`);
  const [n, d] = String(vStream.r_frame_rate || '0/1').split('/').map(Number);
  const fps = d ? n / d : 0;
  if (Math.abs(fps - 30) > 0.5) warnings.push(`frame rate ${fps.toFixed(2)} fps != 30`);
}

if (dur < minDur || dur > maxDur) errors.push(`duration ${dur.toFixed(2)}s outside ${minDur}-${maxDur}s`);
else if (maxDur <= 60 && dur > 58) warnings.push(`duration ${dur.toFixed(2)}s is above 58s retention target`);

let meanDb = null, maxDb = null, lufs = null, truePeakDb = null, avDriftMs = null;
if (!aStream) {
  if (requireAudio) errors.push('missing audio stream');
  else warnings.push('missing audio stream');
} else {
  if (aStream.codec_name !== 'aac') errors.push(`audio codec ${aStream.codec_name} != aac`);
  if (Number(aStream.sample_rate) !== 48000) warnings.push(`audio sample rate ${aStream.sample_rate} != 48000`);
  const vDur = Number(vStream?.duration || 0);
  const aDur = Number(aStream.duration || 0);
  if (vDur > 0 && aDur > 0) {
    avDriftMs = Math.round(Math.abs(vDur - aDur) * 1000);
    if (avDriftMs > 40) errors.push(`A/V stream drift ${avDriftMs} ms > 40 ms (video ${vDur.toFixed(3)}s vs audio ${aDur.toFixed(3)}s)`);
  }
  const ffmpeg = findBin('ffmpeg');
  const vol = spawnSync(ffmpeg, ['-i', video, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' });
  const text = `${vol.stderr || ''}\n${vol.stdout || ''}`;
  const mMean = text.match(/mean_volume:\s*(-?[\d.]+)\s*dB/);
  const mMax = text.match(/max_volume:\s*(-?[\d.]+)\s*dB/);
  if (mMean) meanDb = Number(mMean[1]);
  if (mMax) maxDb = Number(mMax[1]);
  if (meanDb != null && meanDb < -35) errors.push(`audio nearly silent (mean_volume ${meanDb} dBFS < -35 dBFS)`);
  if (maxDb != null && maxDb > -0.1) warnings.push(`audio peak near clipping (max_volume ${maxDb} dBFS)`);

  // EBU R128 integrated loudness (LUFS) + true peak (dBTP) check.
  const ebu = spawnSync(ffmpeg, ['-nostats', '-i', video, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' });
  const eText = `${ebu.stderr || ''}\n${ebu.stdout || ''}`;
  const mLufs = eText.match(/Integrated loudness:[\s\S]*?I:\s*(-?[\d.]+)\s*LUFS/);
  const mTp = eText.match(/True peak:[\s\S]*?Peak:\s*(-?[\d.]+)\s*dBFS/);
  if (mLufs) lufs = Number(mLufs[1]);
  if (mTp) truePeakDb = Number(mTp[1]);
  if (lufs != null && (lufs < -19 || lufs > -11)) warnings.push(`integrated loudness ${lufs} LUFS outside mobile target (-19..-11 LUFS)`);
  if (truePeakDb != null && truePeakDb > -0.5) warnings.push(`true peak ${truePeakDb} dBTP close to 0 dBTP`);
}

const statsLine = `${vStream?.width || '?'}x${vStream?.height || '?'} ${vStream?.codec_name || '?'}/${vStream?.pix_fmt || '?'}, ${dur.toFixed(1)}s, ${(sizeBytes / 1048576).toFixed(1)} MB` +
  (aStream ? `, audio ${aStream.codec_name} ${aStream.sample_rate}Hz` : ', no audio') +
  (meanDb != null ? `, mean ${meanDb} dB / peak ${maxDb} dB` : '') +
  (lufs != null ? `, ${lufs} LUFS` : '') +
  (truePeakDb != null ? ` / ${truePeakDb} dBTP` : '') +
  (avDriftMs != null ? `, A/V drift ${avDriftMs}ms` : '');

if (warnings.length) warnings.forEach((w) => console.warn(`⚠ ${w}`));
if (errors.length) {
  console.error(`✗ video QA failed (${statsLine}):\n  - ${errors.join('\n  - ')}`);
  appendSummary(`### Video QA: FAILED\n- ${statsLine}\n${errors.map((e) => `- ❌ ${e}`).join('\n')}`);
  process.exit(1);
}
console.log(`✓ video QA passed (${statsLine})`);
appendSummary(`### Video QA: PASSED\n- \`${statsLine}\`${warnings.length ? `\n${warnings.map((w) => `- ⚠ ${w}`).join('\n')}` : ''}`);
