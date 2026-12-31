import React, { useMemo } from 'react';
import { Easing, interpolate } from 'remotion';
import { CameraRig, StudioLighting, clamp01, lerp, lerpVec3, speedRamp01 } from './CameraRig';
import type { Scene3DProps } from './types';

/**
 * Stylized articulated 3D figure for survival/physics cutaways.
 * Modes: 'panic-float' | 'jump-crash' | 'lie-flat'
 */
const StylizedFigure: React.FC<{
  mode: 'panic-float' | 'jump-crash' | 'lie-flat';
  localSec: number;
  beatDur: number;
}> = ({ mode, localSec, beatDur }) => {
  const p = clamp01(localSec / Math.max(0.5, beatDur));

  if (mode === 'lie-flat') {
    const spreadPulse = 0.55 + 0.45 * Math.sin(localSec * 6.5);
    const glowScale = 0.85 + 0.28 * clamp01(localSec / 1.4);
    const armFold = Math.min(1, localSec / 0.9);
    const springSettleY = -1.21 + (p > 0.48 && p < 0.78 ? -0.14 * Math.sin(((p - 0.48) / 0.3) * Math.PI) : 0);

    return (
      <group position={[0, springSettleY, 0]}>
        {/* Supine body aligned along X axis (head at -X, feet at +X); +X local maps to +Y world (UP) */}
        <group rotation={[0, 0, Math.PI / 2]}>
          {/* Head + neck resting flush on floor pad */}
          <mesh position={[0.04, 0.94, 0]}>
            <sphereGeometry args={[0.24, 24, 24]} />
            <meshStandardMaterial color="#FDBA74" roughness={0.42} metalness={0.08} />
          </mesh>
          {/* Jacket Torso */}
          <mesh position={[0.02, 0.3, 0]}>
            <capsuleGeometry args={[0.23, 0.54, 12, 20]} />
            <meshStandardMaterial color="#F97316" emissive="#EA580C" emissiveIntensity={0.22} roughness={0.48} />
          </mesh>
          {/* Arms bent cleanly upward above chest to shield face & head (never below floor) */}
          <mesh position={[0.24, 0.72, 0.2]} rotation={[0.42 * armFold, 0, -0.28 * armFold]}>
            <capsuleGeometry args={[0.08, 0.44, 8, 14]} />
            <meshStandardMaterial color="#EA580C" roughness={0.5} />
          </mesh>
          <mesh position={[0.24, 0.72, -0.2]} rotation={[-0.42 * armFold, 0, -0.28 * armFold]}>
            <capsuleGeometry args={[0.08, 0.44, 8, 14]} />
            <meshStandardMaterial color="#EA580C" roughness={0.5} />
          </mesh>
          {/* Legs extended flat */}
          <mesh position={[0.02, -0.56, 0.13]}>
            <capsuleGeometry args={[0.095, 0.7, 10, 14]} />
            <meshStandardMaterial color="#1E293B" roughness={0.62} />
          </mesh>
          <mesh position={[0.02, -0.56, -0.13]}>
            <capsuleGeometry args={[0.095, 0.7, 10, 14]} />
            <meshStandardMaterial color="#1E293B" roughness={0.62} />
          </mesh>
        </group>

        {/* Even force-distribution glow mat flush beneath supine body */}
        <mesh position={[0, -0.22, 0]} scale={[glowScale, 1, glowScale]}>
          <boxGeometry args={[2.5, 0.05, 0.96]} />
          <meshBasicMaterial color="#34D399" transparent opacity={0.35 + spreadPulse * 0.25} />
        </mesh>
        {[0, 1, 2].map((i) => {
          const rProg = ((localSec * 0.9 + i * 0.33) % 1);
          return (
            <mesh key={i} position={[0, -0.18, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[1.25 + rProg * 0.65, 0.65 + rProg * 0.55, 1]}>
              <ringGeometry args={[0.78, 0.85, 48]} />
              <meshBasicMaterial color="#22D3EE" transparent opacity={(1 - rProg) * 0.7} />
            </mesh>
          );
        })}
      </group>
    );
  }

  if (mode === 'jump-crash') {
    // Timeline inside beat 3: crouch (0..0.32), rocket upward (0.32..0.52), head hits roof + shockwave (0.52..1.0)
    const crouchY = p < 0.32 ? -0.92 - Math.sin((p / 0.32) * Math.PI) * 0.28 : -0.92;
    const launchP = clamp01((p - 0.32) / 0.22);
    const hitOffset = p > 0.54 ? Math.sin((p - 0.54) * 32) * Math.exp(-(p - 0.54) * 7) * 0.08 : 0;
    const y = p < 0.32 ? crouchY : lerp(-0.92, 0.58, Easing.out(Easing.quad)(launchP)) + hitOffset;
    const bendKnee = p < 0.32 ? 0.5 : (1 - launchP) * 0.35;
    const impactFlash = p >= 0.52 ? clamp01(1 - (p - 0.52) / 0.45) : 0;
    const impactRingS = p >= 0.5 ? 0.25 + (p - 0.5) * 3.8 : 0.01;

    return (
      <group>
        <group position={[0, y, 0]}>
          {/* Head slamming ceiling */}
          <mesh position={[0, 1.02, 0]}>
            <sphereGeometry args={[0.25, 24, 24]} />
            <meshStandardMaterial
              color={impactFlash > 0.1 ? '#FCA5A5' : '#FDBA74'}
              emissive="#EF4444"
              emissiveIntensity={impactFlash * 1.3}
              roughness={0.38}
            />
          </mesh>
          {/* Jacket Torso */}
          <mesh position={[0, 0.35, 0]}>
            <capsuleGeometry args={[0.25, 0.55, 12, 20]} />
            <meshStandardMaterial color="#F97316" emissive="#C2410C" emissiveIntensity={0.2} roughness={0.46} />
          </mesh>
          {/* Raised panicked arms toward ceiling */}
          <mesh position={[0.38, 0.72, 0]} rotation={[0, 0, -0.55]}>
            <capsuleGeometry args={[0.085, 0.48, 8, 14]} />
            <meshStandardMaterial color="#EA580C" roughness={0.48} />
          </mesh>
          <mesh position={[-0.38, 0.72, 0]} rotation={[0, 0, 0.55]}>
            <capsuleGeometry args={[0.085, 0.48, 8, 14]} />
            <meshStandardMaterial color="#EA580C" roughness={0.48} />
          </mesh>
          {/* Bent jumping legs */}
          <mesh position={[0.16, -0.45 + bendKnee * 0.2, bendKnee * 0.14]} rotation={[bendKnee, 0, 0]}>
            <capsuleGeometry args={[0.105, 0.65, 10, 14]} />
            <meshStandardMaterial color="#1E293B" roughness={0.62} />
          </mesh>
          <mesh position={[-0.16, -0.45 + bendKnee * 0.2, bendKnee * 0.14]} rotation={[bendKnee, 0, 0]}>
            <capsuleGeometry args={[0.105, 0.65, 10, 14]} />
            <meshStandardMaterial color="#1E293B" roughness={0.62} />
          </mesh>
        </group>

        {/* Ceiling Collision Shockwave */}
        {p >= 0.48 && (
          <>
            <mesh position={[0, 1.84, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[impactRingS, impactRingS, 1]}>
              <ringGeometry args={[0.32, 0.44, 36]} />
              <meshBasicMaterial color="#EF4444" side={2} transparent opacity={impactFlash * 0.95} />
            </mesh>
            <pointLight position={[0, 1.55, 0.3]} color="#EF4444" intensity={impactFlash * 10} distance={6} />
          </>
        )}
      </group>
    );
  }

  // Default Beat 0: Weightless panic float inside plummeting glass cab
  const bob = Math.sin(localSec * 9.5) * 0.08;
  const armWave = Math.sin(localSec * 14) * 0.28;
  return (
    <group position={[0, -0.42 + bob, 0]} rotation={[0.08, Math.sin(localSec * 2.5) * 0.12, 0]}>
      <mesh position={[0, 1.0, 0]}>
        <sphereGeometry args={[0.24, 24, 24]} />
        <meshStandardMaterial color="#FDBA74" roughness={0.42} />
      </mesh>
      <mesh position={[0, 0.34, 0]}>
        <capsuleGeometry args={[0.24, 0.52, 12, 20]} />
        <meshStandardMaterial color="#F97316" emissive="#9A3412" emissiveIntensity={0.25} roughness={0.45} />
      </mesh>
      <mesh position={[0.42, 0.65, 0.06]} rotation={[0, 0, -0.85 + armWave]}>
        <capsuleGeometry args={[0.08, 0.48, 8, 14]} />
        <meshStandardMaterial color="#EA580C" roughness={0.48} />
      </mesh>
      <mesh position={[-0.42, 0.65, 0.06]} rotation={[0, 0, 0.85 - armWave]}>
        <capsuleGeometry args={[0.08, 0.48, 8, 14]} />
        <meshStandardMaterial color="#EA580C" roughness={0.48} />
      </mesh>
      <mesh position={[0.16, -0.45, -0.05]} rotation={[-0.25 + armWave * 0.4, 0, 0.1]}>
        <capsuleGeometry args={[0.1, 0.66, 10, 14]} />
        <meshStandardMaterial color="#1E293B" roughness={0.62} />
      </mesh>
      <mesh position={[-0.16, -0.45, 0.05]} rotation={[0.22 - armWave * 0.4, 0, -0.1]}>
        <capsuleGeometry args={[0.1, 0.66, 10, 14]} />
        <meshStandardMaterial color="#1E293B" roughness={0.62} />
      </mesh>
    </group>
  );
};

/** 5 braided steel hoist cables terminating on the cab crosshead + top sheave pulley. */
const CableSystem: React.FC<{ localSec: number; active: boolean; snapCable?: boolean }> = ({
  localSec,
  active,
  snapCable = true,
}) => {
  const cableOffsets = [-0.64, -0.32, 0, 0.32, 0.64];
  const snapMoment = snapCable ? clamp01((localSec - 1.6) / 0.55) : 0;
  const drumRot = localSec * 2.2;

  return (
    <group position={[0, 2.02, 0]}>
      {/* Structural spreader crosshead beam */}
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[2.95, 0.24, 0.55]} />
        <meshStandardMaterial color="#334155" metalness={0.82} roughness={0.28} />
      </mesh>

      {/* Top traction sheave drum higher in X-ray view */}
      <group position={[0, 4.3, 0]} rotation={[0, 0, Math.PI / 2]}>
        <mesh rotation={[0, drumRot, 0]}>
          <cylinderGeometry args={[0.92, 0.92, 1.75, 28]} />
          <meshStandardMaterial
            color="#475569"
            emissive={active ? '#0EA5E9' : '#000000'}
            emissiveIntensity={active ? 0.22 : 0}
            metalness={0.85}
            roughness={0.24}
          />
        </mesh>
        {[-0.64, -0.32, 0, 0.32, 0.64].map((x, idx) => (
          <mesh key={idx} position={[0, x, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.94, 0.035, 10, 28]} />
            <meshStandardMaterial color="#F59E0B" emissive="#D97706" emissiveIntensity={active ? 0.55 : 0.15} metalness={0.9} roughness={0.2} />
          </mesh>
        ))}
      </group>

      {/* 5 Braided Steel Cables */}
      {cableOffsets.map((x, idx) => {
        const isSnapped = idx === 2 && snapMoment > 0.01;
        const coilCol = isSnapped ? '#EF4444' : active ? '#38BDF8' : '#94A3B8';
        return (
          <group key={idx} position={[x, 2.15, 0]}>
            {/* Anchor tension spring at crosshead */}
            <mesh position={[0, -1.96, 0]}>
              <cylinderGeometry args={[0.075, 0.095, 0.34, 14]} />
              <meshStandardMaterial color="#FACC15" metalness={0.85} roughness={0.22} />
            </mesh>
            {/* Primary steel rope + helical strand collars */}
            {!isSnapped ? (
              <mesh>
                <cylinderGeometry args={[0.048, 0.048, 4.3, 14]} />
                <meshStandardMaterial
                  color="#E2E8F0"
                  emissive={coilCol}
                  emissiveIntensity={active ? 0.72 : 0.18}
                  metalness={0.88}
                  roughness={0.18}
                />
              </mesh>
            ) : (
              <>
                <mesh position={[-snapMoment * 0.42, 1.05, snapMoment * 0.25]} rotation={[0, 0, snapMoment * 0.45]}>
                  <cylinderGeometry args={[0.048, 0.048, 2.0, 12]} />
                  <meshStandardMaterial color="#FB7185" emissive="#EF4444" emissiveIntensity={1.2} />
                </mesh>
                <mesh position={[snapMoment * 0.35, -1.05, -snapMoment * 0.2]} rotation={[0, 0, -snapMoment * 0.52]}>
                  <cylinderGeometry args={[0.048, 0.048, 1.9, 12]} />
                  <meshStandardMaterial color="#FB7185" emissive="#EF4444" emissiveIntensity={1.2} />
                </mesh>
              </>
            )}
          </group>
        );
      })}
    </group>
  );
};

/** Overspeed centrifugal governor wheel + red glowing iron brake jaws clamping vertical rail. */
const GovernorBrakeMechanism: React.FC<{ localSec: number; beatDur: number }> = ({ localSec, beatDur }) => {
  const p = clamp01(localSec / Math.max(0.5, beatDur));
  const spinSpeed = p < 0.36 ? 6 + p * 22 : lerp(14, 0, clamp01((p - 0.36) / 0.18));
  const wheelAngle = localSec * spinSpeed;
  const flyFlare = clamp01(p / 0.34) * 0.45;
  const clampP = Easing.out(Easing.cubic)(clamp01((p - 0.34) / 0.16));
  const jawGap = lerp(0.58, 0.16, clampP);
  const heatGlow = 0.6 + clampP * 1.45;
  const shakeX = p >= 0.36 && p <= 0.56 ? Math.sin(localSec * 90) * (1 - (p - 0.36) / 0.2) * 0.07 : 0;

  return (
    <group position={[1.76 + shakeX, 0.15, 0.25]}>
      {/* Vertical steel T-guide rail */}
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[0.24, 9.5, 0.42]} />
        <meshStandardMaterial color="#94A3B8" metalness={0.86} roughness={0.22} />
      </mesh>
      <mesh position={[-0.14, 0, 0]}>
        <boxGeometry args={[0.08, 9.5, 0.62]} />
        <meshStandardMaterial color="#64748B" metalness={0.88} roughness={0.24} />
      </mesh>

      {/* Overspeed centrifugal governor wheel upper assembly */}
      <group position={[-0.82, 0.92, 0.12]} rotation={[0, 0, -wheelAngle]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.42, 0.065, 12, 28]} />
          <meshStandardMaterial color="#F59E0B" emissive="#D97706" emissiveIntensity={0.45} metalness={0.88} roughness={0.2} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.14, 0.14, 0.18, 16]} />
          <meshStandardMaterial color="#E2E8F0" metalness={0.8} roughness={0.25} />
        </mesh>
        {[0, 1, 2, 3].map((k) => {
          const ang = (k * Math.PI) / 2;
          return (
            <group key={k} rotation={[0, 0, ang]}>
              <mesh position={[0.21, 0, 0]}>
                <boxGeometry args={[0.42, 0.055, 0.05]} />
                <meshStandardMaterial color="#FBBF24" metalness={0.85} roughness={0.22} />
              </mesh>
              <mesh position={[0.38 + flyFlare * 0.25, 0, 0]}>
                <boxGeometry args={[0.16, 0.16, 0.12]} />
                <meshStandardMaterial color="#EF4444" emissive="#EF4444" emissiveIntensity={0.6 + flyFlare} metalness={0.6} roughness={0.28} />
              </mesh>
            </group>
          );
        })}
      </group>

      {/* Dual Glowing Red Wedge Iron Brake Jaws slamming onto rail */}
      <group position={[0, -0.35, 0]}>
        {/* Left jaw */}
        <mesh position={[-jawGap, 0, 0]} rotation={[0, 0, -0.18]}>
          <boxGeometry args={[0.34, 0.72, 0.54]} />
          <meshStandardMaterial color="#EF4444" emissive="#DC2626" emissiveIntensity={heatGlow} metalness={0.7} roughness={0.22} />
        </mesh>
        {/* Right jaw */}
        <mesh position={[jawGap, 0, 0]} rotation={[0, 0, 0.18]}>
          <boxGeometry args={[0.34, 0.72, 0.54]} />
          <meshStandardMaterial color="#EF4444" emissive="#DC2626" emissiveIntensity={heatGlow} metalness={0.7} roughness={0.22} />
        </mesh>
        {/* Hydraulic actuator housing */}
        <mesh position={[-0.78, 0, 0]}>
          <boxGeometry args={[0.48, 0.88, 0.62]} />
          <meshStandardMaterial color="#334155" metalness={0.85} roughness={0.26} />
        </mesh>
      </group>

      {/* Sparks erupting from rail clamp */}
      {p >= 0.36 && (
        <group position={[0, -0.35, 0.2]}>
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
            const age = clamp01(((p - 0.36) * 1.8) % 0.8);
            const sx = Math.sin(i * 1.9 + 0.5) * (0.25 + age * 1.15);
            const sy = -0.25 + Math.cos(i * 2.3) * (0.2 + age * 1.45) - age * 0.4;
            return (
              <mesh key={i} position={[sx, sy, Math.cos(i * 3.1) * 0.35]}>
                <sphereGeometry args={[0.045 * (1 - age * 0.6), 8, 8]} />
                <meshBasicMaterial color={i % 2 ? '#FACC15' : '#FB923C'} />
              </mesh>
            );
          })}
          <pointLight position={[0, 0, 0.6]} color="#EF4444" intensity={6.5 * (1 - clampP * 0.25)} distance={6} />
        </group>
      )}
    </group>
  );
};

