// Dynamic beat-by-beat Crisp Sky-White educational explainer scenes (5 videos × 5 voice-synced visual beats each).
// Every spoken sentence swaps the hero icon, illustration, motion, and caption smoothly (~every 5–6 s).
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

type Beat = {
  at: number; // 0..1 fraction of total video duration
  tag: string;
  accent: string;
  headlineTop: React.ReactNode;
  headlineBottom: React.ReactNode;
  caption: string;
  hi?: string;
  visual: (local: number, fps: number, beatLen: number) => React.ReactNode;
};

/* ---------- Shared Dynamic Stage ---------- */
const SparkleBurst: React.FC<{ local: number; color: string; cx?: number; cy?: number }> = ({ local, color, cx = 540, cy = 310 }) => {
  const p = Math.min(1, local / 26);
  const op = Math.max(0, 1 - p);
  if (op <= 0.01) return null;
  const rays = [
    { ang: -165, len: 68 }, { ang: -145, len: 48 }, { ang: -20, len: 64 },
    { ang: -35, len: 44 }, { ang: 162, len: 54 }, { ang: 18, len: 58 },
  ];
  return (
    <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      {rays.map((r, i) => {
        const rad = (r.ang * Math.PI) / 180;
        const r0 = 260 + p * 85;
        const r1 = r0 + r.len * (1 - p * 0.45);
        return (
          <line
            key={i}
            x1={cx + Math.cos(rad) * r0}
            y1={cy + Math.sin(rad) * r0 * 0.45}
            x2={cx + Math.cos(rad) * r1}
            y2={cy + Math.sin(rad) * r1 * 0.45}
            stroke={color}
            strokeWidth="8"
            strokeLinecap="round"
            opacity={op * 0.85}
          />
        );
      })}
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
        const ang = (i * Math.PI * 2) / 8 + 0.3;
        const dist = 160 + p * 220;
        return (
          <circle
            key={`sp${i}`}
            cx={540 + Math.cos(ang) * dist}
            cy={960 + Math.sin(ang) * dist * 0.72}
            r={10 * (1 - p * 0.6)}
            fill={i % 2 === 0 ? color : '#34D399'}
            opacity={op * 0.7}
          />
        );
      })}
    </svg>
  );
};

