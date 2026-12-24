import React from 'react';
import { AbsoluteFill, Html5Audio, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { karaoke, leadOf, subIndexAt, words } from './timing.mjs';
import type { Accent, StoryBeat, StoryDeck, StoryVisual } from './deck';

const INK = '#131A26';
const MUTED = '#64748B';
const FONT = 'Inter, "Noto Sans Devanagari", "Segoe UI", system-ui, -apple-system, "Noto Color Emoji", sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';

export const ACCENT_COLORS: Record<Accent, { main: string; soft: string; border: string; pillBg: string }> = {
  blue: { main: '#2563EB', soft: 'rgba(37,99,235,0.12)', border: 'rgba(37,99,235,0.28)', pillBg: '#EFF6FF' },
  emerald: { main: '#059669', soft: 'rgba(5,150,105,0.12)', border: 'rgba(5,150,105,0.28)', pillBg: '#ECFDF5' },
  coral: { main: '#E11D48', soft: 'rgba(225,29,72,0.12)', border: 'rgba(225,29,72,0.28)', pillBg: '#FFF1F2' },
  amber: { main: '#D97706', soft: 'rgba(217,119,6,0.14)', border: 'rgba(217,119,6,0.32)', pillBg: '#FFFBEB' },
  violet: { main: '#7C3AED', soft: 'rgba(124,58,237,0.12)', border: 'rgba(124,58,237,0.28)', pillBg: '#F5F3FF' },
};

const THEME_BG: Record<string, string> = {
  'sky-grid': 'linear-gradient(168deg, #F8FBFF 0%, #EEF4FF 48%, #F4F9FF 100%)',
  'midnight-pro': 'linear-gradient(168deg, #070B16 0%, #0D162C 52%, #080E1E 100%)',
  'cream-grid': 'linear-gradient(168deg, #FDFBF7 0%, #F7F0E3 50%, #FCF9F2 100%)',
  'mint-grid': 'linear-gradient(168deg, #F4FCF8 0%, #E7F7EF 50%, #F5FCF9 100%)',
};

function hashStr(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function beatEntrance(bi: number, seed: number, pop: number) {
  if (bi === 0) return { headTransform: 'none', sceneTransform: 'none' };
  const mode = (seed + bi) % 5;
  const inv = 1 - pop;
  if (mode === 1) return { headTransform: `translateX(${-inv * 90}px)`, sceneTransform: `translateX(${inv * 110}px) scale(${0.92 + 0.08 * pop})` };
  if (mode === 2) return { headTransform: `translateX(${inv * 90}px)`, sceneTransform: `translateX(${-inv * 110}px) scale(${0.92 + 0.08 * pop})` };
  if (mode === 3) return { headTransform: `scale(${1 + inv * 0.14})`, sceneTransform: `scale(${1.14 - 0.14 * pop})` };
  if (mode === 4) return { headTransform: `translateY(${inv * 24}px) rotate(${-inv * 2.2}deg)`, sceneTransform: `scale(${0.9 + 0.1 * pop}) rotate(${inv * 2.5}deg)` };
  return { headTransform: `translateY(${inv * 32}px)`, sceneTransform: `scale(${0.88 + 0.12 * pop}) translateY(${inv * 22}px)` };
}

function highlightSpan(text: string, hi: string | undefined, color: string) {
  if (!hi || !hi.trim()) return text;
  const idx = text.toLowerCase().indexOf(hi.toLowerCase());
  if (idx < 0) return text;
  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + hi.length);
  const after = text.slice(idx + hi.length);
  return (
    <>
      {before}
      <span style={{ color }}>{match}</span>
      {after}
    </>
  );
}

const SparkleBurst: React.FC<{ local: number; color: string; cx?: number; cy?: number }> = ({
  local,
  color,
  cx = 540,
  cy = 440,
}) => {
  const p = Math.min(1, local / 26);
  const op = Math.max(0, 1 - p);
  if (op <= 0.01) return null;
  const rays = [
    { ang: -165, len: 68 },
    { ang: -142, len: 48 },
    { ang: -20, len: 64 },
    { ang: -38, len: 44 },
    { ang: 162, len: 54 },
    { ang: 18, len: 58 },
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
            cy={940 + Math.sin(ang) * dist * 0.72}
            r={10 * (1 - p * 0.6)}
            fill={i % 2 === 0 ? color : '#34D399'}
            opacity={op * 0.68}
          />
        );
      })}
    </svg>
  );
};

