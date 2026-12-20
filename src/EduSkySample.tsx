// Reusable Crisp Sky-White isometric educational explainer scenes (5 distinct non-tech-friendly concepts).
// Lives ONLY on feat/light-educational-theme — main / live production is completely untouched.
import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';

const INK = '#131A26';
const BLUE = '#2563EB';
const SKY = '#60A5FA';
const GREEN = '#059669';
const AMBER = '#D97706';
const CORAL = '#E11D48';
const MUTED = '#64748B';
const FONT = 'Inter, "Segoe UI", system-ui, -apple-system, sans-serif';

export type EduSceneId = 'upi' | 'map' | 'queue' | 'cdn' | 'ai';
export type EduSkyProps = {
  scene: EduSceneId;
  durationSec?: number;
};

const SceneCanvas: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const frame = useCurrentFrame();
  const ox = Math.sin(frame / 72) * 18;
  const oy = Math.cos(frame / 62) * 14;
  return (
    <AbsoluteFill style={{ background: 'linear-gradient(168deg, #F8FBFF 0%, #EEF4FF 48%, #F4F9FF 100%)', fontFamily: FONT, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', width: 680, height: 680, borderRadius: '50%', background: 'radial-gradient(circle, rgba(96,165,250,0.22) 0%, transparent 68%)', top: -80 + oy, right: -180 + ox, filter: 'blur(20px)' }} />
      <div style={{ position: 'absolute', width: 560, height: 560, borderRadius: '50%', background: 'radial-gradient(circle, rgba(251,191,36,0.18) 0%, transparent 70%)', top: 580 - oy, left: -170 - ox, filter: 'blur(22px)' }} />
      <div style={{ position: 'absolute', width: 520, height: 520, borderRadius: '50%', background: 'radial-gradient(circle, rgba(147,197,253,0.22) 0%, transparent 70%)', bottom: 240 + oy, right: -100 - ox, filter: 'blur(22px)' }} />
      {children}
    </AbsoluteFill>
  );
};

const Headline: React.FC<{ top: React.ReactNode; bottom: React.ReactNode }> = ({ top, bottom }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame, fps, config: { damping: 16, stiffness: 120 } });
  return (
    <div style={{ position: 'absolute', top: 225, left: 60, right: 60, textAlign: 'center', opacity: s, transform: `translateY(${(1 - s) * 30}px)` }}>
      <div style={{ fontSize: 72, fontWeight: 900, lineHeight: 1.13, letterSpacing: '-0.03em', color: INK }}>
        {top}<br />{bottom}
      </div>
    </div>
  );
};