const Stage: React.FC<{ beats: Beat[] }> = ({ beats }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / durationInFrames;

  let bi = 0;
  for (let i = 0; i < beats.length; i++) {
    if (t >= beats[i].at) bi = i;
  }
  const beat = beats[bi];
  const beatStart = Math.round(beat.at * durationInFrames);
  const nextStart = bi < beats.length - 1 ? Math.round(beats[bi + 1].at * durationInFrames) : durationInFrames;
  const local = Math.max(0, frame - beatStart);
  const beatLen = Math.max(1, nextStart - beatStart);

  // Dynamic spring pop on every beat switch
  const pop = spring({ frame: local, fps, config: { damping: 13, stiffness: 140 } });
  const fadeOut = interpolate(local, [beatLen - 10, beatLen], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const ox = Math.sin(frame / 65) * 20;
  const oy = Math.cos(frame / 58) * 16;

  // Caption highlight
  const capParts = beat.hi ? beat.caption.split(beat.hi) : [beat.caption];

  return (
    <AbsoluteFill style={{ background: 'linear-gradient(168deg, #F8FBFF 0%, #EEF4FF 48%, #F4F9FF 100%)', fontFamily: FONT, overflow: 'hidden' }}>
      {/* Ambient shifting daylight watercolor orbs */}
      <div style={{ position: 'absolute', width: 700, height: 700, borderRadius: '50%', background: `radial-gradient(circle, ${beat.accent}24 0%, transparent 68%)`, top: -90 + oy, right: -190 + ox, filter: 'blur(26px)' }} />
      <div style={{ position: 'absolute', width: 580, height: 580, borderRadius: '50%', background: 'radial-gradient(circle, rgba(251,191,36,0.18) 0%, transparent 70%)', top: 610 - oy, left: -180 - ox, filter: 'blur(26px)' }} />
      <div style={{ position: 'absolute', width: 540, height: 540, borderRadius: '50%', background: 'radial-gradient(circle, rgba(96,165,250,0.22) 0%, transparent 70%)', bottom: 210 + oy, right: -120 - ox, filter: 'blur(24px)' }} />

      {/* Centered editorial headline (swaps dynamically with each beat — NO top HUD bar!) */}
      <div
        style={{
          position: 'absolute',
          top: 230,
          left: 64,
          right: 64,
          textAlign: 'center',
          opacity: pop * fadeOut,
          transform: `translateY(${(1 - pop) * 34}px)`,
        }}
      >
        <div style={{ fontSize: 68, fontWeight: 900, lineHeight: 1.14, letterSpacing: '-0.03em', color: INK }}>
          {beat.headlineTop}
          <br />
          {beat.headlineBottom}
        </div>
      </div>

      {/* Sparkle burst rays on every beat pop (matches reference video) */}
      <SparkleBurst local={local} color={beat.accent} />

      {/* Hero icon / animated visual stage */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          opacity: pop * fadeOut,
          transform: `scale(${0.86 + 0.14 * pop}) translateY(${(1 - pop) * 24}px)`,
        }}
      >
        {beat.visual(local, fps, beatLen)}
      </div>

      {/* Clean floating bottom kinetic caption */}
      <div
        style={{
          position: 'absolute',
          left: 72,
          right: 72,
          bottom: 295,
          textAlign: 'center',
          opacity: pop * fadeOut,
          transform: `translateY(${(1 - pop) * 18}px)`,
        }}
      >
        <div style={{ fontSize: 52, fontWeight: 900, lineHeight: 1.24, letterSpacing: '-0.025em', color: INK }}>
          {beat.hi && capParts.length > 1 ? (
            <>
              {capParts[0]}
              <span style={{ color: beat.accent }}>{beat.hi}</span>
              {capParts.slice(1).join(beat.hi)}
            </>
          ) : (
            beat.caption
          )}
        </div>
      </div>
    </AbsoluteFill>
  );
};

/* ---------- Reusable Crisp Hero Icon Disc ---------- */
const HeroDisc: React.FC<{
  cx?: number;
  cy?: number;
  r?: number;
  emoji: string;
  bg?: string;
  ring?: string;
  label?: string;
  sub?: string;
  local: number;
  fps: number;
  pulse?: boolean;
}> = ({ cx = 540, cy = 960, r = 175, emoji, bg = '#FFFFFF', ring = BLUE, label, sub, local, fps, pulse = false }) => {
  const s = spring({ frame: local, fps, config: { damping: 11, stiffness: 130 } });
  const float = Math.sin(local / 16) * 8;
  const rip = (local * 3.2) % 95;
  return (
    <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0 }}>
      <defs>
        <filter id="hdrop" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="22" stdDeviation="20" floodColor="#1E3A8A" floodOpacity="0.16" />
        </filter>
      </defs>
      {pulse && (
        <circle cx={cx} cy={cy + float} r={r + rip} fill="none" stroke={ring} strokeWidth="7" opacity={Math.max(0, 1 - rip / 95) * 0.55} />
      )}
      <g transform={`translate(${cx}, ${cy + float}) scale(${0.65 + 0.35 * s})`} filter="url(#hdrop)">
        <circle r={r} fill={bg} stroke={ring} strokeWidth="10" />
        <text textAnchor="middle" y={r * 0.25} fontSize={r * 0.88}>{emoji}</text>
      </g>
      {label && (
        <text x={cx} y={cy + r + 86 + float * 0.4} textAnchor="middle" fontSize="54" fontWeight="900" fill={INK} letterSpacing="-0.02em">
          {label}
        </text>
      )}
      {sub && (
        <text x={cx} y={cy + r + 142 + float * 0.4} textAnchor="middle" fontSize="34" fontWeight="700" fill={ring}>
          {sub}
        </text>
      )}
    </svg>
  );
};