/* ---------- 8 Dynamic Visual Scene Renderers (Centered around y = 920) ---------- */
const HeroScene: React.FC<{ v: StoryVisual; color: string; bg: string; local: number; fps: number; pulse?: boolean; ink?: string }> = ({
  v,
  color,
  bg,
  local,
  fps,
  pulse = true,
  ink = INK,
}) => {
  const s = spring({ frame: local, fps, config: { damping: 11, stiffness: 130 } });
  const float = Math.sin(local / 15) * 9;
  const rip = (local * 3.4) % 98;
  const cy = 910;
  const r = 172;
  const hasCounter = typeof v.metricTo === 'number' && v.metricTo > 0;
  const countVal = hasCounter
    ? Math.round(interpolate(local, [4, 34], [v.metricFrom ?? 0, v.metricTo!], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }))
    : null;
  return (
    <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0 }}>
      <defs>
        <filter id="hdrop" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="22" stdDeviation="20" floodColor="#1E3A8A" floodOpacity="0.16" />
        </filter>
      </defs>
      {pulse && (
        <>
          <circle cx={540} cy={cy + float} r={r + rip} fill="none" stroke={color} strokeWidth="7" opacity={Math.max(0, 1 - rip / 98) * 0.52} />
          <circle cx={540} cy={cy + float} r={r + ((rip + 48) % 98)} fill="none" stroke={color} strokeWidth="5" opacity={Math.max(0, 1 - ((rip + 48) % 98) / 98) * 0.35} />
        </>
      )}
      <g transform={`translate(540, ${cy + float}) scale(${0.7 + 0.3 * s})`} filter="url(#hdrop)">
        <circle r={r} fill={bg} stroke={color} strokeWidth="10" />
        <text textAnchor="middle" y={r * 0.28} fontSize={r * 0.88}>
          {v.emoji}
        </text>
      </g>
      {countVal !== null ? (
        <text x={540} y={cy + r + 96 + float * 0.4} textAnchor="middle" fontSize="64" fontWeight="900" fill={color} fontFamily={MONO}>
          {v.metricPrefix || ''}
          {countVal.toLocaleString('en-US')}
          {v.metricUnit || ''}
        </text>
      ) : (
        <text x={540} y={cy + r + 92 + float * 0.4} textAnchor="middle" fontSize="52" fontWeight="900" fill={ink} letterSpacing="-0.02em">
          {v.label}
        </text>
      )}
      {(countVal !== null ? v.label : v.sub) && (
        <text x={540} y={cy + r + 150 + float * 0.4} textAnchor="middle" fontSize="32" fontWeight="800" fill={color} letterSpacing="0.04em">
          {countVal !== null ? v.label : v.sub}
        </text>
      )}
    </svg>
  );
};