const CaptionBar: React.FC<{ phrases: { text: string; hi?: string; at: number }[]; totalFrames: number }> = ({ phrases, totalFrames }) => {
  const frame = useCurrentFrame();
  const idx = Math.max(0, phrases.reduce((acc, p, i) => (frame >= p.at * totalFrames ? i : acc), 0));
  const cur = phrases[idx];
  const local = frame - cur.at * totalFrames;
  const op = interpolate(local, [0, 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const parts = cur.hi ? cur.text.split(cur.hi) : [cur.text];
  return (
    <div style={{ position: 'absolute', left: 72, right: 72, bottom: 290, textAlign: 'center', opacity: op, transform: `translateY(${(1 - op) * 14}px)` }}>
      <div style={{ fontSize: 50, fontWeight: 900, lineHeight: 1.24, letterSpacing: '-0.025em', color: INK }}>
        {cur.hi && parts.length > 1 ? (
          <>{parts[0]}<span style={{ color: BLUE }}>{cur.hi}</span>{parts.slice(1).join(cur.hi)}</>
        ) : cur.text}
      </div>
    </div>
  );
};

/* ---------------- SCENE 1: UPI Idempotency Key (Token #42) ---------------- */
const UpiScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / durationInFrames;
  const coinIn = spring({ frame: frame - 18, fps, config: { damping: 13, stiffness: 115 } });
  const shieldIn = spring({ frame: frame - 75, fps, config: { damping: 12, stiffness: 110 } });
  const bounceIn = spring({ frame: frame - Math.round(durationInFrames * 0.45), fps, config: { damping: 12, stiffness: 120 } });
  const fl = Math.sin(frame / 24) * 6;
  const arcP = interpolate(t, [0.1, 0.38], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const pktT = ((frame - 30) % 75) / 75;

  return (
    <>
      <Headline top={<>2 baar paise <span style={{ color: BLUE }}>kyun nahi</span></>} bottom="kat-te on UPI?" />
      <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0 }}>
        <defs>
          <filter id="sd1" x="-25%" y="-25%" width="150%" height="150%">
            <feDropShadow dx="0" dy="18" stdDeviation="16" floodColor="#1E3A8A" floodOpacity="0.14" />
          </filter>
        </defs>
        {/* Curved flow ribbon: Token #42 -> Idempotency Shield */}
        <path d="M 330 890 Q 540 780 735 900" fill="none" stroke={SKY} strokeWidth="8" strokeLinecap="round" strokeDasharray="14 14" pathLength={1} style={{ strokeDashoffset: 1 - arcP }} />
        {frame >= 30 && <circle cx={330 + (735 - 330) * pktT} cy={890 + Math.sin(pktT * Math.PI) * -60} r="11" fill={BLUE} />}

        {/* Duplicate bounced payment arc */}
        <path d="M 745 1045 Q 580 1210 380 1165" fill="none" stroke={CORAL} strokeWidth="7" strokeLinecap="round" strokeDasharray="10 12" opacity={bounceIn * 0.85} />

        {/* Golden Token #42 Coin */}
        <g transform={`translate(280, ${920 + fl}) scale(${0.65 + 0.35 * coinIn})`} opacity={coinIn} filter="url(#sd1)">
          <circle r="118" fill="#FEF3C7" stroke={AMBER} strokeWidth="10" />
          <circle r="92" fill="#FDE68A" />
          <text textAnchor="middle" y="-8" fontSize="34" fontWeight="800" fill="#92400E">TOKEN</text>
          <text textAnchor="middle" y="42" fontSize="58" fontWeight="900" fill="#78350F">#42</text>
        </g>

        {/* Emerald Idempotency Shield */}
        <g transform={`translate(760, ${925 - fl}) scale(${0.65 + 0.35 * shieldIn})`} opacity={shieldIn} filter="url(#sd1)">
          <path d="M 0 -132 L 106 -88 L 96 34 C 88 94 46 132 0 156 C -46 132 -88 94 -96 34 L -106 -88 Z" fill="#ECFDF5" stroke={GREEN} strokeWidth="10" strokeLinejoin="round" />
          <circle r="52" fill={GREEN} />
          <path d="M -22 2 L -6 18 L 26 -16" fill="none" stroke="#FFFFFF" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
          <text textAnchor="middle" y="210" fontSize="30" fontWeight="900" fill={INK}>IDEMPOTENCY KEY</text>
        </g>

        {/* Bounced badge */}
        <g transform={`translate(390, ${1220 + fl * 0.4}) scale(${0.7 + 0.3 * bounceIn})`} opacity={bounceIn} filter="url(#sd1)">
          <rect x="-150" y="-42" width="300" height="84" rx="42" fill="#FFF1F2" stroke={CORAL} strokeWidth="5" />
          <text textAnchor="middle" y="12" fontSize="32" fontWeight="900" fill={CORAL}>ALREADY PAID ✓</text>
        </g>
      </svg>
      <CaptionBar totalFrames={durationInFrames} phrases={[
        { text: 'Retry dabaya — phir bhi safe?', hi: 'safe?', at: 0.0 },
        { text: 'Chai counter pe Token #42', hi: 'Token #42', at: 0.24 },
        { text: '2nd request wapas bounce!', hi: 'bounce!', at: 0.50 },
        { text: 'Idempotency Key: Double charge ZERO', hi: 'ZERO', at: 0.75 },
      ]} />
    </>
  );
};