/* ---------- SCENE 1: UPI Idempotency Key (5 voice-synced beats) ---------- */
const upiBeats: Beat[] = [
  {
    at: 0.0,
    tag: 'HOOK',
    accent: CORAL,
    headlineTop: <>Network weak tha…</>,
    headlineBottom: <>tumne <span style={{ color: CORAL }}>Retry</span> daba diya</>,
    caption: 'Phir bhi 2 baar paise kyun nahi kate?',
    hi: '2 baar',
    visual: (local, fps) => (
      <HeroDisc emoji="📶" ring={CORAL} bg="#FFF1F2" label="PAYMENT PENDING…" sub="RETRY PRESSED ×2" local={local} fps={fps} pulse />
    ),
  },
  {
    at: 0.22,
    tag: 'ANALOGY',
    accent: AMBER,
    headlineTop: <>Socho ek <span style={{ color: AMBER }}>chai ki</span></>,
    headlineBottom: <>dukaan hai</>,
    caption: 'Tumhe mila ek Token #42',
    hi: 'Token #42',
    visual: (local, fps) => (
      <HeroDisc emoji="☕" ring={AMBER} bg="#FFFBEB" label="TOKEN #42" sub="ONE ORDER = ONE TOKEN" local={local} fps={fps} />
    ),
  },
  {
    at: 0.44,
    tag: 'RULE',
    accent: BLUE,
    headlineTop: <>Dobara wahi <span style={{ color: BLUE }}>token</span></>,
    headlineBottom: <>dikhao toh?</>,
    caption: 'Dukaandar 2 baar paise nahi lega',
    hi: 'nahi lega',
    visual: (local, fps) => (
      <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0 }}>
        <g transform={`translate(330, ${940 + Math.sin(local / 16) * 7})`}>
          <circle r="126" fill="#FEF3C7" stroke={AMBER} strokeWidth="9" />
          <text textAnchor="middle" y="-6" fontSize="34" fontWeight="800" fill="#92400E">TOKEN</text>
          <text textAnchor="middle" y="48" fontSize="62" fontWeight="900" fill="#78350F">#42</text>
        </g>
        <text x="540" y="965" textAnchor="middle" fontSize="68" fontWeight="900" fill={CORAL}>→</text>
        <g transform={`translate(755, ${940 - Math.sin(local / 16) * 7})`}>
          <circle r="126" fill="#FFFFFF" stroke={BLUE} strokeWidth="9" />
          <text textAnchor="middle" y="34" fontSize="96">🧾</text>
        </g>
        <text x="540" y="1175" textAnchor="middle" fontSize="48" fontWeight="900" fill={INK}>SAME BILL RETURNED</text>
        <text x="540" y="1232" textAnchor="middle" fontSize="34" fontWeight="800" fill={CORAL}>NO SECOND CHARGE</text>
      </svg>
    ),
  },
  {
    at: 0.66,
    tag: 'REVEAL',
    accent: GREEN,
    headlineTop: <>UPI bilkul yahi</>,
    headlineBottom: <>karta hai</>,
    caption: 'Ise kehte hain IDEMPOTENCY KEY',
    hi: 'IDEMPOTENCY KEY',
    visual: (local, fps) => (
      <HeroDisc emoji="🛡️" ring={GREEN} bg="#ECFDF5" label="IDEMPOTENCY KEY" sub="UNIQUE PAYMENT ID LOCK" local={local} fps={fps} pulse />
    ),
  },
  {
    at: 0.84,
    tag: 'RESULT',
    accent: GREEN,
    headlineTop: <>Double charge</>,
    headlineBottom: <><span style={{ color: GREEN }}>ZERO ✓</span></>,
    caption: 'Safe retries, every single time',
    hi: 'Safe retries',
    visual: (local, fps) => (
      <HeroDisc emoji="✅" ring={GREEN} bg="#ECFDF5" label="₹0 EXTRA" sub="ALREADY PAID ✓" local={local} fps={fps} pulse />
    ),
  },
];

