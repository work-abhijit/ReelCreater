import React from 'react';
import { AbsoluteFill, Easing, Html5Audio, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { karaoke, leadOf, subIndexAt, words } from './timing.mjs';
import type { StoryDeck } from './deck';
import { AnimatedStoryScene, getCameraShake } from './wukong/Scenes';

const FONT = 'Inter, "Noto Sans Devanagari", "Segoe UI", system-ui, -apple-system, "Noto Color Emoji", sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';
const EASE_OUT = Easing.out(Easing.cubic);

export type WukongStoryProps = { deck: StoryDeck; voice?: Record<string, { lines: number[][] }> | null };

export const WukongStory: React.FC<WukongStoryProps> = ({ deck, voice = null }) => {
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
  const exitFrames = Math.min(8, Math.floor(beatFrames * 0.16));

  const pop = bi === 0 ? 1 : spring({ frame: local, fps, config: { damping: 13, stiffness: 150 } });
  const fadeOut =
    bi === plan.length - 1
      ? 1
      : interpolate(local, [beatFrames - exitFrames, beatFrames], [1, 0], {
          easing: EASE_OUT,
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });

  const [shakeX, shakeY, shakeRot] = getCameraShake(bi, lt, cur.b.duration);

  const si = subIndexAt(cur.wins, lt);
  const win = cur.wins[si];
  const subHi = (cur.b.subHi || cur.b.hi || '').toLowerCase();
  const subParts = words(cur.b.subs[si] || '');

  return (
    <AbsoluteFill style={{ background: '#070912', fontFamily: FONT, overflow: 'hidden' }}>
      {/* Layers 1 & 2: Full-Motion Animated World, Characters & Ruyi Staff with Camera Shake */}
      <AbsoluteFill
        style={{
          opacity: fadeOut,
          transform: `translate(${shakeX.toFixed(1)}px, ${shakeY.toFixed(1)}px) rotate(${shakeRot.toFixed(2)}deg) scale(1.03)`,
        }}
      >
        <AnimatedStoryScene bi={bi} lt={lt} duration={cur.b.duration} fps={fps} local={local} beatFrames={beatFrames} />
      </AbsoluteFill>

      {/* Top & bottom cinema scrims so typography and captions stay crisp */}
      <AbsoluteFill
        style={{
          background:
            'linear-gradient(180deg, rgba(6,8,16,0.82) 0%, rgba(6,8,16,0.16) 27%, rgba(6,8,16,0.08) 58%, rgba(6,8,16,0.86) 84%, rgba(6,8,16,0.96) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* Layer 3: Top Progress Hairline + Handle */}
      <div style={{ position: 'absolute', top: 76, left: 60, right: 60, height: 6, borderRadius: 4, background: 'rgba(255,255,255,0.18)', overflow: 'hidden' }}>
        <div style={{ width: `${Math.min(100, (frame / Math.max(1, durationInFrames)) * 100)}%`, height: '100%', background: '#FACC15' }} />
      </div>
      <div
        style={{
          position: 'absolute',
          top: 102,
          left: 60,
          right: 60,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontFamily: MONO,
          fontSize: 22,
          fontWeight: 900,
          color: '#E2E8F0',
        }}
      >
        <span style={{ padding: '6px 16px', borderRadius: 8, background: '#FACC15', color: '#090D16', letterSpacing: '0.08em' }}>
          {cur.b.badge}
        </span>
        <span style={{ color: '#FACC15', textShadow: '0 2px 10px rgba(0,0,0,0.8)' }}>
          {deck.channelHandle || '@TechDecoded30s'}
        </span>
      </div>

      {/* Yesterfold-inspired Paper-Cutout Headline Banner */}
      <div
        style={{
          position: 'absolute',
          top: 184,
          left: 52,
          right: 52,
          textAlign: 'center',
          opacity: pop * fadeOut,
          transform: `translateY(${(1 - pop) * 28}px) scale(${0.94 + 0.06 * pop})`,
        }}
      >
        <div
          style={{
            display: 'inline-block',
            background: '#FEF3C7',
            color: '#0F172A',
            padding: '14px 30px',
            borderRadius: 12,
            border: '4px solid #0F172A',
            boxShadow: '0 14px 34px rgba(0,0,0,0.55)',
            transform: `rotate(${bi % 2 === 0 ? '-1.2deg' : '1.1deg'})`,
          }}
        >
          <div style={{ fontSize: 50, fontWeight: 900, lineHeight: 1.12, letterSpacing: '-0.025em' }}>
            {cur.b.headlineTop}
          </div>
          <div style={{ fontSize: 42, fontWeight: 900, lineHeight: 1.14, color: '#B45309', marginTop: 4 }}>
            {cur.b.headlineBottom}
          </div>
        </div>
      </div>

      {/* Bottom Word-Synced Karaoke Captions (Safe above YouTube Shorts UI) */}
      <div
        style={{
          position: 'absolute',
          left: 64,
          right: 132,
          bottom: 350,
          textAlign: 'center',
          opacity: fadeOut,
        }}
      >
        <div
          style={{
            display: 'inline-block',
            padding: '14px 26px',
            borderRadius: 20,
            background: 'rgba(6,8,16,0.78)',
            border: '1px solid rgba(250,204,21,0.32)',
            fontSize: 44,
            fontWeight: 900,
            lineHeight: 1.26,
            letterSpacing: '-0.02em',
            textShadow: '0 4px 18px rgba(0,0,0,0.9)',
          }}
        >
          {win.words.map((w: { w: string; at: number }, wi: number) => {
            const on = lt >= w.at;
            const raw = subParts[wi] || w.w;
            const isHi = subHi && subHi.includes(raw.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''));
            return (
              <React.Fragment key={wi}>
                {wi > 0 && ' '}
                <span
                  style={{
                    color: isHi ? (on ? '#FACC15' : 'rgba(250,204,21,0.4)') : on ? '#FFFFFF' : 'rgba(255,255,255,0.34)',
                  }}
                >
                  {raw}
                </span>
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Layers 4 & 5: Warm Grade + Procedural SVG Grain + Vignette */}
      <AbsoluteFill style={{ pointerEvents: 'none' }}>
        <AbsoluteFill style={{ backgroundColor: '#F59E0B', mixBlendMode: 'soft-light', opacity: 0.08 }} />
        <svg width="1080" height="1920" style={{ position: 'absolute', inset: 0, opacity: 0.045, mixBlendMode: 'overlay' }}>
          <filter id="grain">
            <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed={frame % 60} />
          </filter>
          <rect width="1080" height="1920" filter="url(#grain)" />
        </svg>
        <AbsoluteFill style={{ background: 'radial-gradient(ellipse at center, transparent 58%, rgba(0,0,0,0.5) 100%)' }} />
      </AbsoluteFill>

      <Html5Audio src={staticFile(`audio/${deck.id}.wav`)} />
    </AbsoluteFill>
  );
};