/** 4 heavy coil shock springs at bottom pit that compress during survival Beat 4. */
const BufferSpringPit: React.FC<{ compress01: number }> = ({ compress01 }) => {
  const sY = lerp(1.0, 0.42, clamp01(compress01));
  const positions: [number, number][] = [
    [-0.9, -0.65],
    [0.9, -0.65],
    [-0.9, 0.65],
    [0.9, 0.65],
  ];
  return (
    <group position={[0, -2.95, 0]}>
      {/* Pit concrete base pad */}
      <mesh position={[0, -0.78, 0]}>
        <boxGeometry args={[4.4, 0.35, 3.6]} />
        <meshStandardMaterial color="#1E293B" roughness={0.85} metalness={0.2} />
      </mesh>
      {positions.map(([px, pz], idx) => (
        <group key={idx} position={[px, -0.6, pz]} scale={[1, sY, 1]}>
          {[0, 1, 2, 3, 4, 5].map((coil) => (
            <mesh key={coil} position={[0, 0.14 + coil * 0.17, 0]} rotation={[Math.PI / 2 + 0.12, 0, 0]}>
              <torusGeometry args={[0.22, 0.055, 10, 20]} />
              <meshStandardMaterial color="#34D399" emissive="#059669" emissiveIntensity={0.4 + compress01 * 0.6} metalness={0.86} roughness={0.2} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
};

export const ElevatorFallScene: React.FC<Scene3DProps> = ({
  beatIndex,
  localSec,
  beatDur,
  globalSec,
}) => {
  const p = clamp01(localSec / Math.max(0.5, beatDur));

  // Continuous shaft velocity lines + concrete tunnel rings moving upward
  const speedMul = beatIndex === 0 ? 18 : beatIndex === 2 ? lerp(15, 0, clamp01((p - 0.35) / 0.25)) : beatIndex === 4 ? lerp(12, 0, clamp01(p / 0.55)) : 12;
  const scrollOffset = globalSec * speedMul;

  const shaftRings = useMemo(() => [-14, -10, -6, -2, 2, 6, 10, 14, 18], []);
  const speedStreaks = useMemo(
    () =>
      Array.from({ length: 20 }, (_, i) => ({
        x: ((i % 2 === 0 ? 1 : -1) * (1.85 + (i % 5) * 0.32)),
        z: -1.4 + ((i * 0.7) % 2.8),
        yOffset: i * 1.4,
        len: 1.6 + (i % 3) * 0.8,
      })),
    [],
  );

  // Beat-to-beat camera presets with 2.0-2.5s speed-ramped secondary cuts
  let camPos: [number, number, number] = [2.4, 0.4, 6.2];
  let camTarget: [number, number, number] = [0, 0.1, 0];
  let fov = 42;
  let rimColor = '#38BDF8';
  let accentColor = '#EF4444';
  let accentPos: [number, number, number] = [0, 1.5, 3];

  const halfCut = speedRamp01((p - 0.46) / 0.14);

  if (beatIndex === 0) {
    // 0-4s: Tracking downward outside->glass corner cab plummeting
    const phaseA = lerpVec3([2.6, -0.4, 7.2], [1.85, 0.15, 5.2], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([0.55, -0.9, 3.6], [1.45, 0.35, 4.9], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0, 0.1, 0];
    fov = lerp(44, 48, halfCut);
    rimColor = '#EF4444';
    accentColor = '#EF4444';
  } else if (beatIndex === 1) {
    // 4-9s: X-ray upward zoom revealing 5 braided steel cables & top pulley
    const phaseA = lerpVec3([1.8, 1.2, 5.6], [1.3, 3.4, 4.5], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([-1.4, 4.4, 4.2], [0.85, 4.95, 3.55], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = lerpVec3([0, 3.4, 0], [0, 4.45, 0], halfCut);
    fov = lerp(42, 36, halfCut);
    rimColor = '#38BDF8';
    accentColor = '#38BDF8';
    accentPos = [0, 5.2, 2.5];
  } else if (beatIndex === 2) {
    // 9-15s: Macro cutaway of overspeed governor & glowing red brake jaws on rails
    const phaseA = lerpVec3([0.1, 1.15, 4.65], [0.55, 0.6, 3.85], speedRamp01(p / 0.48));
    const phaseB = lerpVec3([0.35, 0.25, 3.75], [1.1, 0.05, 3.55], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = lerpVec3([1.28, 0.42, 0.2], [1.38, 0.16, 0.2], halfCut);
    fov = lerp(40, 37, halfCut);
    rimColor = '#F97316';
    accentColor = '#EF4444';
    accentPos = [1.8, -0.2, 1.8];
  } else if (beatIndex === 3) {
    // 15-21s: Interior myth-busting cutaway: jumper launching & crashing into ceiling
    const phaseA = lerpVec3([-1.55, -0.6, 4.35], [0.9, 0.2, 3.85], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([0.6, 1.15, 3.3], [-0.45, 1.35, 2.95], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = lerpVec3([0, 0.05, 0], [0, 1.15, 0], halfCut);
    fov = lerp(40, 38, halfCut);
    rimColor = '#FB7185';
    accentColor = '#EF4444';
  } else {
    // 21-28s: Survival flat pose + emerald force glow + buffer springs + loop-ready exit cut
    const cut2 = speedRamp01((p - 0.42) / 0.14);
    const cutLoop = speedRamp01((p - 0.78) / 0.22);
    const poseCam = lerpVec3([0.4, 0.85, 4.6], [1.6, -0.3, 5.1], speedRamp01(p / 0.42));
    const springCam = lerpVec3([1.8, -1.6, 5.5], [-1.5, -1.85, 5.65], speedRamp01((p - 0.42) / 0.36));
    const resetCam: [number, number, number] = [2.6, -0.4, 7.2]; // exact Beat 0 start coordinates for seamless visual loop!
    camPos = lerpVec3(lerpVec3(poseCam, springCam, cut2), resetCam, cutLoop);
    camTarget = lerpVec3(lerpVec3([0, -1.15, 0], [0, -2.05, 0], cut2), [0, 0.1, 0], cutLoop);
    fov = lerp(lerp(42, 43, cut2), 44, cutLoop);
    rimColor = '#34D399';
    accentColor = '#34D399';
    accentPos = [0, -1.4, 2.2];
  }

  const cabVibrationX = (beatIndex === 0 || beatIndex === 3) ? Math.sin(globalSec * 34) * 0.025 : 0;
  const springCompression = beatIndex === 4 ? clamp01((p - 0.35) / 0.32) * (1 - clamp01((p - 0.8) / 0.2)) : 0;
  const cabDropOffsetY = beatIndex === 4 ? lerp(-0.1, -0.45, clamp01((p - 0.35) / 0.32)) : 0;

  return (
    <>
      <CameraRig position={camPos} target={camTarget} fov={fov} />
      <StudioLighting rimColor={rimColor} accentColor={accentColor} accentPos={accentPos} accentIntensity={5.4} />

      {/* Dark Concrete Shaft Tunnel with Moving Depth Rings */}
      <group>
        {shaftRings.map((baseY, idx) => {
          const y = ((baseY + scrollOffset + 18) % 32) - 16;
          return (
            <group key={idx} position={[0, y, 0]}>
              <mesh position={[-2.25, 0, 0]}>
                <boxGeometry args={[0.25, 0.42, 4.4]} />
                <meshStandardMaterial color="#1E293B" roughness={0.85} metalness={0.18} />
              </mesh>
              <mesh position={[2.25, 0, 0]}>
                <boxGeometry args={[0.25, 0.42, 4.4]} />
                <meshStandardMaterial color="#1E293B" roughness={0.85} metalness={0.18} />
              </mesh>
              <mesh position={[0, 0, -2.05]}>
                <boxGeometry args={[4.6, 0.4, 0.25]} />
                <meshStandardMaterial color="#0F172A" roughness={0.85} metalness={0.18} />
              </mesh>
            </group>
          );
        })}

        {/* Vertical speed lines on drop/jump beats */}
        {speedMul > 1 && speedStreaks.map((st, idx) => {
          const sy = ((st.yOffset + scrollOffset * 1.45 + 16) % 28) - 14;
          return (
            <mesh key={idx} position={[st.x, sy, st.z]}>
              <boxGeometry args={[0.025, st.len, 0.025]} />
              <meshBasicMaterial color={beatIndex === 0 ? '#38BDF8' : '#E2E8F0'} transparent opacity={Math.min(0.6, speedMul / 22)} />
            </mesh>
          );
        })}

        {/* Left Steel Guide Rail (always visible for spatial velocity) */}
        <mesh position={[-1.76, 0, 0]}>
          <boxGeometry args={[0.16, 26, 0.24]} />
          <meshStandardMaterial color="#64748B" metalness={0.8} roughness={0.28} />
        </mesh>
        {beatIndex !== 2 && (
          <mesh position={[1.76, 0, 0]}>
            <boxGeometry args={[0.16, 26, 0.24]} />
            <meshStandardMaterial color="#64748B" metalness={0.8} roughness={0.28} />
          </mesh>
        )}
      </group>

      {/* Main Glass Cutaway Elevator Cabin */}
      <group position={[cabVibrationX, cabDropOffsetY, 0]}>
        {/* Heavy Floor Platform */}
        <mesh position={[0, -1.58, 0]}>
          <boxGeometry args={[3.05, 0.24, 2.3]} />
          <meshStandardMaterial
            color="#1E293B"
            emissive={beatIndex === 4 ? '#10B981' : '#000000'}
            emissiveIntensity={beatIndex === 4 ? 0.28 : 0}
            metalness={0.78}
            roughness={0.28}
          />
        </mesh>
        {/* Cab Roof Beam */}
        <mesh position={[0, 1.94, 0]}>
          <boxGeometry args={[3.05, 0.2, 2.3]} />
          <meshStandardMaterial
            color="#1E293B"
            emissive={beatIndex === 3 && p > 0.5 ? '#EF4444' : '#0F172A'}
            emissiveIntensity={beatIndex === 3 && p > 0.5 ? 0.85 : 0.15}
            metalness={0.8}
            roughness={0.25}
          />
        </mesh>
        {/* 4 Corner Structural Steel Pillars */}
        {[
          [-1.42, -1.04],
          [1.42, -1.04],
          [-1.42, 1.04],
          [1.42, 1.04],
        ].map(([cx, cz], idx) => (
          <mesh key={idx} position={[cx, 0.18, cz]}>
            <boxGeometry args={[0.14, 3.52, 0.14]} />
            <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.22} />
          </mesh>
        ))}
        {/* Translucent Tempered Glass Back & Side Panels */}
        <mesh position={[0, 0.18, -1.05]}>
          <planeGeometry args={[2.8, 3.38]} />
          <meshStandardMaterial color="#0EA5E9" transparent opacity={0.14} metalness={0.4} roughness={0.1} side={2} />
        </mesh>
        <mesh position={[-1.43, 0.18, 0]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[2.0, 3.38]} />
          <meshStandardMaterial color="#38BDF8" transparent opacity={0.11} metalness={0.4} roughness={0.1} side={2} />
        </mesh>
        <mesh position={[1.43, 0.18, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[2.0, 3.38]} />
          <meshStandardMaterial color="#38BDF8" transparent opacity={0.11} metalness={0.4} roughness={0.1} side={2} />
        </mesh>

        {/* Overhead crimson emergency strobe */}
        <mesh position={[0, 1.76, 0]}>
          <cylinderGeometry args={[0.18, 0.22, 0.14, 18]} />
          <meshStandardMaterial
            color="#EF4444"
            emissive="#EF4444"
            emissiveIntensity={beatIndex === 4 ? 0.25 : 0.75 + Math.sin(globalSec * 16) * 0.55}
          />
        </mesh>

        {/* 5 Braided Steel Hoist Cables + Pulley */}
        <CableSystem localSec={localSec} active={beatIndex === 1} snapCable={beatIndex === 1} />

        {/* Stylized Articulated 3D Occupant */}
        {beatIndex !== 1 && beatIndex !== 2 && (
          <StylizedFigure
            mode={beatIndex === 4 ? 'lie-flat' : beatIndex === 3 ? 'jump-crash' : 'panic-float'}
            localSec={localSec}
            beatDur={beatDur}
          />
        )}
      </group>

      {/* Mechanical Cutaway on Beat 2 (Overspeed Governor & Red Iron Brake Jaws) */}
      {beatIndex === 2 && <GovernorBrakeMechanism localSec={localSec} beatDur={beatDur} />}

      {/* Pit Buffer Shock Springs (highlighted on survival Beat 4) */}
      {(beatIndex === 4 || beatIndex === 0) && <BufferSpringPit compress01={springCompression} />}
    </>
  );
};
