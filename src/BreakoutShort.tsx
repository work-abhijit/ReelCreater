import React from 'react';
import { ThreeCanvas } from '@remotion/three';
import {
  AbsoluteFill,
  Easing,
  Html5Audio,
  Img,
  OffthreadVideo,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type { Accent, BreakoutBeat, BreakoutShortDeck, PodcastClipWord } from './deck';
import { resolveScene3D } from './scenes3d';
import { BeatPunchContext } from './scenes3d/CameraRig';

export const FPS = 30;
const FONT_SANS = 'Inter, "Noto Sans Devanagari", "Segoe UI", system-ui, -apple-system, "Noto Color Emoji", sans-serif';
const FONT_MONO = '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';

const ACCENTS: Record<Accent, { main: string; ink: string; marker: string; tint: string }> = {
  amber: { main: '#FACC15', ink: '#0F172A', marker: 'rgba(250, 204, 21, 0.86)', tint: '#FEF3C7' },
  coral: { main: '#FB7185', ink: '#FFFFFF', marker: 'rgba(251, 113, 133, 0.78)', tint: '#FFE4E6' },
  blue: { main: '#38BDF8', ink: '#0F172A', marker: 'rgba(56, 189, 248, 0.72)', tint: '#E0F2FE' },
  emerald: { main: '#34D399', ink: '#0F172A', marker: 'rgba(52, 211, 153, 0.78)', tint: '#D1FAE5' },
  violet: { main: '#A78BFA', ink: '#FFFFFF', marker: 'rgba(167, 139, 250, 0.78)', tint: '#EDE9FE' },
};

const EASE_OUT = Easing.out(Easing.cubic);

export type BreakoutShortProps = {
  deck: BreakoutShortDeck;
};

type WordGroup = {
  from: number;
  to: number;
  words: PodcastClipWord[];
};

function groupRapidWords(words: PodcastClipWord[]): WordGroup[] {
  const groups: WordGroup[] = [];
  let cur: PodcastClipWord[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const prev = cur[cur.length - 1];
    const bigGap = prev && w.s - prev.e > 0.28;
    const endedPhrase = prev && /[.?!,;—:]$/.test(prev.w);
    const curChars = cur.reduce((s, x) => s + x.w.length, 0);
    if (cur.length >= 2 || (cur.length >= 1 && (bigGap || endedPhrase || curChars + w.w.length > 14))) {
      groups.push({ from: cur[0].s, to: Math.max(cur[cur.length - 1].e + 0.08, w.s), words: cur });
      cur = [];
    }
    cur.push(w);
  }
  if (cur.length) {
    groups.push({ from: cur[0].s, to: cur[cur.length - 1].e + 0.3, words: cur });
  }
  return groups;
}

const MarkerSpan: React.FC<{
  text: string;
  highlight?: string;
  markerColor: string;
  progress: number;
}> = ({ text, highlight, markerColor, progress }) => {
  const hi = (highlight || '').trim();
  const idx = hi ? text.toLowerCase().indexOf(hi.toLowerCase()) : -1;
  if (idx < 0) return <>{text}</>;
  const pct = Math.round(Math.max(0, Math.min(1, progress)) * 100);
  return (
    <>
      {text.slice(0, idx)}
      <span
        style={{
          backgroundImage: `linear-gradient(90deg, ${markerColor} ${pct}%, transparent ${pct}%)`,
          padding: '2px 8px',
          borderRadius: 6,
          boxDecorationBreak: 'clone',
          WebkitBoxDecorationBreak: 'clone',
        }}
      >
        {text.slice(idx, idx + hi.length)}
      </span>
      {text.slice(idx + hi.length)}
    </>
  );
};

const BeatBackdrop: React.FC<{
  beat: BreakoutBeat;
  idx: number;
  localSec: number;
  durationSec: number;
  accent: { main: string; ink: string; marker: string; tint: string };
}> = ({ beat, idx, localSec, durationSec, accent }) => {
  const media = beat.media || '';
  const isVideo = /\.(mp4|webm|mov)$/i.test(media);
  const p = Math.min(1, Math.max(0, localSec / Math.max(0.4, durationSec)));
  const zoomDir = idx % 2 === 0 ? [1.02, 1.15] : [1.14, 1.03];
  const scale = interpolate(p, [0, 1], zoomDir, { easing: EASE_OUT });
  const tx = idx % 2 === 0 ? interpolate(p, [0, 1], [-14, 16]) : interpolate(p, [0, 1], [16, -14]);
  const ty = idx % 3 === 0 ? interpolate(p, [0, 1], [8, -10]) : interpolate(p, [0, 1], [-10, 8]);

  return (
    <AbsoluteFill style={{ backgroundColor: '#0B101B' }}>
      {media ? (
        <AbsoluteFill
          style={{
            transform: `scale(${scale.toFixed(4)}) translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px)`,
          }}
        >
          {isVideo ? (
            <OffthreadVideo src={staticFile(media)} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : (
            <Img src={staticFile(media)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          )}
        </AbsoluteFill>
      ) : (
        <AbsoluteFill
          style={{
            background: `radial-gradient(circle at ${idx % 2 ? '75%' : '25%'} 28%, ${accent.main}33, #0B101B 68%)`,
          }}
        />
      )}
      <AbsoluteFill
        style={{
          background:
            beat.sceneType === 'full-zoom'
              ? 'linear-gradient(180deg, rgba(8,12,22,0.34) 0%, rgba(8,12,22,0.08) 38%, rgba(8,12,22,0.72) 72%, rgba(8,12,22,0.88) 100%)'
              : 'linear-gradient(180deg, rgba(8,12,22,0.52) 0%, rgba(8,12,22,0.36) 45%, rgba(8,12,22,0.84) 80%, rgba(8,12,22,0.92) 100%)',
        }}
      />
    </AbsoluteFill>
  );
};

export const BreakoutShort: React.FC<BreakoutShortProps> = ({ deck }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps;
  const total = Math.max(1, deck.duration || deck.beats.at(-1)?.to || 18);
  const acc = ACCENTS[deck.accent || 'amber'] || ACCENTS.amber;

  let beatIdx = deck.beats.findIndex((b) => t >= b.from && t < b.to);
  if (beatIdx < 0) beatIdx = t < (deck.beats[0]?.from ?? 0) ? 0 : deck.beats.length - 1;
  const beat = deck.beats[beatIdx] || deck.beats[0];
  const localSec = Math.max(0, t - beat.from);
  const beatDur = Math.max(0.4, beat.to - beat.from);
  const beatFrame = Math.round(localSec * fps);

  const isThreeDiorama = beat.sceneType === 'three-diorama';
  const cutLen = 2.25;
  const subCutIdx = Math.floor(localSec / cutLen);
  const subCutProgress = Math.min(1, (localSec % cutLen) / cutLen);
  const Scene3DComp = isThreeDiorama ? resolveScene3D(beat.scene3d || deck.scene3d, deck.id) : null;

  const enterSpr = spring({ frame: beatFrame, fps, config: { damping: 14, stiffness: 210 } });
  const punchScale = !isThreeDiorama && beatIdx > 0 && beatFrame < 6 ? interpolate(beatFrame, [0, 6], [1.055, 1], { easing: EASE_OUT }) : 1;
  const cutFlash = !isThreeDiorama && beatIdx > 0 && beatFrame < 4 ? interpolate(beatFrame, [0, 4], [0.24, 0], { extrapolateRight: 'clamp' }) : 0;

  const groups = React.useMemo(() => groupRapidWords(deck.words || []), [deck.words]);
  const activeGroup = groups.find((g) => t >= g.from - 0.03 && t <= g.to) || null;
  const progressPct = Math.min(100, Math.max(0, (t / total) * 100));

  return (
    <AbsoluteFill style={{ backgroundColor: isThreeDiorama ? '#080B12' : '#0B101B', fontFamily: FONT_SANS, overflow: 'hidden' }}>
      {isThreeDiorama && Scene3DComp ? (
        <ThreeCanvas
          width={width}
          height={height}
          camera={{ position: [2.6, -0.4, 7.2], fov: 42 }}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
        >
          <BeatPunchContext.Provider value={localSec}>
            <Scene3DComp
              deck={deck}
              beatIndex={beatIdx}
              beat={beat}
              localSec={localSec}
              beatDur={beatDur}
              globalSec={t}
              totalSec={total}
              subCutIdx={subCutIdx}
              subCutProgress={subCutProgress}
            />
          </BeatPunchContext.Provider>
        </ThreeCanvas>
      ) : (
        <AbsoluteFill style={{ transform: `scale(${punchScale.toFixed(4)})` }}>
          <BeatBackdrop beat={beat} idx={beatIdx} localSec={localSec} durationSec={beatDur} accent={acc} />
        </AbsoluteFill>
      )}

      {isThreeDiorama && beat.callout && (
        <div
          style={{
            position: 'absolute',
            top: '18%',
            left: 64,
            right: 112,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            pointerEvents: 'none',
            transform: `translateY(-50%) scale(${(0.92 + 0.08 * enterSpr).toFixed(4)})`,
            opacity: enterSpr,
            zIndex: 18,
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              background: 'rgba(8, 11, 18, 0.8)',
              border: `1px solid ${acc.main}`,
              borderRadius: 999,
              padding: '8px 20px',
              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.65)',
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 999,
                background: acc.main,
                boxShadow: `0 0 10px ${acc.main}`,
                flexShrink: 0,
              }}
            />
            <span
              style={{
                fontFamily: FONT_MONO,
                fontSize: 23,
                fontWeight: 800,
                color: '#F8FAFC',
                letterSpacing: 1.4,
                textTransform: 'uppercase',
              }}
            >
              {beat.callout}
            </span>
          </div>
          <div
            style={{
              width: 2,
              height: 16,
              background: `linear-gradient(180deg, ${acc.main}, transparent)`,
            }}
          />
        </div>
      )}

      {cutFlash > 0 && (
        <AbsoluteFill style={{ backgroundColor: '#FFFFFF', opacity: cutFlash, pointerEvents: 'none' }} />
      )}

      {/* Top progress bar & non-blocking kicker only on non-3D card beats */}
      {!isThreeDiorama && (
        <>
          <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 7, background: 'rgba(255,255,255,0.16)', zIndex: 20 }}>
            <div style={{ width: `${progressPct.toFixed(2)}%`, height: '100%', background: acc.main }} />
          </div>

          {beat.kicker && beat.sceneType !== 'editorial-card' && (
            <div
              style={{
                position: 'absolute',
                top: 130,
                left: 56,
                right: 56,
                display: 'flex',
                justifyContent: 'center',
                opacity: enterSpr,
                transform: `translateY(${((1 - enterSpr) * -14).toFixed(1)}px)`,
                zIndex: 10,
              }}
            >
              <div
                style={{
                  background: 'rgba(15, 23, 42, 0.88)',
                  border: `2px solid ${acc.main}`,
                  color: '#FFFFFF',
                  padding: '12px 28px',
                  borderRadius: 999,
                  fontSize: 30,
                  fontWeight: 900,
                  letterSpacing: 1.4,
                  textTransform: 'uppercase',
                  boxShadow: '0 10px 30px rgba(0,0,0,0.45)',
                }}
              >
                {beat.kicker}
              </div>
            </div>
          )}
        </>
      )}

      {/* Scene Mode 1: Editorial Newspaper / Highlighter Card (Cleo Abram / Vox style) */}
      {beat.sceneType === 'editorial-card' && (
        <div
          style={{
            position: 'absolute',
            top: 300,
            left: 54,
            right: 54,
            transform: `translateY(${((1 - enterSpr) * 26).toFixed(1)}px) scale(${(0.95 + 0.05 * enterSpr).toFixed(4)})`,
            opacity: enterSpr,
            background: '#FFFFFF',
            borderRadius: 28,
            padding: '38px 40px',
            boxShadow: '0 26px 70px rgba(0,0,0,0.58)',
            borderTop: `12px solid ${acc.main}`,
            zIndex: 10,
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 20,
              fontFamily: FONT_MONO,
              fontSize: 23,
              fontWeight: 800,
              color: '#475569',
              letterSpacing: 1.1,
              textTransform: 'uppercase',
            }}
          >
            <span>{beat.kicker || 'BREAKING REPORT'}</span>
            {beat.sourceLabel && <span style={{ color: '#0F172A', background: acc.tint, padding: '5px 14px', borderRadius: 8 }}>{beat.sourceLabel}</span>}
          </div>
          <div
            style={{
              fontSize: 54,
              lineHeight: 1.16,
              fontWeight: 900,
              color: '#0F172A',
              letterSpacing: -1.1,
            }}
          >
            <MarkerSpan
              text={beat.headline || beat.line}
              highlight={beat.highlight}
              markerColor={acc.marker}
              progress={Math.min(1, localSec / Math.min(1.1, beatDur * 0.65))}
            />
          </div>
        </div>
      )}

      {/* Scene Mode 2: Stat Slam (Fireship / Mrwhosetheboss giant shock metric) */}
      {beat.sceneType === 'stat-slam' && (
        <div
          style={{
            position: 'absolute',
            top: 340,
            left: 56,
            right: 56,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            transform: `scale(${interpolate(enterSpr, [0, 1], [0.76, 1]).toFixed(4)})`,
            opacity: enterSpr,
            zIndex: 10,
          }}
        >
          <div
            style={{
              background: 'rgba(9, 13, 22, 0.86)',
              border: `3px solid ${acc.main}`,
              borderRadius: 30,
              padding: '38px 48px',
              boxShadow: '0 24px 60px rgba(0,0,0,0.62)',
              maxWidth: '100%',
            }}
          >
            <div
              style={{
                fontSize: 132,
                lineHeight: 1,
                fontWeight: 900,
                color: acc.main,
                letterSpacing: -3,
                textShadow: '0 8px 30px rgba(0,0,0,0.75)',
              }}
            >
              {beat.statValue || beat.headline}
            </div>
            {beat.statLabel && (
              <div
                style={{
                  marginTop: 16,
                  fontSize: 36,
                  fontWeight: 800,
                  color: '#F8FAFC',
                  letterSpacing: 0.5,
                  textTransform: 'uppercase',
                }}
              >
                {beat.statLabel}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Scene Mode 3: VS Battle (Animated horizontal comparison bars) */}
      {beat.sceneType === 'vs-battle' && Array.isArray(beat.bars) && (
        <div
          style={{
            position: 'absolute',
            top: 290,
            left: 54,
            right: 54,
            background: 'rgba(15, 23, 42, 0.92)',
            border: '2px solid rgba(255,255,255,0.18)',
            borderRadius: 28,
            padding: '30px 34px',
            boxShadow: '0 24px 64px rgba(0,0,0,0.65)',
            transform: `translateY(${((1 - enterSpr) * 20).toFixed(1)}px)`,
            opacity: enterSpr,
            zIndex: 10,
          }}
        >
          <div style={{ fontSize: 36, fontWeight: 900, color: '#FFFFFF', marginBottom: 22, letterSpacing: -0.5 }}>
            {beat.headline || 'HEAD-TO-HEAD RESULT'}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {beat.bars.map((bar, bi) => {
              const barP = spring({
                frame: Math.max(0, beatFrame - bi * 3),
                fps,
                config: { damping: 16, stiffness: 150 },
              });
              const fillPct = Math.round(bar.value * barP);
              return (
                <div key={bar.name}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 7, fontSize: 30, fontWeight: 800, color: bar.winner ? acc.main : '#E2E8F0' }}>
                    <span>{bar.name}{bar.winner ? ' 👑' : ''}</span>
                    <span style={{ fontFamily: FONT_MONO }}>{bar.display}</span>
                  </div>
                  <div style={{ height: 24, borderRadius: 999, background: 'rgba(255,255,255,0.12)', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${fillPct}%`,
                        height: '100%',
                        borderRadius: 999,
                        background: bar.winner ? acc.main : '#64748B',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Scene Mode 4: Timeline Alert (NetworkChuck progressive attack/incident clock) */}
      {beat.sceneType === 'timeline-alert' && Array.isArray(beat.steps) && (
        <div
          style={{
            position: 'absolute',
            top: 290,
            left: 54,
            right: 54,
            background: '#FFFFFF',
            borderRadius: 28,
            padding: '30px 34px',
            boxShadow: '0 26px 70px rgba(0,0,0,0.6)',
            borderLeft: `12px solid ${acc.main}`,
            opacity: enterSpr,
            transform: `translateY(${((1 - enterSpr) * 20).toFixed(1)}px)`,
            zIndex: 10,
          }}
        >
          <div style={{ fontSize: 36, fontWeight: 900, color: '#0F172A', marginBottom: 18 }}>
            {beat.headline || 'TIMELINE'}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {beat.steps.map((st, si) => {
              const showAt = (si / Math.max(1, beat.steps!.length)) * (beatDur * 0.65);
              const vis = interpolate(localSec, [showAt, showAt + 0.16], [0.28, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
              const active = localSec >= showAt;
              return (
                <div
                  key={`${st.timeLabel}-${si}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 16,
                    opacity: vis,
                    transform: `scale(${active ? 1 : 0.97})`,
                    padding: '13px 16px',
                    borderRadius: 14,
                    background: active && st.danger ? '#FFE4E6' : active ? '#F1F5F9' : '#F8FAFC',
                  }}
                >
                  <span
                    style={{
                      fontFamily: FONT_MONO,
                      fontSize: 24,
                      fontWeight: 900,
                      padding: '6px 12px',
                      borderRadius: 10,
                      background: st.danger && active ? '#E11D48' : '#0F172A',
                      color: '#FFFFFF',
                      flexShrink: 0,
                    }}
                  >
                    {st.timeLabel}
                  </span>
                  <span style={{ fontSize: 28, fontWeight: 800, color: '#0F172A', lineHeight: 1.2 }}>
                    {st.text}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Scene Mode 5: Split Reveal (Myth vs Reality / Before vs After) */}
      {beat.sceneType === 'split-reveal' && beat.split && (
        <div
          style={{
            position: 'absolute',
            top: 300,
            left: 54,
            right: 54,
            display: 'flex',
            flexDirection: 'column',
            gap: 20,
            opacity: enterSpr,
            transform: `scale(${(0.94 + 0.06 * enterSpr).toFixed(4)})`,
            zIndex: 10,
          }}
        >
          <div style={{ background: '#0F172A', border: '2px solid rgba(255,255,255,0.22)', borderRadius: 24, padding: '28px 32px', boxShadow: '0 16px 40px rgba(0,0,0,0.5)' }}>
            <div style={{ fontFamily: FONT_MONO, fontSize: 23, fontWeight: 900, color: '#FB7185', marginBottom: 8 }}>{beat.split.leftTag}</div>
            <div style={{ fontSize: 42, fontWeight: 900, color: '#F8FAFC', lineHeight: 1.15 }}>{beat.split.leftText}</div>
          </div>
          <div style={{ background: '#FFFFFF', border: `4px solid ${acc.main}`, borderRadius: 24, padding: '28px 32px', boxShadow: '0 18px 48px rgba(0,0,0,0.55)' }}>
            <div style={{ fontFamily: FONT_MONO, fontSize: 23, fontWeight: 900, color: '#0F172A', marginBottom: 8 }}>{beat.split.rightTag}</div>
            <div style={{ fontSize: 44, fontWeight: 900, color: '#0F172A', lineHeight: 1.15 }}>{beat.split.rightText}</div>
          </div>
        </div>
      )}

      {/* Center-Safe 2-Word Rhythmic Captions (y = 62%-70% safe zone for three-diorama) */}
      {activeGroup && (
        <div
          style={{
            position: 'absolute',
            left: isThreeDiorama ? 84 : 48,
            right: isThreeDiorama ? 142 : 48,
            ...(isThreeDiorama ? { top: '65%', transform: 'translateY(-50%)' } : { bottom: 470 }),
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '14px 26px',
            textAlign: 'center',
            zIndex: 18,
          }}
        >
          {activeGroup.words.map((w, wi) => {
            const spoken = t >= w.s - 0.02;
            const current = t >= w.s - 0.02 && t <= w.e + 0.06;
            const isHi = Boolean(w.hi || current);
            return (
              <span
                key={`${w.w}-${wi}-${w.s}`}
                style={{
                  display: 'inline-block',
                  padding: '0 4px',
                  fontSize: isThreeDiorama ? 72 : 74,
                  lineHeight: 1.08,
                  fontWeight: 900,
                  textTransform: 'uppercase',
                  letterSpacing: 0.4,
                  color: isHi ? acc.main : spoken ? '#FFFFFF' : 'rgba(255,255,255,0.88)',
                  transform: current ? 'scale(1.07)' : 'scale(1)',
                  paintOrder: 'stroke fill',
                  WebkitTextStroke: isThreeDiorama ? '10px #080B12' : '0px transparent',
                  textShadow:
                    '-4px -4px 0 #090D16, 4px -4px 0 #090D16, -4px 4px 0 #090D16, 4px 4px 0 #090D16, 0 10px 28px rgba(0,0,0,0.95)',
                }}
              >
                {w.w}
              </span>
            );
          })}
        </div>
      )}

      {/* Channel badge omitted in three-diorama mode to maintain zero HUD clutter */}
      {!isThreeDiorama && (
        <div
          style={{
            position: 'absolute',
            left: 56,
            right: 56,
            bottom: 330,
            display: 'flex',
            justifyContent: 'center',
            zIndex: 12,
            opacity: 0.78,
          }}
        >
          <div
            style={{
              fontFamily: FONT_MONO,
              fontSize: 22,
              fontWeight: 700,
              color: '#E2E8F0',
              background: 'rgba(9, 13, 22, 0.58)',
              padding: '6px 16px',
              borderRadius: 999,
              letterSpacing: 0.8,
            }}
          >
            {deck.channelHandle || '@TechDecoded30s'}
          </div>
        </div>
      )}

      {deck.audioFile && <Html5Audio src={staticFile(deck.audioFile)} />}
    </AbsoluteFill>
  );
};