/* ---------------- SCENE 2: Live Rider Map (SSE / WebSockets) ---------------- */
const MapScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / durationInFrames;
  const roadIn = interpolate(t, [0, 0.22], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const pinIn = spring({ frame: frame - 35, fps, config: { damping: 12, stiffness: 115 } });
  const rideP = interpolate(t, [0.12, 0.92], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  // Smooth S-curve coordinates
  const sx = 210 + rideP * 640;
  const sy = 1040 + Math.sin(rideP * Math.PI * 2) * -130;

  return (
    <>
      <Headline top={<>Live rider map <span style={{ color: BLUE }}>kaise</span></>} bottom="chalta hai?" />
      <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0 }}>
        <defs>
          <filter id="sd2" x="-25%" y="-25%" width="150%" height="150%">
            <feDropShadow dx="0" dy="16" stdDeviation="14" floodColor="#1E3A8A" floodOpacity="0.14" />
          </filter>
        </defs>
        {/* S-curve winding ribbon road */}
        <path d="M 190 1040 C 380 780, 560 1290, 860 1040" fill="none" stroke="#CBD5E1" strokeWidth="52" strokeLinecap="round" pathLength={1} style={{ strokeDashoffset: 1 - roadIn }} />
        <path d="M 190 1040 C 380 780, 560 1290, 860 1040" fill="none" stroke="#FFFFFF" strokeWidth="6" strokeDasharray="18 22" strokeLinecap="round" pathLength={1} style={{ strokeDashoffset: 1 - roadIn }} />

        {/* Live pushed green GPS trail dots */}
        {[0, 0.14, 0.28, 0.42, 0.56, 0.70, 0.84].map((p, i) => {
          const on = rideP >= p;
          const dx = 210 + p * 640;
          const dy = 1040 + Math.sin(p * Math.PI * 2) * -130;
          return <circle key={i} cx={dx} cy={dy} r={on ? 12 : 0} fill={GREEN} opacity={on ? 0.65 : 0} />;
        })}

        {/* Pulsing radar ripples around moving scooter */}
        <circle cx={sx} cy={sy} r={44 + ((frame * 2.2) % 60)} fill="none" stroke={BLUE} strokeWidth="5" opacity={Math.max(0, 1 - ((frame * 2.2) % 60) / 60) * 0.55} />

        {/* Moving delivery scooter bubble */}
        <g transform={`translate(${sx}, ${sy - 14})`} filter="url(#sd2)">
          <circle r="56" fill={BLUE} stroke="#FFFFFF" strokeWidth="8" />
          <text textAnchor="middle" y="18" fontSize="50">🛵</text>
        </g>

        {/* Home Destination Pin */}
        <g transform={`translate(865, 975) scale(${0.6 + 0.4 * pinIn})`} opacity={pinIn} filter="url(#sd2)">
          <path d="M 0 -92 C -46 -92 -76 -58 -76 -16 C -76 34 0 92 0 92 C 0 92 76 34 76 -16 C 76 -58 46 -92 0 -92 Z" fill={CORAL} stroke="#FFFFFF" strokeWidth="8" />
          <circle cy="-22" r="26" fill="#FFFFFF" />
        </g>

        {/* Clean badge floats */}
        <g transform="translate(540, 1300)">
          <rect x="-250" y="-42" width="500" height="84" rx="42" fill="#FFFFFF" opacity="0.95" filter="url(#sd2)" />
          <text textAnchor="middle" y="12" fontSize="34" fontWeight="900" fill={GREEN}>OPEN STREAM: SSE / WEBSOCKET</text>
        </g>
      </svg>
      <CaptionBar totalFrames={durationInFrames} phrases={[
        { text: 'Rider har second move karta hai', hi: 'har second', at: 0.0 },
        { text: 'Bar-bar poochhna = app crash', hi: 'app crash', at: 0.25 },
        { text: 'Ek open line — seedha live push', hi: 'live push', at: 0.52 },
        { text: 'SSE ya WebSocket ✓', hi: 'WebSocket ✓', at: 0.78 },
      ]} />
    </>
  );
};