const SplitScene: React.FC<{ v: StoryVisual; color: string; bg: string; local: number; fps: number; ink?: string; muted?: string }> = ({
  v,
  color,
  bg,
  local,
  fps,
  ink = INK,
  muted = MUTED,
}) => {
  const s1 = spring({ frame: local, fps, config: { damping: 12, stiffness: 130 } });
  const s2 = spring({ frame: Math.max(0, local - 10), fps, config: { damping: 12, stiffness: 130 } });
  const float = Math.sin(local / 16) * 7;
  return (
    <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0 }}>
      <defs>
        <filter id="sdrop" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="18" stdDeviation="16" floodColor="#1E3A8A" floodOpacity="0.14" />
        </filter>
      </defs>
      <g transform={`translate(285, ${890 + float}) scale(${0.75 + 0.25 * s1})`} opacity={s1} filter="url(#sdrop)">
        <circle r="134" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="8" />
        <text textAnchor="middle" y="34" fontSize="104">
          {v.leftEmoji || v.emoji}
        </text>
        <text textAnchor="middle" y="198" fontSize="34" fontWeight="900" fill={ink}>
          {v.leftLabel || 'BEFORE'}
        </text>
        {v.leftSub && (
          <text textAnchor="middle" y="242" fontSize="24" fontWeight="700" fill={muted}>
            {v.leftSub}
          </text>
        )}
      </g>

      <text x="540" y="914" textAnchor="middle" fontSize="72" fontWeight="900" fill={color} opacity={s2}>
        →
      </text>

      <g transform={`translate(795, ${890 - float}) scale(${0.75 + 0.25 * s2})`} opacity={s2} filter="url(#sdrop)">
        <circle r="134" fill={bg} stroke={color} strokeWidth="9" />
        <text textAnchor="middle" y="34" fontSize="104">
          {v.rightEmoji || '✅'}
        </text>
        <text textAnchor="middle" y="198" fontSize="34" fontWeight="900" fill={ink}>
          {v.rightLabel || v.label}
        </text>
        {(v.rightSub || v.sub) && (
          <text textAnchor="middle" y="242" fontSize="24" fontWeight="800" fill={color}>
            {v.rightSub || v.sub}
          </text>
        )}
      </g>

      <g transform="translate(540, 1230)" opacity={s2}>
        <rect x="-270" y="-38" width="540" height="72" rx="36" fill="#0F172A" />
        <text textAnchor="middle" y="10" fontSize="30" fontWeight="800" fill="#FFFFFF" letterSpacing="0.03em">
          {v.label}
        </text>
      </g>
    </svg>
  );
};

const FlowScene: React.FC<{ v: StoryVisual; color: string; bg: string; local: number; fps: number; ink?: string; muted?: string }> = ({
  v,
  color,
  bg,
  local,
  fps,
  ink = INK,
  muted = MUTED,
}) => {
  const p = (local % 72) / 72;
  const sx = 230 + p * 610;
  const sy = 910 + Math.sin(p * Math.PI * 2) * -105;
  const s = spring({ frame: local, fps, config: { damping: 12, stiffness: 125 } });
  const particles = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
    const pp = Math.max(0, p - i * 0.06);
    const px = 230 + pp * 610;
    const py = 910 + Math.sin(pp * Math.PI * 2) * -105 + Math.sin(i * 4.2 + local / 8) * (14 + i * 4);
    return { px, py, r: Math.max(4, 13 - i), op: pp > 0 ? Math.max(0, 0.85 - i * 0.1) : 0 };
  });
  return (
    <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0 }}>
      <defs>
        <filter id="glowF" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="10" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <path d="M 210 910 C 380 715, 560 1105, 860 910" fill="none" stroke="#CBD5E1" strokeWidth="40" strokeLinecap="round" />
      <path
        d="M 210 910 C 380 715, 560 1105, 860 910"
        fill="none"
        stroke={color}
        strokeWidth="14"
        strokeLinecap="round"
        pathLength={1}
        style={{ strokeDasharray: 1, strokeDashoffset: 1 - p }}
        filter="url(#glowF)"
      />
      {particles.map((pt, i) => (
        <circle key={i} cx={pt.px} cy={pt.py} r={pt.r} fill={color} opacity={pt.op} />
      ))}
      {[0, 1].map((i) => {
        const rp = ((local * 2.4 + i * 35) % 70) / 70;
        return <ellipse key={i} cx="865" cy="942" rx={36 + rp * 74} ry={18 + rp * 34} fill="none" stroke={color} strokeWidth="6" opacity={(1 - rp) * 0.72} />;
      })}
      <circle cx={200} cy={910} r="72" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="7" opacity={s} />
      <text x={200} y={934} textAnchor="middle" fontSize="64">
        {v.leftEmoji || v.emoji}
      </text>
      <text x={200} y={1026} textAnchor="middle" fontSize="28" fontWeight="800" fill={ink}>
        {v.leftLabel || 'SOURCE'}
      </text>
      <circle cx={sx} cy={sy} r="46" fill={color} stroke="#FFF" strokeWidth="7" />
      <text x={sx} y={sy + 16} textAnchor="middle" fontSize="42">
        {v.emoji}
      </text>
      <circle cx={865} cy={910} r="72" fill={bg} stroke={color} strokeWidth="7" opacity={s} />
      <text x={865} y={934} textAnchor="middle" fontSize="64">
        {v.rightEmoji || '📱'}
      </text>
      <text x={865} y={1026} textAnchor="middle" fontSize="28" fontWeight="800" fill={ink}>
        {v.rightLabel || 'YOU'}
      </text>
      <text x="540" y="1175" textAnchor="middle" fontSize="44" fontWeight="900" fill={color}>
        {v.label}
      </text>
      {v.sub && (
        <text x="540" y="1226" textAnchor="middle" fontSize="30" fontWeight="700" fill={muted}>
          {v.sub}
        </text>
      )}
    </svg>
  );
};

