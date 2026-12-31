import React, { useMemo } from 'react';
import { Easing } from 'remotion';
import { CameraRig, StudioLighting, clamp01, lerp, lerpVec3, speedRamp01 } from './CameraRig';
import type { Scene3DProps } from './types';

function resolveStage(kind: string | undefined, beatIndex: number): number {
  switch (kind) {
    case 'coin-on-rail':
      return 0;
    case 'train-approach':
      return 1;
    case 'wheel-crush':
      return 2;
    case 'flange-physics':
      return 3;
    case 'flat-ribbon-loop':
      return 4;
    default:
      return Math.min(4, Math.max(0, beatIndex));
  }
}

export const TrainCoinScene: React.FC<Scene3DProps> = ({
  beatIndex,
  beat,
  localSec,
  beatDur,
  globalSec,
}) => {
  const stage = resolveStage(beat.sceneKind3d, beatIndex);
  const p = clamp01(localSec / Math.max(0.5, beatDur));
  const halfCut = speedRamp01((p - 0.46) / 0.14);

  const ties = useMemo(() => [-8, -6.5, -5, -3.5, -2, -0.5, 1, 2.5, 4, 5.5, 7, 8.5], []);
  const streaks = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => ({
        x: ((i % 2 === 0 ? 1 : -1) * (1.55 + (i % 4) * 0.4)),
        y: 0.4 + (i % 4) * 0.65,
        zOff: i * 1.9,
      })),
    [],
  );

  let camPos: [number, number, number] = [2.4, 0.55, 6.2];
  let camTarget: [number, number, number] = [0, 0.05, 0];
  let fov = 40;
  let rimColor = '#38BDF8';
  let accentColor = '#F59E0B';
  let accentPos: [number, number, number] = [0, 1.5, 3.2];

  if (stage === 0) {
    // 0-5s: Macro gleaming copper coin balanced on heavy steel I-beam rail
    const phaseA = lerpVec3([2.4, 0.55, 6.2], [1.25, 0.42, 3.2], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([0.75, 0.35, 2.3], [1.1, 0.45, 2.55], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0, -0.15, 0];
    fov = lerp(40, 34, halfCut);
    rimColor = '#F59E0B';
    accentColor = '#FBBF24';
  } else if (stage === 1) {
    // 5-10s: Low-angle oncoming locomotive steel wheel & headlamp rushing along rail
    const phaseA = lerpVec3([1.45, 0.32, 4.4], [1.85, 0.55, 3.6], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([1.15, 0.25, 2.95], [1.55, 0.42, 2.85], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0, 0.25, -0.6];
    fov = lerp(42, 38, halfCut);
    rimColor = '#38BDF8';
    accentColor = '#FACC15';
    accentPos = [0, 1.2, 1.5];
  } else if (stage === 2) {
    // 10-16s: Slow-mo wheel-rail nip point flattening coin + orange pressure heatmap
    const phaseA = lerpVec3([1.65, 0.25, 2.55], [1.35, 0.14, 2.15], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([1.9, 0.28, 2.25], [1.5, 0.22, 2.35], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0, -0.15, 0];
    fov = lerp(34, 32, halfCut);
    rimColor = '#F97316';
    accentColor = '#EF4444';
    accentPos = [1.2, 0.2, 1.6];
  } else if (stage === 3) {
    // 16-22s: Cross-section front cutaway showing 100-ton weight + deep inner wheel flange lock
    const phaseA = lerpVec3([0.35, 0.5, 4.1], [0.15, 0.25, 3.3], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([-0.4, 0.15, 3.1], [0.85, 0.25, 3.55], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0.05, 0.18, 0];
    fov = lerp(36, 35, halfCut);
    rimColor = '#22D3EE';
    accentColor = '#38BDF8';
    accentPos = [0, 1.6, 2.6];
  } else {
    // 22-28s: Flattened copper ribbon glowing on untouched rail, returning smoothly to stage 0
    const cutLoop = speedRamp01((p - 0.78) / 0.22);
    const afterCam = lerpVec3([1.4, 0.48, 2.9], [1.95, 0.55, 4.4], speedRamp01(p / 0.76));
    const resetCam: [number, number, number] = [2.4, 0.55, 6.2];
    camPos = lerpVec3(afterCam, resetCam, cutLoop);
    camTarget = lerpVec3([0, -0.18, 0], [0, 0.05, 0], cutLoop);
    fov = lerp(36, 40, cutLoop);
    rimColor = '#34D399';
    accentColor = '#F59E0B';
  }

  // Wheel longitudinal position along Z-axis rail
  const wheelZ =
    stage === 0
      ? -12
      : stage === 1
      ? lerp(-7.5, -0.78, Easing.out(Easing.quad)(p))
      : stage === 2
      ? lerp(-0.85, 0.55, speedRamp01(p))
      : stage === 3
      ? 0
      : lerp(0.7, 9.5, p);

  const crushFactor =
    stage <= 1
      ? 0
      : stage === 2
      ? Easing.out(Easing.cubic)(clamp01((p - 0.22) / 0.45))
      : 1;

  const coinScaleY = lerp(1, 0.22, crushFactor);
  const coinScaleXZ = lerp(1, 1.85, crushFactor);
  const wheelRot = wheelZ * 1.4;

  return (
    <>
      <CameraRig position={camPos} target={camTarget} fov={fov} />
      <StudioLighting rimColor={rimColor} accentColor={accentColor} accentPos={accentPos} accentIntensity={5.5} />

      {/* Speed streaks during approaching locomotive beat */}
      {stage === 1 &&
        streaks.map((s, idx) => {
          const z = -9 + ((globalSec * 16 + s.zOff) % 18);
          return (
            <mesh key={idx} position={[s.x, s.y, z]}>
              <boxGeometry args={[0.03, 0.03, 1.8]} />
              <meshBasicMaterial color="#38BDF8" transparent opacity={0.48} />
            </mesh>
          );
        })}

      {/* Steel I-Beam Railway Track + Concrete Sleepers */}
      <group position={[0, -0.68, 0]}>
        {/* Ballast Ground */}
        <mesh position={[0, -0.45, 0]}>
          <boxGeometry args={[6.8, 0.25, 22]} />
          <meshStandardMaterial color="#090D16" roughness={0.92} metalness={0.1} />
        </mesh>
        {/* Concrete Ties */}
        {ties.map((tz, i) => (
          <mesh key={i} position={[0, -0.25, tz]}>
            <boxGeometry args={[3.1, 0.18, 0.42]} />
            <meshStandardMaterial color="#1E293B" roughness={0.85} metalness={0.2} />
          </mesh>
        ))}
        {/* I-Beam Foot Flange */}
        <mesh position={[0, -0.08, 0]}>
          <boxGeometry args={[0.42, 0.12, 22]} />
          <meshStandardMaterial color="#475569" metalness={0.86} roughness={0.26} />
        </mesh>
        {/* I-Beam Vertical Web */}
        <mesh position={[0, 0.15, 0]}>
          <boxGeometry args={[0.14, 0.36, 22]} />
          <meshStandardMaterial color="#334155" metalness={0.88} roughness={0.28} />
        </mesh>
        {/* Polished Steel Rail Crown */}
        <mesh position={[0, 0.38, 0]}>
          <boxGeometry args={[0.3, 0.14, 22]} />
          <meshStandardMaterial color="#CBD5E1" metalness={0.92} roughness={0.14} />
        </mesh>
      </group>

      {/* Copper-Nickel Coin Resting on Rail Crown */}
      <group position={[0, -0.22 + (stage === 0 ? 0.01 : 0), 0]} scale={[coinScaleXZ, coinScaleY, coinScaleXZ * 1.18]}>
        <mesh>
          <cylinderGeometry args={[0.16, 0.16, 0.055, 28]} />
          <meshStandardMaterial
            color="#F59E0B"
            emissive={stage === 2 || stage === 4 ? '#EA580C' : '#B45309'}
            emissiveIntensity={stage === 2 ? 1.15 : stage === 4 ? 0.65 : 0.25}
            metalness={0.9}
            roughness={0.16}
          />
        </mesh>
        <mesh position={[0, 0.03, 0]}>
          <torusGeometry args={[0.13, 0.016, 8, 28]} />
          <meshStandardMaterial color="#FBBF24" metalness={0.92} roughness={0.15} />
        </mesh>
      </group>

      {/* Stage 2 Pressure Heatmap & Sparks at Crush Nip */}
      {stage === 2 && p >= 0.2 && (
        <group position={[0, -0.2, 0]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} scale={[1 + crushFactor * 0.9, 1 + crushFactor * 0.9, 1]}>
            <ringGeometry args={[0.2, 0.32, 32]} />
            <meshBasicMaterial color="#EF4444" side={2} transparent opacity={0.85} />
          </mesh>
          {[0, 1, 2, 3, 4, 5].map((si) => {
            const sp = (globalSec * 2.5 + si * 0.18) % 1;
            return (
              <mesh key={si} position={[Math.sin(si * 2.4) * (0.2 + sp * 0.55), 0.1 + sp * 0.35, Math.cos(si * 1.9) * (0.2 + sp * 0.45)]}>
                <sphereGeometry args={[0.035 * (1 - sp * 0.6), 8, 8]} />
                <meshBasicMaterial color={si % 2 ? '#FACC15' : '#FB923C'} />
              </mesh>
            );
          })}
        </group>
      )}

      {/* Massive Steel Locomotive Wheel + Deep Inner Flange Assembly */}
      <group position={[0, 0.64, wheelZ]}>
        {/* Primary Rolled Steel Wheel Tread (center aligned at X = 0 over rail) */}
        <mesh rotation={[0, 0, Math.PI / 2]} position={[0, 0, 0]}>
          <cylinderGeometry args={[0.85, 0.85, 0.36, 36]} />
          <meshStandardMaterial
            color="#64748B"
            emissive={stage === 2 ? '#F97316' : '#000000'}
            emissiveIntensity={stage === 2 ? 0.35 : 0}
            metalness={0.92}
            roughness={0.18}
          />
        </mesh>
        {/* Deep Inner Steel Safety Flange (protruding inward/left -X below rail crown!) */}
        <mesh rotation={[0, 0, Math.PI / 2]} position={[-0.22, 0, 0]}>
          <cylinderGeometry args={[0.97, 0.97, 0.08, 36]} />
          <meshStandardMaterial
            color="#94A3B8"
            emissive={stage === 3 ? '#22D3EE' : '#000000'}
            emissiveIntensity={stage === 3 ? 0.85 : 0}
            metalness={0.94}
            roughness={0.14}
          />
        </mesh>
        {/* Heavy Axle Hub + Rotating Coupling Spoke Disc */}
        <mesh rotation={[0, 0, Math.PI / 2]} position={[-0.36, 0, 0]}>
          <cylinderGeometry args={[0.24, 0.24, 0.68, 20]} />
          <meshStandardMaterial color="#334155" metalness={0.88} roughness={0.22} />
        </mesh>
        <mesh rotation={[wheelRot, 0, 0]} position={[0.2, 0, 0]}>
          <boxGeometry args={[0.06, 1.35, 0.16]} />
          <meshStandardMaterial color="#E2E8F0" metalness={0.9} roughness={0.2} />
        </mesh>

        {/* Locomotive Underframe Bogie Side Beam & Headlamp */}
        <mesh position={[-0.1, 0.92, 0]}>
          <boxGeometry args={[1.15, 0.38, 2.2]} />
          <meshStandardMaterial
            color="#1E293B"
            transparent
            opacity={stage === 3 ? 0.25 : 0.92}
            metalness={0.8}
            roughness={0.28}
          />
        </mesh>
        {stage <= 1 && (
          <mesh position={[0, 1.0, 1.12]}>
            <cylinderGeometry args={[0.22, 0.22, 0.08, 20]} />
            <meshBasicMaterial color="#FDE047" />
          </mesh>
        )}

        {/* Stage 3 100-Ton Downward Force Vector Arrows + Flange Lock Highlight */}
        {stage === 3 && (
          <group position={[0, 1.35, 0]}>
            {[-0.3, 0.3].map((ax, i) => (
              <group key={i} position={[ax, 0.25 - Math.sin(globalSec * 7 + i) * 0.1, 0.35]}>
                <mesh>
                  <cylinderGeometry args={[0.055, 0.055, 0.72, 12]} />
                  <meshStandardMaterial color="#38BDF8" emissive="#0EA5E9" emissiveIntensity={1.2} />
                </mesh>
                <mesh position={[0, -0.45, 0]} rotation={[Math.PI, 0, 0]}>
                  <coneGeometry args={[0.12, 0.22, 12]} />
                  <meshStandardMaterial color="#22D3EE" emissive="#22D3EE" emissiveIntensity={1.35} />
                </mesh>
              </group>
            ))}
          </group>
        )}
      </group>
    </>
  );
};
