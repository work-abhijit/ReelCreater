// Deterministic duplicate-topic guard. The LLM prompts also say "don't repeat a topic", but the model ignores that
// sometimes (Bank of Baroda, iCloud and the Azure scan each went out twice under different slugs). This check runs
// in code, on the topic text, against every deck we have and everything in published.json.
//
// A candidate duplicates an earlier reel when either:
//   - they name the same brand (aliases folded: "bob" = Bank of Baroda, "icloud" = Apple…) and the earlier reel was
//     published within BRAND_WINDOW_DAYS (decks carry no date, so an unpublished deck never blocks a whole brand), or
//   - they share at least MIN_SHARED_TERMS distinctive words (generic outage vocabulary ignored), at any age.

export const BRAND_WINDOW_DAYS = 14;
export const MIN_SHARED_TERMS = 3;

// canonical brand -> phrases that name it (lower-case, matched on word boundaries)
const BRANDS = {
  'bank-of-baroda': ['bank of baroda', 'bob'],
  sbi: ['sbi', 'state bank of india', 'yono'],
  hdfc: ['hdfc'], icici: ['icici'], axis: ['axis bank'], kotak: ['kotak'], pnb: ['pnb', 'punjab national bank'],
  upi: ['upi', 'npci', 'bhim'], phonepe: ['phonepe'], paytm: ['paytm'], gpay: ['gpay', 'google pay'],
  jio: ['jio', 'reliance jio'], airtel: ['airtel'], vi: ['vodafone idea'],
  irctc: ['irctc'], indigo: ['indigo'], 'air-india': ['air india'], spicejet: ['spicejet'], akasa: ['akasa'],
  zomato: ['zomato'], swiggy: ['swiggy'], flipkart: ['flipkart'], zerodha: ['zerodha'], groww: ['groww'], upstox: ['upstox'],
  nse: ['nse', 'national stock exchange'], bse: ['bse'], hotstar: ['hotstar', 'jiohotstar'],
  aws: ['aws', 'amazon web services', 'dynamodb', 'us-east-1'], amazon: ['amazon'],
  azure: ['azure'], microsoft: ['microsoft', 'outlook', 'microsoft 365', 'office 365', 'microsoft teams'],
  google: ['google', 'gmail', 'gcp', 'google cloud'], youtube: ['youtube'],
  meta: ['meta', 'facebook', 'instagram', 'whatsapp'], apple: ['apple', 'icloud', 'imessage', 'app store'],
  cloudflare: ['cloudflare'], github: ['github'], gitlab: ['gitlab'], openai: ['openai', 'chatgpt'],
  anthropic: ['anthropic', 'claude'], twitter: ['twitter'], crowdstrike: ['crowdstrike'], slack: ['slack'],
  zoom: ['zoom'], netflix: ['netflix'], spotify: ['spotify'], discord: ['discord'], pipedream: ['pipedream'],
  fastly: ['fastly'], akamai: ['akamai'], oracle: ['oracle'], salesforce: ['salesforce'], shopify: ['shopify'],
  stripe: ['stripe'], visa: ['visa'], mastercard: ['mastercard'], steam: ['steam'], playstation: ['playstation', 'psn'],
};
const ALIAS = Object.entries(BRANDS).flatMap(([brand, names]) => names.map((n) => [n, brand]));

// words that say nothing about *which* incident it was
const GENERIC = new Set(`outage outages down crash crashed crashes fail failed failure failures error errors issue issues
problem problems database databases data global worldwide system systems service services server servers app apps online offline hour hours
day days today yesterday kyun kya hua kaise kaisa why what how broke break broken breaks went goes users user million
lakh crore people hit hits massive huge major big new latest live breaking update shorts real system design the and
for with from into over after this that was were has have had are not but all its it's our your their one two three
explained explain explainer reel video 2024 2025 2026 2027 jan feb mar apr may jun jul aug sep oct nov dec january
february march april june july august september october november december india indian global cloud tech data
network internet website websites platform platforms`.split(/\s+/));