/* ---------------- SCENE 3: Virtual Queue + 5:00 TTL Seat Lock ---------------- */
const QueueScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / durationInFrames;
  const seatIn = spring({ frame: frame - 35, fps, config: { damping: 12, stiffness: 115 } });
  const badgeIn = spring({ frame: frame - Math.round(durationInFrames * 0.62), fps, config: { damping: 12, stiffness: 120 } });
  const secLeft = Math.max(0, Math.round(interpolate(t, [0.22, 0.85], [300, 180], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })));
  const mm = String(Math.floor(secLeft / 60)).padStart(1, '0');
  const ss = String(secLeft % 60).padStart(2, '0');

  return (
    <>
      <Headline top={<>500 seats, 2 lakh buyers —</>} bottom={<span style={{ color: BLUE }}>zero oversell?</span>} />
      <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0 }}>
        <defs>
          <filter id="sd3" x="-25%" y="-25%" width="150%" height="150%">
            <feDropShadow dx="0" dy="16" stdDeviation="14" floodColor="#1E3A8A" floodOpacity="0.14" />
          </filter>
        </defs>
        {/* Waiting Queue Bubbles */}
        {[0, 1, 2, 3].map((i) => {
          const b = Math.sin(frame / 18 + i) * 5;
          return (
            <g key={i} transform={`translate(${170 + i * 74}, ${885 + b})`} filter="url(#sd3)">
              <circle r="30" fill={i === 3 ? BLUE : '#CBD5E1'} stroke="#FFFFFF" strokeWidth="5" />
            </g>
          );
        })}
        <text x="280" y="965" textAnchor="middle" fontSize="30" fontWeight="900" fill={MUTED}>VIRTUAL QUEUE</text>

        {/* Flow arrow */}
        <path d="M 435 885 L 555 885" stroke={BLUE} strokeWidth="8" strokeLinecap="round" strokeDasharray="12 12" />

        {/* Hero Seat A12 + Golden TTL Ring */}
        <g transform={`translate(730, 910) scale(${0.7 + 0.3 * seatIn})`} opacity={seatIn} filter="url(#sd3)">
          <circle r="138" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="14" />
          <circle r="138" fill="none" stroke={AMBER} strokeWidth="14" strokeDasharray={2 * Math.PI * 138} strokeDashoffset={2 * Math.PI * 138 * (1 - interpolate(t, [0.22, 0.85], [1, 0.55], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }))} strokeLinecap="round" transform="rotate(-90)" />
          <text textAnchor="middle" y="-20" fontSize="32" fontWeight="800" fill={MUTED}>SEAT A12</text>
          <text textAnchor="middle" y="42" fontSize="62" fontWeight="900" fill={AMBER}>{mm}:{ss}</text>
        </g>

        {/* Confirmed pill */}
        <g transform={`translate(540, 1250) scale(${0.7 + 0.3 * badgeIn})`} opacity={badgeIn} filter="url(#sd3)">
          <rect x="-230" y="-44" width="460" height="88" rx="44" fill="#ECFDF5" stroke={GREEN} strokeWidth="6" />
          <text textAnchor="middle" y="13" fontSize="36" fontWeight="900" fill={GREEN}>0 DOUBLE-SOLD ✓</text>
        </g>
      </svg>
      <CaptionBar totalFrames={durationInFrames} phrases={[
        { text: '500 tickets, 2 lakh buyers', hi: '2 lakh', at: 0.0 },
        { text: 'Pehle sabko waiting line mein', hi: 'waiting line', at: 0.28 },
        { text: 'Seat pe 5 min TTL lock', hi: 'TTL lock', at: 0.56 },
        { text: 'Oversold tickets: ZERO ✓', hi: 'ZERO ✓', at: 0.80 },
      ]} />
    </>
  );
};

