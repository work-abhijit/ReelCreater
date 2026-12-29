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
import type { Accent, EditorialDocBeat, EditorialDocDeck } from './deck';
import { subIndexAt, subWindows } from './timing.mjs';
import { ThreeCtaCube, ThreeDamperScene, ThreeGorgeScene, ThreeWindScene, ThreeXrayScene } from './ThreeDocScenes';

export const FPS = 30;

const ACCENT_COLORS: Record<Accent, { main: string; glow: string; soft: string }> = {
  blue: { main: '#38BDF8', glow: 'rgba(56, 189, 248, 0.4)', soft: 'rgba(56, 189, 248, 0.16)' },
  emerald: { main: '#34D399', glow: 'rgba(52, 211, 153, 0.4)', soft: 'rgba(52, 211, 153, 0.16)' },
  coral: { main: '#FB7185', glow: 'rgba(251, 113, 133, 0.45)', soft: 'rgba(251, 113, 133, 0.18)' },
  amber: { main: '#FBBF24', glow: 'rgba(251, 191, 36, 0.45)', soft: 'rgba(251, 191, 36, 0.18)' },
  violet: { main: '#A78BFA', glow: 'rgba(167, 139, 250, 0.45)', soft: 'rgba(167, 139, 250, 0.18)' },
};

const FONT_SANS = 'Inter, "Noto Sans Devanagari", "Segoe UI", system-ui, -apple-system, sans-serif';
const FONT_MONO = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';

const HighlightHeadline: React.FC<{ text: string; highlight?: string; color: string; s: number }> = ({
  text,
  highlight,
  color,
  s,
}) => {
  const hi = (highlight || '').trim();
  const idx = hi ? text.toLowerCase().indexOf(hi.toLowerCase()) : -1;
  return (
    <div
      style={{
        fontFamily: FONT_SANS,
        fontSize: Math.round(64 * s),
        fontWeight: 800,
        lineHeight: 1.1,
        letterSpacing: '-0.025em',
        color: '#F8FAFC',
        textShadow: '0 6px 26px rgba(0, 0, 0, 0.78), 0 2px 6px rgba(0, 0, 0, 0.85)',
        maxWidth: Math.round(920 * s),
      }}
    >
      {idx >= 0 ? (
        <>
          {text.slice(0, idx)}
          <span style={{ color }}>{text.slice(idx, idx + hi.length)}</span>
          {text.slice(idx + hi.length)}
        </>
      ) : (
        text
      )}
    </div>
  );
};

/* ---------- Interactive Documentary UI Overlays ---------- */
const SpecsCompareCard: React.FC<{ progress: number; s: number }> = ({ progress, s }) => {
  const rev = Math.max(0, Math.min(1, (progress - 0.35) / 0.22));
  if (rev <= 0.01) return null;
  const op = Easing.out(Easing.cubic)(rev);
  return (
    <div
      style={{
        position: 'absolute',
        right: Math.round(120 * s),
        bottom: Math.round(235 * s),
        opacity: op,
        transform: `translateY(${(1 - op) * 28}px)`,
        background: 'rgba(6, 9, 19, 0.86)',
        backdropFilter: 'blur(12px)',
        border: '1px solid rgba(56, 189, 248, 0.42)',
        borderRadius: Math.round(18 * s),
        padding: `${Math.round(14 * s)}px ${Math.round(20 * s)}px`,
        color: '#F8FAFC',
        fontFamily: FONT_SANS,
        boxShadow: '0 16px 40px rgba(0,0,0,0.55)',
      }}
    >
      <div style={{ fontSize: Math.round(19 * s), color: '#94A3B8', fontWeight: 700, letterSpacing: '0.04em' }}>HEIGHT COMPARISON</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: Math.round(14 * s), marginTop: Math.round(6 * s) }}>
        <div>
          <div style={{ fontSize: Math.round(20 * s), color: '#22D3EE', fontWeight: 700 }}>Eiffel</div>
          <div style={{ fontSize: Math.round(34 * s), fontWeight: 900, fontFamily: FONT_MONO }}>324 m</div>
        </div>
        <div style={{ fontSize: Math.round(24 * s), color: '#64748B' }}>vs</div>
        <div>
          <div style={{ fontSize: Math.round(20 * s), color: '#FB7185', fontWeight: 700 }}>Chenab</div>
          <div style={{ fontSize: Math.round(38 * s), fontWeight: 900, fontFamily: FONT_MONO, color: '#FDE047' }}>359 m</div>
        </div>
      </div>
    </div>
  );
};

