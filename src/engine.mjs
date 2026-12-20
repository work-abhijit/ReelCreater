// Shared by reel-studio.html (inlined by scripts/build-studio.mjs) and the Remotion renderer (src/Reel.tsx).
// 1) Beat builders: deck JSON -> HTML with timed data-* attributes.
//    data-at    reveal (.on)          data-flip  turn bad (.bad)     data-heal turn good (.good)
//    data-dim   dim/blur (.dim)       data-a/b/c text for default / after flip / after heal
//    data-count counter target; data-cs start + data-cd duration (eased out, or in with data-ease="in"),
//               or data-times "t1,t2,..." (counts the times passed); data-dec decimals
//    data-pop   a number lands (.pop: a short scale punch; inside .met.hot it then keeps pulsing)
//    Sounds are not in the markup: sfxEvents(deck) in timing.mjs is the single cue list.
// 2) applyTimed(els, lt, video): sets classes/text for local beat time lt. The studio lets CSS transitions animate
//    the class changes; video mode (every frame rendered independently) also writes the eased motion inline.

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BOOKMARK = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"><path d="M6 3h12v18l-6-4.2L6 21z"/></svg>';
const pill = (cls, attrs) => `<span class="pill ${cls}" ${attrs}></span>`;

export const headHTML = (b) => `<span class="badge tone-${b.badge.tone} one">${esc(b.badge.label)}</span><div class="title">${esc(b.title)}</div>`;

export const BUILD = {
  hook(b, T) {
    const P = b.pills;
    const rows = b.rows.map((r, i) => `<div class="hrow" data-at="${T.row(i)}" data-flip="${T.flip(i)}"><span class="one">${esc(r.label)}</span>${pill('', `data-flip="${T.flip(i)}" data-a="● ${esc(P.ok)}" data-b="× ${esc(P.bad)}"`)}</div>`).join('');
    return `<div class="card" data-dim="${T.dim}">${rows}
      <div class="ctr" data-at="${T.ctrAt}"><div class="k one">${esc(b.counter.label)}</div>
      <div class="v" data-count="${b.counter.to}" data-cs="${T.ctrStart}" data-cd="${T.ctrDur}"${T.ctrEase ? ` data-ease="${T.ctrEase}"` : ''} data-flip="${T.ctrStart}">0</div></div></div>
      <div class="punch${[...b.punchline].length > 5 ? ' sm' : ''}" data-at="${T.punch}">${esc(b.punchline)}</div>`;
  },
  stack(b, T) { // tiers joined by downward flow connectors (a request travelling down the layers)
    return `<div class="stackw">${b.tiers.map((x, i) => (i ? `<div class="conn sconn" data-at="${T.conn(i)}"></div>` : '')
      + `<div class="tier" data-at="${T.tier(i)}"><div class="n">${String(i + 1).padStart(2, '0')}</div><div class="tx"><div class="nm one">${esc(x.name)}</div><div class="ds one">${esc(x.desc)}</div></div></div>`).join('')}</div>`;
  },
  grid(b, T) {
    const g = b.grid, P = g.pills;
    let nodes = '';
    for (let i = 0; i < T.n; i++) nodes += `<div class="node" data-at="${T.node(i)}" data-flip="${T.flip(i)}"><span class="one">${esc(g.nodeLabel)}${i + 1}</span></div>`;
    return `<div class="card">
      <div class="ghead" data-at="${T.head}"><span class="ts one">◷ ${esc(g.timestamp)}</span>${pill('', `data-flip="${T.pillFlip}" data-a="● ${esc(P.ok)}" data-b="× ${esc(P.bad)}"`)}</div>
      <div class="grid">${nodes}</div>
      <div class="gfoot" data-at="${T.start}"><div><div class="gcount" data-flip="${T.start}"><span data-count="${T.n}" data-times="${T.times.join(',')}">0</span><span class="of"> / ${T.n}</span></div>
      <div class="k" style="margin-top:8px">${esc(P.bad)}</div></div><div class="cap one" data-at="${T.caption}">${esc(g.caption)}</div></div></div>`;
  },
  cascade(b, T) {
    const L = b.layers, parts = [];
    for (let i = L.length - 1; i >= 0; i--) { // markup top->bottom; animation bottom->top
      parts.push(`<div class="lay" data-at="${T.layer(i)}" data-flip="${T.flip(i)}"><div class="tx"><div class="nm one">${esc(L[i].name)}</div><div class="nt one">${esc(L[i].note)}</div></div>${pill('', `data-flip="${T.flip(i)}" data-a="● UP" data-b="× DOWN"`)}</div>`);
      if (i > 0) parts.push(`<div class="conn" data-at="${T.layer(i)}" data-flip="${T.flip(i)}"></div>`);
    }
    return `<div class="casc">${parts.join('')}</div>`;
  },
  impact(b, T) {
    const last = b.metrics.length - 1; // the last metric (usually the money) keeps pulsing once it lands
    const ms = b.metrics.map((m, i) => `<div class="met${i === last ? ' hot' : ''}" data-at="${T.metric(i)}"><div class="tx"><div class="k one">${esc(m.label)}</div><div class="sb one">${esc(m.sub)}</div></div>
      <div class="val" data-pop="${+(T.metric(i) + T.count).toFixed(3)}"${i === last ? ' data-hot="1"' : ''}>${m.prefix ? `<span class="u">${esc(m.prefix)}</span>` : ''}<span data-count="${m.to}" data-cs="${T.metric(i)}" data-cd="${T.count}" data-dec="${m.decimals || 0}">0</span>${m.unit ? `<span class="u">${esc(m.unit)}</span>` : ''}</div></div>`).join('');
    return `<div class="hl" data-lines="2" data-at="${T.headline}">${esc(b.headline)}</div>${ms}<div class="foot one" data-at="${T.foot}">${esc(b.footnote)}</div>`;
  },
  fix(b, T) {
    const S = b.states, P = b.primary, B = b.backup;
    const card = (p, cls, attrs, pillCls, pillAttrs) => `<div class="path ${cls}" ${attrs}><div class="tx"><div class="k one">${esc(p.tag)}</div><div class="nm one">${esc(p.name)}</div><div class="dt one">${esc(p.detail)}</div></div>${pill(pillCls, pillAttrs)}</div>`;
    return card(P, '', `data-at="${T.primary}" data-flip="${T.fail}"`, '', `data-flip="${T.fail}" data-a="● ${esc(S.live)}" data-b="× ${esc(S.fail)}"`)
      + `<div class="route" data-at="${T.route}" data-flip="${T.fail}" data-heal="${T.heal}"><i class="line"></i><span class="rl one" data-flip="${T.fail}" data-heal="${T.heal}" data-a="▲ TRAFFIC → ${esc(P.tag)}" data-b="× ${esc(P.tag)} ${esc(S.fail.toUpperCase())}" data-c="▼ TRAFFIC → ${esc(B.tag)}"></span></div>`
      + card(B, 'idle', `data-at="${T.backup}" data-heal="${T.heal}"`, 'idle', `data-heal="${T.heal}" data-a="○ ${esc(S.standby)}" data-c="● ${esc(S.active)}"`)
      + `<div class="note" data-lines="2" data-at="${T.note}">${esc(b.note)}</div>`;
  },
  close(b, T) {
    return `<div class="closew"><div class="qcard" data-at="${T.question}"><div class="qh"><span class="qi">?</span><span class="k">Question</span></div><div class="q" data-lines="3">${esc(b.question)}</div></div>
      <div class="hint one" data-at="${T.hint}">▸ ${esc(b.hint)}</div>
      <div class="cta" data-at="${T.cta}">${BOOKMARK}<span class="one">${esc(b.cta)}</span></div></div>`;
  },
};

