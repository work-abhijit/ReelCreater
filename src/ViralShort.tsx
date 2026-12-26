import React from 'react';
import { AbsoluteFill, Easing, Html5Audio, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { karaoke, leadOf, subIndexAt, words } from './timing.mjs';
import type { StoryDeck } from './deck';

const FONT = 'Inter, "Noto Sans Devanagari", "Segoe UI", system-ui, -apple-system, "Noto Color Emoji", sans-serif';
const EASE_OUT = Easing.out(Easing.cubic);

const ACCENTS: Record<string, { bg: string; glow: string; pill: string; text: string }> = {
  coral: { bg: '#2A0A14', glow: '#FB7185', pill: '#EF4444', text: '#FFFFFF' },
  amber: { bg: '#241604', glow: '#FACC15', pill: '#FACC15', text: '#090D16' },
  blue: { bg: '#071B33', glow: '#38BDF8', pill: '#38BDF8', text: '#090D16' },
  emerald: { bg: '#052319', glow: '#34D399', pill: '#10B981', text: '#090D16' },
  violet: { bg: '#1B0E33', glow: '#A78BFA', pill: '#8B5CF6', text: '#FFFFFF' },
};

export type ViralShortProps = {
  deck: StoryDeck;
  voice?: Record<string, { lines: number[][] }> | null;
  broll?: (string | null)[] | null;
};

/**
 * High-retention 9:16 Viral Short composition inspired by gyoridavid/short-video-maker:
 * - Full-bleed <OffthreadVideo> portrait B-roll per beat (or kinetic 60fps-style motion backdrop)
 * - 3-second Pattern-Interrupt Hook Slam (Beat 0 only, clears out cleanly)
 * - Hormozi / TikTok 3-word chunked bouncy uppercase captions with active-word pill pop
 */
export const ViralShort: React.FC<ViralShortProps> = ({ deck, voice = null, broll = null }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / fps;

  const plan = React.useMemo(() => {
    let acc = 0;
    return deck.beats.map((b, i) => {
      const key = `b${i}`;
      const vb = b.voice ?? voice?.[key];
      const wins = karaoke(b.subs, b.duration, vb, leadOf(key));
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
  const acc = ACCENTS[cur.b.accent || 'amber'] || ACCENTS.amber;

  // Punch-in zoom + beat-cut flash
  const cutFlash = local < 5 ? (1 - local / 5) * 0.35 : 0;
  const punchZoom = interpolate(local, [0, 10, beatFrames], [1.14, 1.04, 1.09], {
    easing: EASE_OUT,
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // 3-word chunked Hormozi captions
  const si = subIndexAt(cur.wins, lt);
  const win = cur.wins[si];
  const rawWords = words(cur.b.subs[si] || '');
  const timedWords = win.words;
  let activeWordIdx = 0;
  for (let i = 0; i < timedWords.length; i++) {
    if (lt >= timedWords[i].at) activeWordIdx = i;
  }
  const CHUNK_SIZE = 3;
  const chunkIdx = Math.floor(activeWordIdx / CHUNK_SIZE);
  const chunkStart = chunkIdx * CHUNK_SIZE;
  const chunkEnd = Math.min(rawWords.length, chunkStart + CHUNK_SIZE);

  // Beat 0 hook slam (first 3.2s)
  const hookPop = spring({ frame: local, fps, config: { damping: 12, stiffness: 170 } });
  const hookVisible = bi === 0 && lt < 3.4;
  const hookExit = lt > 2.9 ? interpolate(lt, [2.9, 3.4], [1, 0], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 1;

  // Visual center focal prop (metric / emoji / label)
  const propPop = spring({ frame: local, fps, config: { damping: 13, stiffness: 150 } });
  const floatY = Math.sin(t * 3.4) * 12;
  const brollSrc = broll?.[bi];

  return (
    <AbsoluteFill style={{ background: '#05070E', fontFamily: FONT, overflow: 'hidden' }}>
      {/* Layer 1: Full-bleed <OffthreadVideo> B-Roll OR Kinetic Motion Backdrop */}
      <AbsoluteFill style={{ transform: `scale(${punchZoom.toFixed(4)})` }}>
        {brollSrc ? (
          <OffthreadVideo
            src={staticFile(brollSrc)}
            muted
            style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'brightness(0.62) contrast(1.08)' }}
          />
        ) : (
          <AbsoluteFill
            style={{
              background: `radial-gradient(circle at ${50 + Math.sin(t * 1.4) * 16}% ${38 + Math.cos(t * 1.1) * 12}%, ${acc.bg} 0%, #070A14 58%, #030408 100%)`,
            }}
          >
            {/* Moving kinetic energy grid + light beams */}
            <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0, opacity: 0.42 }}>
              {[0, 1, 2, 3, 4].map((i) => (
                <rect
                  key={i}
                  x={-200 + ((t * 160 + i * 280) % 1480)}
                  y={-200}
                  width={90}
                  height={2320}
                  fill={acc.glow}
                  opacity={0.07}
                  transform="rotate(24 540 960)"
                />
              ))}
              {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
                const py = 1800 - ((t * (140 + i * 25) + i * 230) % 1750);
                const px = 110 + i * 130 + Math.sin(t * 2.5 + i) * 35;
                return <circle key={i} cx={px} cy={py} r={5 + (i % 3) * 3} fill={acc.glow} opacity={0.45} />;
              })}
            </svg>
          </AbsoluteFill>
        )}
      </AbsoluteFill>

      {/* Layer 2: Center Kinetic Visual Focal (when no stock B-roll or procedural B-roll) */}
      {(!brollSrc || brollSrc.includes('proc-')) && (
        <div
          style={{
            position: 'absolute',
            top: 470,
            left: 80,
            right: 80,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            transform: `translateY(${((1 - propPop) * 36 + floatY).toFixed(1)}px) scale(${(0.88 + 0.12 * propPop).toFixed(3)})`,
            opacity: propPop,
          }}
        >
          <div
            style={{
              fontSize: 176,
              lineHeight: 1,
              filter: `drop-shadow(0 18px 42px ${acc.glow}55)`,
            }}
          >
            {cur.b.visual?.emoji || '⚡'}
          </div>
          {cur.b.visual?.label && (
            <div
              style={{
                marginTop: 22,
                padding: '10px 28px',
                borderRadius: 999,
                background: 'rgba(15,23,42,0.85)',
                border: `2px solid ${acc.glow}`,
                color: acc.glow,
                fontSize: 28,
                fontWeight: 900,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
              }}
            >
              {cur.b.visual.label}
            </div>
          )}
        </div>
      )}

      {/* Scrim for high-contrast caption legibility */}
      <AbsoluteFill
        style={{
          background: 'linear-gradient(180deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.12) 35%, rgba(0,0,0,0.28) 65%, rgba(0,0,0,0.78) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* Top thin progress bar */}
      <div style={{ position: 'absolute', top: 68, left: 48, right: 48, height: 6, borderRadius: 4, background: 'rgba(255,255,255,0.2)', overflow: 'hidden' }}>
        <div style={{ width: `${Math.min(100, (frame / Math.max(1, durationInFrames)) * 100)}%`, height: '100%', background: acc.glow }} />
      </div>

      {/* Layer 3A: 3-Second Pattern-Interrupt Hook Slam (Beat 0 only) */}
      {hookVisible && (
        <div
          style={{
            position: 'absolute',
            top: 190,
            left: 56,
            right: 56,
            textAlign: 'center',
            opacity: hookPop * hookExit,
            transform: `translateY(${(1 - hookPop) * 32}px) scale(${0.92 + 0.08 * hookPop})`,
          }}
        >
          <div
            style={{
              display: 'inline-block',
              padding: '18px 34px',
              borderRadius: 20,
              background: '#DC2626',
              border: '4px solid #FFFFFF',
              boxShadow: '0 20px 50px rgba(0,0,0,0.65)',
            }}
          >
            <div style={{ fontSize: 54, fontWeight: 900, lineHeight: 1.1, color: '#FFFFFF', textTransform: 'uppercase' }}>
              {cur.b.headlineTop}
            </div>
            <div style={{ fontSize: 46, fontWeight: 900, lineHeight: 1.15, color: '#FEF08A', marginTop: 6 }}>
              {cur.b.headlineBottom}
            </div>
          </div>
        </div>
      )}

      {/* Layer 3B: Hormozi / TikTok 3-Word Bouncy Captions */}
      <div
        style={{
          position: 'absolute',
          left: 52,
          right: 52,
          bottom: 430,
          textAlign: 'center',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: '16px 18px',
        }}
      >
        {rawWords.slice(chunkStart, chunkEnd).map((wordText, offset) => {
          const wi = chunkStart + offset;
          const isActive = wi === activeWordIdx;
          return (
            <span
              key={`${bi}-${si}-${wi}`}
              style={{
                display: 'inline-block',
                fontSize: 78,
                fontWeight: 900,
                lineHeight: 1.08,
                textTransform: 'uppercase',
                letterSpacing: '-0.02em',
                padding: isActive ? '8px 22px' : '8px 6px',
                borderRadius: 16,
                backgroundColor: isActive ? acc.pill : 'transparent',
                color: isActive ? acc.text : '#FFFFFF',
                WebkitTextStroke: isActive ? '0px transparent' : '3px #000000',
                textShadow: isActive ? 'none' : '0 8px 24px rgba(0,0,0,0.95)',
                transform: isActive ? 'scale(1.12)' : 'scale(1)',
              }}
            >
              {wordText}
            </span>
          );
        })}
      </div>

      {/* Beat-cut flash + subtle vignette */}
      {cutFlash > 0 && <AbsoluteFill style={{ backgroundColor: '#FFFFFF', opacity: cutFlash, pointerEvents: 'none' }} />}
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse at center, transparent 58%, rgba(0,0,0,0.45) 100%)', pointerEvents: 'none' }} />

      <Html5Audio src={staticFile(`audio/${deck.id}.wav`)} />
    </AbsoluteFill>
  );
};
