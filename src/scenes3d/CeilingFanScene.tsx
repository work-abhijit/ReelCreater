import React, { useMemo } from 'react';
import { Easing } from 'remotion';
import { CameraRig, StudioLighting, clamp01, lerp, lerpVec3, speedRamp01 } from './CameraRig';
import type { Scene3DProps } from './types';

function resolveStage(kind: string | undefined, beatIndex: number): number {
  switch (kind) {
    case 'fan-spin-acw':
      return 0;
    case 'cooling-vortex':
      return 1;
    case 'reverse-clockwise':
      return 2;
    case 'temp-gradient':
      return 3;
    case 'fan-loop-reset':
      return 4;
    default:
      return Math.min(4, Math.max(0, beatIndex));
  }
}

export const CeilingFanScene: React.FC<Scene3DProps> = ({
  beatIndex,
  beat,
  localSec,
  beatDur,
  globalSec,
}) => {
  const stage = resolveStage(beat.sceneKind3d, beatIndex);
  const p = clamp01(localSec / Math.max(0.5, beatDur));
  const halfCut = speedRamp01((p - 0.46) / 0.14);

  const vortexRings = useMemo(() => [0, 1, 2, 3, 4, 5], []);
  const bladeAngles = [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3];

  let camPos: [number, number, number] = [2.6, -0.2, 6.8];
  let camTarget: [number, number, number] = [0, 0.2, 0];
  let fov = 42;
  let rimColor = '#38BDF8';
  let accentColor = '#22D3EE';
  let accentPos: [number, number, number] = [0, 1.4, 2.5];

  if (stage === 0) {
    // Anti-clockwise pitched ceiling fan blades spinning rapidly
    const phaseA = lerpVec3([2.6, -0.2, 6.8], [1.9, 0.5, 5.1], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([-1.75, 0.35, 4.4], [1.3, 0.75, 4.2], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0, 0.85, 0];
    fov = lerp(42, 40, halfCut);
    rimColor = '#38BDF8';
    accentColor = '#22D3EE';
  } else if (stage === 1) {
    // Cyan downward cooling airflow vortex spiraling toward room floor
    const phaseA = lerpVec3([2.1, -0.5, 5.3], [1.55, -1.0, 4.5], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([-1.8, -0.8, 4.3], [1.85, -0.35, 4.7], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0, -0.35, 0];
    fov = lerp(41, 43, halfCut);
    rimColor = '#22D3EE';
    accentColor = '#06B6D4';
    accentPos = [0, -0.8, 2.4];
  } else if (stage === 2) {
    // Motor hub macro flipping reverse switch & reversing blades clockwise
    const phaseA = lerpVec3([1.4, 0.65, 3.65], [0.85, 0.9, 2.85], speedRamp01(p / 0.48));
    const phaseB = lerpVec3([-1.1, 0.7, 2.9], [1.2, 0.4, 3.2], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0, 0.95, 0];
    fov = lerp(37, 35, halfCut);
    rimColor = '#F59E0B';
    accentColor = '#FB923C';
    accentPos = [0.6, 1.1, 2.0];
  } else if (stage === 3) {
    // Full room thermal gradient cutaway (warm air pushed along walls)
    const phaseA = lerpVec3([2.2, 0.1, 5.6], [-2.1, -0.25, 5.3], speedRamp01(p / 0.5));
    const phaseB = lerpVec3([0.5, -0.55, 4.9], [2.4, 0.15, 5.4], speedRamp01((p - 0.48) / 0.52));
    camPos = lerpVec3(phaseA, phaseB, halfCut);
    camTarget = [0, -0.2, 0];
    fov = lerp(42, 43, halfCut);
    rimColor = '#F97316';
    accentColor = '#F59E0B';
    accentPos = [0, 0.4, 2.6];
  } else {
    // Smooth wide reset looping back to stage 0
    const cutLoop = speedRamp01((p - 0.78) / 0.22);
    const wideCam = lerpVec3([-2.1, 0.2, 5.8], [2.1, -0.1, 6.2], speedRamp01(p / 0.76));
    const resetCam: [number, number, number] = [2.6, -0.2, 6.8];
    camPos = lerpVec3(wideCam, resetCam, cutLoop);
    camTarget = lerpVec3([0, 0.2, 0], [0, 0.2, 0], cutLoop);
    fov = lerp(41, 42, cutLoop);
    rimColor = '#34D399';
    accentColor = '#38BDF8';
  }

  const isReverse = stage === 2 || stage === 3;
  const rotSign = isReverse ? -1 : 1; // +Y anti-clockwise vs -Y clockwise
  const spinSpeed = stage === 2 ? lerp(-9, 9, Easing.inOut(Easing.cubic)(p)) : 9.5 * rotSign;
  const fanRot = stage === 2 ? localSec * spinSpeed : globalSec * spinSpeed;
  const bladePitch = isReverse ? -0.24 : 0.24;

  return (
    <>
      <CameraRig position={camPos} target={camTarget} fov={fov} />
      <StudioLighting rimColor={rimColor} accentColor={accentColor} accentPos={accentPos} accentIntensity={5.4} />

      {/* Minimal Room Enclosure Floor & Ceiling Reference Planes */}
      <mesh position={[0, -2.1, 0]}>
        <boxGeometry args={[4.8, 0.14, 4.4]} />
        <meshStandardMaterial
          color="#0F172A"
          emissive={stage === 3 ? '#F59E0B' : '#0284C7'}
          emissiveIntensity={stage === 3 ? 0.22 : 0.28}
          metalness={0.35}
          roughness={0.7}
        />
      </mesh>
      <mesh position={[0, 2.35, 0]}>
        <boxGeometry args={[4.8, 0.14, 4.4]} />
        <meshStandardMaterial color="#1E293B" metalness={0.5} roughness={0.5} />
      </mesh>

      {/* Ceiling Downrod, Brass Canopy, Reverse Switch & Motor Housing */}
      <group position={[0, 1.05, 0]}>
        <mesh position={[0, 0.72, 0]}>
          <cylinderGeometry args={[0.075, 0.075, 1.15, 16]} />
          <meshStandardMaterial color="#94A3B8" metalness={0.88} roughness={0.22} />
        </mesh>
        <mesh position={[0, 1.18, 0]}>
          <cylinderGeometry args={[0.26, 0.34, 0.2, 24]} />
          <meshStandardMaterial color="#334155" metalness={0.85} roughness={0.25} />
        </mesh>
        {/* Motor Dome + Reverse Direction Toggle Indicator */}
        <mesh position={[0, 0.06, 0]}>
          <cylinderGeometry args={[0.46, 0.52, 0.3, 28]} />
          <meshStandardMaterial
            color="#1E293B"
            emissive={isReverse ? '#D97706' : '#0284C7'}
            emissiveIntensity={0.45}
            metalness={0.86}
            roughness={0.2}
          />
        </mesh>
        {/* Reverse Toggle Switch Pin on Side */}
        <mesh position={[0.53, 0.05, 0]} rotation={[0, 0, isReverse ? -0.45 : 0.45]}>
          <boxGeometry args={[0.14, 0.12, 0.14]} />
          <meshStandardMaterial
            color={isReverse ? '#FACC15' : '#38BDF8'}
            emissive={isReverse ? '#F59E0B' : '#0EA5E9'}
            emissiveIntensity={1.2}
          />
        </mesh>

        {/* Spinning Pitched Aero Fan Blades */}
        <group rotation={[0, fanRot, 0]}>
          {bladeAngles.map((ang, i) => (
            <group key={i} rotation={[0, ang, 0]}>
              <mesh position={[1.05, 0, 0]} rotation={[bladePitch, 0, 0]}>
                <boxGeometry args={[1.48, 0.035, 0.34]} />
                <meshStandardMaterial
                  color="#E2E8F0"
                  emissive={isReverse ? '#F59E0B' : '#38BDF8'}
                  emissiveIntensity={0.25}
                  metalness={0.82}
                  roughness={0.22}
                />
              </mesh>
              <mesh position={[1.76, 0, 0]} rotation={[bladePitch, 0, 0]}>
                <boxGeometry args={[0.12, 0.045, 0.36]} />
                <meshBasicMaterial color={isReverse ? '#FACC15' : '#22D3EE'} />
              </mesh>
            </group>
          ))}
        </group>
      </group>

      {/* Directional Helical Airflow Rings (Downward Cool Vortex vs Upward Amber Circulator) */}
      <group>
        {vortexRings.map((idx) => {
          const flowP = ((globalSec * 0.9 + idx * (1 / vortexRings.length)) % 1);
          const y = isReverse
            ? lerp(-1.4, 1.85, flowP)
            : lerp(0.85, -1.85, flowP);
          const radius = isReverse
            ? lerp(1.1, 2.05, flowP)
            : lerp(0.45, 1.35, flowP);
          const col = isReverse ? '#F59E0B' : '#22D3EE';
          return (
            <mesh
              key={idx}
              position={[0, y, 0]}
              rotation={[Math.PI / 2, 0, globalSec * rotSign * 4 + idx]}
            >
              <torusGeometry args={[radius, 0.028, 10, 36]} />
              <meshBasicMaterial color={col} transparent opacity={Math.sin(Math.PI * flowP) * 0.78} />
            </mesh>
          );
        })}
      </group>

      {/* Stage 3 Wall Thermal Recirculation Arrows */}
      {stage === 3 && (
        <group>
          {[-1.85, 1.85].map((wx, idx) => {
            const dropY = 1.6 - ((globalSec * 2.1 + idx * 0.5) % 1) * 3.1;
            return (
              <group key={idx} position={[wx, dropY, 0.3]}>
                <mesh>
                  <cylinderGeometry args={[0.045, 0.045, 0.52, 12]} />
                  <meshStandardMaterial color="#F97316" emissive="#EA580C" emissiveIntensity={1.2} />
                </mesh>
                <mesh position={[0, -0.34, 0]} rotation={[Math.PI, 0, 0]}>
                  <coneGeometry args={[0.1, 0.2, 12]} />
                  <meshStandardMaterial color="#FACC15" emissive="#F59E0B" emissiveIntensity={1.2} />
                </mesh>
              </group>
            );
          })}
        </group>
      )}
    </>
  );
};