/* ---------- SCENE 2: Live Rider Map (5 voice-synced beats) ---------- */
const mapBeats: Beat[] = [
  {
    at: 0.0,
    tag: 'HOOK',
    accent: BLUE,
    headlineTop: <>Zomato &amp; Swiggy pe</>,
    headlineBottom: <><span style={{ color: BLUE }}>live rider</span> map</>,
    caption: 'Har second exact turn dikhta hai',
    hi: 'exact turn',
    visual: (local, fps) => (
      <HeroDisc emoji="🛵" ring={BLUE} bg="#EFF6FF" label="LIVE LOCATION" sub="SMOOTH GPS TRACKING" local={local} fps={fps} pulse />
    ),
  },
  {
    at: 0.22,
    tag: 'QUESTION',
    accent: AMBER,
    headlineTop: <>Phone ko yeh</>,
    headlineBottom: <><span style={{ color: AMBER }}>kaise</span> pata chalta hai?</>,
    caption: 'Behind the live map magic',
    hi: 'kaise',
    visual: (local, fps) => (
      <HeroDisc emoji="📱" ring={AMBER} bg="#FFFBEB" label="WHERE IS MY ORDER?" sub="REAL-TIME UPDATES" local={local} fps={fps} pulse />
    ),
  },
  {
    at: 0.40,
    tag: 'BAD',
    accent: CORAL,
    headlineTop: <>Bar-bar server se</>,
    headlineBottom: <><span style={{ color: CORAL }}>poochhna</span> galat hai</>,
    caption: 'Isse app &amp; server crash!',
    hi: 'crash!',
    visual: (local, fps) => (
      <HeroDisc emoji="💥" ring={CORAL} bg="#FFF1F2" label="POLLING = OVERLOAD" sub="94% EMPTY REQUESTS" local={local} fps={fps} pulse />
    ),
  },
  {
    at: 0.62,
    tag: 'FIX',
    accent: GREEN,
    headlineTop: <>Ek <span style={{ color: GREEN }}>open line</span></>,
    headlineBottom: <>khol do!</>,
    caption: 'Rider hila → update seedha push',
    hi: 'seedha push',
    visual: (local) => {
      const p = (local % 75) / 75;
      const sx = 230 + p * 610;
      const sy = 965 + Math.sin(p * Math.PI * 2) * -105;
      const particles = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => {
        const pp = Math.max(0, p - i * 0.055);
        const px = 230 + pp * 610;
        const py = 965 + Math.sin(pp * Math.PI * 2) * -105 + Math.sin(i * 4.7 + local / 8) * (18 + i * 5);
        return { px, py, r: Math.max(4, 14 - i), op: pp > 0 ? Math.max(0, 0.85 - i * 0.08) : 0 };
      });
      return (
        <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0 }}>
          <defs>
            <filter id="glowG" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="12" result="blur" />
              <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
          </defs>
          <path d="M 210 965 C 380 760, 560 1160, 860 965" fill="none" stroke="#CBD5E1" strokeWidth="42" strokeLinecap="round" />
          {/* Glowing green energy trail */}
          <path d="M 210 965 C 380 760, 560 1160, 860 965" fill="none" stroke="#22C55E" strokeWidth="14" strokeLinecap="round" pathLength={1} style={{ strokeDasharray: 1, strokeDashoffset: 1 - p }} filter="url(#glowG)" />
          <path d="M 210 965 C 380 760, 560 1160, 860 965" fill="none" stroke="#FFFFFF" strokeWidth="6" strokeLinecap="round" pathLength={1} style={{ strokeDasharray: 1, strokeDashoffset: 1 - p }} />
          {/* Floating sparkling green dots */}
          {particles.map((pt, i) => (
            <circle key={i} cx={pt.px} cy={pt.py} r={pt.r} fill="#22C55E" opacity={pt.op} filter="url(#glowG)" />
          ))}
          {/* Concentric pulsing ripples under destination pin */}
          {[0, 1].map((i) => {
            const rp = ((local * 2.4 + i * 35) % 70) / 70;
            return <ellipse key={i} cx="865" cy="992" rx={36 + rp * 74} ry={18 + rp * 34} fill="none" stroke={GREEN} strokeWidth="6" opacity={(1 - rp) * 0.75} />;
          })}
          <circle cx={sx} cy={sy} r="48" fill={BLUE} stroke="#FFF" strokeWidth="7" />
          <text x={sx} y={sy + 16} textAnchor="middle" fontSize="44">🛵</text>
          <text x="865" y="990" textAnchor="middle" fontSize="92">📍</text>
          <text x="540" y="1210" textAnchor="middle" fontSize="44" fontWeight="900" fill={GREEN}>ONE-WAY LIVE PUSH</text>
        </svg>
      );
    },
  },
  {
    at: 0.82,
    tag: 'REVEAL',
    accent: BLUE,
    headlineTop: <>Tech mein kehte hain</>,
    headlineBottom: <><span style={{ color: BLUE }}>SSE / WebSocket</span></>,
    caption: 'Smooth map, low battery ✓',
    hi: 'low battery',
    visual: (local, fps) => (
      <HeroDisc emoji="⚡" ring={BLUE} bg="#EFF6FF" label="SSE / WEBSOCKET" sub="ZERO EMPTY POLLS" local={local} fps={fps} pulse />
    ),
  },
];

