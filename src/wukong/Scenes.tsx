import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, spring, staticFile } from 'remotion';
import { SnappingWoodStaff } from './RuyiStaff';

const EASE_OUT = Easing.out(Easing.cubic);
const EASE_IN_OUT = Easing.inOut(Easing.cubic);
const EASE_IN = Easing.in(Easing.cubic);

export type SceneProps = {
  bi: number;
  lt: number;
  duration: number;
  fps: number;
  local: number;
  beatFrames: number;
};

/**
 * Camera shake [dx, dy, rot] for footsteps & weapon impacts.
 */
export function getCameraShake(bi: number, lt: number, duration: number): [number, number, number] {
  const p = lt / Math.max(0.1, duration);
  let intensity = 0;
  if (bi === 0 && p >= 0.43 && p <= 0.65) {
    intensity = (1 - (p - 0.43) / 0.22) * 28;
  } else if (bi === 1 && p >= 0.46 && p <= 0.66) {
    intensity = (1 - (p - 0.46) / 0.2) * 22;
  } else if (bi === 2 && p >= 0.56 && p <= 0.8) {
    intensity = (1 - (p - 0.56) / 0.24) * 30;
  } else if (bi === 3) {
    if (p >= 0.12 && p <= 0.2) intensity = 10;
    else if (p >= 0.25 && p <= 0.33) intensity = 12;
    else if (p >= 0.57 && p <= 0.83) intensity = (1 - (p - 0.57) / 0.26) * 36;
  }
  if (intensity <= 0.2) return [0, 0, 0];
  return [
    Math.sin(lt * 75) * intensity,
    Math.cos(lt * 63) * intensity * 0.8,
    Math.sin(lt * 52) * (intensity * 0.06),
  ];
}

const SpriteStaff: React.FC<{
  x: number;
  y: number;
  height: number;
  width?: number;
  angle?: number;
  glow?: number;
  spinBlur?: number;
  opacity?: number;
}> = ({ x, y, height, width, angle = 0, glow = 0.6, spinBlur = 0, opacity = 1 }) => {
  const w = width ?? Math.max(12, height * 0.075);
  return (
    <div
      style={{
        position: 'absolute',
        left: x - w / 2,
        top: y - height / 2,
        width: w,
        height,
        opacity,
        transform: `rotate(${angle}deg)`,
        transformOrigin: '50% 50%',
        filter: glow > 0.1 ? `drop-shadow(0 0 ${Math.round(glow * 24)}px rgba(250,204,21,0.75))` : undefined,
        pointerEvents: 'none',
      }}
    >
      {spinBlur > 0.05 && (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            width: height * 0.92,
            height: height * 0.92,
            transform: 'translate(-50%, -50%)',
            borderRadius: '50%',
            border: `${Math.max(4, w * 0.3)}px dashed rgba(250,204,21,${spinBlur * 0.48})`,
          }}
        />
      )}
      <Img
        src={staticFile('story-assets/wukong/sprites/ruyi_staff.png')}
        style={{ width: '100%', height: '100%', objectFit: 'fill' }}
      />
    </div>
  );
};