/* ---------------- SCENE 4: 4K Video Without Buffering (CDN Kirana) ---------------- */
const CdnScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const factoryIn = spring({ frame: frame - 10, fps, config: { damping: 14, stiffness: 110 } });
  const arcP = interpolate(frame, [28, 76], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const shopIn = spring({ frame: frame - 52, fps, config: { damping: 12, stiffness: 115 } });
  const phoneIn = spring({ frame: frame - 90, fps, config: { damping: 13, stiffness: 110 } });
  const ff = Math.sin(frame / 28) * 5;
  const fs = Math.sin(frame / 24 + 1.2) * 6;
  const fp = Math.sin(frame / 22 + 2.4) * 5;
  const pktT = ((frame - 45) % 90) / 90;
  const mt = 1 - pktT;
  const px = mt * mt * 250 + 2 * mt * pktT * 400 + pktT * pktT * 525;
  const py = mt * mt * 745 + 2 * mt * pktT * 690 + pktT * pktT * 830;
  const playPct = interpolate(frame, [105, durationInFrames - 15], [0.12, 0.9], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const ms = Math.round(interpolate(frame, [110, 155], [200, 12], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));

  return (
    <>
      <Headline top={<>4K video <span style={{ color: BLUE }}>bina buffer</span></>} bottom="kaise chalta hai?" />
      <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0 }}>
        <defs>
          <linearGradient id="sg4" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stopColor="#1E3A8A" /><stop offset="55%" stopColor="#2563EB" /><stop offset="100%" stopColor="#F59E0B" /></linearGradient>
          <linearGradient id="pb4" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stopColor="#E2E8F0" /><stop offset="100%" stopColor="#94A3B8" /></linearGradient>
          <filter id="sd4" x="-25%" y="-25%" width="150%" height="150%"><feDropShadow dx="0" dy="18" stdDeviation="16" floodColor="#1E3A8A" floodOpacity="0.14" /></filter>
        </defs>
        {[0, 1, 2, 3].map((i) => {
          const cyc = ((frame - (82 + i * 20)) % 80) / 80;
          const act = frame >= 82 + i * 20;
          return <ellipse key={i} cx={595} cy={1018} rx={(72 + cyc * 215) * 1.15} ry={(72 + cyc * 215) * 0.66} fill="none" stroke={SKY} strokeWidth={6 - cyc * 3} strokeOpacity={act ? (1 - cyc) * 0.58 : 0} transform="rotate(-18 595 1018)" />;
        })}
        <path d="M 250 745 Q 400 690 525 830" fill="none" stroke="#94A3B8" strokeWidth="5" strokeDasharray="10 12" strokeLinecap="round" pathLength={1} style={{ strokeDashoffset: 1 - arcP, opacity: arcP > 0.02 ? 0.8 : 0 }} />
        {frame >= 45 && <g transform={`translate(${px}, ${py})`}><circle r="16" fill={BLUE} opacity="0.2" /><circle r="8" fill={BLUE} /></g>}

        <g transform={`translate(172, ${690 + ff}) scale(${0.7 + 0.3 * factoryIn})`} opacity={factoryIn} filter="url(#sd4)">
          <polygon points="0,78 92,30 184,78 92,126" fill="#E8EEF7" stroke="#CBD5E1" strokeWidth="3" />
          <polygon points="28,60 84,88 84,12 28,-16" fill="#E2E8F0" stroke="#94A3B8" strokeWidth="2.5" />
          <polygon points="84,88 148,56 148,-20 84,12" fill="#CBD5E1" stroke="#94A3B8" strokeWidth="2.5" />
          <polygon points="28,-16 92,-48 148,-20 84,12" fill="#F1F5F9" stroke="#94A3B8" strokeWidth="2.5" />
          <rect x="64" y="-76" width="16" height="46" rx="4" fill="#CBD5E1" stroke="#94A3B8" strokeWidth="2" />
          <rect x="92" y="-66" width="16" height="42" rx="4" fill="#CBD5E1" stroke="#94A3B8" strokeWidth="2" />
        </g>
        <text x="336" y={676 + ff * 0.5} opacity={factoryIn} fontSize="34" fontWeight="800" fill={INK}>USA · <tspan fill={MUTED}>200ms</tspan></text>

        <g transform={`translate(435, ${892 + fs}) scale(${0.72 + 0.28 * shopIn})`} opacity={shopIn} filter="url(#sd4)">
          <polygon points="0,98 135,28 270,98 135,168" fill="#E8F1FC" stroke="#93C5FD" strokeWidth="3.5" />
          <polygon points="48,92 135,136 135,34 48,-10" fill="#FFF7ED" stroke="#78350F" strokeWidth="3" strokeLinejoin="round" />
          <polygon points="135,136 222,92 222,-10 135,34" fill="#FFEDD5" stroke="#78350F" strokeWidth="3" strokeLinejoin="round" />
          <polygon points="40,-12 135,-60 230,-12 135,36" fill="#FED7AA" stroke="#78350F" strokeWidth="3" strokeLinejoin="round" />
          <polygon points="62,-14 135,-50 208,-14 135,22" fill="#FDE68A" stroke="#D97706" strokeWidth="2" />
          {[0, 1, 2, 3].map((i) => <polygon key={`l${i}`} points={`${44 + i * 22},${14 + i * 11} ${66 + i * 22},${25 + i * 11} ${50 + i * 22},${56 + i * 11} ${28 + i * 22},${45 + i * 11}`} fill={i % 2 === 0 ? '#EF4444' : '#FFF'} stroke="#78350F" strokeWidth="2.2" />)}
          {[0, 1, 2, 3].map((i) => <polygon key={`r${i}`} points={`${140 + i * 22},${54 - i * 11} ${162 + i * 22},${43 - i * 11} ${178 + i * 22},${72 - i * 11} ${156 + i * 22},${83 - i * 11}`} fill={i % 2 === 0 ? '#EF4444' : '#FFF'} stroke="#78350F" strokeWidth="2.2" />)}
          <polygon points="62,98 98,116 98,66 62,48" fill="#BAE6FD" stroke="#78350F" strokeWidth="2.5" />
          <polygon points="154,126 196,105 196,60 154,81" fill="#FDE68A" stroke="#78350F" strokeWidth="2.5" />
          <polygon points="200,118 222,107 238,115 216,126" fill="#D97706" stroke="#78350F" strokeWidth="2" />
          <polygon points="200,118 216,126 216,142 200,134" fill="#B45309" stroke="#78350F" strokeWidth="2" />
        </g>
        <g opacity={shopIn} transform={`translate(345, ${1142 + fs * 0.4})`}>
          <text textAnchor="middle" fontSize="34" fontWeight="900" fill={INK}>LOCAL KIRANA</text>
          <text textAnchor="middle" y="42" fontSize="36" fontWeight="900" fill={BLUE}><tspan fill={INK}>= </tspan>CDN</text>
        </g>

        <g transform={`translate(780, ${1140 + fp}) scale(${0.75 + 0.25 * phoneIn}) rotate(-28)`} opacity={phoneIn} filter="url(#sd4)">
          <rect x="-132" y="-110" width="264" height="440" rx="34" fill="url(#pb4)" stroke="#334155" strokeWidth="5" />
          <rect x="-116" y="-92" width="232" height="404" rx="22" fill="#FFF" stroke="#CBD5E1" strokeWidth="2" />
          <rect x="-98" y="-44" width="196" height="132" rx="14" fill="url(#sg4)" />
          <text x="0" y="38" textAnchor="middle" fontSize="56" fontWeight="900" fill="#FFF">4K ▶</text>
          <rect x="-82" y="66" width="164" height="7" rx="4" fill="rgba(255,255,255,0.32)" />
          <rect x="-82" y="66" width={164 * playPct} height="7" rx="4" fill="#FFF" />
          <rect x="-98" y="108" width="156" height="14" rx="7" fill="#E2E8F0" />
          <rect x="-98" y="136" width="110" height="12" rx="6" fill="#F1F5F9" />
          <rect x="-98" y="166" width="196" height="62" rx="12" fill="#F8FAFC" stroke="#E2E8F0" strokeWidth="2" />
        </g>
        {/* Clean spacing well below the tilted phone bezel */}
        <text x="900" y={1525 + fp * 0.4} textAnchor="middle" opacity={phoneIn} fontSize="44" fontWeight="900" fill={BLUE}>{ms}ms</text>
      </svg>
      <CaptionBar totalFrames={durationInFrames} phrases={[
        { text: 'Main server America mein hai', hi: 'America', at: 0.0 },
        { text: 'Popular videos paas ki dukaan mein', hi: 'paas ki dukaan', at: 0.35 },
        { text: 'Local Kirana = CDN ✓', hi: 'CDN ✓', at: 0.72 },
      ]} />
    </>
  );
};

