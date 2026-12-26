import React from 'react';
import { AbsoluteFill, Easing, Html5Audio, Img, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { karaoke, leadOf, subIndexAt, words } from './timing.mjs';
import type { StoryDeck } from './deck';

const FONT = 'Inter, "Noto Sans Devanagari", "Segoe UI", system-ui, -apple-system, "Noto Color Emoji", sans-serif';
const EASE_OUT = Easing.out(Easing.cubic);
const EASE_IN_OUT = Easing.inOut(Easing.cubic);

const ACCENTS: Record<string, { bg: string; glow: string; pill: string; text: string }> = {
  coral: { bg: '#2A0A14', glow: '#FB7185', pill: '#EF4444', text: '#FFFFFF' },
  amber: { bg: '#241604', glow: '#FACC15', pill: '#FACC15', text: '#090D16' },
  blue: { bg: '#071B33', glow: '#38BDF8', pill: '#38BDF8', text: '#090D16' },
  emerald: { bg: '#052319', glow: '#34D399', pill: '#10B981', text: '#090D16' },
  violet: { bg: '#1B0E33', glow: '#A78BFA', pill: '#8B5CF6', text: '#FFFFFF' },
};

export type MediaSlot = string | { kind: 'image' | 'video'; src: string } | null;

export type ViralShortProps = {
  deck: StoryDeck;
  voice?: Record<string, { lines: number[][] }> | null;
  broll?: MediaSlot[] | null;
};

function resolveMediaSlot(slot: MediaSlot, sceneImage?: string): { kind: 'image' | 'video'; src: string } | null {
  if (sceneImage) return { kind: 'image', src: sceneImage };
  if (!slot) return null;
  if (typeof slot === 'string') {
    return { kind: /\.(png|jpe?g|webp)$/i.test(slot) ? 'image' : 'video', src: slot };
  }
  return slot;
}

/**
 * Viral 3D Visual Storytelling & B-Roll Composition:
 * - Full-bleed 9:16 3D Pixar/cutaway scenes (or <OffthreadVideo> B-roll) with varied camera choreography + micro-shake
 * - 0-3s Bold Black-Stroked Opening Poster Hook Banner (matches 4M+ Hindi 3D Shorts style)
 * - Dynamic visual focal HUD (glowing danger target on alert/split, live counter on meter, ambient particles, cut flash)
 * - Zero-box clean black-outlined 3-word Hormozi/TikTok captions in the eye-lock zone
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
  const media = resolveMediaSlot(broll?.[bi] ?? null, cur.b.sceneImage);
  const isImageScene = media?.kind === 'image';
  const isProcVideo = media?.kind === 'video' && media.src.includes('proc-');

  // Dynamic 3D perspective camera choreography with crisp impact zoom-punch on beat entry
  const camVariant = bi % 4;
  const punchEase = interpolate(local, [0, 11], [1, 0], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const zoomRange: [number, number] =
    bi === 0
      ? [1.18, 1.04]
      : camVariant === 1
        ? [1.03, 1.15]
        : camVariant === 2
          ? [1.13, 1.04]
          : [1.04, 1.16];
  const baseScale = interpolate(local, [0, beatFrames], zoomRange, {
    easing: EASE_IN_OUT,
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const camScale = baseScale + punchEase * (bi === 0 ? 0.08 : 0.045);
  const panX = interpolate(
    local,
    [0, beatFrames],
    bi === 0 ? [0, 0] : camVariant === 1 ? [26, -26] : camVariant === 2 ? [-22, 20] : [18, -18],
    { easing: EASE_IN_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
  );
  const panY = interpolate(
    local,
    [0, beatFrames],
    bi === 0 ? [0, -16] : camVariant === 1 ? [16, -20] : [-14, 16],
    { easing: EASE_IN_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
  );
  const tiltY = bi === 0 ? Math.sin(t * 2.2) * 1.4 : (camVariant % 2 === 0 ? 1 : -1) * interpolate(local, [0, beatFrames], [-1.8, 1.8], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const tiltX = Math.cos(t * 1.9 + bi) * 1.1;

  // Camera shake on Beat 0 impact opening & danger/alert beats
  const shakeEnv =
    bi === 0 && lt < 0.45
      ? (1 - lt / 0.45) * 18
      : cur.b.visual?.kind === 'alert' && lt < 0.65
        ? (1 - lt / 0.65) * 14
        : 0;
  const shakeX = shakeEnv > 0.2 ? Math.sin(lt * 72) * shakeEnv : 0;
  const shakeY = shakeEnv > 0.2 ? Math.cos(lt * 61) * shakeEnv * 0.75 : 0;

  // Beat-cut crisp white flash (first 4 frames of each beat after Beat 0)
  const cutFlash = bi > 0 && local < 4 ? (1 - local / 4) * 0.34 : 0;

  // 3-word chunked captions synced to voice timestamps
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

  // Opening Hook Banner (Beat 0, 0.0s -> 3.2s; visible on frame 0 for feed/poster hook!)
  const hookVisible = bi === 0 && lt < 3.4;
  const hookExit = lt > 2.8 ? interpolate(lt, [2.8, 3.4], [1, 0], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : 1;
  const hookScale = bi === 0 ? 1 + 0.03 * Math.sin(lt * 8) : 1;

  // Animated top/center visual focal indicator on scene beats
  const visualKind = cur.b.visual?.kind || 'hero';
  const pop = spring({ frame: local, fps, config: { damping: 12, stiffness: 150 } });
  const floatY = Math.sin(t * 3.4) * 10;
  const meterVal =
    visualKind === 'meter' && cur.b.visual?.metricTo != null
      ? Math.round(
          interpolate(local, [4, Math.max(8, Math.round(beatFrames * 0.6))], [cur.b.visual.metricFrom ?? 0, cur.b.visual.metricTo], {
            easing: EASE_OUT,
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          }),
        )
      : null;

  const sceneTxt = `${cur.b.badge || ''} ${cur.b.headlineTop || ''} ${cur.b.headlineBottom || ''} ${cur.b.visual?.label || ''}`.toLowerCase();
  const isShieldScene = /shield|code|lock|bms|chip|safe|protect|callback|limit/.test(sceneTxt);
  const isWaveScene = !isShieldScene && /voice|aawaz|clone|sound|audio|mic|3 sec/.test(sceneTxt);

  return (
    <AbsoluteFill style={{ background: '#05070E', fontFamily: FONT, overflow: 'hidden' }}>
      {/* Layer 1: Full-Bleed 9:16 3D Scene Illustration OR <OffthreadVideo> B-Roll with 3D Perspective Camera Rig */}
      <AbsoluteFill
        style={{
          transform: `perspective(1200px) rotateX(${tiltX.toFixed(2)}deg) rotateY(${tiltY.toFixed(2)}deg) translate(${(panX + shakeX).toFixed(1)}px, ${(panY + shakeY).toFixed(1)}px) scale(${camScale.toFixed(4)})`,
        }}
      >
        {media?.kind === 'image' ? (
          <Img
            src={staticFile(media.src)}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : media?.kind === 'video' ? (
          <OffthreadVideo
            src={staticFile(media.src)}
            muted
            style={{ width: '100%', height: '100%', objectFit: 'cover', filter: isProcVideo ? 'none' : 'brightness(0.78) contrast(1.08)' }}
          />
        ) : (
          <AbsoluteFill
            style={{
              background: `radial-gradient(circle at ${50 + Math.sin(t * 1.4) * 16}% ${38 + Math.cos(t * 1.1) * 12}%, ${acc.bg} 0%, #070A14 58%, #030408 100%)`,
            }}
          />
        )}
      </AbsoluteFill>

      {/* Layer 2: Continuous Atmospheric Particles + Edge Contrast Scrims (keeps 3D art crisp) */}
      <AbsoluteFill
        style={{
          background:
            'linear-gradient(180deg, rgba(0,0,0,0.52) 0%, rgba(0,0,0,0.06) 24%, rgba(0,0,0,0.05) 60%, rgba(0,0,0,0.72) 86%, rgba(0,0,0,0.88) 100%)',
          pointerEvents: 'none',
        }}
      />
      <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
          const py = 1850 - ((t * (135 + i * 24) + i * 235) % 1800);
          const px = 90 + i * 130 + Math.sin(t * 2.4 + i) * 32;
          return <circle key={i} cx={px} cy={py} r={3.5 + (i % 3) * 2} fill={acc.glow} opacity={isImageScene ? 0.42 : 0.52} />;
        })}

        {/* Speed lines on alert/crash beats */}
        {isImageScene && visualKind === 'alert' && (
          <g opacity={0.28}>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <line
                key={i}
                x1={100 + i * 175}
                y1={60 + ((t * 1500 + i * 220) % 900)}
                x2={100 + i * 175}
                y2={300 + ((t * 1500 + i * 220) % 900)}
                stroke="#FACC15"
                strokeWidth={4}
              />
            ))}
          </g>
        )}

        {/* Timed off-face danger edge bracket + red corner warning pulse on danger beats */}
        {isImageScene && bi > 0 && (visualKind === 'alert' || visualKind === 'split') && lt > 0.8 && (
          <g opacity={0.85 * Math.min(1, (lt - 0.8) / 0.25)}>
            <rect
              x={36}
              y={104}
              width={1008}
              height={1712}
              rx={38}
              fill="none"
              stroke="#EF4444"
              strokeWidth={10}
              opacity={0.32 + 0.28 * Math.sin(t * 10)}
            />
          </g>
        )}
      </svg>

      {/* Rich Animated Diagram Scene Fallback ONLY when no custom 3D scene image & no stock video */}
      {(!media || isProcVideo) && (
        <div
          style={{
            position: 'absolute',
            top: 230,
            left: 56,
            right: 56,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            opacity: pop,
          }}
        >
          {/* High-impact scene headline banner */}
          {cur.b.headlineTop && (
            <div
              style={{
                padding: '8px 22px',
                borderRadius: 10,
                background: '#DC2626',
                border: '3px solid #FFFFFF',
                color: '#FFFFFF',
                fontSize: 26,
                fontWeight: 900,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                boxShadow: '0 10px 24px rgba(0,0,0,0.6)',
                marginBottom: 12,
              }}
            >
              {cur.b.headlineTop}
            </div>
          )}
          {cur.b.headlineBottom && (
            <div
              style={{
                fontSize: 54,
                fontWeight: 900,
                lineHeight: 1.06,
                color: '#FACC15',
                textAlign: 'center',
                textTransform: 'uppercase',
                paintOrder: 'stroke fill',
                WebkitTextStroke: '9px #000000',
                textShadow: '0 10px 24px rgba(0,0,0,0.9)',
                marginBottom: 28,
              }}
            >
              {cur.b.headlineBottom}
            </div>
          )}

          {/* Animated SVG schematic card tailored to voice-wave, security-shield, or crisis */}
          <div
            style={{
              width: 780,
              height: 490,
              borderRadius: 34,
              background: 'rgba(8,13,26,0.78)',
              border: `3px solid ${acc.glow}88`,
              boxShadow: `0 24px 60px rgba(0,0,0,0.75), inset 0 0 60px ${acc.glow}22`,
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              transform: `translateY(${((1 - pop) * 28 + floatY * 0.6).toFixed(1)}px)`,
            }}
          >
            <svg width="700" height="310" viewBox="0 0 700 310">
              {isWaveScene ? (
                <>
                  {/* Animated 19-bar stereo voice-clone frequency waveform */}
                  {Array.from({ length: 19 }).map((_, wi) => {
                    const barH = 38 + Math.abs(Math.sin(t * 7.5 + wi * 0.55) * Math.cos(t * 3.1 - wi * 0.3)) * 185;
                    const x = 68 + wi * 30;
                    const barCol = wi < 9 ? '#38BDF8' : '#FB7185';
                    return (
                      <rect
                        key={wi}
                        x={x}
                        y={155 - barH / 2}
                        width={16}
                        height={barH}
                        rx={8}
                        fill={barCol}
                        opacity={0.9}
                      />
                    );
                  })}
                  <circle cx={350} cy={155} r={88 + Math.sin(t * 6) * 8} fill="none" stroke="#FACC15" strokeWidth={3} strokeDasharray="14 10" opacity={0.7} />
                </>
              ) : isShieldScene ? (
                <>
                  {/* Animated Dual-Node Protected Bridge + Blocking Bolt Arc */}
                  <rect x={60} y={85} width={120} height={160} rx={20} fill="#0F172A" stroke="#38BDF8" strokeWidth={5} />
                  <circle cx={120} cy={222} r={8} fill="#38BDF8" />
                  <rect x={520} y={85} width={120} height={160} rx={20} fill="#0F172A" stroke="#34D399" strokeWidth={5} />
                  <circle cx={580} cy={222} r={8} fill="#34D399" />
                  <path
                    d="M 190,155 Q 350,65 510,155"
                    fill="none"
                    stroke="#34D399"
                    strokeWidth={6}
                    strokeDasharray="16 12"
                    strokeDashoffset={-t * 140}
                  />
                  <circle cx={350} cy={125} r={72 + Math.sin(t * 5) * 6} fill="rgba(16,185,129,0.22)" stroke="#34D399" strokeWidth={5} />
                </>
              ) : (
                <>
                  {/* Concentric glowing kinetic hazard / physics rings */}
                  {[0, 1, 2].map((ri) => {
                    const pr = ((t * 1.1 + ri * 0.33) % 1);
                    return (
                      <circle
                        key={ri}
                        cx={350}
                        cy={155}
                        r={50 + pr * 135}
                        fill="none"
                        stroke={acc.glow}
                        strokeWidth={5}
                        opacity={(1 - pr) * 0.7}
                      />
                    );
                  })}
                </>
              )}
            </svg>
            <div style={{ position: 'absolute', top: 132, fontSize: 112, lineHeight: 1, filter: `drop-shadow(0 14px 28px ${acc.glow}88)` }}>
              {cur.b.visual?.emoji || '⚡'}
            </div>
            {cur.b.visual?.label && (
              <div
                style={{
                  marginTop: -6,
                  padding: '10px 30px',
                  borderRadius: 999,
                  background: '#0F172A',
                  border: `3px solid ${acc.glow}`,
                  color: '#FFFFFF',
                  fontSize: 30,
                  fontWeight: 900,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                }}
              >
                {meterVal !== null
                  ? `${cur.b.visual.metricPrefix || ''}${meterVal}${cur.b.visual.metricUnit || ''}`
                  : cur.b.visual.label}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Beat 0 Live Motion Corner HUD for Mute Scrollers (keeps character faces unobstructed) */}
      {isImageScene && bi === 0 && cur.b.visual?.metricTo != null && (
        <div
          style={{
            position: 'absolute',
            top: 392,
            right: 44,
            padding: '10px 20px',
            borderRadius: 16,
            background: 'rgba(12,16,28,0.86)',
            border: '3px solid #EF4444',
            boxShadow: '0 12px 28px rgba(239,68,68,0.45)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            transform: `scale(${(1 + 0.04 * Math.sin(t * 14)).toFixed(3)})`,
          }}
        >
          <span style={{ fontSize: 18, fontWeight: 900, color: '#FCA5A5', letterSpacing: '0.1em' }}>
            {cur.b.visual.label || 'ALERT'}
          </span>
          <span style={{ fontSize: 44, fontWeight: 900, color: '#FFFFFF', lineHeight: 1.05, fontVariantNumeric: 'tabular-nums' }}>
            {cur.b.visual.metricPrefix || ''}
            {Math.round(interpolate(local, [0, Math.max(12, Math.round(beatFrames * 0.65))], [cur.b.visual.metricFrom ?? 5, cur.b.visual.metricTo], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }))}
            {cur.b.visual.metricUnit || ''}
          </span>
        </div>
      )}

      {/* Compact Beat Stat / Meter Callout Stamp over 3D scenes (Beats 1..N) */}
      {isImageScene && bi > 0 && (meterVal !== null || cur.b.visual?.label) && (
        <div
          style={{
            position: 'absolute',
            top: 128,
            left: 52,
            right: 52,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 10,
            opacity: pop,
            transform: `translateY(${((1 - pop) * 18).toFixed(1)}px) scale(${(0.9 + 0.1 * pop).toFixed(3)})`,
          }}
        >
          <div
            style={{
              padding: '10px 28px',
              borderRadius: 16,
              background: visualKind === 'alert' || visualKind === 'split' ? '#DC2626' : visualKind === 'cards' ? '#10B981' : '#FACC15',
              color: visualKind === 'alert' || visualKind === 'split' ? '#FFFFFF' : '#090D16',
              border: '4px solid #090D16',
              boxShadow: '0 14px 30px rgba(0,0,0,0.65)',
              fontSize: 38,
              fontWeight: 900,
              letterSpacing: '0.03em',
              textTransform: 'uppercase',
            }}
          >
            {meterVal !== null
              ? `${cur.b.visual.metricPrefix || ''}${meterVal}${cur.b.visual.metricUnit || ''}`
              : cur.b.visual.label}
          </div>
          {meterVal !== null && cur.b.visual?.metricTo != null && (
            <div style={{ width: 320, height: 12, borderRadius: 999, background: 'rgba(9,13,22,0.82)', border: '2px solid rgba(255,255,255,0.45)', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${Math.min(100, Math.max(8, (meterVal / Math.max(1, cur.b.visual.metricTo)) * 100))}%`,
                  height: '100%',
                  background: '#FACC15',
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* Top Progress Hairline */}
      <div style={{ position: 'absolute', top: 68, left: 48, right: 48, height: 6, borderRadius: 4, background: 'rgba(255,255,255,0.2)', overflow: 'hidden' }}>
        <div style={{ width: `${Math.min(100, (frame / Math.max(1, durationInFrames)) * 100)}%`, height: '100%', background: '#FACC15' }} />
      </div>

      {/* Layer 3A: 3-Second Viral Opening Hook Banner (Beat 0, high-stroke 3D-View-Hindi style) */}
      {hookVisible && (
        <div
          style={{
            position: 'absolute',
            top: 148,
            left: 44,
            right: 44,
            textAlign: 'center',
            opacity: hookExit,
            transform: `scale(${hookScale.toFixed(3)}) rotate(-1.2deg)`,
          }}
        >
          <div
            style={{
              display: 'inline-block',
              padding: '10px 26px',
              borderRadius: 12,
              background: '#DC2626',
              border: '4px solid #FFFFFF',
              color: '#FFFFFF',
              fontSize: 30,
              fontWeight: 900,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              boxShadow: '0 10px 26px rgba(0,0,0,0.7)',
              marginBottom: 10,
            }}
          >
            {cur.b.headlineTop}
          </div>
          <div
            style={{
              fontSize: 70,
              fontWeight: 900,
              lineHeight: 1.06,
              color: '#FACC15',
              textTransform: 'uppercase',
              paintOrder: 'stroke fill',
              WebkitTextStroke: '11px #000000',
              textShadow: '0 10px 28px rgba(0,0,0,0.95)',
            }}
          >
            {cur.b.headlineBottom}
          </div>
        </div>
      )}

      {/* Layer 3B: Crisp Black-Stroked 3-Word Captions (raised safe zone above mobile Shorts UI) */}
      <div
        style={{
          position: 'absolute',
          left: 44,
          right: 44,
          bottom: 415,
          textAlign: 'center',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          alignItems: 'center',
          gap: '12px 28px',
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
                padding: '0 6px',
                fontSize: 64,
                fontWeight: 900,
                lineHeight: 1.1,
                textTransform: 'uppercase',
                letterSpacing: '0.01em',
                color: isActive ? '#FACC15' : '#FFFFFF',
                paintOrder: 'stroke fill',
                WebkitTextStroke: '9px #000000',
                textShadow: '0 10px 26px rgba(0,0,0,0.95)',
                transform: isActive ? 'scale(1.06) translateY(-3px)' : 'scale(1)',
              }}
            >
              {wordText}
            </span>
          );
        })}
      </div>

      {/* Layer 4 & 5: Beat-Cut Flash + Subtle Cinema Vignette */}
      {cutFlash > 0 && <AbsoluteFill style={{ backgroundColor: '#FFFFFF', opacity: cutFlash, pointerEvents: 'none' }} />}
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse at center, transparent 58%, rgba(0,0,0,0.44) 100%)', pointerEvents: 'none' }} />

      <Html5Audio src={staticFile(`audio/${deck.id}.wav`)} />
    </AbsoluteFill>
  );
};