const WindCutoffPhoneCard: React.FC<{ progress: number; s: number }> = ({ progress, s }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 14, stiffness: 140 } });
  const flip = Math.max(0, Math.min(1, (progress - 0.38) / 0.16));
  const isBlocked = flip > 0.5;
  const shake = isBlocked && flip < 0.9 ? Math.sin(progress * 90) * 6 : 0;

  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        top: '46%',
        transform: `translate(-50%, -50%) translateX(${shake}px) scale(${0.86 + 0.14 * enter})`,
        opacity: enter,
        width: Math.round(740 * s),
        borderRadius: Math.round(36 * s),
        padding: Math.round(34 * s),
        background: isBlocked ? 'rgba(69, 10, 15, 0.92)' : 'rgba(15, 23, 42, 0.9)',
        border: `2px solid ${isBlocked ? '#FB7185' : '#38BDF8'}`,
        boxShadow: isBlocked ? '0 24px 60px rgba(225, 29, 72, 0.38)' : '0 24px 60px rgba(0,0,0,0.65)',
        fontFamily: FONT_SANS,
        color: '#F8FAFC',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: Math.round(24 * s), fontWeight: 700, color: '#94A3B8', letterSpacing: '0.06em' }}>
          JAMMU — KASHMIR RAIL LINK
        </span>
        <span
          style={{
            padding: `${Math.round(6 * s)}px ${Math.round(14 * s)}px`,
            borderRadius: 999,
            fontSize: Math.round(20 * s),
            fontWeight: 800,
            background: isBlocked ? '#EF4444' : '#0EA5E9',
            color: '#FFFFFF',
          }}
        >
          {isBlocked ? '✕ WIND SHEAR ZONE' : 'ROUTE CHALLENGE'}
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: Math.round(24 * s) }}>
        <div>
          <div style={{ fontSize: Math.round(22 * s), color: '#CBD5E1' }}>South Bank</div>
          <div style={{ fontSize: Math.round(44 * s), fontWeight: 900 }}>BAKKAL</div>
        </div>
        <div style={{ flex: 1, margin: `0 ${Math.round(24 * s)}px`, borderTop: '3px dashed rgba(255,255,255,0.3)', position: 'relative' }}>
          <div
            style={{
              position: 'absolute',
              top: -Math.round(18 * s),
              left: '50%',
              transform: 'translateX(-50%)',
              background: '#090D16',
              padding: `0 ${Math.round(12 * s)}px`,
              fontSize: Math.round(24 * s),
              fontWeight: 800,
              color: isBlocked ? '#FB7185' : '#38BDF8',
              fontFamily: FONT_MONO,
            }}
          >
            359m DROP
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: Math.round(22 * s), color: '#CBD5E1' }}>North Bank</div>
          <div style={{ fontSize: Math.round(44 * s), fontWeight: 900 }}>KAURI</div>
        </div>
      </div>

      <div
        style={{
          marginTop: Math.round(26 * s),
          padding: `${Math.round(16 * s)}px ${Math.round(22 * s)}px`,
          borderRadius: Math.round(18 * s),
          background: isBlocked ? 'rgba(239, 68, 68, 0.24)' : 'rgba(56, 189, 248, 0.14)',
          fontSize: Math.round(28 * s),
          fontWeight: 700,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <span>{isBlocked ? 'Mountain gorge wind tunnel' : 'Highways cut off in winter'}</span>
        <span style={{ fontFamily: FONT_MONO, color: isBlocked ? '#FCA5A5' : '#7DD3FC' }}>
          {isBlocked ? '>100 km/h gusts' : 'All-weather rail needed'}
        </span>
      </div>
    </div>
  );
};