const MeterScene: React.FC<{ v: StoryVisual; color: string; bg: string; local: number; fps: number }> = ({ v, color, bg, local, fps }) => {
  const s = spring({ frame: local, fps, config: { damping: 14, stiffness: 120 } });
  const pctTarget = Math.max(5, Math.min(100, v.pct ?? 88));
  const fillPct = interpolate(local, [4, 36], [8, pctTarget], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const from = v.metricFrom ?? 0;
  const to = v.metricTo ?? pctTarget;
  const val = Math.round(interpolate(local, [4, 36], [from, to], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));
  return (
    <div style={{ position: 'absolute', left: 90, right: 90, top: 690, transform: `scale(${0.92 + 0.08 * s})`, opacity: s }}>
      <div
        style={{
          background: 'rgba(255,255,255,0.96)',
          border: '2px solid rgba(19,26,38,0.08)',
          borderRadius: 34,
          padding: '44px 44px 46px',
          boxShadow: '0 24px 60px rgba(30,58,138,0.12)',
          textAlign: 'center',
        }}
      >
        <div style={{ fontSize: 78, marginBottom: 8 }}>{v.emoji}</div>
        <div style={{ fontSize: 96, fontWeight: 900, fontFamily: MONO, color, letterSpacing: '-0.03em', lineHeight: 1.05 }}>
          {v.metricPrefix || ''}
          {val.toLocaleString('en-US')}
          {v.metricUnit ?? '%'}
        </div>
        <div style={{ fontSize: 36, fontWeight: 900, color: INK, marginTop: 14 }}>{v.label}</div>
        <div style={{ marginTop: 28, height: 34, borderRadius: 999, background: '#E2E8F0', overflow: 'hidden', padding: 4 }}>
          <div style={{ width: `${fillPct}%`, height: '100%', borderRadius: 999, background: color, boxShadow: `0 0 16px ${color}80` }} />
        </div>
        {v.sub && (
          <div style={{ marginTop: 22, display: 'inline-block', padding: '10px 22px', borderRadius: 999, background: bg, color, fontWeight: 800, fontSize: 26 }}>
            {v.sub}
          </div>
        )}
      </div>
    </div>
  );
};

const QueueScene: React.FC<{ v: StoryVisual; color: string; bg: string; local: number; fps: number; ink?: string }> = ({
  v,
  color,
  bg,
  local,
  fps,
  ink = INK,
}) => {
  const s = spring({ frame: local, fps, config: { damping: 13, stiffness: 120 } });
  const hasTimer = typeof v.timerSec === 'number' && v.timerSec > 0;
  const rem = hasTimer ? Math.max(1, v.timerSec! - Math.floor(local / 4)) : 0;
  const mm = String(Math.floor(rem / 60)).padStart(2, '0');
  const ss = String(rem % 60).padStart(2, '0');
  return (
    <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0 }}>
      {[0, 1, 2, 3, 4].map((i) => {
        const active = i === 4;
        const dy = Math.sin(local / 14 + i * 0.9) * 10;
        const x = 200 + i * 170;
        return (
          <g key={i} transform={`translate(${x}, ${860 + dy}) scale(${0.75 + 0.25 * s})`}>
            <circle r="62" fill={active ? color : '#FFFFFF'} stroke={active ? color : '#CBD5E1'} strokeWidth="7" />
            <text textAnchor="middle" y="22" fontSize="56">
              {i === 4 ? v.emoji : v.leftEmoji || '👤'}
            </text>
          </g>
        );
      })}
      {hasTimer ? (
        <g transform="translate(540, 1065)">
          <rect x="-150" y="-44" width="300" height="84" rx="22" fill={bg} stroke={color} strokeWidth="5" />
          <text textAnchor="middle" y="14" fontSize="54" fontWeight="900" fontFamily={MONO} fill={color}>
            ⏳ {mm}:{ss}
          </text>
        </g>
      ) : null}
      <text x="540" y={hasTimer ? 1185 : 1070} textAnchor="middle" fontSize="48" fontWeight="900" fill={ink}>
        {v.label}
      </text>
      {v.sub && (
        <text x="540" y={hasTimer ? 1236 : 1126} textAnchor="middle" fontSize="32" fontWeight="800" fill={color}>
          {v.sub}
        </text>
      )}
    </svg>
  );
};

