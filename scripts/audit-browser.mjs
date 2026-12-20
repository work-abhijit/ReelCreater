#!/usr/bin/env node
// Headless-browser QA: renders every beat's end state in Chrome and measures real pixel overflow.
//   node scripts/audit-browser.mjs                       -> audit every deck bundled in reel-studio.html (exit 1 on any issue)
//   node scripts/audit-browser.mjs --deck decks/x.json   -> audit one deck file (builds a temporary one-deck studio)
//   ... --shots out/qa                                   -> also write one 7-beat contact-sheet PNG per deck
// Exported: auditDeck(deck) -> [{ id, seconds, beatTimes, errors, fit }] for scripts/generate-deck.mjs.
// Uses Chrome/Edge (CHROME_PATH env overrides). No npm deps.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildStudio } from './build-studio.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const findChrome = () => [process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => p && existsSync(p));

let profile;
function run(args) {
  const chrome = findChrome();
  if (!chrome) throw new Error('No Chrome/Edge found; set CHROME_PATH');
  profile ??= mkdtempSync(path.join(tmpdir(), 'reel-qa-'));
  return execFileSync(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', '--hide-scrollbars', '--no-sandbox',
    `--user-data-dir=${profile}`, '--force-device-scale-factor=1', ...args],
  { encoding: 'utf8', maxBuffer: 64 << 20, timeout: 120000, stdio: ['ignore', 'pipe', 'ignore'] });
}

/** Audit every deck inside a built studio HTML file. */
export function auditStudio(htmlFile) {
  const dom = run(['--virtual-time-budget=3000', '--dump-dom', `${pathToFileURL(htmlFile).href}#audit=1`]);
  // the inline script itself mentions the tag, so anchor on the LAST opening tag (the appended element)
  const open = '<pre id="audit">', at = dom.lastIndexOf(open);
  if (at < 0) throw new Error('audit block not found in DOM dump (page script failed?)');
  const raw = dom.slice(at + open.length, dom.indexOf('</pre>', at));
  return JSON.parse(raw.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
}

/** Audit one deck object: builds a temporary one-deck studio. */
export async function auditDeck(deck) {
  profile ??= mkdtempSync(path.join(tmpdir(), 'reel-qa-'));
  const { out } = await buildStudio({ decks: [deck], out: path.join(profile, `studio-${deck.id}.html`) });
  return { html: out, report: auditStudio(out) };
}

/** 7 beats side by side, each frozen near its end state (hook just before the dim). */
export function contactSheets(htmlFile, report, outDir) {
  mkdirSync(outDir, { recursive: true });
  const href = pathToFileURL(htmlFile).href;
  const S = 0.5, W = 540 * S, H = 960 * S, GAP = 12;
  return report.map((r) => {
    const frames = r.beatTimes.map(([start, d], i) => +(start + d * (i === 0 ? 0.7 : 0.92)).toFixed(2));
    const cells = frames.map((t, i) => `<div style="position:absolute;top:${GAP}px;left:${GAP + i * (W + GAP)}px;width:${W}px;height:${H}px;overflow:hidden;border-radius:10px">`
      + `<iframe src="${href}#deck=${r.id}&t=${t}&clean=1" width="540" height="960" style="border:0;transform:scale(${S});transform-origin:0 0;position:absolute;top:0;left:0"></iframe></div>`).join('');
    const sheet = path.join(profile, `${r.id}.html`);
    writeFileSync(sheet, `<!DOCTYPE html><body style="margin:0;background:#222">${cells}</body>`);
    const png = path.join(outDir, `${r.id}.png`);
    run([`--window-size=${GAP + 7 * (W + GAP)},${H + 2 * GAP}`, '--virtual-time-budget=4000', `--screenshot=${png}`, pathToFileURL(sheet).href]);
    return png;
  });
}

export const problems = (r) => [...r.errors, ...r.fit];

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
  try {
    let html = path.join(root, 'reel-studio.html'), report;
    const deckFile = arg('--deck');
    if (deckFile) ({ html, report } = await auditDeck(JSON.parse(readFileSync(deckFile, 'utf8'))));
    else report = auditStudio(html);
    let issues = 0;
    for (const r of report) {
      const p = problems(r);
      issues += p.length;
      console.log(`${p.length ? '✗' : '✓'} ${r.id.padEnd(24)} ${r.seconds}s  ${p.length ? '' : 'no overflow in 7 beats + subtitles'}`);
      for (const x of p) console.log(`    - ${x}`);
    }
    if (process.argv.includes('--shots')) {
      for (const png of contactSheets(html, report, path.resolve(arg('--shots') || 'out/qa'))) console.log(`  sheet → ${png}`);
    }
    process.exit(issues ? 1 : 0);
  } catch (e) { console.error(e.message); process.exit(2); }
}