const AnemometerTelemetryCard: React.FC<{ progress: number; s: number }> = ({ progress, s }) => {
  const windSpeed = Math.round(interpolate(progress, [0, 0.55, 0.85, 1], [44, 96, 112, 92]));
  const alert = windSpeed >= 90;
  const pct = Math.min(1, windSpeed / 150);

  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        top: '44%',
        transform: 'translate(-50%, -50%)',
        width: Math.round(700 * s),
        background: 'rgba(6, 10, 20, 0.9)',
        backdropFilter: 'blur(12px)',
        border: `2px solid ${alert ? '#FB7185' : '#34D399'}`,
        borderRadius: Math.round(32 * s),
        padding: `${Math.round(32 * s)}px ${Math.round(36 * s)}px`,
        boxShadow: alert ? '0 0 60px rgba(251, 113, 133, 0.32)' : '0 20px 50px rgba(0,0,0,0.65)',
        fontFamily: FONT_SANS,
        color: '#F8FAFC',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontFamily: FONT_MONO, fontSize: Math.round(22 * s), color: '#94A3B8', fontWeight: 700 }}>
          ANEMOMETER · AUTO SIGNALING
        </div>
        <div
          style={{
            padding: `${Math.round(6 * s)}px ${Math.round(16 * s)}px`,
            borderRadius: 999,
            fontSize: Math.round(22 * s),
            fontWeight: 800,
            background: alert ? '#EF4444' : '#10B981',
            color: '#FFFFFF',
          }}
        >
          {alert ? 'TRAFFIC HALTED' : 'SPEED: 100 KM/H'}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginTop: Math.round(22 * s) }}>
        <div>
          <div style={{ fontSize: Math.round(24 * s), color: '#CBD5E1' }}>Live Gorge Wind Speed</div>
          <div
            style={{
              fontFamily: FONT_MONO,
              fontSize: Math.round(92 * s),
              fontWeight: 900,
              color: alert ? '#FB7185' : '#34D399',
              lineHeight: 1.0,
            }}
          >
            {windSpeed} <span style={{ fontSize: Math.round(36 * s), fontWeight: 700 }}>km/h</span>
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: Math.round(22 * s), color: '#94A3B8' }}>Safety Cutoff</div>
          <div style={{ fontFamily: FONT_MONO, fontSize: Math.round(42 * s), fontWeight: 800, color: '#FBBF24' }}>90 km/h</div>
        </div>
      </div>

      <div
        style={{
          marginTop: Math.round(24 * s),
          height: Math.round(20 * s),
          borderRadius: 999,
          background: 'rgba(148, 163, 184, 0.2)',
          overflow: 'hidden',
          position: 'relative',
        }}
      >
        <div
          style={{
            width: `${(pct * 100).toFixed(1)}%`,
            height: '100%',
            background: alert ? 'linear-gradient(90deg, #F59E0B, #EF4444)' : 'linear-gradient(90deg, #10B981, #38BDF8)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            left: '60%', // 90 / 150
            top: 0,
            bottom: 0,
            width: Math.round(4 * s),
            background: '#FDE047',
          }}
        />
      </div>
    </div>
  );
};

