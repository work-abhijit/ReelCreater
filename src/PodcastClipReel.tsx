import React from 'react';
import {
  AbsoluteFill,
  Easing,
  Html5Audio,
  Img,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type { Accent, PodcastClipDeck, PodcastClipWord } from './deck';

export const FPS = 30;
const FONT = 'Inter, "Noto Sans Devanagari", "Segoe UI", system-ui, -apple-system, "Noto Color Emoji", sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';

const ACCENTS: Record<Accent, { main: string; soft: string; glow: string; badgeText: string }> = {
  amber: { main: '#FACC15', soft: 'rgba(250, 204, 21, 0.16)', glow: 'rgba(250, 204, 21, 0.45)', badgeText: '#090D16' },
  coral: { main: '#FB7185', soft: 'rgba(251, 113, 133, 0.18)', glow: 'rgba(251, 113, 133, 0.48)', badgeText: '#FFFFFF' },
  blue: { main: '#38BDF8', soft: 'rgba(56, 189, 248, 0.18)', glow: 'rgba(56, 189, 248, 0.45)', badgeText: '#090D16' },
  emerald: { main: '#34D399', soft: 'rgba(52, 211, 153, 0.18)', glow: 'rgba(52, 211, 153, 0.45)', badgeText: '#090D16' },
  violet: { main: '#A78BFA', soft: 'rgba(167, 139, 250, 0.18)', glow: 'rgba(167, 139, 250, 0.45)', badgeText: '#FFFFFF' },
};

const EASE_OUT = Easing.out(Easing.cubic);

export type PodcastClipReelProps = {
  deck: PodcastClipDeck;
};

type WordGroup = {
  from: number;
  to: number;
  words: PodcastClipWord[];
};

function groupWords(words: PodcastClipWord[]): WordGroup[] {
  const groups: WordGroup[] = [];
  let cur: PodcastClipWord[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const prev = cur[cur.length - 1];
    const bigGap = prev && w.s - prev.e > 0.45;
    const endedSentence = prev && /[.?!,;:]$/.test(prev.w);
    if (cur.length >= 3 || (cur.length >= 1 && (bigGap || endedSentence))) {
      groups.push({ from: cur[0].s, to: Math.max(cur[cur.length - 1].e + 0.15, w.s), words: cur });
      cur = [];
    }
    cur.push(w);
  }
  if (cur.length) {
    groups.push({ from: cur[0].s, to: cur[cur.length - 1].e + 0.45, words: cur });
  }
  return groups;
}

const HighlightText: React.FC<{ text: string; highlight?: string; color: string }> = ({ text, highlight, color }) => {
  const hi = (highlight || '').trim();
  const idx = hi ? text.toLowerCase().indexOf(hi.toLowerCase()) : -1;
  if (idx < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <span style={{ color }}>{text.slice(idx, idx + hi.length)}</span>
      {text.slice(idx + hi.length)}
    </>
  );
};

export const PodcastClipReel: React.FC<PodcastClipReelProps> = ({ deck }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / fps;

  const acc = ACCENTS[deck.accent || 'amber'] || ACCENTS.amber;
  const clipSec = deck.clipDuration ?? Math.max(10, deck.duration - 2.4);
  const clipFrames = Math.max(1, Math.round(clipSec * fps));
  const isOutro = t >= clipSec;
  const hookDur = deck.hookDuration ?? 3.8;

  const groups = React.useMemo(() => groupWords(deck.words || []), [deck.words]);
  const activeGroup = groups.find((g) => t >= g.from - 0.04 && t <= g.to) || null;
  const activeSegment = (deck.segments || []).find((s) => t >= s.from && t < s.to) || deck.segments?.[0];
  const activeCallout = (deck.callouts || []).find((c) => t >= c.from && t <= c.to) || null;

  // Hook entrance + quick exit around hookDur
  const hookEnter = spring({ frame, fps, config: { damping: 14, stiffness: 170 } });
  const hookExit = t > hookDur - 0.35
    ? interpolate(t, [hookDur - 0.35, hookDur], [1, 0], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
    : 1;
  const showHook = t <= hookDur;

  // Subtle camera punch on segment transitions
  const segFrame = activeSegment ? Math.max(0, Math.round((t - activeSegment.from) * fps)) : frame;
  const segPunch = activeSegment && activeSegment.from > 0.2
    ? interpolate(segFrame, [0, 8], [1.055, 1], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
    : 1;

  // Cut flash (subtle 4-frame glow on transition)
  const cutFlash = activeSegment && activeSegment.from > 0.2 && segFrame < 5
    ? interpolate(segFrame, [0, 5], [0.22, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
    : 0;

  // Outro freeze & frosted zoom
  const outroLocal = Math.max(0, t - clipSec);
  const outroSpring = spring({ frame: Math.round(outroLocal * fps), fps, config: { damping: 15, stiffness: 140 } });

  return (
    <AbsoluteFill style={{ backgroundColor: '#05070F', fontFamily: FONT, overflow: 'hidden' }}>
      {/* Layer 1: Smart Face-Tracked & Split-Screen Podcast Footage */}
      <Sequence from={0} durationInFrames={clipFrames}>
        <AbsoluteFill style={{ transform: `scale(${segPunch.toFixed(4)})` }}>
          <OffthreadVideo
            src={staticFile(deck.clipVideo)}
            muted
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        </AbsoluteFill>
      </Sequence>

      {/* Layer 1B: Outro Freeze Frame (blur + zoom) */}
      {isOutro && deck.lastFrameImage && (
        <AbsoluteFill
          style={{
            transform: `scale(${(1 + 0.08 * interpolate(outroLocal, [0, Math.max(0.5, deck.duration - clipSec)], [0, 1], { easing: EASE_OUT, extrapolateRight: 'clamp' })).toFixed(4)})`,
            filter: 'blur(18px) brightness(0.45) saturate(1.15)',
          }}
        >
          <Img src={staticFile(deck.lastFrameImage)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        </AbsoluteFill>
      )}

      {/* Layer 2A: Subtle Top/Bottom Gradient Scrims for Safe-Zone Readability */}
      <AbsoluteFill
        style={{
          background:
            'linear-gradient(180deg, rgba(5,7,15,0.68) 0%, rgba(5,7,15,0.08) 18%, rgba(5,7,15,0.0) 58%, rgba(5,7,15,0.68) 84%, rgba(5,7,15,0.88) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* Top Progress Hairline */}
      <div style={{ position: 'absolute', top: 56, left: 46, right: 46, height: 6, borderRadius: 999, background: 'rgba(255,255,255,0.22)', overflow: 'hidden' }}>
        <div style={{ width: `${Math.min(100, (frame / Math.max(1, durationInFrames)) * 100).toFixed(2)}%`, height: '100%', background: acc.main }} />
      </div>

      {/* Layer 2B: Top Show Source Badge & Live Active Speaker Pill */}
      <div
        style={{
          position: 'absolute',
          top: 82,
          left: 46,
          right: 46,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 10,
            padding: '8px 18px',
            borderRadius: 999,
            background: 'rgba(9, 13, 24, 0.82)',
            backdropFilter: 'blur(10px)',
            border: '1px solid rgba(255,255,255,0.16)',
            color: '#F8FAFC',
            fontSize: 21,
            fontWeight: 800,
            letterSpacing: '0.02em',
          }}
        >
          <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#EF4444', boxShadow: '0 0 10px #EF4444' }} />
          <span>{deck.showTitle}</span>
        </div>

        {activeSegment && !isOutro && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              padding: '8px 18px',
              borderRadius: 999,
              background: 'rgba(9, 13, 24, 0.82)',
              backdropFilter: 'blur(10px)',
              border: `1px solid ${acc.main}66`,
              color: acc.main,
              fontSize: 20,
              fontWeight: 800,
              fontFamily: MONO,
            }}
          >
            {/* Live pulsing voice bars */}
            <span style={{ display: 'inline-flex', alignItems: 'flex-end', gap: 3, height: 16 }}>
              {[0, 1, 2].map((b) => (
                <span
                  key={b}
                  style={{
                    width: 4,
                    height: 6 + Math.round(10 * Math.abs(Math.sin(t * (9 + b * 3) + b))),
                    borderRadius: 2,
                    background: acc.main,
                  }}
                />
              ))}
            </span>
            <span>{activeSegment.speaker}</span>
          </div>
        )}
      </div>

      {/* Layer 3A: 0-3.8s High-Impact Opening Hook Banner */}
      {showHook && (
        <div
          style={{
            position: 'absolute',
            top: 165,
            left: 44,
            right: 44,
            textAlign: 'center',
            opacity: hookExit,
            transform: `translateY(${((1 - hookEnter) * -28).toFixed(1)}px) scale(${(0.88 + 0.12 * hookEnter).toFixed(3)}) rotate(-0.8deg)`,
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              display: 'inline-block',
              padding: '9px 26px',
              borderRadius: 12,
              background: '#DC2626',
              border: '4px solid #FFFFFF',
              color: '#FFFFFF',
              fontSize: 28,
              fontWeight: 900,
              letterSpacing: '0.07em',
              textTransform: 'uppercase',
              boxShadow: '0 10px 28px rgba(0,0,0,0.72)',
              marginBottom: 12,
            }}
          >
            {deck.hookTop}
          </div>
          <div
            style={{
              fontSize: 64,
              fontWeight: 900,
              lineHeight: 1.07,
              color: '#FFFFFF',
              textTransform: 'uppercase',
              paintOrder: 'stroke fill',
              WebkitTextStroke: '11px #000000',
              textShadow: '0 12px 30px rgba(0,0,0,0.95)',
            }}
          >
            <HighlightText text={deck.hookHeadline} highlight={deck.hookHighlight} color={acc.main} />
          </div>
        </div>
      )}

      {/* Layer 3B: Animated Verbatim Evidence Callout Card (during article/document reads) */}
      {activeCallout && !isOutro && (
        <div
          style={{
            position: 'absolute',
            left: 54,
            right: 54,
            top: 965,
            background: 'rgba(9, 13, 24, 0.92)',
            backdropFilter: 'blur(14px)',
            borderLeft: `8px solid ${acc.main}`,
            borderTop: '1px solid rgba(255,255,255,0.16)',
            borderRight: '1px solid rgba(255,255,255,0.16)',
            borderBottom: '1px solid rgba(255,255,255,0.16)',
            borderRadius: 20,
            padding: '20px 26px',
            boxShadow: '0 18px 46px rgba(0,0,0,0.72)',
            opacity: interpolate(t - activeCallout.from, [0, 0.25], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
            transform: `translateY(${interpolate(t - activeCallout.from, [0, 0.25], [18, 0], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }).toFixed(1)}px)`,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontFamily: MONO, fontSize: 19, fontWeight: 800, color: acc.main, letterSpacing: '0.06em' }}>
              {activeCallout.kicker}
            </span>
            {activeCallout.source && (
              <span style={{ fontSize: 18, fontWeight: 700, color: '#94A3B8' }}>{activeCallout.source}</span>
            )}
          </div>
          <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.28, color: '#F8FAFC' }}>
            “<HighlightText text={activeCallout.quote} highlight={activeCallout.highlight} color="#FB7185" />”
          </div>
        </div>
      )}

      {/* Layer 4: Zero-Drift 3-Word Kinetic Hormozi Captions in Eye-Lock Safe Zone */}
      {!isOutro && activeGroup && (
        <div
          style={{
            position: 'absolute',
            left: 44,
            right: 44,
            bottom: 390,
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            alignItems: 'center',
            gap: '10px 22px',
            textAlign: 'center',
          }}
        >
          {activeGroup.words.map((wordObj, idx) => {
            const isSpokenNow = t >= wordObj.s - 0.03 && t <= wordObj.e + 0.07;
            const past = t > wordObj.e + 0.07;
            const wf = Math.max(0, Math.round((t - wordObj.s) * fps));
            const pop = isSpokenNow
              ? 1 + 0.1 * Math.sin(Math.min(1, wf / 4) * Math.PI * 0.5)
              : 1;
            const hiColor = wordObj.hi ? '#FB7185' : '#FACC15';

            return (
              <span
                key={`${Math.round(wordObj.s * 100)}-${idx}`}
                style={{
                  display: 'inline-block',
                  padding: '0 6px',
                  fontSize: 64,
                  fontWeight: 900,
                  lineHeight: 1.08,
                  textTransform: 'uppercase',
                  letterSpacing: '0.01em',
                  color: isSpokenNow ? hiColor : past ? '#FFFFFF' : '#E2E8F0',
                  paintOrder: 'stroke fill',
                  WebkitTextStroke: '10px #000000',
                  textShadow: isSpokenNow
                    ? `0 10px 28px rgba(0,0,0,0.95), 0 0 22px ${acc.glow}`
                    : '0 10px 24px rgba(0,0,0,0.95)',
                  transform: `scale(${pop.toFixed(3)}) translateY(${isSpokenNow ? '-4px' : '0px'})`,
                }}
              >
                {wordObj.w}
              </span>
            );
          })}
        </div>
      )}

      {/* Layer 4B: Closing Interactive Comment CTA Card (post-clip) */}
      {isOutro && (
        <AbsoluteFill
          style={{
            justifyContent: 'center',
            alignItems: 'center',
            padding: '0 64px',
            opacity: outroSpring,
            transform: `scale(${(0.88 + 0.12 * outroSpring).toFixed(3)})`,
          }}
        >
          <div
            style={{
              width: '100%',
              background: 'rgba(9, 13, 24, 0.9)',
              backdropFilter: 'blur(16px)',
              border: `2px solid ${acc.main}`,
              borderRadius: 34,
              padding: '44px 36px',
              textAlign: 'center',
              boxShadow: `0 24px 70px rgba(0,0,0,0.75), 0 0 50px ${acc.soft}`,
            }}
          >
            <div style={{ fontSize: 22, fontWeight: 800, fontFamily: MONO, color: acc.main, letterSpacing: '0.08em', marginBottom: 14 }}>
              YOUR TAKE? 👇
            </div>
            <div style={{ fontSize: 54, fontWeight: 900, lineHeight: 1.12, color: '#FFFFFF', marginBottom: 20 }}>
              {deck.ctaQuestion || 'WHAT DO YOU THINK?! 🤯'}
            </div>
            <div style={{ fontSize: 28, fontWeight: 700, color: '#CBD5E1', marginBottom: 26 }}>
              {deck.ctaPrompt || 'Drop your reaction in the comments'}
            </div>
            <div
              style={{
                display: 'inline-block',
                padding: '12px 28px',
                borderRadius: 999,
                background: acc.main,
                color: acc.badgeText,
                fontSize: 26,
                fontWeight: 900,
              }}
            >
              {deck.channelHandle || '@TechDecoded30s'} · Subscribe
            </div>
          </div>
        </AbsoluteFill>
      )}

      {/* Subtle Bottom Source Credit */}
      <div
        style={{
          position: 'absolute',
          left: 46,
          bottom: 240,
          fontSize: 19,
          fontWeight: 700,
          color: 'rgba(226, 232, 240, 0.72)',
          textShadow: '0 2px 8px rgba(0,0,0,0.9)',
        }}
      >
        {deck.license ? `Source: ${deck.license}` : deck.showTitle}
      </div>

      {/* Layer 5: Cut Flash + Cinema Vignette */}
      {cutFlash > 0 && <AbsoluteFill style={{ backgroundColor: '#FFFFFF', opacity: cutFlash, pointerEvents: 'none' }} />}
      <AbsoluteFill
        style={{
          background: 'radial-gradient(ellipse at center, transparent 58%, rgba(0,0,0,0.46) 100%)',
          pointerEvents: 'none',
        }}
      />

      <Html5Audio src={staticFile(`audio/${deck.id}.wav`)} />
    </AbsoluteFill>
  );
};