/* ---------- SCENE 3: Virtual Queue & TTL Lock (5 voice-synced beats) ---------- */
const queueBeats: Beat[] = [
  {
    at: 0.0,
    tag: 'HOOK',
    accent: CORAL,
    headlineTop: <>Sirf <span style={{ color: CORAL }}>500 tickets</span>,</>,
    headlineBottom: <>2 lakh log ek saath!</>,
    caption: 'Tatkal aur concert rush',
    hi: '2 lakh',
    visual: (local, fps) => (
      <HeroDisc emoji="🎟️" ring={CORAL} bg="#FFF1F2" label="500 SEATS ONLY" sub="200,000 CLICKING NOW" local={local} fps={fps} pulse />
    ),
  },
  {
    at: 0.24,
    tag: 'QUESTION',
    accent: AMBER,
    headlineTop: <>1 seat 2 logon ko</>,
    headlineBottom: <><span style={{ color: AMBER }}>kyun nahi</span> milti?</>,
    caption: 'Double-sell kaise rokte hain?',
    hi: 'Double-sell',
    visual: (local, fps) => (
      <HeroDisc emoji="💺" ring={AMBER} bg="#FFFBEB" label="SEAT A12" sub="ONE WINNER ONLY" local={local} fps={fps} />
    ),
  },
  {
    at: 0.44,
    tag: 'STEP 1',
    accent: BLUE,
    headlineTop: <>Pehle sabko</>,
    headlineBottom: <><span style={{ color: BLUE }}>waiting line</span> mein</>,
    caption: 'Traffic smooth ho jaata hai',
    hi: 'waiting line',
    visual: (local) => (
      <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0 }}>
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i} transform={`translate(${220 + i * 160}, ${950 + Math.sin(local / 14 + i) * 10})`}>
            <circle r="56" fill={i === 4 ? BLUE : '#E2E8F0'} stroke="#FFF" strokeWidth="6" />
            <text textAnchor="middle" y="18" fontSize="50">🧍</text>
          </g>
        ))}
        <text x="540" y="1140" textAnchor="middle" fontSize="48" fontWeight="900" fill={INK}>VIRTUAL QUEUE</text>
        <text x="540" y="1196" textAnchor="middle" fontSize="34" fontWeight="700" fill={BLUE}>FIRST COME, FIRST SERVED</text>
      </svg>
    ),
  },
  {
    at: 0.64,
    tag: 'STEP 2',
    accent: AMBER,
    headlineTop: <>Seat pe <span style={{ color: AMBER }}>5 minute</span></>,
    headlineBottom: <>ka timer lock</>,
    caption: 'Payment nahi → seat agle ko',
    hi: 'timer lock',
    visual: (local, fps) => {
      const sec = Math.max(240, 300 - Math.floor(local / 4));
      const m = Math.floor(sec / 60);
      const s = String(sec % 60).padStart(2, '0');
      return <HeroDisc emoji="⏳" ring={AMBER} bg="#FFFBEB" label={`${m}:${s}`} sub="REDIS TTL LOCK" local={local} fps={fps} pulse />;
    },
  },
  {
    at: 0.82,
    tag: 'REVEAL',
    accent: GREEN,
    headlineTop: <>Virtual Queue +</>,
    headlineBottom: <><span style={{ color: GREEN }}>TTL Lock ✓</span></>,
    caption: 'Oversold tickets: ZERO',
    hi: 'ZERO',
    visual: (local, fps) => (
      <HeroDisc emoji="🔒" ring={GREEN} bg="#ECFDF5" label="0 DOUBLE-SOLD" sub="DATABASE SAFE ✓" local={local} fps={fps} pulse />
    ),
  },
];

