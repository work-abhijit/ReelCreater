import React from 'react';
import { AbsoluteFill, Img, staticFile } from 'remotion';
import { ACCENT_COLORS } from './StoryReel';
import type { Accent } from './deck';

const FONT = 'Inter, "Noto Sans Devanagari", "Segoe UI", system-ui, -apple-system, "Noto Color Emoji", sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';

const BRIGHT_ACCENTS: Record<Accent, { main: string; glow: string; badgeText: string; gradEnd: string }> = {
  blue: { main: '#38BDF8', glow: 'rgba(56,189,248,0.42)', badgeText: '#082F49', gradEnd: '#0F294A' },
  emerald: { main: '#34D399', glow: 'rgba(52,211,153,0.42)', badgeText: '#022C22', gradEnd: '#0A3024' },
  coral: { main: '#FB7185', glow: 'rgba(251,113,133,0.45)', badgeText: '#4C0519', gradEnd: '#3B0A1B' },
  amber: { main: '#FBBF24', glow: 'rgba(251,191,36,0.45)', badgeText: '#451A03', gradEnd: '#382107' },
  violet: { main: '#A78BFA', glow: 'rgba(167,139,250,0.45)', badgeText: '#2E1065', gradEnd: '#24134A' },
};

function hashStr(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export type ThumbnailProps = {
  kicker: string;
  headline: string;
  highlight?: string;
  stat: string;
  emoji: string;
  accent?: Accent;
  handle?: string;
  sceneImage?: string;
};

export const StoryThumbnail: React.FC<ThumbnailProps> = ({
  kicker,
  headline,
  highlight = '',
  stat,
  emoji,
  accent = 'blue',
  handle = '@TechDecoded30s',
  sceneImage = '',
}) => {
  const pal = ACCENT_COLORS[accent] || ACCENT_COLORS.blue;
  const neon = BRIGHT_ACCENTS[accent] || BRIGHT_ACCENTS.blue;
  const variant = hashStr(`${kicker}:${headline}`) % 4;

  const renderHeadline = (hiColor: string, pillHighlight = false) => {
    let target = (highlight || '').trim();
    if (!target || headline.toLowerCase().indexOf(target.toLowerCase()) < 0) {
      const toks = headline.replace(/[?!.,]+$/g, '').split(/\s+/).filter(Boolean);
      target = toks.find((w) => /\d/.test(w)) || toks[toks.length - 1] || '';
    }
    const idx = target ? headline.toLowerCase().indexOf(target.toLowerCase()) : -1;
    if (idx < 0) return headline;
    const before = headline.slice(0, idx);
    const match = headline.slice(idx, idx + target.length);
    const after = headline.slice(idx + target.length);
    return (
      <>
        {before}
        {pillHighlight ? (
          <span
            style={{
              display: 'inline-block',
              padding: '2px 22px 6px',
              borderRadius: 20,
              background: hiColor,
              color: '#090D16',
              boxShadow: `0 10px 30px ${neon.glow}`,
            }}
          >
            {match}
          </span>
        ) : (
          <span style={{ color: hiColor, textShadow: `0 8px 34px ${neon.glow}` }}>{match}</span>
        )}
        {after}
      </>
    );
  };

  if (sceneImage) {
    return (
      <AbsoluteFill style={{ background: '#070912', fontFamily: FONT, overflow: 'hidden' }}>
        <Img src={staticFile(sceneImage)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        <AbsoluteFill
          style={{
            background: 'linear-gradient(180deg, rgba(0,0,0,0.68) 0%, rgba(0,0,0,0.12) 34%, rgba(0,0,0,0.18) 64%, rgba(0,0,0,0.88) 100%)',
          }}
        />
        <div style={{ position: 'absolute', top: 130, left: 48, right: 48, textAlign: 'center' }}>
          <div
            style={{
              display: 'inline-block',
              padding: '12px 34px',
              borderRadius: 14,
              background: '#DC2626',
              border: '5px solid #FFFFFF',
              color: '#FFFFFF',
              fontSize: 34,
              fontWeight: 900,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              transform: 'rotate(-1.8deg)',
              boxShadow: '0 14px 34px rgba(0,0,0,0.75)',
            }}
          >
            {kicker}
          </div>
          <div
            style={{
              marginTop: 22,
              fontSize: 88,
              fontWeight: 900,
              lineHeight: 1.05,
              color: '#FFFFFF',
              textTransform: 'uppercase',
              paintOrder: 'stroke fill',
              WebkitTextStroke: '14px #000000',
              textShadow: '0 12px 32px rgba(0,0,0,0.95)',
            }}
          >
            {headline}
          </div>
        </div>
        <div style={{ position: 'absolute', bottom: 200, left: 48, right: 48, textAlign: 'center' }}>
          <div
            style={{
              display: 'inline-block',
              padding: '16px 42px',
              borderRadius: 18,
              background: '#FACC15',
              color: '#090D16',
              border: '6px solid #090D16',
              fontSize: 54,
              fontWeight: 900,
              letterSpacing: '0.03em',
              transform: 'rotate(-2deg)',
              boxShadow: '0 18px 42px rgba(0,0,0,0.85)',
            }}
          >
            {stat}
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  // Layout 0: Dark Spotlight + Shockwave Ring + Tilted Stat Stamp
  // Layout 1: Split Shock (Diagonal Contrast + Bold Arrow)
  // Layout 2: Alert Stamp (Top Breaking Tape + High-Contrast Card)
  // Layout 3: Neon Gradient Spotlight + Watch CTA
  const isSplit = variant === 1;
  const isAlert = variant === 2;
  const isNeon = variant === 3;

  return (
    <AbsoluteFill
      style={{
        background: isNeon
          ? `linear-gradient(158deg, #070B16 0%, ${neon.gradEnd} 58%, #090D18 100%)`
          : 'linear-gradient(168deg, #070B16 0%, #0E172A 55%, #090D18 100%)',
        fontFamily: FONT,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '160px 58px',
      }}
    >
      {/* Subtle dark blueprint grid */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: `linear-gradient(${neon.main}14 1px, transparent 1px), linear-gradient(90deg, ${neon.main}14 1px, transparent 1px)`,
          backgroundSize: '46px 46px',
        }}
      />

      {/* Diagonal vibrant slash for split-shock variant */}
      {isSplit && (
        <div
          style={{
            position: 'absolute',
            left: -180,
            right: -180,
            top: 880,
            height: 760,
            background: `linear-gradient(135deg, ${pal.main}44 0%, ${neon.main}18 100%)`,
            transform: 'rotate(-7deg)',
            borderTop: `6px solid ${neon.main}`,
          }}
        />
      )}

      {/* Dramatic radial spotlight behind center visual */}
      <div
        style={{
          position: 'absolute',
          width: 920,
          height: 920,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${neon.glow} 0%, transparent 66%)`,
          top: 460,
          left: 80,
          filter: 'blur(24px)',
        }}
      />

      {/* Top Breaking / Hook Kicker */}
      {isAlert ? (
        <div
          style={{
            position: 'relative',
            padding: '16px 42px',
            borderRadius: 16,
            background: '#FACC15',
            color: '#090D16',
            fontFamily: MONO,
            fontSize: 34,
            fontWeight: 900,
            letterSpacing: '0.08em',
            transform: 'rotate(-1.8deg)',
            boxShadow: '0 16px 38px rgba(250,204,21,0.34)',
          }}
        >
          ⚠ {kicker.toUpperCase()}
        </div>
      ) : (
        <div
          style={{
            position: 'relative',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 14,
            padding: '14px 34px',
            borderRadius: 999,
            background: 'rgba(15,23,42,0.88)',
            border: `3px solid ${neon.main}`,
            color: '#FFFFFF',
            fontFamily: MONO,
            fontSize: 32,
            fontWeight: 900,
            letterSpacing: '0.1em',
            boxShadow: `0 14px 36px ${neon.glow}`,
          }}
        >
          <span style={{ width: 15, height: 15, borderRadius: '50%', background: neon.main, boxShadow: `0 0 12px ${neon.main}` }} />
          {kicker.toUpperCase()}
        </div>
      )}

      {/* Massive high-contrast headline (legible at 140px mobile grid) */}
      <div
        style={{
          position: 'relative',
          marginTop: 44,
          textAlign: 'center',
          fontSize: 96,
          fontWeight: 900,
          lineHeight: 1.07,
          letterSpacing: '-0.035em',
          color: '#FFFFFF',
          maxWidth: 960,
          textShadow: '0 12px 34px rgba(0,0,0,0.55)',
        }}
      >
        {renderHeadline(isAlert || variant === 0 ? '#FACC15' : neon.main, isSplit || isNeon)}
      </div>

      {/* Hero Visual Focal Ring + Dramatic Tilted Stat Stamp */}
      <div
        style={{
          position: 'relative',
          marginTop: 58,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
        }}
      >
        {/* Outer shockwave ring */}
        <div
          style={{
            width: 340,
            height: 340,
            borderRadius: '50%',
            border: `4px dashed ${neon.main}66`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'radial-gradient(circle, rgba(255,255,255,0.08) 0%, transparent 72%)',
          }}
        >
          <div
            style={{
              width: 264,
              height: 264,
              borderRadius: '50%',
              background: 'rgba(15,23,42,0.92)',
              border: `8px solid ${neon.main}`,
              boxShadow: `0 0 64px ${neon.glow}, inset 0 0 28px ${neon.glow}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 146,
            }}
          >
            {emoji}
          </div>
        </div>

        {/* High-CTR tilted stat badge overlapping bottom of ring */}
        <div
          style={{
            marginTop: -36,
            padding: '18px 46px',
            borderRadius: 24,
            background: variant === 0 ? '#FACC15' : neon.main,
            color: '#090D16',
            border: '5px solid #090D16',
            fontSize: 58,
            fontWeight: 900,
            fontFamily: MONO,
            letterSpacing: '-0.02em',
            transform: `rotate(${isSplit ? '2deg' : '-2.5deg'})`,
            boxShadow: `0 20px 44px rgba(0,0,0,0.55), 0 0 32px ${neon.glow}`,
          }}
        >
          {stat}
        </div>
      </div>

      {/* Micro-CTA + Handle */}
      <div
        style={{
          position: 'relative',
          marginTop: 50,
          display: 'flex',
          alignItems: 'center',
          gap: 18,
          fontFamily: MONO,
          fontSize: 28,
          fontWeight: 800,
          color: '#CBD5E1',
          letterSpacing: '0.06em',
        }}
      >
        <span>{handle}</span>
        <span style={{ color: neon.main }}>• WATCH WHY →</span>
      </div>
    </AbsoluteFill>
  );
};