const CardsScene: React.FC<{ v: StoryVisual; color: string; bg: string; local: number; fps: number }> = ({ v, color, bg, local, fps }) => {
  const items = v.items?.length
    ? v.items
    : [
        { tag: 'STEP 01', title: v.label, detail: v.sub || 'Verified execution', tone: 'blue' as const },
        { tag: 'STEP 02', title: v.rightLabel || 'Instant Result', detail: v.rightSub || 'Zero manual lag', tone: 'emerald' as const },
      ];
  return (
    <div style={{ position: 'absolute', left: 76, right: 76, top: 660, display: 'flex', flexDirection: 'column', gap: 22 }}>
      {items.map((it, idx) => {
        const enter = spring({ frame: Math.max(0, local - idx * 14), fps, config: { damping: 14, stiffness: 130 } });
        const tone = it.tone === 'coral' ? ACCENT_COLORS.coral : it.tone === 'emerald' ? ACCENT_COLORS.emerald : it.tone === 'amber' ? ACCENT_COLORS.amber : ACCENT_COLORS.blue;
        return (
          <div
            key={idx}
            style={{
              opacity: enter,
              transform: `translateY(${(1 - enter) * 28}px)`,
              background: '#FFFFFF',
              border: `2px solid ${idx === items.length - 1 ? tone.border : 'rgba(19,26,38,0.08)'}`,
              borderRadius: 28,
              padding: '26px 30px',
              boxShadow: '0 16px 40px rgba(30,58,138,0.09)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 18,
            }}
          >
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: 'inline-block', padding: '6px 14px', borderRadius: 999, background: tone.pillBg, color: tone.main, fontFamily: MONO, fontWeight: 800, fontSize: 20, letterSpacing: '0.06em' }}>
                {it.tag}
              </div>
              <div style={{ fontSize: 34, fontWeight: 900, color: INK, marginTop: 10, lineHeight: 1.15 }}>{it.title}</div>
              <div style={{ fontSize: 25, fontWeight: 600, color: MUTED, marginTop: 6 }}>{it.detail}</div>
            </div>
            <div style={{ width: 64, height: 64, borderRadius: 20, background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 34, border: `2px solid ${color}33`, flexShrink: 0 }}>
              {idx === 0 ? v.emoji : idx === items.length - 1 ? v.rightEmoji || '✓' : '⚡'}
            </div>
          </div>
        );
      })}
    </div>
  );
};

