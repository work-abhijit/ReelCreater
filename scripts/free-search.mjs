// Free, keyless live web search context via Google News RSS + Hacker News Algolia API.
// Avoids Gemini free-tier 429 quota limits on paid google_search grounding while still giving real, current headlines & URLs.

const decodeXml = (s = '') => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();

async function fetchJson(url, timeoutMs = 10000) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { 'User-Agent': 'ReelCreater/1.0' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function fetchText(url, timeoutMs = 10000) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { 'User-Agent': 'ReelCreater/1.0' } });
    if (res.ok) return res.text();
    if (res.status === 429 && attempt < 2) {
      await new Promise((r) => setTimeout(r, 2000));
      continue;
    }
    throw new Error(`HTTP ${res.status}`);
  }
}

function parseRssItems(xml, max = 12) {
  const items = [];
  const blocks = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
  for (const b of blocks.slice(0, max)) {
    const title = decodeXml((b.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '');
    const link = decodeXml((b.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '');
    const pubDate = decodeXml((b.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || '');
    const source = decodeXml((b.match(/<source[^>]*>([\s\S]*?)<\/source>/) || [])[1] || '');
    if (title) items.push({ title, url: link, date: pubDate, source });
  }
  return items;
}

/** Search Google News RSS (India + US) for a query string. Returns [{ title, url, date, source }]. */
export async function searchGoogleNews(query, { hl = 'en-IN', gl = 'IN', ceid = 'IN:en', max = 12 } = {}) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=${hl}&gl=${gl}&ceid=${ceid}`;
  try {
    return parseRssItems(await fetchText(url), max);
  } catch (e) {
    console.error(`  ⚠ Google News RSS (${gl}) failed: ${e.message}`);
    return [];
  }
}

/** Search recent Hacker News stories via Algolia API. */
export async function searchHackerNews(query, max = 10) {
  const url = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(query)}&tags=story&hitsPerPage=${max}`;
  try {
    const data = await fetchJson(url);
    return (data.hits || []).map((h) => ({
      title: h.title || '',
      url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
      date: h.created_at || '',
      source: `HN (${h.points ?? 0} pts)`,
    })).filter((x) => x.title);
  } catch (e) {
    console.error(`  ⚠ Hacker News API failed: ${e.message}`);
    return [];
  }
}

function ageHours(dateStr) {
  const ms = Date.parse(dateStr || '');
  if (!Number.isFinite(ms)) return Infinity;
  return Math.max(0, (Date.now() - ms) / 3600000);
}

/** Gather fresh trending outage & viral consumer-tech headlines (India + Global + HN), boosting <72h incidents first. */
export async function gatherTrendingOutages() {
  const [inFresh, usFresh, inBroad, usBroad, hnNews] = await Promise.all([
    searchGoogleNews('(UPI OR SBI OR HDFC OR ICICI OR Kotak OR Paytm OR PhonePe OR WhatsApp OR Instagram OR YouTube OR IndiGo OR Jio OR Airtel OR Zomato OR Swiggy OR ChatGPT) (outage OR down OR issue OR crash) when:3d', { hl: 'en-IN', gl: 'IN', ceid: 'IN:en', max: 12 }),
    searchGoogleNews('(OpenAI OR ChatGPT OR Claude OR Gemini OR WhatsApp OR Instagram OR YouTube OR Apple OR Cloudflare OR Google OR Meta) (outage OR down) when:3d', { hl: 'en-US', gl: 'US', ceid: 'US:en', max: 12 }),
    searchGoogleNews('(UPI OR banking OR WhatsApp OR Instagram OR YouTube OR IndiGo OR Jio OR Flipkart OR Amazon) outage when:10d', { hl: 'en-IN', gl: 'IN', ceid: 'IN:en', max: 10 }),
    searchGoogleNews('(OpenAI OR ChatGPT OR Cloudflare OR WhatsApp OR Instagram OR Apple OR Google) outage when:10d', { hl: 'en-US', gl: 'US', ceid: 'US:en', max: 10 }),
    searchHackerNews('outage OR postmortem', 12),
  ]);
  const all = [...inFresh, ...usFresh, ...inBroad, ...usBroad, ...hnNews];
  const seen = new Set();
  const deduped = [];
  for (const item of all) {
    const k = item.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 60);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    const hrs = ageHours(item.date);
    deduped.push({ ...item, ageHours: hrs, fresh72h: hrs <= 72 });
  }
  deduped.sort((a, b) => (a.ageHours || 1e9) - (b.ageHours || 1e9));
  return deduped.slice(0, 40);
}

/** Gather factual news/HN snippets for one specific incident/topic. */
export async function gatherTopicContext(topic) {
  const short = String(topic).split(/[—–|(]/)[0].trim().slice(0, 90);
  const [inNews, usNews, hnNews] = await Promise.all([
    searchGoogleNews(short, { hl: 'en-IN', gl: 'IN', ceid: 'IN:en', max: 8 }),
    searchGoogleNews(`${short} root cause OR postmortem`, { hl: 'en-US', gl: 'US', ceid: 'US:en', max: 8 }),
    searchHackerNews(short, 6),
  ]);
  const all = [...inNews, ...usNews, ...hnNews];
  if (!all.length) return '';
  return all.map((x, i) => `${i + 1}. ${x.title} [${x.source || 'news'}, ${x.date}] ${x.url}`).join('\n');
}

export function formatItems(items) {
  return items.map((x, i) => {
    const tag = x.fresh72h ? '[FRESH <72h] ' : '';
    return `${i + 1}. ${tag}${x.title} [${x.source || 'news'}, ${x.date}] ${x.url}`;
  }).join('\n');
}