/* ---------- SCENE 4: 4K Video Without Buffering (5 voice-synced beats) ---------- */
const cdnBeats: Beat[] = [
  {
    at: 0.0,
    tag: 'ORIGIN',
    accent: MUTED,
    headlineTop: <>YouTube ka main server</>,
    headlineBottom: <><span style={{ color: BLUE }}>America</span> mein hai</>,
    caption: '14,000 km door… 200ms delay',
    hi: '200ms',
    visual: (local, fps) => (
      <HeroDisc emoji="🏭" ring={MUTED} bg="#F8FAFC" label="USA ORIGIN SERVER" sub="200ms LATENCY" local={local} fps={fps} />
    ),
  },
  {
    at: 0.22,
    tag: 'HOOK',
    accent: BLUE,
    headlineTop: <>Phir India mein <span style={{ color: BLUE }}>4K</span></>,
    headlineBottom: <>bina buffer kaise?</>,
    caption: '1 second mein play ho jaata hai!',
    hi: '1 second',
    visual: (local, fps) => (
      <HeroDisc emoji="▶️" ring={BLUE} bg="#EFF6FF" label="4K INSTANT PLAY" sub="ZERO BUFFERING" local={local} fps={fps} pulse />
    ),
  },
  {
    at: 0.48,
    tag: 'STORE',
    accent: GREEN,
    headlineTop: <>Popular videos pehle</>,
    headlineBottom: <><span style={{ color: GREEN }}>paas store</span> rehte hain</>,
    caption: 'Mumbai, Delhi, Bengaluru nodes',
    hi: 'paas store',
    visual: (local, fps) => (
      <HeroDisc emoji="📍" ring={GREEN} bg="#ECFDF5" label="LOCAL EDGE CACHE" sub="12ms NEAR YOU" local={local} fps={fps} pulse />
    ),
  },
  {
    at: 0.68,
    tag: 'ANALOGY',
    accent: AMBER,
    headlineTop: <>Bilkul tumhari</>,
    headlineBottom: <><span style={{ color: AMBER }}>local kirana</span> dukaan!</>,
    caption: 'Doodh ke liye factory nahi jaate',
    hi: 'local kirana',
    visual: (local, fps) => (
      <HeroDisc emoji="🏪" ring={AMBER} bg="#FFFBEB" label="LOCAL KIRANA" sub="STOCK NEAR YOUR HOME" local={local} fps={fps} pulse />
    ),
  },
  {
    at: 0.84,
    tag: 'REVEAL',
    accent: BLUE,
    headlineTop: <>Internet ki local dukaan</>,
    headlineBottom: <><span style={{ color: BLUE }}>= CDN ✓</span></>,
    caption: 'Fast, smooth, 12ms streaming',
    hi: 'CDN ✓',
    visual: (local, fps) => (
      <HeroDisc emoji="⚡" ring={BLUE} bg="#EFF6FF" label="CDN" sub="CONTENT DELIVERY NETWORK" local={local} fps={fps} pulse />
    ),
  },
];

