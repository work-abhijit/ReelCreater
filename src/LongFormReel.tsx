import React from 'react';
import { AbsoluteFill, Easing, Html5Audio, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { karaoke, leadOf, subIndexAt, words } from './timing.mjs';
import type { Accent, LongFormBeat, LongFormDeck, LongFormPoint } from './deck';

const THEME = {
  fonts: {
    sans: 'Inter, "Noto Sans Devanagari", "Segoe UI", system-ui, -apple-system, "Noto Color Emoji", sans-serif',
    mono: '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace',
  },
  spring: {
    smooth: { damping: 16, stiffness: 120, mass: 0.9 },
    snappy: { damping: 13, stiffness: 165, mass: 0.8 },
  },
  easeOut: Easing.out(Easing.cubic),
  themes: {
    'obsidian-doc': {
      bg: 'linear-gradient(145deg, #060913 0%, #0C1426 55%, #070B16 100%)',
      ink: '#F8FAFC',
      muted: '#94A3B8',
      cardBg: 'rgba(15,23,42,0.88)',
      cardBorder: 'rgba(148,163,184,0.18)',
      grid: 'rgba(56,189,248,0.065)',
    },
    'slate-studio': {
      bg: 'linear-gradient(145deg, #0B1120 0%, #162038 55%, #0E172A 100%)',
      ink: '#F8FAFC',
      muted: '#CBD5E1',
      cardBg: 'rgba(30,41,59,0.86)',
      cardBorder: 'rgba(148,163,184,0.22)',
      grid: 'rgba(148,163,184,0.07)',
    },
    'amber-archive': {
      bg: 'linear-gradient(145deg, #120D08 0%, #22170D 55%, #110B06 100%)',
      ink: '#FFFBEB',
      muted: '#D6D3D1',
      cardBg: 'rgba(28,25,23,0.88)',
      cardBorder: 'rgba(251,191,36,0.22)',
      grid: 'rgba(251,191,36,0.06)',
    },
  },
  accents: {
    blue: { main: '#38BDF8', glow: 'rgba(56,189,248,0.34)', soft: 'rgba(56,189,248,0.14)' },
    emerald: { main: '#34D399', glow: 'rgba(52,211,153,0.34)', soft: 'rgba(52,211,153,0.14)' },
    coral: { main: '#FB7185', glow: 'rgba(251,113,133,0.36)', soft: 'rgba(251,113,133,0.14)' },
    amber: { main: '#FBBF24', glow: 'rgba(251,191,36,0.36)', soft: 'rgba(251,191,36,0.15)' },
    violet: { main: '#A78BFA', glow: 'rgba(167,139,250,0.36)', soft: 'rgba(167,139,250,0.14)' },
  } satisfies Record<Accent, { main: string; glow: string; soft: string }>,
};

/* ---------- Layer 1: Animated Background Mesh ---------- */
const BgMesh: React.FC<{ bg: string; grid: string; accentMain: string; accentGlow: string }> = ({ bg, grid, accentMain, accentGlow }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const dx = Math.sin(t * 0.45) * 44;
  const dy = Math.cos(t * 0.35) * 34;
  return (
    <AbsoluteFill style={{ background: bg }}>
      <div
        style={{
          position: 'absolute',
          inset: -60,
          backgroundImage: `linear-gradient(${grid} 1px, transparent 1px), linear-gradient(90deg, ${grid} 1px, transparent 1px)`,
          backgroundSize: '56px 56px',
          transform: `translate(${(dx * 0.35).toFixed(1)}px, ${(dy * 0.35).toFixed(1)}px)`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          width: 1100,
          height: 1100,
          borderRadius: '50%',
          top: -420 + dy,
          left: -260 + dx,
          filter: 'blur(70px)',
          background: `radial-gradient(circle, ${accentGlow} 0%, transparent 64%)`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          width: 900,
          height: 900,
          borderRadius: '50%',
          bottom: -380 - dy,
          right: -200 - dx,
          filter: 'blur(80px)',
          background: `radial-gradient(circle, ${accentMain}22 0%, transparent 66%)`,
        }}
      />
    </AbsoluteFill>
  );
};

/* ---------- Layer 4 & 5: Color Grade + Procedural Grain + Vignette ---------- */
const GradeAndFinish: React.FC<{ accentMain: string }> = ({ accentMain }) => (
  <AbsoluteFill style={{ pointerEvents: 'none' }}>
    <AbsoluteFill style={{ backgroundColor: accentMain, mixBlendMode: 'soft-light', opacity: 0.09 }} />
    <AbsoluteFill
      style={{
        background: 'radial-gradient(ellipse at center, transparent 58%, rgba(0,0,0,0.48) 100%)',
      }}
    />
    <svg width="1920" height="1080" style={{ position: 'absolute', inset: 0, opacity: 0.035 }}>
      <filter id="lf-grain">
        <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" stitchTiles="stitch" />
      </filter>
      <rect width="1920" height="1080" filter="url(#lf-grain)" />
    </svg>
  </AbsoluteFill>
);

/* ---------- Reusable Motion Primitives ---------- */
const Entrance: React.FC<{ delay?: number; children: React.ReactNode; xOffset?: number; yOffset?: number }> = ({
  delay = 0,
  children,
  xOffset = 0,
  yOffset = 34,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: Math.max(0, frame - delay), fps, config: THEME.spring.smooth });
  const op = interpolate(p, [0, 1], [0, 1], { easing: THEME.easeOut, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const tx = interpolate(p, [0, 1], [xOffset, 0], { easing: THEME.easeOut, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const ty = interpolate(p, [0, 1], [yOffset, 0], { easing: THEME.easeOut, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const sc = interpolate(p, [0, 1], [0.94, 1], { easing: THEME.easeOut, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <div style={{ opacity: op, transform: `translate(${tx}px, ${ty}px) scale(${sc})` }}>{children}</div>;
};

const WordReveal: React.FC<{ text: string; hi?: string; accentMain: string; ink: string; fontSize?: number; delay?: number }> = ({
  text,
  hi = '',
  accentMain,
  ink,
  fontSize = 62,
  delay = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const hiLow = hi.trim().toLowerCase();
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', fontSize, fontWeight: 900, lineHeight: 1.12, letterSpacing: '-0.03em', color: ink }}>
      {text.split(/\s+/).filter(Boolean).map((word, i) => {
        const p = spring({ frame: Math.max(0, frame - delay - i * 3), fps, config: THEME.spring.snappy });
        const clean = word.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
        const isHi = hiLow && (hiLow.includes(clean) || clean.includes(hiLow));
        return (
          <span
            key={i}
            style={{
              display: 'inline-block',
              opacity: p,
              color: isHi ? accentMain : ink,
              transform: `translateY(${interpolate(p, [0, 1], [24, 0], { easing: THEME.easeOut, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })}px)`,
            }}
          >
            {word}
          </span>
        );
      })}
    </div>
  );
};

/* ---------- Widescreen Scene Renderers (1920x1080) ---------- */
const ChapterOpener: React.FC<{ beat: LongFormBeat; local: number; pal: { main: string; glow: string; soft: string }; ink: string; muted: string }> = ({
  beat,
  local,
  pal,
  ink,
  muted,
}) => {
  const { fps } = useVideoConfig();
  const breathe = Math.sin((local / fps) * 2.2) * 8;
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '120px 180px 200px', textAlign: 'center' }}>
      <Entrance delay={0} yOffset={24}>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 14,
            padding: '12px 28px',
            borderRadius: 999,
            background: pal.soft,
            border: `2px solid ${pal.main}`,
            color: pal.main,
            fontFamily: THEME.fonts.mono,
            fontSize: 26,
            fontWeight: 900,
            letterSpacing: '0.12em',
          }}
        >
          <span>CHAPTER {String(beat.chapterNo).padStart(2, '0')}</span>
          <span>//</span>
          <span>{beat.chapterTitle.toUpperCase()}</span>
        </div>
      </Entrance>
      <div style={{ marginTop: 38, display: 'flex', justifyContent: 'center' }}>
        <WordReveal text={beat.headline} hi={beat.hi} accentMain={pal.main} ink={ink} fontSize={78} delay={4} />
      </div>
      {beat.subheadline && (
        <Entrance delay={12} yOffset={20}>
          <div style={{ marginTop: 26, fontSize: 32, fontWeight: 600, color: muted, maxWidth: 1180, lineHeight: 1.35 }}>
            {beat.subheadline}
          </div>
        </Entrance>
      )}
      {beat.emoji && (
        <div
          style={{
            marginTop: 42,
            width: 148,
            height: 148,
            borderRadius: '50%',
            background: pal.soft,
            border: `4px solid ${pal.main}`,
            boxShadow: `0 0 56px ${pal.glow}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 78,
            transform: `translateY(${breathe}px)`,
          }}
        >
          {beat.emoji}
        </div>
      )}
    </div>
  );
};

const DiagramScene: React.FC<{ beat: LongFormBeat; local: number; beatFrames: number; pal: { main: string; glow: string; soft: string }; cardBg: string; cardBorder: string; ink: string; muted: string }> = ({
  beat,
  local,
  beatFrames,
  pal,
  cardBg,
  cardBorder,
  ink,
  muted,
}) => {
  const { fps } = useVideoConfig();
  const p = ((local / fps) * 0.65) % 1;
  const packetX = 135 + p * 550;
  const packetY = 225 + Math.sin(p * Math.PI * 2) * -32;
  const pts: LongFormPoint[] = beat.points?.length
    ? beat.points
    : [
        { tag: 'STEP 01', title: beat.left?.label || 'Input Signal', detail: beat.left?.detail || 'Initial trigger' },
        { tag: 'STEP 02', title: beat.right?.label || 'Protection Layer', detail: beat.right?.detail || 'Verified defense' },
      ];
  const activeStep = Math.min(pts.length - 1, Math.floor((local / Math.max(1, beatFrames)) * pts.length));

  return (
    <div style={{ position: 'absolute', left: 96, right: 96, top: 150, bottom: 200, display: 'flex', gap: 54, alignItems: 'center' }}>
      {/* Left 55%: ByteMonk-style 3-Node Animated Architecture Flow */}
      <div style={{ flex: 1.15, height: 560, borderRadius: 32, background: cardBg, border: `2px solid ${cardBorder}`, position: 'relative', overflow: 'hidden', boxShadow: '0 24px 60px rgba(0,0,0,0.42)' }}>
        <svg width="820" height="560" viewBox="0 0 820 560" style={{ width: '100%', height: '100%' }}>
          <path d="M 135 225 Q 275 160 410 225 T 685 225" fill="none" stroke="rgba(148,163,184,0.22)" strokeWidth="20" strokeLinecap="round" />
          <path
            d="M 135 225 Q 275 160 410 225 T 685 225"
            fill="none"
            stroke={pal.main}
            strokeWidth="7"
            strokeLinecap="round"
            pathLength={1}
            style={{ strokeDasharray: 1, strokeDashoffset: 1 - p }}
          />
          {/* Node 1: Source */}
          <rect x="65" y="155" width="140" height="140" rx="28" fill="#0B1222" stroke="#64748B" strokeWidth="4" />
          <text x="135" y="232" textAnchor="middle" fontSize="54">{beat.left?.emoji || '📱'}</text>
          <text x="135" y="330" textAnchor="middle" fontSize="22" fontWeight="800" fill={ink}>{beat.left?.label || 'SOURCE'}</text>

          {/* Node 2: Center Engine / Switch */}
          <rect x="340" y="155" width="140" height="140" rx="28" fill="#0B1222" stroke={pal.main} strokeWidth="4" />
          <text x="410" y="232" textAnchor="middle" fontSize="54">{beat.emoji || '⚙️'}</text>
          <text x="410" y="330" textAnchor="middle" fontSize="22" fontWeight="800" fill={pal.main}>ENGINE</text>

          {/* Moving Data Packet */}
          <circle cx={packetX} cy={packetY} r={22} fill={pal.main} stroke="#060913" strokeWidth="4" />

          {/* Node 3: Shield / Output */}
          <rect x="615" y="155" width="140" height="140" rx="28" fill="#0B1222" stroke={pal.main} strokeWidth="4" />
          <text x="685" y="232" textAnchor="middle" fontSize="54">{beat.right?.emoji || '🛡️'}</text>
          <text x="685" y="330" textAnchor="middle" fontSize="22" fontWeight="800" fill={ink}>{beat.right?.label || 'SHIELD'}</text>

          <rect x="130" y="408" width="560" height="68" rx="34" fill="rgba(11,18,34,0.96)" stroke={pal.main} strokeWidth="2" />
          <text x="410" y="451" textAnchor="middle" fontSize="24" fontWeight="800" fill={pal.main} fontFamily={THEME.fonts.mono}>
            {beat.chapterTitle.toUpperCase()}
          </text>
        </svg>
      </div>

      {/* Right 45%: Headline + Active-Highlighted Step Callouts */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 22 }}>
        <WordReveal text={beat.headline} hi={beat.hi} accentMain={pal.main} ink={ink} fontSize={52} delay={2} />
        {pts.map((pt, idx) => {
          const isActive = idx === activeStep;
          return (
            <Entrance key={idx} delay={8 + idx * 5} xOffset={36} yOffset={0}>
              <div
                style={{
                  background: cardBg,
                  border: `2px solid ${isActive ? pal.main : cardBorder}`,
                  boxShadow: isActive ? `0 0 32px ${pal.glow}` : 'none',
                  borderRadius: 22,
                  padding: '20px 26px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ fontFamily: THEME.fonts.mono, fontSize: 18, fontWeight: 800, color: pal.main, letterSpacing: '0.08em' }}>{pt.tag}</div>
                  {isActive && <span style={{ width: 10, height: 10, borderRadius: '50%', background: pal.main, boxShadow: `0 0 10px ${pal.main}` }} />}
                </div>
                <div style={{ fontSize: 28, fontWeight: 900, color: ink, marginTop: 6 }}>{pt.title}</div>
                <div style={{ fontSize: 21, color: muted, marginTop: 4 }}>{pt.detail}</div>
              </div>
            </Entrance>
          );
        })}
      </div>
    </div>
  );
};

const ComparisonScene: React.FC<{ beat: LongFormBeat; local: number; pal: { main: string; glow: string; soft: string }; cardBg: string; cardBorder: string; ink: string; muted: string }> = ({
  beat,
  local,
  pal,
  cardBg,
  cardBorder,
  ink,
  muted,
}) => {
  const { fps } = useVideoConfig();
  const breathe = Math.sin((local / fps) * 2.0) * 6;
  return (
    <div style={{ position: 'absolute', left: 100, right: 100, top: 145, bottom: 200, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 36 }}>
      <WordReveal text={beat.headline} hi={beat.hi} accentMain={pal.main} ink={ink} fontSize={58} delay={0} />
      <div style={{ display: 'flex', gap: 42, alignItems: 'stretch' }}>
        <div style={{ flex: 1 }}>
          <Entrance delay={4} xOffset={-40} yOffset={0}>
            <div style={{ background: cardBg, border: '3px solid #FB7185', borderRadius: 30, padding: '42px 38px', transform: `translateY(${breathe}px)` }}>
              <div style={{ fontSize: 88 }}>{beat.left?.emoji || '🚨'}</div>
              <div style={{ fontFamily: THEME.fonts.mono, fontSize: 22, fontWeight: 900, color: '#FB7185', marginTop: 18 }}>ATTACK / RISK</div>
              <div style={{ fontSize: 40, fontWeight: 900, color: ink, marginTop: 8 }}>{beat.left?.label || 'Scam Vector'}</div>
              <div style={{ fontSize: 26, color: muted, marginTop: 12, lineHeight: 1.35 }}>{beat.left?.detail || 'Exploits human urgency'}</div>
            </div>
          </Entrance>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', fontSize: 64, fontWeight: 900, color: pal.main }}>VS</div>
        <div style={{ flex: 1 }}>
          <Entrance delay={10} xOffset={40} yOffset={0}>
            <div style={{ background: cardBg, border: `3px solid ${pal.main}`, borderRadius: 30, padding: '42px 38px', boxShadow: `0 20px 56px ${pal.glow}`, transform: `translateY(${-breathe}px)` }}>
              <div style={{ fontSize: 88 }}>{beat.right?.emoji || '🛡️'}</div>
              <div style={{ fontFamily: THEME.fonts.mono, fontSize: 22, fontWeight: 900, color: pal.main, marginTop: 18 }}>BANK / TECH SHIELD</div>
              <div style={{ fontSize: 40, fontWeight: 900, color: ink, marginTop: 8 }}>{beat.right?.label || 'Defense Layer'}</div>
              <div style={{ fontSize: 26, color: muted, marginTop: 12, lineHeight: 1.35 }}>{beat.right?.detail || 'Cryptographic protection'}</div>
            </div>
          </Entrance>
        </div>
      </div>
    </div>
  );
};

const ChartScene: React.FC<{ beat: LongFormBeat; local: number; pal: { main: string; glow: string; soft: string }; cardBg: string; cardBorder: string; ink: string; muted: string }> = ({
  beat,
  local,
  pal,
  cardBg,
  cardBorder,
  ink,
  muted,
}) => {
  const { fps } = useVideoConfig();
  const pts: LongFormPoint[] = beat.points?.length
    ? beat.points
    : [
        { tag: 'METRIC 1', title: 'Primary Impact', detail: 'High exposure window', value: 88 },
        { tag: 'METRIC 2', title: 'Automated Defense', detail: 'Blocked in real time', value: 96 },
      ];
  return (
    <div style={{ position: 'absolute', left: 110, right: 110, top: 150, bottom: 200, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 32 }}>
      <WordReveal text={beat.headline} hi={beat.hi} accentMain={pal.main} ink={ink} fontSize={56} delay={0} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
        {pts.map((pt, idx) => {
          const target = Math.max(12, Math.min(100, pt.value ?? 80));
          const fill = interpolate(local, [6 + idx * 5, 34 + idx * 5], [0, target], {
            easing: THEME.easeOut,
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          });
          return (
            <Entrance key={idx} delay={4 + idx * 5} yOffset={24}>
              <div style={{ background: cardBg, border: `2px solid ${cardBorder}`, borderRadius: 24, padding: '24px 32px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <div>
                    <span style={{ fontFamily: THEME.fonts.mono, fontSize: 18, fontWeight: 800, color: pal.main, marginRight: 14 }}>{pt.tag}</span>
                    <span style={{ fontSize: 30, fontWeight: 900, color: ink }}>{pt.title}</span>
                  </div>
                  <div style={{ fontFamily: THEME.fonts.mono, fontSize: 34, fontWeight: 900, color: pal.main }}>{Math.round(fill)}%</div>
                </div>
                <div style={{ marginTop: 14, height: 22, borderRadius: 999, background: 'rgba(148,163,184,0.16)', overflow: 'hidden', padding: 3 }}>
                  <div style={{ width: `${fill}%`, height: '100%', borderRadius: 999, background: pal.main, boxShadow: `0 0 18px ${pal.glow}` }} />
                </div>
                <div style={{ fontSize: 21, color: muted, marginTop: 10 }}>{pt.detail}</div>
              </div>
            </Entrance>
          );
        })}
      </div>
    </div>
  );
};

const TimelineOrChecklistScene: React.FC<{ beat: LongFormBeat; pal: { main: string; glow: string; soft: string }; cardBg: string; cardBorder: string; ink: string; muted: string }> = ({
  beat,
  pal,
  cardBg,
  cardBorder,
  ink,
  muted,
}) => {
  const isChecklist = beat.sceneKind === 'checklist';
  const pts: LongFormPoint[] = beat.points?.length
    ? beat.points
    : [
        { tag: '01', title: beat.left?.label || 'First Step', detail: beat.left?.detail || 'Turn on protection' },
        { tag: '02', title: beat.right?.label || 'Second Step', detail: beat.right?.detail || 'Verify regularly' },
      ];
  return (
    <div style={{ position: 'absolute', left: 100, right: 100, top: 150, bottom: 200, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 34 }}>
      <WordReveal text={beat.headline} hi={beat.hi} accentMain={pal.main} ink={ink} fontSize={56} delay={0} />
      <div style={{ display: 'grid', gridTemplateColumns: pts.length >= 3 ? 'repeat(2, 1fr)' : 'repeat(2, 1fr)', gap: 26 }}>
        {pts.map((pt, idx) => (
          <Entrance key={idx} delay={5 + idx * 5} yOffset={26}>
            <div style={{ background: cardBg, border: `2px solid ${idx === pts.length - 1 ? pal.main : cardBorder}`, borderRadius: 26, padding: '28px 30px', height: '100%' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ padding: '6px 16px', borderRadius: 999, background: pal.soft, color: pal.main, fontFamily: THEME.fonts.mono, fontWeight: 900, fontSize: 20 }}>
                  {pt.tag}
                </span>
                <span style={{ fontSize: 30 }}>{isChecklist ? '✅' : '➡️'}</span>
              </div>
              <div style={{ fontSize: 32, fontWeight: 900, color: ink, marginTop: 14 }}>{pt.title}</div>
              <div style={{ fontSize: 22, color: muted, marginTop: 8, lineHeight: 1.35 }}>{pt.detail}</div>
            </div>
          </Entrance>
        ))}
      </div>
    </div>
  );
};

/* ---------- Main 1920x1080 Long-Form Documentary Composition ---------- */
export type LongFormReelProps = { deck: LongFormDeck; voice?: Record<string, { lines: number[][] }> | null };

export const LongFormReel: React.FC<LongFormReelProps> = ({ deck, voice = null }) => {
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
  const exitFrames = Math.min(10, Math.floor(beatFrames * 0.25));
  const fadeOut =
    bi === plan.length - 1
      ? 1
      : interpolate(local, [beatFrames - exitFrames, beatFrames], [1, 0], {
          easing: THEME.easeOut,
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });

  const themeCfg = THEME.themes[deck.theme || 'obsidian-doc'] || THEME.themes['obsidian-doc'];
  const pal = THEME.accents[cur.b.accent] || THEME.accents.blue;

  const si = subIndexAt(cur.wins, lt);
  const win = cur.wins[si];
  const subParts = words(cur.b.subs[si] || '');

  return (
    <AbsoluteFill style={{ fontFamily: THEME.fonts.sans, overflow: 'hidden' }}>
      {/* Layer 1: Animated Mesh */}
      <BgMesh bg={themeCfg.bg} grid={themeCfg.grid} accentMain={pal.main} accentGlow={pal.glow} />

      {/* Top Documentary Header + Progress Bar */}
      <div style={{ position: 'absolute', top: 44, left: 96, right: 96, display: 'flex', justifyContent: 'space-between', alignItems: 'center', zIndex: 4 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 14, fontFamily: THEME.fonts.mono, fontSize: 22, fontWeight: 800, color: themeCfg.muted }}>
          <span style={{ width: 12, height: 12, borderRadius: '50%', background: pal.main, boxShadow: `0 0 14px ${pal.main}` }} />
          <span>CH {String(cur.b.chapterNo).padStart(2, '0')}</span>
          <span style={{ color: pal.main }}>•</span>
          <span>{cur.b.chapterTitle.toUpperCase()}</span>
        </div>
        <div style={{ fontFamily: THEME.fonts.mono, fontSize: 22, fontWeight: 800, color: pal.main }}>
          {deck.channelHandle || '@TechDecoded30s'}
        </div>
      </div>
      <div style={{ position: 'absolute', top: 90, left: 96, right: 96, height: 5, borderRadius: 4, background: 'rgba(148,163,184,0.18)', overflow: 'hidden', zIndex: 4 }}>
        <div style={{ width: `${Math.min(100, (frame / Math.max(1, durationInFrames)) * 100)}%`, height: '100%', background: pal.main }} />
      </div>

      {/* Layers 2 & 3: Widescreen Scene + Kinetic Type */}
      <AbsoluteFill style={{ opacity: fadeOut }}>
        {cur.b.sceneKind === 'chapter' && (
          <ChapterOpener beat={cur.b} local={local} pal={pal} ink={themeCfg.ink} muted={themeCfg.muted} />
        )}
        {cur.b.sceneKind === 'diagram' && (
          <DiagramScene beat={cur.b} local={local} beatFrames={beatFrames} pal={pal} cardBg={themeCfg.cardBg} cardBorder={themeCfg.cardBorder} ink={themeCfg.ink} muted={themeCfg.muted} />
        )}
        {cur.b.sceneKind === 'comparison' && (
          <ComparisonScene beat={cur.b} local={local} pal={pal} cardBg={themeCfg.cardBg} cardBorder={themeCfg.cardBorder} ink={themeCfg.ink} muted={themeCfg.muted} />
        )}
        {cur.b.sceneKind === 'chart' && (
          <ChartScene beat={cur.b} local={local} pal={pal} cardBg={themeCfg.cardBg} cardBorder={themeCfg.cardBorder} ink={themeCfg.ink} muted={themeCfg.muted} />
        )}
        {(cur.b.sceneKind === 'timeline' || cur.b.sceneKind === 'checklist') && (
          <TimelineOrChecklistScene beat={cur.b} pal={pal} cardBg={themeCfg.cardBg} cardBorder={themeCfg.cardBorder} ink={themeCfg.ink} muted={themeCfg.muted} />
        )}
      </AbsoluteFill>

      {/* Bottom-Third Documentary Karaoke Subtitle Bar */}
      <div style={{ position: 'absolute', left: 160, right: 160, bottom: 54, display: 'flex', justifyContent: 'center', opacity: fadeOut, zIndex: 5 }}>
        <div style={{ padding: '16px 34px', borderRadius: 18, background: 'rgba(6,9,19,0.82)', border: '1px solid rgba(148,163,184,0.2)', fontSize: 38, fontWeight: 800, textAlign: 'center', lineHeight: 1.25 }}>
          {win.words.map((w: { w: string; at: number }, wi: number) => {
            const on = lt >= w.at;
            const raw = subParts[wi] || w.w;
            return (
              <React.Fragment key={wi}>
                {wi > 0 && ' '}
                <span style={{ color: on ? '#FFFFFF' : 'rgba(248,250,252,0.34)' }}>{raw}</span>
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Layers 4 & 5: Color Grade + Procedural Grain + Vignette */}
      <GradeAndFinish accentMain={pal.main} />

      <Html5Audio src={staticFile(`audio/${deck.id}.wav`)} />
    </AbsoluteFill>
  );
};

/* ---------- 1280x720 High-CTR 16:9 Long-Form YouTube Thumbnail ---------- */
export type LongFormThumbnailProps = {
  kicker: string;
  headline: string;
  highlight?: string;
  stat: string;
  emoji: string;
  accent?: Accent;
  handle?: string;
};

export const LongFormThumbnail: React.FC<LongFormThumbnailProps> = ({
  kicker,
  headline,
  highlight = '',
  stat,
  emoji,
  accent = 'coral',
  handle = '@TechDecoded30s',
}) => {
  const pal = THEME.accents[accent] || THEME.accents.coral;
  let target = (highlight || '').trim();
  if (!target || !headline.toLowerCase().includes(target.toLowerCase())) {
    const toks = headline.replace(/[?!.,]+$/g, '').split(/\s+/).filter(Boolean);
    target = toks.find((w) => /\d/.test(w)) || toks[toks.length - 1] || '';
  }
  const idx = target ? headline.toLowerCase().indexOf(target.toLowerCase()) : -1;

  return (
    <AbsoluteFill
      style={{
        background: 'linear-gradient(142deg, #060913 0%, #0E172A 58%, #070B16 100%)',
        fontFamily: THEME.fonts.sans,
        overflow: 'hidden',
        padding: '64px 78px',
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 44,
      }}
    >
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: `linear-gradient(${pal.main}18 1px, transparent 1px), linear-gradient(90deg, ${pal.main}18 1px, transparent 1px)`,
          backgroundSize: '44px 44px',
        }}
      />
      <div
        style={{
          position: 'absolute',
          width: 720,
          height: 720,
          borderRadius: '50%',
          right: -120,
          top: 0,
          filter: 'blur(42px)',
          background: `radial-gradient(circle, ${pal.glow} 0%, transparent 66%)`,
        }}
      />

      {/* Left 62%: Bold Kicker + Massive 3-line Headline + Handle */}
      <div style={{ flex: 1.35, position: 'relative', zIndex: 2 }}>
        <div
          style={{
            display: 'inline-block',
            padding: '10px 26px',
            borderRadius: 12,
            background: '#FACC15',
            color: '#090D16',
            fontFamily: THEME.fonts.mono,
            fontSize: 28,
            fontWeight: 900,
            letterSpacing: '0.08em',
            transform: 'rotate(-1.5deg)',
          }}
        >
          ⚠ {kicker.toUpperCase()}
        </div>
        <div style={{ marginTop: 28, fontSize: 78, fontWeight: 900, lineHeight: 1.07, letterSpacing: '-0.03em', color: '#FFFFFF', textShadow: '0 10px 30px rgba(0,0,0,0.6)' }}>
          {idx >= 0 ? (
            <>
              {headline.slice(0, idx)}
              <span style={{ color: '#FACC15' }}>{headline.slice(idx, idx + target.length)}</span>
              {headline.slice(idx + target.length)}
            </>
          ) : (
            headline
          )}
        </div>
        <div style={{ marginTop: 30, fontFamily: THEME.fonts.mono, fontSize: 26, fontWeight: 800, color: '#CBD5E1' }}>
          {handle} <span style={{ color: pal.main }}>• FULL BREAKDOWN →</span>
        </div>
      </div>

      {/* Right 38%: Giant Glowing Icon + Tilted Stat Stamp */}
      <div style={{ flex: 0.85, position: 'relative', zIndex: 2, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div
          style={{
            width: 320,
            height: 320,
            borderRadius: '50%',
            border: `8px solid ${pal.main}`,
            background: 'rgba(15,23,42,0.92)',
            boxShadow: `0 0 70px ${pal.glow}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 170,
          }}
        >
          {emoji}
        </div>
        <div
          style={{
            marginTop: -34,
            padding: '16px 38px',
            borderRadius: 20,
            background: pal.main,
            color: '#090D16',
            border: '5px solid #090D16',
            fontFamily: THEME.fonts.mono,
            fontSize: 46,
            fontWeight: 900,
            transform: 'rotate(-2.5deg)',
            boxShadow: '0 18px 40px rgba(0,0,0,0.55)',
          }}
        >
          {stat}
        </div>
      </div>
    </AbsoluteFill>
  );
};