export const AnimatedStoryScene: React.FC<SceneProps> = ({ bi, lt, duration, fps, local, beatFrames }) => {
  const p = Math.min(1, Math.max(0, lt / Math.max(0.1, duration)));

  // =========================================================================
  // BEAT 0: Wukong dashes & leaps -> Demon lunges -> Wood staff snaps & Wukong recoils!
  // =========================================================================
  if (bi === 0) {
    const dashIn = interpolate(p, [0, 0.28], [0, 1], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const leapArc = p >= 0.22 && p <= 0.48 ? Math.sin(((p - 0.22) / 0.26) * Math.PI) * 150 : 0;
    const recoil = interpolate(p, [0.45, 0.78], [0, 1], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

    const wx = interpolate(dashIn, [0, 1], [-120, 290], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) - recoil * 120;
    const wy = 1040 - leapArc;
    const wRot = p < 0.28 ? 14 : p < 0.45 ? 8 : -16 * recoil;
    const wScaleX = leapArc > 20 ? 0.94 : p > 0.45 && p < 0.65 ? 1.08 : 1;
    const wScaleY = leapArc > 20 ? 1.07 : p > 0.45 && p < 0.65 ? 0.9 : 1;

    const demonWalk = interpolate(p, [0, 0.35], [0, 1], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const dx = interpolate(demonWalk, [0, 1], [1060, 690], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const dBob = p < 0.35 ? Math.abs(Math.sin(lt * 7)) * -22 : Math.sin(lt * 2.5) * 6;
    const dLunge = p >= 0.32 && p <= 0.5 ? Math.sin(((p - 0.32) / 0.18) * Math.PI) * -45 : 0;
    const dRot = p >= 0.32 && p <= 0.5 ? -8 : 0;

    const snap = interpolate(p, [0.44, 0.88], [0, 1], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const impactFlash = p >= 0.43 && p <= 0.56 ? (1 - (p - 0.43) / 0.13) * 0.65 : 0;

    return (
      <AbsoluteFill style={{ background: '#090D16' }}>
        <Img
          src={staticFile('story-assets/wukong/scene3.jpg')}
          style={{
            position: 'absolute',
            inset: 0,
            width: 1080,
            height: 1920,
            objectFit: 'cover',
            opacity: 0.52,
            transform: `scale(${1.04 + p * 0.06})`,
            filter: 'saturate(0.85) brightness(0.75)',
          }}
        />
        {/* Ground shadows */}
        <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0 }}>
          <ellipse cx={wx} cy={1285} rx={120 - leapArc * 0.3} ry={24} fill="rgba(0,0,0,0.6)" />
          <ellipse cx={dx} cy={1285} rx={210} ry={34} fill="rgba(0,0,0,0.65)" />
        </svg>

        {/* Towering 3D Demon Cutout */}
        <div
          style={{
            position: 'absolute',
            left: dx + dLunge - 290,
            top: 950 + dBob - 330,
            width: 580,
            height: 680,
            transform: `rotate(${dRot}deg)`,
            filter: 'drop-shadow(0 18px 34px rgba(0,0,0,0.75))',
          }}
        >
          <Img src={staticFile('story-assets/wukong/sprites/demon_giant.png')} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
        </div>

        {/* 3D Wukong Action Cutout */}
        <div
          style={{
            position: 'absolute',
            left: wx - 220,
            top: wy - 230,
            width: 440,
            height: 490,
            transform: `rotate(${wRot}deg) scale(${wScaleX}, ${wScaleY})`,
            filter: 'drop-shadow(0 16px 28px rgba(0,0,0,0.7))',
          }}
        >
          <Img src={staticFile('story-assets/wukong/sprites/wukong_action.png')} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
        </div>

        {/* Snapping toothpick staff + CRACK! starburst */}
        <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
          <SnappingWoodStaff x={wx + 125} y={wy - 45} splitProgress={snap} />
          {snap > 0.02 && snap < 0.78 && (
            <g transform={`translate(${wx + 135}, ${wy - 55}) scale(${0.7 + snap * 0.9})`} opacity={Math.max(0, 1 - snap * 1.15)}>
              <polygon
                points="0,-110 25,-35 100,-55 45,10 110,55 30,45 15,115 -20,45 -100,65 -45,5 -105,-45 -25,-30"
                fill="#FACC15"
                stroke="#DC2626"
                strokeWidth={6}
              />
              <text x="0" y="14" textAnchor="middle" fill="#0F172A" fontSize="38" fontWeight="900">CRACK!</text>
            </g>
          )}
          {impactFlash > 0 && <rect width="1080" height="1920" fill="#EF4444" opacity={impactFlash * 0.35} />}
        </svg>
      </AbsoluteFill>
    );
  }

  // =========================================================================
  // BEAT 1: Ocean Depth + Wukong Dives & Strains to Lift 6m / 8-Ton Iron Pillar
  // =========================================================================
  if (bi === 1) {
    const diveIn = interpolate(p, [0, 0.36], [0, 1], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const rise = interpolate(p, [0.1, 0.5], [580, 0], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const strain = p >= 0.48 && p <= 0.88 ? Math.sin(lt * 28) * 6 : 0;
    const hudIn = spring({ frame: Math.max(0, local - Math.round(beatFrames * 0.45)), fps, config: { damping: 12, stiffness: 140 } });
    const tons = Math.round(interpolate(p, [0.48, 0.78], [1, 8], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));

    const wx = interpolate(diveIn, [0, 1], [110, 320], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) + strain;
    const wy = interpolate(diveIn, [0, 1], [580, 1080], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) + Math.sin(lt * 2.5) * 14;
    const wRot = p < 0.36 ? 32 : -12;

    return (
      <AbsoluteFill style={{ background: '#031322' }}>
        <Img
          src={staticFile('story-assets/wukong/scene1.jpg')}
          style={{ position: 'absolute', inset: 0, width: 1080, height: 1920, objectFit: 'cover', opacity: 0.65, transform: `scale(${1.03 + p * 0.07})` }}
        />

        {/* Animated caustic light rays & bubbles */}
        <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0 }}>
          {[0, 1, 2, 3].map((i) => (
            <polygon
              key={i}
              points={`${160 + i * 240 + Math.sin(lt * 1.4 + i) * 35},0 ${320 + i * 240 + Math.sin(lt * 1.4 + i) * 35},0 ${480 + i * 200},1920 ${120 + i * 200},1920`}
              fill="#38BDF8"
              opacity={0.09 + Math.sin(lt * 2 + i) * 0.02}
            />
          ))}
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
            const by = 1600 - ((lt * (130 + i * 24) + i * 210) % 1450);
            const bx = 120 + i * 125 + Math.sin(lt * 3 + i) * 22;
            return <circle key={i} cx={bx} cy={by} r={6 + (i % 4) * 4} fill="none" stroke="rgba(186,230,253,0.55)" strokeWidth={3} />;
          })}
          {p > 0.45 && (
            <ellipse
              cx={570}
              cy={1275}
              rx={140 + ((p - 0.45) / 0.55) * 360}
              ry={32 + ((p - 0.45) / 0.55) * 65}
              fill="none"
              stroke="#38BDF8"
              strokeWidth={6}
              opacity={Math.max(0, 1 - (p - 0.45) * 2)}
            />
          )}
        </svg>

        {/* Rising 3D Ruyi Iron Pillar */}
        <SpriteStaff x={570 + strain * 0.5} y={880 + rise} height={820} width={116} glow={0.75} />

        {/* 3D Wukong Swimming & Straining */}
        <div
          style={{
            position: 'absolute',
            left: wx - 175,
            top: wy - 190,
            width: 350,
            height: 390,
            transform: `rotate(${wRot}deg)`,
            filter: 'drop-shadow(0 12px 24px rgba(0,0,0,0.65))',
          }}
        >
          <Img src={staticFile('story-assets/wukong/sprites/wukong_action.png')} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
        </div>

        {/* 6 METERS / 8 TONS HUD */}
        {hudIn > 0.02 && (
          <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
            <g opacity={hudIn}>
              <g transform="translate(755, 500)">
                <line x1={0} y1={0} x2={0} y2={760 * hudIn} stroke="#FACC15" strokeWidth={5} strokeDasharray="12 10" />
                <rect x={22} y={320} width={220} height={74} rx={12} fill="#0F172A" stroke="#FACC15" strokeWidth={3} />
                <text x={132} y={368} textAnchor="middle" fill="#FACC15" fontSize="36" fontWeight="900">6 METERS</text>
              </g>
              <g transform={`translate(220, 620) scale(${0.85 + 0.15 * hudIn})`}>
                <rect x={-130} y={-50} width={260} height={100} rx={16} fill="#FACC15" stroke="#0F172A" strokeWidth={5} />
                <text x={0} y={14} textAnchor="middle" fill="#0F172A" fontSize="48" fontWeight="900">{tons} TONS</text>
              </g>
            </g>
          </svg>
        )}
      </AbsoluteFill>
    );
  }

  // =========================================================================
  // BEAT 2: Mind-Control Shrink -> Wukong 360° Air Flip -> Ground-Cracking Slam!
  // =========================================================================
  if (bi === 2) {
    const shrinkP = interpolate(p, [0.05, 0.42], [0, 1], { easing: EASE_IN_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const leapP = p >= 0.4 && p <= 0.62 ? Math.sin(((p - 0.4) / 0.22) * Math.PI) : 0;
    const slamLand = p >= 0.58 && p <= 0.85 ? 1 - (p - 0.58) / 0.27 : 0;
    const spinP = interpolate(p, [0.42, 0.95], [0, 1], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

    const wx = interpolate(p, [0.4, 0.62], [380, 540], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const wy = 1040 - leapP * 240;
    const wRot = p >= 0.42 && p <= 0.58 ? ((p - 0.42) / 0.16) * 360 : 0;

    const staffLen = interpolate(shrinkP, [0, 1], [760, 380], { easing: EASE_IN_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const staffThick = interpolate(shrinkP, [0, 1], [96, 28], { easing: EASE_IN_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const staffX = interpolate(shrinkP, [0, 1], [740, wx + 45], { easing: EASE_IN_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const staffY = interpolate(shrinkP, [0, 1], [860, wy - 40], { easing: EASE_IN_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const spinAngle = spinP > 0 ? spinP * 1440 : 12;
    const crackGrow = interpolate(p, [0.58, 0.88], [0, 1], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const waveR = ((p - 0.58) / 0.42) * 540;

    return (
      <AbsoluteFill style={{ background: '#0B1120' }}>
        <Img
          src={staticFile('story-assets/wukong/scene2.jpg')}
          style={{ position: 'absolute', inset: 0, width: 1080, height: 1920, objectFit: 'cover', opacity: 0.62, transform: `scale(${1.04 + p * 0.08})` }}
        />

        <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0 }}>
          {p < 0.48 &&
            [0, 1, 2].map((i) => {
              const rp = (lt * 1.8 + i * 0.33) % 1;
              return <circle key={i} cx={wx} cy={wy - 120} r={40 + rp * 260} fill="none" stroke="#38BDF8" strokeWidth={5} opacity={(1 - rp) * 0.7} />;
            })}

          {crackGrow > 0.02 && (
            <g stroke="#FACC15" strokeWidth={7} strokeLinecap="round" fill="none" opacity={0.95}>
              <path d={`M 540,1280 L ${540 - 110 * crackGrow},1340 L ${540 - 230 * crackGrow},1315 L ${540 - 380 * crackGrow},1410`} />
              <path d={`M 540,1280 L ${540 + 130 * crackGrow},1355 L ${540 + 260 * crackGrow},1325 L ${540 + 420 * crackGrow},1420`} />
              <path d={`M 540,1280 L ${540 - 40 * crackGrow},1420 L ${540 + 30 * crackGrow},1530`} />
            </g>
          )}

          {p > 0.58 && (
            <g>
              <ellipse cx={540} cy={1280} rx={Math.max(10, waveR)} ry={Math.max(6, waveR * 0.24)} fill="none" stroke="#FACC15" strokeWidth={9} opacity={Math.max(0, 1 - (p - 0.58) * 2.3)} />
              <ellipse cx={540} cy={1280} rx={Math.max(10, waveR * 0.65)} ry={Math.max(4, waveR * 0.16)} fill="none" stroke="#FEF08A" strokeWidth={5} opacity={Math.max(0, 1 - (p - 0.58) * 2.3)} />
            </g>
          )}
        </svg>

        {/* 3D Wukong leaping & flipping */}
        <div
          style={{
            position: 'absolute',
            left: wx - 235,
            top: wy - 250,
            width: 470,
            height: 520,
            transform: `rotate(${wRot}deg) scale(${slamLand > 0.2 ? 1.12 : 1}, ${slamLand > 0.2 ? 0.86 : 1})`,
            filter: 'drop-shadow(0 18px 34px rgba(0,0,0,0.75))',
          }}
        >
          <Img src={staticFile('story-assets/wukong/sprites/wukong_action.png')} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
        </div>

        <SpriteStaff x={staffX} y={staffY} height={staffLen} width={staffThick} angle={spinAngle} spinBlur={spinP > 0.05 ? 0.95 : 0} glow={0.95} />
      </AbsoluteFill>
    );
  }

  // =========================================================================
  // BEAT 3: Demon Stomps In -> Staff Shoots Skyward -> Crushes Demon Flat!
  // =========================================================================
  if (bi === 3) {
    const demonStomp = interpolate(p, [0, 0.36], [0, 1], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const dx = interpolate(demonStomp, [0, 1], [1080, 690], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const dBob = p < 0.36 ? Math.abs(Math.sin(lt * 6)) * -24 : 0;

    const shootUp = interpolate(p, [0.34, 0.52], [0, 1], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const slamDown = interpolate(p, [0.52, 0.64], [0, 1], { easing: EASE_IN, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const returnHand = interpolate(p, [0.76, 0.96], [0, 1], { easing: EASE_IN_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

    const staffLen = shootUp < 1 ? interpolate(shootUp, [0, 1], [340, 1380], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : interpolate(returnHand, [0, 1], [1380, 340], { easing: EASE_IN_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const staffThick = shootUp < 1 ? interpolate(shootUp, [0, 1], [28, 150], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) : interpolate(returnHand, [0, 1], [150, 28], { easing: EASE_IN_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const staffX = interpolate(shootUp, [0, 1], [320, 690], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) - returnHand * 400;
    const staffY = shootUp < 1
      ? interpolate(shootUp, [0, 1], [1040, 260], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
      : slamDown < 1
        ? interpolate(slamDown, [0, 1], [260, 840], { easing: EASE_IN, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
        : interpolate(returnHand, [0, 1], [840, 1040], { easing: EASE_IN_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

    const squashed = interpolate(p, [0.58, 0.68], [0, 1], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const dScaleY = Math.max(0.18, 1 - squashed * 0.82);
    const dScaleX = 1 + squashed * 0.45;
    const debrisP = interpolate(p, [0.58, 0.9], [0, 1], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

    return (
      <AbsoluteFill style={{ background: '#090D16' }}>
        <Img
          src={staticFile('story-assets/wukong/scene3.jpg')}
          style={{ position: 'absolute', inset: 0, width: 1080, height: 1920, objectFit: 'cover', opacity: 0.62, transform: `scale(${1.02 + p * 0.08})` }}
        />

        <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0 }}>
          {p > 0.3 && p < 0.72 &&
            [0, 1, 2, 3, 4, 5, 6].map((i) => (
              <line
                key={i}
                x1={140 + i * 135}
                y1={100 + ((lt * 1600 + i * 180) % 900)}
                x2={140 + i * 135}
                y2={340 + ((lt * 1600 + i * 180) % 900)}
                stroke="#FACC15"
                strokeWidth={4}
                opacity={0.42}
              />
            ))}
          {debrisP > 0 && (
            <g opacity={Math.max(0, 1 - debrisP)}>
              {[-220, -130, -50, 60, 150, 240].map((ddx, idx) => (
                <polygon
                  key={idx}
                  points="0,0 24,-10 18,16 -8,14"
                  fill="#94A3B8"
                  transform={`translate(${700 + ddx * debrisP}, ${1260 - Math.sin(debrisP * Math.PI) * (180 + (idx % 3) * 70)}) rotate(${debrisP * 320 * (idx % 2 === 0 ? 1 : -1)})`}
                />
              ))}
            </g>
          )}
        </svg>

        {/* Towering Demon getting pancake-squashed */}
        <div
          style={{
            position: 'absolute',
            left: dx - 300,
            top: 940 + dBob - 340 + squashed * 260,
            width: 600,
            height: 700,
            transform: `scale(${dScaleX}, ${dScaleY})`,
            transformOrigin: '50% 90%',
            filter: 'drop-shadow(0 18px 34px rgba(0,0,0,0.75))',
          }}
        >
          <Img src={staticFile('story-assets/wukong/sprites/demon_giant.png')} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
        </div>

        {/* Wukong in foreground */}
        <div
          style={{
            position: 'absolute',
            left: 250 - 205,
            top: 1050 - 220,
            width: 410,
            height: 460,
            transform: `rotate(${p < 0.34 ? -10 : 10}deg)`,
            filter: 'drop-shadow(0 16px 28px rgba(0,0,0,0.75))',
          }}
        >
          <Img src={staticFile('story-assets/wukong/sprites/wukong_action.png')} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
        </div>

        <SpriteStaff x={staffX} y={staffY} height={staffLen} width={staffThick} angle={0} glow={1} />

        {p >= 0.57 && p <= 0.68 && (
          <AbsoluteFill style={{ background: '#FEF08A', opacity: (1 - (p - 0.57) / 0.11) * 0.42, pointerEvents: 'none' }} />
        )}
      </AbsoluteFill>
    );
  }

  // =========================================================================
  // BEAT 4: Wukong Drags 8-Ton Pillar -> Shrinks to Needle -> Close-up Ear Tuck!
  // =========================================================================
  if (bi === 4) {
    const trudge = interpolate(p, [0, 0.34], [0, 1], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const shrinkToNeedle = interpolate(p, [0.34, 0.6], [0, 1], { easing: EASE_IN_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const closeupFade = interpolate(p, [0.54, 0.68], [0, 1], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const flyToEar = interpolate(p, [0.62, 0.88], [0, 1], { easing: EASE_IN_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

    const wx = interpolate(trudge, [0, 1], [210, 520], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const wy = 1050 + (p < 0.34 ? Math.abs(Math.sin(lt * 8)) * -14 : 0);

    const needleLen = interpolate(shrinkToNeedle, [0, 1], [620, 74], { easing: EASE_IN_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const needleThick = interpolate(shrinkToNeedle, [0, 1], [86, 10], { easing: EASE_IN_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const nx = interpolate(flyToEar, [0, 1], [wx - 160, 625], { easing: EASE_IN_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const ny = interpolate(flyToEar, [0, 1], [1160, 915], { easing: EASE_IN_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) - Math.sin(flyToEar * Math.PI) * 95;
    const needleOpacity = p > 0.87 ? Math.max(0, 1 - (p - 0.87) * 8) : 1;
    const chime = interpolate(p, [0.85, 0.99], [0, 1], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

    return (
      <AbsoluteFill style={{ background: '#090D16' }}>
        <Img
          src={staticFile('story-assets/wukong/scene4.jpg')}
          style={{ position: 'absolute', inset: 0, width: 1080, height: 1920, objectFit: 'cover', opacity: 0.48, transform: `scale(${1.02 + p * 0.06})` }}
        />

        {/* Scraping sparks while dragging 8-ton pillar */}
        {p < 0.35 && (
          <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0 }}>
            {[0, 1, 2, 3].map((i) => (
              <circle
                key={i}
                cx={wx - 240 - ((lt * 240 + i * 45) % 120)}
                cy={1255 - Math.abs(Math.sin(lt * 14 + i)) * 35}
                r={5}
                fill="#FACC15"
                opacity={0.9}
              />
            ))}
          </svg>
        )}

        {/* Phase A: Wukong dragging pillar */}
        {closeupFade < 0.99 && (
          <div
            style={{
              position: 'absolute',
              left: wx - 220,
              top: wy - 240,
              width: 440,
              height: 490,
              opacity: 1 - closeupFade,
              transform: `rotate(${p < 0.34 ? 22 : 0}deg)`,
              filter: 'drop-shadow(0 16px 28px rgba(0,0,0,0.75))',
            }}
          >
            <Img src={staticFile('story-assets/wukong/sprites/wukong_action.png')} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          </div>
        )}

        {/* Phase B: Close-up 3D Wukong smirking & tucking needle into ear */}
        {closeupFade > 0.01 && (
          <div
            style={{
              position: 'absolute',
              left: 540 - 330,
              top: 980 - 350,
              width: 660,
              height: 720,
              opacity: closeupFade,
              transform: `scale(${0.92 + closeupFade * 0.08 + p * 0.05})`,
              filter: 'drop-shadow(0 20px 38px rgba(0,0,0,0.8))',
            }}
          >
            <Img src={staticFile('story-assets/wukong/sprites/wukong_closeup.png')} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          </div>
        )}

        <SpriteStaff x={nx} y={ny} height={needleLen} width={needleThick} angle={p < 0.34 ? 78 : 78 - flyToEar * 65} glow={1} opacity={needleOpacity} />

        {chime > 0.02 && (
          <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
            <g transform={`translate(625, 915) scale(${0.5 + chime * 1.15})`} opacity={Math.max(0, 1 - chime)}>
              <circle cx={0} cy={0} r={65} fill="none" stroke="#FACC15" strokeWidth={5} />
              <line x1={-55} y1={0} x2={55} y2={0} stroke="#FEF08A" strokeWidth={6} strokeLinecap="round" />
              <line x1={0} y1={-55} x2={0} y2={55} stroke="#FEF08A" strokeWidth={6} strokeLinecap="round" />
            </g>
          </svg>
        )}
      </AbsoluteFill>
    );
  }

  // =========================================================================
  // BEAT 5: Hero Finale — Golden Halo + 3D Wukong + Ruyi Jingu Bang Reveal!
  // =========================================================================
  const heroScale = interpolate(p, [0, 1], [1.0, 1.12], { easing: EASE_OUT, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const staffReveal = spring({ frame: Math.max(0, local - Math.round(beatFrames * 0.25)), fps, config: { damping: 12, stiffness: 130 } });

  return (
    <AbsoluteFill style={{ background: '#070912' }}>
      <Img
        src={staticFile('story-assets/wukong/scene2.jpg')}
        style={{ position: 'absolute', inset: 0, width: 1080, height: 1920, objectFit: 'cover', opacity: 0.42, transform: `scale(${1.05 + p * 0.07})` }}
      />
      <svg width="1080" height="1920" viewBox="0 0 1080 1920" style={{ position: 'absolute', inset: 0 }}>
        <g transform={`translate(540, 980) rotate(${lt * 24})`} opacity={0.45}>
          <circle cx={0} cy={0} r={360} fill="none" stroke="#FACC15" strokeWidth={4} strokeDasharray="32 24" />
          <circle cx={0} cy={0} r={275} fill="none" stroke="#F59E0B" strokeWidth={3} strokeDasharray="18 18" />
        </g>
        {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => {
          const ey = 1550 - ((lt * (150 + i * 28) + i * 190) % 1200);
          const ex = 160 + i * 95 + Math.sin(lt * 4 + i) * 30;
          return <circle key={i} cx={ex} cy={ey} r={4 + (i % 3) * 2} fill="#FACC15" opacity={0.8} />;
        })}
      </svg>

      <div
        style={{
          position: 'absolute',
          left: 540 - 290,
          top: 990 - 310,
          width: 580,
          height: 640,
          transform: `scale(${heroScale})`,
          filter: 'drop-shadow(0 0 36px rgba(250,204,21,0.35))',
        }}
      >
        <Img src={staticFile('story-assets/wukong/sprites/wukong_action.png')} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
      </div>

      <SpriteStaff x={765} y={960} height={640 * staffReveal} width={44} angle={-12 + (1 - staffReveal) * 180} glow={1} opacity={staffReveal} />
    </AbsoluteFill>
  );
};