const norm = (s) => ` ${String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

/** Canonical brands named in a text. */
export function brandsOf(text) {
  const t = norm(text), out = new Set();
  for (const [alias, brand] of ALIAS) if (t.includes(` ${alias} `)) out.add(brand);
  return out;
}

/** Distinctive words of a text (generic outage vocabulary and brand names removed, simple plural folding). */
export function termsOf(text) {
  const brandWords = new Set(ALIAS.flatMap(([a]) => a.split(' ')));
  return new Set(norm(text).trim().split(' ')
    .filter((w) => w.length >= 3 && !GENERIC.has(w) && !brandWords.has(w) && !/^\d+$/.test(w))
    .map((w) => (w.length > 4 && /[^ius]s$/.test(w) ? w.slice(0, -1) : w))); // routes→route, but redis/status/class stay
}

/** The text that identifies a deck: slug, hook/thumbnail title, impact headline and its published titles. */
export function deckText(deck, pub) {
  if (deck?.schemaVersion === 6 || deck?.schemaVersion === 5 || typeof deck?.clipVideo === 'string') {
    const snippet = Array.isArray(deck.words) ? deck.words.slice(0, 48).map((w) => w?.w || '').join(' ') : '';
    const beatLines = Array.isArray(deck.beats) ? deck.beats.map((b) => `${b?.headline || ''} ${b?.line || ''}`).join(' ') : '';
    return [
      deck.id.replaceAll('-', ' '),
      deck.title,
      deck.hookHeadline,
      deck.thumbnail?.headline,
      deck.showTitle,
      beatLines,
      snippet,
      pub?.youtube?.title,
      pub?.instagram?.caption?.split('\n')[0],
    ].filter(Boolean).join(' · ');
  }
  const hookTitle = Array.isArray(deck.beats)
    ? [deck.thumbnail?.headline, deck.beats[0]?.headlineTop, deck.beats[0]?.headlineBottom].filter(Boolean).join(' ')
    : deck.beats?.hook?.title;
  const impactHead = Array.isArray(deck.beats)
    ? deck.beats.at(-1)?.visual?.label
    : deck.beats?.impact?.headline;
  return [deck.id.replaceAll('-', ' '), hookTitle, impactHead,
    pub?.youtube?.title, pub?.instagram?.caption?.split('\n')[0]].filter(Boolean).join(' · ');
}

/** Everything already covered: [{ id, text, publishedAt|null }], from decks plus published.json (some published
 *  reels have no deck in the workspace). */
export function coveredItems(decks, pubState = {}) {
  const items = new Map();
  for (const d of decks) {
    const pub = pubState?.[d.id];
    items.set(d.id, { id: d.id, text: deckText(d, pub), publishedAt: pub?.youtube?.publishedAt || pub?.instagram?.publishedAt || null });
  }
  for (const [id, pub] of Object.entries(pubState || {})) {
    if (items.has(id)) continue;
    items.set(id, { id, text: [id.replaceAll('-', ' '), pub?.youtube?.title].filter(Boolean).join(' · '), publishedAt: pub?.youtube?.publishedAt || null });
  }
  return [...items.values()];
}

/** First covered item the candidate text duplicates, with the reason; or null. `now` is a Date (for tests). */
export function findDuplicate(candidateText, covered, { now = new Date(), ignoreId = null } = {}) {
  const cb = brandsOf(candidateText), ct = termsOf(candidateText);
  for (const item of covered) {
    if (ignoreId && item.id === ignoreId) continue;
    const shared = [...brandsOf(item.text)].filter((b) => cb.has(b));
    const ageDays = item.publishedAt ? (now - new Date(item.publishedAt)) / 864e5 : null;
    if (shared.length && ageDays != null && ageDays <= BRAND_WINDOW_DAYS) {
      return { id: item.id, reason: `same brand (${shared.join(', ')}), published ${Math.max(0, ageDays).toFixed(1)} days ago` };
    }
    const terms = [...termsOf(item.text)].filter((w) => ct.has(w));
    if (terms.length >= MIN_SHARED_TERMS) return { id: item.id, reason: `same incident words (${terms.join(', ')})` };
  }
  return null;
}