const AlertScene: React.FC<{ v: StoryVisual; color: string; bg: string; local: number; fps: number }> = ({ v, color, bg, local, fps }) => {
  const s = spring({ frame: local, fps, config: { damping: 12, stiffness: 135 } });
  const pulse = 0.65 + 0.35 * Math.sin(local / 6);
  return (
    <div style={{ position: 'absolute', left: 96, right: 96, top: 670, opacity: s, transform: `scale(${0.9 + 0.1 * s})` }}>
      <div
        style={{
          background: '#0F172A',
          borderRadius: 34,
          padding: '42px 40px',
          boxShadow: '0 28px 64px rgba(15,23,42,0.28)',
          border: `3px solid ${color}`,
          textAlign: 'center',
        }}
      >
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 12, padding: '8px 20px', borderRadius: 999, background: bg, color, fontWeight: 900, fontFamily: MONO, fontSize: 22 }}>
          <span style={{ width: 12, height: 12, borderRadius: '50%', background: color, opacity: pulse }} />
          {v.leftLabel || 'LIVE STATUS'}
        </div>
        <div style={{ fontSize: 96, marginTop: 22 }}>{v.emoji}</div>
        <div style={{ fontSize: 48, fontWeight: 900, color: '#FFFFFF', marginTop: 10 }}>{v.label}</div>
        {v.sub && <div style={{ fontSize: 28, fontWeight: 700, color: '#94A3B8', marginTop: 10 }}>{v.sub}</div>}
      </div>
    </div>
  );
};

const VerdictScene: React.FC<{ v: StoryVisual; color: string; bg: string; local: number; fps: number }> = ({ v, color, bg, local, fps }) => {
  const s = spring({ frame: local, fps, config: { damping: 11, stiffness: 135 } });
  const glow = 0.5 + 0.5 * Math.sin(local / 8);
  return (
    <div style={{ position: 'absolute', left: 86, right: 86, top: 670, opacity: s, transform: `scale(${0.88 + 0.12 * s})` }}>
      <div
        style={{
          background: '#FFFFFF',
          borderRadius: 36,
          padding: '46px 40px',
          border: `4px solid ${color}`,
          boxShadow: `0 22px 60px ${color}${Math.round(28 + glow * 26).toString(16).padStart(2, '0')}`,
          textAlign: 'center',
        }}
      >
        <div style={{ width: 150, height: 150, borderRadius: '50%', background: bg, border: `6px solid ${color}`, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 82 }}>
          {v.emoji}
        </div>
        <div style={{ fontSize: 50, fontWeight: 900, color: INK, marginTop: 26, letterSpacing: '-0.02em' }}>{v.label}</div>
        {v.sub && (
          <div style={{ marginTop: 16, display: 'inline-block', padding: '10px 26px', borderRadius: 999, background: '#0F172A', color: '#FFFFFF', fontSize: 28, fontWeight: 800, fontFamily: MONO }}>
            {v.sub}
          </div>
        )}
      </div>
    </div>
  );
};