/* ---------- SCENE 5: AI Context Rot (5 voice-synced beats) ---------- */
const aiBeats: Beat[] = [
  {
    at: 0.0,
    tag: 'START',
    accent: GREEN,
    headlineTop: <>Nayi chat mein AI</>,
    headlineBottom: <>bilkul <span style={{ color: GREEN }}>smart</span> tha</>,
    caption: 'Clean memory, crisp answers',
    hi: 'smart',
    visual: (local, fps) => (
      <HeroDisc emoji="🤖" ring={GREEN} bg="#ECFDF5" label="100% FOCUS" sub="FRESH CONTEXT" local={local} fps={fps} pulse />
    ),
  },
  {
    at: 0.18,
    tag: 'PROBLEM',
    accent: CORAL,
    headlineTop: <>30 minute baad</>,
    headlineBottom: <><span style={{ color: CORAL }}>galat jawab</span> kyun?</>,
    caption: 'AI confuse hone lagta hai',
    hi: 'confuse',
    visual: (local, fps) => (
      <HeroDisc emoji="😵‍💫" ring={CORAL} bg="#FFF1F2" label="WRONG ANSWERS" sub="CONTEXT 94% FULL" local={local} fps={fps} pulse />
    ),
  },
  {
    at: 0.38,
    tag: 'ANALOGY',
    accent: AMBER,
    headlineTop: <>1 important page…</>,
    headlineBottom: <><span style={{ color: AMBER }}>500 notes</span> ke neeche!</>,
    caption: 'Focus kho jaana natural hai',
    hi: '500 notes',
    visual: (local) => (
      <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0 }}>
        {[0, 1, 2, 3, 4, 5].map((i) => {
          const rot = (i - 2.5) * 9 + Math.sin(local / 18 + i) * 3;
          const dy = Math.cos(local / 15 + i) * 8;
          return (
            <g key={i} transform={`translate(${540 + (i - 2.5) * 36}, ${930 + dy - i * 16}) rotate(${rot})`}>
              <rect x="-130" y="-150" width="260" height="300" rx="28" fill={i === 0 ? '#FEF08A' : '#FFFFFF'} stroke={i === 0 ? AMBER : '#CBD5E1'} strokeWidth={i === 0 ? 7 : 4} opacity={i === 0 ? 1 : 0.9} />
              <text textAnchor="middle" y="20" fontSize="64">{i === 0 ? '⭐' : '📄'}</text>
            </g>
          );
        })}
        <text x="540" y="1210" textAnchor="middle" fontSize="48" fontWeight="900" fill={INK}>BURIED UNDER NOISE</text>
      </svg>
    ),
  },
  {
    at: 0.62,
    tag: 'REVEAL',
    accent: CORAL,
    headlineTop: <>Ise kehte hain</>,
    headlineBottom: <><span style={{ color: CORAL }}>CONTEXT ROT</span></>,
    caption: 'Zyada info = kam accuracy',
    hi: 'CONTEXT ROT',
    visual: (local, fps) => (
      <HeroDisc emoji="🌀" ring={CORAL} bg="#FFF1F2" label="CONTEXT ROT" sub="MEMORY OVERLOAD" local={local} fps={fps} pulse />
    ),
  },
  {
    at: 0.80,
    tag: 'FIX',
    accent: GREEN,
    headlineTop: <>Fix simple hai:</>,
    headlineBottom: <><span style={{ color: GREEN }}>Nayi chat + summary</span></>,
    caption: 'Sirf 3 line daalo — AI phir sharp ✓',
    hi: 'sharp ✓',
    visual: (local, fps) => (
      <HeroDisc emoji="✨" ring={GREEN} bg="#ECFDF5" label="FRESH CHAT" sub="3-LINE SUMMARY ✓" local={local} fps={fps} pulse />
    ),
  },
];

const ALL_SCENES: Record<EduSceneId, Beat[]> = {
  upi: upiBeats,
  map: mapBeats,
  queue: queueBeats,
  cdn: cdnBeats,
  ai: aiBeats,
};

export const EduSkySample: React.FC<EduSkyProps> = ({ scene }) => <Stage beats={ALL_SCENES[scene]} />;