/* ---------- CTA Card Overlay ---------- */
const CtaInteractiveOverlay: React.FC<{
  progress: number;
  s: number;
  brandTitle: string;
  handle: string;
  prompt: string;
  keyword: string;
}> = ({ progress, s, brandTitle, handle, prompt, keyword }) => {
  const typedLen = Math.round(interpolate(progress, [0.22, 0.6], [0, keyword.length], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));
  const shown = keyword.slice(0, typedLen);
  const clicked = progress > 0.65;
  const pressScale = clicked && progress < 0.78 ? 0.92 : 1;

  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        bottom: Math.round(220 * s),
        transform: 'translateX(-50%)',
        width: Math.round(840 * s),
        textAlign: 'center',
        fontFamily: FONT_SANS,
        color: '#F8FAFC',
      }}
    >
      <div style={{ fontSize: Math.round(54 * s), fontWeight: 800, letterSpacing: '-0.02em' }}>{brandTitle}</div>
      <div style={{ fontSize: Math.round(30 * s), fontWeight: 600, color: '#94A3B8', marginTop: Math.round(6 * s) }}>{handle}</div>
      <div style={{ fontSize: Math.round(32 * s), fontWeight: 600, color: '#E2E8F0', marginTop: Math.round(54 * s) }}>{prompt}</div>

      <div
        style={{
          margin: `${Math.round(22 * s)}px auto 0`,
          width: Math.round(640 * s),
          height: Math.round(92 * s),
          borderRadius: Math.round(24 * s),
          background: 'rgba(15, 23, 42, 0.88)',
          border: '2px solid rgba(148, 163, 184, 0.3)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: `0 ${Math.round(18 * s)}px 0 ${Math.round(28 * s)}px`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: Math.round(14 * s), fontSize: Math.round(34 * s), fontWeight: 600 }}>
          <span style={{ opacity: 0.55 }}>💬</span>
          <span>{shown}</span>
          {progress < 0.65 && <span style={{ color: '#FBBF24' }}>|</span>}
        </div>
        <div
          style={{
            width: Math.round(58 * s),
            height: Math.round(58 * s),
            borderRadius: '50%',
            background: '#FBBF24',
            color: '#090D16',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: Math.round(32 * s),
            fontWeight: 900,
            transform: `scale(${pressScale})`,
            boxShadow: clicked ? '0 0 24px rgba(251, 191, 36, 0.7)' : 'none',
          }}
        >
          ↑
        </div>
      </div>

      <div
        style={{
          marginTop: Math.round(62 * s),
          display: 'flex',
          justifyContent: 'center',
          gap: Math.round(88 * s),
          color: '#64748B',
          fontSize: Math.round(26 * s),
          fontWeight: 600,
        }}
      >
        <div>♡ &nbsp;Like</div>
        <div>➤ &nbsp;Send</div>
        <div>＋ &nbsp;Follow</div>
      </div>
    </div>
  );
};

/* ---------- Single Beat Renderer ---------- */
const CAPTION_EMPH_RE = /(\b\d+(?:[.,]\d+)?(?:\s*(?:km\/h|tonnes?|crore|m|kg|s)\b|%)?|Eiffel Tower|Zone V|Chenab|1964|Pamban)/gi;

const renderKineticCaption = (text: string, accentColor: string) => {
  const parts = text.split(CAPTION_EMPH_RE);
  return parts.map((part, i) => {
    if (!part) return null;
    const isMatch = i % 2 === 1;
    return isMatch ? (
      <span key={i} style={{ color: accentColor === '#FB7185' ? '#FDE047' : '#38BDF8', fontWeight: 900 }}>
        {part}
      </span>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    );
  });
};