function renderVisual(v: StoryVisual, accent: Accent, local: number, fps: number, ink = INK, muted = MUTED) {
  const { main, pillBg } = ACCENT_COLORS[accent] || ACCENT_COLORS.blue;
  switch (v.kind) {
    case 'split':
      return <SplitScene v={v} color={main} bg={pillBg} local={local} fps={fps} ink={ink} muted={muted} />;
    case 'flow':
      return <FlowScene v={v} color={main} bg={pillBg} local={local} fps={fps} ink={ink} muted={muted} />;
    case 'meter':
      return <MeterScene v={v} color={main} bg={pillBg} local={local} fps={fps} />;
    case 'queue':
      return <QueueScene v={v} color={main} bg={pillBg} local={local} fps={fps} ink={ink} />;
    case 'cards':
      return <CardsScene v={v} color={main} bg={pillBg} local={local} fps={fps} />;
    case 'alert':
      return <AlertScene v={v} color={main} bg={pillBg} local={local} fps={fps} />;
    case 'verdict':
      return <VerdictScene v={v} color={main} bg={pillBg} local={local} fps={fps} />;
    case 'hero':
    default:
      return <HeroScene v={v} color={main} bg={pillBg} local={local} fps={fps} ink={ink} />;
  }
}

export type StoryVoiceLines = Record<string, { lines: number[][] }> | null;
export type StoryReelProps = { deck: StoryDeck; voice?: StoryVoiceLines };