export const TIMED = '[data-at],[data-flip],[data-heal],[data-dim],[data-count],[data-pop]';

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const easeOut = (p) => 1 - Math.pow(1 - clamp01(p), 3); // ~ cubic-bezier(.2,.8,.2,1) used by the CSS
export const easeIn = (p) => Math.pow(clamp01(p), 2.2);         // accelerating: a counter that runs away at the end
const loop = (p, period) => (1 - Math.cos(2 * Math.PI * ((p / period) % 1))) / 2; // 0..1..0 every period (ease-in-out)
const toggle = (el, cls, on) => { if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on); };
const setStyle = (el, k, v) => { if (el.style[k] !== v) el.style[k] = v; };

export function applyTimed(els, lt, video = false) {
  for (const el of els) {
    const d = el.dataset;
    if (d.at) toggle(el, 'on', lt >= +d.at);
    if (d.flip) toggle(el, 'bad', lt >= +d.flip);
    if (d.heal) toggle(el, 'good', lt >= +d.heal);
    if (d.dim) toggle(el, 'dim', lt >= +d.dim);
    if (d.pop) toggle(el, 'pop', lt >= +d.pop);
    if (d.a != null) {
      const healed = d.heal && lt >= +d.heal, flipped = d.flip && lt >= +d.flip;
      const tx = healed && d.c != null ? d.c : flipped && d.b != null ? d.b : d.a;
      if (el.textContent !== tx) el.textContent = tx;
    }
    if (d.count != null) {
      const to = +d.count; let v;
      if (d.times) v = d.times.split(',').reduce((c, x) => c + (lt >= +x), 0);
      else if (d.step) v = Math.max(0, Math.min(to, Math.floor((lt - d.cs) / d.step + 1e-6) + 1));
      else v = to * (d.ease === 'in' ? easeIn : easeOut)((lt - d.cs) / d.cd);
      const dec = +(d.dec || 0);
      const tx = v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
      if (el.textContent !== tx) el.textContent = tx;
    }
    if (video) videoMotion(el, d, lt);
  }
}

