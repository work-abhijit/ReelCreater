// Prototype isometric educational explainer scene matching the Crisp Sky-White direction (v3-light-02-sky-cdn.png).
// Lives only on feat/light-educational-theme — main / live production is completely untouched.
import React from 'react';
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

const INK = '#131A26';
const BLUE = '#2563EB';
const SKY = '#60A5FA';
const MUTED = '#64748B';
const FONT = 'Inter, "Segoe UI", system-ui, -apple-system, sans-serif';

export const SKY_DEMO_DURATION = 10; // seconds @ 30 fps = 300 frames

export const SkyCdnDemo: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Staggered spring entrances (smooth Apple-Keynote / Vox feel)
  const headIn = spring({ frame, fps, config: { damping: 16, stiffness: 120 } });
  const factoryIn = spring({ frame: frame - 10, fps, config: { damping: 14, stiffness: 110 } });
  const arcProgress = interpolate(frame, [28, 76], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const shopIn = spring({ frame: frame - 52, fps, config: { damping: 12, stiffness: 115 } });
  const phoneIn = spring({ frame: frame - 90, fps, config: { damping: 13, stiffness: 110 } });
  const capIn = spring({ frame: frame - 125, fps, config: { damping: 16, stiffness: 120 } });

  // Gentle idle floating motion (gives the canvas living breath, zero robotic stiffness)
  const floatFactory = Math.sin(frame / 28) * 5;
  const floatShop = Math.sin(frame / 24 + 1.2) * 6;
  const floatPhone = Math.sin(frame / 22 + 2.4) * 5;

  // Ambient bokeh drift
  const orbX = Math.sin(frame / 70) * 18;
  const orbY = Math.cos(frame / 60) * 14;

  // Travelling packet along the USA -> Kirana dashed Bezier curve
  const pktT = ((frame - 45) % 90) / 90;
  const showPkt = frame >= 45;
  const p0 = { x: 250, y: 745 };
  const p1 = { x: 400, y: 690 };
  const p2 = { x: 525, y: 830 };
  const mt = 1 - Math.max(0, Math.min(1, pktT));
  const pktX = mt * mt * p0.x + 2 * mt * pktT * p1.x + pktT * pktT * p2.x;
  const pktY = mt * mt * p0.y + 2 * mt * pktT * p1.y + pktT * pktT * p2.y;

  // Video play bar animation on smartphone screen
  const playPct = interpolate(frame, [105, 290], [0.12, 0.88], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  // Latency badge count-down reveal (200ms -> 12ms feel)
  const latencyMs = Math.round(interpolate(frame, [110, 148], [200, 12], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));

  // Word-by-word caption highlight
  const capWords: { text: string; hi?: boolean; at: number }[] = [
    { text: 'Popular', at: 130 },
    { text: 'videos', at: 144 },
    { text: 'paas ki', hi: true, at: 158 },
    { text: 'dukaan', hi: true, at: 174 },
    { text: 'mein', at: 188 },
  ];

  // Concentric signal ripples radiating from Local Kirana -> Smartphone
  const ripples = [0, 1, 2, 3].map((idx) => {
    const start = 82 + idx * 20;
    const cycle = ((frame - start) % 80) / 80;
    const active = frame >= start;
    const r = 72 + cycle * 215;
    const opacity = active ? (1 - cycle) * 0.58 : 0;
    return { r, opacity, strokeW: 6 - cycle * 3 };
  });

  // Subtle smoke puffs rising from USA factory
  const puffs = [0, 1, 2].map((idx) => {
    const p = ((frame + idx * 28) % 84) / 84;
    return { cy: 618 - p * 54, cx: 196 + Math.sin(p * 4 + idx) * 6, r: 8 + p * 12, op: (1 - p) * 0.35 };
  });

  return (
    <AbsoluteFill
      style={{
        background: 'linear-gradient(168deg, #F8FBFF 0%, #EEF4FF 48%, #F4F9FF 100%)',
        fontFamily: FONT,
        overflow: 'hidden',
      }}
    >
      {/* Soft diffused daylight watercolor orbs */}
      <div
        style={{
          position: 'absolute',
          width: 680,
          height: 680,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(96,165,250,0.22) 0%, transparent 68%)',
          top: -80 + orbY,
          right: -180 + orbX,
          filter: 'blur(20px)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          width: 560,
          height: 560,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(251,191,36,0.20) 0%, transparent 70%)',
          top: 560 - orbY,
          left: -170 - orbX,
          filter: 'blur(22px)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          width: 520,
          height: 520,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(147,197,253,0.24) 0%, transparent 70%)',
          bottom: 240 + orbY,
          right: -100 - orbX,
          filter: 'blur(22px)',
        }}
      />

      {/* Top centered editorial headline (NO HUD bar, NO pills, NO progress segments) */}
      <div
        style={{
          position: 'absolute',
          top: 230,
          left: 60,
          right: 60,
          textAlign: 'center',
          opacity: headIn,
          transform: `translateY(${(1 - headIn) * 32}px)`,
        }}
      >
        <div
          style={{
            fontSize: 78,
            fontWeight: 900,
            lineHeight: 1.12,
            letterSpacing: '-0.03em',
            color: INK,
          }}
        >
          4K video <span style={{ color: BLUE }}>bina buffer</span>
          <br />
          kaise chalta hai?
        </div>
      </div>

      {/* Main isometric 2.5D animated vector scene */}
      <svg
        width="1080"
        height="1920"
        viewBox="0 0 1080 1920"
        style={{ position: 'absolute', inset: 0 }}
      >
        <defs>
          <linearGradient id="screenGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#1E3A8A" />
            <stop offset="55%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#F59E0B" />
          </linearGradient>
          <linearGradient id="phoneBody" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#E2E8F0" />
            <stop offset="100%" stopColor="#94A3B8" />
          </linearGradient>
          <linearGradient id="tileShadow" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(37,99,235,0.14)" />
            <stop offset="100%" stopColor="rgba(37,99,235,0.03)" />
          </linearGradient>
          <filter id="softDrop" x="-25%" y="-25%" width="150%" height="150%">
            <feDropShadow dx="0" dy="18" stdDeviation="16" floodColor="#1E3A8A" floodOpacity="0.14" />
          </filter>
        </defs>

        {/* Radiating concentric signal ripples from Local Kirana toward Smartphone */}
        <g>
          {ripples.map((rp, idx) => (
            <ellipse
              key={idx}
              cx={595}
              cy={1018}
              rx={rp.r * 1.15}
              ry={rp.r * 0.66}
              fill="none"
              stroke={SKY}
              strokeWidth={rp.strokeW}
              strokeOpacity={rp.opacity}
              transform="rotate(-18 595 1018)"
            />
          ))}
        </g>

        {/* Curved dashed arc: USA Factory -> Local Kirana */}
        <path
          d="M 250 745 Q 400 690 525 830"
          fill="none"
          stroke="#94A3B8"
          strokeWidth="5"
          strokeDasharray="10 12"
          strokeLinecap="round"
          pathLength={1}
          style={{
            strokeDashoffset: 1 - arcProgress,
            opacity: arcProgress > 0.02 ? 0.8 : 0,
          }}
        />

        {/* Animated data packet travelling from USA -> Kirana */}
        {showPkt && (
          <g transform={`translate(${pktX}, ${pktY})`}>
            <circle r="16" fill="#2563EB" opacity="0.20" />
            <circle r="8" fill="#2563EB" />
          </g>
        )}

        {/* --- 1. USA FACTORY (Isometric, muted pastel) --- */}
        <g
          transform={`translate(172, ${690 + floatFactory}) scale(${0.7 + 0.3 * factoryIn})`}
          opacity={factoryIn}
          filter="url(#softDrop)"
        >
          {/* Floating isometric base pad */}
          <polygon points="0,78 92,30 184,78 92,126" fill="#E8EEF7" stroke="#CBD5E1" strokeWidth="3" />
          <polygon points="0,78 92,126 92,138 0,90" fill="#CBD5E1" />
          <polygon points="92,126 184,78 184,90 92,138" fill="#B6C4D6" />

          {/* Main factory building */}
          <polygon points="28,60 92,28 148,56 84,88" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="2.5" />
          <polygon points="28,60 84,88 84,12 28,-16" fill="#E2E8F0" stroke="#94A3B8" strokeWidth="2.5" />
          <polygon points="84,88 148,56 148,-20 84,12" fill="#CBD5E1" stroke="#94A3B8" strokeWidth="2.5" />
          <polygon points="28,-16 92,-48 148,-20 84,12" fill="#F1F5F9" stroke="#94A3B8" strokeWidth="2.5" />

          {/* Smokestacks */}
          <rect x="64" y="-76" width="16" height="46" rx="4" fill="#CBD5E1" stroke="#94A3B8" strokeWidth="2" />
          <rect x="92" y="-66" width="16" height="42" rx="4" fill="#CBD5E1" stroke="#94A3B8" strokeWidth="2" />

          {/* Subtle windows */}
          {[0, 1, 2].map((r) => (
            <rect
              key={r}
              x={40 + r * 14}
              y={14 + r * 8}
              width="10"
              height="24"
              rx="2"
              fill="#94A3B8"
              opacity="0.45"
              transform={`skewY(26)`}
            />
          ))}
        </g>

        {/* Smoke puffs above USA factory */}
        <g opacity={factoryIn}>
          {puffs.map((pf, idx) => (
            <circle key={idx} cx={pf.cx + 22} cy={pf.cy} r={pf.r} fill="#CBD5E1" opacity={pf.op} />
          ))}
        </g>

        {/* Label: USA · 200ms */}
        <g opacity={factoryIn} transform={`translate(334, ${676 + floatFactory * 0.5})`}>
          <text fontSize="34" fontWeight="800" fill={INK} letterSpacing="-0.02em">
            USA · <tspan fill={MUTED}>200ms</tspan>
          </text>
        </g>

        {/* --- 2. LOCAL KIRANA = CDN (Hero isometric store) --- */}
        <g
          transform={`translate(435, ${892 + floatShop}) scale(${0.72 + 0.28 * shopIn})`}
          opacity={shopIn}
          filter="url(#softDrop)"
        >
          {/* Base pad */}
          <polygon points="0,98 135,28 270,98 135,168" fill="#E8F1FC" stroke="#93C5FD" strokeWidth="3.5" />
          <polygon points="0,98 135,168 135,182 0,112" fill="#BFDBFE" />
          <polygon points="135,168 270,98 270,112 135,182" fill="#93C5FD" />

          {/* Store walls */}
          <polygon points="48,92 135,136 135,34 48,-10" fill="#FFF7ED" stroke="#78350F" strokeWidth="3" strokeLinejoin="round" />
          <polygon points="135,136 222,92 222,-10 135,34" fill="#FFEDD5" stroke="#78350F" strokeWidth="3" strokeLinejoin="round" />

          {/* Flat cream roof */}
          <polygon points="40,-12 135,-60 230,-12 135,36" fill="#FED7AA" stroke="#78350F" strokeWidth="3" strokeLinejoin="round" />
          <polygon points="62,-14 135,-50 208,-14 135,22" fill="#FDE68A" stroke="#D97706" strokeWidth="2" />

          {/* Signboard crest */}
          <polygon points="145,-12 204,-42 204,-14 145,16" fill="#FDBA74" stroke="#78350F" strokeWidth="2.5" strokeLinejoin="round" />

          {/* Striped red-and-white awning (left front) */}
          {[0, 1, 2, 3].map((i) => {
            const x0 = 44 + i * 22;
            const y0 = 14 + i * 11;
            return (
              <polygon
                key={`la${i}`}
                points={`${x0},${y0} ${x0 + 22},${y0 + 11} ${x0 + 6},${y0 + 42} ${x0 - 16},${y0 + 31}`}
                fill={i % 2 === 0 ? '#EF4444' : '#FFFFFF'}
                stroke="#78350F"
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
            );
          })}

          {/* Striped red-and-white awning (right front) */}
          {[0, 1, 2, 3].map((i) => {
            const x0 = 140 + i * 22;
            const y0 = 54 - i * 11;
            return (
              <polygon
                key={`ra${i}`}
                points={`${x0},${y0} ${x0 + 22},${y0 - 11} ${x0 + 38},${y0 + 18} ${x0 + 16},${y0 + 29}`}
                fill={i % 2 === 0 ? '#EF4444' : '#FFFFFF'}
                stroke="#78350F"
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
            );
          })}

          {/* Warm glowing store windows / doorway */}
          <polygon points="62,98 98,116 98,66 62,48" fill="#BAE6FD" stroke="#78350F" strokeWidth="2.5" />
          <polygon points="154,126 196,105 196,60 154,81" fill="#FDE68A" stroke="#78350F" strokeWidth="2.5" />

          {/* Cute crates outside */}
          <polygon points="200,118 222,107 238,115 216,126" fill="#D97706" stroke="#78350F" strokeWidth="2" />
          <polygon points="200,118 216,126 216,142 200,134" fill="#B45309" stroke="#78350F" strokeWidth="2" />
          <polygon points="216,126 238,115 238,131 216,142" fill="#92400E" stroke="#78350F" strokeWidth="2" />
        </g>

        {/* Label: LOCAL KIRANA = CDN */}
        <g opacity={shopIn} transform={`translate(350, ${1142 + floatShop * 0.4})`}>
          <text textAnchor="middle" fontSize="34" fontWeight="900" fill={INK} letterSpacing="-0.01em">
            LOCAL KIRANA
          </text>
          <text textAnchor="middle" y="42" fontSize="36" fontWeight="900" fill={BLUE}>
            <tspan fill={INK}>= </tspan>CDN
          </text>
        </g>

        {/* --- 3. SMARTPHONE playing 4K (Isometric hero receiver) --- */}
        <g
          transform={`translate(776, ${1142 + floatPhone}) scale(${0.75 + 0.25 * phoneIn}) rotate(-28)`}
          opacity={phoneIn}
          filter="url(#softDrop)"
        >
          {/* Phone metallic chassis */}
          <rect x="-132" y="-110" width="264" height="440" rx="34" fill="url(#phoneBody)" stroke="#334155" strokeWidth="5" />
          {/* Phone white screen bezel */}
          <rect x="-116" y="-92" width="232" height="404" rx="22" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
          {/* Top speaker notch */}
          <rect x="-34" y="-76" width="68" height="10" rx="5" fill="#CBD5E1" />

          {/* Glowing 4K Video Player */}
          <rect x="-98" y="-44" width="196" height="132" rx="14" fill="url(#screenGrad)" />
          <text
            x="0"
            y="38"
            textAnchor="middle"
            fontSize="56"
            fontWeight="900"
            fill="#FFFFFF"
            letterSpacing="-0.02em"
          >
            4K ▶
          </text>

          {/* Animated playback scrub bar */}
          <rect x="-82" y="66" width="164" height="7" rx="4" fill="rgba(255,255,255,0.32)" />
          <rect x="-82" y="66" width={164 * playPct} height="7" rx="4" fill="#FFFFFF" />

          {/* Minimal UI skeleton lines below player */}
          <rect x="-98" y="108" width="156" height="14" rx="7" fill="#E2E8F0" />
          <rect x="-98" y="136" width="110" height="12" rx="6" fill="#F1F5F9" />
          <rect x="-98" y="166" width="196" height="62" rx="12" fill="#F8FAFC" stroke="#E2E8F0" strokeWidth="2" />
          <rect x="-98" y="244" width="196" height="44" rx="12" fill="#F8FAFC" stroke="#E2E8F0" strokeWidth="2" />
        </g>

        {/* Latency badge: 12ms */}
        <g opacity={phoneIn} transform={`translate(908, ${1472 + floatPhone * 0.4})`}>
          <text textAnchor="middle" fontSize="42" fontWeight="900" fill={BLUE} letterSpacing="-0.02em">
            {latencyMs}ms
          </text>
        </g>
      </svg>

      {/* Bottom centered kinetic caption (NO pill, NO box, clean empty safe zone beneath) */}
      <div
        style={{
          position: 'absolute',
          left: 70,
          right: 70,
          bottom: 295,
          textAlign: 'center',
          opacity: capIn,
          transform: `translateY(${(1 - capIn) * 20}px)`,
        }}
      >
        <div
          style={{
            fontSize: 54,
            fontWeight: 900,
            lineHeight: 1.22,
            letterSpacing: '-0.025em',
          }}
        >
          {capWords.map((w, idx) => {
            const on = frame >= w.at;
            return (
              <React.Fragment key={idx}>
                {idx > 0 && ' '}
                <span
                  style={{
                    color: w.hi ? (on ? BLUE : 'rgba(37,99,235,0.28)') : on ? INK : 'rgba(19,26,38,0.25)',
                    transition: 'color 120ms',
                  }}
                >
                  {w.text}
                </span>
              </React.Fragment>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};