const DocBeatScene: React.FC<{
  beat: EditorialDocBeat;
  durationInFrames: number;
  deck: EditorialDocDeck;
  isFirst: boolean;
}> = ({ beat, durationInFrames, deck, isFirst }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const s = width / 1080;
  const p = Math.max(0, Math.min(1, frame / Math.max(1, durationInFrames - 1)));
  const acc = ACCENT_COLORS[beat.accent] || ACCENT_COLORS.blue;

  // 8-frame incoming zoom-snap transition on cuts (keep beat 0 crisp at frame 0)
  const enterT = Math.min(1, frame / 8);
  const enterEase = Easing.out(Easing.cubic)(enterT);
  const enterScale = isFirst ? 1 : interpolate(enterEase, [0, 1], [1.065, 1]);
  const enterOp = isFirst ? 1 : interpolate(enterEase, [0, 1], [0.58, 1]);

  const headlineSpring = spring({ frame, fps, config: { damping: 16, stiffness: 150 } });
  const mediaSrc = beat.media ? staticFile(beat.media) : '';
  const isVideoMedia = beat.media?.toLowerCase().endsWith('.mp4');

  // Dynamic 2-angle punch-zoom Ken Burns cut for still photography so no still lingers statically
  const isPhase2 = p >= 0.5;
  const imgScale = !isPhase2
    ? interpolate(p, [0, 0.5], beat.mediaCrop === 'top-clean' ? [1.14, 1.21] : [1.03, 1.11])
    : interpolate(p, [0.5, 1], beat.mediaCrop === 'top-clean' ? [1.31, 1.39] : [1.22, 1.31]);
  const imgTransX = !isPhase2 ? interpolate(p, [0, 0.5], [-10 * s, 6 * s]) : interpolate(p, [0.5, 1], [18 * s, -8 * s]);
  const imgObjPos =
    beat.mediaCrop === 'top-clean' ? (isPhase2 ? '54% 30%' : '50% 24%') : isPhase2 ? '56% 42%' : '50% 50%';
  const shutterFlash =
    beat.mode === 'media-ui' && !isVideoMedia && p >= 0.495 && p < 0.555
      ? interpolate(p, [0.495, 0.512, 0.555], [0, 0.24, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
      : 0;

  const wins = beat.subs?.length ? subWindows(beat.subs, beat.duration) : [];
  const tSec = frame / fps;
  const activeSubIdx = wins.length ? subIndexAt(wins, tSec) : 0;

  return (
    <AbsoluteFill style={{ background: '#060913', overflow: 'hidden', opacity: enterOp }}>
      {/* Visual Backdrop Layer with zoom-snap entrance */}
      <AbsoluteFill style={{ transform: `scale(${enterScale.toFixed(4)})` }}>
        {beat.mode === 'three-gorge' && <ThreeGorgeScene durationInFrames={durationInFrames} />}
        {beat.mode === 'three-xray' && <ThreeXrayScene durationInFrames={durationInFrames} />}
        {beat.mode === 'three-wind' && <ThreeWindScene durationInFrames={durationInFrames} />}
        {beat.mode === 'three-damper' && <ThreeDamperScene durationInFrames={durationInFrames} />}
        {beat.mode === 'cta-cube' && <ThreeCtaCube durationInFrames={durationInFrames} />}

        {(beat.mode === 'map-dem' || beat.mode === 'media-ui') && mediaSrc && (
          <AbsoluteFill>
            {isVideoMedia ? (
              <OffthreadVideo src={mediaSrc} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <Img
                src={mediaSrc}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  objectPosition: imgObjPos,
                  transform: `scale(${imgScale.toFixed(3)}) translateX(${imgTransX.toFixed(1)}px)`,
                  filter: beat.uiVariant === 'cyclone-1964' ? 'saturate(0.35) contrast(1.12) brightness(0.75)' : 'contrast(1.06) brightness(0.86)',
                }}
              />
            )}
          </AbsoluteFill>
        )}
      </AbsoluteFill>

      {/* Brief editorial shutter flash on mid-beat photo punch-zoom */}
      {shutterFlash > 0.01 && (
        <AbsoluteFill style={{ background: `rgba(255, 255, 255, ${shutterFlash.toFixed(3)})`, pointerEvents: 'none' }} />
      )}

      {/* Subtle top & bottom gradient scrims for crisp contrast without clutter */}
      {beat.mode !== 'cta-cube' && (
        <AbsoluteFill
          style={{
            pointerEvents: 'none',
            background:
              'linear-gradient(180deg, rgba(6,9,19,0.74) 0%, rgba(6,9,19,0.18) 26%, rgba(6,9,19,0.06) 56%, rgba(6,9,19,0.8) 100%)',
          }}
        />
      )}

      {/* Channel Handle Top Right */}
      {beat.mode !== 'cta-cube' && (
        <div
          style={{
            position: 'absolute',
            top: Math.round(58 * s),
            right: Math.round(52 * s),
            fontFamily: FONT_MONO,
            fontSize: Math.round(24 * s),
            fontWeight: 700,
            color: 'rgba(241, 245, 249, 0.78)',
            textShadow: '0 2px 10px rgba(0,0,0,0.85)',
          }}
        >
          {deck.channelHandle || '@TechDecoded30s'}
        </div>
      )}

      {/* Top Left Editorial Headline + Context Badge */}
      {beat.mode !== 'cta-cube' && (
        <div
          style={{
            position: 'absolute',
            top: Math.round(108 * s),
            left: Math.round(54 * s),
            right: Math.round(92 * s),
            opacity: headlineSpring,
            transform: `translateY(${(1 - headlineSpring) * 16}px)`,
          }}
        >
          <HighlightHeadline text={beat.headline} highlight={beat.highlight} color={acc.main} s={s} />
          {beat.subBadge && (
            <div
              style={{
                display: 'inline-block',
                marginTop: Math.round(18 * s),
                padding: `${Math.round(8 * s)}px ${Math.round(18 * s)}px`,
                borderRadius: Math.round(10 * s),
                background: 'rgba(6, 9, 19, 0.76)',
                border: '1px solid rgba(148, 163, 184, 0.28)',
                fontFamily: FONT_SANS,
                fontSize: Math.round(24 * s),
                fontWeight: 600,
                color: '#E2E8F0',
              }}
            >
              {beat.subBadge}
            </div>
          )}
        </div>
      )}

      {/* Animated SVG Leader Pointer Lines + Glowing Target Dots */}
      {beat.callouts?.some((c) => typeof c.targetX === 'number' && typeof c.targetY === 'number') && (
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
        >
          {beat.callouts.map((c, idx) => {
            if (typeof c.targetX !== 'number' || typeof c.targetY !== 'number') return null;
            const cIn = Math.max(0, Math.min(1, (p - (0.14 + idx * 0.14)) / 0.16));
            if (cIn <= 0.02) return null;
            const lineP = Math.min(1, cIn * 1.15);
            const x1 = (c.x / 100) * width;
            const y1 = (c.y / 100) * height;
            const tx = ((c.x + (c.targetX - c.x) * lineP) / 100) * width;
            const ty = ((c.y + (c.targetY - c.y) * lineP) / 100) * height;
            const pulseR = (13 + Math.sin(p * Math.PI * 8 + idx) * 2.5) * s;
            return (
              <g key={`ptr-${idx}`} opacity={cIn}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={tx}
                  y2={ty}
                  stroke="rgba(6, 9, 19, 0.8)"
                  strokeWidth={Math.round(7 * s)}
                  strokeLinecap="round"
                />
                <line
                  x1={x1}
                  y1={y1}
                  x2={tx}
                  y2={ty}
                  stroke={acc.main}
                  strokeWidth={Math.round(3.5 * s)}
                  strokeDasharray={`${Math.round(10 * s)} ${Math.round(6 * s)}`}
                  strokeLinecap="round"
                />
                {lineP > 0.72 && (
                  <>
                    <circle
                      cx={tx}
                      cy={ty}
                      r={pulseR}
                      fill="none"
                      stroke={acc.main}
                      strokeWidth={Math.round(2.5 * s)}
                      opacity={0.72}
                    />
                    <circle
                      cx={tx}
                      cy={ty}
                      r={Math.round(7 * s)}
                      fill={acc.main}
                      stroke="#FFFFFF"
                      strokeWidth={Math.round(2.5 * s)}
                    />
                  </>
                )}
              </g>
            );
          })}
        </svg>
      )}

      {/* Optional Floating Component Callout Pills */}
      {beat.callouts?.map((c, idx) => {
        const cIn = Math.max(0, Math.min(1, (p - (0.14 + idx * 0.14)) / 0.16));
        if (cIn <= 0.02) return null;
        return (
          <div
            key={idx}
            style={{
              position: 'absolute',
              left: `${c.x}%`,
              top: `${c.y}%`,
              transform: `translate(-50%, -50%) scale(${0.86 + 0.14 * cIn})`,
              opacity: cIn,
              padding: `${Math.round(9 * s)}px ${Math.round(18 * s)}px`,
              borderRadius: Math.round(10 * s),
              background: c.tone === 'accent' ? acc.main : 'rgba(15, 23, 42, 0.9)',
              color: c.tone === 'accent' ? '#090D16' : '#F8FAFC',
              border: c.tone === 'accent' ? 'none' : `1px solid ${acc.main}`,
              fontFamily: FONT_SANS,
              fontSize: Math.round(24 * s),
              fontWeight: 800,
              boxShadow: '0 8px 24px rgba(0,0,0,0.48)',
              whiteSpace: 'nowrap',
            }}
          >
            • {c.label}
          </div>
        );
      })}

      {/* UI Overlays */}
      {beat.uiVariant === 'specs-compare' && <SpecsCompareCard progress={p} s={s} />}
      {beat.uiVariant === 'wind-cutoff' && <WindCutoffPhoneCard progress={p} s={s} />}
      {beat.uiVariant === 'anemometer' && <AnemometerTelemetryCard progress={p} s={s} />}

      {/* Synced MapLibre Progress Slider Pill (clear of YT bottom + right bars) */}
      {beat.mapBar && (
        <div
          style={{
            position: 'absolute',
            left: Math.round(54 * s),
            right: Math.round(120 * s),
            bottom: Math.round(330 * s),
            background: 'rgba(6, 9, 19, 0.88)',
            backdropFilter: 'blur(12px)',
            border: '1px solid rgba(148, 163, 184, 0.3)',
            borderRadius: Math.round(22 * s),
            padding: `${Math.round(20 * s)}px ${Math.round(26 * s)}px`,
            fontFamily: FONT_SANS,
            color: '#F8FAFC',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: Math.round(26 * s), fontWeight: 800 }}>
            <span>{beat.mapBar.left}</span>
            <span>{beat.mapBar.right}</span>
          </div>
          <div
            style={{
              margin: `${Math.round(14 * s)}px 0`,
              height: Math.round(8 * s),
              borderRadius: 999,
              background: 'rgba(255, 255, 255, 0.16)',
              position: 'relative',
            }}
          >
            <div
              style={{
                width: `${Math.round(interpolate(p, [0.05, 0.92], [8, 92], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }))}%`,
                height: '100%',
                borderRadius: 999,
                background: 'linear-gradient(90deg, #F59E0B, #F97316)',
              }}
            />
            <div
              style={{
                position: 'absolute',
                left: `${interpolate(p, [0.05, 0.92], [8, 92], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }).toFixed(1)}%`,
                top: '50%',
                transform: 'translate(-50%, -50%)',
                width: Math.round(24 * s),
                height: Math.round(24 * s),
                borderRadius: '50%',
                background: '#FFFFFF',
                border: `${Math.round(5 * s)}px solid #F97316`,
                boxShadow: '0 0 18px rgba(249, 115, 22, 0.9)',
              }}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: Math.round(22 * s), fontWeight: 700, color: '#FDBA74' }}>
            <span>{beat.mapBar.statLeft}</span>
            <span>{beat.mapBar.statRight}</span>
          </div>
        </div>
      )}

      {/* Editorial Quote Overlay (clear of YT bottom + right bars) */}
      {beat.quote && (
        <div
          style={{
            position: 'absolute',
            left: Math.round(54 * s),
            right: Math.round(120 * s),
            bottom: Math.round(345 * s),
            background: 'rgba(9, 13, 24, 0.9)',
            backdropFilter: 'blur(14px)',
            borderLeft: `${Math.round(8 * s)}px solid ${acc.main}`,
            borderRadius: Math.round(18 * s),
            padding: `${Math.round(22 * s)}px ${Math.round(26 * s)}px`,
            fontFamily: FONT_SANS,
            color: '#F8FAFC',
            boxShadow: '0 16px 42px rgba(0,0,0,0.6)',
          }}
        >
          <div style={{ fontSize: Math.round(29 * s), fontWeight: 700, lineHeight: 1.3 }}>{beat.quote.text}</div>
          <div style={{ marginTop: Math.round(10 * s), fontSize: Math.round(23 * s), fontWeight: 800, color: acc.main }}>
            {beat.quote.author}
          </div>
          {beat.quote.meta && (
            <div style={{ fontSize: Math.round(19 * s), color: '#94A3B8', marginTop: Math.round(2 * s) }}>{beat.quote.meta}</div>
          )}
        </div>
      )}

      {/* Bottom-Left Source Attribution Card (inside YT safe zone above 235*s) */}
      {beat.source && beat.mode !== 'cta-cube' && (
        <div
          style={{
            position: 'absolute',
            left: Math.round(54 * s),
            bottom: Math.round(235 * s),
            maxWidth: beat.uiVariant === 'specs-compare' ? Math.round(455 * s) : Math.round(680 * s),
            background: 'rgba(6, 9, 19, 0.84)',
            backdropFilter: 'blur(10px)',
            border: '1px solid rgba(148, 163, 184, 0.28)',
            borderRadius: Math.round(14 * s),
            padding: `${Math.round(11 * s)}px ${Math.round(18 * s)}px`,
            fontFamily: FONT_SANS,
          }}
        >
          <div style={{ fontSize: Math.round(23 * s), fontWeight: 800, color: '#F8FAFC' }}>{beat.source.label}</div>
          {beat.source.detail && (
            <div style={{ fontSize: Math.round(19 * s), color: '#CBD5E1', marginTop: Math.round(2 * s) }}>{beat.source.detail}</div>
          )}
        </div>
      )}

      {/* Kinetic Burned-In Captions inside YouTube Shorts Safe Zone */}
      {deck.showCaptions && beat.subs?.[activeSubIdx] && beat.mode !== 'cta-cube' && (
        <div
          style={{
            position: 'absolute',
            left: Math.round(54 * s),
            right: Math.round(120 * s),
            bottom:
              beat.quote || beat.mapBar
                ? Math.round(555 * s)
                : beat.source
                  ? Math.round(375 * s)
                  : Math.round(255 * s),
            textAlign: 'center',
            fontFamily: FONT_SANS,
            fontSize: Math.round(30 * s),
            fontWeight: 700,
            lineHeight: 1.32,
            color: '#F8FAFC',
            textShadow: '0 3px 14px rgba(0,0,0,0.95)',
          }}
        >
          <span
            style={{
              display: 'inline-block',
              background: 'rgba(6, 9, 19, 0.84)',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              padding: `${Math.round(9 * s)}px ${Math.round(20 * s)}px`,
              borderRadius: Math.round(14 * s),
              boxShadow: '0 10px 26px rgba(0,0,0,0.55)',
            }}
          >
            {renderKineticCaption(beat.subs[activeSubIdx], acc.main)}
          </span>
        </div>
      )}

      {/* Closing CTA Overlay */}
      {beat.mode === 'cta-cube' && (
        <CtaInteractiveOverlay
          progress={p}
          s={s}
          brandTitle={deck.brandTitle || 'Tech Decoded'}
          handle={deck.channelHandle || '@TechDecoded30s'}
          prompt={deck.ctaPrompt || 'To get the detailed research, comment'}
          keyword={deck.ctaKeyword || 'bridge'}
        />
      )}
    </AbsoluteFill>
  );
};

export type EditorialDocReelProps = {
  deck: EditorialDocDeck;
  voice?: Record<string, { lines: number[][] }> | null;
};

export const EditorialDocReel: React.FC<EditorialDocReelProps> = ({ deck }) => {
  const { fps } = useVideoConfig();
  let startFrame = 0;

  return (
    <AbsoluteFill style={{ background: '#060913' }}>
      <Html5Audio src={staticFile(`audio/${deck.id}.wav`)} />
      {deck.beats.map((beat, idx) => {
        const durFrames = Math.max(1, Math.round(beat.duration * fps));
        const from = startFrame;
        startFrame += durFrames;
        return (
          <Sequence key={idx} from={from} durationInFrames={durFrames}>
            <DocBeatScene beat={beat} durationInFrames={durFrames} deck={deck} isFirst={idx === 0} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