/* ---------------- SCENE 5: AI Context Rot (Swirling Sticky Notes) ---------------- */
const AiScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / durationInFrames;
  const orbIn = spring({ frame: frame - 12, fps, config: { damping: 12, stiffness: 110 } });
  const pct = Math.round(interpolate(t, [0.1, 0.75], [28, 94], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));
  const notes = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const ang = frame / (42 + i * 3) + (i * Math.PI * 2) / 7;
    const rad = 185 + (i % 2) * 58;
    return { x: 540 + Math.cos(ang) * rad, y: 950 + Math.sin(ang) * rad * 0.72, rot: (ang * 180) / Math.PI };
  });

  return (
    <>
      <Headline top={<>Lambi chat mein AI</>} bottom={<><span style={{ color: CORAL }}>confuse</span> kyun hota hai?</>} />
      <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0 }}>
        <defs>
          <filter id="sd5" x="-25%" y="-25%" width="150%" height="150%"><feDropShadow dx="0" dy="14" stdDeviation="14" floodColor="#1E3A8A" floodOpacity="0.14" /></filter>
        </defs>
        {/* Swirling pastel sticky notes */}
        {notes.map((n, i) => (
          <g key={i} transform={`translate(${n.x}, ${n.y}) rotate(${n.rot * 0.25})`} opacity={orbIn * (i === 0 ? 1 : 0.78)} filter="url(#sd5)">
            <rect x="-42" y="-50" width="84" height="100" rx="16" fill={i === 0 ? '#FEF08A' : '#FFFFFF'} stroke={i === 0 ? AMBER : '#CBD5E1'} strokeWidth={i === 0 ? 5 : 3} />
            <rect x="-26" y="-22" width="52" height="8" rx="4" fill={i === 0 ? AMBER : '#CBD5E1'} />
            <rect x="-26" y="-2" width="38" height="8" rx="4" fill={i === 0 ? '#D97706' : '#E2E8F0'} />
          </g>
        ))}

        {/* Friendly AI Orb + Circular Context Window Gauge */}
        <g transform={`translate(540, 950) scale(${0.7 + 0.3 * orbIn})`} opacity={orbIn} filter="url(#sd5)">
          <circle r="132" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="14" />
          <circle r="132" fill="none" stroke={pct > 80 ? CORAL : GREEN} strokeWidth="14" strokeDasharray={2 * Math.PI * 132} strokeDashoffset={2 * Math.PI * 132 * (1 - pct / 100)} strokeLinecap="round" transform="rotate(-90)" />
          <circle r="92" fill="#CCFBF1" stroke="#14B8A6" strokeWidth="6" />
          <text textAnchor="middle" y="-8" fontSize="54">🤖</text>
          <text textAnchor="middle" y="48" fontSize="34" fontWeight="900" fill={pct > 80 ? CORAL : INK}>{pct}%</text>
        </g>

        <g transform="translate(540, 1285)" filter="url(#sd5)">
          <rect x="-270" y="-44" width="540" height="88" rx="44" fill="#ECFDF5" stroke={GREEN} strokeWidth="6" />
          <text textAnchor="middle" y="13" fontSize="33" fontWeight="900" fill={GREEN}>✓ FRESH CHAT + 3-LINE SUMMARY</text>
        </g>
      </svg>
      <CaptionBar totalFrames={durationInFrames} phrases={[
        { text: 'Nayi chat mein AI bilkul smart', hi: 'smart', at: 0.0 },
        { text: '500 purane notes = CONTEXT ROT', hi: 'CONTEXT ROT', at: 0.38 },
        { text: 'Fix: Nayi chat + summary ✓', hi: 'summary ✓', at: 0.72 },
      ]} />
    </>
  );
};

export const EduSkySample: React.FC<EduSkyProps> = ({ scene }) => (
  <SceneCanvas>
    {scene === 'upi' && <UpiScene />}
    {scene === 'map' && <MapScene />}
    {scene === 'queue' && <QueueScene />}
    {scene === 'cdn' && <CdnScene />}
    {scene === 'ai' && <AiScene />}
  </SceneCanvas>
);