// Frame-exact equivalents of the CSS transitions/animations in stage.css (which video mode disables).
function videoMotion(el, d, lt) {
  if (d.at) {
    const p = lt - d.at, e = easeOut(p / 0.45), cl = el.classList;
    setStyle(el, 'opacity', String(+clamp01(p / 0.4).toFixed(3)));
    let tf = cl.contains('punch') ? `scale(${(0.55 + 0.45 * e).toFixed(4)})`
      : cl.contains('conn') ? `scaleY(${e.toFixed(4)})`
      : e >= 1 ? 'none' : `translateY(${(12 * (1 - e)).toFixed(2)}px)`;
    if (cl.contains('cta') && p > 0.6) { // pulse: 1.4 s ease-in-out loop starting 0.6 s after reveal
      const s = loop(p - 0.6, 1.4);
      tf = `scale(${(1 + 0.05 * s).toFixed(4)})`;
      setStyle(el, 'boxShadow', `0 10px ${(40 + 36 * s).toFixed(1)}px rgba(255,184,77,${(0.3 + 0.45 * s).toFixed(3)})`);
    }
    setStyle(el, 'transform', tf);
    if (cl.contains('sconn')) { // a request dot flowing down the connector, 1 s per trip, from the moment it appears
      const on = p > 0.3;
      el.style.setProperty('--fo', on ? '1' : '0');
      el.style.setProperty('--ft', `${on ? (-3 + 21 * (((p - 0.3) / 1) % 1)).toFixed(1) : -3}px`);
    } else if (cl.contains('conn') && d.flip) { // domino failure packet rising bottom-up once tripped
      const fp = lt - +d.flip, bad = fp >= 0;
      el.style.setProperty('--co', bad ? '1' : '0');
      el.style.setProperty('--ct', `${bad ? (18 - 21 * ((fp / 0.85) % 1)).toFixed(1) : 18}px`);
    }
  }
  if (d.pop) { // number lands: 0.45 s scale punch; the hot metric then breathes red
    const p = lt - d.pop;
    setStyle(el, 'transform', p >= 0 && p < 0.45 ? `scale(${(1 + 0.22 * (1 - easeOut(p / 0.45))).toFixed(4)})` : 'none');
    if (d.hot) {
      const s = p >= 0.45 ? loop(p - 0.45, 1.4) : 0;
      setStyle(el, 'color', p >= 0 ? 'var(--red)' : '');
      setStyle(el, 'textShadow', p >= 0.45 ? `0 0 ${(8 + 22 * s).toFixed(1)}px rgba(255,77,94,${(0.3 + 0.55 * s).toFixed(3)})` : 'none');
    }
  }
  if (d.dim) {
    const p = clamp01((lt - d.dim) / 0.5);
    setStyle(el, 'opacity', String(+(1 - 0.84 * p).toFixed(3)));
    setStyle(el, 'filter', p > 0 ? `blur(${(6 * p).toFixed(2)}px)` : 'none');
  }
  if (el.classList.contains('route')) { // travelling dot on the route line: up while live, frozen on fail, down once healed
    const healed = d.heal && lt >= +d.heal, failed = d.flip && lt >= +d.flip;
    const ref = healed ? +d.heal : failed ? +d.flip : +d.at;
    const ph = ((Math.max(0, (failed && !healed ? +d.flip : lt) - ref) / 0.9) % 1);
    const top = healed ? -14 + 54 * ph : 40 - 54 * ph;
    el.style.setProperty('--rt', `${top.toFixed(1)}px`);
  }
}

/** Opacity of each ambient glow at absolute time t, emulating the 0.8 s CSS opacity transition
 *  (all glows start dark, so the first tone fades in over the opening 0.8 s). events: [[absT, tone], ...] sorted. */
export function glowOpacities(events, t) {
  const out = { red: 0, green: 0, amber: 0 };
  for (const tone of Object.keys(out)) {
    let v = 0;
    for (let k = 0; k < events.length && events[k][0] <= t; k++) {
      const end = Math.min(t, k + 1 < events.length ? events[k + 1][0] : Infinity);
      const dt = end - events[k][0];
      v = events[k][1] === tone ? Math.min(1, v + dt / 0.8) : Math.max(0, v - dt / 0.8);
    }
    out[tone] = v;
  }
  return out;
}
