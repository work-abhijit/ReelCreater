import React from 'react';
import { AbsoluteFill } from 'remotion';
import { ACCENT_COLORS } from './StoryReel';
import type { Accent } from './deck';

const INK = '#0F172A';
const FONT = 'Inter, "Noto Sans Devanagari", "Segoe UI", system-ui, -apple-system, "Noto Color Emoji", sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';

export type ThumbnailProps = {
  kicker: string;
  headline: string;
  highlight?: string;
  stat: string;
  emoji: string;
  accent?: Accent;
  handle?: string;
};

export const StoryThumbnail: React.FC<ThumbnailProps> = ({
  kicker,
  headline,
  highlight = '',
  stat,
  emoji,
  accent = 'blue',
  handle = '@LearnWithAbhi',
}) => {
  const pal = ACCENT_COLORS[accent] || ACCENT_COLORS.blue;

  const renderHeadline = () => {
    if (!highlight || !highlight.trim()) return headline;
    const idx = headline.toLowerCase().indexOf(highlight.toLowerCase());
    if (idx < 0) return headline;
    return (
      <>
        {headline.slice(0, idx)}
        <span style={{ color: pal.main }}>{headline.slice(idx, idx + highlight.length)}</span>
        {headline.slice(idx + highlight.length)}
      </>
    );
  };

  return (
    <AbsoluteFill
      style={{
        background: 'linear-gradient(168deg, #F8FBFF 0%, #EAF2FF 55%, #F5FAFF 100%)',
        fontFamily: FONT,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '180px 68px',
      }}
    >
      {/* Blueprint grid */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage:
            'linear-gradient(rgba(37,99,235,0.065) 1px, transparent 1px), linear-gradient(90deg, rgba(37,99,235,0.065) 1px, transparent 1px)',
          backgroundSize: '44px 44px',
        }}
      />
      {/* Vibrant accent glow */}
      <div
        style={{
          position: 'absolute',
          width: 780,
          height: 780,
          borderRadius: '50%',
          background: `radial-gradient(circle, ${pal.main}2E 0%, transparent 68%)`,
          top: 320,
          left: 150,
          filter: 'blur(26px)',
        }}
      />

      {/* Top kicker pill */}
      <div
        style={{
          position: 'relative',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 14,
          padding: '14px 30px',
          borderRadius: 999,
          background: '#0F172A',
          color: '#FFFFFF',
          fontFamily: MONO,
          fontSize: 30,
          fontWeight: 900,
          letterSpacing: '0.1em',
          boxShadow: '0 14px 34px rgba(15,23,42,0.22)',
        }}
      >
        <span style={{ width: 14, height: 14, borderRadius: '50%', background: pal.main }} />
        {kicker.toUpperCase()}
      </div>

      {/* Massive center-safe headline (stays legible even at 168px card width) */}
      <div
        style={{
          position: 'relative',
          marginTop: 52,
          textAlign: 'center',
          fontSize: 88,
          fontWeight: 900,
          lineHeight: 1.08,
          letterSpacing: '-0.035em',
          color: INK,
          maxWidth: 940,
        }}
      >
        {renderHeadline()}
      </div>

      {/* Hero visual card inside center 4:5 safe frame */}
      <div
        style={{
          position: 'relative',
          marginTop: 64,
          width: 760,
          borderRadius: 42,
          background: '#FFFFFF',
          border: `5px solid ${pal.main}`,
          padding: '50px 44px',
          boxShadow: `0 28px 70px ${pal.main}2E`,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            width: 196,
            height: 196,
            borderRadius: '50%',
            background: pal.pillBg,
            border: `7px solid ${pal.main}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 108,
          }}
        >
          {emoji}
        </div>
        <div
          style={{
            marginTop: 34,
            padding: '16px 38px',
            borderRadius: 999,
            background: pal.main,
            color: '#FFFFFF',
            fontSize: 54,
            fontWeight: 900,
            fontFamily: MONO,
            letterSpacing: '-0.01em',
          }}
        >
          {stat}
        </div>
      </div>

      {/* Subtle brand footer */}
      <div
        style={{
          position: 'relative',
          marginTop: 48,
          fontFamily: MONO,
          fontSize: 28,
          fontWeight: 800,
          color: '#475569',
          letterSpacing: '0.06em',
        }}
      >
        {handle}
      </div>
    </AbsoluteFill>
  );
};
