// Remotion composition: the same stage.css, the same beat builders and the same timed-attribute engine as the studio
// (src/engine.mjs), driven by the frame number instead of requestAnimationFrame. CSS transitions/animations are
// switched off (.vid) and their motion is computed per frame, so any frame renders identically in any order.
import './stage.css';
import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { AbsoluteFill, Html5Audio, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { beatList, beatTiming, isStoryDeck, subIndexAt } from './timing.mjs';
import { BUILD, headHTML, TIMED, applyTimed, glowOpacities, easeOut } from './engine.mjs';
import { StoryReel } from './StoryReel';
import type { AnyDeck, Deck, StoryDeck } from './deck';

export const FPS = 30;
/** Per-beat word times from the voiceover (scripts/make-voice.mjs); null = estimate them. */
export type VoiceLines = Record<string, { lines: number[][] }> | null;
export type ReelProps = { deck: AnyDeck; voice?: VoiceLines };
type Win = { from: number; to: number; words: { w: string; at: number }[] };

const VIDEO_CSS = `
.stage.vid,.stage.vid *,.stage.vid *::before,.stage.vid *::after{transition:none!important;animation:none!important}
.stage.vid .route .line::after{top:var(--rt,40px)}
.stage.vid .sconn::after{top:var(--ft,-3px);opacity:var(--fo,0)}
.stage.vid .hudrow .ser::before{opacity:var(--blink,1)}
`;

type Timing = Record<string, any>;
const timingOf = beatTiming as unknown as (type: string, b: unknown, vb?: unknown) => Timing & { wins: Win[] };
const BUILDERS = BUILD as unknown as Record<string, (b: unknown, T: Timing) => string>;

export const Reel: React.FC<ReelProps> = ({ deck, voice = null }) => {
  if (isStoryDeck(deck)) {
    return <StoryReel deck={deck as StoryDeck} voice={voice} />;
  }
  return <LegacyReel deck={deck as Deck} voice={voice} />;
};

const LegacyReel: React.FC<{ deck: Deck; voice?: VoiceLines }> = ({ deck, voice = null }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;

  const plan = useMemo(() => {
    let acc = 0;
    const beats = beatList(deck).map((b: any) => {
      const T = timingOf(b.type, b, b.voice ?? voice?.[b.type]); // choreography + subtitles follow the narration
      const start = acc;
      acc += b.duration;
      return { b, start, head: headHTML(b), scene: BUILDERS[b.type](b, T), wins: T.wins,
        glow: (T.glow as [number, string][]).map(([at, tone]) => [start + at, tone] as [number, string]) };
    });
    return { beats, total: acc, glow: beats.flatMap((x) => x.glow) };
  }, [deck, voice]);

  let i = plan.beats.findIndex((x) => t < x.start + x.b.duration);
  if (i < 0) i = plan.beats.length - 1;
  const cur = plan.beats[i], lt = t - cur.start;

  const sceneRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (sceneRef.current) applyTimed(sceneRef.current.querySelectorAll(TIMED), lt, true);
  });

  const enter = easeOut(lt / 0.5);
  const motion = cur.b.motion as { cameraTarget?: string; emphasis?: string; transition?: string } | undefined;
  // The opening beat is a hard cut: frame 0 is what the Shorts feed shows first, so it must not be a black fade-in.
  const enterStyle = i === 0 || motion?.transition === 'cut'
    ? { opacity: 1, transform: 'none' }
    : motion?.transition === 'zoom'
    ? { opacity: enter, transform: enter >= 1 ? 'none' : `scale(${(0.95 + 0.05 * enter).toFixed(4)})` }
    : { opacity: enter, transform: enter >= 1 ? 'none' : `translateY(${(10 * (1 - enter)).toFixed(2)}px)` };
  // Optional spring-smooth camera focus on .scene (GPU transform only; zero layout thrashing).
  const camTarget = motion?.cameraTarget && motion.cameraTarget !== 'none' ? motion.cameraTarget : null;
  const camP = camTarget ? easeOut((lt - 0.35) / Math.max(1.2, cur.b.duration * 0.6)) : 0;
  const camScale = camTarget ? (motion?.emphasis === 'intense' ? 0.045 : 0.025) * camP : 0;
  const camY = camTarget === 'top' ? 6 * camP : camTarget === 'bottom' ? -6 * camP : 0;
  const sceneTransform = camTarget
    ? `scale(${(1 + camScale).toFixed(4)}) translateY(${camY.toFixed(2)}px)`
    : enterStyle.transform;
  const sceneStyle = { opacity: enterStyle.opacity, transform: sceneTransform };
  const si = subIndexAt(cur.wins, lt);
  const subP = i === 0 && si === 0 ? 1 : easeOut((lt - cur.wins[si].from) / 0.25);
  const glow = glowOpacities(plan.glow, t);
  const blink = 1 - 0.7 * (1 - Math.cos((2 * Math.PI * t) / 1.6)) / 2;

  const theme = (deck as Deck & { theme?: string }).theme || 'light-sky';
  const fillBg = theme === 'light-cream' ? '#fdfbf7' : theme === 'light-sky' ? '#f7fbff' : theme === 'light-mint' ? '#f4fcf8' : '#0b0c0e';

  return (
    <AbsoluteFill style={{ backgroundColor: fillBg }}>
      <style>{VIDEO_CSS}</style>
      <div className="stage vid" data-theme={theme} style={{ transform: 'scale(2)', ['--blink' as string]: blink.toFixed(3) }}>
        {(['red', 'green', 'amber'] as const).map((k) => (
          <div key={k} className={`glow ${k}`} style={{ opacity: glow[k] }} />
        ))}
        <div className="hud">
          <div className="segs">
            {plan.beats.map((x, k) => (
              <i key={k}><b style={{ width: `${k < i ? 100 : k === i ? (lt / x.b.duration) * 100 : 0}%` }} /></i>
            ))}
          </div>
          <div className="hudrow"><span className="ser">{deck.hud.series}</span><span>{deck.hud.tag}</span></div>
        </div>
        <div key={`h${i}`} className="head" style={enterStyle} dangerouslySetInnerHTML={{ __html: cur.head }} />
        <div key={`s${i}`} ref={sceneRef} className="scene" style={sceneStyle} dangerouslySetInnerHTML={{ __html: cur.scene }} />
        <div className="subs">
          <div key={`${i}.${si}`} className="s" style={{ opacity: subP, transform: `translateY(${(6 * (1 - subP)).toFixed(2)}px)` }}>
            {cur.wins[si].words.map((w, k) => (
              <React.Fragment key={k}>{k > 0 && ' '}<span className={lt >= w.at ? 'w on' : 'w'}>{w.w}</span></React.Fragment>
            ))}
          </div>
        </div>
      </div>
      {/* one pre-mixed track: music bed + every cue, rendered from the deck by src/audio.mjs (render-reel writes it) */}
      <Html5Audio src={staticFile(`audio/${deck.id}.wav`)} />
    </AbsoluteFill>
  );
};