export const StoryReel: React.FC<StoryReelProps> = ({ deck, voice = null }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / fps;

  const plan = React.useMemo(() => {
    let acc = 0;
    return deck.beats.map((b: StoryBeat, idx: number) => {
      const key = `b${idx}`;
      const lead = leadOf(key);
      const vb = b.voice ?? voice?.[key];
      const wins = karaoke(b.subs, b.duration, vb, lead);
      const start = acc;
      acc += b.duration;
      return { b, start, wins };
    });
  }, [deck, voice]);

  let bi = plan.findIndex((x) => t < x.start + x.b.duration);
  if (bi < 0) bi = plan.length - 1;
  const cur = plan[bi];
  const lt = Math.max(0, t - cur.start);
  const local = Math.round(lt * fps);
  const beatFrames = Math.max(1, Math.round(cur.b.duration * fps));

  // Frame 0 hard-cut so Shorts feed thumbnails & first 0.5s never show an empty fade-in!
  const pop = bi === 0 ? 1 : spring({ frame: local, fps, config: { damping: 13, stiffness: 145 } });
  const fadeOut =
    bi === plan.length - 1
      ? 1
      : interpolate(local, [beatFrames - 6, beatFrames], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  const ox = Math.sin(frame / 60) * 18;
  const oy = Math.cos(frame / 54) * 14;
  const accentStyle = ACCENT_COLORS[cur.b.accent] || ACCENT_COLORS.blue;

  const si = subIndexAt(cur.wins, lt);
  const win = cur.wins[si];
  const subHi = (cur.b.subHi || cur.b.hi || '').toLowerCase();
  const subParts = words(cur.b.subs[si] || '');

  const isDark = deck.theme === 'midnight-pro';
  const themeInk = isDark ? '#F8FAFC' : INK;
  const themeMuted = isDark ? '#94A3B8' : MUTED;
  const themeCaptionUnlit = isDark ? 'rgba(248,250,252,0.28)' : 'rgba(19,26,38,0.28)';
  const gridLine = isDark ? 'rgba(56,189,248,0.08)' : 'rgba(37,99,235,0.055)';
  const bg = THEME_BG[deck.theme || 'sky-grid'] || THEME_BG['sky-grid'];
  const seed = React.useMemo(() => hashStr(deck.id || 'reel'), [deck.id]);
  const motion = beatEntrance(bi, seed, pop);

  return (
    <AbsoluteFill style={{ background: bg, fontFamily: FONT, overflow: 'hidden' }}>
      {/* @opskitAI / Midnight blueprint grid backdrop with subtle camera drift */}
      <div
        style={{
          position: 'absolute',
          inset: -48,
          backgroundImage: `linear-gradient(${gridLine} 1px, transparent 1px), linear-gradient(90deg, ${gridLine} 1px, transparent 1px)`,
          backgroundSize: '48px 48px',
          transform: `translate(${(ox * 0.4).toFixed(1)}px, ${(oy * 0.4).toFixed(1)}px)`,
          pointerEvents: 'none',
        }}
      />
      {/* Shifting watercolor / neon orbs */}
      <div
        style={{
          position: 'absolute',
          width: 720,
          height: 720,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${accentStyle.main}${isDark ? '38' : '26'} 0%, transparent 68%)`,
          top: -90 + oy,
          right: -190 + ox,
          filter: 'blur(26px)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          width: 580,
          height: 580,
          borderRadius: '50%',
          background: isDark
            ? 'radial-gradient(circle, rgba(56,189,248,0.18) 0%, transparent 70%)'
            : 'radial-gradient(circle, rgba(251,191,36,0.18) 0%, transparent 70%)',
          top: 620 - oy,
          left: -180 - ox,
          filter: 'blur(26px)',
        }}
      />

      {/* Subtle top brand micro-strip (inside top safe zone) */}
      <div
        style={{
          position: 'absolute',
          top: 108,
          left: 64,
          right: 64,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontFamily: MONO,
          fontSize: 22,
          fontWeight: 700,
          letterSpacing: '0.08em',
          color: themeMuted,
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <span style={{ width: 12, height: 12, borderRadius: '50%', background: accentStyle.main }} />
          {cur.b.badge}
        </span>
        <span style={{ color: accentStyle.main }}>{deck.channelHandle || '@TechDecoded30s'}</span>
      </div>

      {/* Giant 2-line editorial headline */}
      <div
        style={{
          position: 'absolute',
          top: 196,
          left: 56,
          right: 56,
          textAlign: 'center',
          opacity: pop * fadeOut,
          transform: motion.headTransform,
        }}
      >
        <div style={{ fontSize: 66, fontWeight: 900, lineHeight: 1.14, letterSpacing: '-0.03em', color: themeInk }}>
          {highlightSpan(cur.b.headlineTop, cur.b.hi, accentStyle.main)}
          <br />
          {highlightSpan(cur.b.headlineBottom, cur.b.hi, accentStyle.main)}
        </div>
      </div>

      {/* Sparkle rays on every beat change */}
      <SparkleBurst local={local} color={accentStyle.main} />

      {/* Main animated visual centerpiece */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          opacity: pop * fadeOut,
          transform: motion.sceneTransform,
        }}
      >
        {renderVisual(cur.b.visual, cur.b.accent, local, fps, themeInk, themeMuted)}
      </div>

      {/* Kinetic word-by-word karaoke caption (clears mobile Shorts UI) */}
      <div
        style={{
          position: 'absolute',
          left: 64,
          right: 136,
          bottom: 380,
          textAlign: 'center',
          opacity: fadeOut,
        }}
      >
        <div style={{ fontSize: 48, fontWeight: 900, lineHeight: 1.24, letterSpacing: '-0.025em' }}>
          {win.words.map((w: { w: string; at: number }, wi: number) => {
            const on = lt >= w.at;
            const raw = subParts[wi] || w.w;
            const isHi = subHi && subHi.includes(raw.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''));
            return (
              <React.Fragment key={wi}>
                {wi > 0 && ' '}
                <span
                  style={{
                    color: isHi
                      ? on
                        ? accentStyle.main
                        : `${accentStyle.main}59`
                      : on
                      ? themeInk
                      : themeCaptionUnlit,
                  }}
                >
                  {raw}
                </span>
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Progress hairline at top edge of safe zone */}
      <div style={{ position: 'absolute', top: 82, left: 64, right: 64, height: 6, borderRadius: 3, background: isDark ? 'rgba(248,250,252,0.14)' : 'rgba(19,26,38,0.08)', overflow: 'hidden' }}>
        <div style={{ width: `${Math.min(100, (frame / Math.max(1, durationInFrames)) * 100)}%`, height: '100%', background: accentStyle.main }} />
      </div>

      <Html5Audio src={staticFile(`audio/${deck.id}.wav`)} />
    </AbsoluteFill>
  );
};
